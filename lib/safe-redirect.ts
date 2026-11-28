/**
 * Destino interno seguro para el parámetro `next` del login.
 *
 * Antes se aceptaba cualquier valor que empezara con `/` y no con `//`. Eso
 * dejaba pasar `/\evil.example`: el navegador normaliza la barra invertida a
 * `/` y termina navegando a `//evil.example`, es decir, a otro sitio.
 *
 * Acá el valor se valida de dos formas independientes: se rechazan barras
 * invertidas y caracteres de control (que el parser de URL elimina, p. ej. un
 * tab que convierte `/\t/host` en `//host`), y además se resuelve contra un
 * origen ficticio para confirmar que el destino final sigue siendo interno.
 */

export const DEFAULT_LOGIN_REDIRECT = '/cuenta';

const INTERNAL_ORIGIN = 'https://internal.invalid';

// Los caracteres de control U+0000–U+001F y U+007F se descartan al parsear una
// URL, así que pueden convertir un path "relativo" en una URL absoluta.
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export function safeInternalPath(
  raw: string | string[] | undefined,
  fallback: string = DEFAULT_LOGIN_REDIRECT,
): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return fallback;

  const candidate = value.trim();
  if (!candidate.startsWith('/')) return fallback;
  // `//host` y `/\host` son URLs absolutas para el navegador.
  if (candidate.startsWith('//') || candidate.startsWith('/\\')) return fallback;
  if (candidate.includes('\\')) return fallback;
  if (CONTROL_CHARS.test(candidate)) return fallback;

  try {
    const resolved = new URL(candidate, INTERNAL_ORIGIN);
    if (resolved.origin !== INTERNAL_ORIGIN) return fallback;
  } catch {
    return fallback;
  }

  return candidate;
}
