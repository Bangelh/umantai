/**
 * DELETE /api/admin/payouts/:payoutId — deshace un pago registrado por error.
 *
 * Los pedidos cubiertos vuelven a quedar pendientes (los ítems se borran en
 * cascada). Queda registrado en el log de eventos quién lo deshizo.
 */

import { NextResponse } from 'next/server';
import { requireAdminAccess } from '@/lib/admin.server';
import { logEvent } from '@/lib/observability.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';
import { enforceRateLimit } from '@/lib/rate-limit.server';
import { StorePayoutError } from '@/lib/store-payouts';
import { undoStorePayout } from '@/lib/store-payouts.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ payoutId: string }>;
}

export async function DELETE(request: Request, context: RouteContext) {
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

  const { payoutId } = await context.params;
  try {
    const undone = await undoStorePayout(payoutId);
    logEvent('store_payout_undone', {
      storeId: undone.storeId,
      payoutId: undone.id,
      amountCents: undone.amountCents,
      adminUserId: access.userId ?? 'shared_admin_token',
      via: access.via ?? 'token',
    });
    return NextResponse.json({ ok: true });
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
