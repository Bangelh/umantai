'use client';

import { useEffect, useRef } from 'react';

/**
 * Avanza un carrusel horizontal solo, sin barra de scroll.
 *
 * El contenedor debe tener `overflow: hidden` y sus hijos `flex: 0 0 …`.
 * Se pausa al pasar el cursor o al enfocar una tarjeta, y no arranca si el
 * visitante pidió menos movimiento.
 */
export function useAutoCarousel<T extends HTMLElement>(intervalMs = 4200) {
  const ref = useRef<T | null>(null);
  const paused = useRef(false);

  useEffect(() => {
    const track = ref.current;
    if (!track) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const tick = () => {
      if (paused.current || document.hidden) return;
      const max = track.scrollWidth - track.clientWidth;
      if (max <= 4) return;

      const first = track.firstElementChild as HTMLElement | null;
      const second = track.children[1] as HTMLElement | null;
      const step = first && second ? second.offsetLeft - first.offsetLeft : track.clientWidth;

      if (track.scrollLeft >= max - 4) {
        // Al llegar al final vuelve al inicio sin recorrer todo de golpe.
        track.scrollTo({ left: 0, behavior: 'auto' });
        return;
      }
      track.scrollTo({ left: Math.min(track.scrollLeft + step, max), behavior: 'smooth' });
    };

    const timer = window.setInterval(tick, intervalMs);
    const pause = () => {
      paused.current = true;
    };
    const resume = () => {
      paused.current = false;
    };

    track.addEventListener('pointerenter', pause);
    track.addEventListener('pointerleave', resume);
    track.addEventListener('focusin', pause);
    track.addEventListener('focusout', resume);

    return () => {
      window.clearInterval(timer);
      track.removeEventListener('pointerenter', pause);
      track.removeEventListener('pointerleave', resume);
      track.removeEventListener('focusin', pause);
      track.removeEventListener('focusout', resume);
    };
  }, [intervalMs]);

  return ref;
}
