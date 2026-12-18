/**
 * lib/order-checkout.server.ts — Preferencia de Mercado Pago para UN pedido.
 *
 * Reutiliza la Preference recién creada (doble clic, reintento de red) durante
 * una ventana corta y guarda el rastro en `orders.metadata.mercadoPago`.
 */

import type { OrderWithItems } from './commerce';
import {
  createCheckoutPreference,
  isMercadoPagoConfigured,
  resolveMercadoPagoOrigin,
} from './mercadopago.server';
import { requirePlatformSql } from './platform-db.server';

const PREFERENCE_REUSE_WINDOW_MS = 10 * 60 * 1000;

export class OrderCheckoutError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'OrderCheckoutError';
    this.code = code;
    this.status = status;
  }
}

export interface OrderCheckoutSession {
  preferenceId: string;
  initPoint: string;
  reused: boolean;
}

interface CachedPreference {
  preferenceId: string;
  initPoint: string;
  createdAt: string;
}

function readCachedPreference(order: OrderWithItems): CachedPreference | null {
  const metadata = order.metadata?.mercadoPago;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const record = metadata as Record<string, unknown>;
  if (typeof record.preferenceId !== 'string' || typeof record.initPoint !== 'string') {
    return null;
  }
  if (typeof record.createdAt !== 'string') return null;
  return {
    preferenceId: record.preferenceId,
    initPoint: record.initPoint,
    createdAt: record.createdAt,
  };
}

function isFresh(cached: CachedPreference, now = Date.now()): boolean {
  const created = Date.parse(cached.createdAt);
  if (!Number.isFinite(created)) return false;
  return now - created >= 0 && now - created < PREFERENCE_REUSE_WINDOW_MS;
}

/**
 * Devuelve la URL de checkout de Mercado Pago para el pedido. Si ya hay una
 * Preference reciente, la reutiliza; si no, crea una nueva y la guarda.
 */
export async function ensureOrderCheckout(
  order: OrderWithItems,
  requestUrl: string,
): Promise<OrderCheckoutSession> {
  if (!isMercadoPagoConfigured()) {
    throw new OrderCheckoutError(
      'online_payment_unavailable',
      'El pago en línea no está disponible en este momento.',
      503,
    );
  }

  const cached = readCachedPreference(order);
  if (cached && isFresh(cached)) {
    return { ...cached, reused: true };
  }

  const origin = resolveMercadoPagoOrigin(requestUrl);
  if (!origin) {
    throw new OrderCheckoutError(
      'checkout_origin_missing',
      'No se pudo determinar la dirección del sitio para el pago.',
      500,
    );
  }

  const preference = await createCheckoutPreference(order, origin);
  const record = {
    preferenceId: preference.preferenceId,
    initPoint: preference.initPoint,
    notificationUrl: preference.notificationUrl,
    createdAt: new Date().toISOString(),
  };

  const sql = requirePlatformSql();
  await sql`
    UPDATE orders
       SET metadata = CASE
             WHEN jsonb_typeof(metadata) = 'object' THEN metadata
             ELSE '{}'::jsonb
           END || jsonb_build_object('mercadoPago', ${JSON.stringify(record)}::jsonb),
           updated_at = NOW()
     WHERE id = ${order.id}::uuid
       AND status = 'pending_payment'
  `;

  return {
    preferenceId: preference.preferenceId,
    initPoint: preference.initPoint,
    reused: false,
  };
}
