/**
 * lib/rediseno-paths.ts — puente entre `/rediseno/...` y las rutas reales.
 *
 * El rediseño vive en `/rediseno` y reutiliza las mismas pantallas del sitio.
 * Proxy reescribe la URL para servir la pantalla real sin cambiar la barra del
 * navegador; así el visitante nunca sale de `/rediseno`.
 */

export const REDISENO_PREFIX = '/rediseno';

/** Nombres del rediseño que no coinciden con la ruta real. */
const ALIASES: Record<string, string> = {
  '/rediseno/carrito': '/cart',
  '/rediseno/cart': '/cart',
  // El kiosco real es la terminal de la operaria (`/admin/kiosco`), no la
  // maqueta vieja de `/kiosk`.
  '/rediseno/kiosco': '/admin/kiosco',
  '/rediseno/kiosko': '/admin/kiosco',
  '/rediseno/kiosk': '/admin/kiosco',
  '/rediseno/reclamaciones': '/libro-de-reclamaciones',
  // La búsqueda del barrio es la home del sitio con `?q=`: la portada no lista
  // resultados, así que el buscador del marco lleva a esa pantalla.
  '/rediseno/buscar': '/',
};

/** Devuelve la ruta real para un path de /rediseno, o null si no aplica. */
export function redisenoTarget(pathname: string): string | null {
  // El rediseño ahora es la cara principal: `/rediseno` y todo su prefijo
  // redirigen a la ruta real equivalente (sin `/rediseno`).
  if (pathname === REDISENO_PREFIX || pathname === `${REDISENO_PREFIX}/`) return '/';
  if (!pathname.startsWith(`${REDISENO_PREFIX}/`)) return null;

  const alias = ALIASES[pathname];
  if (alias) return alias;

  if (pathname.startsWith(`${REDISENO_PREFIX}/tienda/`)) {
    return pathname.slice(`${REDISENO_PREFIX}/tienda`.length);
  }

  return pathname.slice(REDISENO_PREFIX.length);
}

/** Prefija un enlace interno para que siga dentro de /rediseno. */
export function withinRediseno(href: string): string {
  return `${REDISENO_PREFIX}${href}`;
}

/** ¿La ruta pertenece al rediseño? */
export function isRedisenoPath(pathname: string): boolean {
  return pathname === REDISENO_PREFIX || pathname.startsWith(`${REDISENO_PREFIX}/`);
}

/**
 * Prefija un enlace interno solo si la pantalla actual vive en el rediseño.
 *
 * Lo usan los componentes de servidor (paneles, estados vacíos, 404) para que
 * un enlace escrito como `/negocio` o `/vender` siga dentro del mapa cuando el
 * visitante entró por `/rediseno`. Fuera del rediseño devuelve el enlace igual.
 */
export function prefixIfRediseno(pathname: string, href: string): string {
  if (!isRedisenoPath(pathname)) return href;
  if (!href.startsWith('/') || href.startsWith('//') || isRedisenoPath(href)) return href;
  return `${REDISENO_PREFIX}${href}`;
}

/**
 * Pantalla de ingreso para un destino dado.
 *
 * Si el destino vive en el rediseño, se entra por `/rediseno/ingresar`; después
 * del login el visitante vuelve a donde estaba y no sale del mapa.
 */
export function loginHref(next: string): string {
  const base = isRedisenoPath(next) ? `${REDISENO_PREFIX}/ingresar` : '/ingresar';
  return `${base}?next=${encodeURIComponent(next)}`;
}
