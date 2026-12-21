'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

/**
 * Pantalla del kiosco de pedidos del dueño.
 *
 * Pensada para usarse desde el celular y para una persona con poca práctica
 * técnica: textos cortos, botones grandes y solo lo que hay que hacer ahora.
 * No muestra el PIN del cliente; el dueño lo recibe dictado al entregar.
 */

const POLL_INTERVAL_MS = 10_000;

interface KioskOrder {
  orderId: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  paymentProofUrl: string | null;
  paymentProofStatus: string | null;
  buyerName: string | null;
  contactEmail: string;
  contactPhone: string | null;
  itemCount: number;
  itemSummary: string | null;
  total: number;
  currency: string;
  createdAt: string;
  readyAt: string | null;
  reservationExpiresAt: string | null;
  reservationReleased: boolean;
}

interface QueuePayload {
  ok?: boolean;
  payments?: KioskOrder[];
  preparing?: KioskOrder[];
  ready?: KioskOrder[];
  generatedAt?: string;
  error?: string;
}

interface Notice {
  ok: boolean;
  message: string;
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(amount);
  } catch {
    return `S/ ${amount.toFixed(2)}`;
  }
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Lima',
  }).format(date);
}

function paymentMethodLabel(method: string | null, paymentStatus: string | null): string {
  if (paymentStatus === 'paid') {
    return method === 'cash' ? 'Pagado en efectivo' : 'Pagado en línea';
  }
  switch (method) {
    case 'cash':
      return 'Efectivo al retirar';
    case 'yape':
      return 'Yape';
    case 'plin':
      return 'Plin';
    case 'bank':
      return 'Transferencia';
    case 'mercadopago':
      return 'Mercado Pago';
    default:
      return 'Pago por revisar';
  }
}

function buyerLabel(order: KioskOrder): string {
  return order.buyerName || order.contactPhone || order.contactEmail || 'Cliente';
}

export function StoreKiosk({
  storeId,
  storeName,
  panelHref,
}: {
  storeId: string;
  storeName: string;
  panelHref: string;
}) {
  const [queue, setQueue] = useState<{
    payments: KioskOrder[];
    preparing: KioskOrder[];
    ready: KioskOrder[];
  }>({ payments: [], preparing: [], ready: [] });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [orderNumber, setOrderNumber] = useState('');
  const [pin, setPin] = useState('');

  const loadQueue = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/merchant/stores/${storeId}/kiosco/queue`,
        { cache: 'no-store', credentials: 'same-origin' },
      );
      const payload = (await response.json().catch(() => null)) as QueuePayload | null;

      if (response.status === 401) {
        setError('Tu sesión venció. Vuelve a iniciar sesión para ver tus pedidos.');
        return;
      }
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? 'No pudimos cargar los pedidos. Revisa tu conexión.');
        return;
      }

      setQueue({
        payments: payload.payments ?? [],
        preparing: payload.preparing ?? [],
        ready: payload.ready ?? [],
      });
      setUpdatedAt(payload.generatedAt ?? new Date().toISOString());
      setError(null);
    } catch {
      setError('No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    // La primera carga se agenda fuera del cuerpo del efecto para no encadenar
    // renders; el temporizador y la pestaña visible mantienen la cola al día.
    const initial = window.setTimeout(() => {
      void loadQueue();
    }, 0);
    const timer = setInterval(() => {
      void loadQueue();
    }, POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadQueue();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadQueue]);

  const runAction = async (
    key: string,
    request: () => Promise<Response>,
    successMessage: string,
    fallbackError: string,
  ) => {
    setBusyKey(key);
    setNotice(null);
    try {
      const response = await request();
      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (response.status === 401) {
        setNotice({ ok: false, message: 'Tu sesión venció. Vuelve a iniciar sesión.' });
        return;
      }
      if (!response.ok || payload?.ok === false) {
        setNotice({ ok: false, message: payload?.error ?? fallbackError });
        return;
      }
      setNotice({ ok: true, message: successMessage });
      await loadQueue();
    } catch {
      setNotice({ ok: false, message: 'No hubo respuesta del servidor. Intenta de nuevo.' });
    } finally {
      setBusyKey(null);
    }
  };

  const reviewPayment = (order: KioskOrder, action: 'approve' | 'reject') => {
    if (action === 'reject') {
      const ok = window.confirm(
        `¿Rechazar el pago del pedido ${order.orderNumber}? El pedido se cancelará y el stock volverá a la tienda.`,
      );
      if (!ok) return;
    }
    const key = `${action}-${order.orderId}`;
    void runAction(
      key,
      () =>
        fetch(`/api/merchant/stores/${storeId}/orders/${order.orderId}/payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action }),
        }),
      action === 'approve'
        ? `Pago del pedido ${order.orderNumber} confirmado. Ya puedes prepararlo.`
        : `Pedido ${order.orderNumber} rechazado y cancelado.`,
      'No se pudo procesar el pago.',
    );
  };

  const markReady = (order: KioskOrder) => {
    setNotice(null);
    void runAction(
      `ready-${order.orderId}`,
      () =>
        fetch(`/api/merchant/stores/${storeId}/orders/${order.orderId}/ready`, {
          method: 'POST',
          credentials: 'same-origin',
        }),
      `Pedido ${order.orderNumber} listo para recoger. El cliente ya puede venir con su PIN.`,
      'No se pudo marcar el pedido como listo.',
    );
  };

  const deliverOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    const number = orderNumber.trim().toUpperCase();
    if (!number) {
      setNotice({ ok: false, message: 'Escribe el número de pedido.' });
      return;
    }
    if (!/^[0-9]{6}$/.test(pin)) {
      setNotice({ ok: false, message: 'El PIN son 6 números.' });
      return;
    }
    setBusyKey('deliver');
    setNotice(null);
    try {
      const response = await fetch(`/api/merchant/stores/${storeId}/kiosco/pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ orderNumber: number, code: pin }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; orderNumber?: string }
        | null;
      if (response.status === 401) {
        setNotice({ ok: false, message: 'Tu sesión venció. Vuelve a iniciar sesión.' });
        return;
      }
      if (!response.ok || payload?.ok === false) {
        setNotice({ ok: false, message: payload?.error ?? 'No se pudo entregar el pedido.' });
        return;
      }
      setNotice({
        ok: true,
        message: `Pedido ${payload?.orderNumber ?? number} entregado. El stock ya se descontó.`,
      });
      setOrderNumber('');
      setPin('');
      await loadQueue();
    } catch {
      setNotice({ ok: false, message: 'No hubo respuesta del servidor. No entregues todavía y reintenta.' });
    } finally {
      setBusyKey(null);
    }
  };

  const totalPending = queue.payments.length + queue.preparing.length + queue.ready.length;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={panelHref}
          className="inline-flex min-h-11 items-center text-sm font-medium text-secondary underline-offset-4 hover:text-primary hover:underline"
        >
          ← Volver a mi tienda
        </Link>
        <button
          type="button"
          onClick={() => void loadQueue()}
          className="inline-flex min-h-11 items-center rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-surface-raised"
        >
          Actualizar
        </button>
      </div>

      <header className="mt-3 border-b border-border pb-4">
        <p className="text-[11px] font-semibold uppercase tracking-[2px] text-muted">
          Kiosco de pedidos
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{storeName}</h1>
        <p className="mt-1 text-sm text-tertiary">
          Solo salen los pedidos que necesitan algo de ti. Última actualización:{' '}
          {formatTime(updatedAt)}.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning"
        >
          {error}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className={`mt-4 rounded-2xl border p-4 text-base font-medium ${
            notice.ok
              ? 'border-success/40 bg-success/10 text-success'
              : 'border-destructive/40 bg-destructive/10 text-destructive'
          }`}
        >
          {notice.message}
        </p>
      )}

      {!loading && !error && totalPending === 0 && (
        <div className="mt-6 rounded-2xl border border-border bg-surface p-6 text-center">
          <p className="text-lg font-semibold text-primary">Todo al día</p>
          <p className="mt-1 text-sm text-secondary">
            No hay pagos por revisar, pedidos por preparar ni pedidos esperando entrega.
          </p>
        </div>
      )}

      {queue.payments.length > 0 && (
        <section aria-label="Pagos por revisar" className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-[2px] text-secondary">
            Pagos por revisar ({queue.payments.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {queue.payments.map((order) => {
              const isCash = order.paymentMethod === 'cash';
              return (
                <li
                  key={order.orderId}
                  className="rounded-2xl border border-warning/40 bg-surface p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-mono text-lg font-semibold tabular-nums text-primary">
                      {order.orderNumber}
                    </span>
                    <span className="font-mono text-lg font-semibold tabular-nums text-primary">
                      {formatMoney(order.total, order.currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-secondary">
                    {buyerLabel(order)} · {paymentMethodLabel(order.paymentMethod, order.paymentStatus)}
                  </p>
                  {order.itemSummary && (
                    <p className="mt-1 text-sm text-tertiary">{order.itemSummary}</p>
                  )}

                  {isCash ? (
                    <p className="mt-3 rounded-xl bg-info/10 p-3 text-sm text-secondary">
                      El cliente pagará en efectivo al retirar. Acepta el pedido antes de
                      prepararlo.
                    </p>
                  ) : order.paymentProofUrl ? (
                    <div className="mt-3">
                      <p className="text-sm text-secondary">
                        El cliente subió un comprobante. Míralo y confirma si el pago llegó.
                      </p>
                      <a
                        href={order.paymentProofUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 block overflow-hidden rounded-xl border border-border bg-background"
                      >
                        <Image
                          src={order.paymentProofUrl}
                          alt={`Comprobante del pedido ${order.orderNumber}`}
                          width={640}
                          height={480}
                          unoptimized
                          className="max-h-72 w-full object-contain"
                        />
                        <span className="block border-t border-border px-3 py-2 text-center text-sm font-medium text-brand">
                          Ver comprobante más grande
                        </span>
                      </a>
                    </div>
                  ) : null}

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => reviewPayment(order, 'approve')}
                      disabled={busyKey !== null}
                      className="min-h-13 rounded-xl bg-brand px-4 text-base font-semibold text-background disabled:opacity-40"
                    >
                      {busyKey === `approve-${order.orderId}`
                        ? 'Confirmando…'
                        : isCash
                          ? 'Aceptar efectivo'
                          : 'Confirmar pago'}
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewPayment(order, 'reject')}
                      disabled={busyKey !== null}
                      className="min-h-13 rounded-xl border border-destructive/50 px-4 text-base font-semibold text-destructive disabled:opacity-40"
                    >
                      {busyKey === `reject-${order.orderId}`
                        ? 'Rechazando…'
                        : isCash
                          ? 'No aceptar'
                          : 'Rechazar pago'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {queue.preparing.length > 0 && (
        <section aria-label="Pedidos por preparar" className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-[2px] text-secondary">
            Por preparar ({queue.preparing.length})
          </h2>
          <ul className="mt-3 space-y-3">
            {queue.preparing.map((order) => (
              <li key={order.orderId} className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono text-lg font-semibold tabular-nums text-primary">
                    {order.orderNumber}
                  </span>
                  <span className="font-mono text-lg font-semibold tabular-nums text-primary">
                    {formatMoney(order.total, order.currency)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-secondary">
                  {buyerLabel(order)} · {paymentMethodLabel(order.paymentMethod, order.paymentStatus)}
                </p>
                {order.itemSummary && (
                  <p className="mt-1 text-sm text-tertiary">{order.itemSummary}</p>
                )}
                <button
                  type="button"
                  onClick={() => markReady(order)}
                  disabled={busyKey !== null}
                  className="mt-4 min-h-13 w-full rounded-xl bg-brand px-4 text-base font-semibold text-background disabled:opacity-40"
                >
                  {busyKey === `ready-${order.orderId}`
                    ? 'Marcando…'
                    : 'Marcar listo para recoger'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-label="Entregar pedido"
        className="mt-8 rounded-2xl border border-border-strong bg-surface-raised p-4"
      >
        <h2 className="text-lg font-semibold text-primary">Entregar pedido con PIN</h2>
        <p className="mt-1 text-sm text-secondary">
          Cuando llegue el cliente, escribe el número de pedido y el PIN de 6 dígitos que te
          dicta. El pedido debe estar listo para recoger.
        </p>

        {queue.ready.length > 0 && (
          <p className="mt-3 rounded-xl border border-border bg-surface p-3 text-sm text-secondary">
            Esperando entrega ({queue.ready.length}):{' '}
            <span className="font-mono font-semibold text-primary">
              {queue.ready.map((order) => order.orderNumber).join(', ')}
            </span>
          </p>
        )}

        <form onSubmit={deliverOrder} className="mt-4 space-y-3">
          <div>
            <label htmlFor="kiosk-order-number" className="block text-sm font-medium text-primary">
              Número de pedido
            </label>
            <input
              id="kiosk-order-number"
              value={orderNumber}
              onChange={(event) => setOrderNumber(event.target.value.toUpperCase())}
              placeholder="UM-000000"
              autoCapitalize="characters"
              autoComplete="off"
              className="mt-1 h-13 w-full rounded-xl border border-border-strong bg-background px-3 font-mono text-lg text-primary"
            />
          </div>
          <div>
            <label htmlFor="kiosk-pin" className="block text-sm font-medium text-primary">
              PIN del cliente
            </label>
            <input
              id="kiosk-pin"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              className="mt-1 h-14 w-full rounded-xl border border-border-strong bg-background px-3 text-center font-mono text-2xl tracking-[0.4em] text-primary"
            />
          </div>
          <button
            type="submit"
            disabled={busyKey !== null || !orderNumber.trim() || pin.length !== 6}
            className="min-h-14 w-full rounded-xl bg-brand px-5 text-lg font-semibold text-background disabled:opacity-40"
          >
            {busyKey === 'deliver' ? 'Validando…' : 'Entregar pedido'}
          </button>
        </form>
      </section>
    </main>
  );
}
