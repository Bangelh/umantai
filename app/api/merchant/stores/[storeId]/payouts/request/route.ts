import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth.server';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { StorePayoutError } from '@/lib/store-payouts';
import { requestStorePayoutForUser } from '@/lib/store-payouts.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ storeId: string }>;
}

/**
 * POST /api/merchant/stores/:storeId/payouts/request — el dueño de la tienda
 * avisa a UMANTAI que quiere el depósito de su saldo pendiente.
 */
export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { error: 'Necesitas iniciar sesión.', code: 'not_authenticated' },
      { status: 401 },
    );
  }
  if (!isPlatformDbConfigured()) {
    return NextResponse.json(
      { error: 'Base de datos no configurada.', code: 'db_not_configured' },
      { status: 503 },
    );
  }
  const { storeId } = await context.params;
  try {
    const result = await requestStorePayoutForUser(user.id, storeId);
    return NextResponse.json(
      { ok: true, balance: result.balance, request: result.request, created: result.created },
      { status: result.created ? 201 : 200 },
    );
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
