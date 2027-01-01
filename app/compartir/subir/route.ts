/**
 * POST /compartir/subir — recibe la captura que Android comparte a UMANTAI.
 *
 * Es el `share_target` del manifest: cuando el usuario instala UMANTAI como app
 * y en Yape toca "Compartir", UMANTAI aparece en la lista de apps. El archivo
 * llega aquí, se guarda de forma privada y temporal (bajo la tienda legacy) y se
 * redirige a `/compartir` para elegir el pedido.
 *
 * El archivo NO queda asociado a ningún pedido todavía: `/api/compartir/proof`
 * valida el enlace del pedido antes de adjuntarlo.
 */

import { NextResponse } from 'next/server';
import { CatalogError } from '@/lib/catalog';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { putImage } from '@/lib/storage.server';
import { DEFAULT_STORE_ID } from '@/lib/stores.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TEMP_OWNER = DEFAULT_STORE_ID;

function redirectTo(request: Request, query: string) {
  const target = new URL(`/compartir${query ? `?${query}` : ''}`, request.url);
  return NextResponse.redirect(target, 303);
}

function pickFile(form: FormData): File | null {
  for (const key of ['files', 'image', 'file']) {
    const values = form.getAll(key);
    for (const value of values) {
      if (value instanceof File && value.size > 0) return value;
    }
  }
  for (const value of form.values()) {
    if (value instanceof File && value.size > 0) return value;
  }
  return null;
}

export async function POST(request: Request) {
  const limited = await rateLimitGate(request, 'share-upload', { limit: 12, windowMs: 60_000 });
  if (limited) return limited;

  const form = await request.formData().catch(() => null);
  if (!form) return redirectTo(request, 'error=sin-captura');

  const file = pickFile(form);
  if (!file) return redirectTo(request, 'error=sin-captura');

  try {
    const media = await putImage({
      scope: 'store_banner',
      visibility: 'private',
      file,
      userId: null,
      storeId: TEMP_OWNER,
    });
    return redirectTo(
      request,
      `captura=${encodeURIComponent(media.key)}`,
    );
  } catch (error) {
    if (error instanceof CatalogError) {
      const code = error.code === 'media_too_large' ? 'muy-grande' : 'invalida';
      return redirectTo(request, `error=${code}`);
    }
    console.error('[compartir] no se pudo guardar la captura compartida', error);
    return redirectTo(request, 'error=invalida');
  }
}
