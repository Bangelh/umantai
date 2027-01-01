/**
 * POST /api/compartir/proof — adjunta la captura compartida desde Yape a un pedido.
 *
 * Recibe `{ token, shareId }`:
 *   · `token` es el `public_token` del pedido (el enlace /pedido/<token>).
 *   · `shareId` es la captura temporal que dejó `/compartir/subir`.
 *
 * Valida que el pedido siga esperando pago con reserva viva, mueve la imagen al
 * almacenamiento privado de la tienda y actualiza `orders.metadata.paymentProof`
 * con el mismo formato que la subida normal. La tienda recibe los mismos avisos.
 */

import { after, NextResponse } from 'next/server';
import { evaluateOrderPayability } from '@/lib/commerce';
import { getOrderByPublicToken } from '@/lib/commerce.server';
import { notifyStorePaymentProofSafely } from '@/lib/whatsapp.server';
import { notifyPaymentProofSafely } from '@/lib/notifications.server';
import { paymentProofRoute } from '@/lib/payment-proof';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { putImage } from '@/lib/storage.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (UUID_PATTERN.test(text)) return text;
  const match = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return match ? match[0] : null;
}

export async function POST(request: Request) {
  const gate = await rateLimitGate(request, 'share-proof', { limit: 12, windowMs: 60_000 });
  if (gate) return gate;

  let body: { token?: unknown; shareId?: unknown };
  try {
    body = (await request.json()) as { token?: unknown; shareId?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida.', code: 'invalid_body' },
      { status: 400 },
    );
  }

  const token = readToken(body.token);
  const shareId = typeof body.shareId === 'string' ? body.shareId.trim() : '';
  if (!token) {
    return NextResponse.json(
      { error: 'Ingresa el enlace o código del pedido.', code: 'invalid_token' },
      { status: 400 },
    );
  }
  if (!UUID_PATTERN.test(shareId)) {
    return NextResponse.json(
      { error: 'La captura compartida ya no está disponible.', code: 'share_missing' },
      { status: 404 },
    );
  }

  let order;
  try {
    order = await getOrderByPublicToken(token);
  } catch (error) {
    console.error('[compartir] no se pudo leer el pedido', error);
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

  try {
    const sql = requirePlatformSql();
    const shareRows = (await sql`
      SELECT mime, data
        FROM share_uploads
       WHERE id = ${shareId}::uuid
         AND expires_at > NOW()
       LIMIT 1
    `) as Array<Record<string, unknown>>;
    const share = shareRows[0];
    if (!share) {
      return NextResponse.json(
        { error: 'La captura compartida ya no está disponible.', code: 'share_missing' },
        { status: 404 },
      );
    }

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

    const bytes = Uint8Array.from(share.data as Uint8Array);
    const file = new File([bytes], 'captura.webp', { type: String(share.mime || 'image/webp') });
    const stored = await putImage({
      scope: 'store_banner',
      visibility: 'private',
      file,
      userId: null,
      storeId,
    });

    const updated = (await sql`
      UPDATE orders
         SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
               'paymentProof', jsonb_build_object(
                 'key', ${stored.key}::text,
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

    // La captura temporal ya cumplió su función: se borra.
    await sql`
      DELETE FROM share_uploads WHERE id = ${shareId}::uuid
    `;

    after(async () => {
      await Promise.allSettled([
        notifyPaymentProofSafely(order.id),
        notifyStorePaymentProofSafely(order.id),
      ]);
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return platformErrorResponse(error);
  }
}
