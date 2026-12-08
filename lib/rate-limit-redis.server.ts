/**
 * lib/rate-limit-redis.server.ts — provider distribuido sobre Upstash Redis.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUÉ REST Y NO UN CLIENTE
 *
 *  Upstash expone Redis por HTTP (un POST por comando), así que no hace falta
 *  abrir conexiones ni mantener un pool: ideal para Route Handlers en Vercel,
 *  donde cada invocación puede ser una instancia distinta. Se usa `fetch` (el
 *  propio de la plataforma) en vez de sumar una dependencia.
 *
 *  ATOMICIDAD: `INCR` y `PEXPIRE` viajan en un único script Lua (`EVAL`). Sin
 *  eso, un fallo entre ambos dejaría un contador sin TTL: bloqueado para
 *  siempre. El script fija la ventana en el primer incremento, igual que el
 *  provider en memoria (ventana desde la primera petición, no alineada al reloj).
 *
 *  La clave llega ya hasheada desde `rateLimitKeyFor()`: aquí nunca se ve una IP.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { RateLimitProvider, RateLimitResult } from './rate-limit.server';

export interface RateLimitRedisConfig {
  url: string;
  token: string;
  /** Prefijo de las claves en Redis (permite compartir la instancia). */
  prefix?: string;
}

export interface UpstashRateLimitProviderOptions extends RateLimitRedisConfig {
  /** Tiempo máximo de espera antes de fallar cerrado. */
  timeoutMs?: number;
  /** Inyectable en tests; por defecto el `fetch` global. */
  fetchImpl?: typeof fetch;
}

/**
 * Incrementa el contador y, sólo en el primer golpe de la ventana, le pone TTL.
 * Devuelve `{contador, ttl_ms}` para calcular `Retry-After` sin otra ida y vuelta.
 */
const CONSUME_SCRIPT = [
  "local current = redis.call('INCR', KEYS[1])",
  "if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end",
  "local ttl = redis.call('PTTL', KEYS[1])",
  'return {current, ttl}',
].join('\n');

/** 1,5 s: el peor caso de un Redis lento no debe colgar la ruta. */
export const DEFAULT_RATE_LIMIT_REDIS_TIMEOUT_MS = 1_500;

const KEY_PREFIX = 'umantai:rl:';

const ENV_PREFIXES = ['BANGELH_', 'UMANTAI_URL_', 'UMANTAI_'] as const;

/**
 * Lee la configuración tolerando los prefijos que inyecta Vercel
 * (`BANGELH_`, `UMANTAI_URL_`, `UMANTAI_`), igual que `getPrefixedEnv`.
 *
 * Acepta `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` y los nombres
 * `KV_REST_API_URL`/`KV_REST_API_TOKEN` que inyecta la integración de Vercel
 * Marketplace (el mismo Upstash por REST).
 *
 * Devuelve `null` si falta alguna de las dos variables: con sólo una, el
 * rate limit seguiría en memoria silenciosamente, así que se avisa.
 */
export function resolveRateLimitRedisConfig(
  env: Record<string, string | undefined> = process.env,
): RateLimitRedisConfig | null {
  const read = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      if (env[key]) return env[key];
      for (const prefix of ENV_PREFIXES) {
        const value = env[`${prefix}${key}`];
        if (value) return value;
      }
    }
    return undefined;
  };

  // `UPSTASH_*` es el nombre documentado; la integración de Vercel Marketplace
  // inyecta `KV_*`, así que se aceptan ambos.
  const url = read('UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL');
  const token = read('UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_TOKEN');

  if (!url && !token) return null;
  if (!url || !token) {
    console.warn(
      '⚠️  Rate limit: se definió sólo una de UPSTASH_REDIS_REST_URL / KV_REST_API_URL ' +
        'y su token (UPSTASH_REDIS_REST_TOKEN / KV_REST_API_TOKEN). ' +
        'Se mantiene el límite en memoria (por instancia).',
    );
    return null;
  }

  return { url: url.replace(/\/+$/, ''), token };
}

export class UpstashRateLimitProvider implements RateLimitProvider {
  readonly name = 'upstash';
  private readonly url: string;
  private readonly token: string;
  private readonly prefix: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: UpstashRateLimitProviderOptions) {
    this.url = options.url.replace(/\/+$/, '');
    this.token = options.token;
    this.prefix = options.prefix ?? KEY_PREFIX;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_RATE_LIMIT_REDIS_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const payload = await this.execute([
      'EVAL',
      CONSUME_SCRIPT,
      '1',
      `${this.prefix}${key}`,
      String(windowMs),
    ]);

    if (!Array.isArray(payload) || typeof payload[0] !== 'number') {
      throw new Error('rate_limit_redis_invalid_response');
    }

    const count = payload[0];
    const ttlMs = typeof payload[1] === 'number' && payload[1] > 0 ? payload[1] : windowMs;
    const allowed = count <= limit;

    return {
      allowed,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil(ttlMs / 1000)),
    };
  }

  /** Ejecuta el comando y devuelve `result`. Cualquier fallo lo resuelve el llamador (fail-closed). */
  private async execute(command: string[]): Promise<unknown> {
    const request = this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(this.timeoutMs),
      cache: 'no-store',
    });

    const response = await withTimeout(request, this.timeoutMs);
    if (!response.ok) {
      throw new Error(`rate_limit_redis_http_${response.status}`);
    }

    const body = (await withTimeout(response.json(), this.timeoutMs)) as {
      result?: unknown;
      error?: unknown;
    };

    if (body.error) {
      // El mensaje de Upstash puede incluir detalles internos: no se propaga.
      throw new Error('rate_limit_redis_error');
    }

    return body.result;
  }
}

/** Limita la espera aunque el `fetch` inyectado ignore la señal de aborto. */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('rate_limit_redis_timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
