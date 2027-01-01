'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useI18n } from '@/components/i18n/I18nProvider';

/**
 * Reembolso desde el panel del comerciante.
 *
 * Solo se muestra antes de que el pedido esté listo para recoger. El endpoint
 * vuelve a validar el estado: aunque alguien llame la API, un pedido listo o
 * entregado no se puede reembolsar por este camino.
 */
export function RefundOrderButton({
  storeId,
  orderId,
  orderNumber,
}: {
  storeId: string;
  orderId: string;
  orderNumber: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refund = async () => {
    if (busy) return;
    if (!window.confirm(t('merchant.refundActionConfirm', { number: orderNumber }))) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/merchant/stores/${storeId}/orders/${orderId}/refund`,
        { method: 'POST' },
      );
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) {
        throw new Error(payload?.error ?? t('merchant.refundActionFailed'));
      }
      toast.success(t('merchant.refundActionDone'));
      router.refresh();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : t('merchant.refundActionFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-5 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
      <h2 className="text-sm font-semibold text-destructive">{t('merchant.refundActionTitle')}</h2>
      <p className="mt-1 text-sm text-secondary">{t('merchant.refundActionBody')}</p>
      <button
        type="button"
        onClick={() => void refund()}
        disabled={busy}
        className="mt-3 min-h-12 w-full rounded-xl border border-destructive/50 bg-background px-5 text-sm font-semibold text-destructive disabled:opacity-40 sm:w-auto"
      >
        {busy ? t('merchant.refundActionBusy') : t('merchant.refundActionButton')}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
