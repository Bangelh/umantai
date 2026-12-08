/**
 * POST /api/orders/:token/proof — el comprador sube la captura de su pago.
 *
 * El `token` es el `public_token` del pedido, el mismo del enlace que el
 * comprador ya tiene. Solo se acepta mientras el pedido siga `pending_payment` y
 * su reserva esté viva: subir un comprobante a un pedido vencido no reserva
 * nada y confundiría a la tienda.
 *
 * La imagen se guarda como media PRIVADA (`private/…`): no se sirve por
 * `/api/media`, que es público e inmutable. Sólo la lee la tienda dueña del
 * pedido, desde la ruta autenticada de su panel. El comprador no necesita
 * volver a verla: ya sabe qué captura subió.
 */

import { NextResponse, after } from 'next/server';
import { evaluateOrderPayability } from '@/lib/commerce';
import { getOrderByPublicToken } from '@/lib/commerce.server';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { putImage } from '@/lib/storage.server';
import { paymentProofRoute } from '@/lib/payment-proof';
import { notifyPaymentProofSafely } from '@/lib/notifications.server';
import { notifyStorePaymentProofSafely } from '@/lib/whatsapp.server';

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

  const gate = await rateLimitGate(request, 'order-payment-proof', {
    limit: 6,
    windowMs: 60_000,
    key: `payment-proof:${token}`,
  });
  if (gate) return gate;

  let order;
  try {
    order = await getOrderByPublicToken(token);
  } catch (error) {
    console.error('POST /api/orders/[token]/proof: no se pudo leer el pedido', error);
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

  if (evaluateOrderPayability(order) !== 'payable') {
    return NextResponse.json(
      {
        error: 'La reserva de stock venció. Vuelve a hacer el pedido.',
        code: 'reservation_expired',
      },
      { status: 409 },
    );
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'Falta la captura del pago.', code: 'media_missing' },
      { status: 400 },
    );
  }

  try {
    const sql = requirePlatformSql();
    const storeRows = (await sql`
      SELECT store_id FROM orders WHERE id = ${order.id}::uuid LIMIT 1
    `) as Array<Record<string, unknown>>;
    const storeId = storeRows[0] ? String(storeRows[0].store_id) : null;
    if (!storeId) {
      return NextResponse.json(
        { error: 'Pedido sin tienda.', code: 'store_not_found' },
        { status: 404 },
      );
    }

    // Un pedido tiene UN comprobante vigente. Sin esta guarda, el mismo enlace
    // podía subir capturas indefinidamente (2 MB cada una) y la tienda revisaba
    // una versión distinta de la que el comprador creía haber enviado.
    const proofRows = (await sql`
      SELECT metadata -> 'paymentProof' ->> 'status' AS status
        FROM orders
       WHERE id = ${order.id}::uuid
       LIMIT 1
    `) as Array<Record<string, unknown>>;
    const proofStatus = proofRows[0]?.status;
    if (proofStatus === 'submitted' || proofStatus === 'approved') {
      return NextResponse.json(
        {
          error: 'Este pedido ya tiene un comprobante en revisión.',
          code: 'payment_proof_already_submitted',
        },
        { status: 409 },
      );
    }

    const media = await putImage({
      scope: 'store_banner',
      visibility: 'private',
      file,
      userId: null,
      storeId,
    });

    // La reserva deja de correr cuando el comprobante ya está en manos de la
    // tienda: el comprador pagó y el pedido espera revisión, no el contador.
    const updated = (await sql`
      UPDATE orders
         SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
               'paymentProof', jsonb_build_object(
                 'key', ${media.key}::text,
                 'url', ${paymentProofRoute(storeId, order.id)}::text,
                 'uploadedAt', to_jsonb(NOW()),
                 'status', 'submitted'
               )
             ),
             reservation_expires_at = NULL,
             updated_at = NOW()
       WHERE id = ${order.id}::uuid
         AND status = 'pending_payment'
         AND COALESCE(metadata -> 'paymentProof' ->> 'status', '') NOT IN ('submitted', 'approved')
      RETURNING id
    `) as Array<Record<string, unknown>>;

    if (!updated[0]) {
      return NextResponse.json(
        { error: 'Este pedido ya no espera pago.', code: 'order_not_payable' },
        { status: 409 },
      );
    }

    // Avisar a la tienda por correo y WhatsApp. La captura ya está guardada: si
    // un aviso falla, el comprador puede reintentar sin perder nada.
    after(async () => {
      await Promise.allSettled([
        notifyPaymentProofSafely(order.id),
        notifyStorePaymentProofSafely(order.id),
      ]);
    });

    // La URL del comprobante no sale de acá: es privada y sólo la tienda la lee.
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return platformErrorResponse(error);
  }
}
