/**
 * POST /api/payments/webhook — notificaciones de Mercado Pago.
 *
 * Un solo webhook para:
 *   · pagos de pedidos (`payment`): se consulta el pago con nuestro token y solo
 *     si está `approved` se confirma el pedido (vía `applyApprovedPayment`, el
 *     mismo motor atómico e idempotente de siempre).
 *   · suscripciones de tiendas (`subscription_preapproval`): al autorizarse se
 *     activa el plan; si se pausa o cancela, se refleja en la suscripción local.
 *   · cobros de suscripción (`subscription_authorized_payment`): renuevan el
 *     período mensual.
 *
 * Reglas:
 *   · Si `MERCADOPAGO_WEBHOOK_SECRET` está configurado, toda notificación debe
 *     traer una firma válida (`x-signature`). Sin secreto, igual se valida el
 *     recurso contra la API de Mercado Pago (fuente de verdad).
 *   · Se responde 200 a lo procesado o ignorado, y 500 si falla la consulta a
 *     Mercado Pago para que el aviso se reintente.
 */

import { NextRequest, NextResponse } from 'next/server';
import { BillingError } from '@/lib/billing';
import {
  activateProviderSubscription,
  cancelStoreSubscription,
  markSubscriptionPaymentFailed,
  renewProviderSubscription,
} from '@/lib/billing/subscriptions.server';
import { isCommerceDbConfigured } from '@/lib/commerce.server';
import {
  extractWebhookEvent,
  fetchMercadoPagoAuthorizedPayment,
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  getMercadoPagoWebhookSecret,
  isMercadoPagoConfigured,
  MercadoPagoApiError,
  parseBillingReference,
  verifyWebhookSignature,
} from '@/lib/mercadopago.server';
import { applyApprovedPayment } from '@/lib/payment-confirmation.server';
import { notifyStoreNewOrderSafely } from '@/lib/whatsapp.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function ok(extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: true, ...extra }, { status: 200 });
}

async function handlePayment(dataId: string) {
  const payment = await fetchMercadoPagoPayment(dataId);
  const reference = payment.externalReference ?? '';
  const billing = parseBillingReference(reference);

  // Cobro de una suscripción de tienda (o intento fallido).
  if (billing || payment.preapprovalId) {
    const storeId = billing?.storeId;
    if (!storeId) return ok({ ignored: 'subscription_payment_without_store' });

    if (payment.status === 'approved') {
      await renewProviderSubscription({
        storeId,
        paymentId: payment.id,
        reason: 'mercadopago_payment',
        amountCents:
          payment.transactionAmount !== null
            ? Math.round(payment.transactionAmount * 100)
            : null,
        currency: payment.currencyId,
      });
      return ok({ handled: 'subscription_renewal' });
    }

    if (payment.status === 'rejected' || payment.status === 'cancelled') {
      try {
        await markSubscriptionPaymentFailed({
          storeId,
          reason: `mercadopago_payment_${payment.status}`,
        });
      } catch (error) {
        if (!(error instanceof BillingError)) throw error;
      }
      return ok({ handled: 'subscription_payment_failed' });
    }

    return ok({ ignored: payment.status ?? 'unknown' });
  }

  // Pago de un pedido: solo `approved` confirma.
  if (payment.status !== 'approved') {
    return ok({ ignored: payment.status ?? 'unknown' });
  }
  if (!reference) {
    console.warn('[mp-webhook] pago aprobado sin external_reference', { paymentId: payment.id });
    return ok({ ignored: 'missing_reference' });
  }

  const applied = await applyApprovedPayment({
    paymentId: payment.id,
    orderNumber: reference,
    paymentMethod: payment.paymentMethodId ?? payment.paymentTypeId ?? 'mercadopago',
    paidAmount: payment.transactionAmount,
    currency: payment.currencyId,
    liveMode: payment.liveMode,
    source: 'mercadopago',
    paymentMetadata: {
      status: payment.status,
      statusDetail: payment.statusDetail,
      paymentMethodId: payment.paymentMethodId,
      paymentTypeId: payment.paymentTypeId,
      dateApproved: payment.dateApproved,
    },
  });

  if (!applied) {
    console.warn('[mp-webhook] pedido no encontrado para el pago', {
      paymentId: payment.id,
      externalReference: reference,
    });
    return ok({ ignored: 'order_not_found' });
  }

  // El pedido en línea no avisó a la tienda al crearse: se avisa ahora por
  // WhatsApp (el correo ya lo manda `applyApprovedPayment` con su idempotencia).
  if (!applied.fulfillmentBlocked && applied.order.status === 'confirmed') {
    await Promise.allSettled([notifyStoreNewOrderSafely(applied.order.id)]);
  }

  return ok({
    handled: 'order_payment',
    orderStatus: applied.order.status,
    paymentStatus: applied.order.paymentStatus,
    fulfillmentBlocked: applied.fulfillmentBlocked,
  });
}

async function handlePreapproval(preapprovalId: string) {
  const preapproval = await fetchMercadoPagoPreapproval(preapprovalId);
  const billing = parseBillingReference(preapproval.externalReference ?? '');
  if (!billing) return ok({ ignored: 'preapproval_without_reference' });

  if (preapproval.status === 'authorized') {
    try {
      await activateProviderSubscription({
        storeId: billing.storeId,
        planCode: billing.planCode,
        provider: 'mercadopago',
        providerSubscriptionId: preapproval.id,
        providerCustomerId: preapproval.payerEmail ?? preapproval.payerId,
        reason: 'mercadopago_preapproval_authorized',
      });
    } catch (error) {
      if (error instanceof BillingError) {
        console.error('[mp-webhook] no se pudo activar la suscripción', {
          preapprovalId: preapproval.id,
          code: error.code,
        });
        return ok({ ignored: error.code });
      }
      throw error;
    }
    return ok({ handled: 'preapproval_authorized', storeId: billing.storeId });
  }

  if (preapproval.status === 'paused') {
    try {
      await markSubscriptionPaymentFailed({
        storeId: billing.storeId,
        reason: 'mercadopago_preapproval_paused',
      });
    } catch (error) {
      if (!(error instanceof BillingError)) throw error;
    }
    return ok({ handled: 'preapproval_paused' });
  }

  if (preapproval.status === 'cancelled') {
    try {
      await cancelStoreSubscription({
        storeId: billing.storeId,
        immediate: false,
        reason: 'mercadopago_preapproval_cancelled',
        source: 'provider',
      });
    } catch (error) {
      if (!(error instanceof BillingError)) throw error;
    }
    return ok({ handled: 'preapproval_cancelled' });
  }

  return ok({ ignored: preapproval.status ?? 'unknown' });
}

async function handleAuthorizedPayment(authorizedPaymentId: string) {
  const authorized = await fetchMercadoPagoAuthorizedPayment(authorizedPaymentId);
  if (!authorized.preapprovalId) return ok({ ignored: 'authorized_payment_without_preapproval' });

  const preapproval = await fetchMercadoPagoPreapproval(authorized.preapprovalId);
  const billing = parseBillingReference(preapproval.externalReference ?? '');
  if (!billing) return ok({ ignored: 'preapproval_without_reference' });

  const approved =
    authorized.paymentStatus === 'approved' ||
    (authorized.status === 'processed' && authorized.paymentStatus !== 'rejected');

  if (approved) {
    await renewProviderSubscription({
      storeId: billing.storeId,
      paymentId: authorized.paymentId ?? authorized.id,
      reason: 'mercadopago_authorized_payment',
      amountCents:
        authorized.transactionAmount !== null
          ? Math.round(authorized.transactionAmount * 100)
          : null,
      currency: authorized.currencyId,
    });
    return ok({ handled: 'authorized_payment' });
  }

  if (authorized.paymentStatus === 'rejected' || authorized.paymentStatus === 'cancelled') {
    try {
      await markSubscriptionPaymentFailed({
        storeId: billing.storeId,
        reason: `mercadopago_charge_${authorized.paymentStatus}`,
      });
    } catch (error) {
      if (!(error instanceof BillingError)) throw error;
    }
    return ok({ handled: 'authorized_payment_failed' });
  }

  return ok({ ignored: authorized.paymentStatus ?? authorized.status ?? 'unknown' });
}

export async function POST(request: NextRequest) {
  if (!isCommerceDbConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Database not configured' },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => null);
  const url = new URL(request.url);
  const event = extractWebhookEvent({ searchParams: url.searchParams, body });

  if (event.type === 'unknown' || !event.dataId) {
    return ok({ ignored: 'unsupported_event' });
  }

  const secret = getMercadoPagoWebhookSecret();
  if (secret) {
    const check = verifyWebhookSignature({
      xSignature: request.headers.get('x-signature'),
      xRequestId: request.headers.get('x-request-id'),
      dataId: event.dataId,
      secret,
    });
    if (!check.ok) {
      console.warn('[mp-webhook] firma inválida', { reason: check.reason, type: event.type });
      return NextResponse.json({ ok: false, code: 'invalid_signature' }, { status: 401 });
    }
  } else if (isMercadoPagoConfigured()) {
    console.warn(
      '[mp-webhook] MERCADOPAGO_WEBHOOK_SECRET no configurado: se valida el recurso contra la API de Mercado Pago.',
    );
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      { ok: false, code: 'mercadopago_not_configured' },
      { status: 503 },
    );
  }

  try {
    if (event.type === 'payment') return await handlePayment(event.dataId);
    if (event.type === 'preapproval') return await handlePreapproval(event.dataId);
    return await handleAuthorizedPayment(event.dataId);
  } catch (error) {
    if (error instanceof MercadoPagoApiError && error.httpStatus === 404) {
      return ok({ ignored: 'resource_not_found' });
    }
    console.error('[mp-webhook] no se pudo procesar la notificación', {
      type: event.type,
      dataId: event.dataId,
      error: error instanceof Error ? error.message : String(error),
    });
    // 500 para que Mercado Pago reintente el aviso.
    return NextResponse.json({ ok: false, code: 'webhook_processing_failed' }, { status: 500 });
  }
}
