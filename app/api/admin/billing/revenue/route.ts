import { NextResponse } from 'next/server';
import { requireAdminAccess } from '@/lib/admin.server';
import { getSubscriptionRevenueOverview } from '@/lib/billing/subscriptions.server';
import { platformErrorResponse } from '@/lib/platform-api.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/admin/billing/revenue — ingresos mensuales de suscripciones. */
export async function GET(request: Request) {
  const access = await requireAdminAccess(request);
  if (!access.ok) {
    return NextResponse.json({ error: access.message, code: access.code }, { status: access.status });
  }
  try {
    const overview = await getSubscriptionRevenueOverview();
    return NextResponse.json(
      { ok: true, ...overview },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return platformErrorResponse(error);
  }
}
