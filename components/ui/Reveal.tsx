'use client';

/**
 * components/ui/Reveal.tsx — entrada sutil al entrar en viewport.
 *
 * Antes usaba `motion/react`: ese paquete pesaba 47 KB (gzip) en TODAS las
 * páginas públicas, aunque solo se usara para mover 12 px. Ahora el movimiento
 * es CSS y la detección de pantalla es un `IntersectionObserver` nativo, así
 * que el navegador no descarga ninguna librería de animación.
 *
 * Reglas (se mantienen las de antes):
 *   · Con `prefers-reduced-motion`, el contenido se ve desde el primer frame.
 *   · Sin JavaScript, el contenido también se ve (regla `@media (scripting)` en
 *     globals.css): nunca queda una sección invisible por un fallo de JS.
 *   · `once`: la sección no vuelve a animarse al subir y bajar.
 *   · El retardo se acota para que una lista larga no tarde en aparecer.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export function Reveal({
  children,
  delay = 0,
  y = 12,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = nodeRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!node || reduced || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -48px 0px' },
    );
    observer.observe(node);

    // Red de seguridad: si el observador no avisa (pestaña en segundo plano,
    // navegador sin soporte correcto), el contenido aparece igual.
    const timer = window.setTimeout(() => setShown(true), 2500);

    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  const style = {
    '--reveal-y': `${y}px`,
    '--reveal-delay': `${Math.min(delay, 0.24)}s`,
  } as CSSProperties;

  return (
    <div
      ref={nodeRef}
      data-reveal={shown ? 'in' : 'pending'}
      style={style}
      className={className}
    >
      {children}
    </div>
  );
}
