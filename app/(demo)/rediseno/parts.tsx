'use client';

import Link from 'next/link';
import {
  BookOpen,
  Croissant,
  Package,
  PackageCheck,
  Pill,
  Scissors,
  ShoppingBasket,
  Wrench,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { flyToCart } from '@/lib/fly-to-cart';
import { money, type Product, type Store } from './mock';
import { useLang } from './i18n';
import { StatusPill, useDemo } from './ui';

const CATEGORY_ICON = {
  Telas: Scissors,
  Mercería: Scissors,
  Abarrotes: ShoppingBasket,
  Librería: BookOpen,
  Ferretería: Wrench,
  Panadería: Croissant,
  Botica: Pill,
} as const;

export function CategoryIcon({ category, size = 26 }: { category: string; size?: number }) {
  const Icon = CATEGORY_ICON[category as keyof typeof CATEGORY_ICON] ?? Package;
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />;
}

export function SectionHead({
  kicker,
  title,
  link,
  children,
}: {
  kicker?: string;
  title: string;
  link?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="rd-sectionhead">
      <div>
        {kicker && <p className="rd-kicker">{kicker}</p>}
        <h2>{title}</h2>
      </div>
      {children}
      {link && (
        <Link href={link.href} className="rd-textlink">
          {link.label} →
        </Link>
      )}
    </div>
  );
}

export function StoreCard({ store, showStock = true }: { store: Store; showStock?: boolean }) {
  const { products } = useDemo();
  const { t, tf } = useLang();
  const stockCount = products.filter(
    (product) => product.storeSlug === store.slug && product.visible && product.stock > 0,
  ).length;

  return (
    <Link href={`/rediseno/tienda/${store.slug}`} className="rd-storecard">
      <span className="rd-storelogo" aria-hidden="true">
        {store.logo}
      </span>
      <span className="rd-storecard-body">
        <span className="rd-storecard-top">
          <strong>{store.name}</strong>
          <StatusPill tone={store.status !== 'activa' ? 'gold' : store.open ? 'green' : 'muted'}>
            {store.status === 'pendiente'
              ? t('En revisión')
              : store.status === 'suspendida'
                ? t('Suspendida')
                : store.open
                  ? t('Abierto')
                  : t('Cerrado')}
          </StatusPill>
        </span>
        <span className="rd-storecard-meta">
          {t(store.category)} · {store.district}
        </span>
        <span className="rd-storecard-meta">
          {store.distanceKm.toFixed(1).replace('.', ',')} km
          {showStock ? tf(' · {count} productos con stock', { count: stockCount }) : ''}
        </span>
      </span>
      <span className="rd-storecard-arrow" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { stores, addToCart, cartDetailed, cartCount } = useDemo();
  const { t, tf } = useLang();
  const store = stores.find((item) => item.slug === product.storeSlug);
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(1);

  const inCartQty = cartDetailed
    .filter(({ product: line }) => line.id === product.id)
    .reduce((sum, line) => sum + line.qty, 0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const openQuickView = () => {
    setQty(1);
    setOpen(true);
  };

  const add = (source: HTMLElement, amount = 1) => {
    if (addToCart(product.id, amount) === 'ok') {
      flyToCart(source, null, product.name);
    }
  };

  return (
    <>
    <article className="rd-product">
      <button
        type="button"
        className="rd-product-media"
        onClick={openQuickView}
        aria-haspopup="dialog"
        aria-label={`${t('Vista rápida')}: ${product.name}`}
      >
        <CategoryIcon category={product.category} />
        <span className="rd-product-cat">{t(product.category)}</span>
      </button>
      <div className="rd-product-body">
        <p className="rd-product-store">
          {store?.name ?? t('Tienda del barrio')} ·{' '}
          {store ? `${store.distanceKm.toFixed(1).replace('.', ',')} km` : t('cerca')}
        </p>
        <h3>
          <button
            type="button"
            className="rd-product-title"
            onClick={openQuickView}
            aria-haspopup="dialog"
          >
            {product.name}
          </button>
        </h3>
        <p className="rd-product-desc">{product.description}</p>
        <div className="rd-product-foot">
          <span className="rd-price">
            {money(product.price)}
            <small> / {t(product.unit)}</small>
          </span>
          <button
            type="button"
            className="rd-btn rd-btn-small rd-btn-ink"
            disabled={product.stock <= 0 || !product.visible}
            onClick={(event) => add(event.currentTarget)}
          >
            {product.stock <= 0 ? t('Sin stock') : t('Agregar')}
          </button>
        </div>
      </div>
    </article>

    {open && store && typeof document !== 'undefined' && createPortal(
      <div
        className="rd-modal-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`rd-quick-title-${product.id}`}
          className="rd-modal rd-quick"
        >
          <div className="rd-modalhead">
            <div>
              <p className="rd-kicker">{t('Vista rápida')}</p>
              <h2 id={`rd-quick-title-${product.id}`}>{product.name}</h2>
            </div>
            <button
              type="button"
              className="rd-modalclose"
              onClick={() => setOpen(false)}
              aria-label={t('Cerrar')}
            >
              ×
            </button>
          </div>

          <div className="rd-quick-media" aria-hidden="true">
            <CategoryIcon category={product.category} size={50} />
            <span>{t(product.category)}</span>
          </div>

          <Link href={`/rediseno/tienda/${store.slug}`} className="rd-quick-store">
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

          <div className="rd-quick-pricerow">
            <span className="rd-price">
              {money(product.price)}
              <small> / {t(product.unit)}</small>
            </span>
            <StatusPill tone={product.stock > 0 ? 'green' : 'red'}>
              {product.stock > 0
                ? tf('{count} disponibles', { count: product.stock })
                : t('Sin stock')}
            </StatusPill>
          </div>

          <p className="rd-quick-desc">{product.description}</p>

          <div className="rd-pickupcard">
            <PackageCheck size={17} aria-hidden="true" />
            <div>
              <b>{tf('Retiro en {store}', { store: store.name })}</b>
              <p>
                {store.address} · {store.hours}
              </p>
            </div>
          </div>

          <div className="rd-quick-buy">
            <QtyControl qty={qty} onChange={setQty} max={Math.max(1, product.stock)} />
            <button
              type="button"
              className="rd-btn rd-btn-ink"
              disabled={product.stock <= 0}
              onClick={(event) => add(event.currentTarget, qty)}
            >
              {t('Agregar al carrito')}
            </button>
          </div>

          <div className="rd-quick-cart">
            <span>
              {inCartQty > 0
                ? tf('En tu carrito: {count}', { count: inCartQty })
                : t('Todavía no está en tu carrito.')}
            </span>
            <Link href="/rediseno/carrito" className="rd-textlink">
              {t('Ver carrito')} ({cartCount})
            </Link>
          </div>

          <Link
            href={`/rediseno/tienda/${product.storeSlug}/p/${product.slug}`}
            className="rd-textlink rd-quick-full"
          >
            {t('Ver ficha completa')} →
          </Link>
        </div>
      </div>,
      // Dentro de `.rd-root` para heredar las variables del rediseño; como ese
      // contenedor no tiene transform, el `position: fixed` sigue siendo la
      // ventana y no la tarjeta que abrió el modal.
      document.querySelector('.rd-root') ?? document.body,
    )}
    </>
  );
}

export function QtyControl({
  qty,
  onChange,
  max = 99,
  min = 1,
}: {
  qty: number;
  onChange: (next: number) => void;
  max?: number;
  min?: number;
}) {
  const { t } = useLang();
  return (
    <div className="rd-qty">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, qty - 1))}
        aria-label={min === 0 && qty <= 1 ? t('Quitar del carrito') : t('Quitar uno')}
      >
        −
      </button>
      <span aria-live="polite">{qty}</span>
      <button type="button" onClick={() => onChange(Math.min(max, qty + 1))} aria-label={t('Agregar uno')}>
        +
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rd-empty">
      <span className="rd-empty-mark" aria-hidden="true">
        ◎
      </span>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="rd-field">
      <span className="rd-field-label">{label}</span>
      {children}
      {hint && <span className="rd-field-hint">{hint}</span>}
    </label>
  );
}

export function DemoNote({ children }: { children?: ReactNode }) {
  const { t } = useLang();
  return (
    <p className="rd-demonote">
      <span aria-hidden="true">✳</span>{' '}
      {children ?? t('Datos de demostración: no se contacta a ninguna tienda ni se cobra nada.')}
    </p>
  );
}
