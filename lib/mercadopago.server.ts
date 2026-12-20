/**
 * lib/mercadopago.server.ts — Mercado Pago (Perú), solo servidor.
 *
 * Dos usos, con la misma cuenta de UMANTAI:
 *   1. PAGOS DE PEDIDOS — Checkout Pro: se crea una Preference a partir del
 *      pedido ya guardado en Postgres y se redirige al comprador a Mercado Pago.
 *      El pago se confirma SOLO cuando el webhook consulta el pago en la API de
 *      Mercado Pago con nuestro token y lo ve `approved`.
 *   2. SUSCRIPCIONES DE TIENDAS — `preapproval`: la tienda autoriza un débito
 *      automático mensual en soles desde Mercado Pago.
 *
 * La API se llama con `fetch` (sin SDK). Los montos NUNCA salen del navegador:
 * las preferencias se construyen desde el pedido persistido.
 *
 * Variables (aceptan los prefijos de Vercel vía `getPrefixedEnv`):
 *   MERCADOPAGO_ACCESS_TOKEN      Token de la cuenta (APP_USR-… / TEST-…).
 *   MERCADOPAGO_WEBHOOK_SECRET    Secreto de firma de webhooks (recomendado).
 *   MERCADOPAGO_BACK_URL_BASE     Base opcional de `back_urls`/`notification_url`.
 *   MERCADOPAGO_SANDBOX           "true" → usa `sandbox_init_point`.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { getPrefixedEnv } from './env';
import type { OrderWithItems } from './commerce';

const MP_API_BASE = 'https://api.mercadopago.com';
const API_TIMEOUT_MS = 10_000;
const MAX_ITEM_TITLE_LENGTH = 250;
const MAX_REASON_LENGTH = 60;
const DNI_PATTERN = /^\d{8}$/;

// =============================================================================
//  1. CONFIGURACIÓN
// =============================================================================

function readEnv(key: string): string {
  return (getPrefixedEnv(key) ?? '').trim();
}

export function getMercadoPagoAccessToken(): string {
  return readEnv('MERCADOPAGO_ACCESS_TOKEN');
}

export function isMercadoPagoConfigured(): boolean {
  return getMercadoPagoAccessToken().length > 0;
}

export function getMercadoPagoWebhookSecret(): string {
  return readEnv('MERCADOPAGO_WEBHOOK_SECRET');
}

function preferSandboxInitPoint(): boolean {
  return /^(1|true|yes|on)$/i.test(readEnv('MERCADOPAGO_SANDBOX'));
}

/**
 * Origen para `back_urls` y `notification_url`.
 * `MERCADOPAGO_BACK_URL_BASE` (si está definido) manda; si no, se usa el origen
 * real de la petición (en Producción es https://umantai.com).
 */
export function resolveMercadoPagoOrigin(requestUrl: string): string {
  const configured = readEnv('MERCADOPAGO_BACK_URL_BASE');
  if (configured) return configured.replace(/\/+$/, '');
  try {
    return new URL(requestUrl).origin;
  } catch {
    return readEnv('NEXT_PUBLIC_SITE_URL').replace(/\/+$/, '');
  }
}

export class MercadoPagoApiError extends Error {
  readonly httpStatus: number;
  readonly mpCode: string | null;

  constructor(message: string, httpStatus: number, mpCode: string | null = null) {
    super(message);
    this.name = 'MercadoPagoApiError';
    this.httpStatus = httpStatus;
    this.mpCode = mpCode;
  }
}

async function mpRequest<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const accessToken = getMercadoPagoAccessToken();
  if (!accessToken) throw new MercadoPagoApiError('mercadopago_not_configured', 503);

  let response: Response;
  try {
    response = await fetch(`${MP_API_BASE}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch (error) {
    console.error('[mercadopago] error de red', { path, message: (error as Error).message });
    throw new MercadoPagoApiError('No se pudo conectar con Mercado Pago.', 502);
  }

  const json = (await response.json().catch(() => null)) as
    | (Record<string, unknown> & { message?: string; error?: string; cause?: unknown })
    | null;

  if (!response.ok) {
    const mpCode =
      typeof json?.message === 'string'
        ? json.message
        : typeof json?.error === 'string'
          ? json.error
          : null;
    console.error('[mercadopago] respuesta de error', {
      path,
      httpStatus: response.status,
      mpCode,
    });
    throw new MercadoPagoApiError(mpCode ?? `Mercado Pago respondió ${response.status}`, response.status, mpCode);
  }

  if (!json || typeof json !== 'object') {
    throw new MercadoPagoApiError('Respuesta vacía de Mercado Pago.', 502);
  }
  return json as T;
}

// =============================================================================
//  2. CHECKOUT PRO — PREFERENCIA DEL PEDIDO
// =============================================================================

export function resolveNotificationUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/api/payments/webhook`;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function describeVariant(item: OrderWithItems['items'][number]): string {
  return Object.entries(item.variant ?? {})
    .filter(([, value]) => Boolean(value))
    .map(([key, value]) => `${key}: ${value}`)
    .join(' · ');
}

interface PreferenceItem {
  id: string;
  title: string;
  description?: string;
  quantity: number;
  currency_id: string;
  unit_price: number;
  picture_url?: string;
}

/**
 * Items de la Preference. Checkout Pro no acepta líneas negativas; si la suma
 * de las líneas no cuadra con `orders.total` (descuentos), se manda UNA línea
 * por el total del pedido para cobrar exactamente lo que dice la orden.
 */
function buildItems(order: OrderWithItems): PreferenceItem[] {
  const currency = order.currency;
  const items: PreferenceItem[] = order.items.map((item) => {
    const variant = describeVariant(item);
    return {
      id: item.productSlug,
      title: truncate(item.productName, MAX_ITEM_TITLE_LENGTH),
      ...(variant ? { description: truncate(variant, MAX_ITEM_TITLE_LENGTH) } : {}),
      quantity: item.quantity,
      currency_id: currency,
      unit_price: round2(item.unitPrice),
      ...(item.imageUrl ? { picture_url: item.imageUrl } : {}),
    };
  });

  if (order.shippingTotal > 0) {
    items.push({
      id: 'shipping',
      title: 'Envío',
      quantity: 1,
      currency_id: currency,
      unit_price: round2(order.shippingTotal),
    });
  }

  const itemsTotal = round2(
    items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0),
  );

  if (Math.abs(itemsTotal - round2(order.total)) > 0.009) {
    return [
      {
        id: order.orderNumber,
        title: truncate(`Pedido ${order.orderNumber}`, MAX_ITEM_TITLE_LENGTH),
        quantity: 1,
        currency_id: currency,
        unit_price: round2(order.total),
      },
    ];
  }

  return items;
}

interface PreferencePayer {
  email?: string;
  name?: string;
  surname?: string;
  phone?: { area_code?: string; number?: string };
  identification?: { type: string; number: string };
}

function buildPayer(order: OrderWithItems): PreferencePayer {
  const buyer = asRecord(order.metadata?.buyer);
  const payer: PreferencePayer = { email: order.contactEmail };

  const fullName = asNonEmptyString(buyer?.fullName);
  if (fullName) {
    const [first, ...rest] = fullName.split(/\s+/);
    payer.name = first;
    if (rest.length > 0) payer.surname = rest.join(' ');
  }

  const docType = asNonEmptyString(buyer?.docType)?.toUpperCase();
  const docNumber = asNonEmptyString(buyer?.docNumber)?.replace(/\s+/g, '');
  if (docType === 'DNI' && docNumber && DNI_PATTERN.test(docNumber)) {
    payer.identification = { type: 'DNI', number: docNumber };
  }

  const phone = asNonEmptyString(buyer?.phone) ?? order.contactPhone;
  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('51')) {
      payer.phone = { area_code: '51', number: digits.slice(2) };
    } else if (digits.length >= 6) {
      payer.phone = { number: digits };
    }
  }

  return payer;
}

export interface BuildCheckoutPreferenceBodyResult {
  body: Record<string, unknown>;
  notificationUrl: string;
}

/**
 * Construye el body de la Preference (puro, sin red). El `external_reference`
 * es `orders.order_number`: es lo que Mercado Pago devuelve en el pago.
 */
export function buildCheckoutPreferenceBody(
  order: Pick<
    OrderWithItems,
    | 'id'
    | 'orderNumber'
    | 'publicToken'
    | 'items'
    | 'total'
    | 'currency'
    | 'shippingTotal'
    | 'contactEmail'
    | 'contactPhone'
    | 'metadata'
    | 'reservationExpiresAt'
  >,
  rawOrigin: string,
  options: { omitNotificationUrl?: boolean; now?: Date } = {},
): BuildCheckoutPreferenceBodyResult {
  const origin = rawOrigin.replace(/\/+$/, '');
  const notificationUrl = options.omitNotificationUrl ? null : resolveNotificationUrl(origin);
  const backUrl = (flag: 'exitoso' | 'pendiente' | 'fallido') =>
    `${origin}/pedido/${order.publicToken}?pago=${flag}`;
  const isHttps = origin.startsWith('https://');
  const now = options.now ?? new Date();

  const expiresAt = order.reservationExpiresAt ? new Date(order.reservationExpiresAt) : null;
  const hasExpiry =
    expiresAt !== null &&
    Number.isFinite(expiresAt.getTime()) &&
    expiresAt.getTime() > now.getTime();

  const statementDescriptor = readEnv('MERCADOPAGO_STATEMENT_DESCRIPTOR');

  const body: Record<string, unknown> = {
    items: buildItems(order as OrderWithItems),
    payer: buildPayer(order as OrderWithItems),
    external_reference: order.orderNumber,
    back_urls: {
      success: backUrl('exitoso'),
      pending: backUrl('pendiente'),
      failure: backUrl('fallido'),
    },
    ...(isHttps ? { auto_return: 'approved' } : {}),
    ...(notificationUrl ? { notification_url: notificationUrl } : {}),
    metadata: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      publicToken: order.publicToken,
    },
    ...(hasExpiry && expiresAt
      ? {
          expires: true,
          expiration_date_from: now.toISOString(),
          expiration_date_to: expiresAt.toISOString(),
        }
      : {}),
    ...(statementDescriptor ? { statement_descriptor: statementDescriptor } : {}),
  };

  return { body, notificationUrl: notificationUrl ?? '' };
}

export interface MercadoPagoPreferenceResult {
  preferenceId: string;
  /** URL de checkout a la que se envía al comprador (init_point o sandbox). */
  initPoint: string;
  notificationUrl: string;
}

export async function createCheckoutPreference(
  order: OrderWithItems,
  rawOrigin: string,
): Promise<MercadoPagoPreferenceResult> {
  const { body, notificationUrl } = buildCheckoutPreferenceBody(order, rawOrigin);
  const json = await mpRequest<Record<string, unknown>>('/checkout/preferences', {
    method: 'POST',
    body,
  });

  const preferenceId = asNonEmptyString(json.id) ?? '';
  const initPoint = asNonEmptyString(json.init_point) ?? '';
  const sandboxInitPoint = asNonEmptyString(json.sandbox_init_point);
  const url = preferSandboxInitPoint() && sandboxInitPoint ? sandboxInitPoint : initPoint;

  if (!preferenceId || !url) {
    throw new MercadoPagoApiError('Mercado Pago no devolvió la URL de pago.', 502, 'missing_init_point');
  }

  return { preferenceId, initPoint: url, notificationUrl };
}

// =============================================================================
//  3. PAGOS Y WEBHOOKS
// =============================================================================

export interface MercadoPagoPaymentSnapshot {
  id: string;
  status: string | null;
  statusDetail: string | null;
  externalReference: string | null;
  transactionAmount: number | null;
  /** Monto ya devuelto en Mercado Pago (0 o `null` si no hubo devolución). */
  transactionAmountRefunded: number | null;
  currencyId: string | null;
  paymentMethodId: string | null;
  paymentTypeId: string | null;
  liveMode: boolean | null;
  dateApproved: string | null;
  preapprovalId: string | null;
}

export async function fetchMercadoPagoPayment(paymentId: string): Promise<MercadoPagoPaymentSnapshot> {
  const json = await mpRequest<Record<string, unknown>>(
    `/v1/payments/${encodeURIComponent(paymentId)}`,
  );
  const metadata = asRecord(json.metadata);
  const amount = Number(json.transaction_amount);
  const refunded = Number(json.transaction_amount_refunded);
  return {
    id: String(json.id ?? paymentId),
    status: asNonEmptyString(json.status),
    statusDetail: asNonEmptyString(json.status_detail),
    externalReference: asNonEmptyString(json.external_reference),
    transactionAmount: Number.isFinite(amount) ? amount : null,
    transactionAmountRefunded: Number.isFinite(refunded) ? refunded : null,
    currencyId: asNonEmptyString(json.currency_id),
    paymentMethodId: asNonEmptyString(json.payment_method_id),
    paymentTypeId: asNonEmptyString(json.payment_type_id),
    liveMode: typeof json.live_mode === 'boolean' ? json.live_mode : null,
    dateApproved: asNonEmptyString(json.date_approved),
    preapprovalId:
      asNonEmptyString(json.preapproval_id) ??
      (metadata ? asNonEmptyString(metadata.preapproval_id) : null),
  };
}

export type WebhookEventType = 'payment' | 'preapproval' | 'authorized_payment' | 'unknown';

export interface WebhookEvent {
  type: WebhookEventType;
  dataId: string | null;
  /** Id de la notificación (`body.id`) para deduplicar reintentos. */
  eventId: string | null;
}

function normalizeWebhookType(raw: string | null): WebhookEventType {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) return 'unknown';
  if (value === 'payment') return 'payment';
  if (value === 'preapproval' || value === 'subscription_preapproval') return 'preapproval';
  if (
    value === 'authorized_payment' ||
    value === 'preapproval_authorized_payment' ||
    value === 'subscription_authorized_payment'
  ) {
    return 'authorized_payment';
  }
  return 'unknown';
}

/**
 * Extrae tipo e id del aviso. Acepta el formato Webhooks (`type` + `data.id`)
 * y el formato IPN viejo (`topic` + `id` en la query).
 */
export function extractWebhookEvent(input: {
  searchParams: URLSearchParams;
  body: unknown;
}): WebhookEvent {
  const body = asRecord(input.body);
  const bodyData = body ? asRecord(body.data) : null;

  const rawType =
    asNonEmptyString(body?.type) ??
    asNonEmptyString(body?.topic) ??
    input.searchParams.get('type') ??
    input.searchParams.get('topic');

  const rawId =
    (bodyData ? asNonEmptyString(String(bodyData.id ?? '')) : null) ??
    asNonEmptyString(body?.id ? String(body.id) : null) ??
    input.searchParams.get('data.id') ??
    input.searchParams.get('id');
  const eventId = asNonEmptyString(body?.id !== undefined && body?.id !== null ? String(body.id) : null);

  return {
    type: normalizeWebhookType(rawType),
    dataId: rawId ? rawId.trim() : null,
    eventId,
  };
}

export const WEBHOOK_SIGNATURE_TOLERANCE_SECONDS = 300;

export interface WebhookSignatureInput {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
  /** Momento de referencia en ms (por defecto Date.now). Para pruebas. */
  now?: number;
  /** Tolerancia máxima de antigüedad/futuro del `ts` en segundos. */
  toleranceSeconds?: number;
}

export type WebhookSignatureResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'missing_secret'
        | 'missing_headers'
        | 'malformed_signature'
        | 'invalid_timestamp'
        | 'stale_timestamp'
        | 'invalid_signature';
    };

/**
 * Verifica `x-signature` según la documentación de Mercado Pago:
 *   manifest = `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
 *   v1 = HMAC-SHA256(secret, manifest) en hexadecimal.
 */
export function verifyWebhookSignature(input: WebhookSignatureInput): WebhookSignatureResult {
  if (!input.secret) return { ok: false, reason: 'missing_secret' };
  if (!input.xSignature || !input.dataId) return { ok: false, reason: 'missing_headers' };

  const parts = new Map<string, string>();
  for (const chunk of input.xSignature.split(',')) {
    const index = chunk.indexOf('=');
    if (index <= 0) continue;
    const key = chunk.slice(0, index).trim();
    const value = chunk.slice(index + 1).trim();
    if (key && value) parts.set(key, value);
  }

  const ts = parts.get('ts');
  const v1 = parts.get('v1');
  if (!ts || !v1) return { ok: false, reason: 'malformed_signature' };

  const rawTimestamp = Number(ts);
  if (!Number.isFinite(rawTimestamp) || rawTimestamp <= 0) {
    return { ok: false, reason: 'invalid_timestamp' };
  }
  // Mercado Pago envía segundos; si llegara en milisegundos, se normaliza.
  const timestampSeconds = rawTimestamp > 1e11 ? rawTimestamp / 1000 : rawTimestamp;
  const nowSeconds = Math.floor((input.now ?? Date.now()) / 1000);
  const tolerance = input.toleranceSeconds ?? WEBHOOK_SIGNATURE_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - timestampSeconds) > tolerance) {
    return { ok: false, reason: 'stale_timestamp' };
  }

  const manifest = [
    `id:${input.dataId.toLowerCase()};`,
    ...(input.xRequestId ? [`request-id:${input.xRequestId};`] : []),
    `ts:${ts};`,
  ].join('');

  const expected = createHmac('sha256', input.secret).update(manifest).digest('hex');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(v1.toLowerCase(), 'utf8');
  const valid =
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer);

  return valid ? { ok: true } : { ok: false, reason: 'invalid_signature' };
}

// =============================================================================
//  4. SUSCRIPCIONES (PREAPPROVAL)
// =============================================================================

export const BILLING_REFERENCE_PREFIX = 'billing:';

export function buildBillingReference(storeId: string, planCode: string): string {
  return `${BILLING_REFERENCE_PREFIX}${storeId}:${planCode.toLowerCase()}`;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAN_CODE_PATTERN = /^[a-z][a-z0-9_-]{1,30}$/;

export function parseBillingReference(
  reference: string | null | undefined,
): { storeId: string; planCode: string } | null {
  if (!reference || !reference.startsWith(BILLING_REFERENCE_PREFIX)) return null;
  const rest = reference.slice(BILLING_REFERENCE_PREFIX.length);
  const separator = rest.indexOf(':');
  if (separator <= 0) return null;
  const storeId = rest.slice(0, separator);
  const planCode = rest.slice(separator + 1).toLowerCase();
  if (!UUID_PATTERN.test(storeId) || !PLAN_CODE_PATTERN.test(planCode)) return null;
  return { storeId, planCode };
}

export interface CreatePreapprovalInput {
  storeId: string;
  planCode: string;
  reason: string;
  payerEmail: string;
  backUrl: string;
  amountPenCents: number;
}

export interface MercadoPagoPreapprovalCreated {
  preapprovalId: string;
  initPoint: string;
  status: string | null;
}

export async function createPreapproval(
  input: CreatePreapprovalInput,
): Promise<MercadoPagoPreapprovalCreated> {
  const body: Record<string, unknown> = {
    reason: truncate(input.reason, MAX_REASON_LENGTH),
    external_reference: buildBillingReference(input.storeId, input.planCode),
    payer_email: input.payerEmail,
    back_url: input.backUrl,
    status: 'pending',
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months',
      transaction_amount: round2(input.amountPenCents / 100),
      currency_id: 'PEN',
    },
  };

  const json = await mpRequest<Record<string, unknown>>('/preapproval', {
    method: 'POST',
    body,
  });

  const preapprovalId = asNonEmptyString(json.id) ?? '';
  const initPoint =
    asNonEmptyString(json.init_point) ?? asNonEmptyString(json.sandbox_init_point) ?? '';
  if (!preapprovalId || !initPoint) {
    throw new MercadoPagoApiError(
      'Mercado Pago no devolvió la URL de la suscripción.',
      502,
      'missing_init_point',
    );
  }
  return { preapprovalId, initPoint, status: asNonEmptyString(json.status) };
}

export interface MercadoPagoPreapprovalSnapshot {
  id: string;
  status: string | null;
  externalReference: string | null;
  payerId: string | null;
  payerEmail: string | null;
  amountPenCents: number | null;
  currencyId: string | null;
}

export async function fetchMercadoPagoPreapproval(
  preapprovalId: string,
): Promise<MercadoPagoPreapprovalSnapshot> {
  const json = await mpRequest<Record<string, unknown>>(
    `/preapproval/${encodeURIComponent(preapprovalId)}`,
  );
  const autoRecurring = asRecord(json.auto_recurring);
  const payer = asRecord(json.payer);
  const amount = Number(autoRecurring?.transaction_amount);
  return {
    id: String(json.id ?? preapprovalId),
    status: asNonEmptyString(json.status),
    externalReference: asNonEmptyString(json.external_reference),
    payerId:
      json.payer_id !== undefined && json.payer_id !== null ? String(json.payer_id) : null,
    payerEmail: asNonEmptyString(payer?.email) ?? asNonEmptyString(json.payer_email),
    amountPenCents: Number.isFinite(amount) ? Math.round(amount * 100) : null,
    currencyId: asNonEmptyString(autoRecurring?.currency_id),
  };
}

export interface UpdatePreapprovalInput {
  status?: 'cancelled' | 'paused';
  reason?: string;
  amountPenCents?: number;
}

export async function updatePreapproval(
  preapprovalId: string,
  patch: UpdatePreapprovalInput,
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (patch.status) body.status = patch.status;
  if (patch.reason) body.reason = truncate(patch.reason, MAX_REASON_LENGTH);
  if (patch.amountPenCents !== undefined) {
    body.auto_recurring = {
      transaction_amount: round2(patch.amountPenCents / 100),
      currency_id: 'PEN',
    };
  }
  if (Object.keys(body).length === 0) return;
  await mpRequest<Record<string, unknown>>(
    `/preapproval/${encodeURIComponent(preapprovalId)}`,
    { method: 'PUT', body },
  );
}

export interface MercadoPagoAuthorizedPaymentSnapshot {
  id: string;
  preapprovalId: string | null;
  status: string | null;
  paymentId: string | null;
  paymentStatus: string | null;
  transactionAmount: number | null;
  currencyId: string | null;
}

export async function fetchMercadoPagoAuthorizedPayment(
  authorizedPaymentId: string,
): Promise<MercadoPagoAuthorizedPaymentSnapshot> {
  const json = await mpRequest<Record<string, unknown>>(
    `/authorized_payments/${encodeURIComponent(authorizedPaymentId)}`,
  );
  const payment = asRecord(json.payment);
  const amount = Number(json.transaction_amount);
  return {
    id: String(json.id ?? authorizedPaymentId),
    preapprovalId: asNonEmptyString(json.preapproval_id),
    status: asNonEmptyString(json.status),
    paymentId:
      payment?.id !== undefined && payment?.id !== null ? String(payment.id) : null,
    paymentStatus: asNonEmptyString(payment?.status),
    transactionAmount: Number.isFinite(amount) ? amount : null,
    currencyId: asNonEmptyString(json.currency_id),
  };
}
