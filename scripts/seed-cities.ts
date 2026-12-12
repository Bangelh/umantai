/**
 * scripts/seed-cities.ts — tiendas de ejemplo en Lima, Trujillo, Piura y Máncora.
 *
 * Idempotente: usa el slug único de cada tienda y la clave de idempotencia de
 * `inventory_apply_movement`. Re-ejecutarlo actualiza los datos y NO duplica
 * stock ni productos.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/seed-cities.ts
 */

import { getDatabaseUrl } from '../lib/db';
import { createSqlClient } from '../lib/db-driver.server';
import { buildOptionSchema, generateSku, variantKeyFromOptionValues } from '../lib/catalog';
import { changeStorePlan } from '../lib/billing/subscriptions.server';

interface SeedVariant {
  optionValues: Record<string, string>;
  priceCents?: number | null;
  stock: number;
}

interface SeedProduct {
  slug: string;
  masterSlug: string | null;
  name: string;
  brand: string | null;
  category: string;
  priceCents: number;
  unit: string;
  stock: number;
  variants?: SeedVariant[];
}

interface SeedStore {
  slug: string;
  name: string;
  category: string;
  description: string;
  address: string;
  district: string;
  city: string;
  latitude: number;
  longitude: number;
  planCode: 'free' | 'starter' | 'growth';
  products: SeedProduct[];
}

const STORES: SeedStore[] = [
  {
    slug: 'libreria-quevedo',
    name: 'Librería Quevedo',
    category: 'librería',
    description: 'Cuadernos, útiles y libros escolares para todo el año.',
    address: 'Av. José Larco 345',
    district: 'Miraflores',
    city: 'Lima',
    latitude: -12.1219,
    longitude: -77.0297,
    planCode: 'starter',
    products: [
      { slug: 'cuaderno-a4-100h', masterSlug: null, name: 'Cuaderno A4 100 hojas', brand: 'Standford', category: 'librería', priceCents: 850, unit: 'unidad', stock: 60 },
      { slug: 'lapicero-pilot-azul', masterSlug: null, name: 'Lapicero azul', brand: 'Pilot', category: 'librería', priceCents: 250, unit: 'unidad', stock: 120 },
      { slug: 'papel-bond-a4', masterSlug: null, name: 'Papel bond A4 (500 hojas)', brand: 'Report', category: 'librería', priceCents: 1650, unit: 'paquete', stock: 34 },
      { slug: 'mochila-escolar', masterSlug: null, name: 'Mochila escolar', brand: 'Totto', category: 'librería', priceCents: 8900, unit: 'unidad', stock: 0, variants: [
        { optionValues: { color: 'azul' }, priceCents: 8900, stock: 7 },
        { optionValues: { color: 'negro' }, priceCents: 8900, stock: 5 },
      ] },
    ],
  },
  {
    slug: 'bodega-el-trujillano',
    name: 'Bodega El Trujillano',
    category: 'abarrotes',
    description: 'Despensa diaria, granos y bebidas en el centro de Trujillo.',
    address: 'Jr. Pizarro 456',
    district: 'Trujillo',
    city: 'Trujillo',
    latitude: -8.1116,
    longitude: -79.0287,
    planCode: 'growth',
    products: [
      { slug: 'arroz-costeno-5kg', masterSlug: 'arroz', name: 'Arroz costeño 5 kg', brand: 'Costeño', category: 'abarrotes', priceCents: 2550, unit: 'unidad', stock: 30 },
      { slug: 'azucar-rubia-1kg', masterSlug: null, name: 'Azúcar rubia 1 kg', brand: 'Cartavio', category: 'abarrotes', priceCents: 480, unit: 'kg', stock: 45 },
      { slug: 'aceite-primor-1l', masterSlug: 'aceite', name: 'Aceite Primor 1 L', brand: 'Primor', category: 'abarrotes', priceCents: 1350, unit: 'unidad', stock: 22 },
      { slug: 'leche-evaporada-tarrito', masterSlug: null, name: 'Leche evaporada tarro 400 g', brand: 'Gloria', category: 'abarrotes', priceCents: 450, unit: 'unidad', stock: 60 },
    ],
  },
  {
    slug: 'calzado-trujillo',
    name: 'Calzado Trujillo',
    category: 'calzado',
    description: 'Zapatillas y calzado de cuero hechos en La Libertad.',
    address: 'Av. España 789',
    district: 'Trujillo',
    city: 'Trujillo',
    latitude: -8.108,
    longitude: -79.02,
    planCode: 'free',
    products: [
      { slug: 'zapatillas-urbanas', masterSlug: 'zapatos', name: 'Zapatillas urbanas', brand: 'Andes', category: 'calzado', priceCents: 14900, unit: 'unidad', stock: 12, variants: [
        { optionValues: { talla: '39' }, priceCents: 14900, stock: 4 },
        { optionValues: { talla: '40' }, priceCents: 14900, stock: 5 },
        { optionValues: { talla: '41' }, priceCents: 14900, stock: 3 },
      ] },
      { slug: 'zapatos-cuero', masterSlug: null, name: 'Zapatos de cuero', brand: 'Trujillo', category: 'calzado', priceCents: 18900, unit: 'unidad', stock: 8 },
    ],
  },
  {
    slug: 'telas-piura',
    name: 'Telas Piura',
    category: 'telas',
    description: 'Telas por metro y mercería para confección.',
    address: 'Calle Lima 321',
    district: 'Piura',
    city: 'Piura',
    latitude: -5.1945,
    longitude: -80.6328,
    planCode: 'starter',
    products: [
      { slug: 'tela-algodon', masterSlug: 'tela', name: 'Tela de algodón', brand: null, category: 'telas', priceCents: 1600, unit: 'metro', stock: 50 },
      { slug: 'tela-lino', masterSlug: 'tela', name: 'Tela de lino', brand: null, category: 'telas', priceCents: 1950, unit: 'metro', stock: 25 },
      { slug: 'hilo-poliester', masterSlug: null, name: 'Hilo de poliéster', brand: 'Coats', category: 'mercería', priceCents: 650, unit: 'unidad', stock: 80 },
    ],
  },
  {
    slug: 'bodega-san-martin',
    name: 'Bodega San Martín',
    category: 'abarrotes',
    description: 'Abarrotes y productos de primera necesidad en Castilla.',
    address: 'Av. Sánchez Cerro 210',
    district: 'Castilla',
    city: 'Piura',
    latitude: -5.19,
    longitude: -80.64,
    planCode: 'free',
    products: [
      { slug: 'arroz-granel', masterSlug: 'arroz', name: 'Arroz a granel', brand: null, category: 'abarrotes', priceCents: 1250, unit: 'kg', stock: 40, variants: [
        { optionValues: { presentacion: '1 kg' }, priceCents: 1250, stock: 40 },
        { optionValues: { presentacion: '5 kg' }, priceCents: 5800, stock: 12 },
      ] },
      { slug: 'frijol-canario-1kg', masterSlug: null, name: 'Frijol canario 1 kg', brand: null, category: 'abarrotes', priceCents: 950, unit: 'kg', stock: 26 },
      { slug: 'aceite-primor-1l', masterSlug: 'aceite', name: 'Aceite Primor 1 L', brand: 'Primor', category: 'abarrotes', priceCents: 1320, unit: 'unidad', stock: 18 },
    ],
  },
  {
    slug: 'panaderia-la-espiga',
    name: 'Panadería La Espiga',
    category: 'panadería',
    description: 'Pan del día, tortas y café en el centro de Máncora.',
    address: 'Av. Piura 123',
    district: 'Máncora',
    city: 'Máncora',
    latitude: -4.1072,
    longitude: -81.0477,
    planCode: 'starter',
    products: [
      { slug: 'pan-frances', masterSlug: null, name: 'Pan francés', brand: null, category: 'panadería', priceCents: 30, unit: 'unidad', stock: 200 },
      { slug: 'torta-chocolate', masterSlug: null, name: 'Torta de chocolate', brand: null, category: 'panadería', priceCents: 4500, unit: 'unidad', stock: 6 },
      { slug: 'cafe-pasado', masterSlug: null, name: 'Café pasado 8 oz', brand: null, category: 'panadería', priceCents: 400, unit: 'unidad', stock: 90 },
    ],
  },
  {
    slug: 'ferreteria-el-tornillo',
    name: 'Ferretería El Tornillo',
    category: 'ferretería',
    description: 'Herramientas y materiales para la obra y el hogar.',
    address: 'Calle Los Pinos 45',
    district: 'Máncora',
    city: 'Máncora',
    latitude: -4.1,
    longitude: -81.05,
    planCode: 'growth',
    products: [
      { slug: 'martillo-pro', masterSlug: 'martillo', name: 'Martillo profesional', brand: 'Truper', category: 'ferretería', priceCents: 3600, unit: 'unidad', stock: 10 },
      { slug: 'cinta-metrica-5m', masterSlug: null, name: 'Cinta métrica 5 m', brand: 'Stanley', category: 'ferretería', priceCents: 1990, unit: 'unidad', stock: 15 },
      { slug: 'cable-electrico-10m', masterSlug: null, name: 'Cable eléctrico 10 m', brand: 'Indeco', category: 'ferretería', priceCents: 4200, unit: 'rollo', stock: 9 },
    ],
  },
];

const MASTER_PRODUCTS: Array<{ slug: string; name: string; category: string }> = [
  { slug: 'arroz', name: 'Arroz', category: 'abarrotes' },
  { slug: 'aceite', name: 'Aceite', category: 'abarrotes' },
  { slug: 'tela', name: 'Tela', category: 'telas' },
  { slug: 'zapatos', name: 'Zapatos', category: 'calzado' },
  { slug: 'martillo', name: 'Martillo', category: 'ferretería' },
];

async function main() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL (POSTGRES_URL_NON_POOLING / DATABASE_URL).');
  const sql = createSqlClient(url);

  for (const master of MASTER_PRODUCTS) {
    await sql`
      INSERT INTO master_products (slug, name, category, active)
      VALUES (${master.slug}, ${master.name}, ${master.category}, TRUE)
      ON CONFLICT (slug) DO NOTHING
    `;
  }

  const summary: Array<{ store: string; city: string; plan: string; products: number }> = [];

  for (const store of STORES) {
    const rows = await sql`
      INSERT INTO stores (
        name, slug, description, category, address, district, city,
        latitude, longitude, active, approved_at, metadata
      ) VALUES (
        ${store.name}, ${store.slug}, ${store.description}, ${store.category},
        ${store.address}, ${store.district}, ${store.city},
        ${store.latitude}::float8, ${store.longitude}::float8,
        TRUE, NOW(), ${JSON.stringify({ source: 'seed-cities' })}::jsonb
      )
      ON CONFLICT (lower(slug)) DO UPDATE
        SET name = EXCLUDED.name,
            description = EXCLUDED.description,
            category = EXCLUDED.category,
            address = EXCLUDED.address,
            district = EXCLUDED.district,
            city = EXCLUDED.city,
            latitude = EXCLUDED.latitude,
            longitude = EXCLUDED.longitude,
            active = TRUE,
            approved_at = COALESCE(stores.approved_at, NOW())
      RETURNING id
    `;
    const storeId = String(rows[0]?.id);
    if (!storeId) throw new Error(`No se pudo sembrar la tienda ${store.slug}`);

    for (const product of store.products) {
      const variants = product.variants ?? [];
      const schema = buildOptionSchema(variants);
      const productRows = await sql`
        INSERT INTO store_products (
          store_id, master_product_id, slug, name, brand, category,
          description, price_cents, unit, visible, option_schema
        ) VALUES (
          ${storeId}::uuid,
          (SELECT id FROM master_products WHERE slug = ${product.masterSlug}),
          ${product.slug}, ${product.name}, ${product.brand}, ${product.category},
          ${`${product.name} — ${store.name}`}, ${product.priceCents}, ${product.unit}, TRUE,
          ${JSON.stringify(schema)}::jsonb
        )
        ON CONFLICT (store_id, slug) DO UPDATE
          SET name = EXCLUDED.name,
              brand = EXCLUDED.brand,
              category = EXCLUDED.category,
              price_cents = EXCLUDED.price_cents,
              unit = EXCLUDED.unit,
              visible = TRUE,
              archived_at = NULL,
              option_schema = EXCLUDED.option_schema,
              master_product_id = EXCLUDED.master_product_id
        RETURNING id
      `;
      const productId = productRows[0]?.id;
      if (!productId) throw new Error(`No se pudo sembrar ${store.slug}/${product.slug}`);

      if (variants.length > 0) {
        for (const [index, variant] of variants.entries()) {
          const variantKey = variantKeyFromOptionValues(variant.optionValues);
          const sku = generateSku(product.slug, variant.optionValues).slice(0, 70) + `-${index + 1}`;
          await sql`
            INSERT INTO product_variants (
              store_id, store_product_id, variant_key, sku, option_values, price_cents, is_active
            ) VALUES (
              ${storeId}::uuid, ${String(productId)}::uuid, ${variantKey}, ${sku},
              ${JSON.stringify(variant.optionValues)}::jsonb, ${variant.priceCents ?? null}, TRUE
            )
            ON CONFLICT (store_product_id, variant_key) DO UPDATE
              SET sku = EXCLUDED.sku,
                  price_cents = EXCLUDED.price_cents,
                  is_active = TRUE,
                  archived_at = NULL,
                  updated_at = NOW()
          `;

          if (variant.stock > 0) {
            await sql`
              SELECT inventory_apply_movement(
                ${product.slug}, ${variantKey}, 'receipt'::inventory_movement_type,
                ${variant.stock}, 0, 'MAIN', NULL, NULL,
                'seed-cities', 'seed',
                ${`seed-cities-v1:${storeId}:${product.slug}:${variantKey}`}, ${storeId}::uuid
              )
            `;
          }
        }
      } else if (product.stock > 0) {
        await sql`
          SELECT inventory_apply_movement(
            ${product.slug}, '', 'receipt'::inventory_movement_type,
            ${product.stock}, 0, 'MAIN', NULL, NULL,
            'seed-cities', 'seed', ${`seed-cities-v1:${storeId}:${product.slug}`},
            ${storeId}::uuid
          )
        `;
      }
    }

    if (store.planCode !== 'free') {
      try {
        await changeStorePlan({
          storeId,
          planCode: store.planCode,
          effective: 'immediate',
          reason: 'seed_cities',
          source: 'system',
        });
      } catch (error) {
        console.warn(
          `[seed-cities] plan ${store.planCode} no aplicado a ${store.slug}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    summary.push({
      store: store.slug,
      city: store.city,
      plan: store.planCode,
      products: store.products.length,
    });
  }

  const check = await sql`
    SELECT s.city, COUNT(*)::int AS stores
      FROM stores s
     WHERE s.slug = ANY(${STORES.map((store) => store.slug)}::text[])
     GROUP BY s.city
     ORDER BY s.city
  `;

  console.info(JSON.stringify({ ok: true, stores: summary, byCity: check }, null, 2));
}

main().catch((error) => {
  console.error('[seed-cities] falló', error);
  process.exitCode = 1;
});
