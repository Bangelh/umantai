/**
 * lib/payment-webhook.server.ts — entrada y procesamiento de webhooks de Mercado Pago.
 *
 * La ruta HTTP solo valida firma, registra el aviso en `payment_webhook_events`
 * y responde 200. El trabajo pesado (consultar la API y confirmar el pedido o
 * renovar la suscripción) corre después de la respuesta con `after()` de Next.
 *
 * Reglas:
 *   · Sin `MERCADOPAGO_WEBHOOK_SECRET` o sin `x-signature` válida: 401.
 *   · Firma con `ts` fuera de la tolerancia (5 min): 401.
 *   · El mismo `event_id` se procesa una sola vez (índice único en la tabla).
 *   · Un fallo posterior queda en processing_status='failed' y en los logs.
 */

import { BillingError } from './billing';
import {
  activateProviderSubscription,
  cancelStoreSubscription,
  markSubscriptionPaymentFailed,
  renewProviderSubscription,
} from './billing/subscriptions.server';
import { isCommerceDbConfigured, refundOrderByNumber } from './commerce.server';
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
  type WebhookEvent,
  type WebhookEventType,
} from './mercadopago.server';
import { applyApprovedPayment } from './payment-confirmation.server';
import { requirePlatformSql } from './platform-db.server';
import { notifyStoreOrderRefundedSafely as notifyStoreOrderRefundedEmailSafely } from './notifications.server';
import {
  notifyStoreNewOrderSafely,
  notifyStoreOrderRefundedSafely,
} from './whatsapp.server';

export interface HandleWebhookOptions {
  /** Encola trabajo después de responder. La ruta pasa `after` de Next. */
  schedule: (task: () => Promise<void>) => void;
  /** Reloj de referencia para la tolerancia de firma (pruebas). */
  now?: number;
}

interface LoggedRequest {
  body: unknown;
  url: URL;
  rawBodyRecord: Record<string, unknown> | null;
  queryDataIdMatchesBody: boolean | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseSignatureParts(header: string | null): { ts: string | null; v1: string | null } {
  const parts: Record<string, string> = {};
  if (!header) return { ts: null, v1: null };
  for (const chunk of header.split(',')) {
    const index = chunk.indexOf('=');
    if (index <= 0) continue;
    const key = chunk.slice(0, index).trim();
    const value = chunk.slice(index + 1).trim();
    if (key && value) parts[key] = value;
  }
  return { ts: parts.ts ?? null, v1: parts.v1 ?? null };
}

function inspectRequest(request: Request, url: URL, body: unknown): LoggedRequest {
  const rawBodyRecord = asRecord(body);
  const queryDataId =
    url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? null;
  const bodyData = rawBodyRecord ? asRecord(rawBodyRecord.data) : null;
  const bodyDataId = bodyData && bodyData.id !== undefined && bodyData.id !== null
    ? String(bodyData.id)
    : null;
  const queryDataIdMatchesBody =
    queryDataId !== null && bodyDataId !== null ? queryDataId === bodyDataId : null;
  return { body, url, rawBodyRecord, queryDataIdMatchesBody };
}

interface EventRowInput {
  eventId: string | null;
  eventType: WebhookEventType;
  dataId: string | null;
  request: Request;
  logged: LoggedRequest;
  signatureOk: boolean | null;
  result: string;
  httpStatus: number;
  processingStatus: 'received' | 'completed' | 'failed' | 'rejected';
  processingError?: string | null;
}

function commonRowValues(input: EventRowInput) {
  const { url, rawBodyRecord, queryDataIdMatchesBody } = input.logged;
  const { request } = input;
  const signature = request.headers.get('x-signature');
  const { ts, v1 } = parseSignatureParts(signature);
  const requestId = request.headers.get('x-request-id');
  const queryDataId =
    url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? null;
  const queryType = url.searchParams.get('type') ?? url.searchParams.get('topic');
  const bodyType =
    rawBodyRecord && typeof rawBodyRecord.type === 'string'
      ? rawBodyRecord.type
      : rawBodyRecord && typeof rawBodyRecord.topic === 'string'
        ? rawBodyRecord.topic
        : null;
  const action =
    rawBodyRecord && typeof rawBodyRecord.action === 'string'
      ? rawBodyRecord.action
      : null;
  const liveMode =
    rawBodyRecord && typeof rawBodyRecord.live_mode === 'boolean'
      ? rawBodyRecord.live_mode
      : null;
  const bodyUserId =
    rawBodyRecord && rawBodyRecord.user_id !== undefined && rawBodyRecord.user_id !== null
      ? String(rawBodyRecord.user_id)
      : null;

  return {
    values: {
      event_id: input.eventId,
      event_type: input.eventType,
      pathname: url.pathname,
      query_param_names: JSON.stringify([...url.searchParams.keys()]),
      data_id: input.dataId,
      query_data_id_present: queryDataId !== null,
      query_data_id_length: queryDataId?.length ?? null,
      query_data_id_matches_body: queryDataIdMatchesBody,
      query_type: queryType,
      body_type: bodyType,
      action,
      live_mode: liveMode,
      body_user_id: bodyUserId,
      x_request_id_present: requestId !== null,
      x_request_id_length: requestId?.length ?? null,
      x_signature_present: signature !== null,
      signature_has_ts: ts !== null,
      signature_has_v1: v1 !== null,
      ts_length: ts?.length ?? null,
      v1_length: v1?.length ?? null,
      user_agent: request.headers.get('user-agent'),
      x_retry: request.headers.get('x-retry'),
      signature_ok: input.signatureOk,
      result: input.result,
      http_status: input.httpStatus,
      processing_status: input.processingStatus,
      processing_error: input.processingError ?? null,
    },
  };
}

/** Registra un aviso rechazado (no deduplica: se conserva la evidencia). */
async function logRejectedEvent(input: EventRowInput): Promise<void> {
  try {
    const sql = requirePlatformSql();
    const { values } = commonRowValues(input);
    await sql`
      INSERT INTO payment_webhook_events (
        event_id, event_type, received_at, pathname, query_param_names,
        data_id, query_data_id_present, query_data_id_length, query_data_id_matches_body,
        query_type, body_type, action, live_mode, body_user_id,
        x_request_id_present, x_request_id_length,
        x_signature_present, signature_has_ts, signature_has_v1, ts_length, v1_length,
        user_agent, x_retry, signature_ok, result, http_status, processing_status
      ) VALUES (
        ${values.event_id}, ${values.event_type}, NOW(), ${values.pathname},
        ${values.query_param_names}::jsonb, ${values.data_id},
        ${values.query_data_id_present}, ${values.query_data_id_length},
        ${values.query_data_id_matches_body}, ${values.query_type}, ${values.body_type},
        ${values.action}, ${values.live_mode}, ${values.body_user_id},
        ${values.x_request_id_present}, ${values.x_request_id_length},
        ${values.x_signature_present}, ${values.signature_has_ts},
        ${values.signature_has_v1}, ${values.ts_length}, ${values.v1_length},
        ${values.user_agent}, ${values.x_retry}, ${values.signature_ok}, ${values.result},
        ${values.http_status}, ${values.processing_status}
      )
      ON CONFLICT (event_id) WHERE event_id IS NOT NULL DO UPDATE SET
        received_at = NOW(),
        data_id = EXCLUDED.data_id,
        signature_ok = EXCLUDED.signature_ok,
        result = EXCLUDED.result,
        http_status = EXCLUDED.http_status,
        processing_status = EXCLUDED.processing_status
    `;
  } catch (error) {
    console.warn('[mp-webhook] no se pudo registrar el aviso rechazado', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Reclama el aviso por `event_id`. Devuelve el id de la fila cuando hay que
 * procesarlo; `null` cuando ya fue procesado o está en curso.
 */
async function claimEvent(input: EventRowInput): Promise<string | null> {
  const sql = requirePlatformSql();
  const { values } = commonRowValues(input);
  const inserted = await sql`
    INSERT INTO payment_webhook_events (
      event_id, event_type, received_at, pathname, query_param_names,
      data_id, query_data_id_present, query_data_id_length, query_data_id_matches_body,
      query_type, body_type, action, live_mode, body_user_id,
      x_request_id_present, x_request_id_length,
      x_signature_present, signature_has_ts, signature_has_v1, ts_length, v1_length,
      user_agent, x_retry, signature_ok, result, http_status, processing_status
    ) VALUES (
      ${values.event_id}, ${values.event_type}, NOW(), ${values.pathname},
      ${values.query_param_names}::jsonb, ${values.data_id},
      ${values.query_data_id_present}, ${values.query_data_id_length},
      ${values.query_data_id_matches_body}, ${values.query_type}, ${values.body_type},
      ${values.action}, ${values.live_mode}, ${values.body_user_id},
      ${values.x_request_id_present}, ${values.x_request_id_length},
      ${values.x_signature_present}, ${values.signature_has_ts},
      ${values.signature_has_v1}, ${values.ts_length}, ${values.v1_length},
      ${values.user_agent}, ${values.x_retry}, ${values.signature_ok}, ${values.result},
      ${values.http_status}, ${values.processing_status}
    )
    ON CONFLICT (event_id) WHERE event_id IS NOT NULL DO NOTHING
    RETURNING id
  `;
  if (inserted[0]?.id) return String(inserted[0].id);

  if (!input.eventId) return null;

  // Un aviso que falló antes puede reintentarse con el mismo event_id.
  const existing = await sql`
    SELECT id, processing_status FROM payment_webhook_events
     WHERE event_id = ${input.eventId}
     LIMIT 1
  `;
  if (existing[0]?.processing_status !== 'failed') return null;
  const retried = await sql`
    UPDATE payment_webhook_events
       SET processing_status = 'received',
           processed_at = NULL,
           processing_error = NULL,
           result = ${input.result},
           http_status = ${input.httpStatus},
           received_at = NOW()
     WHERE id = ${String(existing[0].id)}::uuid
     RETURNING id
  `;
  return retried[0]?.id ? String(retried[0].id) : null;
}

async function completeEvent(rowId: string, result: string): Promise<void> {
  const sql = requirePlatformSql();
  await sql`
    UPDATE payment_webhook_events
       SET processing_status = 'completed',
           processed_at = NOW(),
           processing_error = NULL,
           result = ${result},
           http_status = 200
     WHERE id = ${rowId}::uuid
  `;
}

async function failEvent(rowId: string, error: unknown): Promise<void> {
  const sql = requirePlatformSql();
  const message = error instanceof Error ? error.message : String(error);
  await sql`
    UPDATE payment_webhook_events
       SET processing_status = 'failed',
           processed_at = NOW(),
           processing_error = ${message.slice(0, 500)},
           result = 'webhook_processing_failed',
           http_status = 200
     WHERE id = ${rowId}::uuid
  `;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

// =============================================================================
//  PROCESAMIENTO (trabajo pesado, después de responder)
// =============================================================================

async function processPayment(dataId: string): Promise<string> {
  const payment = await fetchMercadoPagoPayment(dataId);
  const reference = payment.externalReference ?? '';
  const billing = parseBillingReference(reference);

  // Cobro de una suscripción de tienda (o intento fallido).
  if (billing || payment.preapprovalId) {
    const storeId = billing?.storeId;
    if (!storeId) return 'ignored:subscription_payment_without_store';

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
      return 'handled:subscription_renewal';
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
      return 'handled:subscription_payment_failed';
    }

    return `ignored:${payment.status ?? 'unknown'}`;
  }

  // Reembolso hecho en Mercado Pago (total): el pedido se marca `refunded` y
  // el stock vuelve automáticamente. Un reintento es idempotente.
  const fullyRefunded =
    payment.status === 'refunded' ||
    payment.status === 'charged_back' ||
    (payment.status === 'approved' &&
      payment.transactionAmountRefunded !== null &&
      payment.transactionAmountRefunded > 0 &&
      payment.transactionAmount !== null &&
      payment.transactionAmountRefunded >= payment.transactionAmount - 0.009);

  if (fullyRefunded) {
    if (!reference) {
      console.warn('[mp-webhook] reembolso sin external_reference', { paymentId: payment.id });
      return 'ignored:missing_reference';
    }
    const refunded = await refundOrderByNumber(reference, {
      reason: `mercadopago_${payment.status ?? 'refunded'}`,
      actor: 'mercadopago:webhook',
      refund: {
        source: 'mercadopago',
        paymentId: payment.id,
        status: payment.status,
        statusDetail: payment.statusDetail,
        amount: payment.transactionAmountRefunded ?? null,
        transactionAmount: payment.transactionAmount,
        recordedAt: new Date().toISOString(),
      },
    });
    if (!refunded) {
      console.warn('[mp-webhook] pedido no encontrado para el reembolso', {
        paymentId: payment.id,
        externalReference: reference,
      });
      return 'ignored:order_not_found';
    }
    // Aviso a la tienda (correo + WhatsApp): el pedido ya no debe prepararse.
    // Best-effort: un fallo de aviso no revierte el reembolso ya aplicado.
    await Promise.allSettled([
      notifyStoreOrderRefundedSafely(refunded.id),
      notifyStoreOrderRefundedEmailSafely(refunded.id),
    ]);
    return 'handled:order_refund';
  }

  // Pago de un pedido: solo `approved` confirma.
  if (payment.status !== 'approved') {
    return `ignored:${payment.status ?? 'unknown'}`;
  }
  if (!reference) {
    console.warn('[mp-webhook] pago aprobado sin external_reference', { paymentId: payment.id });
    return 'ignored:missing_reference';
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
    return 'ignored:order_not_found';
  }

  // El pedido en línea no avisó a la tienda al crearse: se avisa ahora por
  // WhatsApp (el correo ya lo manda `applyApprovedPayment` con su idempotencia).
  if (!applied.fulfillmentBlocked && applied.order.status === 'confirmed') {
    await Promise.allSettled([notifyStoreNewOrderSafely(applied.order.id)]);
  }

  return 'handled:order_payment';
}

async function processPreapproval(preapprovalId: string): Promise<string> {
  const preapproval = await fetchMercadoPagoPreapproval(preapprovalId);
  const billing = parseBillingReference(preapproval.externalReference ?? '');
  if (!billing) return 'ignored:preapproval_without_reference';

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
        return `ignored:${error.code}`;
      }
      throw error;
    }
    return 'handled:preapproval_authorized';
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
    return 'handled:preapproval_paused';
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
    return 'handled:preapproval_cancelled';
  }

  return `ignored:${preapproval.status ?? 'unknown'}`;
}

async function processAuthorizedPayment(authorizedPaymentId: string): Promise<string> {
  const authorized = await fetchMercadoPagoAuthorizedPayment(authorizedPaymentId);
  if (!authorized.preapprovalId) return 'ignored:authorized_payment_without_preapproval';

  const preapproval = await fetchMercadoPagoPreapproval(authorized.preapprovalId);
  const billing = parseBillingReference(preapproval.externalReference ?? '');
  if (!billing) return 'ignored:preapproval_without_reference';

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
    return 'handled:authorized_payment';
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
    return 'handled:authorized_payment_failed';
  }

  return `ignored:${authorized.paymentStatus ?? authorized.status ?? 'unknown'}`;
}

/** Procesa un evento ya aceptado. Se exporta para pruebas y tareas de reintento. */
export async function processWebhookEvent(
  event: Pick<WebhookEvent, 'type' | 'dataId'>,
): Promise<string> {
  if (!event.dataId) return 'ignored:missing_data_id';
  if (event.type === 'payment') return processPayment(event.dataId);
  if (event.type === 'preapproval') return processPreapproval(event.dataId);
  if (event.type === 'authorized_payment') return processAuthorizedPayment(event.dataId);
  return 'ignored:unsupported_event';
}

// =============================================================================
//  ENTRADA HTTP
// =============================================================================

export async function handleWebhookRequest(
  request: Request,
  options: HandleWebhookOptions,
): Promise<Response> {
  if (!isCommerceDbConfigured()) {
    return jsonResponse({ ok: false, error: 'Database not configured' }, 503);
  }

  const body = await request.json().catch(() => null);
  const url = new URL(request.url);
  const event = extractWebhookEvent({ searchParams: url.searchParams, body });
  const logged = inspectRequest(request, url, body);
  const eventId = event.eventId ?? (event.dataId ? `${event.type}:${event.dataId}` : null);
  const baseRow: EventRowInput = {
    eventId,
    eventType: event.type,
    dataId: event.dataId,
    request,
    logged,
    signatureOk: null,
    result: 'received',
    httpStatus: 200,
    processingStatus: 'received',
  };

  const secret = getMercadoPagoWebhookSecret();
  if (!secret) {
    console.error('[mp-webhook] MERCADOPAGO_WEBHOOK_SECRET no configurado; aviso rechazado');
    await logRejectedEvent({
      ...baseRow,
      signatureOk: false,
      result: 'webhook_secret_not_configured',
      httpStatus: 401,
      processingStatus: 'rejected',
    });
    return jsonResponse({ ok: false, code: 'webhook_secret_not_configured' }, 401);
  }

  const check = verifyWebhookSignature({
    xSignature: request.headers.get('x-signature'),
    xRequestId: request.headers.get('x-request-id'),
    dataId: event.dataId,
    secret,
    now: options.now,
  });
  if (!check.ok) {
    console.warn('[mp-webhook] firma inválida', { reason: check.reason, type: event.type });
    await logRejectedEvent({
      ...baseRow,
      signatureOk: false,
      result: `invalid_signature:${check.reason}`,
      httpStatus: 401,
      processingStatus: 'rejected',
    });
    return jsonResponse({ ok: false, code: 'invalid_signature', reason: check.reason }, 401);
  }

  if (event.type === 'unknown' || !event.dataId) {
    return jsonResponse({ ok: true, ignored: 'unsupported_event' }, 200);
  }

  if (!isMercadoPagoConfigured()) {
    return jsonResponse({ ok: false, code: 'mercadopago_not_configured' }, 503);
  }

  const rowId = await claimEvent({ ...baseRow, signatureOk: true, result: 'signature_ok' });
  if (!rowId) {
    return jsonResponse({ ok: true, duplicate: true, eventId }, 200);
  }

  options.schedule(async () => {
    try {
      const result = await processWebhookEvent(event);
      await completeEvent(rowId, result);
    } catch (error) {
      if (error instanceof MercadoPagoApiError && error.httpStatus === 404) {
        await completeEvent(rowId, 'ignored:resource_not_found');
        return;
      }
      console.error('[mp-webhook] no se pudo procesar la notificación', {
        type: event.type,
        dataId: event.dataId,
        error: error instanceof Error ? error.message : String(error),
      });
      try {
        await failEvent(rowId, error);
      } catch (updateError) {
        console.error('[mp-webhook] no se pudo marcar el fallo', {
          message: updateError instanceof Error ? updateError.message : String(updateError),
        });
      }
    }
  });

  return jsonResponse({ ok: true, accepted: true, eventId }, 200);
}
