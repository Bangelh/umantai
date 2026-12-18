'use client';

/**
 * Resultado de un intento de entrega, a pantalla completa.
 *
 * Ocupa TODA la pantalla y hay que cerrarlo a propósito: si el aviso fuese un cartelito
 * en una esquina, la operaria podría seguir tipeando otro PIN sin haber visto si la
 * entrega se registró o no. El verde y el rojo son pantallas completas justamente para
 * que sea imposible confundirlos a un metro de distancia.
 *
 * El botón tiene foco automático: con un lector de pantalla o un teclado conectado, la
 * acción "continuar" ya está seleccionada sin tener que buscarla.
 */

export interface PickupOutcome {
  ok: boolean;
  /** Texto del servidor, ya en lenguaje de mostrador. */
  message: string;
  orderNumber: string | null;
  lockerSlot: string | null;
  customerName: string | null;
  itemSummary: string | null;
}

interface PickupResultOverlayProps {
  outcome: PickupOutcome;
  onClose: () => void;
}

export function PickupResultOverlay({ outcome, onClose }: PickupResultOverlayProps) {
  const { ok } = outcome;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={ok ? 'Entrega registrada' : 'Entrega no registrada'}
      className={`kiosk-result ${ok ? 'is-ok' : 'is-error'}`}
    >
      <div className="kiosk-result-inner">
        <div>
          <div aria-hidden="true" className="kiosk-result-icon">
            {ok ? '✓' : '✕'}
          </div>
          <h2 className="kiosk-result-title">{ok ? 'ENTREGAR' : 'NO ENTREGAR'}</h2>
        </div>

        <p role="alert" className="kiosk-result-msg">
          {outcome.message}
        </p>

        {(outcome.orderNumber || outcome.customerName || outcome.itemSummary || outcome.lockerSlot) && (
          <dl className="kiosk-result-details">
            {outcome.orderNumber && (
              <div className="kiosk-result-row is-order">
                <dt>Pedido</dt>
                <dd>{outcome.orderNumber}</dd>
              </div>
            )}

            {outcome.customerName && (
              <div className="kiosk-result-row">
                <dt>Cliente</dt>
                <dd>{outcome.customerName}</dd>
              </div>
            )}

            {outcome.itemSummary && (
              <div className="kiosk-result-row">
                <dt>Qué entregar</dt>
                <dd>{outcome.itemSummary}</dd>
              </div>
            )}

            {outcome.lockerSlot && (
              <div className="kiosk-result-row is-slot">
                <dt>Casillero</dt>
                <dd>{outcome.lockerSlot}</dd>
              </div>
            )}
          </dl>
        )}

        <button type="button" autoFocus onClick={onClose} className="kiosk-btn-result">
          LISTO
        </button>
      </div>
    </div>
  );
}

export default PickupResultOverlay;
