#!/usr/bin/env node
/**
 * scripts/backup-db.mjs — respaldo completo de PostgreSQL cifrado.
 *
 * Incluye TODO lo que vive en la base: usuarios, tiendas, catálogo, pedidos,
 * suscripciones, reclamos y también las imágenes subidas (`media_assets`, hoy
 * con `MEDIA_DRIVER=db`). Genera un dump custom de pg_dump, lo cifra con
 * AES-256-GCM y borra el archivo plano.
 *
 * Uso local:
 *   node --env-file=.env.local scripts/backup-db.mjs --out=backups
 *
 * Variables:
 *   PG_DUMP_URL                 URL de conexión (default: POSTGRES_URL_NON_POOLING → DATABASE_URL)
 *   PG_DUMP_BIN                 Ruta a pg_dump (default: .tools/pg17/... o .tools/pgsql/bin o PATH)
 *   BACKUP_ENCRYPTION_KEY       Clave base64 de 32 bytes (obligatoria)
 *
 * Salida:
 *   umantai-<UTC>.dump.enc      Dump cifrado (magic + IV + tag + ciphertext)
 *   umantai-<UTC>.dump.enc.sha256
 *   umantai-<UTC>.manifest.json
 */

import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const BACKUP_MAGIC = Buffer.from('UMANTAI-BACKUP-V1');

function arg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.slice(2).find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

function fail(message) {
  console.error(`backup-db: ${message}`);
  process.exit(1);
}

function parseConnection(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail('la URL de conexión no es parseable');
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) fail('la URL debe ser postgresql://');
  return {
    host: parsed.hostname,
    port: parsed.port || '5432',
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || ''),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '') || 'postgres'),
    sslmode: parsed.searchParams.get('sslmode') || 'require',
  };
}

function encryptionKey() {
  const raw = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (!raw) fail('falta BACKUP_ENCRYPTION_KEY (clave base64 de 32 bytes)');
  let key;
  try {
    key = Buffer.from(raw, 'base64');
  } catch {
    fail('BACKUP_ENCRYPTION_KEY no es base64 válido');
  }
  if (key.length !== 32) fail('BACKUP_ENCRYPTION_KEY debe decodificar a 32 bytes');
  return key;
}

function findPgDump() {
  const exe = process.platform === 'win32' ? 'pg_dump.exe' : 'pg_dump';
  const candidates = [
    process.env.PG_DUMP_BIN,
    path.join(process.cwd(), '.tools', 'pg17', 'postgresql-17.12.0-x86_64-pc-windows-msvc', 'bin', exe),
    path.join(process.cwd(), '.tools', 'pgsql', 'bin', exe),
    'pg_dump',
  ].filter(Boolean);
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) return { bin, version: (probe.stdout || '').trim() };
  }
  fail('pg_dump no está disponible (definí PG_DUMP_BIN)');
}

const outDir = path.resolve(arg('out') || 'backups');
const url = process.env.PG_DUMP_URL || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
if (!url) fail('falta PG_DUMP_URL / POSTGRES_URL_NON_POOLING / DATABASE_URL');

const key = encryptionKey();
const conn = parseConnection(url);
const pgDump = findPgDump();
mkdirSync(outDir, { recursive: true });

const now = new Date();
const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const baseName = `umantai-${stamp}`;
const encPath = path.join(outDir, `${baseName}.dump.enc`);
const shaPath = `${encPath}.sha256`;
const manifestPath = path.join(outDir, `${baseName}.manifest.json`);

const tempDir = mkdtempSync(path.join(tmpdir(), 'umantai-backup-'));
const plainDump = path.join(tempDir, `${baseName}.dump`);

try {
  console.log(`backup-db: usando ${pgDump.version}`);
  const env = {
    ...process.env,
    PGHOST: conn.host,
    PGPORT: conn.port,
    PGUSER: conn.user,
    PGPASSWORD: conn.password,
    PGDATABASE: conn.database,
    PGSSLMODE: conn.sslmode,
    PGCONNECT_TIMEOUT: process.env.PGCONNECT_TIMEOUT || '20',
    PGAPPNAME: 'umantai-backup',
  };

  const dump = spawnSync(
    pgDump.bin,
    [
      '--format=custom',
      '--compress=9',
      '--no-owner',
      '--no-privileges',
      '--file',
      plainDump,
    ],
    { env, stdio: ['ignore', 'inherit', 'inherit'] },
  );
  if (dump.status !== 0) fail(`pg_dump falló (código ${dump.status ?? dump.error?.message ?? 'desconocido'})`);
  if (!existsSync(plainDump) || statSync(plainDump).size === 0) fail('pg_dump generó un archivo vacío');

  const plaintext = readFileSync(plainDump);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(BACKUP_MAGIC);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encrypted = Buffer.concat([BACKUP_MAGIC, iv, tag, ciphertext]);
  writeFileSync(encPath, encrypted);

  const sha256 = createHash('sha256').update(encrypted).digest('hex');
  writeFileSync(shaPath, `${sha256}  ${path.basename(encPath)}\n`);
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        createdAt: now.toISOString(),
        databaseHost: conn.host,
        databaseName: conn.database,
        pgDumpVersion: pgDump.version,
        format: 'pg_dump-custom',
        encryption: 'aes-256-gcm',
        file: path.basename(encPath),
        plainBytes: plaintext.length,
        encryptedBytes: encrypted.length,
        sha256,
        includesUploadedMedia: true,
        note: 'MEDIA_DRIVER=db guarda las imágenes en media_assets; si se pasa a R2, sincronizar también ese bucket.',
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `backup-db: ${path.basename(encPath)} (${encrypted.length} bytes) sha256=${sha256}`,
  );
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
