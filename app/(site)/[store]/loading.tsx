import { getTranslator } from '@/lib/i18n/server';

/**
 * Carga de la vitrina.
 *
 * Sustituye la pantalla en blanco por un esqueleto con la misma estructura del
 * catálogo (cabecera, buscador, filtros y tarjetas): el ojo ya sabe dónde va a
 * estar cada cosa cuando llegan los datos, en vez de ver un spinner genérico.
 */
export default async function StoreLoading() {
  const { t } = await getTranslator();

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6" aria-busy="true">
      <span className="sr-only" role="status">
        {t('store.loadingCatalog')}
      </span>

      <div className="h-8 w-40 animate-pulse rounded-lg bg-surface-raised" />

      <div className="mt-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <div className="h-16 w-16 shrink-0 animate-pulse rounded-2xl bg-surface-raised sm:h-20 sm:w-20" />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="h-7 w-2/3 animate-pulse rounded-lg bg-surface-raised" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-surface-raised" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-surface-raised" />
          </div>
        </div>
      </div>

      <div className="mt-5 h-12 w-full animate-pulse rounded-xl bg-surface-raised" />

      <div className="mt-4 flex gap-2 overflow-hidden">
        {[72, 96, 84, 110].map((width) => (
          <div
            key={width}
            className="h-10 shrink-0 animate-pulse rounded-full bg-surface-raised"
            style={{ width }}
          />
        ))}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex gap-3 rounded-2xl border border-border bg-surface p-3 sm:block sm:p-0"
          >
            <div className="h-24 w-24 shrink-0 animate-pulse rounded-xl bg-surface-raised sm:h-40 sm:w-full sm:rounded-t-2xl sm:rounded-b-none" />
            <div className="min-w-0 flex-1 space-y-2 sm:p-4">
              <div className="h-3 w-1/3 animate-pulse rounded bg-surface-raised" />
              <div className="h-5 w-4/5 animate-pulse rounded bg-surface-raised" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-surface-raised" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
