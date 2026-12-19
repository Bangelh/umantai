/**
 * scripts/merge-legacy-into-master.ts — une el catálogo del sitio al maestro.
 *
 * Los productos de `lib/products.ts` (el antiguo “Catálogo del sitio”) pasan a
 * `master_products` con su nombre, marca, categoría, descripción y precio
 * promedio en centavos. Si la identidad nombre+marca ya existe, no duplica:
 * completa los datos que falten.
 *
 * Uso (base directa, nunca pooled):
 *   node --env-file=.env.local --import tsx scripts/merge-legacy-into-master.ts
 *
 * Es idempotente. No borra ni archiva productos existentes.
 */

import { getDatabaseUrl } from '../lib/db';
import { getPrefixedEnv } from '../lib/env';
import { createSqlClient } from '../lib/db-driver.server';
import { baseProductsData } from '../lib/products';

async function main() {
  const url = getPrefixedEnv('POSTGRES_URL_NON_POOLING') ?? getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL.');
  const sql = createSqlClient(url);

  let inserted = 0;
  let updated = 0;

  for (const product of baseProductsData) {
    const priceCents = Math.max(0, Math.round(Number(product.price) * 100));
    const brand = product.brand?.trim() || null;
    const category = product.category?.trim() || null;
    const description = product.description?.trim() || null;
    const slug = product.slug.trim();

    const existingRows = await sql`
      SELECT id, price_cents, description, category
        FROM master_products
       WHERE archived_at IS NULL
         AND normalized_name = normalize_search_text(${product.name})
         AND normalize_search_text(COALESCE(brand, '')) = normalize_search_text(${brand ?? ''})
       LIMIT 1
    `;
    const existing = existingRows[0] as Record<string, unknown> | undefined;

    if (existing) {
      await sql`
        UPDATE master_products
           SET price_cents = CASE WHEN price_cents = 0 THEN ${priceCents} ELSE price_cents END,
               description = COALESCE(description, ${description}),
               category = COALESCE(category, ${category}),
               updated_at = NOW()
         WHERE id = ${String(existing.id)}::uuid
      `;
      updated += 1;
      continue;
    }

    const slugTaken = await sql`
      SELECT 1 FROM master_products WHERE slug = ${slug} LIMIT 1
    `;
    const finalSlug = slugTaken[0] ? `${slug}-legacy` : slug;

    await sql`
      INSERT INTO master_products (
        slug, name, brand, category, description, price_cents, currency, active
      ) VALUES (
        ${finalSlug}, ${product.name}, ${brand}, ${category}, ${description},
        ${priceCents}, 'PEN', TRUE
      )
      ON CONFLICT DO NOTHING
    `;
    inserted += 1;
  }

  console.info(`[merge-legacy-into-master] insertados=${inserted} actualizados=${updated}`);
}

main().catch((error) => {
  console.error('[merge-legacy-into-master] falló', error);
  process.exitCode = 1;
});
