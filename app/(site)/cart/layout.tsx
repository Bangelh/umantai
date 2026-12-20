import type { Metadata } from 'next';

/**
 * El carrito es un Client Component; este layout le da title y description
 * propios sin convertirlo en servidor.
 */
export const metadata: Metadata = {
  title: 'Carrito',
  description:
    'Revisa los productos de tu carrito, confirma tu pedido y elige cómo pagar o recoger en tienda en UMANTAI.',
  alternates: { canonical: '/cart' },
  robots: { index: false, follow: false },
};

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return children;
}
