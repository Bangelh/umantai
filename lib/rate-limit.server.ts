/**
 * lib/rate-limit.server.ts — límite de tasa con backend sustituible.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUÉ UNA INTERFAZ
 *
 *  Antes el límite era un `Map` suelto dentro de las rutas: cambiar a Redis/KV
 *  obligaba a tocar todas. Ahora las rutas llaman `enforceRateLimit(request,
 *  scope, options)` y el backend se elige en un solo lugar.
 *
 *  · `memory` (default sin Redis): sin dependencias ni costo. Suficiente para
 *    desarrollo, staging y una sola réplica. NO es global: con N réplicas cada
 *    una lleva su cuenta, así que el límite efectivo se multiplica por N.
 *  · `upstash`: Redis distribuido por REST (ver `rate-limit-redis.server.ts`).
 *    Se activa solo cuando existen `UPSTASH_REDIS_REST_URL` y
 *    `UPSTASH_REDIS_REST_TOKEN`; si faltan, se queda en memoria. Cualquier otra
 *    implementación de `RateLimitProvider` entra por `setRateLimitProvider()`.
 *
 *  El algoritmo tampoco cambia de forma entre backends: la ventana arranca en la
 *  primera petición y `Retry-After` se calcula desde el TTL restante.
 *
 *  DEGRADACIÓN: si el provider distribuido falla, la petición NO se bloquea ni
 *  se deja pasar sin límite: se sigue contando con el provider en memoria y se
 *  emite un evento seguro (sin IP ni clave). El cupo vuelve a ser por instancia
 *  mientras dure el fallo, que es justo el comportamiento previo a Redis.
 *
 *  ENFRIAMIENTO: tras un fallo no se reintenta Redis en cada petición (cada
 *  intento cuesta hasta el timeout del provider), sino al cabo de
 *  `RATE_LIMIT_DEGRADED_COOLDOWN_MS`. Así una caída no suma latencia a todo el
 *  tráfico ni multiplica las llamadas al servicio caído.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { logSecurityEvent } from './observability.server';
import {
  resolveRateLimitRedisConfig,
  UpstashRateLimitProvider,
} from './rate-limit-redis.server';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimitProvider {
  /** Nombre estable para logs (`memory`, `redis`, `kv`…). */
  readonly name: string;
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
  reset?(): Promise<void>;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_KEYS = 5_000;

/**
 * Provider en memoria. Se mantiene como clase (no como funciones sueltas) para
 * poder instanciar uno limpio en tests y para que el estado no sea global
 * implícito.
 */
export class MemoryRateLimitProvider implements RateLimitProvider {
  readonly name = 'memory';
  private buckets = new Map<string, Bucket>();

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    return this.consumeSync(key, limit, windowMs);
  }

  /** Misma cuenta sin promesa: es el único backend síncrono y sirve de fallback. */
  consumeSync(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const existing = this.buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (this.buckets.size > MAX_KEYS) this.pruneExpired(now);
      return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: 0,
    };
  }

  async reset(): Promise<void> {
    this.buckets.clear();
  }

  private pruneExpired(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
      if (this.buckets.size <= MAX_KEYS / 2) break;
    }
  }
}

const memoryProvider = new MemoryRateLimitProvider();

/**
 * Provider elegido al importar el módulo: Redis si está configurado, memoria si
 * no. Se resuelve una sola vez para no releer el entorno en cada petición.
 */
const configuredProvider: RateLimitProvider = (() => {
  const config = resolveRateLimitRedisConfig();
  return config ? new UpstashRateLimitProvider(config) : memoryProvider;
})();

let activeProvider: RateLimitProvider = configuredProvider;

/** Cuánto se espera antes de volver a intentar el backend distribuido caído. */
export const RATE_LIMIT_DEGRADED_COOLDOWN_MS = 30_000;

/** Momento (epoch ms) hasta el que se usa memoria sin intentar el distribuido. */
let distributedUnavailableUntil = 0;

/**
 * Sustituye el backend. Una implementación distribuida debe ser idempotente y
 * devolver los mismos campos. Se llama una sola vez al arrancar el proceso.
 */
export function setRateLimitProvider(provider: RateLimitProvider): void {
  activeProvider = provider;
  distributedUnavailableUntil = 0;
}

export function getRateLimitProviderName(): string {
  return activeProvider.name;
}

/** Para tests: vuelve al provider en memoria y lo vacía. */
export async function resetRateLimits(): Promise<void> {
  activeProvider = memoryProvider;
  distributedUnavailableUntil = 0;
  await memoryProvider.reset();
}

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  /** Clave explícita (p. ej. `media:<userId>`) en vez de IP + scope. */
  key?: string;
}

/**
 * Consume una unidad del cupo. Nunca lanza: si el provider distribuido falla,
 * se sigue contando en memoria y se emite un evento seguro.
 */
export async function enforceRateLimit(
  request: Request,
  scope: string,
  options: RateLimitOptions = {},
): Promise<RateLimitResult> {
  const limit = options.limit ?? 60;
  const windowMs = options.windowMs ?? 60_000;
  const key = options.key ?? rateLimitKeyFor(request, scope);

  // Memoria por configuración o por enfriamiento tras un fallo: no se toca Redis.
  if (activeProvider === memoryProvider || Date.now() < distributedUnavailableUntil) {
    return memoryProvider.consumeSync(key, limit, windowMs);
  }

  try {
    return await activeProvider.consume(key, limit, windowMs);
  } catch {
    distributedUnavailableUntil = Date.now() + RATE_LIMIT_DEGRADED_COOLDOWN_MS;
    logSecurityEvent('rate_limit_provider_failed', {
      scope,
      provider: activeProvider.name,
      fallback: 'memory',
      requestId: request.headers.get('x-request-id'),
    });
    return memoryProvider.consumeSync(key, limit, windowMs);
  }
}

/**
 * Compatibilidad síncrona para scripts y tests que ya usaban `consumeRateLimit`.
 * Las rutas deben usar `enforceRateLimit` (async): esta variante no puede esperar
 * a Redis, así que siempre cuenta en memoria local (igual que la degradación).
 */
export function consumeRateLimit(key: string, limit = 60, windowMs = 60_000): RateLimitResult {
  return memoryProvider.consumeSync(key, limit, windowMs);
}

/**
 * Clave por ruta + IP. Se guarda solo el hash corto de la IP para no conservar
 * direcciones completas en memoria/logs; el objetivo es contar, no identificar.
 */
export function rateLimitKeyFor(request: Request, scope: string): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = forwarded || request.headers.get('x-real-ip') || 'unknown';
  return `${scope}:${hashKey(ip)}`;
}

/** Hash no criptográfico y estable: suficiente para agrupar por cliente. */
function hashKey(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
