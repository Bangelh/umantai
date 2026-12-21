'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useI18n } from '@/components/i18n/I18nProvider';

interface Props {
  publicToken: string;
  /** Valor de `?pago=` con el que Mercado Pago devolvió al comprador. */
  returned: string | null;
}

/**
 * Botón "Pagar en línea" del pedido + vuelta desde Mercado Pago.
 *
 * El estado real del pedido lo manda el servidor: si Mercado Pago devuelve al
 * comprador con `?pago=exitoso`, la página se refresca sola unos segundos hasta
 * que el webhook confirma el pago.
 */
export function OrderOnlinePayment({ publicToken, returned }: Props) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirming = returned === 'exitoso';

  useEffect(() => {
    if (!confirming) return;
    const interval = window.setInterval(() => router.refresh(), 3000);
    // Hasta 5 minutos: el webhook suele confirmar en segundos, pero la página
    // se actualiza sola sin obligar al comprador a recargar.
    const stop = window.setTimeout(() => window.clearInterval(interval), 300_000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(stop);
    };
  }, [confirming, router]);

  const startCheckout = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(publicToken)}/checkout`, {
        method: 'POST',
        headers: { accept: 'application/json' },
      });
      const payload = (await response.json().catch(() => null)) as
        | { checkoutUrl?: string; error?: string }
        | null;
      if (!response.ok || typeof payload?.checkoutUrl !== 'string') {
        throw new Error(payload?.error ?? t('order.payOnlineError'));
      }
      window.location.assign(payload.checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('order.payOnlineError'));
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      {confirming && (
        <p
          role="status"
          className="mb-3 rounded-2xl border border-info/40 bg-info/10 p-4 text-sm text-info"
        >
          {t('order.payOnlineConfirming')}
        </p>
      )}
      {returned === 'fallido' && (
        <p
          role="alert"
          className="mb-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {t('order.payOnlineFailed')}
        </p>
      )}
      {returned === 'pendiente' && (
        <p
          role="status"
          className="mb-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning"
        >
          {t('order.payOnlinePending')}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {!confirming && (
        <button
          type="button"
          onClick={() => void startCheckout()}
          disabled={busy}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-body font-semibold text-background hover:opacity-90 disabled:opacity-60"
        >
          {busy && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
          {busy ? t('order.payOnlineRedirecting') : t('order.payOnlineCta')}
        </button>
      )}
    </div>
  );
}
