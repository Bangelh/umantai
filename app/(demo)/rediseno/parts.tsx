'use client';

import Link from 'next/link';
import {
  BookOpen,
  Croissant,
  Package,
  Pill,
  Scissors,
  ShoppingBasket,
  Wrench,
} from 'lucide-react';
import type { ReactNode } from 'react';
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
  const { stores, addToCart } = useDemo();
  const { t } = useLang();
  const store = stores.find((item) => item.slug === product.storeSlug);

  return (
    <article className="rd-product">
      <Link
        href={`/rediseno/tienda/${product.storeSlug}/p/${product.slug}`}
        className="rd-product-media"
        aria-label={product.name}
      >
        <CategoryIcon category={product.category} />
        <span className="rd-product-cat">{t(product.category)}</span>
      </Link>
      <div className="rd-product-body">
        <p className="rd-product-store">
          {store?.name ?? t('Tienda del barrio')} ·{' '}
          {store ? `${store.distanceKm.toFixed(1).replace('.', ',')} km` : t('cerca')}
        </p>
        <h3>
          <Link href={`/rediseno/tienda/${product.storeSlug}/p/${product.slug}`}>{product.name}</Link>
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
            onClick={(event) => {
              if (addToCart(product.id) === 'ok') {
                flyToCart(event.currentTarget, null, product.name);
              }
            }}
          >
            {product.stock <= 0 ? t('Sin stock') : t('Agregar')}
          </button>
        </div>
      </div>
    </article>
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
