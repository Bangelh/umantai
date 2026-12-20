import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
  buildBillingReference,
  buildCheckoutPreferenceBody,
  extractWebhookEvent,
  parseBillingReference,
  resolveNotificationUrl,
  verifyWebhookSignature,
} from '../lib/mercadopago.server';
import { usdCentsToPenCents } from '../lib/billing';
import { getBillingProvider } from '../lib/billing/provider.server';

function fakeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    orderNumber: 'UM-2026-0001',
    publicToken: '22222222-2222-4222-8222-222222222222',
    contactEmail: 'comprador@example.test',
    contactPhone: null,
    currency: 'PEN',
    subtotal: 30,
    discountTotal: 0,
    taxTotal: 0,
    shippingTotal: 0,
    total: 30,
    metadata: {
      buyer: { fullName: 'Ana Pérez', docType: 'DNI', docNumber: '12345678' },
    },
    reservationExpiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
    items: [
      {
        id: 'item-1',
        productSlug: 'polo',
        productName: 'Polo',
        imageUrl: null,
        variant: { talla: 'M' },
        quantity: 2,
        unitPrice: 15,
        lineTotal: 30,
      },
    ],
    ...overrides,
  } as never;
}

test('la preferencia usa el pedido guardado y vuelve al pedido del comprador', () => {
  const { body, notificationUrl } = buildCheckoutPreferenceBody(
    fakeOrder(),
    'https://umantai.com/',
  );

  assert.equal(body.external_reference, 'UM-2026-0001');
  assert.equal(notificationUrl, resolveNotificationUrl('https://umantai.com'));
  assert.equal(body.notification_url, 'https://umantai.com/api/payments/webhook');
  assert.equal(body.auto_return, 'approved');
  assert.deepEqual(body.back_urls, {
    success: 'https://umantai.com/pedido/22222222-2222-4222-8222-222222222222?pago=exitoso',
    pending: 'https://umantai.com/pedido/22222222-2222-4222-8222-222222222222?pago=pendiente',
    failure: 'https://umantai.com/pedido/22222222-2222-4222-8222-222222222222?pago=fallido',
  });

  const items = body.items as Array<Record<string, unknown>>;
  assert.equal(items.length, 1);
  assert.equal(items[0].unit_price, 15);
  assert.equal(items[0].quantity, 2);
  assert.equal(items[0].currency_id, 'PEN');

  const payer = body.payer as Record<string, unknown>;
  assert.equal(payer.email, 'comprador@example.test');
  assert.deepEqual(payer.identification, { type: 'DNI', number: '12345678' });
});

test('si las líneas no suman el total se cobra una sola línea por el total', () => {
  const order = fakeOrder({ total: 25, discountTotal: 5 });
  const { body } = buildCheckoutPreferenceBody(order, 'https://umantai.com');
  const items = body.items as Array<Record<string, unknown>>;
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Pedido UM-2026-0001');
  assert.equal(items[0].unit_price, 25);
  assert.equal(items[0].quantity, 1);
});

test('en origen http no se manda auto_return y la expiración sigue a la reserva', () => {
  const { body } = buildCheckoutPreferenceBody(fakeOrder(), 'http://localhost:3000');
  assert.equal(body.auto_return, undefined);
  assert.equal(body.expires, true);
  assert.ok(typeof body.expiration_date_to === 'string');
});

test('la expiración se omite si la reserva ya venció', () => {
  const order = fakeOrder({ reservationExpiresAt: new Date(Date.now() - 60_000).toISOString() });
  const { body } = buildCheckoutPreferenceBody(order, 'https://umantai.com');
  assert.equal(body.expires, undefined);
});

test('firma de webhook válida, inválida y con headers faltantes', () => {
  const secret = 'secreto-de-prueba';
  const dataId = '123456789';
  const requestId = 'req-abc';
  const ts = '1700000000';
  const now = 1700000000 * 1000;
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');

  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: `ts=${ts},v1=${v1}`,
      xRequestId: requestId,
      dataId,
      secret,
      now,
    }),
    { ok: true },
  );

  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: `ts=${ts},v1=${v1}`,
      xRequestId: requestId,
      dataId,
      secret: 'otro-secreto',
      now,
    }),
    { ok: false, reason: 'invalid_signature' },
  );

  assert.deepEqual(
    verifyWebhookSignature({ xSignature: null, xRequestId: requestId, dataId, secret }),
    { ok: false, reason: 'missing_headers' },
  );

  assert.deepEqual(
    verifyWebhookSignature({ xSignature: `ts=${ts}`, xRequestId: requestId, dataId, secret }),
    { ok: false, reason: 'malformed_signature' },
  );
});

test('firma de webhook rechaza timestamps viejos, futuros o inválidos', () => {
  const secret = 'secreto';
  const dataId = '123456789';
  const requestId = 'req-abc';
  const nowSeconds = 1_700_000_000;
  const sign = (ts: string) => {
    const v1 = createHmac('sha256', secret)
      .update(`id:${dataId};request-id:${requestId};ts:${ts};`)
      .digest('hex');
    return `ts=${ts},v1=${v1}`;
  };

  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: sign(String(nowSeconds - 300)),
      xRequestId: requestId,
      dataId,
      secret,
      now: nowSeconds * 1000,
    }),
    { ok: true },
  );
  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: sign(String(nowSeconds - 301)),
      xRequestId: requestId,
      dataId,
      secret,
      now: nowSeconds * 1000,
    }),
    { ok: false, reason: 'stale_timestamp' },
  );
  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: sign(String(nowSeconds + 301)),
      xRequestId: requestId,
      dataId,
      secret,
      now: nowSeconds * 1000,
    }),
    { ok: false, reason: 'stale_timestamp' },
  );
  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: sign('no-es-un-numero'),
      xRequestId: requestId,
      dataId,
      secret,
      now: nowSeconds * 1000,
    }),
    { ok: false, reason: 'invalid_timestamp' },
  );
});

test('la firma usa data.id en minúsculas cuando es alfanumérico', () => {
  const secret = 'secreto';
  const dataId = 'AbC123';
  const ts = '1700000000';
  const manifest = `id:abc123;ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  assert.deepEqual(
    verifyWebhookSignature({
      xSignature: `ts=${ts},v1=${v1}`,
      xRequestId: null,
      dataId,
      secret,
      now: 1700000000 * 1000,
    }),
    { ok: true },
  );
});

test('extrae el evento del formato nuevo y del IPN viejo', () => {
  const modern = extractWebhookEvent({
    searchParams: new URLSearchParams(),
    body: { id: 778899, type: 'payment', data: { id: '987654' } },
  });
  assert.deepEqual(modern, { type: 'payment', dataId: '987654', eventId: '778899' });

  const legacy = extractWebhookEvent({
    searchParams: new URLSearchParams('topic=preapproval&id=abc-123'),
    body: null,
  });
  assert.deepEqual(legacy, { type: 'preapproval', dataId: 'abc-123', eventId: null });

  const authorized = extractWebhookEvent({
    searchParams: new URLSearchParams(),
    body: { type: 'subscription_authorized_payment', data: { id: '555' } },
  });
  assert.deepEqual(authorized, { type: 'authorized_payment', dataId: '555', eventId: null });

  const ignorado = extractWebhookEvent({
    searchParams: new URLSearchParams(),
    body: { type: 'merchant_order', data: { id: '1' } },
  });
  assert.deepEqual(ignorado, { type: 'unknown', dataId: '1', eventId: null });
});

test('referencias de cobro de suscripción: ida y vuelta y rechazo de basura', () => {
  const storeId = '33333333-3333-4333-8333-333333333333';
  const ref = buildBillingReference(storeId, 'Starter');
  assert.equal(ref, `billing:${storeId}:starter`);
  assert.deepEqual(parseBillingReference(ref), { storeId, planCode: 'starter' });
  assert.equal(parseBillingReference('UM-2026-0001'), null);
  assert.equal(parseBillingReference(`billing:${storeId}:plan:extra`), null);
  assert.equal(parseBillingReference('billing:no-uuid:starter'), null);
  assert.equal(parseBillingReference(null), null);
});

test('precio del plan en soles: 4 USD → S/15.00 y 6 USD → S/23.00', () => {
  assert.equal(usdCentsToPenCents(400, 3.8), 1500);
  assert.equal(usdCentsToPenCents(600, 3.8), 2300);
  assert.equal(usdCentsToPenCents(0, 3.8), 0);
  assert.equal(usdCentsToPenCents(100, 0), 400);
});

test('el proveedor mercadopago falla cerrado si no hay token', () => {
  const keys = ['MERCADOPAGO_ACCESS_TOKEN', 'BANGELH_MERCADOPAGO_ACCESS_TOKEN', 'UMANTAI_URL_MERCADOPAGO_ACCESS_TOKEN', 'UMANTAI_MERCADOPAGO_ACCESS_TOKEN'];
  const saved = new Map<string, string | undefined>();
  for (const key of keys) {
    saved.set(key, process.env[key]);
    delete process.env[key];
  }
  try {
    assert.throws(
      () => getBillingProvider('mercadopago'),
      (error: unknown) =>
        (error as { code?: string })?.code === 'mercadopago_not_configured',
    );
    assert.throws(
      () => getBillingProvider('stripe'),
      (error: unknown) =>
        (error as { code?: string })?.code === 'billing_provider_not_implemented',
    );
  } finally {
    for (const key of keys) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
