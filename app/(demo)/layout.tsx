import type { Metadata, Viewport } from 'next';
import { barlow, caveat, fraunces, poppins } from './fonts';
import './demo.css';

/**
 * Layout raíz de la demo de rediseño.
 *
 * Vive en su propio route group para NO heredar el chrome del sitio (header,
 * footer, barra inferior) ni tocar la base de datos. Un root layout propio
 * implica recarga completa al entrar o salir, y eso nos conviene: la demo es
 * un mundo aparte, no una página más del producto.
 */
export const metadata: Metadata = {
  title: 'Demo de rediseño | UMANTAI',
  description: 'Recorrido de compra del cliente en La Vitrina y El Mapa del Barrio.',
  robots: { index: false, follow: false },
};

/**
 * La CSP del sitio usa un nonce por request (`proxy.ts`) y Next solo lo adjunta
 * a sus scripts cuando el HTML se renderiza en esa misma request. Si la demo se
 * prerenderiza en el build, el HTML sale sin nonce y el navegador bloquea todos
 * los chunks: la página se ve, pero ningún botón responde. Renderizarla bajo
 * demanda arregla eso y no cuesta nada: no toca base de datos.
 */
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: '#14140f',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body
        className={`umd-body ${barlow.variable} ${caveat.variable} ${fraunces.variable} ${poppins.variable}`}
      >
        {children}
      </body>
    </html>
  );
}
