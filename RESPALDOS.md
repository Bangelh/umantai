# Respaldos y restauración — UMANTAI

## Qué se respalda y dónde

- **Base de datos PostgreSQL 17 (Neon):** todo el negocio (usuarios, tiendas, catálogo, pedidos, suscripciones, reclamos, mensajes) **y las imágenes subidas**, porque hoy `MEDIA_DRIVER=db` guarda los binarios en `media_assets`.
- **Respaldo automático diario:** repositorio privado de GitHub `JuanCall/umantai-backups`. La tarea corre todos los días a las **02:15 hora de Lima (07:15 UTC)** y también se puede lanzar a mano. El dump se cifra con AES-256-GCM antes de subirlo; GitHub guarda el artefacto cifrado **90 días**.
- **Archivos estáticos y código:** están en GitHub (`Bangelh/umantai`).
- **Variables de entorno:** no se guardan en el respaldo automático. Copiarlas a un gestor de contraseñas (ver `ENVIRONMENT_VARIABLES.md` / `.env.example`); las claves reales viven en Vercel y en GitHub Secrets.

> Si algún día se pasa `MEDIA_DRIVER=r2`, hay que agregar al respaldo la copia del bucket de Cloudflare R2. Hoy no aplica porque las 82 imágenes (5,2 MB) están en la base.

## Restaurar (probar primero en local)

Requisitos: `gh` logueado como dueño del repo, Node 22 y `pg_restore` 17 (el repo trae uno portable en `.tools/pg17`; si no, `PG_RESTORE_BIN`).

1. Descargar el último respaldo cifrado:

   ```bash
   gh run list -R JuanCall/umantai-backups --workflow backup.yml --limit 5
   gh run download -R JuanCall/umantai-backups <RUN_ID> -n umantai-daily-backup -D backups
   ```

2. Restaurar en una base local vacía (la clave está en `.env.local` como `BACKUP_ENCRYPTION_KEY`):

   ```bash
   node --env-file=.env.local scripts/restore-db.mjs \
     --file=backups/umantai-<UTC>.dump.enc \
     --target=postgresql://postgres:postgres@localhost:55433/umantai_restore
   ```

3. Verificar conteos (tiendas, productos, pedidos, usuarios, `media_assets`) contra producción.

## Restaurar en producción si se perdió el servidor

1. Crear una base **nueva** en Neon (PostgreSQL 17) y copiar su cadena directa (`POSTGRES_URL_NON_POOLING`).
2. Recuperar la clave `BACKUP_ENCRYPTION_KEY` desde el gestor de contraseñas.
3. Descargar el último artefacto con `gh run download` (paso 1 anterior).
4. Restaurar con `--allow-remote`:

   ```bash
   node --env-file=.env.local scripts/restore-db.mjs \
     --file=backups/umantai-<UTC>.dump.enc \
     --target="postgresql://USUARIO:CLAVE@NUEVO-HOST/neondb?sslmode=require" \
     --allow-remote
   ```

5. Actualizar en Vercel las variables `DATABASE_URL`, `POSTGRES_URL` y `POSTGRES_URL_NON_POOLING` con la base nueva; volver a cargar las demás variables desde el gestor de contraseñas. Redesplegar.
6. Comprobar login, catálogo, una imagen (`/api/media/...`), pedidos y panel `/admin`.
7. Volver a activar el respaldo diario: en GitHub → `JuanCall/umantai-backups` → Settings → Secrets → actualizar `POSTGRES_URL_NON_POOLING` con la base nueva; lanzar la tarea a mano y confirmar que termina en verde.

## Rotar la clave de cifrado

Generar una clave nueva (`openssl rand -base64 32`), actualizar `BACKUP_ENCRYPTION_KEY` en `.env.local` y en los Secrets del repo de respaldos, y lanzar un respaldo manual. Los respaldos viejos seguirán necesitando la clave anterior.
