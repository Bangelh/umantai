/**
 * GET /api/media/<object_key> — imagen pública del driver DB.
 *
 * La key la genera el servidor. Solo se sirven assets públicos, no archivados y
 * con MIME validado al subirlos. Cache inmutable: la key cambia si cambia la
 * imagen. Los comprobantes de pago son privados y no pasan por acá.
 */

import { NextResponse } from 'next/server';
import { getPublicMedia, isValidMediaKey } from '@/lib/storage.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ key: string[] }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { key: parts } = await context.params;
  const key = Array.isArray(parts) ? parts.join('/') : '';
  if (!isValidMediaKey(key)) {
    return NextResponse.json({ error: 'Imagen no encontrada.' }, { status: 404 });
  }

  try {
    const media = await getPublicMedia(key);
    if (!media) {
      return NextResponse.json({ error: 'Imagen no encontrada.' }, { status: 404 });
    }
    return new NextResponse(Buffer.from(media.bytes) as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': media.mime,
        'Content-Length': String(media.bytes.byteLength),
        // La key cambia cuando cambia la imagen: se puede cachear para siempre.
        // `s-maxage` es lo que hace que un CDN compartido (Netlify) guarde la
        // respuesta; sin él cada visitante vuelve a invocar la función.
        'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        // Netlify usa esta cabecera para su CDN y la elimina antes de responder
        // al navegador. `durable` mantiene la entrada entre deploys.
        'Netlify-CDN-Cache-Control': 'public, s-maxage=31536000, durable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[media] no se pudo leer el asset', error);
    return NextResponse.json({ error: 'Imagen no disponible.' }, { status: 500 });
  }
}
