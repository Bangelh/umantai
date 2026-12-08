/**
 * GET /api/media/<object_key> — imagen pública del driver DB.
 *
 * La key la genera el servidor. Solo se sirven assets públicos, no archivados y
 * con MIME validado al subirlos. Cache inmutable: la key cambia si cambia la
 * imagen. Los comprobantes de pago son privados y no pasan por acá.
 */

import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/rate-limit.server';
import { getPublicMedia, isValidMediaKey } from '@/lib/storage.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ key: string[] }>;
}

export async function GET(request: Request, context: RouteContext) {
  const { key: parts } = await context.params;
  const key = Array.isArray(parts) ? parts.join('/') : '';
  if (!isValidMediaKey(key)) {
    return NextResponse.json({ error: 'Imagen no encontrada.' }, { status: 404 });
  }

  // Sin sesión, este endpoint lee bytes de la base: un límite por IP evita que se
  // use como amplificador de carga. Las imágenes se cachean aparte en el CDN.
  const limit = await enforceRateLimit(request, 'media', { limit: 240, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Demasiadas solicitudes.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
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
        // `s-maxage` permite que el CDN de Vercel guarde la respuesta; sin él
        // cada visitante vuelve a invocar la función.
        'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[media] no se pudo leer el asset', error);
    return NextResponse.json({ error: 'Imagen no disponible.' }, { status: 500 });
  }
}
