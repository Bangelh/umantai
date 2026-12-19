/**
 * /negocio/<storeId>/kiosco — kiosco de pedidos del dueño.
 *
 * Reemplaza el recorrido de entrar tienda por tienda y pedido por pedido: acá
 * aparecen solo los pedidos que piden una acción (confirmar/rechazar pago,
 * marcar listo, entregar con número + PIN). Funciona igual en /rediseno porque
 * el proxy reescribe la ruta.
 */

import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { currentPath } from '@/lib/current-path.server';
import { getCurrentUser } from '@/lib/current-user.server';
import { isPlatformAdminUser } from '@/lib/platform-admin.server';
import { loginHref, prefixIfRediseno } from '@/lib/rediseno-paths';
import { requireStoreAccess } from '@/lib/stores.server';
import { StoreKiosk } from './StoreKiosk';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Kiosco de pedidos',
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ storeId: string }>;
}

export default async function StoreKioskPage({ params }: PageProps) {
  const { storeId } = await params;
  const path = await currentPath(`/negocio/${storeId}/kiosco`);
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(path));
  // El administrador de plataforma no opera el kiosco de ventas de las tiendas.
  if (await isPlatformAdminUser({ id: user.id, email: user.email })) {
    redirect(prefixIfRediseno(path, '/admin'));
  }

  let store;
  try {
    ({ store } = await requireStoreAccess(user.id, storeId, 'admin'));
  } catch {
    notFound();
  }

  const panelHref = prefixIfRediseno(path, `/negocio/${storeId}`);

  return <StoreKiosk storeId={storeId} storeName={store.name} panelHref={panelHref} />;
}
