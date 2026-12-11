'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Copy, MapPin, MessageCircle, PackageCheck, ShieldCheck, Truck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORIES,
  DEMO_PROFILE,
  ORDER_STATUS,
  PICKUP_STEPS,
  formatDate,
  money,
  type PaymentMethod,
} from './mock';
import {
  CategoryIcon,
  DemoNote,
  EmptyState,
  Field,
  ProductCard,
  QtyControl,
  SectionHead,
  StoreCard,
} from './parts';
import { useLang } from './i18n';
import { OrderStatusPill, PageIntro, SearchForm, StatusPill, useDemo } from './ui';

type SortMode = 'cerca' | 'precio' | 'vendidos';

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function SearchView() {
  const params = useSearchParams();
  const { products, stores } = useDemo();
  const { t, tf } = useLang();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [category, setCategory] = useState(params.get('cat') ?? 'Todas');
  const [sort, setSort] = useState<SortMode>('cerca');
  const [radius, setRadius] = useState(2);
  const [onlyStock, setOnlyStock] = useState(true);
  const [located, setLocated] = useState(false);

  const q = normalize(query.trim());

  const matchingStores = useMemo(
    () =>
      stores.filter((store) => {
        if (store.status !== 'activa') return false;
        if (store.distanceKm > radius) return false;
        if (!q) return true;
        return [store.name, store.category, store.district, store.description]
          .map(normalize)
          .some((value) => value.includes(q));
      }),
    [stores, q, radius],
  );

  const results = useMemo(() => {
    const list = products.filter((product) => {
      if (!product.visible) return false;
      const store = stores.find((item) => item.slug === product.storeSlug);
      if (!store || store.status !== 'activa' || store.distanceKm > radius) return false;
      if (category !== 'Todas' && product.category !== category) return false;
      if (onlyStock && product.stock <= 0) return false;
      if (!q) return true;
      return [product.name, product.category, product.description, store.name, store.category]
        .map(normalize)
        .some((value) => value.includes(q));
    });

    return list.sort((a, b) => {
      if (sort === 'precio') return a.price - b.price;
      if (sort === 'vendidos') return b.sold - a.sold;
      const storeA = stores.find((store) => store.slug === a.storeSlug)?.distanceKm ?? 99;
      const storeB = stores.find((store) => store.slug === b.storeSlug)?.distanceKm ?? 99;
      return storeA - storeB;
    });
  }, [products, stores, q, category, onlyStock, radius, sort]);

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Buscar en el barrio')}
        title={
          query.trim()
            ? tf('Resultados para «{q}»', { q: query.trim() })
            : t('Todo el barrio, en una búsqueda')
        }
        sub={t(
          'Filtra por categoría, distancia y stock. Solo ves tiendas activas y productos disponibles.',
        )}
        aside={
          <span className="rd-locchip">
            <MapPin size={14} aria-hidden="true" /> {located ? t('Miraflores centro') : 'Miraflores'}
          </span>
        }
      />

      <div className="rd-searchrow">
        <SearchForm initial={query.trim()} />
        <button
          type="button"
          className="rd-btn rd-btn-ghost"
          onClick={() => {
            setLocated(true);
            setRadius(1);
          }}
        >
          <MapPin size={15} aria-hidden="true" />
          {located ? t('Ubicación simulada') : t('Usar mi ubicación')}
        </button>
      </div>

      <div className="rd-filterbar">
        <div className="rd-filterchips" aria-label={t('Categorías')}>
          {CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              className={`rd-chip${category === item ? ' is-active' : ''}`}
              aria-pressed={category === item}
              onClick={() => setCategory(item)}
            >
              {t(item)}
            </button>
          ))}
        </div>

        <div className="rd-filterselects">
          <label className="rd-inlinefield">
            {t('Radios')}
            <select value={radius} onChange={(event) => setRadius(Number(event.target.value))}>
              {[0.5, 1, 2, 5].map((option) => (
                <option key={option} value={option}>
                  {option.toString().replace('.', ',')} km
                </option>
              ))}
            </select>
          </label>
          <label className="rd-inlinefield">
            {t('Orden')}
            <select value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
              <option value="cerca">{t('Más cerca')}</option>
              <option value="precio">{t('Menor precio')}</option>
              <option value="vendidos">{t('Más vendidos')}</option>
            </select>
          </label>
          <label className="rd-check">
            <input
              type="checkbox"
              checked={onlyStock}
              onChange={(event) => setOnlyStock(event.target.checked)}
            />
            {t('Solo con stock')}
          </label>
        </div>
      </div>

      <div className="rd-resultmeta">
        <p>
          <b>{results.length}</b>{' '}
          {tf(
            matchingStores.length === 1
              ? 'productos en {stores} tienda'
              : 'productos en {stores} tiendas',
            { stores: matchingStores.length },
          )}
          {radius < 5 ? tf(' a menos de {km} km', { km: String(radius).replace('.', ',') }) : ''}.
        </p>
        {query.trim() && (
          <button type="button" className="rd-textlink" onClick={() => setQuery('')}>
            {t('Limpiar búsqueda')}
          </button>
        )}
      </div>

      {results.length === 0 ? (
        <EmptyState
          title={t('No hay nada con ese filtro')}
          body={t(
            'Prueba con otra palabra, amplía el radio o vuelve a «Todas» las categorías. El catálogo de la demo tiene 23 productos.',
          )}
          action={
            <button
              type="button"
              className="rd-btn rd-btn-ink"
              onClick={() => {
                setQuery('');
                setCategory('Todas');
                setRadius(5);
              }}
            >
              {t('Ver todo el catálogo')}
            </button>
          }
        />
      ) : (
        <div className="rd-productgrid rd-productgrid-wide">
          {results.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}

      <section className="rd-section rd-section-flat">
        <SectionHead
          kicker={t('Dónde encontrarlo')}
          title={t('Tiendas que atienden esta zona')}
          link={{ href: '/rediseno', label: t('Volver al mapa') }}
        />
        {matchingStores.length === 0 ? (
          <EmptyState
            title={t('Ninguna tienda en ese radio')}
            body={t('Amplía la distancia para ver más tiendas del barrio.')}
          />
        ) : (
          <div className="rd-storegrid">
            {matchingStores.map((store) => (
              <StoreCard key={store.slug} store={store} />
            ))}
          </div>
        )}
      </section>

      <DemoNote />
    </div>
  );
}

export function StoreView({ slug }: { slug: string }) {
  const { stores, products, addToCart } = useDemo();
  const { t, tf } = useLang();
  const [filter, setFilter] = useState('');
  const store = stores.find((item) => item.slug === slug);

  if (!store) {
    return (
      <div className="rd-page">
        <EmptyState
          title={t('No encontramos esa tienda')}
          body={t('Puede que haya cambiado de dirección o que el enlace sea de otra demo.')}
          action={
            <Link href="/rediseno" className="rd-btn rd-btn-ink">
              {t('Volver al mapa')}
            </Link>
          }
        />
      </div>
    );
  }

  const catalog = products.filter((product) => product.storeSlug === store.slug && product.visible);
  const visible = catalog.filter((product) => {
    const q = normalize(filter.trim());
    if (!q) return true;
    return normalize(`${product.name} ${product.category} ${product.description}`).includes(q);
  });

  return (
    <div className="rd-page">
      <nav className="rd-breadcrumb" aria-label={t('Migas de pan')}>
        <Link href="/rediseno">{t('El barrio')}</Link>
        <span aria-hidden="true">/</span>
        <span>{store.name}</span>
      </nav>

      <section className="rd-storehero">
        <div className="rd-storehero-art">
          <Image src="/demo/mapa-apples.jpg" alt="" fill sizes="(max-width: 820px) 100vw, 380px" />
          <span className="rd-storehero-tag">{t(store.category)}</span>
        </div>
        <div className="rd-storehero-body">
          <div className="rd-storehero-head">
            <span className="rd-storelogo is-large" aria-hidden="true">
              {store.logo}
            </span>
            <div>
              <h1>{store.name}</h1>
              <p>
                {store.district} · {store.distanceKm.toFixed(1).replace('.', ',')} km ·{' '}
                {t('desde')} {store.since}
              </p>
            </div>
            <StatusPill tone={store.status !== 'activa' ? 'gold' : store.open ? 'green' : 'muted'}>
              {store.open ? t('Abierto ahora') : t('Cerrado ahora')}
            </StatusPill>
          </div>
          <p className="rd-storehero-desc">{store.description}</p>
          <div className="rd-storehero-meta">
            <span>
              <MapPin size={14} aria-hidden="true" /> {store.address}
            </span>
            <span>◷ {store.hours}</span>
            <span>{t('Retiro en tienda')}</span>
          </div>
          <div className="rd-storehero-actions">
            <a
              className="rd-btn rd-btn-ghost"
              href={`https://wa.me/51999${store.whatsapp.replace(/\D/g, '').slice(3)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={15} aria-hidden="true" /> {t('Escribir por WhatsApp')}
            </a>
            <span className="rd-paychips">
              {store.payments.yape && <b>Yape</b>}
              {store.payments.plin && <b>Plin</b>}
              {store.payments.transfer && <b>{t('Transferencia')}</b>}
              {store.payments.cash && <b>{t('Efectivo')}</b>}
            </span>
          </div>
        </div>
      </section>

      <div className="rd-storelayout">
        <div>
          <SectionHead
            kicker={tf(catalog.length === 1 ? '{count} producto' : '{count} productos', {
              count: catalog.length,
            })}
            title={t('Catálogo de la tienda')}
          >
            <label className="rd-inline-search">
              <input
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder={t('Filtrar en esta tienda')}
                aria-label={t('Filtrar productos de la tienda')}
              />
            </label>
          </SectionHead>

          {visible.length === 0 ? (
            <EmptyState
              title={t('No hay productos con ese filtro')}
              body={t('Prueba con otra palabra. El catálogo de la tienda sigue disponible completo.')}
              action={
                <button type="button" className="rd-btn rd-btn-ghost" onClick={() => setFilter('')}>
                  {t('Ver todo el catálogo')}
                </button>
              }
            />
          ) : (
            <div className="rd-productgrid rd-productgrid-store">
              {visible.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>

        <aside className="rd-storeaside">
          <div className="rd-card">
            <p className="rd-kicker">{t('Cómo funciona')}</p>
            <h3>{t('Pides hoy, recoges hoy')}</h3>
            <ul className="rd-check-list">
              <li>
                <Check size={13} aria-hidden="true" /> {t('Pagas por Yape, Plin o efectivo al recoger.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" /> {t('Subes tu comprobante desde el pedido.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" />{' '}
                {t('La tienda revisa y te avisa cuando esté listo.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" />{' '}
                {t('Muestras tu código de 6 dígitos y te lo llevas.')}
              </li>
            </ul>
            <button
              type="button"
              className="rd-btn rd-btn-ghost rd-full"
              onClick={() => addToCart(catalog[0]?.id ?? 1)}
              disabled={!catalog[0]}
            >
              {t('Agregar el más pedido')}
            </button>
          </div>

          <div className="rd-card">
            <p className="rd-kicker">{t('Horario')}</p>
            <h3>{t('Esta semana')}</h3>
            <ul className="rd-hours">
              {store.days.map((day) => (
                <li key={day.day} className={day.open ? '' : 'is-closed'}>
                  <span>{t(day.day)}</span>
                  <b>{day.open ? `${day.from}–${day.to}` : t('Cerrado')}</b>
                </li>
              ))}
            </ul>
          </div>

          <div className="rd-card rd-side-note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              {t(
                'Retiro en tienda, sin repartidor. Si algo no está como lo pediste, puedes abrir un reclamo desde el pedido.',
              )}
            </p>
            <Link href="/rediseno/reclamaciones" className="rd-textlink">
              {t('Libro de reclamaciones →')}
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function ProductView({ storeSlug, productSlug }: { storeSlug: string; productSlug: string }) {
  const { stores, products, addToCart } = useDemo();
  const { t, tf } = useLang();
  const router = useRouter();
  const [qty, setQty] = useState(1);
  const product = products.find(
    (item) => item.storeSlug === storeSlug && item.slug === productSlug,
  );
  const store = stores.find((item) => item.slug === storeSlug);

  if (!product || !store) {
    return (
      <div className="rd-page">
        <EmptyState
          title={t('Ese producto ya no está')}
          body={t('Puede que la tienda lo haya ocultado del catálogo. Mira el resto de productos disponibles.')}
          action={
            <Link href="/rediseno/buscar" className="rd-btn rd-btn-ink">
              {t('Buscar en el barrio')}
            </Link>
          }
        />
      </div>
    );
  }

  const related = products
    .filter(
      (item) =>
        item.storeSlug === store.slug && item.id !== product.id && item.visible && item.stock > 0,
    )
    .slice(0, 4);

  return (
    <div className="rd-page">
      <nav className="rd-breadcrumb" aria-label={t('Migas de pan')}>
        <Link href="/rediseno">{t('El barrio')}</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/rediseno/tienda/${store.slug}`}>{store.name}</Link>
        <span aria-hidden="true">/</span>
        <span>{product.name}</span>
      </nav>

      <article className="rd-pdp">
        <div className="rd-pdp-media">
          <CategoryIcon category={product.category} size={74} />
          <span className="rd-pdp-cat">{t(product.category)}</span>
          <span className="rd-pdp-stamp">
            {store.distanceKm.toFixed(1).replace('.', ',')} km
            <br />
            {store.district}
          </span>
        </div>

        <div className="rd-pdp-info">
          <Link href={`/rediseno/tienda/${store.slug}`} className="rd-pdp-store">
            <span className="rd-storelogo is-small" aria-hidden="true">
              {store.logo}
            </span>
            <span>
              <b>{store.name}</b>
              <small>
                {store.hours} · {store.open ? t('abierto') : t('cerrado')}
              </small>
            </span>
          </Link>

          <h1>{product.name}</h1>
          <div className="rd-pdp-pricerow">
            <span className="rd-pdp-price">{money(product.price)}</span>
            <span className="rd-pdp-unit">{tf('por {unit}', { unit: t(product.unit) })}</span>
            <StatusPill tone={product.stock > 0 ? 'green' : 'red'}>
              {product.stock > 0
                ? tf('{count} disponibles', { count: product.stock })
                : t('Sin stock')}
            </StatusPill>
          </div>

          <p className="rd-pdp-desc">{product.description}</p>

          <div className="rd-pdp-buy">
            <QtyControl qty={qty} onChange={setQty} max={Math.max(1, product.stock)} />
            <button
              type="button"
              className="rd-btn rd-btn-ink"
              disabled={product.stock <= 0}
              onClick={() => {
                addToCart(product.id, qty);
                router.push('/rediseno/carrito');
              }}
            >
              {t('Comprar ahora')}
            </button>
            <button
              type="button"
              className="rd-btn rd-btn-ghost"
              disabled={product.stock <= 0}
              onClick={() => addToCart(product.id, qty)}
            >
              {t('Agregar al carrito')}
            </button>
          </div>

          <div className="rd-pickupcard">
            <PackageCheck size={18} aria-hidden="true" />
            <div>
              <b>{tf('Retiro en {store}', { store: store.name })}</b>
              <p>
                {tf('{address} · {hours}. Te avisamos cuando esté listo para recoger.', {
                  address: store.address,
                  hours: store.hours,
                })}
              </p>
            </div>
          </div>

          <div className="rd-pdp-payments">
            <span>{t('Pago')}</span>
            {store.payments.yape && <b>Yape {store.payments.yapeNumber}</b>}
            {store.payments.plin && <b>Plin {store.payments.plinNumber}</b>}
            {store.payments.transfer && <b>{t('Transferencia')}</b>}
            {store.payments.cash && <b>{t('Efectivo al recoger')}</b>}
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className="rd-section rd-section-flat">
          <SectionHead
            kicker={t('Misma tienda')}
            title={tf('Más de {store}', { store: store.name })}
            link={{ href: `/rediseno/tienda/${store.slug}`, label: t('Ver catálogo completo') }}
          />
          <div className="rd-productgrid">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      <DemoNote />
    </div>
  );
}

const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; hint: string }> = [
  { value: 'Yape', hint: 'Escanea o copia el número y sube tu captura.' },
  { value: 'Plin', hint: 'Igual que Yape: el número es el de la tienda.' },
  { value: 'Transferencia', hint: 'Te mostramos los datos de la cuenta.' },
  { value: 'Efectivo', hint: 'Pagas al recoger en el mostrador.' },
];

export function CartView() {
  const router = useRouter();
  const {
    cartDetailed,
    cartCount,
    cartTotal,
    cartStore,
    setQuantity,
    removeLine,
    clearCart,
    placeOrder,
    stores,
    products,
    profile,
    addToCart,
    notify,
  } = useDemo();
  const { t, tf } = useLang();

  const [method, setMethod] = useState<PaymentMethod>('Yape');
  const [proof, setProof] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: DEMO_PROFILE.name,
    email: DEMO_PROFILE.email,
    phone: DEMO_PROFILE.phone,
    document: DEMO_PROFILE.document,
    note: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // El efectivo solo está disponible con una cuenta: la tienda confirma el
  // método y necesita un cliente identificable al que responder.
  const loggedIn = profile !== null;

  useEffect(() => {
    if (!confirmOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [confirmOpen]);

  if (cartDetailed.length === 0 || !cartStore) {
    return (
      <div className="rd-page">
        <PageIntro
          kicker={t('Carrito')}
          title={t('Tu carrito está vacío')}
          sub={t(
            'Cuando agregues algo de una tienda del barrio, lo vas a ver acá con su precio y su disponibilidad.',
          )}
        />
        <EmptyState
          title={t('Todavía no elegiste nada')}
          body={t(
            'Empieza con «tela» y mira las tiendas cercanas que tienen stock, o recorre las tiendas del mapa.',
          )}
          action={
            <Link href="/rediseno/buscar?q=tela" className="rd-btn rd-btn-ink">
              {t('Buscar «tela»')}
            </Link>
          }
        />
        <section className="rd-section rd-section-flat">
          <SectionHead kicker={t('Otras tiendas')} title={t('Quizá te sirva')} />
          <div className="rd-storegrid">
            {stores
              .filter((store) => store.status === 'activa')
              .slice(0, 4)
              .map((store) => (
                <StoreCard key={store.slug} store={store} />
              ))}
          </div>
        </section>
      </div>
    );
  }

  const store = cartStore;
  const canPayOnline = method !== 'Efectivo';
  const needsProof = canPayOnline && !proof;

  // Complementos: misma tienda, con stock y fuera del carrito.
  const complements = products
    .filter(
      (item) =>
        item.storeSlug === store.slug &&
        item.visible &&
        item.stock > 0 &&
        !cartDetailed.some(({ product }) => product.id === item.id),
    )
    .slice(0, 6);

  /** Paso 1: validar y abrir la revisión (no se crea nada todavía). */
  function openReview(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!form.name.trim() || !form.email.trim() || !form.phone.trim()) {
      setError(t('Completa tu nombre, correo y celular para que la tienda pueda ubicarte.'));
      notify(t('Faltan tus datos de contacto.'), 'warning');
      return;
    }
    if (!form.email.includes('@')) {
      setError(t('El correo no parece válido. La tienda envía ahí el aviso de retiro.'));
      return;
    }
    if (method === 'Efectivo' && !loggedIn) {
      setError(t('Inicia sesión para pagar en efectivo.'));
      notify(t('El efectivo solo está disponible con una cuenta.'), 'warning');
      return;
    }
    if (method !== 'Efectivo' && !proof) {
      setError(t('Adjunta la captura del pago o elige «Efectivo al recoger» para continuar.'));
      notify(t('Falta la captura del pago.'), 'warning');
      return;
    }

    setConfirmOpen(true);
  }

  /** Paso 2: el comprador confirma la compra y recién ahí se reserva el stock. */
  function confirmPurchase() {
    if (!confirmOpen || submitting) return;
    setSubmitting(true);
    const order = placeOrder({ ...form, method, proof });
    setConfirmOpen(false);
    notify(tf('Pedido {code} enviado a {store}.', { code: order.code, store: store.name }), 'success');
    router.push(`/rediseno/pedido/${order.code}`);
  }

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Carrito')}
        title={t('Revisa tu pedido')}
        sub={t('Un carrito por tienda: así el retiro y el pago quedan en un solo lugar.')}
        aside={
          <span className="rd-locchip">
            {cartCount === 1
              ? tf('{count} artículo', { count: cartCount })
              : tf('{count} artículos', { count: cartCount })}{' '}
            · {cartStore.name}
          </span>
        }
      />

      <form className="rd-cartlayout" onSubmit={openReview}>
        <div className="rd-cartmain">
          <section className="rd-card rd-cartstore">
            <span className="rd-storelogo" aria-hidden="true">
              {store.logo}
            </span>
            <div>
              <b>{store.name}</b>
              <p>
                {store.address} · {store.hours}
              </p>
            </div>
            <Link href={`/rediseno/tienda/${store.slug}`} className="rd-textlink">
              {t('Cambiar productos')}
            </Link>
          </section>

          <section className="rd-card">
            <div className="rd-cardsplit">
              <h2>{t('Productos')}</h2>
              <button type="button" className="rd-textlink" onClick={clearCart}>
                {t('Vaciar carrito')}
              </button>
            </div>
            <ul className="rd-cartlines">
              {cartDetailed.map(({ product, qty }) => (
                <li key={product.id}>
                  <span className="rd-cartline-media" aria-hidden="true">
                    <CategoryIcon category={product.category} size={22} />
                  </span>
                  <div className="rd-cartline-body">
                    <Link href={`/rediseno/tienda/${store.slug}/p/${product.slug}`}>
                      {product.name}
                    </Link>
                    <p>
                      {money(product.price)} / {t(product.unit)} ·{' '}
                      {tf('{count} disponibles', { count: product.stock })}
                    </p>
                    <button
                      type="button"
                      className="rd-cartline-remove"
                      onClick={() => removeLine(product.id)}
                    >
                      {t('Quitar')}
                    </button>
                  </div>
                  <QtyControl
                    qty={qty}
                    min={0}
                    max={Math.max(1, product.stock)}
                    onChange={(next) =>
                      next <= 0 ? removeLine(product.id) : setQuantity(product.id, next)
                    }
                  />
                  <b className="rd-cartline-total">{money(product.price * qty)}</b>
                </li>
              ))}
            </ul>
          </section>

          {complements.length > 0 && (
            <section className="rd-card">
              <div className="rd-cardsplit">
                <div>
                  <p className="rd-kicker">{t('Suma algo más')}</p>
                  <h2>{t('Complementa tu compra')}</h2>
                </div>
                <Link href={`/rediseno/tienda/${store.slug}`} className="rd-textlink">
                  {t('Ver la tienda')}
                </Link>
              </div>
              <p className="rd-muted">
                {t('Productos de la misma tienda que puedes necesitar.')}
              </p>
              <ul className="rd-rail rd-rail-cross">
                {complements.map((item) => (
                  <li key={item.id} className="rd-cross">
                    <span className="rd-cross-media" aria-hidden="true">
                      <CategoryIcon category={item.category} size={22} />
                    </span>
                    <div className="rd-cross-body">
                      <b>{item.name}</b>
                      <p>
                        {money(item.price)} ·{' '}
                        {tf('{count} disponibles', { count: item.stock })}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => addToCart(item.id)}
                    >
                      {t('Agregar')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rd-card">
            <p className="rd-kicker">{t('Paso 1')}</p>
            <h2>{t('Tus datos')}</h2>
            <p className="rd-muted">
              {loggedIn
                ? t('Tus datos se llenaron desde tu cuenta.')
                : t('La tienda los usa solo para avisarte del pedido. No se envía nada en esta demo.')}
            </p>
            <div className="rd-formgrid is-2 rd-formtop">
              <Field label={t('Nombre y apellido')}>
                <input
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Ana Quispe"
                  autoComplete="name"
                />
              </Field>
              <Field label={t('DNI')}>
                <input
                  value={form.document}
                  onChange={(event) => setForm({ ...form, document: event.target.value })}
                  placeholder="45678912"
                  inputMode="numeric"
                />
              </Field>
              <Field label={t('Correo')}>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  placeholder="ana@correo.pe"
                  autoComplete="email"
                />
              </Field>
              <Field label={t('Celular')}>
                <input
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  placeholder="987 654 321"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </Field>
            </div>
            <Field label={t('Nota para la tienda (opcional)')}>
              <textarea
                value={form.note}
                onChange={(event) => setForm({ ...form, note: event.target.value })}
                placeholder={t('Por ejemplo: cortar la tela en dos tramos de un metro.')}
              />
            </Field>
          </section>

          <section className="rd-card">
            <p className="rd-kicker">{t('Paso 2')}</p>
            <h2>{t('Cómo pagas')}</h2>
            <p className="rd-muted">
              {t('No hay pasarela de tarjetas: pagas por tu app y subes el comprobante.')}
            </p>

            <div className="rd-paygrid">
              {PAYMENT_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`rd-payoption${method === option.value ? ' is-active' : ''}`}
                >
                  <input
                    type="radio"
                    name="method"
                    value={option.value}
                    checked={method === option.value}
                    disabled={option.value === 'Efectivo' && !loggedIn}
                    onChange={() => {
                      setMethod(option.value);
                      setProof(null);
                      setError('');
                    }}
                  />
                  <b>{t(option.value)}</b>
                  <span>
                    {option.value === 'Efectivo' && !loggedIn
                      ? t('Inicia sesión para pagar en efectivo.')
                      : t(option.hint)}
                  </span>
                </label>
              ))}
            </div>

            {canPayOnline ? (
              <div className="rd-paybox">
                <p className="rd-kicker">{t('Datos para pagar')}</p>
                <p className="rd-paynumber">
                  {method} / <b>{method === 'Plin' ? store.payments.plinNumber : store.payments.yapeNumber}</b>
                </p>
                <p className="rd-muted">{store.name} · {money(cartTotal)}</p>
                <button
                  type="button"
                  className="rd-btn rd-btn-ghost rd-btn-small"
                  onClick={() => {
                    const number = method === 'Plin' ? store.payments.plinNumber : store.payments.yapeNumber;
                    void navigator.clipboard?.writeText(number).catch(() => {});
                    notify(t('Número copiado. En la demo no se cobra nada.'), 'info');
                  }}
                >
                  <Copy size={13} aria-hidden="true" /> {t('Copiar número')}
                </button>

                <div className="rd-uploadbox">
                  {proof ? (
                    <span className="rd-uploaddone">
                      <Check size={14} aria-hidden="true" /> {proof}
                    </span>
                  ) : (
                    <span>{t('Adjunta una captura (JPG o PNG, máximo 2 MB)')}</span>
                  )}
                  <label className="rd-btn rd-btn-ghost rd-btn-small">
                    {proof ? t('Cambiar captura') : t('Subir captura')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        setProof(file ? file.name : null);
                        setError('');
                      }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="rd-textlink"
                  onClick={() => setProof('captura-de-ejemplo.jpg')}
                >
                  {t('Usar una captura de ejemplo')}
                </button>
              </div>
            ) : (
              <div className="rd-paybox">
                <p>
                  <b>{t('Pagas al recoger.')}</b>
                  {t(' La tienda prepara el pedido y te muestra el total en el mostrador.')}
                </p>
              </div>
            )}
          </section>
        </div>

        <aside className="rd-summary">
          <p className="rd-kicker">{t('Resumen')}</p>
          <h2>{money(cartTotal)}</h2>
          <ul className="rd-summarylines">
            <li>
              <span>{tf('Subtotal · {count} u', { count: cartCount })}</span>
              <b>{money(cartTotal)}</b>
            </li>
            <li>
              <span>{t('Retiro en tienda')}</span>
              <b>{t('Gratis')}</b>
            </li>
            <li className="is-total">
              <span>{t('Total')}</span>
              <b>{money(cartTotal)}</b>
            </li>
          </ul>

          <div className="rd-summarypickup">
            <Truck size={15} aria-hidden="true" />
            <p>
              {t('Retiras en {store}').split('{store}')[0]}
              <b>{store.name}</b>
              <br />
              {store.address}
            </p>
          </div>

          {error && <p className="rd-formerror">{error}</p>}

          <div className="rd-reservestrip">
            <span className="rd-reservestrip-clock" aria-hidden="true">
              15:00
            </span>
            <p>
              <b>{t('Reserva de 15 minutos')}</b>
              <span>{t('Al confirmar, guardamos tu stock mientras pagas.')}</span>
            </p>
          </div>

          <button type="submit" className="rd-btn rd-btn-ink rd-full" disabled={submitting}>
            {t('Revisar pedido')}
          </button>
          <p className="rd-summarynote">
            {needsProof
              ? t('Si pagas por Yape o Plin, sube la captura para que la tienda revise el pago.')
              : t('Te avisamos cuando el pedido esté listo para recoger.')}
          </p>

          <ul className="rd-check-list rd-summarychecks">
            <li>
              <ShieldCheck size={13} aria-hidden="true" /> {t('Pago directo a la tienda, sin comisión.')}
            </li>
            <li>
              <PackageCheck size={13} aria-hidden="true" /> {t('Código de retiro de 6 dígitos.')}
            </li>
          </ul>
        </aside>
      </form>

      <DemoNote>
        {t(
          'Demo sin base de datos: el pedido vive en este navegador y puedes verlo también en el panel del comercio.',
        )}
      </DemoNote>

      {confirmOpen && (
        <div
          className="rd-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rd-confirm-title"
            className="rd-modal rd-cartconfirm"
          >
            <div className="rd-modalhead">
              <div>
                <p className="rd-kicker">{t('Revisar pedido')}</p>
                <h2 id="rd-confirm-title">{t('¿Confirmar esta compra?')}</h2>
              </div>
              <button
                type="button"
                className="rd-modalclose"
                aria-label={t('Volver al carrito')}
                onClick={() => setConfirmOpen(false)}
              >
                ×
              </button>
            </div>
            <p className="rd-muted">
              {t(
                'Revisa el total y el método de pago. Al confirmar, la tienda recibe tu pedido y guardamos el stock 15 minutos.',
              )}
            </p>

            <ul className="rd-summarylines rd-modalsummary">
              <li>
                <span>{tf('Subtotal · {count} u', { count: cartCount })}</span>
                <b>{money(cartTotal)}</b>
              </li>
              <li>
                <span>{t('Retiro en tienda')}</span>
                <b>{t('Gratis')}</b>
              </li>
              <li>
                <span>{t('Pago')}</span>
                <b>{t(method)}</b>
              </li>
              <li className="is-total">
                <span>{t('Total')}</span>
                <b>{money(cartTotal)}</b>
              </li>
            </ul>

            <div className="rd-reservestrip">
              <span className="rd-reservestrip-clock" aria-hidden="true">
                15:00
              </span>
              <p>
                <b>{t('Reserva de 15 minutos')}</b>
                <span>{t('Si no completas el pago, el stock vuelve a la tienda.')}</span>
              </p>
            </div>

            {error && <p className="rd-formerror">{error}</p>}

            <div className="rd-modalactions">
              <button
                type="button"
                className="rd-btn rd-btn-ghost"
                onClick={() => setConfirmOpen(false)}
                disabled={submitting}
              >
                {t('Volver al carrito')}
              </button>
              <button
                type="button"
                className="rd-btn rd-btn-ink"
                onClick={confirmPurchase}
                disabled={submitting}
                autoFocus
              >
                {submitting ? t('Enviando pedido…') : t('Confirmar compra')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function OrderView({ token }: { token: string }) {
  const { orders, stores, updateOrder, notify } = useDemo();
  const { t, tf } = useLang();
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const order = orders.find((item) => item.code.toLowerCase() === token.toLowerCase());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);


  if (!order) {
    return (
      <div className="rd-page">
        <PageIntro
          kicker={t('Seguimiento')}
          title={t('Pedido no encontrado')}
          sub={t(
            'Los pedidos de la demo se guardan en este navegador. Si cambiaste de dispositivo o borraste los datos, no aparecen.',
          )}
        />
        <EmptyState
          title={tf('No tenemos el pedido {code}', { code: token })}
          body={t('Puedes volver al barrio y hacer uno nuevo en menos de un minuto.')}
          action={
            <Link href="/rediseno" className="rd-btn rd-btn-ink">
              {t('Volver al mapa')}
            </Link>
          }
        />
      </div>
    );
  }

  const store = stores.find((item) => item.slug === order.storeSlug);
  const status = ORDER_STATUS[order.status];
  const showCode = order.status === 'en_preparacion' || order.status === 'listo' || order.status === 'entregado';
  const canCancel = order.status === 'pago_en_revision';

  const isCash = order.method === 'Efectivo';
  const cashDecision =
    isCash && order.status === 'pago_en_revision'
      ? (order.cashDecision ?? 'pendiente')
      : order.cashDecision;
  const cashPending = isCash && cashDecision === 'pendiente';

  const remainingMs = order.expiresAt
    ? Math.max(0, Date.parse(order.expiresAt) - now)
    : null;
  const expired = remainingMs !== null && remainingMs <= 0;
  const totalSeconds = remainingMs === null ? 0 : Math.ceil(remainingMs / 1_000);
  const clock = `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(
    totalSeconds % 60,
  ).padStart(2, '0')}`;
  const urgent = remainingMs !== null && remainingMs <= 5 * 60 * 1000;
  const showTimer = order.expiresAt && order.status === 'pago_en_revision';

  return (
    <div className="rd-page">
      <PageIntro
        kicker={tf('Pedido {code}', { code: order.code })}
        title={order.status === 'listo' ? t('Listo para recoger') : t('Tu pedido en el barrio')}
        sub={tf('{store} · creado el {date}', {
          store: store?.name ?? t('Tienda'),
          date: formatDate(order.createdAt),
        })}
        aside={<OrderStatusPill status={order.status} />}
      />

      <div className="rd-orderlayout">
        <div className="rd-ordermain">
          {showTimer && (
            <section
              className={`rd-card rd-timercard${expired || urgent ? ' is-urgent' : ''}`}
              aria-live="polite"
            >
              <div>
                <p className="rd-kicker">
                  {expired
                    ? t('Reserva vencida')
                    : isCash
                      ? t('Esperando confirmación')
                      : t('Tiempo para pagar')}
                </p>
                <p className="rd-timer" role="timer">
                  {expired ? '00:00' : clock}
                </p>
                <p className="rd-muted">
                  {expired
                    ? t('La reserva venció. La tienda puede liberar el stock; escríbele para retomarlo.')
                    : isCash
                      ? tf('Mientras {store} confirma el efectivo, guardamos tu stock 15 minutos.', {
                          store: store?.name ?? '',
                        })
                      : t('Reservamos tu stock 15 minutos desde que confirmaste la compra.')}
                </p>
              </div>
              {!expired && <span className="rd-timercard-badge">{t('Pago pendiente')}</span>}
            </section>
          )}

          <section className="rd-card rd-timeline-card">
            <ol className="rd-timeline">
              {PICKUP_STEPS.map((step, index) => (
                <li
                  key={step}
                  className={
                    order.status === 'cancelado'
                      ? ''
                      : index < status.step
                        ? 'is-done'
                        : index === status.step
                          ? 'is-current'
                          : ''
                  }
                >
                  <span>{index + 1}</span>
                  <div>
                    <b>{t(step)}</b>
                    <small>
                      {index < status.step
                        ? t('Completado')
                        : index === status.step
                          ? t('Ahora')
                          : t('Pendiente')}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
            {order.status === 'cancelado' && (
              <p className="rd-formerror">
                {t('Este pedido fue cancelado. No se preparó ni se cobró.')}
              </p>
            )}
          </section>

          <section className={`rd-card rd-codecard${showCode ? '' : ' is-locked'}`}>
            <div>
              <p className="rd-kicker">{t('Código de retiro')}</p>
              <p className="rd-code">
                {showCode ? order.pickupCode : '••••••'}
              </p>
              <p className="rd-muted">
                {showCode
                  ? tf('Muéstralo en {store}. Válido hasta el cierre de la tienda.', {
                      store: store?.name ?? '',
                    })
                  : t('Se habilita cuando la tienda confirma tu pago.')}
              </p>
            </div>
            <div className="rd-codecard-actions">
              <button
                type="button"
                className="rd-btn rd-btn-ghost"
                disabled={!showCode}
                onClick={() => {
                  void navigator.clipboard?.writeText(order.pickupCode).catch(() => {});
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }}
              >
                <Copy size={14} aria-hidden="true" /> {copied ? t('Copiado') : t('Copiar código')}
              </button>
              <Link href={`/rediseno/tienda/${order.storeSlug}`} className="rd-textlink">
                {t('Ver la tienda')}
              </Link>
            </div>
          </section>

          <section className="rd-card">
            <div className="rd-cardsplit">
              <h2>{t('Pago')}</h2>
              <StatusPill
                tone={
                  order.status === 'cancelado'
                    ? 'red'
                    : cashPending
                      ? 'gold'
                      : isCash && cashDecision === 'aceptado'
                        ? 'green'
                        : order.status === 'pago_en_revision'
                          ? 'gold'
                          : 'green'
                }
              >
                {order.status === 'cancelado'
                  ? isCash && cashDecision === 'rechazado'
                    ? t('Efectivo no aceptado')
                    : t('Pedido cancelado')
                  : cashPending
                    ? t('Efectivo por confirmar')
                    : isCash && cashDecision === 'aceptado'
                      ? t('Efectivo confirmado')
                      : order.status === 'pago_en_revision'
                        ? t('En revisión')
                        : t('Pago aprobado')}
              </StatusPill>
            </div>
            <div className="rd-paybox">
              <p className="rd-paynumber">
                {order.method} / <b>{order.method === 'Plin' ? store?.payments.plinNumber : store?.payments.yapeNumber}</b>
              </p>
              <p className="rd-muted">
                {tf('Total {total} · {method}', {
                  total: money(order.total),
                  method: t(order.method),
                })}
                {order.method === 'Efectivo' ? t(' al recoger') : ''}
              </p>
              {cashPending ? (
                <div className="rd-cashnotice">
                  <b>{t('Falta que la tienda confirme el efectivo.')}</b>
                  <p>
                    {tf('Le avisamos a {store}. Cuando acepte, el pedido pasa a preparación.', {
                      store: store?.name ?? '',
                    })}
                  </p>
                </div>
              ) : isCash && cashDecision === 'aceptado' ? (
                <div className="rd-cashnotice is-accepted">
                  <b>{tf('Pagas {total} en el mostrador al recoger.', { total: money(order.total) })}</b>
                  <p>
                    {tf('{store} aceptó el efectivo. Lleva el importe exacto si puedes.', {
                      store: store?.name ?? '',
                    })}
                  </p>
                </div>
              ) : isCash && cashDecision === 'rechazado' ? (
                <div className="rd-cashnotice is-rejected">
                  <b>{t('La tienda no aceptó el efectivo para este pedido.')}</b>
                  <p>{t('El pedido quedó cancelado y no se preparó.')}</p>
                </div>
              ) : order.proof ? (
                <p className="rd-uploaddone">
                  <Check size={14} aria-hidden="true" />{' '}
                  {tf('Comprobante adjunto: {file}', { file: order.proof })}
                </p>
              ) : order.method !== 'Efectivo' ? (
                <div className="rd-uploadbox">
                  <span>{t('Falta la captura del pago')}</span>
                  <label className="rd-btn rd-btn-ghost rd-btn-small">
                    {t('Subir captura')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        updateOrder(order.code, { proof: file.name });
                        notify(t('Comprobante adjuntado. La tienda lo revisará.'), 'success');
                      }}
                    />
                  </label>
                </div>
              ) : (
                <p className="rd-muted">{t('Pagas al recoger, no hace falta comprobante.')}</p>
              )}
            </div>
          </section>

          <section className="rd-card">
            <h2>{t('Lo que pediste')}</h2>
            <ul className="rd-orderitems">
              {order.items.map((item) => (
                <li key={item.productId}>
                  <span>
                    {t(item.name)} <small>× {item.qty} {t(item.unit)}</small>
                  </span>
                  <b>{money(item.price * item.qty)}</b>
                </li>
              ))}
            </ul>
            <div className="rd-ordertotals">
              <p>
                <span>{t('Subtotal')}</span>
                <b>{money(order.subtotal)}</b>
              </p>
              <p>
                <span>{t('Retiro en tienda')}</span>
                <b>{t('Gratis')}</b>
              </p>
              <p className="is-total">
                <span>{t('Total')}</span>
                <b>{money(order.total)}</b>
              </p>
            </div>
            {order.note && (
              <p className="rd-ordernote">
                <b>{t('Nota para la tienda:')}</b> {order.note}
              </p>
            )}
          </section>
        </div>

        <aside className="rd-orderaside">
          <div className="rd-card">
            <p className="rd-kicker">{t('Retiro')}</p>
            <h3>{store?.name}</h3>
            <p className="rd-muted">
              {store?.address}
              <br />
              {store?.hours}
            </p>
            {store && (
              <a
                className="rd-btn rd-btn-ghost rd-full"
                href={`https://wa.me/51999${store.whatsapp.replace(/\D/g, '').slice(3)}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={15} aria-hidden="true" /> {t('Escribir a la tienda')}
              </a>
            )}
          </div>

          <div className="rd-card">
            <p className="rd-kicker">{t('Contacto')}</p>
            <p className="rd-muted">
              {order.customer.name}
              <br />
              {order.customer.email}
              <br />
              {order.customer.phone}
            </p>
          </div>

          <div className="rd-card rd-side-note">
            <p className="rd-kicker">{t('Lado comercio')}</p>
            <p>
              {t(
                'Esta demo también tiene el otro lado: abre el panel del comercio para aprobar el pago, marcar el pedido como listo o entregarlo con el código.',
              )}
            </p>
            <Link href="/rediseno/negocio" className="rd-btn rd-btn-ghost rd-full">
              {t('Abrir el panel del comercio')}
            </Link>
          </div>

          {canCancel && (
            <button
              type="button"
              className="rd-btn rd-btn-danger rd-full"
              onClick={() => {
                updateOrder(order.code, { status: 'cancelado' });
                notify(t('Pedido cancelado. La tienda ya no lo preparará.'), 'info');
              }}
            >
              {t('Cancelar pedido')}
            </button>
          )}
        </aside>
      </div>

      <DemoNote />
    </div>
  );
}
