/**
 * app/(site)/not-found.tsx — 404 con la hoja del mapa.
 *
 * Sin este archivo, Next responde con su 404 por defecto: un «404 / This page
 * could not be found.» en inglés y sin tema dentro del marco del rediseño. Aquí
 * el aviso usa los tokens del sitio (que bajo `/rediseno` son los del mapa) y
 * ofrece la única salida útil: volver al inicio, dentro del rediseño si se entró
 * por ahí.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { MapPinOff } from 'lucide-react';
import { currentPath } from '@/lib/current-path.server';
import { isRedisenoPath, withinRediseno } from '@/lib/rediseno-paths';
import { getTranslator } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return {
    title: t('error.notFoundTitle'),
    description: t('error.notFoundBody'),
    robots: { index: false, follow: false },
  };
}

export default async function NotFound() {
  const { t } = await getTranslator();
  const inside = isRedisenoPath(await currentPath('/'));
  const homeHref = inside ? withinRediseno('/') : '/';

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center px-4 py-12 sm:px-6">
      <div className="surface-card mx-auto w-full p-6 text-center sm:p-8">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-raised text-secondary"
        >
          <MapPinOff className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[2px] text-muted">
          {t('error.notFoundKicker')}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('error.notFoundTitle')}
        </h1>
        <p className="mx-auto mt-2 max-w-prose text-sm leading-relaxed text-secondary">
          {t('error.notFoundBody')}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href={homeHref} className="btn-primary text-sm">
            {t('error.notFoundBack')}
          </Link>
          <Link href="/contacto" className="btn-secondary text-sm">
            {t('nav.contact')}
          </Link>
        </div>
      </div>
    </main>
  );
}
