'use client';

/**
 * Portada del rediseño con el catálogo real de UMANTAI.
 *
 * Recibe las tiendas y productos del servidor (misma consulta que la home de
 * producción) y no guarda nada en el navegador: todo lo que se ve está en la
 * base de datos. Las fichas llevan a las páginas reales de tienda y producto.
 */

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { MapPin, Store as StoreIcon } from 'lucide-react';
import type { DiscoveryProduct, DiscoveryStore } from '@/lib/discovery';
import { formatMoney } from '@/lib/format';
import { InfiniteRail } from '@/components/ui/InfiniteRail';
import { useLang } from './i18n';
import { RealMap } from './real-map';

function categoryLabel(value: string | null): string {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function StoreCard({ store }: { store: DiscoveryStore }) {
  const { t, tf } = useLang();
  return (
    <Link href={`/${store.slug}`} className="rd-storecard">
      <span className="rd-storelogo" aria-hidden="true">
        {store.logoUrl ? (
          <Image src={store.logoUrl} alt="" width={47} height={47} sizes="48px" />
        ) : (
          <StoreIcon size={20} />
        )}
      </span>
      <span className="rd-storecard-body">
        <span className="rd-storecard-top">
          <strong>{store.name}</strong>
        </span>
        <span className="rd-storecard-meta">
          {[categoryLabel(store.category), store.district].filter(Boolean).join(' · ')}
        </span>
        <span className="rd-storecard-meta">
          {store.distanceKm !== null ? `${store.distanceKm.toFixed(1).replace('.', ',')} km` : t('En el barrio')}
          {tf(' · {count} productos', { count: store.productCount })}
        </span>
      </span>
      <span className="rd-storecard-arrow" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

function ProductCard({ product }: { product: DiscoveryProduct }) {
  const { t, tf, lang } = useLang();
  const href = `/${product.storeSlug}/p/${product.productSlug}`;
  return (
    <article className="rd-product">
      <Link href={href} className="rd-product-media" tabIndex={-1} aria-hidden="true">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt=""
            fill
            sizes="(max-width: 620px) 48vw, (max-width: 900px) 32vw, 290px"
          />
        ) : (
          <span className="rd-product-cat">{categoryLabel(product.category)}</span>
        )}
        {product.imageUrl && <span className="rd-product-cat">{categoryLabel(product.category)}</span>}
      </Link>
      <div className="rd-product-body">
        <p className="rd-product-store">
          {product.storeName}
          {product.distanceKm !== null ? ` · ${product.distanceKm.toFixed(1).replace('.', ',')} km` : ''}
        </p>
        <h3>
          <Link href={href} className="rd-product-title">
            {product.name}
          </Link>
        </h3>
        <div className="rd-product-foot">
          <span className="rd-price">
            {formatMoney(product.priceCents, product.currency, lang)}
            <small> / {t(product.unit)}</small>
          </span>
          <span className={`rd-pill ${product.inStock ? 'is-green' : 'is-red'}`}>
            {product.inStock ? tf('{count} disp.', { count: product.available }) : t('Sin stock')}
          </span>
        </div>
      </div>
    </article>
  );
}

export default function RealHome({
  products,
  stores,
}: {
  products: DiscoveryProduct[];
  stores: DiscoveryStore[];
}) {
  const { t } = useLang();
  const [category, setCategory] = useState('');

  // Un producto por nombre: el pan francés de varias panaderías es la misma
  // ficha repetida y la grilla se veía como una sola tienda.
  const uniqueProducts = useMemo(() => {
    const seen = new Set<string>();
    return products.filter((product) => {
      if (seen.has(product.productSlug)) return false;
      seen.add(product.productSlug);
      return true;
    });
  }, [products]);

  const categories = useMemo(
    () =>
      [...new Set(uniqueProducts.map((product) => product.category).filter(Boolean))].sort((a, b) =>
        String(a).localeCompare(String(b), 'es'),
      ) as string[],
    [uniqueProducts],
  );

  const visibleProducts = useMemo(
    () =>
      category
        ? uniqueProducts.filter((product) => product.category === category)
        : uniqueProducts,
    [uniqueProducts, category],
  );

  const visibleStores = useMemo(
    () => (category ? stores.filter((store) => store.category === category) : stores),
    [stores, category],
  );

  return (
    <div className="rd-home">
      <section className="rd-maphero" aria-label={t('Mapa de tiendas del barrio')}>
        <h1 className="rd-sr-only">
          {t('El barrio que ya conoces,')}
          {t(' ahora te alcanza.')}
        </h1>
        <RealMap stores={stores} />
      </section>

      <section className="rd-section" id="tiendas">
        <div className="rd-catstrip" aria-label={t('Categorías')}>
          <button
            type="button"
            onClick={() => setCategory('')}
            aria-pressed={category === ''}
            className={`rd-chip${category === '' ? ' is-active' : ''}`}
          >
            {t('Todas')}
          </button>
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item === category ? '' : item)}
              aria-pressed={category === item}
              className={`rd-chip${category === item ? ' is-active' : ''}`}
            >
              {categoryLabel(item)}
            </button>
          ))}
        </div>
        <div className="rd-sectionhead">
          <div>
            <p className="rd-kicker">{t('Con stock hoy')}</p>
            <h2>{t('Lo que se vende en el barrio')}</h2>
          </div>
          <Link href="/" className="rd-textlink">
            {t('Buscar en todo UMANTAI')} →
          </Link>
        </div>
        {visibleProducts.length > 0 ? (
          <div className="rd-productgrid">
            {visibleProducts.map((product) => (
              <ProductCard key={`${product.storeId}-${product.productSlug}`} product={product} />
            ))}
          </div>
        ) : (
          <p className="rd-muted">{t('No hay productos en esta categoría.')}</p>
        )}
      </section>

      <section className="rd-section">
        <div className="rd-sectionhead">
          <div>
            <p className="rd-kicker">{t('A pocas cuadras')}</p>
            <h2>{t('Tiendas en UMANTAI')}</h2>
          </div>
          <span className="rd-locchip">
            <MapPin size={14} aria-hidden="true" />
            {t('Máncora, Perú')}
          </span>
        </div>
        {visibleStores.length > 0 ? (
          <InfiniteRail className="rd-rail" durationSeconds={60}>
            {(copy) => (
              <div className="rd-railgroup" aria-hidden={copy === 1 ? true : undefined} inert={copy === 1}>
                {visibleStores.map((store) => (
                  <div className="rd-railcard" key={`${copy}-${store.slug}`}>
                    <StoreCard store={store} />
                  </div>
                ))}
              </div>
            )}
          </InfiniteRail>
        ) : (
          <p className="rd-muted">{t('No hay tiendas en esta categoría.')}</p>
        )}
      </section>

      <section className="rd-section rd-split">
        <div>
          <div className="rd-sectionhead">
            <div>
              <p className="rd-kicker">{t('Así de simple')}</p>
              <h2>{t('Tres pasos y pasas por la tienda')}</h2>
            </div>
          </div>
          <ol className="rd-steps">
            <li>
              <span>1</span>
              <div>
                <b>{t('Busca por lo que necesitas')}</b>
                <p>{t('Escribe «tela» o mira las tiendas del mapa. Verás precio, distancia y stock real.')}</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <b>{t('Paga como ya pagas')}</b>
                <p>{t('Yape, Plin, transferencia o efectivo al recoger. Subes tu captura y la tienda la revisa.')}</p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <b>{t('Recoge con tu código')}</b>
                <p>{t('Cuando el pedido esté listo, muestras el código de 6 dígitos en el mostrador.')}</p>
              </div>
            </li>
          </ol>
        </div>

        <aside className="rd-sidecard">
          <p className="rd-kicker">{t('Para comercios')}</p>
          <h3>{t('Tu vitrina, tu stock y tus pedidos en un solo lugar')}</h3>
          <p className="rd-muted">
            {t('Publica tu catálogo, recibe pedidos con comprobante y entrega con código de retiro.')}
          </p>
          <Link href="/vender" className="rd-btn rd-btn-ghost rd-full">
            {t('Vender en UMANTAI')}
          </Link>
        </aside>
      </section>
    </div>
  );
}
