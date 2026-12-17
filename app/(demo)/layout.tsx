import type { Metadata, Viewport } from 'next';
import { fraunces, poppins } from './fonts';

/**
 * Layout raíz del rediseño.
 *
 * Vive en su propio route group para NO heredar el chrome del sitio (header,
 * footer, barra inferior) ni tocar la base de datos. Un root layout propio
 * implica recarga completa al entrar o salir, y eso nos conviene: el rediseño
 * es un mundo aparte, no una página más del producto.
 */
export const metadata: Metadata = {
  title: 'UMANTAI · El Mapa del Barrio',
  description:
    'Rediseño de UMANTAI: tiendas y productos reales del barrio. Busca, paga por Yape o Plin y recoge en la tienda.',
  robots: { index: false, follow: false },
};

/**
 * La CSP del sitio usa un nonce por request (`proxy.ts`) y Next solo lo adjunta
 * a sus scripts cuando el HTML se renderiza en esa misma request. Si la página
 * se prerenderiza en el build, el HTML sale sin nonce y el navegador bloquea
 * todos los chunks. Renderizarla bajo demanda arregla eso.
 */
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: '#f6f0dd',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className={`rd-body ${fraunces.variable} ${poppins.variable}`}>
        {children}
      </body>
    </html>
  );
}
