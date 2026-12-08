/**
 * lib/db-url.ts — cadenas de conexión de Neon (runtime vs migraciones).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUÉ EXISTE
 *
 *  Neon entrega dos cadenas y no son intercambiables:
 *
 *    · Runtime      ...-pooler...neon.tech   multiplexa conexiones (la usa la app)
 *    · Directa      ep-....neon.tech         migraciones, seeds y dumps
 *
 *  La app NO reescribe la cadena: usa la que venga en `DATABASE_URL` /
 *  `POSTGRES_URL`. Este módulo solo expone un predicado para diagnóstico.
 *  Es puro, para poder testearlo sin conectar a la base.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** `true` si el host es el pooler de Neon (`...-pooler...`). */
export function isPooledDatabaseUrl(url: string): boolean {
  try {
    return /-pooler\b/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}
