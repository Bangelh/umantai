/**
 * lib/hsl-color.ts — paleta HSL determinista para superficies editoriales.
 *
 * El color no se guarda en la base: se deriva del nombre de la tienda o del
 * producto. Así dos visitantes ven la misma portada (SSR y cliente coinciden)
 * y una tienda nueva obtiene su propio acento sin configuración manual.
 *
 * Solo se generan fondos oscuros con texto blanco: la paleta es decorativa y
 * no se usa para texto sobre fondos claros, así que no compite con los tokens
 * semánticos de `globals.css`.
 */

/** Hash estable y barato: mismo seed, mismo tono en cada render. */
export function seedHue(seed: string): number {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360_000;
  }
  return hash % 360;
}

export interface ReelPalette {
  /** Tono base, 0–359. */
  hue: number;
  /** Degradado de fondo (oscuro, legible con texto blanco). */
  background: string;
  /** Halo radial que da profundidad a la tarjeta. */
  glow: string;
  /** Acento para cifras y detalles. */
  accent: string;
}

/**
 * Paleta para una tarjeta tipo reel. El segundo tono gira 38° para que el
 * degradado no se lea como un color plano; la saturación baja en el extremo
 * oscuro para evitar bordes fluorescentes.
 */
export function reelPalette(seed: string): ReelPalette {
  const hue = seedHue(seed);
  const second = (hue + 38) % 360;

  return {
    hue,
    background: `linear-gradient(155deg, hsl(${hue} 58% 19%) 0%, hsl(${second} 54% 8%) 100%)`,
    glow: `radial-gradient(115% 85% at 82% 0%, hsl(${hue} 86% 68% / 0.32), transparent 62%)`,
    accent: `hsl(${hue} 88% 74%)`,
  };
}
