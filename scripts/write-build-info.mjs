#!/usr/bin/env node
/**
 * scripts/write-build-info.mjs — sella el build que se está compilando.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUÉ EXISTE
 *
 *  Las variables del entorno de ejecución pueden quedar desfasadas del código
 *  que realmente corre. Resolver el commit en tiempo de build evita que el
 *  health muestre un SHA viejo.
 *
 *  La solución no depende de la plataforma: se resuelve el commit en TIEMPO DE
 *  BUILD (cuando el repo y el commit correctos están a mano) y se escribe un
 *  manifiesto JSON que se importa en el bundle. En runtime se lee ese valor
 *  embebido, así que el health siempre identifica el build que está corriendo,
 *  sin llamadas externas y sin secretos.
 *
 *  Orden de resolución del commit:
 *   1. BUILD_COMMIT         (explícito; CI o un deploy que quiera fijarlo)
 *   2. VERCEL_GIT_COMMIT_SHA
 *   3. `git rev-parse HEAD` (build local con repo)
 *
 *  `GIT_COMMIT_SHA` / `GIT_COMMIT` YA NO SE LEEN. Eran variables manuales que
 *  quedaban viejas. Un SHA viejo es peor que ninguno.
 *
 *  Sin commit disponible (build sin `.git` y sin variables de Git),
 *  `commit: null` y el artefacto queda identificado por `buildId` (timestamp del
 *  build) + `deploymentId` del entorno. Nunca se inventa un SHA.
 *
 *  Uso: `node scripts/write-build-info.mjs` (lo lanza `npm run build` vía
 *  `prebuild`). Escribe `lib/build-info.generated.json`.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'lib', 'build-info.generated.json');

const COMMIT_SOURCES = ['BUILD_COMMIT', 'VERCEL_GIT_COMMIT_SHA'];

function readEnv(name) {
  const value = process.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function commitFromEnv() {
  for (const name of COMMIT_SOURCES) {
    const value = readEnv(name);
    if (value) return { commit: value, commitSource: name };
  }
  return null;
}

function commitFromGit() {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5_000,
    }).trim();
    return sha ? { commit: sha, commitSource: 'git' } : null;
  } catch {
    // Sin git (imagen de build sin .git): no es un error, el commit queda null.
    return null;
  }
}

function shortSha(commit) {
  return commit ? commit.slice(0, 7) : 'nogit';
}

const resolved = commitFromEnv() ?? commitFromGit();
const builtAt = new Date().toISOString();

/**
 * Id único del build. `BUILD_ID` permite fijarlo desde la plataforma; si no,
 * timestamp + sha corto: cambia en cada build aunque el commit no cambie.
 */
const buildId = readEnv('BUILD_ID') || `${builtAt.replace(/[-:.TZ]/g, '').slice(0, 14)}-${shortSha(resolved?.commit)}`;

const manifest = {
  buildId,
  commit: resolved?.commit ?? null,
  commitSource: resolved?.commitSource ?? 'none',
  builtAt,
  // En Vercel el id de deployment se resuelve en runtime; se deja null en el
  // manifiesto porque no está definido al compilar.
  deploymentId: null,
  snapshotId: null,
};

mkdirSync(path.dirname(OUT_FILE), { recursive: true });
writeFileSync(OUT_FILE, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(
  `[build-info] build ${manifest.buildId} · commit ${manifest.commit ?? 'desconocido'} (${manifest.commitSource})` +
    (manifest.deploymentId ? ` · deployment ${manifest.deploymentId}` : ''),
);
