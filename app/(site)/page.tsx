/**
 * Home global de UMANTAI — buscador local de productos y comercios.
 *
 * Server Component: la primera pintura ya trae tiendas y productos (sin
 * esperar al GPS ni a una segunda petición). El cliente `DiscoveryHome` toma el
 * control para geolocalización, radio y búsqueda incremental.
 *
 * No hay cards gigantes: la experiencia principal es una lista densa con
 * miniaturas ligeras, pensada para móvil y conexiones lentas.
 */

import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { DiscoveryHome } from '@/app/(site)/components/discovery/DiscoveryHome';
import RealHome from '@/app/(demo)/rediseno/RealHome';
import { HomeHero } from '@/app/(site)/components/home/HomeHero';
import type { DiscoveryResponse } from '@/lib/discovery';
import { DEFAULT_RADIUS_KM } from '@/lib/geo';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';
import { searchDiscovery } from '@/lib/stores.server';
import { getTranslator } from '@/lib/i18n/server';
import { whatsappUrl } from '@/config/business';

export const dynamic = 'force-dynamic';

/**
 * Metadata por locale. El canonical es único (`/`) y las variantes no generan
 * URLs duplicadas: el idioma vive en cookie, no en la ruta.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getTranslator();
  return {
    title: { absolute: t('home.metaTitle') },
    description: t('home.metaDescription'),
    alternates: { canonical: '/', languages: { es: '/', en: '/' } },
    openGraph: { locale: locale === 'en' ? 'en_US' : 'es_PE', url: '/' },
  };
}

const EMPTY: DiscoveryResponse = {
  products: [],
  stores: [],
  metadata: {
    q: '',
    location: null,
    radiusKm: DEFAULT_RADIUS_KM,
    limit: 30,
    offset: 0,
    total: 0,
    hasMore: false,
    generatedAt: new Date(0).toISOString(),
  },
};

/**
 * Lectura inicial del home cacheada 60 s.
 *
 * La RUTA no puede ser ISR: el layout raíz lee cookies (locale/tema) y la CSP
 * lleva un nonce por request, así que Next renderiza dinámicamente. Lo que se
 * cachea es la consulta a Postgres —la parte cara del render— y el resultado es
 * el mismo para todos los visitantes que caen en la home sin filtros.
 */
const loadHomeDiscovery = unstable_cache(
  () =>
    searchDiscovery({
      q: '',
      location: null,
      radiusKm: DEFAULT_RADIUS_KM,
      limit: 30,
      offset: 0,
    }),
  ['home-discovery'],
  { revalidate: 60, tags: ['public-catalog'] },
);

async function loadInitial(): Promise<DiscoveryResponse> {
  if (!isPlatformDbConfigured()) return EMPTY;

  try {
    const { products, stores, total } = await loadHomeDiscovery();

    return {
      products,
      stores,
      metadata: {
        q: '',
        location: null,
        radiusKm: DEFAULT_RADIUS_KM,
        limit: 30,
        offset: 0,
        total,
        hasMore: products.length < total,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    console.error('[home] no se pudo cargar el descubrimiento inicial', error);
    return EMPTY;
  }
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const [{ t }, initial, params] = await Promise.all([
    getTranslator(),
    loadInitial(),
    searchParams,
  ]);
  const rawQ = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (rawQ ?? '').trim();

  // Sin búsqueda, la portada es el mapa del barrio (el rediseño es la cara
  // principal). Con `?q=`, se muestra la lista de resultados de siempre.
  if (!query) {
    return <RealHome products={initial.products.slice(0, 24)} stores={initial.stores} />;
  }

  const businessWhatsAppUrl = whatsappUrl(t('home.businessWhatsAppMessage'));
  const summary =
    initial.metadata.total > 0 || initial.stores.length > 0
      ? t('home.catalogSummary', {
          products: initial.metadata.total,
          stores: initial.stores.length,
        })
      : '';

  return (
    <main className="min-h-screen">
      {/* La portada abre con la pregunta del comprador y, debajo, el buscador.
          El logo ya está en el header: acá la marca no compite con lo que la
          persona vino a resolver. */}
      <HomeHero
        copy={{
          title: t('home.title'),
          subtitle: t('home.subtitle'),
          ctaProducts: t('home.ctaProducts'),
          ctaStores: t('home.ctaStores'),
          summary,
        }}
      />

      <DiscoveryHome initial={initial} businessWhatsAppUrl={businessWhatsAppUrl} />

      <div className="h-6" />
    </main>
  );
}
