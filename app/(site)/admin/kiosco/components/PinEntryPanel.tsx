'use client';

import { KioskPinPad } from './KioskPinPad';

/**
 * Panel de ingreso del PIN: los 6 casilleros + el teclado.
 *
 * Los dígitos se muestran TAL CUAL, no como puntos.
 *
 * Suena contraintuitivo en un PIN, pero acá es lo correcto: el cliente está dictando
 * el código en voz alta a 50 cm de distancia, así que ocultarlo no protege nada, y en
 * cambio la operaria pierde la única forma de verificar que tipeó bien antes de que el
 * sexto dígito dispare la validación. En un mostrador, el error humano cuesta más que
 * la mirada de nadie.
 */

interface PinEntryPanelProps {
  pin: string;
  isChecking: boolean;
  /** Se apaga mientras hay un resultado en pantalla, para no encolar validaciones. */
  disabled?: boolean;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
}

const PIN_LENGTH = 6;

export function PinEntryPanel({
  pin,
  isChecking,
  disabled = false,
  onDigit,
  onBackspace,
  onClear,
}: PinEntryPanelProps) {
  const slots = Array.from({ length: PIN_LENGTH }, (_, index) => pin[index] ?? null);
  const missing = PIN_LENGTH - pin.length;

  return (
    <section aria-label="Ingreso del PIN del cliente" className="kiosk-card kiosk-pin">
      <h2>PIN del cliente</h2>
      <p className="kiosk-lead">
        Pídele al cliente los <strong>6 números</strong> de su pedido y escríbelos acá.
      </p>

      {/* Casilleros */}
      <div className="kiosk-pin-slots" aria-hidden="true">
        {slots.map((digit, index) => (
          <div
            key={index}
            className={
              'kiosk-pin-slot' +
              (digit ? ' is-filled' : index === pin.length ? ' is-active' : '')
            }
          >
            {digit ?? '·'}
          </div>
        ))}
      </div>

      {/* Estado, en texto grande y en palabras */}
      <p
        className={`kiosk-pin-status${isChecking ? ' is-checking' : ''}`}
        aria-live="polite"
        role="status"
      >
        {isChecking ? (
          <strong>Validando…</strong>
        ) : missing === PIN_LENGTH ? (
          'Esperando el primer número'
        ) : missing > 0 ? (
          <>
            Faltan <strong>{missing}</strong> {missing === 1 ? 'número' : 'números'}
          </>
        ) : (
          'Completo'
        )}
      </p>

      <div className="kiosk-keypad-wrap">
        <KioskPinPad
          onDigit={onDigit}
          onBackspace={onBackspace}
          onClear={onClear}
          disabled={disabled || isChecking}
        />
      </div>
    </section>
  );
}

export default PinEntryPanel;
