'use client';

/**
 * Navegación por código sin salir del rediseño.
 *
 * La portada y las pantallas reales viven bajo `/rediseno` (proxy reescribe la
 * ruta). Cuando un flujo navega a mano después de una acción —crear el pedido,
 * salir de la cuenta, seguir un reclamo— la ruta real dejaría al visitante
 * fuera del mapa. Este helper la vuelve a prefijar.
 */

import { usePathname } from 'next/navigation';

export function isRedisenoPathname(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname === '/rediseno' || pathname.startsWith('/rediseno/');
}

export function withinRedisenoIfInside(pathname: string | null, href: string): string {
  if (!isRedisenoPathname(pathname)) return href;
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/rediseno')) return href;
  return `/rediseno${href}`;
}

export function useRedisenoPath(): {
  inside: boolean;
  keep: (href: string) => string;
} {
  const pathname = usePathname();
  return {
    inside: isRedisenoPathname(pathname),
    keep: (href: string) => withinRedisenoIfInside(pathname, href),
  };
}
