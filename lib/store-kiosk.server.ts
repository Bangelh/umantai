/**
 * lib/store-kiosk.server.ts — cola del kiosco de pedidos de UNA tienda.
 *
 * El kiosco del dueño muestra solo lo que necesita una acción:
 *   · pagos por confirmar o rechazar (comprobante subido o efectivo por aceptar),
 *   · pedidos pagados listos para preparar,
 *   · pedidos listos para entregar con número de pedido + PIN.
 *
 * Nunca devuelve el PIN: el dueño lo recibe dictado por el cliente.
 */

import { requirePlatformSql, toIsoString, toNumber } from './platform-db.server';

export interface StoreKioskOrder {
  orderId: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  paymentProofUrl: string | null;
  paymentProofStatus: string | null;
  buyerName: string | null;
  contactEmail: string;
  contactPhone: string | null;
  itemCount: number;
  itemSummary: string | null;
  total: number;
  currency: string;
  createdAt: string;
  readyAt: string | null;
  reservationExpiresAt: string | null;
  reservationReleased: boolean;
}

export interface StoreKioskQueue {
  payments: StoreKioskOrder[];
  preparing: StoreKioskOrder[];
  ready: StoreKioskOrder[];
}

type Row = Record<string, unknown>;

function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function toOrder(row: Row): StoreKioskOrder {
  const metadata = readObject(row.metadata);
  const buyer = readObject(metadata.buyer);
  const proof = readObject(metadata.paymentProof);

  return {
    orderId: String(row.id),
    orderNumber: String(row.order_number),
    status: String(row.status),
    paymentStatus: String(row.payment_status),
    paymentMethod: readText(metadata.paymentMethod),
    paymentProofUrl: readText(proof.url),
    paymentProofStatus: readText(proof.status),
    buyerName: readText(buyer.fullName),
    contactEmail: String(row.contact_email ?? ''),
    contactPhone: readText(row.contact_phone),
    itemCount: toNumber(row.item_count),
    itemSummary: readText(row.item_summary),
    total: toNumber(row.total),
    currency: String(row.currency ?? 'PEN'),
    createdAt: toIsoString(row.created_at) ?? new Date().toISOString(),
    readyAt: row.ready_at ? (toIsoString(row.ready_at) ?? null) : null,
    reservationExpiresAt: row.reservation_expires_at
      ? (toIsoString(row.reservation_expires_at) ?? null)
      : null,
    reservationReleased: row.reservation_released === true,
  };
}

export async function getStoreKioskQueue(storeId: string): Promise<StoreKioskQueue> {
  const sql = requirePlatformSql();

  const rows = (await sql`
    SELECT o.id, o.order_number, o.status, o.payment_status, o.total, o.currency,
           o.item_count, o.contact_email, o.contact_phone, o.created_at,
           o.reservation_expires_at, o.reservation_released, o.ready_at, o.metadata,
           (
             SELECT string_agg(
                      oi.product_name || ' ×' || oi.quantity,
                      ' · ' ORDER BY oi.line_number
                    )
               FROM order_items oi
              WHERE oi.order_id = o.id
           ) AS item_summary
      FROM orders o
     WHERE o.store_id = ${storeId}::uuid
       AND (
         o.status = 'pending_payment'
         OR (o.status IN ('confirmed', 'preparing') AND o.payment_status = 'paid')
         OR o.status = 'ready_for_pickup'
       )
     ORDER BY o.created_at ASC
     LIMIT 100
  `) as Row[];

  const queue: StoreKioskQueue = { payments: [], preparing: [], ready: [] };

  for (const row of rows) {
    const order = toOrder(row);

    if (order.status === 'pending_payment') {
      // Solo los que exigen una acción del dueño: efectivo por aceptar o
      // comprobante subido por revisar. Un pedido que aún espera captura no
      // necesita atención todavía.
      const needsCashDecision = order.paymentMethod === 'cash';
      const hasProofToReview =
        Boolean(order.paymentProofUrl) && order.paymentProofStatus !== 'rejected';
      if (needsCashDecision || hasProofToReview) queue.payments.push(order);
      continue;
    }

    if (order.status === 'confirmed' || order.status === 'preparing') {
      queue.preparing.push(order);
      continue;
    }

    if (order.status === 'ready_for_pickup') {
      queue.ready.push(order);
    }
  }

  return queue;
}
