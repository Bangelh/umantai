/**
 * scripts/seed-images-ai.ts — sube las fotos de estudio a la base.
 *
 * · `scripts/product-images.txt` tiene una línea por producto: slug + URL.
 * · Cada rubro de tienda usa una foto de fachada propia.
 * · Reemplaza la imagen anterior: guarda el archivo en el driver de medios y
 *   actualiza `store_products.image_url`, `stores.logo_url` e `stores.image_url`.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/seed-images-ai.ts
 */

import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { getDatabaseUrl } from '../lib/db';
import { createSqlClient } from '../lib/db-driver.server';
import { putImage } from '../lib/storage.server';

const STORE_PHOTOS: Record<string, string> = {
  abarrotes: 'https://www.codebuff.com/api/v1/generate-image/387af786-4d77-4886-bc1c-f6d96c875e79.jpg',
  ferretería: 'https://www.codebuff.com/api/v1/generate-image/bbdbde42-b101-462b-ba5e-35b2a7987cd1.jpg',
  panadería: 'https://www.codebuff.com/api/v1/generate-image/12b7fb4c-37fa-48e5-ae2c-43535e0313a2.jpg',
  botica: 'https://www.codebuff.com/api/v1/generate-image/fe4e4d13-1dd3-4993-ab0f-e23639b1450f.jpg',
  librería: 'https://www.codebuff.com/api/v1/generate-image/dd0470a1-db59-40a4-912a-c433475d01bc.jpg',
  telas: 'https://www.codebuff.com/api/v1/generate-image/29959f77-bfa1-4893-adb6-57b60f85253c.jpg',
  mercería: 'https://www.codebuff.com/api/v1/generate-image/51ed7ee9-519e-4397-a2ed-6bb601f0fc28.jpg',
  ropa: 'https://www.codebuff.com/api/v1/generate-image/3727766f-51cb-4c30-a6b2-6ffd08e5b150.jpg',
  calzado: 'https://www.codebuff.com/api/v1/generate-image/b31e75af-871e-4cf9-9fbe-415bc943cc01.jpg',
};

const FALLBACK_STORE_PHOTO = STORE_PHOTOS.abarrotes;

/** Descarga y reduce a 720 px en JPEG: pesa ~80 KB y carga rápido en móvil. */
async function download(url: string): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`download_${response.status}`);
  const original = Buffer.from(await response.arrayBuffer());
  if (original.byteLength === 0) throw new Error('archivo vacío');
  const bytes = await sharp(original)
    .resize(720, 720, { fit: 'cover' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  if (bytes.byteLength > 2 * 1024 * 1024) throw new Error('imagen demasiado grande');
  return new File([bytes], 'foto.jpg', { type: 'image/jpeg' });
}

async function main() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL.');
  const sql = createSqlClient(url);

  const lines = (await readFile('scripts/product-images.txt', 'utf8'))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [slug, source] = line.split(/\s+/);
      return { slug, source };
    });

  const report = { products: 0, stores: 0, failed: [] as string[] };

  // ── Productos: una foto por slug; todas las tiendas que lo venden la usan.
  for (const { slug, source } of lines) {
    try {
      const rows = (await sql`
        SELECT sp.id::text AS product_id, sp.store_id::text AS store_id
          FROM store_products sp
          JOIN stores s ON s.id = sp.store_id
         WHERE sp.slug = ${slug} AND s.active
         ORDER BY sp.id
         LIMIT 1
      `) as Array<Record<string, unknown>>;
      const row = rows[0];
      if (!row) throw new Error('producto no encontrado');

      const file = await download(source);
      const media = await putImage({
        scope: 'product_image',
        file,
        userId: null,
        storeId: String(row.store_id),
        storeProductId: String(row.product_id),
      });

      await sql`
        UPDATE store_products SET image_url = ${media.url}, updated_at = NOW()
         WHERE slug = ${slug}
      `;
      report.products += 1;
      console.info(`[producto] ${slug}`);
    } catch (error) {
      report.failed.push(`producto:${slug}:${error instanceof Error ? error.message : 'error'}`);
    }
  }

  // ── Tiendas: la foto del rubro, una copia por tienda.
  const stores = (await sql`
    SELECT id::text AS id, name, category FROM stores WHERE active ORDER BY category, name
  `) as Array<Record<string, unknown>>;

  for (const store of stores) {
    const category = String(store.category ?? '');
    const source = STORE_PHOTOS[category] ?? FALLBACK_STORE_PHOTO;
    try {
      const file = await download(source);
      const media = await putImage({
        scope: 'store_logo',
        file,
        userId: null,
        storeId: String(store.id),
      });
      await sql`
        UPDATE stores SET logo_url = ${media.url}, image_url = ${media.url}, updated_at = NOW()
         WHERE id = ${String(store.id)}::uuid
      `;
      report.stores += 1;
      console.info(`[tienda] ${String(store.name)} (${category})`);
    } catch (error) {
      report.failed.push(`tienda:${String(store.name)}:${error instanceof Error ? error.message : 'error'}`);
    }
  }

  console.info(JSON.stringify({ ok: true, ...report }, null, 2));
}

main().catch((error) => {
  console.error('[seed-images-ai] falló', error);
  process.exitCode = 1;
});
