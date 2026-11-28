/**
 * scripts/migrate-payment-proofs.ts — comprobantes antiguos fuera de R2.
 *
 * Hasta `fix(payment-proof)` los comprobantes se subían como `store_banner/…`
 * al driver `r2`, y `R2_PUBLIC_BASE_URL` los servía por su dominio público: la
 * URL viajaba por correo y quedaba en historiales y logs, así que cualquiera
 * con el enlace veía el pago. Ahora se guardan como `private/…` en la base.
 *
 * Este script, por cada pedido con `metadata.paymentProof`:
 *
 *   1. deriva la key del asset (campo `key`, `/api/media/<key>` o la URL
 *      pública de R2);
 *   2. copia el binario a `media_assets` como `private/store_banner/…` con
 *      driver `db` (si ya estaba en la base, lo copia dentro del motor);
 *   3. repunta `paymentProof.key` / `paymentProof.url` a la ruta autenticada
 *      del panel;
 *   4. borra el objeto público de R2 y archiva la fila vieja.
 *
 * Es idempotente: un comprobante que ya apunta a `private/` se saltea. Si el
 * borrado en R2 falla, la key vieja queda en `paymentProof.legacyKey` y la
 * próxima corrida reintenta el borrado sin volver a copiar nada.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/migrate-payment-proofs.ts
 *   node --env-file=.env.local --import tsx scripts/migrate-payment-proofs.ts --apply
 *
 * Sin `--apply` es un simulacro: no escribe ni borra nada. El borrado de
 * objetos es irreversible, por eso la escritura se pide explícitamente.
 */

import { randomUUID } from 'node:crypto';

import { getDatabaseUrl } from '../lib/db';
import { isPlatformDbConfigured, requirePlatformSql } from '../lib/platform-db.server';
import {
  isPrivateMediaKey,
  paymentProofKeyFromMetadata,
  paymentProofRoute,
} from '../lib/payment-proof';
import { deleteMediaObject, getMedia } from '../lib/storage.server';

const APPLY = process.argv.includes('--apply');

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

interface Summary {
  scanned: number;
  migrated: number;
  relinked: number;
  alreadyPrivate: number;
  missingKey: number;
  missingAsset: number;
  missingStore: number;
  missingBinary: number;
  deleteFailed: number;
  r2NotConfigured: number;
  cleanedLeftovers: number;
}

interface OrderRow extends Record<string, unknown> {
  id: string;
  store_id: string | null;
  metadata: Record<string, unknown> | null;
}

interface AssetRow extends Record<string, unknown> {
  id: string;
  mime: string;
  storage_driver: string;
  created_by_user_id: string | null;
}

function r2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim() &&
      process.env.R2_BUCKET?.trim(),
  );
}

function publicBaseUrl(): string | null {
  return process.env.R2_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || null;
}

function newPrivateKey(storeId: string, mime: string): string {
  const extension = EXTENSION_BY_MIME[mime] ?? 'jpg';
  return `private/store_banner/${storeId}/${randomUUID()}.${extension}`;
}

/** Deja el pedido apuntando a la copia privada y recuerda la key a borrar. */
async function pointOrderToPrivateCopy(
  orderId: string,
  key: string,
  storeId: string,
  legacyKey: string,
): Promise<void> {
  const sql = requirePlatformSql();
  await sql`
    UPDATE orders
       SET metadata = jsonb_set(
             jsonb_set(
               jsonb_set(
                 metadata,
                 '{paymentProof,key}',
                 to_jsonb(${key}::text),
                 true
               ),
               '{paymentProof,url}',
               to_jsonb(${paymentProofRoute(storeId, orderId)}::text),
               true
             ),
             '{paymentProof,legacyKey}',
             to_jsonb(${legacyKey}::text),
             true
           ),
           updated_at = NOW()
     WHERE id = ${orderId}::uuid
  `;
}

/** Quita `legacyKey` una vez que el objeto público ya no existe. */
async function forgetLegacyKey(orderId: string): Promise<void> {
  const sql = requirePlatformSql();
  await sql`
    UPDATE orders
       SET metadata = metadata #- '{paymentProof,legacyKey}',
           updated_at = NOW()
     WHERE id = ${orderId}::uuid
  `;
}

async function archiveAsset(assetId: string): Promise<void> {
  const sql = requirePlatformSql();
  await sql`
    UPDATE media_assets
       SET archived_at = COALESCE(archived_at, NOW())
     WHERE id = ${assetId}::uuid
  `;
}

async function main() {
  if (!isPlatformDbConfigured() || !getDatabaseUrl()) {
    throw new Error('Falta la URL de PostgreSQL (DATABASE_URL).');
  }
  const sql = requirePlatformSql();

  // Falla temprano y explicado sobre un esquema viejo: esta migración necesita
  // la tienda del pedido y `media_assets` para poder copiar el binario.
  const schema = (await sql`
    SELECT
      (SELECT count(*) FROM information_schema.columns
        WHERE table_name = 'orders' AND column_name = 'store_id')::int AS orders_store_id,
      to_regclass('public.media_assets') IS NOT NULL AS media_assets
  `) as Array<Record<string, unknown>>;
  if (!Number(schema[0]?.orders_store_id) || !schema[0]?.media_assets) {
    throw new Error(
      'La base no tiene el esquema de plataforma (orders.store_id / media_assets). ' +
        'Aplicá db/migrations/014_store_scoping.sql y 016_multi_store_catalog.sql antes de migrar comprobantes.',
    );
  }

  const summary: Summary = {
    scanned: 0,
    migrated: 0,
    relinked: 0,
    alreadyPrivate: 0,
    missingKey: 0,
    missingAsset: 0,
    missingStore: 0,
    missingBinary: 0,
    deleteFailed: 0,
    r2NotConfigured: 0,
    cleanedLeftovers: 0,
  };

  // 1) Reintento de borrados pendientes de una corrida anterior.
  const leftovers = (await sql`
    SELECT id, store_id, metadata
      FROM orders
     WHERE jsonb_typeof(metadata -> 'paymentProof') = 'object'
       AND metadata -> 'paymentProof' ->> 'legacyKey' IS NOT NULL
  `) as OrderRow[];

  for (const order of leftovers) {
    const legacyKey = String(
      (order.metadata?.paymentProof as Record<string, unknown> | undefined)?.legacyKey ?? '',
    );
    if (!legacyKey) continue;

    if (!APPLY) {
      console.info(`[proofs] (simulacro) borraría ${legacyKey} de R2`);
      continue;
    }
    if (!r2Configured()) {
      console.warn(`[proofs] ${order.id}: falta config de R2 para borrar ${legacyKey}`);
      summary.r2NotConfigured += 1;
      continue;
    }

    try {
      const deleted = await deleteMediaObject(legacyKey);
      await sql`
        UPDATE media_assets
           SET archived_at = COALESCE(archived_at, NOW())
         WHERE object_key = ${legacyKey}
      `;
      await forgetLegacyKey(order.id);
      summary.cleanedLeftovers += 1;
      console.info(`[proofs] ${order.id}: objeto público ${legacyKey} ${deleted ? 'borrado' : 'ya no existía'}`);
    } catch (error) {
      summary.deleteFailed += 1;
      console.error(`[proofs] ${order.id}: no se pudo borrar ${legacyKey}`, error);
    }
  }

  // 2) Migración de cada comprobante que todavía apunta a una key pública.
  const orders = (await sql`
    SELECT id, store_id, metadata
      FROM orders
     WHERE jsonb_typeof(metadata -> 'paymentProof') = 'object'
     ORDER BY created_at ASC
  `) as OrderRow[];

  for (const order of orders) {
    summary.scanned += 1;

    const key = paymentProofKeyFromMetadata(order.metadata, { publicBaseUrl: publicBaseUrl() });
    if (!key) {
      summary.missingKey += 1;
      console.warn(`[proofs] ${order.id}: comprobante sin key derivable`);
      continue;
    }
    if (isPrivateMediaKey(key)) {
      summary.alreadyPrivate += 1;
      continue;
    }
    if (!order.store_id) {
      summary.missingStore += 1;
      console.warn(`[proofs] ${order.id}: pedido sin tienda, no se puede migrar ${key}`);
      continue;
    }

    const assetRows = (await sql`
      SELECT id, mime, storage_driver, created_by_user_id
        FROM media_assets
       WHERE object_key = ${key}
       LIMIT 1
    `) as AssetRow[];
    const asset = assetRows[0];
    if (!asset) {
      summary.missingAsset += 1;
      console.warn(`[proofs] ${order.id}: no hay fila en media_assets para ${key}`);
      continue;
    }
    const nextKey = newPrivateKey(order.store_id, asset.mime);
    const inR2 = asset.storage_driver === 'r2';

    if (!APPLY) {
      console.info(
        `[proofs] (simulacro) ${order.id}: ${key} → ${nextKey}` +
          `${inR2 ? ' y borraría el objeto público' : ''}`,
      );
      continue;
    }

    if (inR2 && !r2Configured()) {
      summary.r2NotConfigured += 1;
      console.warn(`[proofs] ${order.id}: ${key} vive en R2 y faltan credenciales`);
      continue;
    }

    try {
      if (inR2) {
        const media = await getMedia(key);
        if (!media) {
          summary.missingBinary += 1;
          console.warn(`[proofs] ${order.id}: el objeto ${key} no se pudo leer de R2`);
          continue;
        }
        await sql`
          INSERT INTO media_assets (
            scope, object_key, mime, size_bytes, data, storage_driver,
            store_id, created_by_user_id
          ) VALUES (
            'store_banner', ${nextKey}, ${media.mime}, ${media.bytes.byteLength},
            ${Buffer.from(media.bytes)}, 'db',
            ${order.store_id}::uuid, ${asset.created_by_user_id}
          )
        `;
        summary.migrated += 1;
      } else {
        // Ya está en la base: la copia la hace el motor, sin bajar el binario.
        const inserted = (await sql`
          INSERT INTO media_assets (
            scope, object_key, mime, size_bytes, data, storage_driver,
            store_id, created_by_user_id
          )
          SELECT 'store_banner', ${nextKey}, mime, size_bytes, data, 'db',
                 store_id, created_by_user_id
            FROM media_assets
           WHERE id = ${asset.id}::uuid AND data IS NOT NULL
          RETURNING id
        `) as Array<Record<string, unknown>>;
        if (!inserted[0]) {
          summary.missingBinary += 1;
          console.warn(`[proofs] ${order.id}: la fila ${asset.id} no tiene binario`);
          continue;
        }
        summary.relinked += 1;
      }

      await pointOrderToPrivateCopy(order.id, nextKey, order.store_id, key);

      // Primero el objeto, después el registro: si R2 falla, `legacyKey` queda
      // guardada y la próxima corrida reintenta el borrado.
      if (inR2) {
        try {
          const deleted = await deleteMediaObject(key);
          await forgetLegacyKey(order.id);
          console.info(
            `[proofs] ${order.id}: ${key} → ${nextKey}; objeto público ${deleted ? 'borrado' : 'ya no existía'}`,
          );
        } catch (error) {
          summary.deleteFailed += 1;
          console.error(`[proofs] ${order.id}: copiado, pero no se pudo borrar ${key}`, error);
        }
      } else {
        await forgetLegacyKey(order.id);
        console.info(`[proofs] ${order.id}: ${key} → ${nextKey}`);
      }

      await archiveAsset(asset.id);
    } catch (error) {
      console.error(`[proofs] ${order.id}: falló la migración de ${key}`, error);
      process.exitCode = 1;
    }
  }

  // Un comprobante sin copia privada sigue público: que la corrida lo grite.
  if (summary.missingAsset > 0 || summary.missingBinary > 0 || summary.deleteFailed > 0) {
    process.exitCode = 1;
  }

  const mode = APPLY ? 'aplicado' : 'simulacro (usá --apply para escribir)';
  console.info(
    `[proofs] ${mode}: pedidos=${summary.scanned} copiados=${summary.migrated} ` +
      `relinkeados=${summary.relinked} yaPrivados=${summary.alreadyPrivate} ` +
      `sinKey=${summary.missingKey} sinAsset=${summary.missingAsset} ` +
      `sinTienda=${summary.missingStore} sinBinario=${summary.missingBinary} ` +
      `borradoPendiente=${summary.deleteFailed} sinR2=${summary.r2NotConfigured} ` +
      `limpiados=${summary.cleanedLeftovers}`,
  );
}

main().catch((error) => {
  console.error('[proofs] falló la migración', error);
  process.exitCode = 1;
});
