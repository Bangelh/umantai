import type { Metadata } from 'next';
import { CartView } from '../shop-views';

export const metadata: Metadata = {
  title: 'Carrito | UMANTAI',
  robots: { index: false, follow: false },
};

export default function CarritoPage() {
  return <CartView />;
}
