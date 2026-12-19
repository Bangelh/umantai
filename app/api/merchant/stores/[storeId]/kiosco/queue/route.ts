/**
 * GET /api/merchant/stores/:storeId/kiosco/queue
 *
 * Cola del kiosco de pedidos del dueño: solo pedidos que requieren acción y
 * solo de la tienda a la que pertenece la sesión. Nunca devuelve PINs.
 */

import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { getStoreKioskQueue } from '@/lib/store-kiosk.server';
import { requireStoreAccess } from '@/lib/stores.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ storeId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getSessionUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Necesitas iniciar sesión.', code: 'not_authenticated' },
      { status: 401 },
    );
  }

  const { storeId } = await context.params;

  try {
    await requireStoreAccess(user.id, storeId, 'admin');
    const queue = await getStoreKioskQueue(storeId);

    return NextResponse.json(
      {
        ok: true,
        payments: queue.payments,
        preparing: queue.preparing,
        ready: queue.ready,
        generatedAt: new Date().toISOString(),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return platformErrorResponse(error);
  }
}
