'use client';

import { useState } from 'react';
import { MapPin } from 'lucide-react';

/**
 * Puerta de entrada del terminal: la clave del dispositivo.
 *
 * Se pide UNA vez y se guarda sólo en memoria. No va a `localStorage` a propósito: la
 * tablet del kiosco vive en un local abierto al público, y una clave persistida ahí es
 * una clave que cualquiera puede extraer del navegador.
 *
 * La clave la verifica el SERVIDOR (`KIOSK_ACCESS_CODE`, ver `lib/kiosk.server.ts`): no
 * está en el bundle de la aplicación, así que no se puede leer desde las herramientas
 * de desarrollador. Es el candado mínimo e imprescindible antes de exponer un endpoint
 * que descuenta inventario y entrega mercadería.
 */

interface DeviceKeyGateProps {
  onSubmit: (accessKey: string) => void;
  isChecking: boolean;
  error: string | null;
}

export function DeviceKeyGate({ onSubmit, isChecking, error }: DeviceKeyGateProps) {
  const [value, setValue] = useState('');

  return (
    <div className="kiosk-gate">
      <form
        className="kiosk-gate-card"
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim() && !isChecking) onSubmit(value.trim());
        }}
      >
        <div className="kiosk-gate-brand">
          <span className="kiosk-brand-mark" aria-hidden="true">
            <MapPin size={24} />
          </span>
          <span className="kiosk-brand-text">
            <b>UMANTAI</b>
            <span>Kiosco de retiro · mapa de noche</span>
          </span>
        </div>

        <h1>Kiosco Umantai</h1>
        <p className="kiosk-gate-lead">Escribe la clave del dispositivo para empezar.</p>

        <label className="kiosk-field">
          <span>Clave del dispositivo</span>
          <input
            type="password"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoFocus
            autoComplete="off"
            disabled={isChecking}
            className="kiosk-input kiosk-input-key"
          />
        </label>

        {error && (
          <p role="alert" className="kiosk-gate-error">
            {error}
          </p>
        )}

        <button type="submit" disabled={isChecking || !value.trim()} className="kiosk-btn-primary">
          {isChecking ? 'Abriendo…' : 'ABRIR KIOSCO'}
        </button>

        <p className="kiosk-gate-hint">
          Si no la tienes, pídesela al supervisor. No es la contraseña de tu correo.
        </p>
      </form>
    </div>
  );
}

export default DeviceKeyGate;
