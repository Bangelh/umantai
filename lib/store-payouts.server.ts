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
  PAYOUT_REQUEST_STATUSES,
  StorePayoutError,
  type PendingPayoutOrder,
  type PendingStorePayout,
  type PayoutMethod,
  type RecordedStorePayout,
  type StorePayoutBalance,
  type StorePayoutRecord,
  type StorePayoutRequest,
  type StorePayoutRequestStatus,
  type StorePayoutsOverview,
} from './store-payouts';
import { requireStoreAccess } from './stores.server';
import { isUuid } from './tenancy';

function isoOrNull(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : toIsoString(value);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    (error as { code?: string }).code === '23505'
  );
}

function mapRequestRow(row: Record<string, unknown>): StorePayoutRequest {
  const status = String(row.status ?? '');
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    storeName: String(row.store_name ?? ''),
    storeSlug: String(row.store_slug ?? ''),
    amountCents: unitsToCents(toNumber(row.amount)),
    currency: String(row.currency ?? 'PEN'),
    status: (PAYOUT_REQUEST_STATUSES as readonly string[]).includes(status)
      ? (status as StorePayoutRequestStatus)
      : 'requested',
    requestedByUserId: (row.requested_by_user_id as string | null) ?? null,
    createdAt: isoOrNull(row.created_at) ?? '',
    resolvedAt: isoOrNull(row.resolved_at),
    resolvedBy: (row.resolved_by as string | null) ?? null,
  };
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

  const requestRows = (await sql`
    SELECT r.id, r.store_id, s.name AS store_name, s.slug AS store_slug,
           r.amount, r.currency, r.status, r.requested_by_user_id,
           r.created_at, r.resolved_at, r.resolved_by
      FROM store_payout_requests r
      JOIN stores s ON s.id = r.store_id
     WHERE r.status = 'requested'
     ORDER BY r.created_at ASC
     LIMIT 100
  `) as Array<Record<string, unknown>>;
  const requests = requestRows.map(mapRequestRow);

  const stores = [...storeMap.values()].sort((a, b) => b.pendingCents - a.pendingCents);
  const pendingCents = stores.reduce((sum, store) => sum + store.pendingCents, 0);
  const paidOutCents = payouts.reduce((sum, payout) => sum + payout.amountCents, 0);

  return {
    generatedAt: new Date().toISOString(),
    stores,
    payouts,
    requests,
    totals: { pendingCents, paidOutCents },
  };
}

/** Saldo pendiente de UNA tienda con las mismas reglas de elegibilidad. */
async function loadStorePendingBalance(
  storeId: string,
): Promise<{ pendingCents: number; pendingCount: number }> {
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT COUNT(*)::int AS pending_count, COALESCE(SUM(o.total), 0) AS pending_total
      FROM orders o
      JOIN stores s ON s.id = o.store_id
     WHERE o.store_id = ${storeId}::uuid
       AND s.is_default = FALSE
       AND o.payment_status = 'paid'
       AND o.status NOT IN ('cancelled', 'refunded', 'expired')
       AND (o.metadata -> 'payment' ->> 'source') = 'mercadopago'
       AND COALESCE(o.metadata -> 'payment' ->> 'liveMode', 'true') <> 'false'
       AND NOT EXISTS (SELECT 1 FROM store_payout_items i WHERE i.order_id = o.id)
  `) as Array<Record<string, unknown>>;
  const row = rows[0];
  return {
    pendingCount: toNumber(row?.pending_count),
    pendingCents: unitsToCents(toNumber(row?.pending_total)),
  };
}

async function loadOpenPayoutRequest(storeId: string): Promise<StorePayoutRequest | null> {
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT r.id, r.store_id, s.name AS store_name, s.slug AS store_slug,
           r.amount, r.currency, r.status, r.requested_by_user_id,
           r.created_at, r.resolved_at, r.resolved_by
      FROM store_payout_requests r
      JOIN stores s ON s.id = r.store_id
     WHERE r.store_id = ${storeId}::uuid
       AND r.status = 'requested'
     ORDER BY r.created_at DESC
     LIMIT 1
  `) as Array<Record<string, unknown>>;
  return rows[0] ? mapRequestRow(rows[0]) : null;
}

/** Saldo pendiente y solicitud abierta para el panel de la tienda. */
export async function getStorePayoutBalanceForUser(
  userId: string,
  storeId: string,
): Promise<StorePayoutBalance> {
  await requireStoreAccess(userId, storeId);
  const [pending, openRequest] = await Promise.all([
    loadStorePendingBalance(storeId),
    loadOpenPayoutRequest(storeId),
  ]);
  return {
    storeId,
    pendingCents: pending.pendingCents,
    pendingCount: pending.pendingCount,
    currency: 'PEN',
    openRequest,
  };
}

export interface RequestStorePayoutResult {
  balance: StorePayoutBalance;
  request: StorePayoutRequest;
  created: boolean;
}

/**
 * El dueño/admin de la tienda pide el depósito de su saldo pendiente.
 * Idempotente: si ya hay una solicitud abierta, devuelve esa misma.
 */
export async function requestStorePayoutForUser(
  userId: string,
  storeId: string,
): Promise<RequestStorePayoutResult> {
  await requireStoreAccess(userId, storeId, 'admin');
  const sql = requirePlatformSql();
  const pending = await loadStorePendingBalance(storeId);
  const existing = await loadOpenPayoutRequest(storeId);
  if (existing) {
    return {
      balance: {
        storeId,
        pendingCents: pending.pendingCents,
        pendingCount: pending.pendingCount,
        currency: 'PEN',
        openRequest: existing,
      },
      request: existing,
      created: false,
    };
  }
  if (pending.pendingCents <= 0) {
    throw new StorePayoutError(
      'no_pending_balance',
      409,
      'No tienes saldo pendiente por depositar.',
    );
  }

  try {
    await sql`
      INSERT INTO store_payout_requests (
        store_id, requested_by_user_id, amount, currency, status
      ) VALUES (
        ${storeId}::uuid, ${userId}, ${(pending.pendingCents / 100).toFixed(2)}::numeric,
        'PEN', 'requested'
      )
    `;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await loadOpenPayoutRequest(storeId);
    if (raced) {
      return {
        balance: {
          storeId,
          pendingCents: pending.pendingCents,
          pendingCount: pending.pendingCount,
          currency: 'PEN',
          openRequest: raced,
        },
        request: raced,
        created: false,
      };
    }
    throw error;
  }

  const created = await loadOpenPayoutRequest(storeId);
  if (!created) {
    throw new StorePayoutError(
      'payout_request_failed',
      500,
      'No se pudo enviar la solicitud de depósito.',
    );
  }
  return {
    balance: {
      storeId,
      pendingCents: pending.pendingCents,
      pendingCount: pending.pendingCount,
      currency: 'PEN',
      openRequest: created,
    },
    request: created,
    created: true,
  };
}

/** El admin descarta una solicitud abierta sin registrar un pago. */
export async function dismissStorePayoutRequest(
  requestId: string,
  resolvedBy?: string | null,
): Promise<{ id: string; storeId: string }> {
  if (!isUuid(requestId)) {
    throw new StorePayoutError('request_not_found', 404, 'Solicitud no encontrada.');
  }
  const sql = requirePlatformSql();
  const rows = (await sql`
    UPDATE store_payout_requests
       SET status = 'dismissed', resolved_at = NOW(), resolved_by = ${resolvedBy ?? null}
     WHERE id = ${requestId}::uuid AND status = 'requested'
    RETURNING id, store_id
  `) as Array<Record<string, unknown>>;
  const row = rows[0];
  if (!row) {
    throw new StorePayoutError('request_not_found', 404, 'Solicitud no encontrada.');
  }
  return { id: String(row.id), storeId: String(row.store_id) };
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
    try {
      await sql`
        UPDATE store_payout_requests
           SET status = 'fulfilled', resolved_at = NOW(), resolved_by = ${input.createdBy ?? null}
         WHERE store_id = ${storeId}::uuid AND status = 'requested'
      `;
    } catch (error) {
      console.error('[store-payouts] no se pudo marcar la solicitud de depósito como atendida', error);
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
