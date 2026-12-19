'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CreditCard, Store, TrendingUp, Wallet } from 'lucide-react';

import { AdminAccessScreen } from '@/components/admin/AdminAccessScreen';
import { useI18n } from '@/components/i18n/I18nProvider';
import { withAdminAuth } from '@/lib/adminAuth';
import { usePlatformAdminSession } from '@/lib/usePlatformAdminSession';
import { formatMoney } from '@/lib/format';
import { SUBSCRIPTION_STATUS_LABELS, type AdminSubscriptionRow } from '@/lib/billing';
import { AdminNav } from '../components/AdminNav';

/**
 * /admin/ganancias — dashboard de ingresos por suscripciones.
 *
 * Muestra cuántas y cuáles tiendas tienen plan de pago, el ingreso mensual
 * (MRR), el anual estimado y los movimientos registrados por mes.
 */

interface RevenueMonth {
  month: string;
  amountCents: number;
  count: number;
}

interface RevenueEvent {
  id: string;
  storeId: string;
  storeName: string;
  eventType: string;
  planCode: string | null;
  planName: string | null;
  amountCents: number;
  currency: string;
  createdAt: string;
}

interface RevenueOverview {
  monthly: RevenueMonth[];
  recent: RevenueEvent[];
}

interface Snapshot {
  subscriptions: AdminSubscriptionRow[];
  revenue: RevenueOverview;
  storesActive: number;
  storesPending: number;
}

async function requestSnapshot(): Promise<Snapshot> {
  const [subsResponse, revenueResponse, storesResponse] = await Promise.all([
    fetch('/api/admin/billing/subscriptions', withAdminAuth()),
    fetch('/api/admin/billing/revenue', withAdminAuth()),
    fetch('/api/admin/stores', withAdminAuth()),
  ]);
  if (!subsResponse.ok) throw new Error('subscriptions');

  const subsPayload = (await subsResponse.json().catch(() => null)) as
    | { subscriptions?: AdminSubscriptionRow[] }
    | null;
  const revenuePayload = revenueResponse.ok
    ? ((await revenueResponse.json().catch(() => null)) as
        | { monthly?: RevenueMonth[]; recent?: RevenueEvent[] }
        | null)
    : null;

  let storesActive = 0;
  let storesPending = 0;
  if (storesResponse.ok) {
    const payload = (await storesResponse.json().catch(() => null)) as
      | { stores?: Array<{ active: boolean }> }
      | null;
    const stores = payload?.stores ?? [];
    storesActive = stores.filter((store) => store.active).length;
    storesPending = stores.length - storesActive;
  }

  return {
    subscriptions: subsPayload?.subscriptions ?? [],
    revenue: {
      monthly: revenuePayload?.monthly ?? [],
      recent: revenuePayload?.recent ?? [],
    },
    storesActive,
    storesPending,
  };
}

function eventLabel(
  eventType: string,
  t: (key: 'adminEarnings.eventPlanChanged' | 'adminEarnings.eventRenewal' | 'adminEarnings.eventRecovered' | 'adminEarnings.eventOther') => string,
): string {
  if (eventType === 'plan_changed' || eventType === 'subscription_created') return t('adminEarnings.eventPlanChanged');
  if (eventType === 'renewal') return t('adminEarnings.eventRenewal');
  if (eventType === 'payment_recovered') return t('adminEarnings.eventRecovered');
  return t('adminEarnings.eventOther');
}

export default function AdminEarningsPage() {
  const { locale, t } = useI18n();
  const admin = usePlatformAdminSession();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const applySnapshot = useCallback((data: Snapshot) => {
    setSnapshot(data);
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError(false);
    try {
      applySnapshot(await requestSnapshot());
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    if (admin.status !== 'authenticated') return;
    let cancelled = false;
    void requestSnapshot()
      .then((data) => {
        if (cancelled) return;
        applySnapshot(data);
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [admin.status, applySnapshot]);

  if (admin.status !== 'authenticated') {
    return (
      <AdminAccessScreen
        title={t('adminEarnings.title')}
        status={admin.status}
        onActivate={admin.activate}
      />
    );
  }

  const subscriptions = snapshot?.subscriptions ?? [];
  const paid = subscriptions.filter((row) => row.status === 'active' && row.plan.code !== 'free');
  const mrrCents = paid.reduce((sum, row) => sum + row.plan.priceCents, 0);
  const avgCents = paid.length > 0 ? Math.round(mrrCents / paid.length) : 0;
  const monthly = snapshot?.revenue.monthly ?? [];
  const recent = snapshot?.revenue.recent ?? [];
  const maxMonthly = Math.max(1, ...monthly.map((row) => row.amountCents));

  const monthFormat = new Intl.DateTimeFormat(locale === 'es' ? 'es-PE' : 'en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const cards = [
    { label: t('adminEarnings.mrr'), value: formatMoney(mrrCents, 'PEN', locale), icon: TrendingUp },
    { label: t('adminEarnings.arr'), value: formatMoney(mrrCents * 12, 'PEN', locale), icon: Wallet },
    { label: t('adminEarnings.paidStores'), value: String(paid.length), icon: CreditCard },
    { label: t('adminEarnings.avgTicket'), value: formatMoney(avgCents, 'PEN', locale), icon: Store },
  ];

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[2px] text-muted">{t('adminEarnings.kicker')}</p>
          <h1 className="mt-1 text-title font-semibold tracking-tight">{t('adminEarnings.title')}</h1>
          <p className="mt-2 max-w-2xl text-body text-secondary">{t('adminEarnings.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/planes"
            className="btn-secondary inline-flex h-11 items-center px-4 text-sm"
          >
            {t('adminEarnings.openPlans')}
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            disabled={busy}
            className="btn-secondary h-11 px-4 text-sm disabled:opacity-50"
          >
            {t('adminEarnings.refresh')}
          </button>
        </div>
      </header>

      <div className="mt-4 overflow-x-auto">
        <AdminNav />
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[15px] text-destructive"
        >
          {t('adminEarnings.error')}
        </p>
      )}

      {!snapshot && !error ? (
        <p role="status" className="mt-6 text-body text-tertiary">
          {t('adminEarnings.loading')}
        </p>
      ) : (
        <>
          <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="rounded-2xl border border-border bg-surface p-4">
                  <Icon className="h-5 w-5 text-tertiary" aria-hidden="true" />
                  <p className="mt-2 text-xs uppercase tracking-wide text-muted">{card.label}</p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums sm:text-3xl">
                    {card.value}
                  </p>
                </div>
              );
            })}
          </section>

          <p className="mt-3 text-xs text-tertiary">{t('adminEarnings.note')}</p>

          <section className="mt-8 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-4">
              <p className="text-xs uppercase tracking-wide text-muted">{t('adminEarnings.activeStores')}</p>
              <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {snapshot?.storesActive ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4">
              <p className="text-xs uppercase tracking-wide text-muted">{t('adminEarnings.pendingStores')}</p>
              <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {snapshot?.storesPending ?? 0}
              </p>
            </div>
          </section>

          <section className="mt-8">
            <h2 className="text-lg font-semibold">{t('adminEarnings.monthlyTitle')}</h2>
            {monthly.length === 0 ? (
              <p className="mt-2 rounded-2xl border border-border bg-surface p-4 text-sm text-tertiary">
                {t('adminEarnings.monthlyEmpty')}
              </p>
            ) : (
              <ul className="mt-2 space-y-2 rounded-2xl border border-border bg-surface p-4">
                {monthly.map((row) => {
                  const width = Math.max(4, Math.round((row.amountCents / maxMonthly) * 100));
                  return (
                    <li key={row.month} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
                      <span className="capitalize text-secondary">
                        {monthFormat.format(new Date(`${row.month}-01T00:00:00Z`))}
                      </span>
                      <span className="h-2.5 overflow-hidden rounded-full bg-surface-raised">
                        <span className="block h-full rounded-full bg-brand" style={{ width: `${width}%` }} />
                      </span>
                      <span className="text-right font-mono tabular-nums">
                        {formatMoney(row.amountCents, 'PEN', locale)}
                        <span className="ml-2 text-xs text-tertiary">
                          {t('adminEarnings.monthEvents', { count: row.count })}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">{t('adminEarnings.paidTitle')}</h2>
              <Link href="/admin/tiendas" className="text-sm font-medium text-brand">
                {t('adminEarnings.openStores')}
              </Link>
            </div>
            {paid.length === 0 ? (
              <p className="mt-2 rounded-2xl border border-border bg-surface p-4 text-sm text-tertiary">
                {t('adminEarnings.paidEmpty')}
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-2xl border border-border bg-surface">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-tertiary">
                    <tr className="border-b border-border">
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.store')}</th>
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.plan')}</th>
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.status')}</th>
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.nextRenewal')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {paid.map((row) => (
                      <tr key={row.storeId}>
                        <td className="px-4 py-3">
                          <div className="font-medium">{row.storeName}</div>
                          <div className="text-xs text-tertiary">/{row.storeSlug}</div>
                        </td>
                        <td className="px-4 py-3">
                          {row.plan.name} · {formatMoney(row.plan.priceCents, row.plan.currency, locale)}
                        </td>
                        <td className="px-4 py-3 text-secondary">
                          {SUBSCRIPTION_STATUS_LABELS[row.status] ?? row.status}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-tertiary">
                          {row.currentPeriodEnd ? row.currentPeriodEnd.slice(0, 10) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-8">
            <h2 className="text-lg font-semibold">{t('adminEarnings.recentTitle')}</h2>
            {recent.length === 0 ? (
              <p className="mt-2 rounded-2xl border border-border bg-surface p-4 text-sm text-tertiary">
                {t('adminEarnings.recentEmpty')}
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-2xl border border-border bg-surface">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-tertiary">
                    <tr className="border-b border-border">
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.date')}</th>
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.store')}</th>
                      <th className="px-4 py-2 font-medium">{t('adminEarnings.event')}</th>
                      <th className="px-4 py-2 text-right font-medium">{t('adminEarnings.amount')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {recent.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-2.5 font-mono text-xs text-tertiary">
                          {row.createdAt.slice(0, 10)}
                        </td>
                        <td className="px-4 py-2.5">{row.storeName}</td>
                        <td className="px-4 py-2.5 text-secondary">
                          {eventLabel(row.eventType, t)}
                          {row.planName ? ` · ${row.planName}` : ''}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatMoney(row.amountCents, row.currency, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
