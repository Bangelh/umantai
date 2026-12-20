import type { Metadata } from 'next';

/**
 * Metadatos de /carrito (español). La pantalla es la misma de /cart.
 */
export const metadata: Metadata = {
  title: 'Carrito',
  description:
    'Revisa los productos de tu carrito, confirma tu pedido y elige cómo pagar o recoger en tienda en UMANTAI.',
  alternates: { canonical: '/carrito' },
  robots: { index: false, follow: false },
};

export default function CarritoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
