'use client';

/**
 * components/ui/InfiniteRail.tsx — cinta horizontal que no termina.
 *
 * Dibuja el mismo contenido dos veces y deja que el CSS desplace la pista media
 * anchura en bucle. El salto nunca se ve, no hay barra de scroll y el movimiento
 * se detiene solo al navegar con el teclado dentro de la cinta.
 *
 * La segunda copia lleva `aria-hidden` + `inert`: no se lee, no se enfoca y no
 * duplica enlaces para lectores de pantalla.
 */

import type { CSSProperties, ReactNode } from 'react';

import './infinite-rail.css';

interface Props {
  /** Dibuja la cinta completa. `copy` es 0 (original) o 1 (copia del bucle). */
  children: (copy: 0 | 1) => ReactNode;
  /** Segundos que tarda un ciclo completo. */
  durationSeconds?: number;
  className?: string;
}

export function InfiniteRail({ children, durationSeconds = 44, className }: Props) {
  const style = { '--rail-duration': `${durationSeconds}s` } as CSSProperties;

  return (
    <div className={className ? `infinite-rail ${className}` : 'infinite-rail'}>
      <div className="infinite-rail-track" style={style}>
        <div className="infinite-rail-group">{children(0)}</div>
        <div className="infinite-rail-group" aria-hidden="true" inert>
          {children(1)}
        </div>
      </div>
    </div>
  );
}
