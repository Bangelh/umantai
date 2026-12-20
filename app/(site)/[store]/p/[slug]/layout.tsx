/**
 * Valida tienda y producto antes del streaming de `loading.tsx`, para que un
 * producto inexistente responda con código 404 real.
 */

import type { ReactNode } from 'react';
import { unstable_cache } from 'next/cache';
import { notFound } from 'next/navigation';

import { getStoreProductDetail } from '@/lib/stores.server';
import { validateStoreSlug } from '@/lib/tenancy';

const productExists = unstable_cache(
  async (storeSlug: string, productSlug: string) =>
    Boolean(await getStoreProductDetail(storeSlug, productSlug)),
  ['product-exists'],
  { revalidate: 60, tags: ['public-catalog'] },
);

interface ProductLayoutProps {
  children: ReactNode;
  params: Promise<{ store: string; slug: string }>;
}

export default async function StoreProductLayout({ children, params }: ProductLayoutProps) {
  const { store, slug } = await params;
  const slugCheck = validateStoreSlug(store);
  if (!slugCheck.ok) notFound();
  if (!(await productExists(slugCheck.slug, slug))) notFound();
  return children;
}
