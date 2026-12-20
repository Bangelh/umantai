/**
 * app/(site)/components/home/HomeHero.tsx — apertura de la portada.
 *
 * MODO: Operate. Quien llega acá viene a comprar, así que arriba va lo justo:
 * la pregunta, un atajo para comprar, otro para ver tiendas y el conteo real
 * del catálogo. El buscador y los productos quedan a un toque.
 *
 * El fondo es SVG/CSS puro (`AuroraBackdrop`): no hay imagen ni petición extra.
 */

import { AuroraBackdrop } from '@/components/ui/AuroraBackdrop';

export interface HomeHeroCopy {
  title: string;
  subtitle: string;
  ctaProducts: string;
  ctaStores: string;
  summary?: string;
}

export function HomeHero({ copy }: { copy: HomeHeroCopy }) {
  return (
    <section className="relative isolate overflow-hidden">
      <AuroraBackdrop />
      <div className="relative mx-auto max-w-5xl px-4 pb-1 pt-5 sm:px-6 sm:pt-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="max-w-2xl text-balance text-[1.95rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[3.2rem]">
              {copy.title}
            </h1>
            <p className="mt-2 max-w-xl text-pretty text-body text-secondary sm:mt-3 sm:text-body-lg">
              {copy.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <a
              href="#buscar"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
            >
              {copy.ctaProducts}
            </a>
            <a
              href="#tiendas"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border-strong bg-surface/70 px-4 text-sm font-medium text-primary transition-colors hover:bg-surface-raised"
            >
              {copy.ctaStores}
            </a>
          </div>
        </div>

        {copy.summary && (
          <p className="mt-3 text-sm font-medium tabular-nums text-tertiary">{copy.summary}</p>
        )}
      </div>
    </section>
  );
}
