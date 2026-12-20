#!/usr/bin/env node
/**
 * scripts/restore-db.mjs — descifra y restaura un respaldo de UMANTAI.
 *
 * Por seguridad, sólo restaura en localhost salvo que se pase --allow-remote.
 * En bases remotas (p. ej. un Neon nuevo) confirmar dos veces el destino antes
 * de ejecutar: pg_restore usa --clean, que borra los objetos existentes.
 *
 * Uso:
 *   node --env-file=.env.local scripts/restore-db.mjs \
 *     --file=backups/umantai-<UTC>.dump.enc \
 *     --target=postgresql://postgres:postgres@localhost:55433/umantai_restore
 *
 * Uso contra un Neon nuevo (recuperación real):
 *   node --env-file=.env.local scripts/restore-db.mjs \
 *     --file=... --target="postgresql://..." --allow-remote
 *
 * Variables:
 *   BACKUP_ENCRYPTION_KEY   Clave base64 de 32 bytes usada al respaldar
 *   PG_RESTORE_BIN          Ruta a pg_restore (default: .tools/pg17/... o PATH)
 */

import { createDecipheriv, createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  console.error(`restore-db: ${message}`);
  process.exit(1);
}

const file = arg('file');
const target = arg('target');
if (!file) fail('falta --file=<archivo.dump.enc>');
if (!target) fail('falta --target=<postgresql://...>');
if (!existsSync(file)) fail(`no existe el archivo ${file}`);

let parsed;
try {
  parsed = new URL(target);
} catch {
  fail('--target no es una URL válida');
}
if (!/^postgres(ql)?:$/.test(parsed.protocol)) fail('--target debe ser postgresql://');

const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const allowRemote = process.argv.includes('--allow-remote');
if (!localHosts.has(parsed.hostname) && !allowRemote) {
  fail('el destino no es local; agregá --allow-remote sólo si estás seguro (pg_restore borra objetos existentes)');
}

const keyRaw = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
if (!keyRaw) fail('falta BACKUP_ENCRYPTION_KEY');
const key = Buffer.from(keyRaw, 'base64');
if (key.length !== 32) fail('BACKUP_ENCRYPTION_KEY debe decodificar a 32 bytes');

const encrypted = readFileSync(file);
const shaFile = `${file}.sha256`;
if (existsSync(shaFile)) {
  const expected = readFileSync(shaFile, 'utf8').trim().split(/\s+/)[0];
  const actual = createHash('sha256').update(encrypted).digest('hex');
  if (expected !== actual) fail('el sha256 no coincide con el archivo .sha256');
} else {
  console.warn('restore-db: no se encontró .sha256; continúa sin verificación de integridad');
}

if (encrypted.length < BACKUP_MAGIC.length + 28) fail('archivo cifrado demasiado corto');
if (!encrypted.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) {
  fail('el archivo no tiene el formato de respaldo de UMANTAI');
}

const ivStart = BACKUP_MAGIC.length;
const iv = encrypted.subarray(ivStart, ivStart + 12);
const tag = encrypted.subarray(ivStart + 12, ivStart + 28);
const ciphertext = encrypted.subarray(ivStart + 28);

let plaintext;
try {
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(BACKUP_MAGIC);
  decipher.setAuthTag(tag);
  plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
} catch {
  fail('no se pudo descifrar: BACKUP_ENCRYPTION_KEY incorrecta o archivo dañado');
}

const exe = process.platform === 'win32' ? 'pg_restore.exe' : 'pg_restore';
const candidates = [
  process.env.PG_RESTORE_BIN,
  path.join(process.cwd(), '.tools', 'pg17', 'postgresql-17.12.0-x86_64-pc-windows-msvc', 'bin', exe),
  path.join(process.cwd(), '.tools', 'pgsql', 'bin', exe),
  'pg_restore',
].filter(Boolean);

let bin = null;
for (const candidate of candidates) {
  const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
  if (probe.status === 0) {
    bin = candidate;
    console.log(`restore-db: usando ${(probe.stdout || '').trim()}`);
    break;
  }
}
if (!bin) fail('pg_restore no está disponible (definí PG_RESTORE_BIN)');

const tempDir = mkdtempSync(path.join(tmpdir(), 'umantai-restore-'));
const plainDump = path.join(tempDir, 'restore.dump');
try {
  writeFileSync(plainDump, plaintext);
  const env = {
    ...process.env,
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || '5432',
    PGUSER: decodeURIComponent(parsed.username || 'postgres'),
    PGPASSWORD: decodeURIComponent(parsed.password || ''),
    PGDATABASE: decodeURIComponent(parsed.pathname.replace(/^\//, '') || 'postgres'),
    PGSSLMODE: parsed.searchParams.get('sslmode') || 'prefer',
    PGCONNECT_TIMEOUT: process.env.PGCONNECT_TIMEOUT || '20',
    PGAPPNAME: 'umantai-restore',
  };

  const result = spawnSync(
    bin,
    [
      '--clean',
      '--if-exists',
      '--no-owner',
      '--no-privileges',
      '--single-transaction',
      '--exit-on-error',
      '--dbname',
      env.PGDATABASE,
      plainDump,
    ],
    { env, stdio: ['ignore', 'inherit', 'inherit'] },
  );
  if (result.status !== 0) fail(`pg_restore falló (código ${result.status ?? result.error?.message ?? 'desconocido'})`);
  console.log(`restore-db: restauración completa en ${parsed.hostname}:${env.PGPORT}/${env.PGDATABASE}`);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
