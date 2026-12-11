/**
 * GET /api/stores/:slug/products — complementos del carrito.
 *
 * Devuelve hasta 8 productos visibles y con stock de UNA tienda, suficiente
 * para la vitrina «Suma algo más». No expone inventario exacto ni variantes:
 * el carrito solo agrega productos simples desde acá.
 */

import { NextResponse } from 'next/server';
import { getStorefront } from '@/lib/stores.server';
import { validateStoreSlug } from '@/lib/tenancy';
import { rateLimitGate } from '@/lib/rate-limit-http.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const limited = await rateLimitGate(request, 'store-products', { limit: 120, windowMs: 60_000 });
  if (limited) return limited;

  const { slug } = await context.params;
  const check = validateStoreSlug(slug);
  if (!check.ok) {
    return NextResponse.json({ error: 'Tienda no encontrada.', code: 'store_not_found' }, { status: 404 });
  }

  const storefront = await getStorefront(check.slug);
  if (!storefront) {
    return NextResponse.json({ error: 'Tienda no encontrada.', code: 'store_not_found' }, { status: 404 });
  }

  const products = storefront.products
    .filter((product) => product.visible && product.inStock && product.variants.length === 0)
    .slice(0, 8)
    .map((product) => ({
      slug: product.slug,
      name: product.name,
      priceCents: product.priceCents,
      imageUrl: product.imageUrl,
      available: product.available,
    }));

  return NextResponse.json(
    { products },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
  );
}
