/**
 * app/(site)/components/home/HomeHero.tsx — portada editorial del buscador.
 *
 * La home sigue siendo una herramienta (buscar primero), pero arriba muestra
 * tres arquetipos de hero tomados del lenguaje de los reels verticales:
 *
 *   · producto — la foto manda y el precio cierra la tarjeta;
 *   · tienda   — el comercio como rostro, con su logo y su catálogo;
 *   · precio   — tipografía grande, sin foto, para la oferta del día.
 *
 * Los tres comparten el sistema HSL de `lib/hsl-color.ts`: el tono sale del
 * nombre de la tienda, es estable entre servidor y cliente y no necesita datos
 * nuevos. Si no hay catálogo, la portada se degrada al título y el buscador.
 */

import Link from 'next/link';
import { ArrowUpRight, MapPin, Store } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { AuroraBackdrop } from '@/components/ui/AuroraBackdrop';
import { formatPriceCents, type DiscoveryProduct, type DiscoveryStore } from '@/lib/discovery';
import { reelPalette, seedHue } from '@/lib/hsl-color';

export interface HomeHeroCopy {
  title: string;
  subtitle: string;
  kicker: string;
  product: string;
  store: string;
  price: string;
  /** Plantilla con `{count}` para el catálogo disponible de la tienda. */
  storeHint: string;
}

interface Props {
  products: DiscoveryProduct[];
  stores: DiscoveryStore[];
  locale: 'es' | 'en';
  copy: HomeHeroCopy;
}

const CARD_STYLE: CSSProperties = {
  borderColor: 'hsl(0 0% 100% / 0.14)',
};

function ReelShell({
  href,
  ariaLabel,
  palette,
  children,
}: {
  href: string;
  ariaLabel: string;
  palette: ReturnType<typeof reelPalette>;
  children: ReactNode;
}) {
  return (
    <li className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-auto">
      <Link
        href={href}
        aria-label={ariaLabel}
        className="reel-card group relative flex h-80 flex-col justify-between overflow-hidden rounded-[22px] border p-4 transition-transform duration-300 hover:-translate-y-0.5 sm:h-[22rem] sm:p-5"
        style={{ ...CARD_STYLE, background: palette.background }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: palette.glow }}
        />
        {children}
      </Link>
    </li>
  );
}

function ProductReel({
  product,
  locale,
  label,
}: {
  product: DiscoveryProduct;
  locale: 'es' | 'en';
  label: string;
}) {
  const palette = reelPalette(`${product.storeSlug}:${product.productSlug}`);

  return (
    <ReelShell
      href={`/${product.storeSlug}/p/${product.productSlug}`}
      ariaLabel={`${label}: ${product.name}`}
      palette={palette}
    >
      {product.imageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen remota del comercio */}
          <img
            src={product.imageUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, hsl(0 0% 4% / 0.94) 0%, hsl(0 0% 4% / 0.55) 38%, hsl(0 0% 4% / 0.08) 72%)',
            }}
          />
        </>
      )}

      <span className="reel-chip relative z-10 self-start">{label}</span>

      <span className="relative z-10">
        <span className="block text-pretty text-xl font-semibold leading-[1.12] tracking-[-0.02em] sm:text-2xl">
          {product.name}
        </span>
        <span className="reel-muted mt-1.5 block truncate text-sm">{product.storeName}</span>
        <span className="mt-3 flex items-end justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tabular-nums" style={{ color: palette.accent }}>
            {formatPriceCents(product.priceCents, product.currency, locale)}
          </span>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[hsl(0_0%_100%_/_0.25)] bg-[hsl(0_0%_0%_/_0.25)] backdrop-blur">
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </span>
      </span>
    </ReelShell>
  );
}

function StoreReel({
  store,
  albumCount,
  label,
}: {
  store: DiscoveryStore;
  albumCount: string;
  label: string;
}) {
  const palette = reelPalette(`store:${store.slug}`);

  return (
    <ReelShell
      href={`/${store.slug}`}
      ariaLabel={`${label}: ${store.name}`}
      palette={palette}
    >
      <span className="reel-chip relative z-10 self-start">{label}</span>

      <span className="relative z-10 flex flex-1 flex-col items-center justify-center text-center">
                  <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-[hsl(0_0%_100%_/_0.2)] bg-[hsl(0_0%_0%_/_0.25)] text-2xl font-semibold backdrop-blur">
          {store.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo remoto del comercio
            <img src={store.logoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <Store className="h-7 w-7" aria-hidden="true" />
          )}
        </span>
        <span className="mt-4 line-clamp-2 text-pretty text-2xl font-semibold leading-tight tracking-[-0.025em]">
          {store.name}
        </span>
        <span className="reel-muted mt-1.5 line-clamp-1 text-sm">
          {[store.category, store.district].filter(Boolean).join(' · ')}
        </span>
      </span>

      <span className="relative z-10 flex items-center justify-between gap-2 text-sm">
        <span className="reel-muted tabular-nums">{albumCount}</span>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/25 backdrop-blur">
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </span>
    </ReelShell>
  );
}

function PriceReel({
  product,
  locale,
  label,
}: {
  product: DiscoveryProduct;
  locale: 'es' | 'en';
  label: string;
}) {
  const palette = reelPalette(`price:${product.storeSlug}:${product.productSlug}`);

  return (
    <ReelShell
      href={`/${product.storeSlug}/p/${product.productSlug}`}
      ariaLabel={`${label}: ${product.name}`}
      palette={palette}
    >
      <span className="reel-chip relative z-10 self-start">{label}</span>

      <span className="relative z-10 flex flex-1 flex-col justify-center">
        <span
          className="font-mono text-[2.6rem] font-semibold leading-none tracking-[-0.05em] tabular-nums sm:text-5xl"
          style={{ color: palette.accent }}
        >
          {formatPriceCents(product.priceCents, product.currency, locale)}
        </span>
        <span className="mt-4 line-clamp-3 text-pretty text-lg font-medium leading-snug">
          {product.name}
        </span>
      </span>

      <span className="relative z-10 flex items-center justify-between gap-3 text-sm">
        <span className="reel-muted inline-flex min-w-0 items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{product.storeName}</span>
        </span>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/25 backdrop-blur">
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </span>
    </ReelShell>
  );
}

export function HomeHero({ products, stores, locale, copy }: Props) {
  const withImage = products.find((product) => product.imageUrl) ?? products[0] ?? null;
  const deal =
    products.find(
      (product) =>
        product.inStock &&
        product.productSlug !== withImage?.productSlug &&
        product.storeSlug !== withImage?.storeSlug,
    ) ??
    products.find((product) => product.productSlug !== withImage?.productSlug) ??
    null;
  const store = stores[0] ?? null;
  const heroHue = store ? seedHue(`store:${store.slug}`) : withImage ? seedHue(withImage.storeSlug) : null;
  const hasCards = Boolean(withImage || store || deal);

  return (
    <section className="relative isolate overflow-hidden">
      <AuroraBackdrop hue={heroHue} />
      <div className="relative mx-auto max-w-5xl px-4 pb-2 pt-10 sm:px-6 sm:pt-14">
        <div className="max-w-3xl">
          <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[2.2px] text-[color:var(--um-accent)]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--um-accent)]" />
            {copy.kicker}
          </p>
          <h1 className="mt-3 text-balance text-[2.3rem] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-[3.75rem]">
            {copy.title}
          </h1>
          <p className="mt-4 max-w-xl text-pretty text-body-lg text-secondary">{copy.subtitle}</p>
        </div>

        {hasCards && (
          <ul
            aria-label={copy.kicker}
            className="mt-8 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:none] sm:gap-4 lg:grid lg:grid-cols-3 lg:overflow-visible"
          >
            {withImage && (
              <ProductReel product={withImage} locale={locale} label={copy.product} />
            )}
            {store && (
              <StoreReel
                store={store}
                albumCount={copy.storeHint.replace('{count}', String(store.inStockCount))}
                label={copy.store}
              />
            )}
            {deal && <PriceReel product={deal} locale={locale} label={copy.price} />}
          </ul>
        )}
      </div>
    </section>
  );
}
