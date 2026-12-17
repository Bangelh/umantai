'use client';

import { useCallback, useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';

import { AdminAccessScreen } from '@/components/admin/AdminAccessScreen';
import { useI18n } from '@/components/i18n/I18nProvider';
import { withAdminAuth } from '@/lib/adminAuth';
import { usePlatformAdminSession } from '@/lib/usePlatformAdminSession';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import {
  PAYOUT_METHODS,
  PAYOUT_METHOD_LABEL_KEYS,
  sumPayoutOrdersCents,
  type PayoutMethod,
  type PendingStorePayout,
  type StorePayoutRecord,
  type StorePayoutRequest,
  type StorePayoutsOverview,
} from '@/lib/store-payouts';
import { AdminNav } from '../components/AdminNav';

/**
 * /admin/pagos — control de pagos de UMANTAI a las tiendas.
 *
 * El dinero de los pedidos pagados en línea entra a la cuenta de Mercado Pago
 * de UMANTAI. Aquí se ve cuánto le toca a cada tienda (total de sus pedidos
 * pagados en línea, sin pagar todavía) y se marca lo que UMANTAI ya le pagó
 * por Yape, Plin o transferencia. El pago real se hace fuera de la app.
 */

interface StoreFormState {
  method: PayoutMethod;
  reference: string;
  note: string;
}

const EMPTY_FORM: StoreFormState = { method: 'yape', reference: '', note: '' };

async function requestOverview(): Promise<StorePayoutsOverview> {
  const response = await fetch('/api/admin/payouts', withAdminAuth());
  const payload = (await response.json().catch(() => null)) as
    | (StorePayoutsOverview & { error?: string })
    | null;
  if (!response.ok || !payload) throw new Error(payload?.error ?? 'load_failed');
  return payload;
}

export default function AdminPayoutsPage() {
  const { locale, t } = useI18n();
  const admin = usePlatformAdminSession();
  const [overview, setOverview] = useState<StorePayoutsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [forms, setForms] = useState<Record<string, StoreFormState>>({});

  const applyOverview = useCallback((data: StorePayoutsOverview) => {
    setOverview(data);
    setSelected(
      Object.fromEntries(
        data.stores.map((store) => [store.storeId, store.orders.map((order) => order.orderId)]),
      ),
    );
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      applyOverview(await requestOverview());
    } catch (err) {
      setError(
        err instanceof Error && err.message !== 'load_failed'
          ? err.message
          : t('adminPayouts.loadFailed'),
      );
    } finally {
      setBusy(false);
    }
  }, [applyOverview, t]);

  useEffect(() => {
    if (admin.status !== 'authenticated') return;
    let cancelled = false;
    void requestOverview()
      .then((data) => {
        if (!cancelled) applyOverview(data);
      })
      .catch(() => {
        if (!cancelled) setError(t('adminPayouts.loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [admin.status, applyOverview, t]);

  const updateForm = (storeId: string, patch: Partial<StoreFormState>) => {
    setForms((current) => ({
      ...current,
      [storeId]: { ...(current[storeId] ?? EMPTY_FORM), ...patch },
    }));
  };

  const toggleOrder = (storeId: string, orderId: string) => {
    setSelected((current) => {
      const orderIds = current[storeId] ?? [];
      return {
        ...current,
        [storeId]: orderIds.includes(orderId)
          ? orderIds.filter((id) => id !== orderId)
          : [...orderIds, orderId],
      };
    });
  };

  const toggleAll = (store: PendingStorePayout) => {
    setSelected((current) => {
      const all = store.orders.map((order) => order.orderId);
      const currentIds = current[store.storeId] ?? [];
      return { ...current, [store.storeId]: currentIds.length === all.length ? [] : all };
    });
  };

  const registerPayout = async (store: PendingStorePayout) => {
    const chosenIds = selected[store.storeId] ?? [];
    const chosenOrders = store.orders.filter((order) => chosenIds.includes(order.orderId));
    if (chosenOrders.length === 0) return;
    const form = forms[store.storeId] ?? EMPTY_FORM;
    const amountCents = sumPayoutOrdersCents(chosenOrders);
    const confirmed = window.confirm(
      t('adminPayouts.confirm', {
        store: store.storeName,
        amount: formatMoney(amountCents, 'PEN', locale),
        count: chosenOrders.length,
      }),
    );
    if (!confirmed) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        '/api/admin/payouts',
        withAdminAuth({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeId: store.storeId,
            orderIds: chosenOrders.map((order) => order.orderId),
            method: form.method,
            reference: form.reference,
            note: form.note,
          }),
        }),
      );
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) throw new Error(payload?.error ?? t('adminPayouts.operationFailed'));
      setForms((current) => ({ ...current, [store.storeId]: { ...EMPTY_FORM } }));
      setNotice(t('adminPayouts.paid'));
      applyOverview(await requestOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPayouts.operationFailed'));
    } finally {
      setBusy(false);
    }
  };

  const dismissRequest = async (request: StorePayoutRequest) => {
    if (!window.confirm(t('adminPayouts.requestDismissConfirm', { store: request.storeName }))) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/admin/payouts/requests/${request.id}`,
        withAdminAuth({ method: 'DELETE' }),
      );
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) throw new Error(payload?.error ?? t('adminPayouts.operationFailed'));
      setNotice(t('adminPayouts.requestDismissed'));
      applyOverview(await requestOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPayouts.operationFailed'));
    } finally {
      setBusy(false);
    }
  };

  const undoPayout = async (payout: StorePayoutRecord) => {
    if (!window.confirm(t('adminPayouts.undoConfirm'))) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/admin/payouts/${payout.id}`,
        withAdminAuth({ method: 'DELETE' }),
      );
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) throw new Error(payload?.error ?? t('adminPayouts.operationFailed'));
      setNotice(t('adminPayouts.undone'));
      applyOverview(await requestOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPayouts.operationFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (admin.status !== 'authenticated') {
    return (
      <AdminAccessScreen
        title={t('adminPayouts.title')}
        status={admin.status}
        onActivate={admin.activate}
      />
    );
  }

  const stores = overview?.stores ?? [];
  const payouts = overview?.payouts ?? [];
  const requests = overview?.requests ?? [];

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[2px] text-muted">{t('adminPayouts.kicker')}</p>
          <h1 className="mt-1 text-title font-semibold tracking-tight">{t('adminPayouts.title')}</h1>
          <p className="mt-2 max-w-2xl text-body text-secondary">{t('adminPayouts.subtitle')}</p>
          <p className="mt-1 max-w-2xl text-xs text-tertiary">{t('adminPayouts.hint')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={busy}
            className="btn-secondary h-11 px-4 text-sm disabled:opacity-50"
          >
            {t('adminPayouts.refresh')}
          </button>
          <button
            type="button"
            onClick={() => void admin.signOut()}
            className="h-11 rounded-xl border border-border px-3 text-sm text-tertiary"
          >
            {t('admin.signOut')}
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
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 text-[15px] text-success">
          {notice}
        </p>
      )}

      {!overview && !error && (
        <p role="status" className="mt-6 text-body text-tertiary">
          {t('adminPayouts.loading')}
        </p>
      )}

      {overview && (
        <>
          <section
            aria-label={t('adminPayouts.summary')}
            className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-4"
          >
            <div className="rounded-2xl border border-brand/40 bg-brand/5 p-4">
              <div className="text-xs uppercase tracking-wide text-muted">
                {t('adminPayouts.pendingTotal')}
              </div>
              <div className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {formatMoney(overview.totals.pendingCents, 'PEN', locale)}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="text-xs uppercase tracking-wide text-muted">
                {t('adminPayouts.paidOutTotal')}
              </div>
              <div className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {formatMoney(overview.totals.paidOutCents, 'PEN', locale)}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="text-xs uppercase tracking-wide text-muted">
                {t('adminPayouts.storesWithPending')}
              </div>
              <div className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {stores.length}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="text-xs uppercase tracking-wide text-muted">
                {t('adminPayouts.pendingRequests')}
              </div>
              <div className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {requests.length}
              </div>
            </div>
          </section>

          <section className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[2px] text-secondary">
              {t('adminPayouts.requestsTitle')}
            </h2>
            {requests.length === 0 ? (
              <p className="mt-3 text-sm text-tertiary">{t('adminPayouts.requestsEmpty')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {requests.map((request) => {
                  const pendingStore = stores.find((store) => store.storeId === request.storeId);
                  return (
                    <li
                      key={request.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/5 p-4"
                    >
                      <div className="min-w-0">
                        <h3 className="text-body font-semibold">{request.storeName}</h3>
                        <p className="text-xs text-tertiary">/{request.storeSlug}</p>
                        <p className="mt-1 text-sm text-secondary">
                          {t('adminPayouts.requestRequestedAt', {
                            date: formatDateTime(request.createdAt, locale),
                          })}
                        </p>
                        <p className="mt-0.5 text-xs text-tertiary">
                          {t('adminPayouts.requestStorePending', {
                            amount: formatMoney(
                              pendingStore?.pendingCents ?? request.amountCents,
                              request.currency,
                              locale,
                            ),
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-lg font-semibold tabular-nums">
                          {formatMoney(request.amountCents, request.currency, locale)}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void dismissRequest(request)}
                          className="h-9 rounded-lg border border-border px-3 text-xs disabled:opacity-40"
                        >
                          {t('adminPayouts.requestDismiss')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[2px] text-secondary">
              {t('adminPayouts.pendingTitle')}
            </h2>
            {stores.length === 0 ? (
              <p className="mt-3 flex items-center gap-2 rounded-2xl border border-border bg-surface p-4 text-sm text-tertiary">
                <Wallet className="h-4 w-4" aria-hidden="true" />
                {t('adminPayouts.emptyPending')}
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {stores.map((store) => {
                  const chosen = selected[store.storeId] ?? [];
                  const chosenOrders = store.orders.filter((order) =>
                    chosen.includes(order.orderId),
                  );
                  const chosenTotal = sumPayoutOrdersCents(chosenOrders);
                  const form = forms[store.storeId] ?? EMPTY_FORM;
                  const allSelected =
                    store.orders.length > 0 && chosen.length === store.orders.length;
                  return (
                    <li key={store.storeId} className="rounded-2xl border border-border bg-surface p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-body-lg font-semibold">{store.storeName}</h3>
                            {requests.some((request) => request.storeId === store.storeId) && (
                              <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
                                {t('adminPayouts.requestedBadge')}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-tertiary">/{store.storeSlug}</p>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-2xl font-semibold tabular-nums">
                            {formatMoney(store.pendingCents, 'PEN', locale)}
                          </div>
                          <div className="text-xs text-tertiary">
                            {t('adminPayouts.countPending', { count: store.pendingCount })}
                          </div>
                        </div>
                      </div>

                      <ul className="mt-2 divide-y divide-border">
                        <li className="flex items-center gap-2 py-1.5 text-xs text-tertiary">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={() => toggleAll(store)}
                            aria-label={t('adminPayouts.selectAll')}
                            className="h-4 w-4"
                          />
                          <span>{t('adminPayouts.selectAll')}</span>
                        </li>
                        {store.orders.map((order) => (
                          <li
                            key={order.orderId}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                          >
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={chosen.includes(order.orderId)}
                                onChange={() => toggleOrder(store.storeId, order.orderId)}
                                className="h-4 w-4"
                              />
                              <span className="font-mono">{order.orderNumber}</span>
                            </label>
                            <span className="text-xs text-tertiary">
                              {formatDate(order.createdAt, locale)}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatMoney(order.totalCents, order.currency, locale)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-3 grid gap-2 rounded-xl border border-border bg-background/40 p-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label className="flex flex-col gap-1 text-xs text-secondary">
                          {t('adminPayouts.method')}
                          <select
                            value={form.method}
                            onChange={(event) =>
                              updateForm(store.storeId, {
                                method: event.target.value as PayoutMethod,
                              })
                            }
                            className="h-9 rounded-lg border border-border bg-surface px-2 text-sm"
                          >
                            {PAYOUT_METHODS.map((method) => (
                              <option key={method} value={method}>
                                {t(PAYOUT_METHOD_LABEL_KEYS[method])}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-secondary">
                          {t('adminPayouts.reference')}
                          <input
                            value={form.reference}
                            onChange={(event) =>
                              updateForm(store.storeId, { reference: event.target.value })
                            }
                            placeholder={t('adminPayouts.referencePlaceholder')}
                            maxLength={120}
                            className="h-9 rounded-lg border border-border bg-surface px-2 text-sm"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-secondary sm:col-span-2 lg:col-span-1">
                          {t('adminPayouts.note')}
                          <input
                            value={form.note}
                            onChange={(event) =>
                              updateForm(store.storeId, { note: event.target.value })
                            }
                            placeholder={t('adminPayouts.notePlaceholder')}
                            maxLength={280}
                            className="h-9 rounded-lg border border-border bg-surface px-2 text-sm"
                          />
                        </label>
                        <div className="flex flex-col justify-end gap-1">
                          <span className="text-xs text-tertiary">
                            {t('adminPayouts.selectedTotal', {
                              amount: formatMoney(chosenTotal, 'PEN', locale),
                            })}
                          </span>
                          <button
                            type="button"
                            disabled={busy || chosenOrders.length === 0}
                            onClick={() => void registerPayout(store)}
                            className="h-9 rounded-lg bg-brand px-3 text-sm font-semibold text-background disabled:opacity-40"
                          >
                            {busy ? t('adminPayouts.markPaidBusy') : t('adminPayouts.markPaid')}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[2px] text-secondary">
              {t('adminPayouts.historyTitle')}
            </h2>
            {payouts.length === 0 ? (
              <p className="mt-3 text-sm text-tertiary">{t('adminPayouts.emptyHistory')}</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-[15px]">
                  <thead className="text-muted">
                    <tr className="border-b border-border">
                      <th className="py-2 font-medium">{t('adminPayouts.date')}</th>
                      <th className="py-2 font-medium">{t('adminPayouts.store')}</th>
                      <th className="py-2 font-medium">{t('adminPayouts.amount')}</th>
                      <th className="py-2 font-medium">{t('adminPayouts.method')}</th>
                      <th className="py-2 font-medium">{t('adminPayouts.referenceOrNote')}</th>
                      <th className="py-2 font-medium">{t('adminPayouts.orders')}</th>
                      <th className="py-2 font-medium">{t('adminPayouts.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {payouts.map((payout) => (
                      <tr key={payout.id} className="align-top">
                        <td className="py-2.5 font-mono text-xs text-tertiary">
                          {formatDateTime(payout.paidAt, locale)}
                        </td>
                        <td className="py-2.5">
                          <div className="font-medium">{payout.storeName}</div>
                          <div className="text-xs text-tertiary">/{payout.storeSlug}</div>
                        </td>
                        <td className="py-2.5 font-mono tabular-nums">
                          {formatMoney(payout.amountCents, payout.currency, locale)}
                        </td>
                        <td className="py-2.5">{t(PAYOUT_METHOD_LABEL_KEYS[payout.method])}</td>
                        <td className="py-2.5 text-sm text-secondary">
                          {[payout.reference, payout.note].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 text-xs text-tertiary">
                          <div>{t('adminPayouts.countPending', { count: payout.orderCount })}</div>
                          <div className="font-mono">{payout.orderNumbers.join(', ')}</div>
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void undoPayout(payout)}
                            className="h-8 rounded-lg border border-border px-2 text-xs disabled:opacity-40"
                          >
                            {t('adminPayouts.undo')}
                          </button>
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
