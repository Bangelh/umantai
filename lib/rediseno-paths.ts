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
  '/rediseno/kiosco': '/kiosk',
  '/rediseno/reclamaciones': '/libro-de-reclamaciones',
};

/** Devuelve la ruta real para un path de /rediseno, o null si no aplica. */
export function redisenoTarget(pathname: string): string | null {
  if (pathname === REDISENO_PREFIX || pathname === `${REDISENO_PREFIX}/`) return null;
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
