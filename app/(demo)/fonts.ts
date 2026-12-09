import { Barlow_Condensed, Caveat, Poppins } from 'next/font/google';

/**
 * Tipografías de la demo, aisladas del sitio.
 *
 * - Barlow Condensed: el letrero y el chrome de la vitrina.
 * - Caveat: las etiquetas de papel kraft escritas a mano.
 * - Poppins: la interfaz del mapa y los títulos de pantalla.
 */
export const barlow = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-barlow',
  display: 'swap',
});

export const caveat = Caveat({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-caveat',
  display: 'swap',
});

export const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});
