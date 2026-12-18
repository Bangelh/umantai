'use client';

import type { KioskOrderSummary } from '@/lib/commerce';

/**
 * Pedidos listos para entregar.
 *
 * Esta lista es CONTEXTO, no la acción: la entrega la dispara el PIN que dicta el
 * cliente, no un toque en una fila. Por eso las tarjetas no tienen botón de "entregar":
 * un botón así permitiría entregar el pedido equivocado de un solo toque, y el PIN
 * dejaría de ser el control que prueba que quien retira es quien compró.
 *
 * El PIN NUNCA aparece acá (el servidor tampoco lo manda).
 */

interface ReadyOrdersListProps {
  orders: KioskOrderSummary[];
  /** `true` cuando la última actualización falló: lo que se ve puede estar viejo. */
  isStale: boolean;
  /**
   * Momento de la última lectura de la cola (la manda el servidor). Se usa para
   * decidir si un PIN ya venció sin llamar a `Date.now()` durante el render.
   */
  referenceIso: string | null;
}

function formatExpiry(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Lima',
  }).format(date);
}

export function ReadyOrdersList({ orders, isStale, referenceIso }: ReadyOrdersListProps) {
  if (orders.length === 0) {
    return (
      <div className="kiosk-empty">
        <p className="kiosk-empty-title">No hay pedidos esperando retiro</p>
        <p>Cuando marques un pedido como listo, aparece acá.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="kiosk-listhead">
        <h2>
          Listos para entregar
          <span className="kiosk-count">{orders.length}</span>
        </h2>
        {isStale && <p className="kiosk-stale">⚠ La lista puede estar desactualizada</p>}
      </div>

      <ul className="kiosk-orders">
        {orders.map((order) => {
          const expiry = formatExpiry(order.codeExpiresAt);
          // Un PIN vencido NO se puede canjear, pero el pedido sigue ocupando
          // stock y lugar en la cola. La lista lo dice en voz alta para que la
          // operaria no intente tipear un código que ya no existe: es el cliente
          // quien debe pedir uno nuevo desde su pedido.
          const reference = referenceIso ? Date.parse(referenceIso) : Number.NaN;
          const expired =
            order.codeExpiresAt && Number.isFinite(reference)
              ? Date.parse(order.codeExpiresAt) < reference
              : false;

          return (
            <li key={order.orderId} className="kiosk-order">
              <div className="kiosk-order-top">
                <span className="kiosk-ordernum">{order.orderNumber}</span>
                {order.lockerSlot && <span className="kiosk-slot">Casillero {order.lockerSlot}</span>}
              </div>

              {order.customerName && <p className="kiosk-customer">{order.customerName}</p>}

              <p className="kiosk-items">{order.itemSummary ?? `${order.itemCount} producto(s)`}</p>

              {expired ? (
                <p className="kiosk-expired">PIN VENCIDO — el cliente debe pedir uno nuevo.</p>
              ) : (
                expiry && <p className="kiosk-expiry">El PIN vence el {expiry}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default ReadyOrdersList;
