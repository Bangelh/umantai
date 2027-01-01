/**
 * POST /api/merchant/stores/:storeId/orders/:orderId/refund
 *
 * La tienda reembolsa un pedido pagado desde su panel. Solo se permite ANTES
 * de que el pedido esté listo para recoger (`confirmed` o `preparing`): una vez
 * listo o entregado, el reembolso ya no se hace desde el panel.
 *
 * Usa `refundOrder()` (migración 036): revoca el PIN, devuelve el stock y deja
 * el pedido en `refunded`. El dinero se devuelve por fuera (Yape/Plin/efectivo),
 * porque el cobro fue directo a la tienda.
 */

import { NextResponse } from 'next/server';
import { classifyCommerceError } from '@/lib/commerce';
import { refundOrder } from '@/lib/commerce.server';
import { getSessionUser } from '@/lib/auth.server';
import { logEvent } from '@/lib/observability.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { requireStoreAccess } from '@/lib/stores.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFUNDABLE_STATUSES = new Set(['confirmed', 'preparing']);

interface RouteContext {
  params: Promise<{ storeId: string; orderId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { error: 'Necesitas iniciar sesión.', code: 'not_authenticated' },
      { status: 401 },
    );
  }

  const { storeId, orderId } = await context.params;
  if (!UUID_PATTERN.test(orderId)) {
    return NextResponse.json(
      { error: 'Pedido inválido.', code: 'invalid_order_id' },
      { status: 400 },
    );
  }

  const gate = await rateLimitGate(request, 'merchant-order-refund', {
    limit: 10,
    windowMs: 60_000,
    key: `order-refund:${user.id}`,
  });
  if (gate) return gate;

  try {
    await requireStoreAccess(user.id, storeId, 'admin');

    const sql = requirePlatformSql();
    const rows = (await sql`
      SELECT id, status, payment_status
        FROM orders
       WHERE id = ${orderId}::uuid
         AND store_id = ${storeId}::uuid
       LIMIT 1
    `) as Array<Record<string, unknown>>;

    const row = rows[0];
    if (!row) {
      return NextResponse.json(
        { error: 'Pedido no encontrado.', code: 'order_not_found' },
        { status: 404 },
      );
    }

    if (!REFUNDABLE_STATUSES.has(String(row.status))) {
      return NextResponse.json(
        {
          error:
            'Solo puedes reembolsar antes de marcar el pedido como listo para recoger.',
          code: 'order_not_refundable',
        },
        { status: 409 },
      );
    }

    const refunded = await refundOrder(orderId, {
      reason: 'merchant_refund',
      actor: `merchant:${user.id}`,
      refund: { source: 'merchant_panel', storeId, by: user.id },
    });

    logEvent('order_refunded_by_merchant', { storeId, orderId, userId: user.id });

    return NextResponse.json({
      ok: true,
      order: refunded
        ? { status: refunded.status, paymentStatus: refunded.paymentStatus }
        : null,
    });
  } catch (error) {
    const code = classifyCommerceError(error);
    if (code) {
      return NextResponse.json(
        {
          error:
            code === 'order_not_paid'
              ? 'Este pedido no tiene un pago confirmado.'
              : 'No se pudo reembolsar el pedido en su estado actual.',
          code,
        },
        { status: 409 },
      );
    }
    return platformErrorResponse(error);
  }
}
