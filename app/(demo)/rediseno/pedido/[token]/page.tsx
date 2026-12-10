import type { Metadata } from 'next';
import { OrderView } from '../../shop-views';

export const metadata: Metadata = {
  title: 'Seguimiento de pedido | UMANTAI',
  robots: { index: false, follow: false },
};

export default async function PedidoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OrderView token={token} />;
}
