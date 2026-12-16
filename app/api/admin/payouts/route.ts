/**
 * /api/admin/payouts — control de pagos de UMANTAI a las tiendas.
 *
 *   GET  → lo pendiente por tienda, el historial de pagos y los totales.
 *   POST → { storeId, orderIds[], method, reference?, note? } registra un pago.
 *
 * Autenticación: Platform Admin (cookie) o token de administración (solo fuera
 * de Producción salvo ALLOW_ADMIN_TOKEN_FALLBACK=1), igual que el resto de
 * `/api/admin/*`.
 */

import { NextResponse } from 'next/server';
import { requireAdminAccess } from '@/lib/admin.server';
import { logEvent } from '@/lib/observability.server';
import { platformErrorResponse, readJsonBody } from '@/lib/platform-api.server';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';
import { enforceRateLimit } from '@/lib/rate-limit.server';
import { isPayoutMethod, StorePayoutError } from '@/lib/store-payouts';
import { getStorePayoutsOverview, recordStorePayout } from '@/lib/store-payouts.server';
import { isUuid } from '@/lib/tenancy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const access = await requireAdminAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, code: access.code, error: access.message },
      { status: access.status },
    );
  }
  if (!isPlatformDbConfigured()) {
    return NextResponse.json(
      { ok: false, code: 'database_not_configured', error: 'La base de datos no está configurada.' },
      { status: 503 },
    );
  }
  try {
    const overview = await getStorePayoutsOverview();
    return NextResponse.json(
      { ok: true, ...overview },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return platformErrorResponse(error);
  }
}

interface PostBody {
  storeId?: unknown;
  orderIds?: unknown;
  method?: unknown;
  reference?: unknown;
  note?: unknown;
}

export async function POST(request: Request) {
  const access = await requireAdminAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, code: access.code, error: access.message },
      { status: access.status },
    );
  }
  if (!isPlatformDbConfigured()) {
    return NextResponse.json(
      { ok: false, code: 'database_not_configured', error: 'La base de datos no está configurada.' },
      { status: 503 },
    );
  }

  const limit = await enforceRateLimit(request, 'admin-payouts', { limit: 30, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: 'rate_limited',
        error: 'Demasiadas escrituras seguidas. Espera unos segundos y reintenta.',
      },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  const body = await readJsonBody<PostBody>(request);
  const storeId = typeof body?.storeId === 'string' ? body.storeId.trim() : '';
  const rawOrderIds = body?.orderIds;
  const orderIds = Array.isArray(rawOrderIds)
    ? rawOrderIds.filter((value): value is string => typeof value === 'string')
    : [];
  if (
    !isUuid(storeId) ||
    !Array.isArray(rawOrderIds) ||
    orderIds.length !== rawOrderIds.length ||
    orderIds.length === 0 ||
    orderIds.length > 200 ||
    orderIds.some((id) => !isUuid(id))
  ) {
    return NextResponse.json(
      { ok: false, code: 'invalid_input', error: 'Se requiere storeId y una lista de pedidos válida.' },
      { status: 400 },
    );
  }
  if (!isPayoutMethod(body?.method)) {
    return NextResponse.json(
      { ok: false, code: 'invalid_input', error: 'Método de pago inválido.' },
      { status: 400 },
    );
  }

  const reference =
    typeof body?.reference === 'string' ? body.reference.trim().slice(0, 120) || null : null;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 280) || null : null;

  try {
    const payout = await recordStorePayout({
      storeId,
      orderIds,
      method: body.method,
      reference,
      note,
      createdBy: access.userId ?? (access.via === 'token' ? 'admin_token' : 'admin'),
    });
    logEvent('store_payout_recorded', {
      storeId,
      payoutId: payout.id,
      amountCents: payout.amountCents,
      orderCount: payout.orderCount,
      method: payout.method,
      adminUserId: access.userId ?? 'shared_admin_token',
      via: access.via ?? 'token',
    });
    return NextResponse.json({ ok: true, payout }, { status: 201 });
  } catch (error) {
    if (error instanceof StorePayoutError) {
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: error.status },
      );
    }
    return platformErrorResponse(error);
  }
}
