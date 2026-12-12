/**
 * lib/current-path.server.ts — ruta original de la request.
 *
 * Proxy guarda el path tal como lo pidió el navegador (`/rediseno/cuenta`).
 * Así el ingreso devuelve al visitante al mismo lugar, dentro del rediseño.
 */

import { headers } from 'next/headers';

export async function currentPath(fallback: string): Promise<string> {
  const value = (await headers()).get('x-pathname');
  return value && value.startsWith('/') ? value : fallback;
}
