import { getTranslator } from '@/lib/i18n/server';

/**
 * Carga del detalle de producto: imagen, nombre, precio y bloque de compra con
 * la misma disposición que la página real, para que el contenido no salte.
 */
export default async function ProductLoading() {
  const { t } = await getTranslator();

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6" aria-busy="true">
      <span className="sr-only" role="status">
        {t('store.loadingCatalog')}
      </span>

      <div className="h-4 w-32 animate-pulse rounded bg-surface-raised" />

      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div className="aspect-square w-full animate-pulse rounded-3xl bg-surface-raised" />

        <div className="space-y-4">
          <div className="h-3 w-1/4 animate-pulse rounded bg-surface-raised" />
          <div className="h-9 w-4/5 animate-pulse rounded-lg bg-surface-raised" />
          <div className="h-10 w-1/3 animate-pulse rounded-lg bg-surface-raised" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-surface-raised" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-surface-raised" />
          <div className="h-14 w-full animate-pulse rounded-xl bg-surface-raised" />
        </div>
      </div>
    </main>
  );
}
