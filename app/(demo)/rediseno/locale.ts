/**
 * Idioma activo del rediseño, sin dependencias.
 *
 * Vive aparte de `i18n.tsx` para que `mock.ts` pueda formatear fechas en el
 * idioma elegido sin importar componentes de React (evita un ciclo).
 */

export type Lang = 'es' | 'en';

let active: Lang = 'es';

export function setActiveLang(lang: Lang): void {
  active = lang;
}

export function getActiveLang(): Lang {
  return active;
}

export function localeFor(lang: Lang = active): string {
  return lang === 'en' ? 'en-US' : 'es-PE';
}
