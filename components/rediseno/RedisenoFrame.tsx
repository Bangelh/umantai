'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

const RedisenoShell = dynamic(() => import('./RedisenoShell'));

/**
 * Carga el marco del rediseño solo cuando la pantalla actual vive bajo
 * `/rediseno`. En el resto del sitio no se pide ningún chunk del rediseño.
 */
export function RedisenoFrame({ children }: { children: ReactNode }) {
  return <RedisenoShell>{children}</RedisenoShell>;
}
