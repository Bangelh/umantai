/**
 * tests/payment-proof.integration.test.ts — PostgreSQL REAL (efímero, local).
 *
 * El comprobante de pago dejó de ser una imagen pública: se guarda como
 * `private/…` y sólo se lee por la ruta autenticada de la tienda. Este test
 * cubre las dos mitades de esa decisión, con sesiones reales de Better Auth:
 *
 *   · `/api/media/<key>` responde 404 para un comprobante privado y también
 *     para un comprobante legacy que sigue referenciado por un pedido.
 *   · `/api/merchant/stores/:storeId/orders/:orderId/proof` responde 200 con
 *     los bytes exactos para el dueño de la tienda, 401 sin sesión y 403 para
 *     otra tienda.
 *
 * Nunca lee DATABASE_URL ni toca staging/Producción: el helper crea su propio
 * cluster en localhost y lo borra al terminar.
 */

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { closeDbPools } from '../lib/db-driver.server';
import { startTestDatabase, type EmbeddedTestDatabase } from './helpers/embedded-postgres';

type Stores = typeof import('../lib/stores.server');
type Storage = typeof import('../lib/storage.server');
type Platform = typeof import('../lib/platform-db.server');
type AuthModule = typeof import('../lib/auth.server');
type MediaRoute = typeof import('../app/api/media/[...key]/route');
type ProofRoute = typeof import('../app/api/merchant/stores/[storeId]/orders/[orderId]/proof/route');

let database: EmbeddedTestDatabase;
let stores: Stores;
let storage: Storage;
let platform: Platform;
let authModule: AuthModule;
let mediaRoute: MediaRoute;
let proofRoute: ProofRoute;

const PASSWORD = 'uma-ntai-test-123456';

// PNG real de 8×8: sharp lo convierte a WebP al subirlo como comprobante nuevo.
const PNG_BYTES = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWPgqjiBFTEMLQkADShSgdHoYMoAAAAASUVORK5CYII=',
    'base64',
  ),
);

interface TestUser {
  id: string;
  email: string;
  cookie: string;
}

interface TestStore {
  id: string;
  slug: string;
}

const ownerA = {} as TestUser;
const ownerB = {} as TestUser;
const storeA = {} as TestStore;
const storeB = {} as TestStore;

let privateKey = '';
let privateStoredBytes: Uint8Array = new Uint8Array();
let privateOrderId = '';
let legacyKey = '';
let legacyOrderId = '';

before(async () => {
  database = await startTestDatabase();

  process.env.DB_DRIVER = 'pg';
  process.env.POSTGRES_URL_NON_POOLING = database.url;
  process.env.APP_ENV = 'test';
  process.env.BETTER_AUTH_SECRET = 'integration-secret-'.padEnd(48, 'x');
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
  process.env.NEXT_PUBLIC_SERVER_URL = 'http://localhost:3000';
  delete process.env.VERCEL_ENV;

  stores = await import('../lib/stores.server');
  storage = await import('../lib/storage.server');
  platform = await import('../lib/platform-db.server');
  authModule = await import('../lib/auth.server');
  mediaRoute = await import('../app/api/media/[...key]/route');
  proofRoute = await import(
    '../app/api/merchant/stores/[storeId]/orders/[orderId]/proof/route'
  );

  Object.assign(ownerA, await signUp('proof-a@example.invalid', 'Comprobante A'));
  Object.assign(ownerB, await signUp('proof-b@example.invalid', 'Comprobante B'));
  Object.assign(storeA, await makeStore(ownerA, 'Tienda Comprobante A', 'tienda-comprobante-a'));
  Object.assign(storeB, await makeStore(ownerB, 'Tienda Comprobante B', 'tienda-comprobante-b'));

  // Comprobante nuevo: privado, guardado en la base.
  const privateAsset = await storage.putImage({
    scope: 'store_banner',
    visibility: 'private',
    file: imageFile(),
    userId: null,
    storeId: storeA.id,
  });
  privateKey = privateAsset.key;
  assert.match(privateKey, /^private\/store_banner\//);
  privateStoredBytes = (await storage.getMedia(privateKey))?.bytes ?? new Uint8Array();
  assert.ok(privateStoredBytes.length > 0);

  // Comprobante legacy: público en su origen, pero referenciado por un pedido.
  legacyKey = `store_banner/${storeA.id}/${randomUUID()}.png`;
  await platform.requirePlatformSql()`
    INSERT INTO media_assets (scope, object_key, mime, size_bytes, data, storage_driver, store_id)
    VALUES ('store_banner', ${legacyKey}, 'image/png', ${PNG_BYTES.byteLength},
            ${Buffer.from(PNG_BYTES)}, 'db', ${storeA.id}::uuid)
  `;

  privateOrderId = randomUUID();
  await makeOrder(storeA.id, privateOrderId, {
    paymentProof: {
      key: privateKey,
      url: `/api/merchant/stores/${storeA.id}/orders/${privateOrderId}/proof`,
      status: 'submitted',
    },
  });
  // Los comprobantes anteriores sólo guardaban la URL: la ruta debe derivar la
  // key de `/api/media/<key>` y seguir mostrándolos.
  legacyOrderId = randomUUID();
  await makeOrder(storeA.id, legacyOrderId, {
    paymentProof: { url: `/api/media/${legacyKey}`, status: 'submitted' },
  });
});

after(async () => {
  await authModule?.closeAuthPool().catch(() => undefined);
  await closeDbPools();
  if (database) await database.stop();
});

// =============================================================================
//  HELPERS
// =============================================================================

async function signUp(email: string, name: string): Promise<TestUser> {
  const response = await authModule.getAuthServer().handler(
    new Request('http://localhost:3000/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({ email, password: PASSWORD, name }),
    }),
  );

  const body = (await response.json().catch(() => null)) as
    | { user?: { id?: string }; message?: string }
    | null;
  assert.equal(response.status, 200, `sign-up falló: ${JSON.stringify(body)}`);
  assert.ok(body?.user?.id, 'sign-up no devolvió user.id');

  return { id: String(body.user.id), email, cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] };
}

async function makeStore(owner: TestUser, name: string, slug: string): Promise<TestStore> {
  const created = await stores.createStoreForOwner({
    ownerUserId: owner.id,
    name,
    slug,
    category: 'test',
    address: `Av. Test ${slug}`,
    latitude: -12.0464,
    longitude: -77.0428,
  });
  return { id: created.id, slug: created.slug };
}

function imageFile(): File {
  return new File([PNG_BYTES as unknown as BlobPart], 'comprobante.png', { type: 'image/png' });
}

async function makeOrder(
  storeId: string,
  orderId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await platform.requirePlatformSql()`
    INSERT INTO orders (id, store_id, contact_email, fulfillment_type, status, metadata)
    VALUES (${orderId}::uuid, ${storeId}::uuid, 'cliente@example.invalid', 'pickup_counter',
            'pending_payment', ${JSON.stringify(metadata)}::jsonb)
  `;
}

/** Sesión real: la cookie que devolvió Better Auth en el sign-up. */
function sessionHeaders(user: TestUser): Headers {
  return new Headers({ cookie: user.cookie });
}

function mediaGet(key: string) {
  return mediaRoute.GET(new Request(`http://localhost:3000/api/media/${key}`), {
    params: Promise.resolve({ key: key.split('/') }),
  });
}

function proofGet(storeId: string, orderId: string, user?: TestUser) {
  return proofRoute.GET(
    new Request(
      `http://localhost:3000/api/merchant/stores/${storeId}/orders/${orderId}/proof`,
      { headers: user ? sessionHeaders(user) : undefined },
    ),
    { params: Promise.resolve({ storeId, orderId }) },
  );
}

// =============================================================================
//  COMPROBANTE PRIVADO
// =============================================================================

test('privado: /api/media responde 404 aunque se conozca la key', async () => {
  assert.equal(await storage.getPublicMedia(privateKey), null);

  const response = await mediaGet(privateKey);
  assert.equal(response.status, 404);
  assert.equal(((await response.json()) as { error?: string }).error, 'Imagen no encontrada.');
});

test('privado: la tienda dueña lo lee con 200 y los bytes exactos', async () => {
  const response = await proofGet(storeA.id, privateOrderId, ownerA);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Array.from(new Uint8Array(await response.arrayBuffer())), Array.from(privateStoredBytes));
});

test('privado: sin sesión es 401 y otra tienda es 403', async () => {
  const anonymous = await proofGet(storeA.id, privateOrderId);
  assert.equal(anonymous.status, 401);
  assert.equal(((await anonymous.json()) as { code?: string }).code, 'not_authenticated');

  const intruder = await proofGet(storeA.id, privateOrderId, ownerB);
  assert.equal(intruder.status, 403);
  assert.equal(((await intruder.json()) as { code?: string }).code, 'store_forbidden');
});

test('privado: el dueño de otra tienda no puede leerlo aunque conozca los UUID', async () => {
  const response = await proofGet(storeB.id, privateOrderId, ownerA);
  // `requireStoreAccess` corre antes de buscar el pedido: nunca filtra bytes.
  assert.equal(response.status, 403);
  assert.equal(((await response.json()) as { code?: string }).code, 'store_forbidden');
  assert.notEqual(response.headers.get('content-type'), 'image/png');
});

// =============================================================================
//  COMPROBANTE LEGACY
// =============================================================================

test('legacy: /api/media sigue devolviendo 404 si el pedido lo referencia', async () => {
  assert.equal(await storage.getPublicMedia(legacyKey), null);

  const response = await mediaGet(legacyKey);
  assert.equal(response.status, 404);
});

test('legacy: la tienda lo lee por la ruta autenticada derivando la key de la URL', async () => {
  const response = await proofGet(storeA.id, legacyOrderId, ownerA);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(Array.from(new Uint8Array(await response.arrayBuffer())), Array.from(PNG_BYTES));
});
