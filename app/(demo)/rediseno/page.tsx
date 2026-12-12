/**
 * Portada del rediseño con datos reales.
 *
 * Usa la misma consulta que la home de producción (`searchDiscovery`) y una
 * caché de 60 s. Si la base no responde, la página se sirve vacía en vez de
 * romperse.
 */

import { unstable_cache } from 'next/cache';
import type { DiscoveryProduct, DiscoveryStore } from '@/lib/discovery';
import { DEFAULT_RADIUS_KM } from '@/lib/geo';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';
import { searchDiscovery } from '@/lib/stores.server';
import RealHome from './RealHome';

export const dynamic = 'force-dynamic';

interface HomeData {
  products: DiscoveryProduct[];
  stores: DiscoveryStore[];
}

const EMPTY: HomeData = { products: [], stores: [] };

const loadHome = unstable_cache(
  () =>
    searchDiscovery({
      q: '',
      location: null,
      radiusKm: DEFAULT_RADIUS_KM,
      limit: 24,
      offset: 0,
    }),
  ['rediseno-home'],
  { revalidate: 60, tags: ['public-catalog'] },
);

async function load(): Promise<HomeData> {
  if (!isPlatformDbConfigured()) return EMPTY;
  try {
    const { products, stores } = await loadHome();
    return { products, stores };
  } catch (error) {
    console.error('[rediseno] no se pudo cargar el catálogo', error);
    return EMPTY;
  }
}

export default async function RedisenoHome() {
  const data = await load();
  return <RealHome products={data.products} stores={data.stores} />;
}
