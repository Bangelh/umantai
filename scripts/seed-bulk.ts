/**
 * scripts/seed-bulk.ts — tiendas de ejemplo por ciudad (Lima, Trujillo, Piura, Máncora).
 *
 * Idempotente: el slug de la tienda es único y `inventory_apply_movement`
 * repite sin sumar stock. Re-ejecutarlo actualiza nombres, precios y stock.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/seed-bulk.ts
 */

import { getDatabaseUrl } from '../lib/db';
import { createSqlClient } from '../lib/db-driver.server';

interface Template {
  slug: string;
  name: string;
  category: string;
  address: string;
  district: string;
}

interface City {
  name: string;
  latitude: number;
  longitude: number;
  templates: Template[];
}

interface CatalogItem {
  slug: string;
  masterSlug: string | null;
  name: string;
  brand: string | null;
  priceCents: number;
  unit: string;
  stock: number;
}

const CITIES: City[] = [
  {
    name: 'Lima',
    latitude: -12.0464,
    longitude: -77.0428,
    templates: [
      { slug: 'libreria-el-ateneo', name: 'Librería El Ateneo', category: 'librería', address: 'Av. Larco 101', district: 'Miraflores' },
      { slug: 'bodega-santa-isabel', name: 'Bodega Santa Isabel', category: 'abarrotes', address: 'Jr. Puno 455', district: 'Lima Centro' },
      { slug: 'panaderia-san-felipe', name: 'Panadería San Felipe', category: 'panadería', address: 'Av. Arequipa 2100', district: 'Lince' },
      { slug: 'botica-del-parque', name: 'Botica Del Parque', category: 'botica', address: 'Parque Hernán Velarde 20', district: 'Lima Centro' },
      { slug: 'ferreteria-san-miguel', name: 'Ferretería San Miguel', category: 'ferretería', address: 'Av. La Marina 2350', district: 'San Miguel' },
    ],
  },
  {
    name: 'Trujillo',
    latitude: -8.1116,
    longitude: -79.0287,
    templates: [
      { slug: 'ferreteria-los-andes', name: 'Ferretería Los Andes', category: 'ferretería', address: 'Av. Larco 812', district: 'Trujillo' },
      { slug: 'panaderia-el-sol', name: 'Panadería El Sol', category: 'panadería', address: 'Jr. Orbegoso 233', district: 'Trujillo' },
      { slug: 'botica-san-juan', name: 'Botica San Juan', category: 'botica', address: 'Av. Mansiche 455', district: 'Trujillo' },
      { slug: 'libreria-universitaria', name: 'Librería Universitaria', category: 'librería', address: 'Jr. San Martín 120', district: 'Trujillo' },
      { slug: 'telas-la-libertad', name: 'Telas La Libertad', category: 'telas', address: 'Jr. Pizarro 780', district: 'Trujillo' },
      { slug: 'bodega-chan-chan', name: 'Bodega Chan Chan', category: 'abarrotes', address: 'Av. Húsares de Junín 90', district: 'El Porvenir' },
      { slug: 'ropa-moche', name: 'Ropa Moche', category: 'ropa', address: 'Av. España 1200', district: 'Trujillo' },
      { slug: 'zapatos-salaverry', name: 'Zapatos Salaverry', category: 'calzado', address: 'Calle Salaverry 340', district: 'Trujillo' },
    ],
  },
  {
    name: 'Piura',
    latitude: -5.1945,
    longitude: -80.6328,
    templates: [
      { slug: 'bodega-el-chira', name: 'Bodega El Chira', category: 'abarrotes', address: 'Av. Grau 220', district: 'Piura' },
      { slug: 'ferreteria-talara', name: 'Ferretería Talara', category: 'ferretería', address: 'Calle Huancavelica 145', district: 'Piura' },
      { slug: 'panaderia-dona-rosa', name: 'Panadería Doña Rosa', category: 'panadería', address: 'Jr. Junín 330', district: 'Piura' },
      { slug: 'botica-santa-julia', name: 'Botica Santa Julia', category: 'botica', address: 'Av. Loreto 505', district: 'Piura' },
      { slug: 'libreria-sanchez-cerro', name: 'Librería Sánchez Cerro', category: 'librería', address: 'Av. Sánchez Cerro 210', district: 'Castilla' },
      { slug: 'telas-catacaos', name: 'Telas Catacaos', category: 'telas', address: 'Calle Comercio 60', district: 'Catacaos' },
      { slug: 'ropa-marcavelica', name: 'Ropa Marcavelica', category: 'ropa', address: 'Jr. Tacna 410', district: 'Piura' },
      { slug: 'calzado-sechura', name: 'Calzado Sechura', category: 'calzado', address: 'Av. Circunvalación 700', district: 'Veintiséis de Octubre' },
    ],
  },
  {
    name: 'Máncora',
    latitude: -4.1072,
    longitude: -81.0477,
    templates: [
      { slug: 'bodega-punta-sal', name: 'Bodega Punta Sal', category: 'abarrotes', address: 'Av. Panamericana 210', district: 'Máncora' },
      { slug: 'ferreteria-las-pocitas', name: 'Ferretería Las Pocitas', category: 'ferretería', address: 'Calle Los Cocos 20', district: 'Máncora' },
      { slug: 'panaderia-el-manantial', name: 'Panadería El Manantial', category: 'panadería', address: 'Av. Grau 115', district: 'Máncora' },
      { slug: 'botica-mancora', name: 'Botica Máncora', category: 'botica', address: 'Av. Acceso 330', district: 'Máncora' },
      { slug: 'libreria-vichayito', name: 'Librería Vichayito', category: 'librería', address: 'Calle Piura 90', district: 'Máncora' },
      { slug: 'telas-organos', name: 'Telas Órganos', category: 'telas', address: 'Av. Los Órganos 44', district: 'Los Órganos' },
      { slug: 'ropa-mancora-beach', name: 'Ropa Máncora Beach', category: 'ropa', address: 'Playa El Amor 12', district: 'Máncora' },
      { slug: 'calzado-de-playa', name: 'Calzado de Playa', category: 'calzado', address: 'Av. Piura 260', district: 'Máncora' },
    ],
  },
];

const MASTERS: Array<{ slug: string; name: string; category: string }> = [
  { slug: 'arroz', name: 'Arroz', category: 'abarrotes' },
  { slug: 'aceite', name: 'Aceite', category: 'abarrotes' },
  { slug: 'tela', name: 'Tela', category: 'telas' },
  { slug: 'zapatos', name: 'Zapatos', category: 'calzado' },
  { slug: 'polo', name: 'Polo', category: 'ropa' },
  { slug: 'martillo', name: 'Martillo', category: 'ferretería' },
];

/** Cuatro productos por rubro. El precio varía un poco entre tiendas. */
const CATALOG: Record<string, CatalogItem[]> = {
  abarrotes: [
    { slug: 'arroz-costeno-5kg', masterSlug: 'arroz', name: 'Arroz costeño 5 kg', brand: 'Costeño', priceCents: 2450, unit: 'unidad', stock: 30 },
    { slug: 'aceite-primor-1l', masterSlug: 'aceite', name: 'Aceite Primor 1 L', brand: 'Primor', priceCents: 1290, unit: 'unidad', stock: 24 },
    { slug: 'azucar-rubia-1kg', masterSlug: null, name: 'Azúcar rubia 1 kg', brand: 'Cartavio', priceCents: 480, unit: 'kg', stock: 40 },
    { slug: 'fideos-don-vittorio-500g', masterSlug: null, name: 'Fideos tallarín 500 g', brand: 'Don Vittorio', priceCents: 350, unit: 'unidad', stock: 36 },
  ],
  ferretería: [
    { slug: 'martillo-pro', masterSlug: 'martillo', name: 'Martillo profesional', brand: 'Truper', priceCents: 3500, unit: 'unidad', stock: 12 },
    { slug: 'cinta-metrica-5m', masterSlug: null, name: 'Cinta métrica 5 m', brand: 'Stanley', priceCents: 1990, unit: 'unidad', stock: 20 },
    { slug: 'cable-electrico-10m', masterSlug: null, name: 'Cable eléctrico 10 m', brand: 'Indeco', priceCents: 4200, unit: 'rollo', stock: 8 },
    { slug: 'clavos-2-pulgadas', masterSlug: null, name: 'Clavos 2 pulgadas (1 kg)', brand: null, priceCents: 850, unit: 'kg', stock: 25 },
  ],
  panadería: [
    { slug: 'pan-frances', masterSlug: null, name: 'Pan francés', brand: null, priceCents: 30, unit: 'unidad', stock: 150 },
    { slug: 'pan-de-molde', masterSlug: null, name: 'Pan de molde grande', brand: 'Bimbo', priceCents: 780, unit: 'unidad', stock: 18 },
    { slug: 'torta-chocolate', masterSlug: null, name: 'Torta de chocolate', brand: null, priceCents: 4500, unit: 'unidad', stock: 5 },
    { slug: 'cafe-pasado', masterSlug: null, name: 'Café pasado 8 oz', brand: null, priceCents: 400, unit: 'unidad', stock: 60 },
  ],
  botica: [
    { slug: 'paracetamol-500mg', masterSlug: null, name: 'Paracetamol 500 mg (10 tabletas)', brand: 'Genérico', priceCents: 350, unit: 'unidad', stock: 60 },
    { slug: 'alcohol-70-1l', masterSlug: null, name: 'Alcohol 70° 1 L', brand: 'Farmex', priceCents: 1200, unit: 'unidad', stock: 30 },
    { slug: 'curitas-caja', masterSlug: null, name: 'Curitas (caja de 20)', brand: 'Band-Aid', priceCents: 650, unit: 'caja', stock: 45 },
    { slug: 'termometro-digital', masterSlug: null, name: 'Termómetro digital', brand: 'Omron', priceCents: 3900, unit: 'unidad', stock: 9 },
  ],
  librería: [
    { slug: 'cuaderno-a4-100h', masterSlug: null, name: 'Cuaderno A4 100 hojas', brand: 'Standford', priceCents: 850, unit: 'unidad', stock: 50 },
    { slug: 'lapicero-pilot-azul', masterSlug: null, name: 'Lapicero azul', brand: 'Pilot', priceCents: 250, unit: 'unidad', stock: 100 },
    { slug: 'papel-bond-a4', masterSlug: null, name: 'Papel bond A4 (500 hojas)', brand: 'Report', priceCents: 1650, unit: 'paquete', stock: 28 },
    { slug: 'mochila-escolar', masterSlug: null, name: 'Mochila escolar', brand: 'Totto', priceCents: 8900, unit: 'unidad', stock: 7 },
  ],
  telas: [
    { slug: 'tela-algodon', masterSlug: 'tela', name: 'Tela de algodón', brand: null, priceCents: 1500, unit: 'metro', stock: 40 },
    { slug: 'tela-lino', masterSlug: 'tela', name: 'Tela de lino', brand: null, priceCents: 1850, unit: 'metro', stock: 26 },
    { slug: 'hilo-poliester', masterSlug: null, name: 'Hilo de poliéster', brand: 'Coats', priceCents: 650, unit: 'unidad', stock: 70 },
    { slug: 'botones-nacar', masterSlug: null, name: 'Botones de nácar (docena)', brand: null, priceCents: 450, unit: 'docena', stock: 55 },
  ],
  ropa: [
    { slug: 'polo-basico-algodon', masterSlug: 'polo', name: 'Polo básico algodón', brand: 'Polo Club', priceCents: 3990, unit: 'unidad', stock: 20 },
    { slug: 'casaca-denim', masterSlug: null, name: 'Casaca denim', brand: 'Denim Co.', priceCents: 12900, unit: 'unidad', stock: 6 },
    { slug: 'short-deportivo', masterSlug: null, name: 'Short deportivo', brand: 'Andes', priceCents: 4900, unit: 'unidad', stock: 14 },
    { slug: 'medias-pack-3', masterSlug: null, name: 'Medias (pack de 3)', brand: null, priceCents: 1900, unit: 'pack', stock: 30 },
  ],
  calzado: [
    { slug: 'zapatillas-urbanas', masterSlug: 'zapatos', name: 'Zapatillas urbanas', brand: 'Andes', priceCents: 14900, unit: 'unidad', stock: 10 },
    { slug: 'zapatos-cuero', masterSlug: null, name: 'Zapatos de cuero', brand: 'Trujillo', priceCents: 18900, unit: 'unidad', stock: 6 },
    { slug: 'sandalias-verano', masterSlug: null, name: 'Sandalias de verano', brand: null, priceCents: 3900, unit: 'unidad', stock: 18 },
    { slug: 'botas-seguridad', masterSlug: null, name: 'Botas de seguridad', brand: 'Andes', priceCents: 8900, unit: 'unidad', stock: 7 },
  ],
};

/** Reparte las tiendas en un radio de ~4 km, en espiral, sin pisarse. */
function offsetPoint(index: number, latitude: number, longitude: number) {
  const angle = index * 2.399963;
  const radius = 0.012 + (index % 5) * 0.008;
  return {
    latitude: Number((latitude + Math.sin(angle) * radius).toFixed(6)),
    longitude: Number((longitude + Math.cos(angle) * radius).toFixed(6)),
  };
}

async function main() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL (POSTGRES_URL_NON_POOLING / DATABASE_URL).');
  const sql = createSqlClient(url);

  for (const master of MASTERS) {
    await sql`
      INSERT INTO master_products (slug, name, category, active)
      VALUES (${master.slug}, ${master.name}, ${master.category}, TRUE)
      ON CONFLICT (slug) DO NOTHING
    `;
  }

  const summary: Array<{ city: string; store: string; products: number }> = [];

  for (const city of CITIES) {
    for (const [index, template] of city.templates.entries()) {
      const point = offsetPoint(index, city.latitude, city.longitude);
      const rows = await sql`
        INSERT INTO stores (
          name, slug, description, category, address, district, city,
          latitude, longitude, active, approved_at, metadata
        ) VALUES (
          ${template.name}, ${template.slug}, ${template.name},
          ${template.category}, ${template.address}, ${template.district}, ${city.name},
          ${point.latitude}::float8, ${point.longitude}::float8,
          TRUE, NOW(), ${JSON.stringify({ source: 'seed-bulk' })}::jsonb
        )
        ON CONFLICT (lower(slug)) DO UPDATE
          SET name = EXCLUDED.name,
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
      if (!storeId) throw new Error(`No se pudo sembrar ${template.slug}`);

      const items = CATALOG[template.category] ?? CATALOG.abarrotes;
      for (const [itemIndex, item] of items.entries()) {
        const factor = 0.9 + (index % 5) * 0.04;
        const priceCents = Math.round((item.priceCents * factor) / 10) * 10;
        const productRows = await sql`
          INSERT INTO store_products (
            store_id, master_product_id, slug, name, brand, category,
            description, price_cents, unit, visible, option_schema
          ) VALUES (
            ${storeId}::uuid,
            (SELECT id FROM master_products WHERE slug = ${item.masterSlug}),
            ${item.slug}, ${item.name}, ${item.brand}, ${template.category},
            ${`${item.name} — ${template.name}`}, ${priceCents}, ${item.unit}, TRUE,
            '{}'::jsonb
          )
          ON CONFLICT (store_id, slug) DO UPDATE
            SET name = EXCLUDED.name,
                brand = EXCLUDED.brand,
                category = EXCLUDED.category,
                price_cents = EXCLUDED.price_cents,
                unit = EXCLUDED.unit,
                visible = TRUE,
                archived_at = NULL,
                master_product_id = EXCLUDED.master_product_id
          RETURNING id
        `;
        const productId = productRows[0]?.id;
        if (!productId) throw new Error(`No se pudo sembrar ${template.slug}/${item.slug}`);

        const stock = Math.max(1, item.stock - (itemIndex + index) % 6);
        await sql`
          SELECT inventory_apply_movement(
            ${item.slug}, '', 'receipt'::inventory_movement_type,
            ${stock}, 0, 'MAIN', NULL, NULL, 'seed-bulk', 'seed',
            ${`seed-bulk-v1:${storeId}:${item.slug}`}, ${storeId}::uuid
          )
        `;
      }

      summary.push({ city: city.name, store: template.slug, products: items.length });
    }
  }

  const byCity = await sql`
    SELECT city, count(*)::int AS stores
      FROM stores
     WHERE active
     GROUP BY city
     ORDER BY city
  `;

  console.info(
    JSON.stringify(
      { ok: true, added: summary.length, byCity },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error('[seed-bulk] falló', error);
  process.exitCode = 1;
});
