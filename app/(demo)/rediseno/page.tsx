'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { CATEGORIES, money } from './mock';
import { useLang } from './i18n';
import { ProductCard, SectionHead, StoreCard } from './parts';
import { OrderStatusPill, SearchForm, useDemo } from './ui';

export default function RedisenoHome() {
  const { stores, products, orders, ready } = useDemo();
  const { t, tf } = useLang();

  const activeStores = stores.filter((store) => store.status === 'activa');
  const visibleProducts = products.filter((product) => product.visible);
  const featured = [...visibleProducts].sort((a, b) => b.sold - a.sold).slice(0, 8);
  const liveOrders = ready
    ? orders.filter((order) => order.status !== 'entregado' && order.status !== 'cancelado').slice(0, 2)
    : [];
  const nearestStores = [...activeStores].sort((a, b) => a.distanceKm - b.distanceKm);

  return (
    <div className="rd-home">
      <section className="rd-maphero" aria-label={t('Mapa de tiendas del barrio')}>
        <Image className="rd-maphero-img" src="/demo/mapa-bg.jpg" alt="" fill priority sizes="100vw" />
        <div className="rd-maphero-scrim" aria-hidden="true" />

        <h1 className="rd-sr-only">
          {t('El barrio que ya conoces,')}
          {t(' ahora te alcanza.')}
        </h1>

        <div className="rd-maphero-search">
          <SearchForm />
        </div>

        <div className="rd-map-pins">
          {nearestStores.map((store, index) => (
            <Link
              key={store.slug}
              href={`/rediseno/tienda/${store.slug}`}
              className={`rd-map-pin${index > 2 ? ' is-minor' : ''}${store.x < 24 ? ' is-left' : ''}${store.x > 76 ? ' is-right' : ''}`}
              style={{ left: `${store.x}%`, top: `${store.y}%` }}
              aria-label={tf('{store}, a {distance} km', {
                store: store.name,
                distance: store.distanceKm.toFixed(1).replace('.', ','),
              })}
            >
              <span className="rd-pin-card">
                <b>{store.name}</b>
                <em>
                  {store.distanceKm.toFixed(1).replace('.', ',')} km · {t(store.category)}
                </em>
              </span>
              <span className="rd-pin-dot" aria-hidden="true" />
            </Link>
          ))}

          <span className="rd-map-user" style={{ left: '44%', top: '74%' }}>
            <span className="rd-pin-card">{t('Tu ubicación')}</span>
            <span className="rd-pin-dot" aria-hidden="true" />
          </span>
        </div>

        <div className="rd-maphero-foot">
          <p className="rd-maphero-legend">
            <MapPin size={13} aria-hidden="true" />
            {tf('{stores} tiendas activas · {products} productos · retiro el mismo día', {
              stores: activeStores.length,
              products: visibleProducts.length,
            })}
          </p>
          <a href="#tiendas" className="rd-maphero-scroll">
            {t('Ver las tiendas')} ↓
          </a>
        </div>
      </section>

      <section className="rd-section" id="tiendas">
        <div className="rd-catstrip" aria-label={t('Categorías')}>
          {CATEGORIES.map((category) => (
            <Link
              key={category}
              href={category === 'Todas' ? '/rediseno/buscar' : `/rediseno/buscar?cat=${encodeURIComponent(category)}`}
              className="rd-chip"
            >
              {t(category)}
            </Link>
          ))}
        </div>
        <SectionHead
          kicker={t('A pocas cuadras')}
          title={t('Tiendas cerca de ti')}
          link={{ href: '/rediseno/buscar', label: t('Ver todo el catálogo') }}
        >
          <span className="rd-locchip">
            <MapPin size={14} aria-hidden="true" /> Miraflores
          </span>
        </SectionHead>
        <div className="rd-storegrid">
          {activeStores.map((store) => (
            <StoreCard key={store.slug} store={store} />
          ))}
        </div>
      </section>

      <section className="rd-section">
        <SectionHead
          kicker={t('Lo que más se mueve')}
          title={t('Pedidos que el barrio repite')}
          link={{ href: '/rediseno/buscar', label: t('Buscar otra cosa') }}
        />
        <div className="rd-productgrid">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <section className="rd-section rd-split">
        <div>
          <SectionHead kicker={t('Así de simple')} title={t('Tres pasos y pasas por la tienda')} />
          <ol className="rd-steps">
            <li>
              <span>1</span>
              <div>
                <b>{t('Busca por lo que necesitas')}</b>
                <p>
                  {t(
                    'Escribe «tela» o mira las tiendas del mapa. Verás precio, distancia y stock real.',
                  )}
                </p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <b>{t('Paga como ya pagas')}</b>
                <p>
                  {t(
                    'Yape, Plin, transferencia o efectivo al recoger. Subes tu captura y la tienda la revisa.',
                  )}
                </p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <b>{t('Recoge con tu código')}</b>
                <p>
                  {t('Cuando el pedido esté listo, muestras el código de 6 dígitos en el mostrador.')}
                </p>
              </div>
            </li>
          </ol>
        </div>

        <aside className="rd-sidecard">
          <p className="rd-kicker">{t('Tu actividad')}</p>
          <h3>{t('Pedidos en curso')}</h3>
          {liveOrders.length === 0 ? (
            <p className="rd-muted">
              {t(
                'Todavía no hay pedidos. Cuando hagas uno, aquí verás su estado y su código de retiro.',
              )}
            </p>
          ) : (
            <ul className="rd-miniorders">
              {liveOrders.map((order) => (
                <li key={order.code}>
                  <div>
                    <b>{order.code}</b>
                    <span>{stores.find((store) => store.slug === order.storeSlug)?.name}</span>
                  </div>
                  <div className="rd-miniorders-right">
                    <OrderStatusPill status={order.status} />
                    <small>{money(order.total)}</small>
                  </div>
                  <Link
                    href={`/rediseno/pedido/${order.code}`}
                    aria-label={tf('Ver pedido {code}', { code: order.code })}
                  >
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/rediseno/cuenta" className="rd-btn rd-btn-ghost rd-full">
            {t('Ir a mi cuenta')}
          </Link>
        </aside>
      </section>

      <section className="rd-bizcta">
        <div>
          <p className="rd-kicker">{t('Para comercios del barrio')}</p>
          <h2>{t('Tu vitrina, tu stock y tus pedidos en un solo lugar')}</h2>
          <p>
            {t(
              'Publica tu catálogo, recibe pedidos con comprobante y entrega con código. Sin comisión por venta y sin cambiar cómo atiendes el mostrador.',
            )}
          </p>
        </div>
        <div className="rd-bizcta-actions">
          <Link href="/rediseno/vender" className="rd-btn rd-btn-ink">
            {t('Vender en UMANTAI')}
          </Link>
          <Link href="/rediseno/negocio" className="rd-btn rd-btn-ghost">
            {t('Ver el panel del comercio')}
          </Link>
        </div>
      </section>

      <p className="rd-disclaimer">
        {t(
          'Maqueta de rediseño con datos de ejemplo. No hay base de datos ni pedidos reales: todo lo que hagas se queda en este navegador.',
        )}
      </p>
    </div>
  );
}
