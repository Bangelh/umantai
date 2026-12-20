import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { fraunces, poppins } from '@/app/(demo)/fonts';
import './kiosk.css';

/**
 * Marco de la terminal de retiro.
 *
 * El kiosco vive fuera de `/rediseno` (el proxy reescribe `/rediseno/kiosco`
 * hasta `/admin/kiosco`), así que carga aquí las fuentes y la piel «mapa de
 * noche». La terminal no usa el marco público: es una sola pantalla operativa.
 */
export const metadata: Metadata = {
  title: 'Kiosco de retiro',
  description: 'Pantalla operativa para confirmar entregas con código de retiro.',
  robots: { index: false, follow: false, nocache: true },
};

export default function KioscoLayout({ children }: { children: ReactNode }) {
  return (
    <div data-kiosk className={`kiosk-shell ${fraunces.variable} ${poppins.variable}`}>
      {children}
    </div>
  );
}
