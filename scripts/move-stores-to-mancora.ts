/**
 * scripts/move-stores-to-mancora.ts — mueve todas las tiendas reales a Máncora.
 *
 * · Destino: distrito Máncora (UBIGEO 200706, Talara, Piura), centro -4.1069, -81.0539.
 * · Reparte los pines en un anillo alrededor del centro para que no queden uno
 *   encima de otro en el mapa.
 * · No toca la tienda legacy (`is_default = TRUE`).
 * · Antes de actualizar guarda una copia local de lo que había en
 *   `backups/stores-before-mancora-<fecha>.json`.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/move-stores-to-mancora.ts
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDatabaseUrl } from '../lib/db';
import { createSqlClient } from '../lib/db-driver.server';

const UBIGEO_MANCORA = '200706';
const CENTER = { latitude: -4.1069, longitude: -81.0539 };

function jitter(index: number): { latitude: number; longitude: number } {
  // Espiral dorada: separa los pines de forma estable y determinista.
  const angle = index * 2.399963229728653;
  const radiusDeg = 0.0012 + (index % 9) * 0.0007;
  const latOffset = radiusDeg * Math.sin(angle);
  const lngOffset = (radiusDeg * Math.cos(angle)) / Math.cos((CENTER.latitude * Math.PI) / 180);
  return {
    latitude: Number((CENTER.latitude + latOffset).toFixed(6)),
    longitude: Number((CENTER.longitude + lngOffset).toFixed(6)),
  };
}

async function main() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL (POSTGRES_URL / DATABASE_URL).');
  const sql = createSqlClient(url);

  const stores = (await sql`
    SELECT id, slug, address, ubigeo, department, province, district, city,
           latitude, longitude
      FROM stores
     WHERE is_default = FALSE
     ORDER BY created_at ASC, id ASC
  `) as Array<Record<string, unknown>>;

  if (stores.length === 0) {
    console.info(JSON.stringify({ ok: true, stores: 0, message: 'No hay tiendas para mover.' }));
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = join(process.cwd(), 'backups');
  mkdirSync(backupDir, { recursive: true });
  const backupFile = join(backupDir, `stores-before-mancora-${stamp}.json`);
  writeFileSync(backupFile, JSON.stringify(stores, null, 2), 'utf8');

  let updated = 0;
  for (const [index, store] of stores.entries()) {
    const point = jitter(index);
    await sql`
      UPDATE stores
         SET ubigeo = ${UBIGEO_MANCORA},
             latitude = ${point.latitude}::float8,
             longitude = ${point.longitude}::float8,
             location_source = 'legacy_zone',
             location_updated_at = NOW(),
             updated_at = NOW()
       WHERE id = ${String(store.id)}::uuid
         AND is_default = FALSE
    `;
    updated += 1;
  }

  const check = (await sql`
    SELECT department, province, district, COUNT(*)::int AS stores
      FROM stores
     WHERE is_default = FALSE
     GROUP BY department, province, district
     ORDER BY stores DESC
  `) as Array<Record<string, unknown>>;

  console.info(
    JSON.stringify(
      { ok: true, updated, backupFile, distribution: check },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error('[move-stores-to-mancora] falló', error);
  process.exitCode = 1;
});
