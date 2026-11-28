/**
 * GET /api/merchant/stores/:storeId/orders/:orderId/proof
 *
 * Entrega la captura del pago SÓLO al personal de la tienda dueña del pedido.
 * Antes la imagen vivía en `/api/media/<key>`, que es público e inmutable:
 * cualquiera con la URL (correo reenviado, historial, logs) la veía.
 *
 * `requireStoreAccess` + `store_id` en el SELECT: un pedido de otra tienda es
 * 404 aunque se conozca el UUID. La respuesta se marca `private, no-store`
 * para que no quede en cachés compartidas.
 */

import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth.server';
import { paymentProofKeyFromMetadata } from '@/lib/payment-proof';
import { platformErrorResponse } from '@/lib/platform-api.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import { getMedia } from '@/lib/storage.server';
import { requireStoreAccess } from '@/lib/stores.server';
import { isUuid } from '@/lib/tenancy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ storeId: string; orderId: string }>;
}

function notFound() {
  return NextResponse.json(
    { error: 'Comprobante no encontrado.', code: 'payment_proof_not_found' },
    { status: 404 },
  );
}

export async function GET(request: Request, context: RouteContext) {
  const user = await getSessionUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { error: 'Necesitas iniciar sesión.', code: 'not_authenticated' },
      { status: 401 },
    );
  }

  const { storeId, orderId } = await context.params;
  if (!isUuid(storeId) || !isUuid(orderId)) return notFound();

  try {
    await requireStoreAccess(user.id, storeId);

    const sql = requirePlatformSql();
    const rows = (await sql`
      SELECT metadata
        FROM orders
       WHERE id = ${orderId}::uuid
         AND store_id = ${storeId}::uuid
       LIMIT 1
    `) as Array<Record<string, unknown>>;

    const row = rows[0];
    const key = row ? paymentProofKeyFromMetadata(row.metadata) : null;
    if (!key) return notFound();

    const media = await getMedia(key);
    if (!media) return notFound();

    return new NextResponse(Buffer.from(media.bytes) as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': media.mime,
        'Content-Length': String(media.bytes.byteLength),
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[payment-proof] no se pudo leer el comprobante', error);
    return platformErrorResponse(error);
  }
}
