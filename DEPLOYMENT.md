# Despliegue en Vercel + Neon

Runbook del hosting. **Vercel publica la producción y Neon guarda la base.**

- Ramas del repo: `main` (lo que ve el público) y `dev` (trabajo diario). Todo cambio se hace en `dev`; nunca directo en `main`.
- El plan es **Vercel Hobby**: no se duerme por inactividad, así que `umantai.com` responde siempre.
- La base es **Neon** (Postgres 17). Neon sí suspende el cómputo tras un rato sin tráfico y despierta en el primer request (cientos de milisegundos), que es aceptable aquí.
- El despliegue de producción se hace **con la CLI**, no con git: `vercel.json` fija `git.deploymentEnabled: false`.

## 1. Cuentas y CLIs

```bash
npx vercel login          # una vez; la sesión queda guardada
npx vercel whoami         # usuario autenticado
npx vercel teams ls       # scope donde vive el proyecto
```

Para la base se usa `neonctl` (o la consola de Neon):

```bash
npx neonctl auth
npx neonctl projects list
```

## 2. Base de datos (Neon)

Proyecto **`UmantaiNeon`** (`weathered-resonance-10538308`), región `aws-us-east-1`, base `neondb`, Postgres 17.

Neon entrega dos cadenas, y no son intercambiables:

| Uso | Host | Variable |
|---|---|---|
| Runtime (app, Better Auth, imágenes) | `...-pooler...neon.tech` | `POSTGRES_URL`, `DATABASE_URL` |
| Migraciones, seeds, dumps, Payload | `ep-....neon.tech` (directa) | `POSTGRES_URL_NON_POOLING` |

Reglas que no se negocian en serverless:

- `PGPOOL_MAX=1`. Cada instancia de función abre una sola conexión TCP; el resto lo multiplexa el pooler.
- Las migraciones **nunca** van por el pooler: usan la cadena directa.
- El runtime usa el driver HTTP de Neon automáticamente (`lib/db-driver.server.ts` elige Neon cuando el host termina en `.neon.tech`). No hace falta fijar `DB_DRIVER`; si se fija, debe ser `neon`.

## 3. Variables de entorno (Vercel → Production)

Se cargan en **Project → Settings → Environment Variables** (Production). Nunca se commitean valores; `.env.example` documenta los nombres.

| Grupo | Variables |
|---|---|
| Base de datos | `POSTGRES_URL`, `DATABASE_URL`, `POSTGRES_URL_NON_POOLING`, `PGPOOL_MAX=1` |
| Entorno | `APP_ENV=production`, `NEXT_PUBLIC_SITE_URL=https://umantai.com`, `NEXT_PUBLIC_SERVER_URL`, `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL=https://umantai.com` |
| Secretos | `PAYLOAD_SECRET`, `BETTER_AUTH_SECRET`, `CRON_SECRET` (32 bytes aleatorios cada uno) |
| Correo | `RESEND_API_KEY` |
| Imágenes | `MEDIA_DRIVER=db` (los binarios van a `media_assets`; pasar a `r2` si crece) |
| WhatsApp | `NEXT_PUBLIC_WHATSAPP_SUPPORT_PHONE`, `NEXT_PUBLIC_WHATSAPP_SALES_PHONE` y sus mensajes |
| Rate limiting (opcional) | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |

`APP_ENV=production` es lo que habilita indexación, cookies seguras y verificación de correo. Sin él, el sitio se comporta como staging.

Sin las variables de Upstash el límite de tasa corre en memoria: es correcto con una sola instancia, pero en Vercel cada instancia lleva su propia cuenta (el límite efectivo se multiplica). Con ambas definidas, `lib/rate-limit.server.ts` usa Redis y el cupo pasa a ser global, sin tocar las rutas.

## 4. Esquema

Dos juegos de migraciones, en este orden:

```bash
# 1. Tablas de la plataforma (db/migrations/001…029, idempotentes)
node --import tsx scripts/apply-migrations.ts

# 2. Tablas de Payload, aisladas en el esquema `payload`
npm run payload:migrate

# 3. Datos de prueba / demo (idempotentes)
npm run seed:platform
npm run seed:inventory
```

- `apply-migrations.ts` se niega a correr con `APP_ENV=production` salvo `--allow-production`.
- **Payload vive en su propio esquema (`payload`), no en `public`.** Su colección `users` (login del CMS) chocaría con `users` de Better Auth (`db/migrations/012_auth.sql`). El adaptador se configura con `schemaName: 'payload'` en `payload.config.ts`, y las migraciones de `migrations/` califican cada tabla (`"payload"."products"`, etc.).
- La migración inicial de Payload crea el esquema si no existe, así que se puede aplicar sobre una base vacía.

## 5. Publicar

El proyecto se llama **`umantai`** en el team `juancallerosales19-gmailcoms-projects`. El link local vive en `.vercel/project.json` (gitignored).

```bash
npx vercel link --yes            # solo la primera vez, o tras mover el proyecto
npx vercel --prod --archive=tgz  # build remoto + deploy de producción
```

- **`--archive=tgz` es obligatorio.** Sin él la CLI sube archivo por archivo y el deploy tarda muchísimo con conexiones lentas.
- **`.vercelignore` es obligatorio.** Vercel rechaza subidas de más de 15 000 archivos (`files should NOT have more than 15000 items`); el archivo excluye `.tools`, `.agents`, `.next`, `.env*`, `node_modules` y cachés locales.
- El build corre en Linux (Vercel), no en Windows: el empaquetado de `proxy.ts` falla localmente por rutas.
- Región: `iad1` (`vercel.json`). Neon está en `us-east-1`, así que la función y la base quedan en la misma zona.

Verificación después de publicar:

```bash
curl -s https://umantai.com/api/health
# {"ok":true,...,"environment":"production","database":{"reachable":true,"type":"neon"}}
```

Luego, a mano: `/` (home), `/<tienda>` (vitrina), `/negocio/<storeId>` (panel), `/admin` (bandeja), `/cms` (Payload) e `/ingresar`.

## 6. Dominio `umantai.com`

La zona DNS sigue en **Cloudflare** (`cloe.ns.cloudflare.com`, `vern.ns.cloudflare.com`); no se delega a Vercel.

Registros que Vercel pide (Project → Domains, o `npx vercel domains verify umantai.com`):

| Tipo | Nombre | Valor | Proxy |
|---|---|---|---|
| CNAME | `@` | `6f93b661839162ea.vercel-dns-017.com` | DNS only |
| CNAME | `www` | `6f93b661839162ea.vercel-dns-017.com` | DNS only |

- El apex como CNAME funciona porque Cloudflare hace *CNAME flattening*; Vercel lo verifica como `A`.
- El proxy naranja debe quedar **desactivado**: con proxy, Let's Encrypt no valida el dominio.
- `www` responde 308 hacia `https://umantai.com` (redirect configurado en el proyecto).
- **No tocar los registros de correo**: `send`, `rsend`, `resend._domainkey` y `_dmarc` son de Resend y no tienen relación con el hosting.

Verificación:

```bash
npx vercel domains verify umantai.com
curl -sI https://umantai.com        # 200, certificado válido
curl -sI https://www.umantai.com    # 308 → https://umantai.com/
```

## 7. CMS (`/cms`)

- La app del sitio vive en `app/(site)` y el CMS en `app/(payload)`, cada uno con su layout raíz: Payload renderiza su propio `<html>` y no puede compartir el layout de la tienda.
- La API REST de Payload está en `/api/payload/*`; `routes.api` en `payload.config.ts` debe coincidir con ese montaje.
- El import map (`app/(payload)/cms/importMap.js`) se regenera con `npx payload generate:importmap` cuando se agregan componentes al admin.
- El primer usuario del CMS se crea en `/cms/create-first-user`; `PAYLOAD_SECRET` firma su sesión.

## 8. Cron

`/api/cron/*` exige `Authorization: Bearer <CRON_SECRET>`. Lo dispara Vercel Cron (`vercel.json`, diario a las 03:00 UTC) y también puede dispararse desde GitHub Actions con el mismo secreto.

## 9. Riesgos conocidos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Upload de la CLI > 15 000 archivos | El deploy falla antes de construir | `.vercelignore` + `--archive=tgz` |
| Neon Free suspende el cómputo sin tráfico | Primer request lento (~1 s) | Aceptable; el cron diario lo mantiene despierto |
| `POSTGRES_URL` (pooler) en migraciones | Errores de prepared statements / timeouts | Migraciones solo con `POSTGRES_URL_NON_POOLING` |
| `PAYLOAD_SECRET` ausente en producción | El build falla a propósito | Cargarlo en Production (32 bytes aleatorios) |
| Imágenes en `media_assets` (`MEDIA_DRIVER=db`) | Consume almacenamiento de Neon | Pasar a `r2` cuando crezca |
| `git.deploymentEnabled: false` | Un push no publica nada | Publicar siempre con `vercel --prod` |

## 10. Rollback

Producción: **Vercel → Deployments → deployment anterior → Promote to Production**, o `npx vercel rollback`. La base no se revierte sola: si el cambio incluyó migraciones, aplicar el `.down.sql`/`migrate:down` correspondiente antes de promover.
