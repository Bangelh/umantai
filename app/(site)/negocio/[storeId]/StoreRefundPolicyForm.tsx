'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { useI18n } from '@/components/i18n/I18nProvider';

const MAX_REFUND_POLICY = 600;

/**
 * Política de reembolso de la tienda.
 *
 * Se guarda como texto libre en `stores.metadata.refundPolicy` y se muestra en
 * la vitrina y en el pedido del comprador. El reembolso desde el panel solo se
 * permite antes de que el pedido esté listo para recoger.
 */
export function StoreRefundPolicyForm({
  storeId,
  initialPolicy,
}: {
  storeId: string;
  initialPolicy: string | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [policy, setPolicy] = useState(initialPolicy ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/merchant/stores/${storeId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refundPolicy: policy.trim() || null }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) throw new Error(payload?.error ?? t('merchant.refundPolicyInvalid'));
      toast.success(t('merchant.refundPolicySaved'));
      router.refresh();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : t('merchant.refundPolicyInvalid'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div>
        <label htmlFor="store-refund-policy" className="field-label">
          {t('merchant.refundPolicyLabel')}
        </label>
        <textarea
          id="store-refund-policy"
          value={policy}
          onChange={(event) => setPolicy(event.target.value)}
          placeholder={t('merchant.refundPolicyPlaceholder')}
          rows={4}
          maxLength={MAX_REFUND_POLICY}
          className="min-h-28 w-full resize-y rounded-xl border border-border-strong bg-background px-3 py-2 text-body text-primary placeholder:text-muted focus:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        <p className="mt-1 text-[11px] text-muted tabular-nums">
          {policy.length}/{MAX_REFUND_POLICY}
        </p>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary w-full text-sm sm:w-auto">
        {busy ? t('merchant.refundPolicySaving') : t('merchant.refundPolicySave')}
      </button>
    </form>
  );
}
