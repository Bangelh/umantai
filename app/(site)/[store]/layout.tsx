/**
 * Valida la tienda antes de que `loading.tsx` abra el streaming.
 *
 * Sin este portero, `notFound()` se lanzaba desde la página después de enviar
 * el esqueleto y la respuesta quedaba con estado 200. Acá se responde 404 real.
 */

import type { ReactNode } from 'react';
import { unstable_cache } from 'next/cache';
import { notFound } from 'next/navigation';

import { getStorefront } from '@/lib/stores.server';
import { validateStoreSlug } from '@/lib/tenancy';

const storeExists = unstable_cache(
  async (slug: string) => Boolean(await getStorefront(slug)),
  ['store-exists'],
  { revalidate: 60, tags: ['public-catalog'] },
);

interface StoreLayoutProps {
  children: ReactNode;
  params: Promise<{ store: string }>;
}

export default async function StoreLayout({ children, params }: StoreLayoutProps) {
  const { store } = await params;
  const slugCheck = validateStoreSlug(store);
  if (!slugCheck.ok) notFound();
  if (!(await storeExists(slugCheck.slug))) notFound();
  return children;
}
