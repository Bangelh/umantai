'use client';

/**
 * Marco del rediseño para las pantallas reales servidas bajo `/rediseno`.
 *
 * Vive en su propio chunk cliente: la portada normal del sitio no descarga su
 * JS, su CSS ni las fuentes de El Mapa del Barrio.
 */

import type { ReactNode } from 'react';
import { LangProvider } from '@/app/(demo)/rediseno/i18n';
import { AppShell } from '@/app/(demo)/rediseno/shell';
import { fraunces, poppins } from '@/app/(demo)/fonts';
import { StayInRediseno } from '@/components/rediseno/StayInRediseno';
import '@/app/(demo)/rediseno/redesign.css';
import '@/app/(demo)/rediseno/redesign-site.css';

export default function RedisenoShell({ children }: { children: ReactNode }) {
  return (
    <div className={`${fraunces.variable} ${poppins.variable}`}>
      <StayInRediseno />
      <LangProvider>
        <AppShell contentElement="div">
          <div id="contenido" tabIndex={-1} className="rd-content flex-1 outline-none">
            {children}
          </div>
        </AppShell>
      </LangProvider>
    </div>
  );
}
