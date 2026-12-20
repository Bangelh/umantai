/**
 * lib/cart-path.ts — URL del carrito según el idioma.
 *
 * En español la página vive en `/carrito`; en inglés, en `/cart`. Las dos
 * rutas existen y muestran la misma pantalla. Los enlaces y el selector de
 * idioma usan estas funciones para que la URL acompañe al idioma activo.
 */

import type { Locale } from './i18n/config';

export const CART_PATHS: Record<Locale, '/carrito' | '/cart'> = {
  es: '/carrito',
  en: '/cart',
};

export function cartPathFor(locale: Locale): '/carrito' | '/cart' {
  return CART_PATHS[locale] ?? CART_PATHS.es;
}

/** ¿La ruta es el carrito (sitio o rediseño, en español o inglés)? */
export function isCartPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  return (
    clean === '/cart' ||
    clean === '/carrito' ||
    clean === '/rediseno/cart' ||
    clean === '/rediseno/carrito'
  );
}
