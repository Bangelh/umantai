/**
 * lib/stores.server.ts — acceso a datos de la plataforma multi-tienda.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  REGLA DE AISLAMIENTO (P0)
 *
 *  Toda función que lee o escribe datos privados de una tienda recibe
 *  `storeId` + `userId`, y llama a `requireStoreAccess()` ANTES de consultar.
 *  No hay ninguna consulta "sin filtro de tienda" en el panel de comerciante.
 *  El filtro vive en el SQL, no en el componente.
 *
 *  Las funciones públicas (buscador, vitrina) solo devuelven tiendas activas y
 *  productos visibles; nunca contacto interno ni pedidos.
 *
 *  Sin N+1: la disponibilidad se agrega con LATERAL en la misma consulta; los
 *  listados usan una sola query. El buscador hace 2 consultas (productos y
 *  tiendas) sin importar cuántos resultados haya.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { boundingBox, type GeoPoint } from './geo';
import {
  normalizeSearchText,
  parseOptionSchema,
  type CatalogVariant,
  type ProductOptionSchema,
} from './catalog';
import type { DiscoveryProduct, DiscoveryQuery, DiscoveryStore } from './discovery';
import { normalizeQuery } from './discovery';
import { centsToUnits } from './format';
import { paymentProofRoute } from './payment-proof';
import {
  getPlatformSql,
  requirePlatformSql,
  toIsoString,
  toNullableNumber,
  toNumber,
} from './platform-db.server';
import {
  TenancyError,
  canOperateStore,
  isReservedStoreName,
  isUuid,
  normalizeStoreSlug,
  roleAtLeast,
  validateStoreSlug,
  type StoreRole,
} from './tenancy';
import { validateStoreIdentity } from './store-identity';
import { normalizeWhatsAppPhone } from './whatsapp';
import {
  assertCanCreateStoreProduct,
  assertCanPublishStoreProduct,
  refreshStoreOverLimit,
} from './billing/sku.server';

/** Tienda interna de la fase 1. UUID fijo: también es el DEFAULT de las tablas. */
export const DEFAULT_STORE_ID = '00000000-0000-0000-0000-000000000001';
export const DEFAULT_STORE_SLUG = 'umantai';

// =============================================================================
//  TIPOS
// =============================================================================

export interface Store {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  imageUrl: string | null;
  category: string | null;
  address: string | null;
  /** Referencia administrativa canónica (catálogo UBIGEO del INEI). */
  ubigeo: string | null;
  /** Derivados del ubigeo por trigger; no se escriben desde la app. */
  department: string | null;
  province: string | null;
  district: string | null;
  city: string | null;
  reference: string | null;
  locationSource: string | null;
  latitude: number | null;
  longitude: number | null;
  contactEmail: string | null;
  contactPhone: string | null;
  /** WhatsApp público normalizado (`51` + 9 dígitos). Sale de `contact_phone`. */
  whatsapp: string | null;
  active: boolean;
  /** Sello de publicación. NULL = la tienda nunca fue publicada. */
  approvedAt: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoreWithRole extends Store {
  role: StoreRole;
  productCount: number;
  orderCount: number;
}

export interface StoreProduct {
  id: string;
  storeId: string;
  masterProductId: string | null;
  slug: string;
  name: string;
  brand: string | null;
  category: string | null;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  currency: string;
  unit: string;
  visible: boolean;
  available: number;
  inStock: boolean;
  /** Ejes declarados (talla/color/peso…). Vacío = producto sin variantes. */
  optionSchema: ProductOptionSchema[];
  /** Variantes vendibles activas, con su stock real. */
  variants: CatalogVariant[];
  archivedAt: string | null;
}

export interface Storefront {
  store: Store;
  products: StoreProduct[];
}

export interface StoreOrderSummary {
  id: string;
  orderNumber: string;
  /** Nombre que dejó el comprador en el checkout, si lo escribió. */
  buyerName: string | null;
  status: string;
  paymentStatus: string;
  total: number;
  currency: string;
  itemCount: number;
  contactEmail: string;
  fulfillmentType: string;
  createdAt: string;
  items: Array<{ name: string; quantity: number; lineTotal: number }>;
  /** Solo en el historial del cliente (link público /pedido/<token>). */
  publicToken?: string;
  /** Solo en el historial del cliente. */
  storeSlug?: string;
  storeName?: string;
}

// =============================================================================
//  MAPEADORES
// =============================================================================

type Row = Record<string, unknown>;

export function toStore(row: Row): Store {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: (row.description as string | null) ?? null,
    logoUrl: (row.logo_url as string | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
    category: (row.category as string | null) ?? null,
    address: (row.address as string | null) ?? null,
    ubigeo: (row.ubigeo as string | null) ?? null,
    department: (row.department as string | null) ?? null,
    province: (row.province as string | null) ?? null,
    district: (row.district as string | null) ?? null,
    city: (row.city as string | null) ?? null,
    reference: (row.reference as string | null) ?? null,
    locationSource: (row.location_source as string | null) ?? null,
    latitude: toNullableNumber(row.latitude),
    longitude: toNullableNumber(row.longitude),
    contactEmail: (row.contact_email as string | null) ?? null,
    contactPhone: (row.contact_phone as string | null) ?? null,
    whatsapp: normalizeWhatsAppPhone(row.contact_phone as string | null),
    active: row.active === true,
    approvedAt: row.approved_at ? toIsoString(row.approved_at) : null,
    isDefault: row.is_default === true,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function toCatalogVariant(raw: unknown): CatalogVariant | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const available = toNumber(row.available);
  return {
    id: String(row.id),
    sku: String(row.sku),
    variantKey: String(row.variantKey ?? row.variant_key ?? ''),
    optionValues:
      row.optionValues && typeof row.optionValues === 'object'
        ? (row.optionValues as Record<string, string>)
        : row.option_values && typeof row.option_values === 'object'
          ? (row.option_values as Record<string, string>)
          : {},
    priceCents:
      row.priceCents === null || row.priceCents === undefined
        ? row.price_cents === null || row.price_cents === undefined
          ? null
          : toNumber(row.price_cents)
        : toNumber(row.priceCents),
    available,
    inStock: available > 0,
    active: row.active === undefined ? row.is_active !== false : row.active !== false,
  };
}

function parseVariantsField(value: unknown): CatalogVariant[] {
  let list: unknown = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .map(toCatalogVariant)
    .filter((variant): variant is CatalogVariant => variant !== null);
}

function toStoreProduct(row: Row): StoreProduct {
  const available = toNumber(row.available);
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    masterProductId: (row.master_product_id as string | null) ?? null,
    slug: String(row.slug),
    name: String(row.name),
    brand: (row.brand as string | null) ?? null,
    category: (row.category as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
    priceCents: toNumber(row.price_cents),
    currency: String(row.currency ?? 'PEN'),
    unit: String(row.unit ?? 'unidad'),
    visible: row.visible === true,
    available,
    inStock: available > 0,
    optionSchema: parseOptionSchema(row.option_schema),
    variants: parseVariantsField(row.variants),
    archivedAt: row.archived_at ? toIsoString(row.archived_at) : null,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

// =============================================================================
//  LECTURA PÚBLICA
// =============================================================================

export async function getStoreBySlug(slug: string): Promise<Store | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const rows = await sql`
    SELECT * FROM stores
     WHERE lower(slug) = lower(${normalizeStoreSlug(slug)})
       AND active = TRUE
     LIMIT 1
  `;
  return rows[0] ? toStore(rows[0] as Row) : null;
}

/**
 * Buscador global. Dos consultas, sin N+1:
 *   1. productos (con total por window function, para paginar)
 *   2. tiendas cercanas (con conteo de productos y de disponibles)
 */
export async function searchDiscovery(
  query: DiscoveryQuery,
): Promise<{ products: DiscoveryProduct[]; stores: DiscoveryStore[]; total: number }> {
  const sql = getPlatformSql();
  if (!sql) return { products: [], stores: [], total: 0 };

  const q = normalizeQuery(query.q);
  const nq = normalizeSearchText(q);
  const likes = q ? `%${escapeLike(nq)}%` : '%';
  const prefix = q ? `${escapeLike(nq)}%` : '%';
  const hasGeo = query.location !== null;
  const location: GeoPoint = query.location ?? { latitude: 0, longitude: 0 };
  const bounds = hasGeo ? boundingBox(location, query.radiusKm) : null;

  const [productRows, storeRows] = await sql.transaction(
    [
      sql`
        WITH matched AS (
          SELECT
            sp.store_id::text        AS store_id,
            s.slug                   AS store_slug,
            s.name                   AS store_name,
            s.category               AS store_category,
            s.address                AS store_address,
            s.district               AS store_district,
            sp.slug                  AS product_slug,
            sp.name                  AS name,
            sp.brand                 AS brand,
            sp.category              AS category,
            sp.description           AS description,
            sp.image_url             AS image_url,
            CASE WHEN COALESCE(variants.variant_count, 0) > 0
              THEN variants.min_price ELSE sp.price_cents END AS price_cents,
            sp.currency              AS currency,
            sp.unit                  AS unit,
            COALESCE(inv.available, 0)::int AS available,
            COALESCE(variants.variant_count, 0)::int AS variant_count,
            CASE WHEN ${hasGeo}::boolean
              THEN geo_distance_km(
                ${location.latitude}::float8, ${location.longitude}::float8,
                s.latitude, s.longitude
              )
              ELSE NULL
            END AS distance_km,
            CASE
              WHEN ${nq} = '' THEN 5
              WHEN sp.normalized_name = ${nq} THEN 0
              WHEN sp.normalized_name LIKE ${prefix} ESCAPE '\\' THEN 1
              WHEN sp.normalized_name LIKE ${likes} ESCAPE '\\' THEN 2
              WHEN normalize_search_text(COALESCE(sp.brand, '')) LIKE ${likes} ESCAPE '\\'
                OR normalize_search_text(COALESCE(sp.category, '')) LIKE ${likes} ESCAPE '\\' THEN 3
              WHEN normalize_search_text(COALESCE(mp.name, '')) LIKE ${likes} ESCAPE '\\'
                OR normalize_search_text(COALESCE(mp.brand, '')) LIKE ${likes} ESCAPE '\\' THEN 4
              WHEN sp.normalized_name % ${nq}
                OR normalize_search_text(COALESCE(sp.brand, '')) % ${nq}
                OR normalize_search_text(COALESCE(sp.category, '')) % ${nq}
                OR normalize_search_text(COALESCE(mp.name, '')) % ${nq}
                OR normalize_search_text(COALESCE(mp.brand, '')) % ${nq} THEN 5
              ELSE 6
            END AS relevance
          FROM store_products sp
          JOIN stores s ON s.id = sp.store_id AND s.active = TRUE
          LEFT JOIN master_products mp ON mp.id = sp.master_product_id
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(i.quantity_available), 0)::int AS available
              FROM inventory i
             WHERE i.store_id = sp.store_id
               AND i.product_slug = sp.slug
               AND i.is_active = TRUE
               AND (
                 EXISTS (
                   SELECT 1 FROM product_variants vx
                    WHERE vx.store_product_id = sp.id
                      AND vx.archived_at IS NULL AND vx.is_active
                      AND vx.variant_key = i.variant_key
                 )
                 OR (
                   NOT EXISTS (
                     SELECT 1 FROM product_variants vx
                      WHERE vx.store_product_id = sp.id
                        AND vx.archived_at IS NULL AND vx.is_active
                   )
                   AND i.variant_key = ''
                 )
               )
          ) inv ON TRUE
          LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS variant_count,
                   MIN(COALESCE(v.price_cents, sp.price_cents)) AS min_price
              FROM product_variants v
             WHERE v.store_product_id = sp.id
               AND v.archived_at IS NULL AND v.is_active
          ) variants ON TRUE
          LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS sold_count
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
             WHERE o.store_id = sp.store_id
               AND oi.product_slug = sp.slug
               AND o.status IN (
                 'confirmed', 'preparing', 'ready_for_pickup', 'picked_up',
                 'out_for_delivery', 'delivered', 'completed'
               )
          ) sales ON TRUE
          WHERE sp.visible = TRUE
            AND sp.archived_at IS NULL
            AND (
              ${nq} = ''
              OR sp.normalized_name LIKE ${likes} ESCAPE '\\'
              OR normalize_search_text(COALESCE(sp.brand, '')) LIKE ${likes} ESCAPE '\\'
              OR normalize_search_text(COALESCE(sp.category, '')) LIKE ${likes} ESCAPE '\\'
              OR normalize_search_text(COALESCE(mp.name, '')) LIKE ${likes} ESCAPE '\\'
              OR normalize_search_text(COALESCE(mp.brand, '')) LIKE ${likes} ESCAPE '\\'
              OR sp.normalized_name % ${nq}
              OR normalize_search_text(COALESCE(sp.brand, '')) % ${nq}
              OR normalize_search_text(COALESCE(sp.category, '')) % ${nq}
              OR normalize_search_text(COALESCE(mp.name, '')) % ${nq}
              OR normalize_search_text(COALESCE(mp.brand, '')) % ${nq}
            )
            AND (
              NOT ${hasGeo}::boolean
              OR (
                s.latitude BETWEEN ${bounds?.minLat ?? -90}::float8 AND ${bounds?.maxLat ?? 90}::float8
                AND s.longitude BETWEEN ${bounds?.minLng ?? -180}::float8 AND ${bounds?.maxLng ?? 180}::float8
              )
            )
        )
        SELECT *, COUNT(*) OVER()::int AS total
          FROM matched
         WHERE (NOT ${hasGeo}::boolean OR distance_km <= ${query.radiusKm}::float8)
         ORDER BY relevance ASC,
                  distance_km ASC NULLS LAST,
                  available DESC,
                  name ASC,
                  store_slug ASC
         LIMIT ${query.limit} OFFSET ${query.offset}
      `,
      sql`
        SELECT * FROM (
          SELECT
            s.id,
            s.slug,
            s.name,
            s.category,
            s.description,
            s.address,
            s.district,
            s.city,
            s.logo_url,
            s.latitude,
            s.longitude,
            CASE WHEN ${hasGeo}::boolean
              THEN geo_distance_km(
                ${location.latitude}::float8, ${location.longitude}::float8,
                s.latitude, s.longitude
              )
              ELSE NULL
            END AS distance_km,
            COUNT(sp.id)::int AS product_count,
            COUNT(sp.id) FILTER (WHERE COALESCE(inv.available, 0) > 0)::int AS in_stock_count
          FROM stores s
          LEFT JOIN store_products sp
            ON sp.store_id = s.id AND sp.visible = TRUE AND sp.archived_at IS NULL
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(i.quantity_available), 0)::int AS available
              FROM inventory i
             WHERE i.store_id = sp.store_id
               AND i.product_slug = sp.slug
               AND i.is_active = TRUE
               AND (
                 EXISTS (
                   SELECT 1 FROM product_variants vx
                    WHERE vx.store_product_id = sp.id
                      AND vx.archived_at IS NULL AND vx.is_active
                      AND vx.variant_key = i.variant_key
                 )
                 OR (
                   NOT EXISTS (
                     SELECT 1 FROM product_variants vx
                      WHERE vx.store_product_id = sp.id
                        AND vx.archived_at IS NULL AND vx.is_active
                   )
                   AND i.variant_key = ''
                 )
               )
          ) inv ON TRUE
          WHERE s.active = TRUE
            AND (
              ${nq} = ''
              OR normalize_search_text(s.name) LIKE ${likes} ESCAPE '\\'
              OR normalize_search_text(COALESCE(s.category, '')) LIKE ${likes} ESCAPE '\\'
              OR normalize_search_text(s.name) % ${nq}
              OR normalize_search_text(COALESCE(s.category, '')) % ${nq}
              OR EXISTS (
                SELECT 1
                  FROM store_products sp2
                  LEFT JOIN master_products mp2 ON mp2.id = sp2.master_product_id
                 WHERE sp2.store_id = s.id
                   AND sp2.visible = TRUE
                   AND sp2.archived_at IS NULL
                   AND (
                     sp2.normalized_name LIKE ${likes} ESCAPE '\\'
                     OR normalize_search_text(COALESCE(sp2.brand, '')) LIKE ${likes} ESCAPE '\\'
                     OR normalize_search_text(COALESCE(sp2.category, '')) LIKE ${likes} ESCAPE '\\'
                     OR normalize_search_text(COALESCE(mp2.name, '')) LIKE ${likes} ESCAPE '\\'
                     OR normalize_search_text(COALESCE(mp2.brand, '')) LIKE ${likes} ESCAPE '\\'
                     OR sp2.normalized_name % ${nq}
                     OR normalize_search_text(COALESCE(sp2.brand, '')) % ${nq}
                     OR normalize_search_text(COALESCE(sp2.category, '')) % ${nq}
                     OR normalize_search_text(COALESCE(mp2.name, '')) % ${nq}
                     OR normalize_search_text(COALESCE(mp2.brand, '')) % ${nq}
                   )
              )
            )
            AND (
              NOT ${hasGeo}::boolean
              OR (
                s.latitude BETWEEN ${bounds?.minLat ?? -90}::float8 AND ${bounds?.maxLat ?? 90}::float8
                AND s.longitude BETWEEN ${bounds?.minLng ?? -180}::float8 AND ${bounds?.maxLng ?? 180}::float8
              )
            )
          GROUP BY s.id
        ) nearby
        WHERE (NOT ${hasGeo}::boolean OR distance_km <= ${query.radiusKm}::float8)
        ORDER BY distance_km ASC NULLS LAST,
                 product_count DESC,
                 in_stock_count DESC,
                 name ASC
        LIMIT 50
      `,
    ],
    { readOnly: true },
  );

  const products: DiscoveryProduct[] = (productRows as Row[]).map((row) => ({
    storeId: String(row.store_id),
    storeSlug: String(row.store_slug),
    storeName: String(row.store_name),
    storeCategory: (row.store_category as string | null) ?? null,
    productSlug: String(row.product_slug),
    name: String(row.name),
    brand: (row.brand as string | null) ?? null,
    category: (row.category as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
    storeAddress: (row.store_address as string | null) ?? null,
    storeDistrict: (row.store_district as string | null) ?? null,
    soldCount: toNumber(row.sold_count),
    priceCents: toNumber(row.price_cents),
    currency: String(row.currency ?? 'PEN'),
    unit: String(row.unit ?? 'unidad'),
    available: toNumber(row.available),
    inStock: toNumber(row.available) > 0,
    distanceKm: toNullableNumber(row.distance_km),
    variantCount: toNumber(row.variant_count),
    hasVariants: toNumber(row.variant_count) > 0,
  }));

  const stores: DiscoveryStore[] = (storeRows as Row[]).map((row) => ({
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    category: (row.category as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    address: (row.address as string | null) ?? null,
    district: (row.district as string | null) ?? null,
    city: (row.city as string | null) ?? null,
    logoUrl: (row.logo_url as string | null) ?? null,
    latitude: toNullableNumber(row.latitude),
    longitude: toNullableNumber(row.longitude),
    distanceKm: toNullableNumber(row.distance_km),
    productCount: toNumber(row.product_count),
    inStockCount: toNumber(row.in_stock_count),
  }));

  return {
    products,
    stores,
    total: productRows[0] ? toNumber((productRows[0] as Row).total) : 0,
  };
}

/** Vitrina de una tienda: datos públicos + catálogo visible. */
export async function getStorefront(slug: string): Promise<Storefront | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const store = await getStoreBySlug(slug);
  if (!store) return null;

  const rows = await sql`
    SELECT sp.*, COALESCE(inv.available, 0)::int AS available,
           COALESCE(vv.variants, '[]'::json) AS variants
      FROM store_products sp
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(i.quantity_available), 0)::int AS available
          FROM inventory i
         WHERE i.store_id = sp.store_id
           AND i.product_slug = sp.slug
           AND i.is_active = TRUE
           AND (
             EXISTS (
               SELECT 1 FROM product_variants vx
                WHERE vx.store_product_id = sp.id
                  AND vx.archived_at IS NULL AND vx.is_active
                  AND vx.variant_key = i.variant_key
             )
             OR (
               NOT EXISTS (
                 SELECT 1 FROM product_variants vx
                  WHERE vx.store_product_id = sp.id
                    AND vx.archived_at IS NULL AND vx.is_active
               )
               AND i.variant_key = ''
             )
           )
      ) inv ON TRUE
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object(
                 'id', v.id, 'sku', v.sku, 'variantKey', v.variant_key,
                 'optionValues', v.option_values, 'priceCents', v.price_cents,
                 'active', v.is_active,
                 'available', COALESCE((
                   SELECT SUM(i2.quantity_available)::int
                     FROM inventory i2
                    WHERE i2.store_id = v.store_id
                      AND i2.product_slug = sp.slug
                      AND i2.variant_key = v.variant_key
                      AND i2.is_active
                 ), 0)
               ) ORDER BY v.variant_key) AS variants
          FROM product_variants v
         WHERE v.store_product_id = sp.id
           AND v.archived_at IS NULL
           AND v.is_active
      ) vv ON TRUE
     WHERE sp.store_id = ${store.id}::uuid
       AND sp.visible = TRUE
       AND sp.archived_at IS NULL
     ORDER BY lower(COALESCE(sp.category, '')), lower(sp.name)
     LIMIT 500
  `;

  return { store, products: (rows as Row[]).map(toStoreProduct) };
}

/** Detalle público de un producto de tienda (para /<store>/p/<slug>). */
export async function getStoreProductDetail(
  storeSlug: string,
  productSlug: string,
): Promise<{ store: Store; product: StoreProduct } | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const store = await getStoreBySlug(storeSlug);
  if (!store) return null;

  // Dos consultas (tienda + producto), sin joins ambiguos de columnas
  // homónimas (`name`/`slug`/`category` existen en ambas tablas).
  const rows = await sql`
    SELECT sp.*, COALESCE(inv.available, 0)::int AS available,
           COALESCE(vv.variants, '[]'::json) AS variants
      FROM store_products sp
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(i.quantity_available), 0)::int AS available
          FROM inventory i
         WHERE i.store_id = sp.store_id
           AND i.product_slug = sp.slug
           AND i.is_active = TRUE
           AND (
             EXISTS (
               SELECT 1 FROM product_variants vx
                WHERE vx.store_product_id = sp.id
                  AND vx.archived_at IS NULL AND vx.is_active
                  AND vx.variant_key = i.variant_key
             )
             OR (
               NOT EXISTS (
                 SELECT 1 FROM product_variants vx
                  WHERE vx.store_product_id = sp.id
                    AND vx.archived_at IS NULL AND vx.is_active
               )
               AND i.variant_key = ''
             )
           )
      ) inv ON TRUE
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object(
                 'id', v.id, 'sku', v.sku, 'variantKey', v.variant_key,
                 'optionValues', v.option_values, 'priceCents', v.price_cents,
                 'active', v.is_active,
                 'available', COALESCE((
                   SELECT SUM(i2.quantity_available)::int
                     FROM inventory i2
                    WHERE i2.store_id = v.store_id
                      AND i2.product_slug = sp.slug
                      AND i2.variant_key = v.variant_key
                      AND i2.is_active
                 ), 0)
               ) ORDER BY v.variant_key) AS variants
          FROM product_variants v
         WHERE v.store_product_id = sp.id
           AND v.archived_at IS NULL
           AND v.is_active
      ) vv ON TRUE
     WHERE sp.store_id = ${store.id}::uuid
       AND sp.slug = ${productSlug}
       AND sp.visible = TRUE
       AND sp.archived_at IS NULL
     LIMIT 1
  `;

  const row = rows[0] as Row | undefined;
  if (!row) return null;

  return { store, product: toStoreProduct(row) };
}

export interface RelatedStoreProduct {
  slug: string;
  name: string;
  imageUrl: string | null;
  priceCents: number;
  currency: string;
  unit: string;
  available: number;
}

/**
 * Productos parecidos CON stock de la misma tienda.
 *
 * Se usan cuando un producto está agotado: el enlace sigue funcionando y el
 * comprador tiene una salida sin salir de la tienda.
 */
export async function listRelatedStoreProducts(
  storeId: string,
  excludeSlug: string,
  category: string | null,
  limit = 4,
): Promise<RelatedStoreProduct[]> {
  const sql = getPlatformSql();
  if (!sql) return [];

  const rows = (await sql`
    SELECT sp.slug, sp.name, sp.image_url, sp.price_cents, sp.currency, sp.unit,
           COALESCE(inv.available, 0)::int AS available
      FROM store_products sp
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(i.quantity_available), 0)::int AS available
          FROM inventory i
         WHERE i.store_id = sp.store_id
           AND i.product_slug = sp.slug
           AND i.is_active = TRUE
      ) inv ON TRUE
     WHERE sp.store_id = ${storeId}::uuid
       AND sp.slug <> ${excludeSlug}
       AND sp.visible = TRUE
       AND sp.archived_at IS NULL
       AND (${category}::text IS NULL OR sp.category = ${category})
       AND COALESCE(inv.available, 0) > 0
     ORDER BY inv.available DESC, sp.name
     LIMIT ${limit}
  `) as Row[];

  return rows.map((row) => ({
    slug: String(row.slug),
    name: String(row.name),
    imageUrl: (row.image_url as string | null) ?? null,
    priceCents: toNumber(row.price_cents),
    currency: String(row.currency ?? 'PEN'),
    unit: String(row.unit ?? 'unidad'),
    available: toNumber(row.available),
  }));
}

// =============================================================================
//  IDENTIDAD + TIENDAS DEL MERCHANT
// =============================================================================

export async function listStoresForUser(userId: string): Promise<StoreWithRole[]> {
  const sql = getPlatformSql();
  if (!sql) return [];

  const rows = await sql`
    SELECT s.*, sm.role,
           (SELECT COUNT(*)::int FROM store_products sp WHERE sp.store_id = s.id) AS product_count,
           (SELECT COUNT(*)::int FROM orders o WHERE o.store_id = s.id) AS order_count
      FROM store_members sm
      JOIN stores s ON s.id = sm.store_id
     WHERE sm.user_id = ${userId}
     ORDER BY lower(s.name)
  `;

  return (rows as Row[]).map((row) => ({
    ...toStore(row),
    role: row.role as StoreRole,
    productCount: toNumber(row.product_count),
    orderCount: toNumber(row.order_count),
  }));
}

/**
 * Portero de aislamiento. Devuelve la tienda y el rol SOLO si el usuario es
 * miembro con el rol mínimo; si no, lanza. Ninguna función store-scoped debe
 * saltarse esta llamada.
 */
export async function requireStoreAccess(
  userId: string,
  storeId: string,
  minimumRole: StoreRole = 'admin',
): Promise<{ store: Store; role: StoreRole }> {
  if (!userId) {
    throw new TenancyError('not_authenticated', 'Necesitas iniciar sesión.');
  }

  // Un id que no es UUID no puede existir. Sin esta guarda Postgres responde
  // 22P02 (invalid input syntax for type uuid) y la ruta lo traduce a un 500.
  if (!isUuid(storeId)) {
    throw new TenancyError('store_not_found', 'Tienda no encontrada.');
  }

  const sql = requirePlatformSql();
  const rows = await sql`
    SELECT s.*, sm.role
      FROM stores s
      LEFT JOIN store_members sm
        ON sm.store_id = s.id AND sm.user_id = ${userId}
     WHERE s.id = ${storeId}::uuid
     LIMIT 1
  `;

  const row = rows[0] as Row | undefined;
  if (!row) {
    throw new TenancyError('store_not_found', 'Tienda no encontrada.');
  }

  const role = (row.role as StoreRole | null) ?? null;
  if (!canOperateStore(role) || !roleAtLeast(role, minimumRole)) {
    // Mismo 403 exista o no el recurso: no se filtra información entre tiendas.
    throw new TenancyError('store_forbidden', 'No tienes acceso a esta tienda.');
  }

  return { store: toStore(row), role: role as StoreRole };
}

export interface CreateStoreInput {
  ownerUserId: string;
  name: string;
  slug: string;
  description?: string | null;
  category?: string | null;
  address?: string | null;
  /** Referencia administrativa canónica. Si viene, manda sobre district/city. */
  ubigeo?: string | null;
  reference?: string | null;
  locationSource?: string | null;
  district?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
}

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === '23505';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Alta controlada de comercio:
 *   · crea la tienda INACTIVA (nadie la ve hasta que el equipo la apruebe),
 *   · asocia al creador como `owner`,
 *   · valida el slug en la app y en la DB.
 *
 * La tienda nace en Free por trigger de DB (migración 017); no requiere método
 * de pago. El alta no cobra nada.
 */
export async function createStoreForOwner(input: CreateStoreInput): Promise<Store> {
  const sql = requirePlatformSql();

  const name = (input.name ?? '').trim();
  if (name.length < 2 || name.length > 80) {
    throw new TenancyError('invalid_store_input', 'El nombre del negocio debe tener entre 2 y 80 caracteres.');
  }
  if (isReservedStoreName(name)) {
    throw new TenancyError(
      'invalid_store_input',
      'El nombre no puede contener UMANTAI, la marca de la plataforma. Elige otro nombre comercial.',
    );
  }

  const slugCheck = validateStoreSlug(input.slug || name);
  if (!slugCheck.ok) {
    throw new TenancyError('invalid_store_input', slugCheck.message);
  }

  const latitude = input.latitude ?? null;
  const longitude = input.longitude ?? null;
  if ((latitude === null) !== (longitude === null)) {
    throw new TenancyError('invalid_store_input', 'Debes indicar latitud y longitud juntas.');
  }
  if (latitude !== null && (latitude < -90 || latitude > 90)) {
    throw new TenancyError('invalid_store_input', 'Latitud fuera de rango.');
  }
  if (longitude !== null && (longitude < -180 || longitude > 180)) {
    throw new TenancyError('invalid_store_input', 'Longitud fuera de rango.');
  }

  const candidates = [slugCheck.slug];
  for (let i = 2; i <= 5; i += 1) candidates.push(`${slugCheck.slug}-${i}`);

  for (const candidate of candidates) {
    try {
      const results = await sql.transaction([
        sql`
          INSERT INTO stores (
            name, slug, description, category,
            address, ubigeo, reference, location_source, location_updated_at,
            district, city, latitude, longitude,
            contact_email, contact_phone, active, metadata
          ) VALUES (
            ${name}, ${candidate}, ${input.description ?? null}, ${input.category ?? null},
            ${input.address ?? null}, ${input.ubigeo ?? null}, ${input.reference ?? null},
            ${input.locationSource ?? null},
            CASE WHEN ${latitude !== null && longitude !== null} THEN NOW() ELSE NULL END,
            ${input.district ?? null}, ${input.city ?? null},
            ${latitude}::float8, ${longitude}::float8,
            ${input.contactEmail ?? null}, ${input.contactPhone ?? null},
            FALSE, ${JSON.stringify({ source: 'merchant_onboarding' })}::jsonb
          )
          RETURNING *
        `,
        sql`
          INSERT INTO store_members (store_id, user_id, role)
          SELECT id, ${input.ownerUserId}, 'owner'
            FROM stores
           WHERE slug = ${candidate}
          RETURNING store_id
        `,
      ]);

      const row = (results[0]?.[0] ?? null) as Row | null;
      if (!row) throw new Error('store_insert_failed');
      return toStore(row);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const text = errorText(error);
      if (text.includes('reserved_store_slug')) {
        throw new TenancyError('invalid_store_input', 'Ese identificador está reservado por UMANTAI.');
      }
      // Colisión de slug: se prueba el siguiente sufijo.
    }
  }

  throw new TenancyError('store_slug_taken', 'Ese identificador ya está en uso. Prueba con otro.');
}

/**
 * Cambia el nombre y/o la dirección pública (slug) de una tienda.
 *
 * Solo mientras la tienda NUNCA haya sido publicada (`active = FALSE` y
 * `approved_at IS NULL`). Una tienda activa conserva su slug: cambiarlo rompería
 * enlaces y pedidos sin un redirect 301, que todavía no existe.
 *
 * La condición de publicación va en el `WHERE` además de la comprobación previa:
 * si un administrador activa la tienda entre la lectura y la escritura, la fila
 * no se actualiza y el error es el mismo.
 */
export async function updateStoreIdentity(
  userId: string,
  storeId: string,
  input: { name?: unknown; slug?: unknown },
): Promise<Store> {
  const { store } = await requireStoreAccess(userId, storeId, 'admin');

  const validation = validateStoreIdentity(input);
  if (!validation.ok) {
    throw new TenancyError(
      validation.code === 'slug_reserved' ? 'store_slug_reserved' : 'invalid_store_input',
      validation.message,
    );
  }

  const { name, slug } = validation.value;

  if (store.active || store.approvedAt !== null) {
    throw new TenancyError(
      'store_identity_locked',
      'La tienda ya fue publicada: su dirección pública todavía no puede cambiarse.',
    );
  }

  if (name === store.name && slug === store.slug) return store;

  const sql = requirePlatformSql();

  try {
    const rows = await sql`
      UPDATE stores
         SET name = ${name},
             slug = ${slug},
             updated_at = NOW()
       WHERE id = ${storeId}::uuid
         AND active = FALSE
         AND approved_at IS NULL
       RETURNING *
    `;

    const row = (rows[0] ?? null) as Row | null;
    if (!row) {
      throw new TenancyError(
        'store_identity_locked',
        'La tienda ya fue publicada: su dirección pública todavía no puede cambiarse.',
      );
    }

    return toStore(row);
  } catch (error) {
    if (error instanceof TenancyError) throw error;

    if (isUniqueViolation(error)) {
      if (errorText(error).includes('reserved_store_slug')) {
        throw new TenancyError('store_slug_reserved', 'Ese identificador está reservado por UMANTAI.');
      }
      throw new TenancyError('store_slug_taken', 'Ese identificador ya está en uso. Prueba con otro.');
    }

    // El trigger de la base rechaza formatos que la app ya filtra: si llegara
    // acá, es un 400 de validación, no un 500.
    if ((error as { code?: string } | null)?.code === '22023') {
      throw new TenancyError(
        'invalid_store_input',
        'Usa minúsculas, números y guiones (sin guion al inicio/fin).',
      );
    }

    throw error;
  }
}

// =============================================================================
//  PANEL DEL COMERCIANTE (store-scoped, SIEMPRE con requireStoreAccess)
// =============================================================================

export async function listStoreProducts(
  userId: string,
  storeId: string,
): Promise<StoreProduct[]> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();

  const rows = await sql`
    SELECT sp.*, COALESCE(inv.available, 0)::int AS available,
           COALESCE(vv.variants, '[]'::json) AS variants
      FROM store_products sp
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(i.quantity_available), 0)::int AS available
          FROM inventory i
         WHERE i.store_id = sp.store_id
           AND i.product_slug = sp.slug
           AND i.is_active = TRUE
           AND (
             EXISTS (
               SELECT 1 FROM product_variants vx
                WHERE vx.store_product_id = sp.id
                  AND vx.archived_at IS NULL AND vx.is_active
                  AND vx.variant_key = i.variant_key
             )
             OR (
               NOT EXISTS (
                 SELECT 1 FROM product_variants vx
                  WHERE vx.store_product_id = sp.id
                    AND vx.archived_at IS NULL AND vx.is_active
               )
               AND i.variant_key = ''
             )
           )
      ) inv ON TRUE
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object(
                 'id', v.id, 'sku', v.sku, 'variantKey', v.variant_key,
                 'optionValues', v.option_values, 'priceCents', v.price_cents,
                 'active', v.is_active,
                 'available', COALESCE((
                   SELECT SUM(i2.quantity_available)::int
                     FROM inventory i2
                    WHERE i2.store_id = v.store_id
                      AND i2.product_slug = sp.slug
                      AND i2.variant_key = v.variant_key
                      AND i2.is_active
                 ), 0)
               ) ORDER BY v.variant_key) AS variants
          FROM product_variants v
         WHERE v.store_product_id = sp.id
           AND v.archived_at IS NULL
           AND v.is_active
      ) vv ON TRUE
     WHERE sp.store_id = ${storeId}::uuid
       AND sp.archived_at IS NULL
     ORDER BY lower(sp.name)
     LIMIT 500
  `;
  return (rows as Row[]).map(toStoreProduct);
}

export interface CreateStoreProductInput {
  slug?: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  priceCents: number;
  unit?: string;
  masterProductId?: string | null;
  visible?: boolean;
  /** Stock inicial (opcional). Se aplica como `receipt` en el ledger. */
  initialStock?: number;
}

export async function createStoreProduct(
  userId: string,
  storeId: string,
  input: CreateStoreProductInput,
): Promise<StoreProduct> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();

  const name = (input.name ?? '').trim();
  if (name.length < 1 || name.length > 160) {
    throw new TenancyError('invalid_store_input', 'El nombre del producto debe tener entre 1 y 160 caracteres.');
  }

  const priceCents = Math.round(Number(input.priceCents));
  if (!Number.isFinite(priceCents) || priceCents < 0) {
    throw new TenancyError('invalid_store_input', 'El precio debe ser un entero de centavos >= 0.');
  }

  const slug = normalizeStoreSlug(input.slug || name) || 'producto';
  const initialStock = Math.max(0, Math.floor(Number(input.initialStock ?? 0)));

  await assertCanCreateStoreProduct(storeId, { visible: input.visible ?? true, activeVariants: 0 });

  try {
    const rows = await sql`
      INSERT INTO store_products (
        store_id, master_product_id, slug, name, brand, category, description,
        image_url, price_cents, unit, visible
      ) VALUES (
        ${storeId}::uuid, ${input.masterProductId ?? null}::uuid, ${slug}, ${name},
        ${input.brand ?? null}, ${input.category ?? null}, ${input.description ?? null},
        ${input.imageUrl ?? null}, ${priceCents}, ${input.unit ?? 'unidad'},
        ${input.visible ?? true}
      )
      RETURNING *
    `;

    const row = rows[0] as Row | undefined;
    if (!row) throw new Error('store_product_insert_failed');

    if (initialStock > 0) {
      await sql`
        SELECT inventory_apply_movement(
          ${slug}, '', 'receipt'::inventory_movement_type,
          ${initialStock}, 0, 'MAIN', NULL, NULL,
          'initial_stock', ${`merchant:${userId}`}, ${`initial:${storeId}:${slug}`},
          ${storeId}::uuid
        )
      `;
    }

    await refreshStoreOverLimit(storeId);
    const available = initialStock;
    return toStoreProduct({ ...row, available });
  } catch (error) {
    if (isUniqueViolation(error) && errorText(error).includes('store_products_store_slug_unique')) {
      throw new TenancyError('store_product_slug_taken', 'Ya existe un producto con ese identificador en tu tienda.');
    }
    throw error;
  }
}

export interface UpdateStoreProductInput {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  brand?: string | null;
  priceCents?: number | null;
  visible?: boolean | null;
}

export async function updateStoreProduct(
  userId: string,
  storeId: string,
  productId: string,
  patch: UpdateStoreProductInput,
): Promise<StoreProduct> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();

  if (patch.priceCents !== undefined && patch.priceCents !== null) {
    if (!Number.isInteger(patch.priceCents) || patch.priceCents < 0) {
      throw new TenancyError('invalid_store_input', 'El precio debe ser un entero de centavos >= 0.');
    }
  }

  if (patch.visible === true) {
    await assertCanPublishStoreProduct(storeId, productId);
  }

  const rows = await sql`
    UPDATE store_products
       SET name        = COALESCE(${patch.name ?? null}, name),
           description = COALESCE(${patch.description ?? null}, description),
           category    = COALESCE(${patch.category ?? null}, category),
           brand       = COALESCE(${patch.brand ?? null}, brand),
           price_cents = COALESCE(${patch.priceCents ?? null}, price_cents),
           visible     = COALESCE(${patch.visible ?? null}, visible)
     WHERE id = ${productId}::uuid
       AND store_id = ${storeId}::uuid
     RETURNING *
  `;

  const row = rows[0] as Row | undefined;
  if (!row) {
    throw new TenancyError('store_product_not_found', 'Producto no encontrado en esta tienda.');
  }
  await refreshStoreOverLimit(storeId);
  return toStoreProduct({ ...row, available: 0 });
}

function readBuyerName(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const buyer = (metadata as Record<string, unknown>).buyer;
  if (!buyer || typeof buyer !== 'object' || Array.isArray(buyer)) return null;
  const name = (buyer as Record<string, unknown>).fullName;
  if (typeof name !== 'string') return null;
  return name.trim() || null;
}

export async function listStoreOrders(
  userId: string,
  storeId: string,
  limit = 50,
): Promise<StoreOrderSummary[]> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();

  const rows = await sql`
    SELECT o.id, o.order_number, o.status, o.payment_status, o.total, o.currency,
           o.item_count, o.contact_email, o.fulfillment_type, o.created_at, o.metadata,
           COALESCE(
             json_agg(
               json_build_object(
                 'name', oi.product_name,
                 'quantity', oi.quantity,
                 'lineTotal', oi.line_total
               )
               ORDER BY oi.line_number
             ) FILTER (WHERE oi.id IS NOT NULL),
             '[]'::json
           ) AS items
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.store_id = ${storeId}::uuid
     GROUP BY o.id
     ORDER BY o.created_at DESC
     LIMIT ${Math.min(200, Math.max(1, limit))}
  `;

  return (rows as Row[]).map((row) => ({
    id: String(row.id),
    orderNumber: String(row.order_number),
    buyerName: readBuyerName(row.metadata),
    status: String(row.status),
    paymentStatus: String(row.payment_status),
    total: toNumber(row.total),
    currency: String(row.currency ?? 'PEN'),
    itemCount: toNumber(row.item_count),
    contactEmail: String(row.contact_email),
    fulfillmentType: String(row.fulfillment_type),
    createdAt: toIsoString(row.created_at),
    items: Array.isArray(row.items)
      ? (row.items as Array<Record<string, unknown>>).map((item) => ({
          name: String(item.name),
          quantity: toNumber(item.quantity),
          lineTotal: toNumber(item.lineTotal),
        }))
      : [],
  }));
}

export interface StorePayments {
  /** Número de Yape (solo dígitos o con espacios, tal como lo cargó la tienda). */
  yape: string | null;
  plin: string | null;
  /** Cuenta bancaria / CCI en texto libre, con el banco incluido por la tienda. */
  bankAccount: string | null;
  /** Titular de la cuenta. */
  holder: string | null;
  /** La tienda acepta efectivo al retirar (solo compradores con cuenta). */
  cash: boolean;
}

const EMPTY_PAYMENTS: StorePayments = {
  yape: null,
  plin: null,
  bankAccount: null,
  holder: null,
  cash: false,
};

/**
 * Datos de pago públicos de una tienda. Viven en `stores.metadata.payments`
 * para no migrar `stores` por una configuración que la tienda edita sola.
 *
 * Un JSON viejo o incompleto no rompe nada: cada campo se lee por separado y
 * el efectivo queda deshabilitado salvo que esté explícitamente en `true`.
 */
/**
 * Valida los datos de pago que llegan del navegador (panel o alta de tienda).
 * Devuelve `null` si la forma es inválida; los campos vacíos quedan en `null`.
 */
export function readStorePaymentsInput(value: unknown): StorePayments | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;

  const optionalText = (raw: unknown): string | null | undefined => {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    if (typeof raw !== 'string') return undefined;
    return raw.trim() || null;
  };

  const yape = optionalText(record.yape);
  const plin = optionalText(record.plin);
  const bankAccount = optionalText(record.bankAccount);
  const holder = optionalText(record.holder);
  if (yape === undefined || plin === undefined || bankAccount === undefined || holder === undefined) {
    return null;
  }

  const phonePattern = /^[0-9+\s-]{6,20}$/;
  if (yape && !phonePattern.test(yape)) return null;
  if (plin && !phonePattern.test(plin)) return null;
  if (bankAccount && bankAccount.length > 60) return null;
  if (holder && holder.length > 80) return null;

  return { yape, plin, bankAccount, holder, cash: record.cash === true };
}

export function parseStorePayments(metadata: unknown): StorePayments {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return EMPTY_PAYMENTS;
  }
  const raw = (metadata as Record<string, unknown>).payments;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_PAYMENTS;

  const record = raw as Record<string, unknown>;
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() ? value.trim() : null;

  return {
    yape: text(record.yape),
    plin: text(record.plin),
    bankAccount: text(record.bankAccount),
    holder: text(record.holder),
    cash: record.cash === true,
  };
}

/** Máximo del horario público (texto libre) que escribe la tienda. */
export const MAX_STORE_HOURS = 120;

/**
 * Horario de atención público de una tienda.
 *
 * Vive en `stores.metadata.hours` junto a los datos de pago. Texto libre y no
 * una matriz de días: el negocio escribe turnos partidos, feriados o "solo con
 * cita" sin que la app le imponga una estructura que no siempre encaja.
 */
export function parseStoreHours(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const raw = (metadata as Record<string, unknown>).hours;
  if (typeof raw !== 'string') return null;
  const hours = raw.trim().replace(/\s+/g, ' ');
  return hours ? hours.slice(0, MAX_STORE_HOURS) : null;
}

export interface OrderStorePublicInfo {
  id: string;
  name: string;
  slug: string;
  whatsapp: string | null;
  address: string | null;
  district: string | null;
  payments: StorePayments;
  refundPolicy: string | null;
}

/**
 * Tienda a la que pertenece un pedido, para la página pública del comprador.
 *
 * Solo devuelve datos que el comprador ya conoce (nombre, ubicación, WhatsApp
 * de atención). No expone membresías, correo interno ni configuración.
 */
export async function getOrderStorePublicInfo(
  orderId: string,
): Promise<OrderStorePublicInfo | null> {
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT s.id, s.name, s.slug, s.contact_phone, s.address, s.district, s.metadata
      FROM orders o
      JOIN stores s ON s.id = o.store_id
     WHERE o.id = ${orderId}::uuid
     LIMIT 1
  `) as Row[];

  const row = rows[0];
  if (!row) return null;

  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    whatsapp: normalizeWhatsAppPhone(row.contact_phone as string | null),
    address: (row.address as string | null) ?? null,
    district: (row.district as string | null) ?? null,
    payments: parseStorePayments(row.metadata),
    refundPolicy: parseStoreRefundPolicy(row.metadata),
  };
}

/** Datos de pago de una tienda activa, para el checkout del comprador. */
export async function getStorePaymentInfoBySlug(slug: string): Promise<StorePayments | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const rows = (await sql`
    SELECT metadata FROM stores
     WHERE lower(slug) = lower(${normalizeStoreSlug(slug)})
       AND active = TRUE
     LIMIT 1
  `) as Row[];
  const row = rows[0];
  return row ? parseStorePayments(row.metadata) : null;
}

/** Lectura de pagos para el panel: exige membresía de la tienda. */
export async function getStorePaymentsForOwner(
  userId: string,
  storeId: string,
): Promise<StorePayments> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT metadata FROM stores WHERE id = ${storeId}::uuid LIMIT 1
  `) as Row[];
  return rows[0] ? parseStorePayments(rows[0].metadata) : EMPTY_PAYMENTS;
}

/** Guarda los datos de pago (Yape, Plin, cuenta y efectivo). */
export async function updateStorePayments(
  userId: string,
  storeId: string,
  payments: StorePayments,
): Promise<StorePayments> {
  await requireStoreAccess(userId, storeId, 'admin');
  const sql = requirePlatformSql();

  const clean: StorePayments = {
    yape: payments.yape?.trim() || null,
    plin: payments.plin?.trim() || null,
    bankAccount: payments.bankAccount?.trim() || null,
    holder: payments.holder?.trim() || null,
    cash: payments.cash === true,
  };

  await sql`
    UPDATE stores
       SET metadata = COALESCE(metadata, '{}'::jsonb)
                      || jsonb_build_object('payments', ${JSON.stringify(clean)}::jsonb),
           updated_at = NOW()
     WHERE id = ${storeId}::uuid
  `;

  return clean;
}

/**
 * Actualiza el WhatsApp de atención de la tienda (`stores.contact_phone`).
 * El número llega ya normalizado desde la ruta; `null` lo borra.
 */
export async function updateStoreContactPhone(
  userId: string,
  storeId: string,
  phone: string | null,
): Promise<Store> {
  await requireStoreAccess(userId, storeId, 'admin');
  const sql = requirePlatformSql();

  const rows = (await sql`
    UPDATE stores
       SET contact_phone = ${phone}, updated_at = NOW()
     WHERE id = ${storeId}::uuid
     RETURNING *
  `) as Row[];

  const row = rows[0];
  if (!row) throw new Error('store_not_found');
  return toStore(row);
}

/** Horario público de una tienda activa (para el pie de la vitrina). */
export async function getStoreHoursBySlug(slug: string): Promise<string | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const rows = (await sql`
    SELECT metadata FROM stores
     WHERE lower(slug) = lower(${normalizeStoreSlug(slug)})
       AND active = TRUE
     LIMIT 1
  `) as Row[];
  return rows[0] ? parseStoreHours(rows[0].metadata) : null;
}

/** Horario para el panel: exige membresía de la tienda. */
export async function getStoreHoursForOwner(
  userId: string,
  storeId: string,
): Promise<string | null> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT metadata FROM stores WHERE id = ${storeId}::uuid LIMIT 1
  `) as Row[];
  return rows[0] ? parseStoreHours(rows[0].metadata) : null;
}

/** Guarda el horario sin tocar los demás datos de `metadata` (pagos, etc.). */
export async function updateStoreHours(
  userId: string,
  storeId: string,
  hours: string | null,
): Promise<string | null> {
  await requireStoreAccess(userId, storeId, 'admin');
  const sql = requirePlatformSql();
  const clean = hours?.trim().replace(/\s+/g, ' ').slice(0, MAX_STORE_HOURS) || null;

  await sql`
    UPDATE stores
       SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('hours', ${clean}::text),
           updated_at = NOW()
     WHERE id = ${storeId}::uuid
  `;
  return clean;
}

/** Máximo del texto de política de reembolso que escribe la tienda. */
export const MAX_STORE_REFUND_POLICY = 600;

/** Política de reembolso pública de una tienda (`stores.metadata.refundPolicy`). */
export function parseStoreRefundPolicy(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const raw = (metadata as Record<string, unknown>).refundPolicy;
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  return text ? text.slice(0, MAX_STORE_REFUND_POLICY) : null;
}

/** Política pública de una tienda activa (pie de la vitrina). */
export async function getStoreRefundPolicyBySlug(slug: string): Promise<string | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const rows = (await sql`
    SELECT metadata FROM stores
     WHERE lower(slug) = lower(${normalizeStoreSlug(slug)})
       AND active = TRUE
     LIMIT 1
  `) as Row[];
  return rows[0] ? parseStoreRefundPolicy(rows[0].metadata) : null;
}

/** Política para el panel: exige membresía de la tienda. */
export async function getStoreRefundPolicyForOwner(
  userId: string,
  storeId: string,
): Promise<string | null> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT metadata FROM stores WHERE id = ${storeId}::uuid LIMIT 1
  `) as Row[];
  return rows[0] ? parseStoreRefundPolicy(rows[0].metadata) : null;
}

/** Guarda la política sin tocar los demás datos de `metadata`. */
export async function updateStoreRefundPolicy(
  userId: string,
  storeId: string,
  text: string | null,
): Promise<string | null> {
  await requireStoreAccess(userId, storeId, 'admin');
  const sql = requirePlatformSql();
  const clean = text?.trim().slice(0, MAX_STORE_REFUND_POLICY) || null;

  await sql`
    UPDATE stores
       SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('refundPolicy', ${clean}::text),
           updated_at = NOW()
     WHERE id = ${storeId}::uuid
  `;
  return clean;
}

/**
 * Comprobante de pago que subió el comprador.
 *
 * Vive en `orders.metadata.paymentProof` para no cambiar el esquema: el pedido
 * ya guarda ahí los datos del comprador y del pago simulado.
 */
export interface StoreOrderPaymentProof {
  url: string;
  uploadedAt: string | null;
  status: 'submitted' | 'approved' | 'rejected';
  note: string | null;
}

export function parseStoreOrderPaymentProof(
  metadata: unknown,
): StoreOrderPaymentProof | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const proof = (metadata as Record<string, unknown>).paymentProof;
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) return null;

  const record = proof as Record<string, unknown>;
  const url = typeof record.url === 'string' ? record.url : null;
  if (!url) return null;

  const status =
    record.status === 'approved' || record.status === 'rejected'
      ? record.status
      : 'submitted';

  return {
    url,
    uploadedAt: typeof record.uploadedAt === 'string' ? record.uploadedAt : null,
    status,
    note: typeof record.note === 'string' ? record.note : null,
  };
}

export type OrderPaymentMethod = 'mercadopago' | 'yape' | 'plin' | 'bank' | 'cash';

/** Método de pago elegido al confirmar la compra (`orders.metadata.paymentMethod`). */
export function parseOrderPaymentMethod(metadata: unknown): OrderPaymentMethod | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).paymentMethod;
  return value === 'mercadopago' || value === 'yape' || value === 'plin' || value === 'bank' || value === 'cash'
    ? value
    : null;
}

export interface StoreOrderLine {
  id: string;
  productName: string;
  productBrand: string | null;
  variantKey: string;
  variant: Record<string, string>;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

/** Pedido completo de UNA tienda, para el detalle del panel del merchant. */
export interface StoreOrderDetail {
  id: string;
  orderNumber: string;
  buyerName: string | null;
  status: string;
  paymentStatus: string;
  fulfillmentType: string;
  contactEmail: string;
  contactPhone: string | null;
  customerNote: string | null;
  currency: string;
  subtotal: number;
  discountTotal: number;
  shippingTotal: number;
  total: number;
  itemCount: number;
  createdAt: string;
  reservationExpiresAt: string | null;
  reservationReleased: boolean;
  paymentProof: StoreOrderPaymentProof | null;
  /** Método elegido por el comprador; `null` en pedidos anteriores. */
  paymentMethod: 'mercadopago' | 'yape' | 'plin' | 'bank' | 'cash' | null;
  lines: StoreOrderLine[];
}

/**
 * Pedido + líneas, filtrado por tienda.
 *
 * `requireStoreAccess` corre ANTES del SELECT y la consulta filtra `o.store_id`:
 * pedir el ID de un pedido de otra tienda devuelve `null` (404), nunca el pedido.
 */
export async function getStoreOrderDetail(
  userId: string,
  storeId: string,
  orderId: string,
): Promise<StoreOrderDetail | null> {
  await requireStoreAccess(userId, storeId);
  const sql = requirePlatformSql();

  const rows = (await sql`
    SELECT o.id, o.order_number, o.status, o.payment_status, o.fulfillment_type,
           o.contact_email, o.contact_phone, o.customer_note, o.currency,
           o.subtotal, o.discount_total, o.shipping_total, o.total, o.item_count,
           o.created_at, o.reservation_expires_at, o.reservation_released, o.metadata,
           COALESCE(
             json_agg(
               json_build_object(
                 'id', oi.id,
                 'productName', oi.product_name,
                 'productBrand', oi.product_brand,
                 'variantKey', oi.variant_key,
                 'variant', oi.variant,
                 'quantity', oi.quantity,
                 'unitPrice', oi.unit_price,
                 'lineTotal', oi.line_total
               )
               ORDER BY oi.line_number
             ) FILTER (WHERE oi.id IS NOT NULL),
             '[]'::json
           ) AS lines
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.id = ${orderId}::uuid
       AND o.store_id = ${storeId}::uuid
     GROUP BY o.id
  `) as Row[];

  const row = rows[0];
  if (!row) return null;

  // La captura no tiene URL pública: el panel la lee por la ruta autenticada.
  const paymentProof = parseStoreOrderPaymentProof(row.metadata);

  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    buyerName: readBuyerName(row.metadata),
    status: String(row.status),
    paymentStatus: String(row.payment_status),
    fulfillmentType: String(row.fulfillment_type),
    contactEmail: String(row.contact_email),
    contactPhone: (row.contact_phone as string | null) ?? null,
    customerNote: (row.customer_note as string | null) ?? null,
    currency: String(row.currency ?? 'PEN'),
    subtotal: toNumber(row.subtotal),
    discountTotal: toNumber(row.discount_total),
    shippingTotal: toNumber(row.shipping_total),
    total: toNumber(row.total),
    itemCount: toNumber(row.item_count),
    createdAt: toIsoString(row.created_at),
    reservationExpiresAt: row.reservation_expires_at
      ? toIsoString(row.reservation_expires_at)
      : null,
    reservationReleased: row.reservation_released === true,
    paymentProof: paymentProof
      ? { ...paymentProof, url: paymentProofRoute(storeId, String(row.id)) }
      : null,
    paymentMethod: parseOrderPaymentMethod(row.metadata),
    lines: Array.isArray(row.lines)
      ? (row.lines as Array<Record<string, unknown>>).map((line) => ({
          id: String(line.id),
          productName: String(line.productName),
          productBrand: (line.productBrand as string | null) ?? null,
          variantKey: String(line.variantKey ?? ''),
          variant:
            line.variant && typeof line.variant === 'object'
              ? (line.variant as Record<string, string>)
              : {},
          quantity: toNumber(line.quantity),
          unitPrice: toNumber(line.unitPrice),
          lineTotal: toNumber(line.lineTotal),
        }))
      : [],
  };
}

// =============================================================================
//  CUENTA DE CLIENTE
// =============================================================================

export async function listCustomerOrders(userId: string, limit = 50): Promise<StoreOrderSummary[]> {
  const sql = getPlatformSql();
  if (!sql) return [];

  const rows = await sql`
    SELECT o.id, o.order_number, o.public_token, o.status, o.payment_status, o.total, o.currency,
           o.item_count, o.contact_email, o.fulfillment_type, o.created_at, o.metadata,
           s.slug AS store_slug, s.name AS store_name,
           COALESCE(
             json_agg(
               json_build_object(
                 'name', oi.product_name,
                 'quantity', oi.quantity,
                 'lineTotal', oi.line_total
               )
               ORDER BY oi.line_number
             ) FILTER (WHERE oi.id IS NOT NULL),
             '[]'::json
           ) AS items
      FROM orders o
      JOIN stores s ON s.id = o.store_id
      LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.user_id = ${userId}
     GROUP BY o.id, s.slug, s.name
     ORDER BY o.created_at DESC
     LIMIT ${Math.min(200, Math.max(1, limit))}
  `;

  return (rows as Row[]).map((row) => ({
    id: String(row.id),
    orderNumber: String(row.order_number),
    buyerName: readBuyerName(row.metadata),
    publicToken: String(row.public_token),
    status: String(row.status),
    paymentStatus: String(row.payment_status),
    total: toNumber(row.total),
    currency: String(row.currency ?? 'PEN'),
    itemCount: toNumber(row.item_count),
    contactEmail: String(row.contact_email),
    fulfillmentType: String(row.fulfillment_type),
    createdAt: toIsoString(row.created_at),
    storeSlug: String(row.store_slug),
    storeName: String(row.store_name),
    items: Array.isArray(row.items)
      ? (row.items as Array<Record<string, unknown>>).map((item) => ({
          name: String(item.name),
          quantity: toNumber(item.quantity),
          lineTotal: toNumber(item.lineTotal),
        }))
      : [],
  }));
}

export interface CustomerProfile {
  name: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  docType: string | null;
  docNumber: string | null;
  defaultAddress: Record<string, unknown> | null;
}

export async function getCustomerProfile(userId: string): Promise<CustomerProfile | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const rows = await sql`
    SELECT u.id, u.name, u.email,
           p.full_name, p.phone, p.doc_type, p.doc_number, p.default_address
      FROM users u
      LEFT JOIN customer_profiles p ON p.user_id = u.id
     WHERE u.id = ${userId}
     LIMIT 1
  `;

  const row = rows[0] as Row | undefined;
  if (!row) return null;

  return {
    name: String(row.name),
    email: String(row.email),
    fullName: (row.full_name as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    docType: (row.doc_type as string | null) ?? null,
    docNumber: (row.doc_number as string | null) ?? null,
    defaultAddress: (row.default_address as Record<string, unknown> | null) ?? null,
  };
}

export async function updateCustomerProfile(
  userId: string,
  input: { fullName?: string | null; phone?: string | null; docType?: string | null; docNumber?: string | null },
): Promise<void> {
  const sql = requirePlatformSql();
  await sql`
    INSERT INTO customer_profiles (user_id, full_name, phone, doc_type, doc_number, updated_at)
    VALUES (${userId}, ${input.fullName ?? null}, ${input.phone ?? null},
            ${input.docType ?? null}, ${input.docNumber ?? null}, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      full_name  = COALESCE(EXCLUDED.full_name, customer_profiles.full_name),
      phone      = COALESCE(EXCLUDED.phone, customer_profiles.phone),
      doc_type   = COALESCE(EXCLUDED.doc_type, customer_profiles.doc_type),
      doc_number = COALESCE(EXCLUDED.doc_number, customer_profiles.doc_number),
      updated_at = NOW()
  `;
}

// =============================================================================
//  CHECKOUT — resolución SERVER-SIDE de la tienda y los precios
// =============================================================================

export interface CheckoutProduct {
  productSlug: string;
  name: string;
  brand: string | null;
  imageUrl: string | null;
  unitPrice: number;
  storeId: string;
  storeSlug: string;
}

/**
 * Resuelve los productos de una tienda para el checkout.
 *
 * El cliente manda slugs; el precio SIEMPRE sale de `store_products` (nunca del
 * navegador). Si algún slug no existe, no es visible o falta stock de fila, la
 * ruta responde 400 antes de tocar inventario.
 */
export async function resolveCheckoutProducts(
  storeSlug: string | null,
  productSlugs: string[],
): Promise<{ store: Store; products: Map<string, CheckoutProduct> } | null> {
  const sql = getPlatformSql();
  if (!sql) return null;

  const slug = storeSlug ? normalizeStoreSlug(storeSlug) : DEFAULT_STORE_SLUG;

  const storeRows = await sql`
    SELECT * FROM stores
     WHERE lower(slug) = lower(${slug})
       AND (active = TRUE OR is_default = TRUE)
     LIMIT 1
  `;
  const storeRow = storeRows[0] as Row | undefined;
  if (!storeRow) return null;
  const store = toStore(storeRow);

  const rows = await sql`
    SELECT sp.slug, sp.name, sp.brand, sp.image_url, sp.price_cents
      FROM store_products sp
     WHERE sp.store_id = ${store.id}::uuid
       AND sp.visible = TRUE
       AND sp.slug = ANY(${productSlugs}::text[])
  `;

  const products = new Map<string, CheckoutProduct>();
  for (const row of rows as Row[]) {
    products.set(String(row.slug), {
      productSlug: String(row.slug),
      name: String(row.name),
      brand: (row.brand as string | null) ?? null,
      imageUrl: (row.image_url as string | null) ?? null,
      unitPrice: centsToUnits(toNumber(row.price_cents)),
      storeId: store.id,
      storeSlug: store.slug,
    });
  }

  return { store, products };
}
