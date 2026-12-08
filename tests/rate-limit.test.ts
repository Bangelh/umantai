/**
 * tests/rate-limit.test.ts — límite de tasa con backend sustituible.
 *
 * Cubre el algoritmo en memoria, la ventana, el reset, la degradación a memoria
 * cuando el provider distribuido falla (con enfriamiento) y que la clave no
 * conserve la IP completa.
 *
 * También cubre el provider distribuido de Upstash: lectura de variables con
 * prefijo de Vercel, forma del comando EVAL y traducción de la respuesta a
 * `RateLimitResult`, sin tocar la red.
 */

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  consumeRateLimit,
  enforceRateLimit,
  getRateLimitProviderName,
  MemoryRateLimitProvider,
  rateLimitKeyFor,
  resetRateLimits,
  setRateLimitProvider,
} from '../lib/rate-limit.server';
import {
  resolveRateLimitRedisConfig,
  UpstashRateLimitProvider,
} from '../lib/rate-limit-redis.server';

afterEach(async () => {
  await resetRateLimits();
});

test('permite hasta el límite y luego bloquea con reintento', async () => {
  const provider = new MemoryRateLimitProvider();
  const first = await provider.consume('k', 2, 60_000);
  const second = await provider.consume('k', 2, 60_000);
  const third = await provider.consume('k', 2, 60_000);

  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
  assert.ok(third.retryAfterSeconds >= 1);
});

test('la ventana expira y vuelve a habilitar', async () => {
  const provider = new MemoryRateLimitProvider();
  await provider.consume('k', 1, 10);
  assert.equal((await provider.consume('k', 1, 10)).allowed, false);

  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await provider.consume('k', 1, 10)).allowed, true);
});

test('providers distintos no comparten cupo y reset lo vacía', async () => {
  const provider = new MemoryRateLimitProvider();
  await provider.consume('a', 1, 60_000);
  assert.equal((await provider.consume('b', 1, 60_000)).allowed, true);
  assert.equal((await provider.consume('a', 1, 60_000)).allowed, false);

  await provider.reset();
  assert.equal((await provider.consume('a', 1, 60_000)).allowed, true);
});

test('si el provider distribuido falla, se degrada a memoria en vez de bloquear', async () => {
  setRateLimitProvider({
    name: 'broken',
    async consume() {
      throw new Error('redis down');
    },
  });

  assert.equal(getRateLimitProviderName(), 'broken');
  const request = new Request('https://x.test/api/contact', {
    headers: { 'x-forwarded-for': '1.2.3.4' },
  });

  // El fallo de Redis no debe cortar el tráfico: se sigue contando en memoria.
  const first = await enforceRateLimit(request, 'contact', { limit: 2, windowMs: 60_000 });
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);

  const second = await enforceRateLimit(request, 'contact', { limit: 2, windowMs: 60_000 });
  assert.equal(second.allowed, true);

  const third = await enforceRateLimit(request, 'contact', { limit: 2, windowMs: 60_000 });
  assert.equal(third.allowed, false, 'el cupo en memoria sigue vigente durante la degradación');
  assert.ok(third.retryAfterSeconds >= 1);
});

test('tras un fallo no se reintenta Redis en cada petición (enfriamiento)', async () => {
  let attempts = 0;
  setRateLimitProvider({
    name: 'flaky',
    async consume() {
      attempts += 1;
      throw new Error('redis down');
    },
  });

  const request = new Request('https://x.test/api/search', {
    headers: { 'x-forwarded-for': '9.9.9.9' },
  });

  await enforceRateLimit(request, 'search', { limit: 5, windowMs: 60_000 });
  await enforceRateLimit(request, 'search', { limit: 5, windowMs: 60_000 });
  await enforceRateLimit(request, 'search', { limit: 5, windowMs: 60_000 });

  assert.equal(attempts, 1, 'el provider sólo se intenta una vez por enfriamiento');
});

test('consumeRateLimit cuenta en memoria aunque haya backend distribuido', () => {
  setRateLimitProvider({
    name: 'broken',
    async consume() {
      throw new Error('redis down');
    },
  });

  assert.equal(consumeRateLimit('legacy', 1, 60_000).allowed, true);
  assert.equal(consumeRateLimit('legacy', 1, 60_000).allowed, false);
});

test('la clave agrupa por IP sin guardar la IP completa', () => {
  const a = rateLimitKeyFor(
    new Request('https://x.test', { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } }),
    'contact',
  );
  const b = rateLimitKeyFor(
    new Request('https://x.test', { headers: { 'x-forwarded-for': '203.0.113.9' } }),
    'contact',
  );
  const other = rateLimitKeyFor(
    new Request('https://x.test', { headers: { 'x-forwarded-for': '203.0.113.10' } }),
    'contact',
  );

  assert.equal(a, b);
  assert.notEqual(a, other);
  assert.match(a, /^contact:[a-z0-9]+$/);
  assert.doesNotMatch(a, /203\.0\.113/);
});

test('la configuración de Redis acepta prefijos de Vercel y exige ambos valores', () => {
  assert.equal(resolveRateLimitRedisConfig({}), null);

  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(resolveRateLimitRedisConfig({ UPSTASH_REDIS_REST_URL: 'https://redis.test' }), null);
  } finally {
    console.warn = originalWarn;
  }

  assert.deepEqual(
    resolveRateLimitRedisConfig({
      UMANTAI_URL_UPSTASH_REDIS_REST_URL: 'https://redis.test/',
      UMANTAI_URL_UPSTASH_REDIS_REST_TOKEN: 'token',
    }),
    { url: 'https://redis.test', token: 'token' },
  );

  // La integración Upstash del Marketplace inyecta KV_*.
  assert.deepEqual(
    resolveRateLimitRedisConfig({
      KV_REST_API_URL: 'https://kv.test/',
      KV_REST_API_TOKEN: 'kv-token',
    }),
    { url: 'https://kv.test', token: 'kv-token' },
  );
});

interface RecordedCall {
  command: unknown[];
  init: RequestInit;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function recordingFetch(respond: (command: unknown[]) => Response): {
  fetchImpl: typeof fetch;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const command = JSON.parse(String(init?.body)) as unknown[];
    calls.push({ command, init: init ?? {} });
    return respond(command);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

test('el provider Upstash consume con un EVAL atómico sobre la clave hasheada', async () => {
  let hits = 0;
  const { fetchImpl, calls } = recordingFetch(() => {
    hits += 1;
    return hits === 1 ? jsonResponse({ result: [1, 60_000] }) : jsonResponse({ result: [3, 45_000] });
  });

  const provider = new UpstashRateLimitProvider({
    url: 'https://redis.test/',
    token: 'secret',
    fetchImpl,
  });

  const first = await provider.consume('contact:abc', 2, 60_000);
  assert.deepEqual(first, { allowed: true, remaining: 1, retryAfterSeconds: 0 });

  const blocked = await provider.consume('contact:abc', 2, 60_000);
  assert.deepEqual(blocked, { allowed: false, remaining: 0, retryAfterSeconds: 45 });

  assert.equal(calls.length, 2);
  const [firstCall] = calls;
  assert.equal(firstCall.command[0], 'EVAL');
  assert.match(String(firstCall.command[1]), /PEXPIRE/);
  assert.equal(firstCall.command[2], '1');
  assert.equal(firstCall.command[3], 'umantai:rl:contact:abc');
  assert.equal(firstCall.command[4], '60000');

  const headers = firstCall.init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer secret');
});

test('los errores del provider Upstash se propagan y la ruta degrada a memoria', async () => {
  const httpError = new UpstashRateLimitProvider({
    url: 'https://redis.test',
    token: 't',
    fetchImpl: (async () => new Response('boom', { status: 500 })) as unknown as typeof fetch,
  });
  await assert.rejects(() => httpError.consume('k', 1, 60_000), /rate_limit_redis_http_500/);

  const remoteError = new UpstashRateLimitProvider({
    url: 'https://redis.test',
    token: 't',
    fetchImpl: (async () => jsonResponse({ error: 'detalle interno' })) as unknown as typeof fetch,
  });
  await assert.rejects(() => remoteError.consume('k', 1, 60_000), /rate_limit_redis_error/);

  const hanging = new UpstashRateLimitProvider({
    url: 'https://redis.test',
    token: 't',
    timeoutMs: 10,
    fetchImpl: (() => new Promise<Response>(() => {})) as unknown as typeof fetch,
  });
  await assert.rejects(() => hanging.consume('k', 1, 60_000), /rate_limit_redis_timeout/);

  setRateLimitProvider(httpError);
  const result = await enforceRateLimit(
    new Request('https://x.test/api/contact', { headers: { 'x-forwarded-for': '1.2.3.4' } }),
    'contact',
    { limit: 5, windowMs: 60_000 },
  );
  assert.deepEqual(result, { allowed: true, remaining: 4, retryAfterSeconds: 0 });
});

test('enforceRateLimit usa la ventana pedida', async () => {
  const request = new Request('https://x.test/api/contact', {
    headers: { 'x-forwarded-for': '198.51.100.5' },
  });
  assert.equal((await enforceRateLimit(request, 's', { limit: 1, windowMs: 60_000 })).allowed, true);
  const blocked = await enforceRateLimit(request, 's', { limit: 1, windowMs: 60_000 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
});
