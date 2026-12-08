/**
 * tests/public-endpoint-rate-limit.test.ts — cupo en los endpoints públicos de
 * catálogo, geo y datos de pago.
 *
 * Regresión: estos GET no tenían ninguna puerta. Cualquiera podía golpearlos en
 * bucle y cada petición terminaba en una consulta a Postgres (o en el catálogo
 * de ubigeo), sin freno por cliente.
 *
 * Se agota el cupo con `consumeRateLimit` (mismo contador en memoria que usa la
 * puerta) y se comprueba que la petición siguiente recibe 429 sin llegar a la
 * base. El 503 del final verifica el orden: el límite corre ANTES de exigir base.
 */

import './helpers/preview-env';

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { consumeRateLimit, rateLimitKeyFor, resetRateLimits } from '../lib/rate-limit.server';

const { GET: getCatalogOverrides } = await import('../app/api/catalog/overrides/route');
const { GET: getBrands } = await import('../app/api/brands/route');
const { GET: getUbigeo } = await import('../app/api/geo/ubigeo/route');

const IP = '203.0.113.42';

function request(path: string, ip = IP): Request {
  return new Request(`https://x.test${path}`, { headers: { 'x-forwarded-for': ip } });
}

/** Deja el cupo del scope a cero para esa IP, como si el cliente hubiera insistido. */
function exhaust(scope: string, limit: number, ip = IP): void {
  const key = rateLimitKeyFor(request('/', ip), scope);
  for (let attempt = 0; attempt < limit; attempt += 1) {
    consumeRateLimit(key, limit, 60_000);
  }
}

afterEach(async () => {
  await resetRateLimits();
});

test('GET /api/catalog/overrides bloquea al agotar el cupo sin tocar la base', async () => {
  exhaust('catalog-overrides', 240);

  const response = await getCatalogOverrides(request('/api/catalog/overrides'));

  assert.equal(response.status, 429);
  const body = (await response.json()) as { ok?: boolean; code?: string };
  assert.equal(body.ok, false);
  assert.equal(body.code, 'rate_limited');
  assert.ok(Number(response.headers.get('retry-after')) > 0);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('GET /api/brands tiene su propio cupo y no consume el de otro endpoint', async () => {
  exhaust('catalog-brands', 120);

  const brands = await getBrands(request('/api/brands'));
  assert.equal(brands.status, 429);

  // Otra ruta pública, misma IP: su contador sigue intacto (no es 429).
  const ubigeo = await getUbigeo(request('/api/geo/ubigeo'));
  assert.notEqual(ubigeo.status, 429);
});

test('el límite corre antes de exigir base de datos', async () => {
  const response = await getUbigeo(request('/api/geo/ubigeo', '198.51.100.7'));

  // Sin base configurada/en alcanzable responde 503, no 429: la puerta dejó pasar.
  assert.equal(response.status, 503);
  const body = (await response.json()) as { ok?: boolean; code?: string };
  assert.equal(body.ok, false);
  assert.notEqual(body.code, 'rate_limited');
});
