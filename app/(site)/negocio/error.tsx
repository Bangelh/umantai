'use client';

/**
 * Error del listado de tiendas del comerciante.
 *
 * El panel de una tienda ya tenía su frontera; la lista no: un fallo al leer las
 * tiendas caía en el error global (sin tema y sin volver al panel). Este aviso
 * usa la misma superficie que el resto del panel y mantiene al comerciante
 * dentro del rediseño cuando entró por `/rediseno`.
 */

import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { useI18n } from '@/components/i18n/I18nProvider';
import { useRedisenoPath } from '@/components/rediseno/useRedisenoPath';

export default function MerchantHomeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();
  const { keep } = useRedisenoPath();

  useEffect(() => {
    console.error('[merchant] no se pudo cargar la lista de tiendas', error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-5xl items-center px-4 py-12 sm:px-6">
      <div className="surface-card mx-auto w-full max-w-lg p-6 text-center sm:p-8">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10 text-destructive"
        >
          <AlertTriangle className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">{t('merchant.errorTitle')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-secondary">{t('merchant.errorBody')}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reset} className="btn-primary text-sm">
            {t('merchant.retry')}
          </button>
          <Link
            href={keep('/negocio')}
            className="inline-flex h-10 items-center rounded-xl border border-border-strong px-4 text-sm font-medium hover:bg-surface-raised"
          >
            {t('merchant.breadcrumb')}
          </Link>
        </div>
      </div>
    </main>
  );
}
