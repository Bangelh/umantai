/**
 * POST /compartir/subir — recibe la captura que Android comparte a UMANTAI.
 *
 * Es el `share_target` del manifest: cuando el usuario instala UMANTAI como app
 * y en Yape toca "Compartir", UMANTAI aparece en la lista de apps. El archivo
 * llega aquí, se comprime a WebP y se guarda 1 día en `share_uploads`; luego se
 * redirige a `/compartir` para confirmar el pedido.
 *
 * El archivo NO queda asociado a ningún pedido todavía: `/api/compartir/proof`
 * valida el enlace del pedido antes de adjuntarlo.
 */

import sharp from 'sharp';
import { NextResponse } from 'next/server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import { detectImageFormat } from '@/lib/storage.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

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
  if (file.size > MAX_UPLOAD_BYTES) return redirectTo(request, 'error=muy-grande');

  try {
    const originalBytes = new Uint8Array(await file.arrayBuffer());
    if (!detectImageFormat(originalBytes)) return redirectTo(request, 'error=invalida');

    let bytes: Uint8Array;
    try {
      const optimized = await sharp(Buffer.from(originalBytes))
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toBuffer();
      bytes = new Uint8Array(optimized);
    } catch {
      return redirectTo(request, 'error=invalida');
    }

    const sql = requirePlatformSql();
    const rows = (await sql`
      INSERT INTO share_uploads (mime, size_bytes, data)
      VALUES ('image/webp', ${bytes.byteLength}, ${Buffer.from(bytes)})
      RETURNING id
    `) as Array<Record<string, unknown>>;
    const id = rows[0]?.id ? String(rows[0].id) : '';
    if (!id) return redirectTo(request, 'error=invalida');

    return redirectTo(request, `captura=${encodeURIComponent(id)}`);
  } catch (error) {
    console.error('[compartir] no se pudo guardar la captura compartida', error);
    return redirectTo(request, 'error=invalida');
  }
}
