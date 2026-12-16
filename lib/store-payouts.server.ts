/**
 * lib/store-payouts.server.ts — control de pagos de UMANTAI a las tiendas.
 *
 * El dinero de los pedidos pagados en línea entra a la cuenta de Mercado Pago
 * de UMANTAI. Este módulo calcula cuánto se le debe a cada tienda y registra
 * los pagos hechos (el pago real se hace por Yape, Plin o transferencia; aquí
 * solo se anota). El registro es atómico: vive en la función PL/pgSQL
 * `record_store_payout()` de la migración 030.
 *
 * Reglas de elegibilidad (las aplica la base y el listado):
 *   · pedido de una tienda real (no la legacy/default);
 *   · `payment_status = 'paid'`, pagado en línea (`metadata.payment.source =
 *     'mercadopago'`), en modo real (`liveMode` distinto de false);
 *   · estado distinto de cancelled / refunded / expired;
 *   · que todavía no esté cubierto por otro pago (`store_payout_items`).
 */

import { unitsToCents } from './format';
import { requirePlatformSql, toIsoString, toNumber } from './platform-db.server';
import {
  isPayoutMethod,
  StorePayoutError,
  type PendingPayoutOrder,
  type PendingStorePayout,
  type PayoutMethod,
  type RecordedStorePayout,
  type StorePayoutRecord,
  type StorePayoutsOverview,
} from './store-payouts';
import { isUuid } from './tenancy';

function isoOrNull(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : toIsoString(value);
}

function mapDbError(error: unknown): StorePayoutError | null {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const match = /payout_[a-z_]+/.exec(message);
  if (!match) return null;
  switch (match[0]) {
    case 'payout_invalid_store':
      return new StorePayoutError('store_not_found', 404, 'Tienda no encontrada.');
    case 'payout_invalid_method':
    case 'payout_invalid_orders':
      return new StorePayoutError('invalid_input', 400, 'Datos del pago inválidos.');
    case 'payout_order_not_found':
      return new StorePayoutError('order_not_found', 404, 'Algún pedido ya no existe.');
    case 'payout_order_not_eligible':
      return new StorePayoutError(
        'payout_order_not_eligible',
        409,
        'Uno de los pedidos ya no se puede pagar: ya se pagó, es de otra tienda o no es un pago en línea.',
      );
    case 'payout_zero_amount':
      return new StorePayoutError(
        'payout_zero_amount',
        400,
        'El monto a pagar debe ser mayor que cero.',
      );
    default:
      return new StorePayoutError(match[0], 409, 'No se pudo registrar el pago.');
  }
}

/** Lee lo pendiente por tienda, el historial de pagos y los totales. */
export async function getStorePayoutsOverview(): Promise<StorePayoutsOverview> {
  const sql = requirePlatformSql();

  const orderRows = (await sql`
    SELECT s.id AS store_id, s.name AS store_name, s.slug AS store_slug,
           o.id AS order_id, o.order_number, o.total, o.currency,
           o.payment_method, o.confirmed_at, o.created_at
      FROM orders o
      JOIN stores s ON s.id = o.store_id
     WHERE s.is_default = FALSE
       AND o.payment_status = 'paid'
       AND o.status NOT IN ('cancelled', 'refunded', 'expired')
       AND (o.metadata -> 'payment' ->> 'source') = 'mercadopago'
       AND COALESCE(o.metadata -> 'payment' ->> 'liveMode', 'true') <> 'false'
       AND NOT EXISTS (SELECT 1 FROM store_payout_items i WHERE i.order_id = o.id)
     ORDER BY s.name ASC, o.created_at ASC
     LIMIT 500
  `) as Array<Record<string, unknown>>;

  const storeMap = new Map<string, PendingStorePayout>();
  for (const row of orderRows) {
    const storeId = String(row.store_id);
    const order: PendingPayoutOrder = {
      orderId: String(row.order_id),
      orderNumber: String(row.order_number),
      totalCents: unitsToCents(toNumber(row.total)),
      currency: String(row.currency ?? 'PEN'),
      paymentMethod: (row.payment_method as string | null) ?? null,
      paidAt: isoOrNull(row.confirmed_at),
      createdAt: isoOrNull(row.created_at) ?? '',
    };
    const current = storeMap.get(storeId) ?? {
      storeId,
      storeName: String(row.store_name),
      storeSlug: String(row.store_slug),
      pendingCents: 0,
      pendingCount: 0,
      orders: [],
    };
    current.orders.push(order);
    current.pendingCount += 1;
    current.pendingCents += order.totalCents;
    storeMap.set(storeId, current);
  }

  const payoutRows = (await sql`
    SELECT p.id, p.store_id, s.name AS store_name, s.slug AS store_slug,
           p.amount, p.currency, p.method, p.reference, p.note, p.created_by, p.paid_at,
           COUNT(i.order_id)::int AS order_count
      FROM store_payouts p
      JOIN stores s ON s.id = p.store_id
      LEFT JOIN store_payout_items i ON i.payout_id = p.id
     GROUP BY p.id, s.name, s.slug
     ORDER BY p.paid_at DESC, p.created_at DESC
     LIMIT 100
  `) as Array<Record<string, unknown>>;

  const itemRows = (await sql`
    SELECT i.payout_id, o.order_number
      FROM store_payout_items i
      JOIN orders o ON o.id = i.order_id
      JOIN (
        SELECT id FROM store_payouts ORDER BY paid_at DESC, created_at DESC LIMIT 100
      ) recent ON recent.id = i.payout_id
     ORDER BY o.created_at ASC
  `) as Array<Record<string, unknown>>;

  const itemNumbers = new Map<string, string[]>();
  for (const row of itemRows) {
    const payoutId = String(row.payout_id);
    const list = itemNumbers.get(payoutId) ?? [];
    list.push(String(row.order_number));
    itemNumbers.set(payoutId, list);
  }

  const payouts: StorePayoutRecord[] = payoutRows.map((row) => ({
    id: String(row.id),
    storeId: String(row.store_id),
    storeName: String(row.store_name),
    storeSlug: String(row.store_slug),
    amountCents: unitsToCents(toNumber(row.amount)),
    currency: String(row.currency ?? 'PEN'),
    method: isPayoutMethod(row.method) ? row.method : 'other',
    reference: (row.reference as string | null) ?? null,
    note: (row.note as string | null) ?? null,
    createdBy: (row.created_by as string | null) ?? null,
    paidAt: isoOrNull(row.paid_at) ?? '',
    orderCount: toNumber(row.order_count),
    orderNumbers: itemNumbers.get(String(row.id)) ?? [],
  }));

  const stores = [...storeMap.values()].sort((a, b) => b.pendingCents - a.pendingCents);
  const pendingCents = stores.reduce((sum, store) => sum + store.pendingCents, 0);
  const paidOutCents = payouts.reduce((sum, payout) => sum + payout.amountCents, 0);

  return {
    generatedAt: new Date().toISOString(),
    stores,
    payouts,
    totals: { pendingCents, paidOutCents },
  };
}

export interface RecordStorePayoutInput {
  storeId: string;
  orderIds: readonly string[];
  method: PayoutMethod;
  reference?: string | null;
  note?: string | null;
  createdBy?: string | null;
}

/** Registra un pago (uno o varios pedidos de una tienda) de forma atómica. */
export async function recordStorePayout(
  input: RecordStorePayoutInput,
): Promise<RecordedStorePayout> {
  const storeId = input.storeId.trim();
  const orderIds = [...new Set(input.orderIds.map((id) => id.trim()))];
  if (
    !isUuid(storeId) ||
    orderIds.length === 0 ||
    orderIds.length > 200 ||
    orderIds.some((id) => !isUuid(id))
  ) {
    throw new StorePayoutError('invalid_input', 400, 'Datos del pago inválidos.');
  }
  if (!isPayoutMethod(input.method)) {
    throw new StorePayoutError('invalid_input', 400, 'Método de pago inválido.');
  }

  const sql = requirePlatformSql();
  try {
    const rows = (await sql`
      SELECT * FROM record_store_payout(
        ${storeId}::uuid,
        ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(orderIds)}::jsonb)::uuid),
        ${input.method},
        ${input.reference ?? null},
        ${input.note ?? null},
        ${input.createdBy ?? null}
      )
    `) as Array<Record<string, unknown>>;
    const row = rows[0];
    if (!row) {
      throw new StorePayoutError('payout_failed', 500, 'No se pudo registrar el pago.');
    }
    return {
      id: String(row.id),
      storeId: String(row.store_id),
      amountCents: unitsToCents(toNumber(row.amount)),
      currency: String(row.currency ?? 'PEN'),
      method: isPayoutMethod(row.method) ? row.method : input.method,
      paidAt: toIsoString(row.paid_at),
      orderCount: orderIds.length,
    };
  } catch (error) {
    const mapped = mapDbError(error);
    if (mapped) throw mapped;
    throw error;
  }
}

/** Borra un pago registrado por error: sus pedidos vuelven a quedar pendientes. */
export async function undoStorePayout(payoutId: string): Promise<{
  id: string;
  storeId: string;
  amountCents: number;
}> {
  if (!isUuid(payoutId)) {
    throw new StorePayoutError('payout_not_found', 404, 'Pago no encontrado.');
  }
  const sql = requirePlatformSql();
  const rows = (await sql`
    DELETE FROM store_payouts
     WHERE id = ${payoutId}::uuid
    RETURNING id, store_id, amount
  `) as Array<Record<string, unknown>>;
  const row = rows[0];
  if (!row) {
    throw new StorePayoutError('payout_not_found', 404, 'Pago no encontrado.');
  }
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    amountCents: unitsToCents(toNumber(row.amount)),
  };
}
