/**
 * tests/payment-webhook.integration.test.ts — webhook de Mercado Pago completo.
 *
 * Usa PostgreSQL real y efímero (nunca Producción) y mockea `fetch` para la API
 * de Mercado Pago. No usa credenciales reales.
 *
 * Cubre:
 *   · firma ausente, inválida, secreto ausente y timestamp vencido → 401;
 *   · pago aprobado → confirma el pedido y registra el evento;
 *   · pago rechazado → no confirma ni toca el stock;
 *   · evento repetido → una sola fila y un solo procesamiento;
 *   · trabajo diferido: la respuesta sale antes de procesar.
 */

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

import { closeDbPools } from '../lib/db-driver.server';
import { startTestDatabase, type EmbeddedTestDatabase } from './helpers/embedded-postgres';

type Commerce = typeof import('../lib/commerce.server');
type Platform = typeof import('../lib/platform-db.server');
type Webhook = typeof import('../lib/payment-webhook.server');

let database: EmbeddedTestDatabase;
let commerce: Commerce;
let platform: Platform;
let webhook: Webhook;

const SECRET = 'test-webhook-secret-not-real';
const ACCESS_TOKEN = 'TEST-fake-token-not-real';
const originalFetch = globalThis.fetch;

let fetchHandler: (url: string) => Response | Promise<Response>;
let fetchCalls = 0;

before(async () => {
  database = await startTestDatabase();

  process.env.DB_DRIVER = 'pg';
  process.env.POSTGRES_URL_NON_POOLING = database.url;
  process.env.APP_ENV = 'test';
  process.env.MERCADOPAGO_WEBHOOK_SECRET = SECRET;
  process.env.MERCADOPAGO_ACCESS_TOKEN = ACCESS_TOKEN;
  process.env.MERCADOPAGO_SANDBOX = 'true';
  delete process.env.MERCADOPAGO_BACK_URL_BASE;
  delete process.env.RESEND_API_KEY;
  delete process.env.VERCEL_ENV;

  commerce = await import('../lib/commerce.server');
  platform = await import('../lib/platform-db.server');
  webhook = await import('../lib/payment-webhook.server');

  globalThis.fetch = (async (input: string | URL | Request) => {
    fetchCalls += 1;
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    return fetchHandler(url);
  }) as typeof fetch;
});

after(async () => {
  globalThis.fetch = originalFetch;
  await closeDbPools();
  if (database) await database.stop();
});

// =============================================================================
//  HELPERS
// =============================================================================

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function seedAndCreateOrder(label: string) {
  const slug = `it-webhook-${label}-${randomUUID().slice(0, 8)}`;
  await commerce.applyInventoryMovement({
    productSlug: slug,
    variantKey: '',
    movementType: 'receipt',
    onHandDelta: 5,
    reason: 'webhook_integration_seed',
    performedBy: 'test',
    idempotencyKey: `webhook-seed-${randomUUID()}`,
  });
  return commerce.createOrder({
    idempotencyKey: `webhook-order-${randomUUID()}`,
    contactEmail: 'webhook@example.invalid',
    fulfillmentType: 'pickup_counter',
    items: [
      {
        productSlug: slug,
        productName: `Producto ${label}`,
        variant: {},
        quantity: 2,
        unitPrice: 10,
      },
    ],
  });
}

function paymentSnapshot(
  order: Awaited<ReturnType<Commerce['createOrder']>>,
  paymentId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id: Number(paymentId),
    status: 'approved',
    status_detail: 'accredited',
    external_reference: order.orderNumber,
    transaction_amount: order.total,
    currency_id: 'PEN',
    payment_method_id: 'visa',
    payment_type_id: 'credit_card',
    live_mode: false,
    date_approved: new Date().toISOString(),
    metadata: {},
    ...overrides,
  };
}

interface RequestInput {
  dataId: string;
  notificationId: string;
  requestId?: string;
  tsOffsetSeconds?: number;
  signWith?: string;
  includeSignature?: boolean;
  includeRequestId?: boolean;
  bodyType?: string;
}

function signedWebhookRequest(input: RequestInput): Request {
  const requestId = input.requestId ?? `req-${randomUUID()}`;
  const ts = String(Math.floor(Date.now() / 1000) + (input.tsOffsetSeconds ?? 0));
  const secret = input.signWith ?? SECRET;
  const dataId = input.dataId;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'user-agent': 'webhook-integration-test',
    'x-retry': '1',
  };
  if (input.includeSignature !== false) headers['x-signature'] = `ts=${ts},v1=${v1}`;
  if (input.includeRequestId !== false) headers['x-request-id'] = requestId;

  return new Request('https://umantai.com/api/payments/webhook', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: input.notificationId,
      type: input.bodyType ?? 'payment',
      action: 'payment.created',
      live_mode: false,
      data: { id: dataId },
    }),
  });
}

async function callWebhook(request: Request) {
  const tasks: Array<() => Promise<void>> = [];
  const response = await webhook.handleWebhookRequest(request, {
    schedule: (task) => tasks.push(task),
  });
  return { response, tasks };
}

async function runTasks(tasks: Array<() => Promise<void>>): Promise<void> {
  for (const task of tasks) await task();
}

async function eventRows(eventId: string) {
  const sql = platform.requirePlatformSql();
  return sql`
    SELECT event_id, event_type, data_id, processing_status, signature_ok,
           http_status, result, processed_at, processing_error
      FROM payment_webhook_events
     WHERE event_id = ${eventId}
  `;
}

// =============================================================================
//  FIRMA OBLIGATORIA Y TOLERANCIA
// =============================================================================

test('sin firma responde 401 y no encola trabajo', async () => {
  const { response, tasks } = await callWebhook(
    signedWebhookRequest({
      dataId: '900000001',
      notificationId: `no-sig-${randomUUID()}`,
      includeSignature: false,
    }),
  );
  assert.equal(response.status, 401);
  assert.equal(((await response.json()) as { code?: string }).code, 'invalid_signature');
  assert.equal(tasks.length, 0);
});

test('firma inválida responde 401 y no encola trabajo', async () => {
  const notificationId = `bad-sig-${randomUUID()}`;
  const { response, tasks } = await callWebhook(
    signedWebhookRequest({
      dataId: '900000002',
      notificationId,
      signWith: 'secreto-equivocado',
    }),
  );
  assert.equal(response.status, 401);
  const payload = (await response.json()) as { code?: string; reason?: string };
  assert.equal(payload.code, 'invalid_signature');
  assert.equal(payload.reason, 'invalid_signature');
  assert.equal(tasks.length, 0);

  const rows = await eventRows(notificationId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].processing_status, 'rejected');
  assert.equal(rows[0].signature_ok, false);
  assert.equal(Number(rows[0].http_status), 401);
});

test('timestamp vencido responde 401', async () => {
  const { response, tasks } = await callWebhook(
    signedWebhookRequest({
      dataId: '900000003',
      notificationId: `old-ts-${randomUUID()}`,
      tsOffsetSeconds: -301,
    }),
  );
  assert.equal(response.status, 401);
  assert.equal(((await response.json()) as { reason?: string }).reason, 'stale_timestamp');
  assert.equal(tasks.length, 0);
});

test('sin MERCADOPAGO_WEBHOOK_SECRET responde 401', async () => {
  const saved = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
  try {
    const { response, tasks } = await callWebhook(
      signedWebhookRequest({
        dataId: '900000004',
        notificationId: `no-secret-${randomUUID()}`,
      }),
    );
    assert.equal(response.status, 401);
    assert.equal(
      ((await response.json()) as { code?: string }).code,
      'webhook_secret_not_configured',
    );
    assert.equal(tasks.length, 0);
  } finally {
    process.env.MERCADOPAGO_WEBHOOK_SECRET = saved;
  }
});

// =============================================================================
//  PAGO APROBADO: RESPUESTA RÁPIDA + TRABAJO DIFERIDO
// =============================================================================

test('pago aprobado: responde 200 antes de procesar y luego confirma el pedido', async () => {
  const order = await seedAndCreateOrder('approved');
  const paymentId = `91${Date.now()}`;
  const notificationId = `approved-${randomUUID()}`;
  fetchCalls = 0;
  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(paymentSnapshot(order, paymentId));
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };

  const { response, tasks } = await callWebhook(
    signedWebhookRequest({ dataId: paymentId, notificationId }),
  );
  assert.equal(response.status, 200);
  assert.equal(((await response.json()) as { accepted?: boolean }).accepted, true);
  assert.equal(tasks.length, 1, 'el procesamiento queda encolado después de responder');

  // Antes de ejecutar la tarea, el pedido sigue esperando pago.
  const beforeProcess = await commerce.getOrderWithItems(order.id);
  assert.equal(beforeProcess?.status, 'pending_payment');
  assert.equal(fetchCalls, 0, 'la API de Mercado Pago no se llamó antes de responder');

  await runTasks(tasks);

  const afterProcess = await commerce.getOrderWithItems(order.id);
  assert.equal(afterProcess?.status, 'confirmed');
  assert.equal(afterProcess?.paymentStatus, 'paid');
  assert.equal(afterProcess?.paymentReference, paymentId);
  assert.equal(fetchCalls, 1);

  const rows = await eventRows(notificationId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].event_type, 'payment');
  assert.equal(String(rows[0].data_id), paymentId);
  assert.equal(rows[0].processing_status, 'completed');
  assert.equal(rows[0].signature_ok, true);
  assert.equal(Number(rows[0].http_status), 200);
  assert.equal(rows[0].result, 'handled:order_payment');
  assert.ok(rows[0].processed_at, 'debe guardar la hora de procesamiento');
});

// =============================================================================
//  PAGO RECHAZADO
// =============================================================================

test('pago rechazado: no confirma el pedido ni toca el stock', async () => {
  const order = await seedAndCreateOrder('rejected');
  const paymentId = `92${Date.now()}`;
  const notificationId = `rejected-${randomUUID()}`;
  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(
        paymentSnapshot(order, paymentId, {
          status: 'rejected',
          status_detail: 'cc_rejected_other_reason',
          date_approved: null,
        }),
      );
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };

  const { response, tasks } = await callWebhook(
    signedWebhookRequest({ dataId: paymentId, notificationId }),
  );
  assert.equal(response.status, 200);
  await runTasks(tasks);

  const unchanged = await commerce.getOrderWithItems(order.id);
  assert.equal(unchanged?.status, 'pending_payment');
  assert.equal(unchanged?.paymentStatus, 'pending');
  assert.equal(unchanged?.paymentReference, null);

  const rows = await eventRows(notificationId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].processing_status, 'completed');
  assert.equal(rows[0].result, 'ignored:rejected');
});

// =============================================================================
//  REEMBOLSO (migración 036): estado refunded + devolución de stock
// =============================================================================

test('reembolso antes del retiro: marca refunded y libera la reserva', async () => {
  const order = await seedAndCreateOrder('refund-reserved');
  const slug = order.items[0].productSlug;
  const paymentId = `95${Date.now()}`;

  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(paymentSnapshot(order, paymentId));
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };
  const approved = await callWebhook(
    signedWebhookRequest({
      dataId: paymentId,
      notificationId: `approved-refund-reserved-${randomUUID()}`,
    }),
  );
  await runTasks(approved.tasks);

  const reserved = await commerce.getInventoryItem(slug, '', 'MAIN');
  assert.equal(reserved?.quantityReserved, 2);
  assert.equal(reserved?.quantityAvailable, 3);

  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(
        paymentSnapshot(order, paymentId, {
          status: 'refunded',
          status_detail: 'refunded',
          transaction_amount_refunded: order.total,
        }),
      );
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };
  const refund = await callWebhook(
    signedWebhookRequest({
      dataId: paymentId,
      notificationId: `refund-reserved-${randomUUID()}`,
    }),
  );
  assert.equal(refund.response.status, 200);
  await runTasks(refund.tasks);

  const refunded = await commerce.getOrderWithItems(order.id);
  assert.equal(refunded?.status, 'refunded');
  assert.equal(refunded?.paymentStatus, 'refunded');
  const stock = await commerce.getInventoryItem(slug, '', 'MAIN');
  assert.equal(stock?.quantityReserved, 0);
  assert.equal(stock?.quantityOnHand, 5);
  assert.equal(stock?.quantityAvailable, 5);
});

test('reembolso después del retiro: devuelve al inventario las unidades vendidas', async () => {
  const order = await seedAndCreateOrder('refund-picked-up');
  const slug = order.items[0].productSlug;
  const paymentId = `96${Date.now()}`;

  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(paymentSnapshot(order, paymentId));
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };
  const approved = await callWebhook(
    signedWebhookRequest({
      dataId: paymentId,
      notificationId: `approved-refund-picked-${randomUUID()}`,
    }),
  );
  await runTasks(approved.tasks);

  const code = await commerce.markReadyForPickup(order.id, {
    lockerCode: 'MAIN',
    actor: 'test',
  });
  const redeemed = await commerce.redeemPickupCode({
    code: code.code,
    redeemedBy: 'kiosk:integration',
    deviceId: 'it-device',
    ip: '127.0.0.1',
  });
  assert.equal(redeemed.ok, true);
  assert.equal((await commerce.getOrderWithItems(order.id))?.status, 'picked_up');
  assert.equal((await commerce.getInventoryItem(slug, '', 'MAIN'))?.quantityOnHand, 3);

  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(
        paymentSnapshot(order, paymentId, {
          status: 'refunded',
          status_detail: 'refunded',
          transaction_amount_refunded: order.total,
        }),
      );
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };
  const refundNotification = `refund-picked-${randomUUID()}`;
  const refund = await callWebhook(
    signedWebhookRequest({ dataId: paymentId, notificationId: refundNotification }),
  );
  assert.equal(refund.response.status, 200);
  await runTasks(refund.tasks);

  const refunded = await commerce.getOrderWithItems(order.id);
  assert.equal(refunded?.status, 'refunded');
  assert.equal(refunded?.paymentStatus, 'refunded');
  const meta = refunded?.metadata.refund as { source?: string; paymentId?: string } | undefined;
  assert.equal(meta?.source, 'mercadopago');
  assert.equal(meta?.paymentId, paymentId);

  const stock = await commerce.getInventoryItem(slug, '', 'MAIN');
  assert.equal(stock?.quantityOnHand, 5);
  assert.equal(stock?.quantityReserved, 0);
  assert.equal(stock?.quantityAvailable, 5);

  const rows = await eventRows(refundNotification);
  assert.equal(rows[0].result, 'handled:order_refund');

  // Reintento con otro event_id: idempotente, no devuelve stock dos veces.
  const retryNotification = `refund-picked-retry-${randomUUID()}`;
  const retry = await callWebhook(
    signedWebhookRequest({ dataId: paymentId, notificationId: retryNotification }),
  );
  await runTasks(retry.tasks);
  assert.equal((await commerce.getInventoryItem(slug, '', 'MAIN'))?.quantityOnHand, 5);
});

// =============================================================================
//  EVENTO REPETIDO
// =============================================================================

test('evento repetido: responde duplicate, una sola fila y un solo procesamiento', async () => {
  const order = await seedAndCreateOrder('duplicate');
  const paymentId = `93${Date.now()}`;
  const notificationId = `duplicate-${randomUUID()}`;
  fetchCalls = 0;
  fetchHandler = (url) => {
    if (url.includes(`/v1/payments/${paymentId}`)) {
      return jsonResponse(paymentSnapshot(order, paymentId));
    }
    return jsonResponse({ message: 'unexpected fetch' }, 500);
  };

  const first = await callWebhook(
    signedWebhookRequest({ dataId: paymentId, notificationId }),
  );
  assert.equal(first.response.status, 200);
  assert.equal(first.tasks.length, 1);
  await runTasks(first.tasks);

  const second = await callWebhook(
    signedWebhookRequest({ dataId: paymentId, notificationId }),
  );
  assert.equal(second.response.status, 200);
  const secondBody = (await second.response.json()) as { duplicate?: boolean };
  assert.equal(secondBody.duplicate, true);
  assert.equal(second.tasks.length, 0, 'el duplicado no vuelve a procesarse');
  await runTasks(second.tasks);

  assert.equal(fetchCalls, 1, 'solo se consultó la API una vez');
  const rows = await eventRows(notificationId);
  assert.equal(rows.length, 1);

  const confirmed = await commerce.getOrderWithItems(order.id);
  assert.equal(confirmed?.status, 'confirmed');
  const received = (confirmed?.metadata.payment as { receivedPayments?: unknown[] } | undefined)
    ?.receivedPayments;
  assert.equal(received?.length, 1, 'el pago no se duplica en el pedido');
});
