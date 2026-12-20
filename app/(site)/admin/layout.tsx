import type { Metadata } from 'next';
import { currentPath } from '@/lib/current-path.server';
import { AdminBackdrop } from './components/AdminBackdrop';

/**
 * Todo /admin es privado: nunca se indexa, ni en staging ni en Producción.
 * El layout aplica a todos los paneles (legacy, catálogo, inventario,
 * analytics, planes, kiosco, notas).
 */
export const metadata: Metadata = {
  title: 'Platform Admin',
  description: 'Panel privado de administración de la plataforma UMANTAI.',
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // La terminal de retiro es pantalla completa: sin el marco de los paneles,
  // para que sus pestañas fijas y el aviso a pantalla completa no queden dentro
  // de un contenedor con `overflow-hidden`.
  const pathname = (await currentPath('/admin')).replace(/\/+$/, '');
  const isKiosk =
    pathname === '/admin/kiosco' ||
    pathname === '/rediseno/kiosco' ||
    pathname === '/rediseno/kiosko' ||
    pathname === '/rediseno/kiosk';

  if (isKiosk) return <>{children}</>;

  return (
    <div className="relative isolate min-h-screen overflow-hidden">
      <AdminBackdrop />
      <div className="relative">{children}</div>
    </div>
  );
}
