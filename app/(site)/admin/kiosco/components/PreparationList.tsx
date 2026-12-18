'use client';

import { useState } from 'react';
import type { KioskOrderSummary } from '@/lib/commerce';

/**
 * Pedidos pagados que todavía no están preparados.
 *
 * Acá sí hay UN botón por pedido, y es a propósito: esto no entrega nada, sólo avisa
 * que la mercadería ya está en el casillero y dispara la emisión del PIN. El riesgo de
 * equivocarse de fila es bajo (todavía no hay nada físico que sacar) y la alternativa
 * —que la operaria no pueda preparar nada— dejaría el kiosco inservible.
 *
 * El campo de casillero es OPCIONAL y numérico: si escribir en una tablet le resulta
 * incómodo, puede marcar el pedido listo igual y anotar el casillero en otro momento.
 */

interface PreparationListProps {
  orders: KioskOrderSummary[];
  /** Id del pedido que se está preparando ahora mismo (para bloquear dobles toques). */
  busyOrderId: string | null;
  onMarkReady: (orderId: string, lockerSlot: string | null) => void;
}

function PreparationCard({
  order,
  isBusy,
  disabled,
  onMarkReady,
}: {
  order: KioskOrderSummary;
  isBusy: boolean;
  disabled: boolean;
  onMarkReady: (orderId: string, lockerSlot: string | null) => void;
}) {
  const [slot, setSlot] = useState('');

  return (
    <li className="kiosk-order is-prep">
      <div className="kiosk-order-top">
        <span className="kiosk-ordernum">{order.orderNumber}</span>
      </div>

      {order.customerName && <p className="kiosk-customer">{order.customerName}</p>}

      <p className="kiosk-items">{order.itemSummary ?? `${order.itemCount} producto(s)`}</p>

      <label className="kiosk-field">
        <span>Número de casillero (opcional)</span>
        <input
          type="text"
          inputMode="numeric"
          value={slot}
          onChange={(event) => setSlot(event.target.value.replace(/[^0-9A-Za-z-]/g, '').slice(0, 8))}
          disabled={disabled}
          placeholder="Ej. 12"
          className="kiosk-input"
        />
      </label>

      <button
        type="button"
        disabled={disabled}
        onClick={() => onMarkReady(order.orderId, slot.trim() ? slot.trim() : null)}
        className="kiosk-btn-primary"
      >
        {isBusy ? 'Preparando…' : 'YA ESTÁ EN EL CASILLERO'}
      </button>
    </li>
  );
}

export function PreparationList({ orders, busyOrderId, onMarkReady }: PreparationListProps) {
  if (orders.length === 0) {
    return (
      <div className="kiosk-empty">
        <p className="kiosk-empty-title">No hay pedidos por preparar</p>
        <p>Acá aparecen los pedidos ya pagados que todavía no están en un casillero.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="kiosk-listhead">
        <h2>
          Pagados, por preparar
          <span className="kiosk-count">{orders.length}</span>
        </h2>
      </div>

      <ul className="kiosk-orders">
        {orders.map((order) => (
          <PreparationCard
            key={order.orderId}
            order={order}
            isBusy={busyOrderId === order.orderId}
            // Mientras un pedido se prepara, se bloquean todos: evita dos toques
            // simultáneos y el estado confuso de "¿cuál de los dos pasó?".
            disabled={busyOrderId !== null}
            onMarkReady={onMarkReady}
          />
        ))}
      </ul>
    </div>
  );
}

export default PreparationList;
