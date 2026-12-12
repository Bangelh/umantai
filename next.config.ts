import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

const nextConfig: NextConfig = {
  // NOTE: The previous OpenNext/Cloudflare comment was for @opennextjs/cloudflare deploys.
  // For standard Vercel deployment this is a normal Next.js + Payload setup.
  // If you also deploy to Cloudflare in future, you can use @opennextjs/cloudflare adapter separately.

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.r2.cloudflarestorage.com',
      },
      // Add your R2 public domain if using Cloudflare R2 for media
      // { protocol: 'https', hostname: 'your-bucket.your-domain.com' },
    ],
    // Support for Payload media URLs served from your domain
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
      // Fondos estáticos de la demo de rediseño.
      {
        pathname: '/demo/**',
      },
    ],
  },

  // Recommended for Turbopack / workspace with multiple lockfiles warning
  turbopack: {
    root: process.cwd(),
  },

  reactStrictMode: true,
  poweredByHeader: false,

  experimental: {
    optimizePackageImports: ['lucide-react'],
  },

  // La demo de rediseño se comparte con la URL escrita en español. El segmento
  // real es `/rediseno` (sin ñ) para que no dependa del encoding del filesystem;
  // este redirect acepta la forma con ñ y cualquier variante codificada.
  async redirects() {
    return [
      { source: '/rediseño', destination: '/rediseno', permanent: false },
      { source: '/redise%C3%B1o', destination: '/rediseno', permanent: false },
      // El recorrido guiado se retiró: queda sólo la portada del rediseño.
      { source: '/rediseno/mapa', destination: '/rediseno', permanent: false },
      { source: '/rediseno/vitrina', destination: '/rediseno', permanent: false },
      // Las páginas simuladas del rediseño viven ahora en el sitio real.
      { source: '/rediseno/buscar', destination: '/', permanent: false },
      { source: '/rediseno/carrito', destination: '/cart', permanent: false },
      { source: '/rediseno/cuenta', destination: '/cuenta', permanent: false },
      { source: '/rediseno/negocio', destination: '/negocio', permanent: false },
      { source: '/rediseno/admin', destination: '/admin', permanent: false },
      { source: '/rediseno/ingresar', destination: '/ingresar', permanent: false },
      { source: '/rediseno/contacto', destination: '/contacto', permanent: false },
      { source: '/rediseno/reclamaciones', destination: '/libro-de-reclamaciones', permanent: false },
      { source: '/rediseno/kiosco', destination: '/kiosk', permanent: false },
      { source: '/rediseno/vender', destination: '/vender', permanent: false },
      { source: '/rediseno/pedido/:code', destination: '/pedido/:code', permanent: false },
      { source: '/rediseno/tienda/:slug', destination: '/:slug', permanent: false },
    ];
  },

  // Headers de seguridad portables: se aplican en Vercel, Railway y cualquier
  // hosting Node (antes vivían sólo en vercel.json, que Railway no lee).
  async headers() {
    // La CSP se emite por request en `proxy.ts` porque lleva un nonce único.
    // Acá quedan solo los headers estáticos.
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self), payment=()',
          },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
        ],
      },
    ];
  },
};

export default withPayload(nextConfig);
