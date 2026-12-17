'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/components/i18n/I18nProvider';
import { formatDate, formatMoney } from '@/lib/format';
import type { StorePayoutBalance as StorePayoutBalanceData } from '@/lib/store-payouts';

interface Props {
  storeId: string;
  initialBalance: StorePayoutBalanceData;
}

/**
 * Saldo pendiente de la tienda y botón para pedir el depósito a UMANTAI.
 * El backend recalcula el saldo y valida owner/admin en cada solicitud.
 */
export function StorePayoutBalance({ storeId, initialBalance }: Props) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [balance, setBalance] = useState(initialBalance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestDeposit = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/merchant/stores/${storeId}/payouts/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = (await response.json().catch(() => null)) as
        | { balance?: StorePayoutBalanceData; error?: string }
        | null;
      if (!response.ok || !payload?.balance) {
        throw new Error(payload?.error ?? t('merchantPayouts.requestFailed'));
      }
      setBalance(payload.balance);
      toast.success(t('merchantPayouts.requested'));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('merchantPayouts.requestFailed'));
    } finally {
      setBusy(false);
    }
  };

  const openRequest = balance.openRequest;

  return (
    <section
      id="saldo"
      aria-labelledby="payout-balance-title"
      className="surface-card mt-8 scroll-mt-[9rem] p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-raised text-secondary"
        >
          <Wallet className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="payout-balance-title" className="text-body font-semibold text-primary">
                {t('merchantPayouts.title')}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-secondary">
                {t('merchantPayouts.body')}
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono text-2xl font-semibold tabular-nums">
                {formatMoney(balance.pendingCents, balance.currency || 'PEN', locale)}
              </div>
              <div className="text-xs text-tertiary">
                {t('merchantPayouts.orders', { count: balance.pendingCount })}
              </div>
            </div>
          </div>

          <div className="mt-4">
            {openRequest ? (
              <div className="flex items-start gap-2 rounded-xl border border-success/40 bg-success/10 p-3 text-sm text-success">
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium">
                    {t('merchantPayouts.requestedAt', {
                      date: formatDate(openRequest.createdAt, locale),
                    })}
                  </p>
                  <p className="mt-0.5 text-xs text-secondary">
                    {t('merchantPayouts.requestPendingHint')}
                  </p>
                </div>
              </div>
            ) : balance.pendingCents > 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void requestDeposit()}
                  className="btn-primary h-11 px-4 text-sm disabled:opacity-50"
                >
                  {busy ? t('merchantPayouts.requesting') : t('merchantPayouts.request')}
                </button>
                <span className="text-xs text-tertiary">{t('merchantPayouts.requestHint')}</span>
              </div>
            ) : (
              <p className="text-sm text-tertiary">{t('merchantPayouts.emptyHint')}</p>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
