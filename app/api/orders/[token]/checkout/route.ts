/**
 * POST /api/orders/:token/checkout — inicia (o reanuda) el pago en línea de un
 * pedido pendiente con Mercado Pago.
 *
 * El `token` es el `public_token` del pedido (el mismo del enlace del
 * comprador). Devuelve `{ checkoutUrl }`: la URL hospedada de Mercado Pago a la
 * que se redirige. El monto sale del pedido guardado, nunca del cliente.
 */

import { NextResponse } from 'next/server';
import { evaluateOrderPayability } from '@/lib/commerce';
import { expireStaleOrders, getOrderByPublicToken } from '@/lib/commerce.server';
import { MercadoPagoApiError } from '@/lib/mercadopago.server';
import { ensureOrderCheckout, OrderCheckoutError } from '@/lib/order-checkout.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { parseOrderPaymentMethod } from '@/lib/stores.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!UUID_PATTERN.test(token)) {
    return NextResponse.json(
      { error: 'Enlace de pedido inválido.', code: 'invalid_token' },
      { status: 400 },
    );
  }

  const gate = await rateLimitGate(request, 'order-checkout', {
    limit: 20,
    windowMs: 60_000,
    key: `order-checkout:${token}`,
  });
  if (gate) return gate;

  let order;
  try {
    order = await getOrderByPublicToken(token);
  } catch (error) {
    console.error('POST /api/orders/[token]/checkout: no se pudo leer el pedido', error);
    return NextResponse.json(
      { error: 'No se pudo cargar el pedido.', code: 'order_load_failed' },
      { status: 500 },
    );
  }

  if (!order) {
    return NextResponse.json(
      { error: 'Pedido no encontrado.', code: 'order_not_found' },
      { status: 404 },
    );
  }

  if (order.status !== 'pending_payment') {
    return NextResponse.json(
      { error: 'Este pedido ya no espera pago.', code: 'order_not_payable' },
      { status: 409 },
    );
  }

  if (parseOrderPaymentMethod(order.metadata) !== 'mercadopago') {
    return NextResponse.json(
      { error: 'Este pedido no se paga en línea.', code: 'online_payment_not_selected' },
      { status: 409 },
    );
  }

  if (evaluateOrderPayability(order) !== 'payable') {
    // El pedido está vencido pero el reaper puede no haber pasado todavía:
    // liberar de verdad reutilizando el mismo motor del cron.
    try {
      await expireStaleOrders();
    } catch (error) {
      console.error('POST /api/orders/[token]/checkout: falló el barrido de reservas', error);
    }
    return NextResponse.json(
      {
        error: 'La reserva de stock venció. Vuelve a hacer el pedido.',
        code: 'reservation_expired',
      },
      { status: 409 },
    );
  }

  try {
    const session = await ensureOrderCheckout(order, request.url);
    return NextResponse.json(
      { checkoutUrl: session.initPoint, reused: session.reused },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof OrderCheckoutError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    if (error instanceof MercadoPagoApiError) {
      return NextResponse.json(
        {
          error: 'No se pudo iniciar el pago en línea. Intenta de nuevo.',
          code: 'checkout_failed',
        },
        { status: 502 },
      );
    }
    return platformErrorResponse(error);
  }
}
