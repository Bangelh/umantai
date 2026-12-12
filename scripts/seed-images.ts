/**
 * scripts/seed-images.ts — completa fotos de tiendas y productos.
 *
 * · Busca fotos reales en Wikimedia Commons (sin clave) con una consulta por
 *   rubro, descarga una miniatura de 720 px y la guarda con `putImage` en el
 *   driver de medios (base de datos por defecto).
 * · Escribe `stores.logo_url` + `stores.image_url` y `store_products.image_url`.
 * · Idempotente: solo toca filas sin imagen. Re-ejecutarlo no duplica.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/seed-images.ts
 */

import { getDatabaseUrl } from '../lib/db';
import { createSqlClient } from '../lib/db-driver.server';
import { putImage } from '../lib/storage.server';

interface CommonsHit {
  title: string;
  url: string;
  mime: string;
}

/** Consulta por slug de producto (el slug se repite entre tiendas). */
const PRODUCT_QUERIES: Record<string, string> = {
  'arroz-costeno-5kg': 'bag of rice',
  'aceite-primor-1l': 'bottle cooking oil',
  'azucar-rubia-1kg': 'sugar bowl',
  'fideos-don-vittorio-500g': 'dry pasta',
  'martillo-pro': 'claw hammer',
  'cinta-metrica-5m': 'tape measure',
  'cable-electrico-10m': 'electrical cable',
  'clavos-2-pulgadas': 'iron nails',
  'pan-frances': 'bread rolls',
  'pan-de-molde': 'sliced bread loaf',
  'torta-chocolate': 'chocolate cake',
  'cafe-pasado': 'cup of coffee',
  'paracetamol-500mg': 'medicine tablets',
  'alcohol-70-1l': 'ethanol bottle',
  'curitas-caja': 'adhesive bandage',
  'termometro-digital': 'digital thermometer',
  'cuaderno-a4-100h': 'notebook stationery',
  'lapicero-pilot-azul': 'ballpoint pen',
  'papel-bond-a4': 'printer paper ream',
  'mochila-escolar': 'school backpack',
  'tela-algodon': 'cotton fabric',
  'tela-lino': 'linen fabric',
  'hilo-poliester': 'sewing thread spool',
  'botones-nacar': 'sewing buttons',
  'polo-basico-algodon': 't-shirt',
  'casaca-denim': 'denim jacket',
  'short-deportivo': 'sport shorts',
  'medias-pack-3': 'socks',
  'zapatillas-urbanas': 'sneakers',
  'zapatos-cuero': 'leather shoes',
  'sandalias-verano': 'sandals',
  'botas-seguridad': 'work boots',
};

/** Consulta por rubro de tienda. Se piden varias fotos para variar. */
const STORE_QUERIES: Record<string, string> = {
  abarrotes: 'grocery store shelves',
  ferretería: 'hardware store',
  ferreteria: 'hardware store',
  panadería: 'bakery bread display',
  panaderia: 'bakery bread display',
  botica: 'pharmacy shelves',
  librería: 'bookstore interior',
  libreria: 'bookstore interior',
  telas: 'fabric shop rolls',
  ropa: 'clothing store interior',
  calzado: 'shoe store shelves',
};

const BLOCKED_TITLE =
  /logo|map\b|map of|diagram|coat[_ ]of[_ ]arms|seal\b|icon\b|drawing|chart|blueprint|poster|stamp|emblem|flag|banknote|coin|illustration|engraving|plan\b/i;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Wikimedia pide un ritmo lento y un User-Agent identificable. */
const USER_AGENT = 'UmantaiCatalogSeeder/1.0 (https://umantai.com; soporte@umantai.com)';
const API_PAUSE_MS = 1600;

const CATEGORY_FALLBACK: Record<string, string> = {
  abarrotes: 'food products supermarket',
  ferretería: 'hand tools',
  ferreteria: 'hand tools',
  panadería: 'bread bakery',
  panaderia: 'bread bakery',
  botica: 'pharmacy medicine',
  librería: 'stationery',
  libreria: 'stationery',
  telas: 'textile fabric',
  ropa: 'clothing',
  calzado: 'shoes',
};

/** Reintenta cuando Wikimedia responde 429 (límite de peticiones). */
async function fetchWithRetry(url: string, init: RequestInit, attempts = 4): Promise<Response> {
  let wait = 4000;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const response = await fetch(url, init);
    if (response.status !== 429) return response;
    const retryAfter = Number(response.headers.get('retry-after'));
    const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : wait;
    if (attempt === attempts) return response;
    console.info(`[429] espero ${Math.round(delay / 1000)} s y reintento`);
    await sleep(delay);
    wait *= 2;
  }
  throw new Error('commons_429');
}

async function commonsSearch(query: string, limit: number): Promise<CommonsHit[]> {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6',
    gsrlimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|mime',
    iiurlwidth: '720',
    format: 'json',
  });
  const response = await fetchWithRetry(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!response.ok) throw new Error(`commons_${response.status}`);
  await sleep(API_PAUSE_MS);
  const payload = (await response.json()) as {
    query?: { pages?: Record<string, { title?: string; imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }> };
  };
  const pages = payload.query?.pages ?? {};
  const hits: CommonsHit[] = [];
  for (const page of Object.values(pages)) {
    const title = page.title ?? '';
    const info = page.imageinfo?.[0];
    const url = info?.thumburl ?? info?.url;
    const mime = info?.mime ?? '';
    if (!title || !url) continue;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
    if (BLOCKED_TITLE.test(title)) continue;
    hits.push({ title, url, mime });
  }
  return hits;
}

async function download(url: string): Promise<File | null> {
  const response = await fetchWithRetry(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!response.ok) return null;
  await sleep(400);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > 2 * 1024 * 1024) return null;
  const name = url.split('/').pop()?.split('?')[0] ?? 'foto.jpg';
  return new File([bytes], name, { type: response.headers.get('content-type') ?? 'image/jpeg' });
}

async function main() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL.');
  const sql = createSqlClient(url);

  const report: { products: number; stores: number; failed: string[] } = {
    products: 0,
    stores: 0,
    failed: [],
  };

  // ── Productos: una foto por slug, compartida por las tiendas que lo venden.
  // DISTINCT ON: el id del producto y el de su tienda salen de la MISMA fila.
  const productRows = (await sql`
    SELECT DISTINCT ON (sp.slug)
           sp.slug, sp.name, sp.category,
           sp.id::text AS product_id, sp.store_id::text AS store_id
      FROM store_products sp
      JOIN stores s ON s.id = sp.store_id
     WHERE sp.visible
       AND sp.archived_at IS NULL
       AND s.active
       AND (sp.image_url IS NULL OR sp.image_url = '')
     ORDER BY sp.slug, sp.id
  `) as Array<Record<string, unknown>>;

  for (const row of productRows) {
    const slug = String(row.slug);
    const name = String(row.name);
    const category = String(row.category ?? '');
    const fallback = CATEGORY_FALLBACK[category] ?? category;
    const queries = [PRODUCT_QUERIES[slug] ?? `${name} ${category}`, `${name}`, fallback].filter(
      Boolean,
    );
    try {
      let hits: CommonsHit[] = [];
      for (const query of queries) {
        hits = await commonsSearch(query, 10);
        if (hits.length > 0) break;
      }
      let stored: string | null = null;
      for (const hit of hits.slice(0, 4)) {
        const file = await download(hit.url);
        if (!file) continue;
        const media = await putImage({
          scope: 'product_image',
          file,
          userId: null,
          storeId: String(row.store_id),
          storeProductId: String(row.product_id),
        });
        stored = media.url;
        break;
      }
      if (!stored) throw new Error('sin foto utilizable');
      await sql`
        UPDATE store_products SET image_url = ${stored}, updated_at = NOW()
         WHERE slug = ${slug} AND (image_url IS NULL OR image_url = '')
      `;
      report.products += 1;
      console.info(`[producto] ${slug}`);
    } catch (error) {
      report.failed.push(`producto:${slug}:${error instanceof Error ? error.message : 'error'}`);
    }
  }

  // ── Tiendas: varias fotos por rubro para que no se repitan.
  const storeRows = (await sql`
    SELECT id::text AS id, name, category
      FROM stores
     WHERE active
       AND (logo_url IS NULL OR logo_url = '')
     ORDER BY category, name
  `) as Array<Record<string, unknown>>;

  const byCategory = new Map<string, CommonsHit[]>();
  const usedByCategory = new Map<string, number>();

  for (const row of storeRows) {
    const category = String(row.category ?? '');
    const query = STORE_QUERIES[category] ?? 'shop storefront';
    try {
      if (!byCategory.has(category)) {
        const hits = await commonsSearch(query, 14);
        byCategory.set(category, hits);
        usedByCategory.set(category, 0);
      }
      const hits = byCategory.get(category) ?? [];
      const used = usedByCategory.get(category) ?? 0;
      let stored: string | null = null;
      for (let offset = 0; offset < hits.length; offset += 1) {
        const hit = hits[(used + offset) % hits.length];
        const file = await download(hit.url);
        if (!file) continue;
        const media = await putImage({
          scope: 'store_logo',
          file,
          userId: null,
          storeId: String(row.id),
        });
        stored = media.url;
        usedByCategory.set(category, used + offset + 1);
        break;
      }
      if (!stored) throw new Error('sin foto utilizable');
      await sql`
        UPDATE stores SET logo_url = ${stored}, image_url = ${stored}, updated_at = NOW()
         WHERE id = ${String(row.id)}::uuid
      `;
      report.stores += 1;
      console.info(`[tienda] ${String(row.name)} ← ${query}`);
    } catch (error) {
      report.failed.push(`tienda:${String(row.name)}:${error instanceof Error ? error.message : 'error'}`);
    }
  }

  console.info(JSON.stringify({ ok: true, ...report }, null, 2));
}

main().catch((error) => {
  console.error('[seed-images] falló', error);
  process.exitCode = 1;
});
