/**
 * POST /api/merchant/stores/:storeId/kiosco/pickup
 *
 * Entrega un pedido desde el kiosco del dueño: recibe el número de pedido y el
 * PIN de 6 dígitos que dicta el cliente. Verifica que el pedido y el PIN sean
 * de ESTA tienda antes de canjearlos con el mismo motor del kiosco general.
 *
 * Body: `{ orderNumber: string, code: string }`
 */

import { after, NextResponse } from 'next/server';
import { redeemPickupCode } from '@/lib/commerce.server';
import { getSessionUser } from '@/lib/auth.server';
import { isPlatformAdminUser } from '@/lib/platform-admin.server';
import { notifyLowStockAfterSale } from '@/lib/notifications.server';
import { notifyBuyerOrderDeliveredSafely } from '@/lib/whatsapp.server';
import { platformErrorResponse, readJsonBody } from '@/lib/platform-api.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { requireStoreAccess } from '@/lib/stores.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FAILURE_COPY: Record<string, string> = {
  pickup_code_not_found: 'El número de pedido o el PIN no coinciden. Revisa ambos datos.',
  pickup_code_expired: 'El PIN venció. Marca el pedido como listo otra vez para emitir uno nuevo.',
  pickup_code_locked: 'Demasiados intentos fallidos. Pide ayuda a un supervisor.',
  pickup_code_already_used: 'Ese pedido ya se entregó antes.',
  pickup_rate_limited: 'Demasiados intentos seguidos. Espera un par de minutos.',
  order_requires_review:
    'Este pedido tiene un problema de stock o pago pendiente de revisión. No entregues nada.',
};

interface RouteContext {
  params: Promise<{ storeId: string }>;
}

interface Body {
  orderNumber?: unknown;
  code?: unknown;
}

export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Necesitas iniciar sesión.', code: 'not_authenticated' },
      { status: 401 },
    );
  }

  if (await isPlatformAdminUser({ id: user.id, email: user.email })) {
    return NextResponse.json(
      { ok: false, code: 'admin_forbidden', error: 'El administrador de plataforma no usa el kiosco de tiendas.' },
      { status: 403 },
    );
  }

  const { storeId } = await context.params;

  const gate = await rateLimitGate(request, 'store-kiosk-pickup', {
    limit: 20,
    windowMs: 60_000,
    key: `store-kiosk-pickup:${user.id}`,
  });
  if (gate) return gate;

  const body = await readJsonBody<Body>(request);
  const orderNumber =
    typeof body?.orderNumber === 'string' ? body.orderNumber.trim().toUpperCase() : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';

  if (!orderNumber) {
    return NextResponse.json(
      { ok: false, code: 'invalid_order_number', error: 'Escribe el número de pedido.' },
      { status: 400 },
    );
  }

  if (!/^[0-9]{6}$/.test(code)) {
    return NextResponse.json(
      { ok: false, code: 'invalid_code_format', error: 'El PIN son 6 números.' },
      { status: 400 },
    );
  }

  try {
    await requireStoreAccess(user.id, storeId, 'admin');
    const sql = requirePlatformSql();

    const orderRows = (await sql`
      SELECT id, status
        FROM orders
       WHERE store_id = ${storeId}::uuid
         AND upper(order_number) = ${orderNumber}
       LIMIT 1
    `) as Array<Record<string, unknown>>;

    const order = orderRows[0];
    if (!order) {
      return NextResponse.json(
        {
          ok: false,
          code: 'order_not_found',
          error: 'No encontramos un pedido con ese número en tu tienda.',
        },
        { status: 200 },
      );
    }

    if (order.status !== 'ready_for_pickup') {
      return NextResponse.json(
        {
          ok: false,
          code: 'order_not_ready',
          error: 'Este pedido todavía no está listo para recoger.',
        },
        { status: 200 },
      );
    }

    const codeRows = (await sql`
      SELECT pc.id
        FROM pickup_codes pc
       WHERE pc.order_id = ${String(order.id)}::uuid
         AND pc.code = ${code}
       LIMIT 1
    `) as Array<Record<string, unknown>>;

    if (!codeRows[0]) {
      return NextResponse.json(
        {
          ok: false,
          code: 'pickup_code_not_found',
          error: FAILURE_COPY.pickup_code_not_found,
        },
        { status: 200 },
      );
    }

    const result = await redeemPickupCode({
      code,
      redeemedBy: `merchant:${user.id}`,
      deviceId: `kiosco:${storeId}`,
    });

    if (!result.ok) {
      const failureCode = result.error_code ?? 'pickup_code_not_found';
      return NextResponse.json(
        {
          ok: false,
          error: FAILURE_COPY[failureCode] ?? 'No se pudo validar el PIN.',
          code: failureCode,
        },
        { status: failureCode === 'pickup_rate_limited' ? 429 : 200 },
      );
    }

    if (result.order_id) {
      const deliveredId = result.order_id;
      after(async () => {
        await notifyBuyerOrderDeliveredSafely(deliveredId).catch(() => null);
      });
      await notifyLowStockAfterSale(deliveredId).catch(() => null);
    }

    return NextResponse.json({
      ok: true,
      orderId: result.order_id,
      orderNumber: result.order_number ?? orderNumber,
      committedLines: result.committed_lines,
    });
  } catch (error) {
    return platformErrorResponse(error);
  }
}
