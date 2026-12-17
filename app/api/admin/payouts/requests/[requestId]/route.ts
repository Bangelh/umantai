/**
 * DELETE /api/admin/payouts/requests/:requestId — el admin descarta una
 * solicitud de depósito abierta sin registrar un pago.
 */

import { NextResponse } from 'next/server';
import { requireAdminAccess } from '@/lib/admin.server';
import { logEvent } from '@/lib/observability.server';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { enforceRateLimit } from '@/lib/rate-limit.server';
import { StorePayoutError } from '@/lib/store-payouts';
import { dismissStorePayoutRequest } from '@/lib/store-payouts.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ requestId: string }>;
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

  const { requestId } = await context.params;
  try {
    const dismissed = await dismissStorePayoutRequest(
      requestId,
      access.userId ?? (access.via === 'token' ? 'admin_token' : 'admin'),
    );
    logEvent('store_payout_request_dismissed', {
      storeId: dismissed.storeId,
      requestId: dismissed.id,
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
