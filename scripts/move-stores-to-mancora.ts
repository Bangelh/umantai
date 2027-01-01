/**
 * scripts/move-stores-to-mancora.ts — reparte las tiendas reales por el centro de Máncora.
 *
 * · Destino: distrito Máncora (UBIGEO 200706, Talara, Piura).
 * · Corredor: desde la Comisaría PNP de Máncora (-4.106400, -81.053155)
 *   hasta el grifo Primax de la Panamericana Norte (-4.103306, -81.032323).
 * · Reparte los pines en zigzag a ambos lados del corredor, con separación
 *   pareja y sin salir de la zona urbana (nada en el mar).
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

// Comisaría PNP de Máncora (Calle Martín Waiss, Barrio Santa Rosa).
const START = { latitude: -4.1064, longitude: -81.053155 };
// Grifo Primax Máncora (Carretera Panamericana Norte, Leticia).
const END = { latitude: -4.103306, longitude: -81.032323 };

const MID_LAT = (START.latitude + END.latitude) / 2;
const METERS_PER_DEG_LAT = 111_320;
const METERS_PER_DEG_LNG = METERS_PER_DEG_LAT * Math.cos((MID_LAT * Math.PI) / 180);

// Vector del corredor en metros locales (este, norte) y su perpendicular.
const DX = (END.longitude - START.longitude) * METERS_PER_DEG_LNG;
const DY = (END.latitude - START.latitude) * METERS_PER_DEG_LAT;
const LENGTH = Math.hypot(DX, DY) || 1;
const PERP_EAST = -DY / LENGTH;
const PERP_NORTH = DX / LENGTH;

function distribute(index: number, total: number): { latitude: number; longitude: number } {
  // Posición pareja a lo largo del corredor, con un pequeño desvío para que no
  // queden todos sobre una misma línea recta.
  const fraction = (index + 0.5) / total;
  const t = 0.03 + fraction * 0.94;
  const alongJitterM = ((index * 53) % 21) - 10; // -10 .. +10 m
  const alongM = t * LENGTH + alongJitterM;

  // Zigzag a ambos lados del corredor, entre 28 m y 112 m.
  const side = index % 2 === 0 ? 1 : -1;
  const offsetM = side * (28 + ((index * 37) % 85));

  const eastM = alongM * (DX / LENGTH) + offsetM * PERP_EAST;
  const northM = alongM * (DY / LENGTH) + offsetM * PERP_NORTH;

  return {
    latitude: Number((START.latitude + northM / METERS_PER_DEG_LAT).toFixed(6)),
    longitude: Number((START.longitude + eastM / METERS_PER_DEG_LNG).toFixed(6)),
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
    const point = distribute(index, stores.length);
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
    SELECT department, province, district, COUNT(*)::int AS stores,
           ROUND(MIN(latitude)::numeric, 6) AS min_lat,
           ROUND(MAX(latitude)::numeric, 6) AS max_lat,
           ROUND(MIN(longitude)::numeric, 6) AS min_lng,
           ROUND(MAX(longitude)::numeric, 6) AS max_lng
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
