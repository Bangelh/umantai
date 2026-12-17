import { Fraunces, Poppins } from 'next/font/google';

/**
 * Tipografías de El Mapa del Barrio.
 *
 * - Fraunces: la serif de los títulos (variable, un solo archivo).
 * - Poppins: la interfaz y los controles.
 */
export const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
});

export const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});
