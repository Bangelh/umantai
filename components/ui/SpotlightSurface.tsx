'use client';

/**
 * components/ui/SpotlightSurface.tsx — superficie con luz que sigue al puntero.
 *
 * La luz radial sigue al cursor, pero ahora se mueve con dos variables CSS
 * (`--spot-x`, `--spot-y`) en vez de `motion/react`: no hay estado de React ni
 * librería de animación en el paquete del cliente, solo un estilo por evento.
 *
 *   · Una luz radial muy baja (14 % de marca) sigue al cursor. No colorea el
 *     contenido: el texto conserva el contraste que ya estaba validado.
 *   · Un filo superior de 1 px insinúa la elevación sin sombra pesada.
 *   · Con `prefers-reduced-motion` la luz no se dibuja (ver globals.css).
 *
 * Solo se anima la opacidad de una capa `aria-hidden`; el layout del hijo no
 * cambia, así que no hay reflow en `pointermove`.
 */
import { useCallback, useRef, type ReactNode } from 'react';

export function SpotlightSurface({
  children,
  className = '',
  bodyClassName = '',
}: {
  children: ReactNode;
  className?: string;
  /** Layout interno: la superficie agrega su propio envoltorio `relative`. */
  bodyClassName?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const element = containerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    element.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    element.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  }, []);

  return (
    <div
      ref={containerRef}
      onPointerMove={onPointerMove}
      className={`group relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent"
      />
      <div aria-hidden="true" className="spotlight-layer" />
      <div className={`relative ${bodyClassName}`}>{children}</div>
    </div>
  );
}
