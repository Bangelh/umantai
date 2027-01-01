/**
 * /compartir — recibe la captura que Android comparte a UMANTAI desde Yape/Plin.
 *
 * `/compartir/subir` guarda la imagen temporal y redirige acá con `?captura=`.
 * El comprador confirma el pedido (se completa solo si creó el pedido en este
 * mismo celular) y la captura se adjunta como comprobante.
 */

import type { Metadata } from 'next';
import { getTranslator } from '@/lib/i18n/server';
import { ShareProofForm } from './ShareProofForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Compartir captura de pago',
  description: 'Adjunta a tu pedido la captura de Yape o Plin que compartiste con UMANTAI.',
  robots: { index: false, follow: false },
};

function first(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0] ?? '';
  return '';
}

export default async function SharePage({
  searchParams,
}: {
  searchParams: Promise<{ captura?: string | string[]; error?: string | string[] }>;
}) {
  const { t } = await getTranslator();
  const params = await searchParams;
  const captureKey = first(params.captura).trim();
  const errorCode = first(params.error).trim();

  return (
    <main className="mx-auto max-w-2xl px-4 pb-12 pt-6 sm:px-6">
      <p className="text-[11px] font-semibold uppercase tracking-[2px] text-muted">
        {t('share.kicker')}
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
        {t('share.title')}
      </h1>
      <p className="mt-2 text-body text-secondary">{t('share.intro')}</p>

      <ShareProofForm shareKey={captureKey || null} errorCode={errorCode || null} />

      {!captureKey && (
        <section className="mt-6 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-body font-semibold text-primary">{t('share.stepsTitle')}</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-secondary">
            <li>{t('share.step1')}</li>
            <li>{t('share.step2')}</li>
            <li>{t('share.step3')}</li>
          </ol>
        </section>
      )}
    </main>
  );
}
