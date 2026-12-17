/**
 * components/brand/BrandLogo.tsx — logo oficial de UMANTAI.
 *
 * El archivo vive en `public/brand/umantai-logo.webp` (versión liviana del PNG
 * entregado por el cliente, 6 KB en vez de 27 KB). Es negro sobre fondo
 * transparente, así que en el tema oscuro se invierte con la clase
 * `brand-logo-img` definida en globals.css.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';

const LOGO_FILE = path.join(process.cwd(), 'public', 'brand', 'umantai-logo.webp');
const LOGO_URL = '/brand/umantai-logo.webp';
const LOGO_RATIO = 800 / 651;

export function BrandLogo({
  className = '',
  size = 'md',
}: {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const height = size === 'lg' ? 56 : size === 'sm' ? 28 : 48;
  const width = Math.round(height * LOGO_RATIO);

  if (existsSync(LOGO_FILE)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- asset local liviano
      <img
        src={LOGO_URL}
        alt="UMANTAI"
        width={width}
        height={height}
        decoding="async"
        className={`brand-logo-img w-auto ${className}`}
        style={{ height }}
      />
    );
  }

  return (
    <span
      aria-label="UMANTAI"
      className={`font-semibold tracking-[-1px] text-primary ${
        size === 'lg' ? 'text-4xl' : size === 'sm' ? 'text-xl' : 'text-2xl'
      } ${className}`}
    >
      umantai
    </span>
  );
}
