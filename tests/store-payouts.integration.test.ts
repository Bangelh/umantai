/**
 * tests/store-payouts.integration.test.ts — PostgreSQL REAL (efímero, local).
 *
 * Prueba el flujo completo de control de pagos a tiendas:
 *   · el listado solo cuenta pedidos pagados en línea (Mercado Pago, modo real,
 *     no cancelados/reembolsados) y no los pagos manuales, simulados o sandbox;
 *   · registrar un pago es atómico y suma los totales de los pedidos elegidos;
 *   · un pedido no se puede pagar dos veces ni cruzar de tienda;
 *   · deshacer un pago devuelve los pedidos a pendientes;
 *   · las rutas exigen autenticación de administración.
 *
 * Nunca lee DATABASE_URL ni toca staging/Producción: usa el cluster de test.
 */

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { closeDbPools } from '../lib/db-driver.server';
import type { StorePayoutsOverview } from '../lib/store-payouts';
import { startTestDatabase, type EmbeddedTestDatabase } from './helpers/embedded-postgres';

type PayoutsRoute = typeof import('../app/api/admin/payouts/route');
type PayoutRoute = typeof import('../app/api/admin/payouts/[payoutId]/route');
type PayoutRequestRoute = typeof import('../app/api/admin/payouts/requests/[requestId]/route');
type PayoutsServer = typeof import('../lib/store-payouts.server');
type Platform = typeof import('../lib/platform-db.server');

let database: EmbeddedTestDatabase;
let platform: Platform;
let payoutsRoute: PayoutsRoute;
let payoutRoute: PayoutRoute;
let payoutRequestRoute: PayoutRequestRoute;
let payoutsServer: PayoutsServer;

const ADMIN_SECRET = 'integration-payouts-secret-1234567890';

interface OrderRef {
  id: string;
  number: string;
}

const state: {
  storeA: string;
  storeB: string;
  online1: OrderRef;
  online2: OrderRef;
  otherStoreOrder: OrderRef;
  payout1Id: string;
} = {
  storeA: '',
  storeB: '',
  online1: { id: '', number: '' },
  online2: { id: '', number: '' },
  otherStoreOrder: { id: '', number: '' },
  payout1Id: '',
};

before(async () => {
  database = await startTestDatabase();

  process.env.DB_DRIVER = 'pg';
  process.env.POSTGRES_URL_NON_POOLING = database.url;
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  process.env.APP_ENV = 'test';
  process.env.ADMIN_API_SECRET = ADMIN_SECRET;
  delete process.env.VERCEL_ENV;

  platform = await import('../lib/platform-db.server');
  payoutsRoute = await import('../app/api/admin/payouts/route');
  payoutRoute = await import('../app/api/admin/payouts/[payoutId]/route');
  payoutRequestRoute = await import('../app/api/admin/payouts/requests/[requestId]/route');
  payoutsServer = await import('../lib/store-payouts.server');

  state.storeA = await makeStore('Tienda Pago A', 'tienda-pago-a');
  state.storeB = await makeStore('Tienda Pago B', 'tienda-pago-b');
  await makeOwner('user-owner-a', 'owner-a@example.invalid', state.storeA);
  await makeOwner('user-owner-b', 'owner-b@example.invalid', state.storeB);

  state.online1 = await makeOrder(state.storeA, { total: 30 });
  state.online2 = await makeOrder(state.storeA, { total: 20.5 });
  await makeOrder(state.storeA, { total: 40, source: 'store_review' });
  await makeOrder(state.storeA, { total: 25, source: 'simulation' });
  await makeOrder(state.storeA, { total: 35, source: 'mercadopago', liveMode: false });
  await makeOrder(state.storeA, { total: 15, source: 'mercadopago', status: 'cancelled' });
  state.otherStoreOrder = await makeOrder(state.storeB, { total: 10 });
});

after(async () => {
  await closeDbPools();
  if (database) await database.stop();
});

async function makeStore(name: string, slug: string): Promise<string> {
  const sql = platform.requirePlatformSql();
  const rows = (await sql`
    INSERT INTO stores (name, slug, category, active)
    VALUES (${name}, ${slug}, 'test', FALSE)
    RETURNING id
  `) as Array<Record<string, unknown>>;
  return String(rows[0].id);
}

async function makeOwner(userId: string, email: string, storeId: string): Promise<void> {
  const sql = platform.requirePlatformSql();
  await sql`
    INSERT INTO users (id, name, email)
    VALUES (${userId}, 'Owner', ${email})
    ON CONFLICT (id) DO NOTHING
  `;
  await sql`
    INSERT INTO store_members (store_id, user_id, role)
    VALUES (${storeId}::uuid, ${userId}, 'owner')
    ON CONFLICT (store_id, user_id) DO NOTHING
  `;
}

async function makeOrder(
  storeId: string,
  options: {
    total?: number;
    source?: string | null;
    liveMode?: boolean;
    status?: string;
    paymentStatus?: string;
  } = {},
): Promise<OrderRef> {
  const sql = platform.requirePlatformSql();
  const total = options.total ?? 10;
  const metadata =
    options.source === null
      ? {}
      : { payment: { source: options.source ?? 'mercadopago', liveMode: options.liveMode ?? true } };
  const rows = (await sql`
    INSERT INTO orders (
      store_id, contact_email, fulfillment_type, status, payment_status,
      payment_method, currency, subtotal, total, metadata
    )
    VALUES (
      ${storeId}::uuid, 'cliente@example.invalid', 'pickup_counter',
      ${options.status ?? 'confirmed'}::order_status,
      ${options.paymentStatus ?? 'paid'}::payment_status,
      'visa', 'PEN', ${total}, ${total}, ${JSON.stringify(metadata)}::jsonb
    )
    RETURNING id, order_number
  `) as Array<Record<string, unknown>>;
  return { id: String(rows[0].id), number: String(rows[0].order_number) };
}

function adminHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { 'x-admin-token': ADMIN_SECRET, ...extra };
}

async function getOverview(): Promise<StorePayoutsOverview & { ok: boolean }> {
  const response = await payoutsRoute.GET(
    new Request('http://localhost:3000/api/admin/payouts', { headers: adminHeaders() }),
  );
  assert.equal(response.status, 200);
  return (await response.json()) as StorePayoutsOverview & { ok: boolean };
}

async function postPayout(body: Record<string, unknown>, withToken = true) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (withToken) headers['x-admin-token'] = ADMIN_SECRET;
  return payoutsRoute.POST(
    new Request('http://localhost:3000/api/admin/payouts', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function deletePayout(payoutId: string, withToken = true) {
  const headers = withToken ? adminHeaders() : {};
  return payoutRoute.DELETE(
    new Request(`http://localhost:3000/api/admin/payouts/${payoutId}`, {
      method: 'DELETE',
      headers,
    }),
    { params: Promise.resolve({ payoutId }) },
  );
}

// =============================================================================
//  LISTADO
// =============================================================================

test('el listado exige autenticación de administración', async () => {
  const response = await payoutsRoute.GET(
    new Request('http://localhost:3000/api/admin/payouts'),
  );
  assert.equal(response.status, 401);
});

test('solo cuenta pedidos pagados en línea, reales y no cancelados', async () => {
  const overview = await getOverview();
  assert.equal(overview.stores.length, 2);

  const storeA = overview.stores.find((store) => store.storeId === state.storeA);
  assert.ok(storeA, 'falta la tienda A en pendientes');
  assert.equal(storeA.pendingCount, 2);
  assert.equal(storeA.pendingCents, 5050);
  assert.ok(!storeA.orders.some((order) => order.orderId === state.otherStoreOrder.id));

  const storeB = overview.stores.find((store) => store.storeId === state.storeB);
  assert.ok(storeB, 'falta la tienda B en pendientes');
  assert.equal(storeB.pendingCount, 1);
  assert.equal(storeB.pendingCents, 1000);

  assert.equal(overview.totals.pendingCents, 6050);
  assert.equal(overview.totals.paidOutCents, 0);
  assert.deepEqual(overview.payouts, []);
  assert.deepEqual(overview.requests, []);
});

test('la tienda ve su saldo pendiente y puede solicitar el depósito una sola vez', async () => {
  const balance = await payoutsServer.getStorePayoutBalanceForUser('user-owner-a', state.storeA);
  assert.equal(balance.pendingCents, 5050);
  assert.equal(balance.pendingCount, 2);
  assert.equal(balance.openRequest, null);

  // Otra tienda no puede ver ni pedir este saldo.
  await assert.rejects(() =>
    payoutsServer.getStorePayoutBalanceForUser('user-owner-b', state.storeA),
  );
  await assert.rejects(() =>
    payoutsServer.requestStorePayoutForUser('user-owner-b', state.storeA),
  );

  const first = await payoutsServer.requestStorePayoutForUser('user-owner-a', state.storeA);
  assert.equal(first.created, true);
  assert.equal(first.request.status, 'requested');
  assert.equal(first.request.amountCents, 5050);
  assert.equal(first.request.storeId, state.storeA);

  const second = await payoutsServer.requestStorePayoutForUser('user-owner-a', state.storeA);
  assert.equal(second.created, false);
  assert.equal(second.request.id, first.request.id);

  const overview = await getOverview();
  assert.equal(overview.requests.length, 1);
  assert.equal(overview.requests[0].id, first.request.id);
  assert.equal(overview.requests[0].storeId, state.storeA);
  assert.equal(overview.requests[0].storeName, 'Tienda Pago A');
});

// =============================================================================
//  REGISTRO DE PAGOS
// =============================================================================

test('valida los datos del pago antes de llamar a la base', async () => {
  const badMethod = await postPayout({
    storeId: state.storeA,
    orderIds: [state.online1.id],
    method: 'bitcoin',
  });
  assert.equal(badMethod.status, 400);

  const emptyOrders = await postPayout({
    storeId: state.storeA,
    orderIds: [],
    method: 'yape',
  });
  assert.equal(emptyOrders.status, 400);

  const unknownStore = await postPayout({
    storeId: randomUUID(),
    orderIds: [state.online1.id],
    method: 'yape',
  });
  assert.equal(unknownStore.status, 404);
  assert.equal(((await unknownStore.json()) as { code?: string }).code, 'store_not_found');
});

test('registra un pago parcial y actualiza lo pendiente', async () => {
  const response = await postPayout({
    storeId: state.storeA,
    orderIds: [state.online1.id],
    method: 'yape',
    reference: 'YAPE-123',
    note: 'Pago parcial',
  });
  assert.equal(response.status, 201);
  const payload = (await response.json()) as {
    ok: boolean;
    payout: { id: string; amountCents: number; orderCount: number; method: string };
  };
  assert.equal(payload.ok, true);
  assert.equal(payload.payout.amountCents, 3000);
  assert.equal(payload.payout.orderCount, 1);
  assert.equal(payload.payout.method, 'yape');
  state.payout1Id = payload.payout.id;

  const overview = await getOverview();
  const storeA = overview.stores.find((store) => store.storeId === state.storeA);
  assert.ok(storeA);
  assert.equal(storeA.pendingCount, 1);
  assert.equal(storeA.pendingCents, 2050);
  // Registrar el pago atiende la solicitud abierta de la tienda.
  assert.equal(overview.requests.length, 0);

  assert.equal(overview.payouts.length, 1);
  const payout = overview.payouts[0];
  assert.equal(payout.amountCents, 3000);
  assert.equal(payout.reference, 'YAPE-123');
  assert.equal(payout.note, 'Pago parcial');
  assert.deepEqual(payout.orderNumbers, [state.online1.number]);
  assert.equal(overview.totals.pendingCents, 3050);
  assert.equal(overview.totals.paidOutCents, 3000);
});

test('no permite pagar dos veces un pedido ni cruzar de tienda', async () => {
  const duplicate = await postPayout({
    storeId: state.storeA,
    orderIds: [state.online1.id, state.online2.id],
    method: 'plin',
  });
  assert.equal(duplicate.status, 409);
  assert.equal(
    ((await duplicate.json()) as { code?: string }).code,
    'payout_order_not_eligible',
  );

  const foreignOrder = await postPayout({
    storeId: state.storeA,
    orderIds: [state.otherStoreOrder.id],
    method: 'yape',
  });
  assert.equal(foreignOrder.status, 409);

  const wrongStore = await postPayout({
    storeId: state.storeB,
    orderIds: [state.online1.id],
    method: 'yape',
  });
  assert.equal(wrongStore.status, 409);

  // El intento fallido fue atómico: online2 sigue pendiente.
  const overview = await getOverview();
  const storeA = overview.stores.find((store) => store.storeId === state.storeA);
  assert.ok(storeA);
  assert.equal(storeA.pendingCents, 2050);
  assert.equal(overview.payouts.length, 1);

  const rest = await postPayout({
    storeId: state.storeA,
    orderIds: [state.online2.id],
    method: 'transfer',
    reference: 'BCP-999',
  });
  assert.equal(rest.status, 201);
  const restPayload = (await rest.json()) as { payout: { amountCents: number } };
  assert.equal(restPayload.payout.amountCents, 2050);

  const after = await getOverview();
  assert.ok(!after.stores.some((store) => store.storeId === state.storeA));
  assert.equal(after.totals.pendingCents, 1000);
  assert.equal(after.payouts.length, 2);
});

// =============================================================================
//  DESHACER
// =============================================================================

test('deshacer un pago devuelve sus pedidos a pendientes', async () => {
  const anonymous = await deletePayout(state.payout1Id, false);
  assert.equal(anonymous.status, 401);

  const undone = await deletePayout(state.payout1Id);
  assert.equal(undone.status, 200);

  const overview = await getOverview();
  const storeA = overview.stores.find((store) => store.storeId === state.storeA);
  assert.ok(storeA, 'la tienda A debe volver a pendientes');
  assert.equal(storeA.pendingCount, 1);
  assert.equal(storeA.pendingCents, 3000);
  assert.deepEqual(
    storeA.orders.map((order) => order.orderId),
    [state.online1.id],
  );
  assert.equal(overview.payouts.length, 1);

  const again = await postPayout({
    storeId: state.storeA,
    orderIds: [state.online1.id],
    method: 'cash',
  });
  assert.equal(again.status, 201);

  const missing = await deletePayout(randomUUID());
  assert.equal(missing.status, 404);
  assert.equal(((await missing.json()) as { code?: string }).code, 'payout_not_found');
});

test('el admin puede descartar una solicitud de depósito', async () => {
  const balance = await payoutsServer.getStorePayoutBalanceForUser('user-owner-b', state.storeB);
  assert.equal(balance.pendingCents, 1000);
  const requested = await payoutsServer.requestStorePayoutForUser('user-owner-b', state.storeB);
  assert.equal(requested.created, true);
  assert.equal(requested.request.amountCents, 1000);

  const before = await getOverview();
  assert.equal(before.requests.length, 1);

  const anonymous = await payoutRequestRoute.DELETE(
    new Request(`http://localhost:3000/api/admin/payouts/requests/${requested.request.id}`, {
      method: 'DELETE',
    }),
    { params: Promise.resolve({ requestId: requested.request.id }) },
  );
  assert.equal(anonymous.status, 401);

  const dismissed = await payoutRequestRoute.DELETE(
    new Request(`http://localhost:3000/api/admin/payouts/requests/${requested.request.id}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    }),
    { params: Promise.resolve({ requestId: requested.request.id }) },
  );
  assert.equal(dismissed.status, 200);

  const after = await getOverview();
  assert.equal(after.requests.length, 0);
  const afterBalance = await payoutsServer.getStorePayoutBalanceForUser('user-owner-b', state.storeB);
  assert.equal(afterBalance.openRequest, null);
});
