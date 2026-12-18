import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

// Dominio público opcional de R2 (R2_PUBLIC_BASE_URL) para next/image.
const r2PublicImagePattern = (() => {
  const base = process.env.R2_PUBLIC_BASE_URL?.trim();
  if (!base) return [];
  try {
    const url = new URL(base);
    if (url.protocol !== 'https:') return [];
    const path = url.pathname.replace(/\/+$/, '');
    return [{ protocol: 'https' as const, hostname: url.hostname, pathname: `${path}/**` }];
  } catch {
    return [];
  }
})();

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
      {
        protocol: 'https',
        hostname: '**.r2.dev',
      },
      ...r2PublicImagePattern,
    ],
    // Imágenes públicas del driver DB y assets de Payload.
    localPatterns: [
      {
        pathname: '/api/media/**',
        search: '',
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
