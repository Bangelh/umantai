# Despliegue en Vercel + Neon

Runbook del hosting. **Vercel publica la producción y Neon guarda la base.**

- Ramas del repo: `main` (lo que ve el público) y `dev` (trabajo diario). Todo cambio se hace en `dev`; nunca directo en `main`.
- El plan es **Vercel Hobby**: no se duerme por inactividad, así que `umantai.com` responde siempre.
- La base es **Neon** (Postgres 17). Neon sí suspende el cómputo tras un rato sin tráfico y despierta en el primer request (cientos de milisegundos), que es aceptable aquí.
- El despliegue lo hace **la GitHub App de Vercel en cada push**: preview en `dev`, producción en `main`. Hasta `2cc035b` estaba desenganchado con `git.deploymentEnabled: false`; `11dc2ef` lo revirtió y `vercel.json` ya no define esa clave. `npx vercel --prod` sigue sirviendo para publicar un commit concreto a mano.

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
| Pagos y suscripciones (Mercado Pago) | `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` (firma de webhooks); opcionales `MERCADOPAGO_BACK_URL_BASE=https://umantai.com` y `MERCADOPAGO_SANDBOX=false` |
| Planes | `BILLING_PROVIDER=mercadopago` (o `manual` en staging) y `BILLING_USD_TO_PEN=3.8` |
| Envío | `SHIPPING_FLAT_FEE_PEN=0` (tarifa plana de delivery; `0` o vacío = gratis; el servidor ignora el monto que manda el cliente) |
| Imágenes | `MEDIA_DRIVER=db` (los binarios van a `media_assets`; pasar a `r2` si crece) |
| WhatsApp | `NEXT_PUBLIC_WHATSAPP_SUPPORT_PHONE`, `NEXT_PUBLIC_WHATSAPP_SALES_PHONE` y sus mensajes; `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` y plantillas opcionales `WHATSAPP_TEMPLATE_NEW_ORDER`, `_READY`, `_DELIVERED`, `_REFUNDED` |
| Rate limiting (opcional) | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |

`APP_ENV=production` es lo que habilita indexación, cookies seguras y verificación de correo. Sin él, el sitio se comporta como staging.

Sin las variables de Upstash el límite de tasa corre en memoria: es correcto con una sola instancia, pero en Vercel cada instancia lleva su propia cuenta (el límite efectivo se multiplica). Con ambas definidas, `lib/rate-limit.server.ts` usa Redis y el cupo pasa a ser global, sin tocar las rutas.

## 4. Esquema

Dos juegos de migraciones, en este orden:

```bash
# 1. Tablas de la plataforma (db/migrations/001…035, idempotentes)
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
- `030_store_payouts.sql` crea `store_payouts`, `store_payout_items` y `record_store_payout()`; `031_store_payout_requests.sql` crea `store_payout_requests`. Ambas ya están aplicadas en producción.
- En producción se aplican con la cadena directa y `--allow-production` (o con `.tools/apply-sql.mjs`): `node --import tsx scripts/apply-migrations.ts 034 --allow-production`.
- `034_payment_webhook_event_queue.sql` agrega `event_id`, `event_type`, `processing_status`, `processed_at` y `processing_error` a `payment_webhook_events`, con índice único por `event_id`.
- `035_catalog_brands_categories.sql` crea `brands`, `categories` y `product_overrides` (idempotente), las tablas que usan `/api/brands` y `/api/categories`. Ya está aplicada en producción.

## 4.1 Mercado Pago (pagos y suscripciones)

- Cuenta de **Mercado Pago Perú** de UMANTAI. El token de producción (`APP_USR-…`) y el secreto de webhooks viven solo en Vercel (Production y Preview).
- **Webhook:** `https://umantai.com/api/payments/webhook`. En el panel de Mercado Pago (Tu aplicación → Webhooks) se registra esa URL y los eventos `payment`, `subscription_preapproval` y `subscription_authorized_payment`. El secreto de firma es obligatorio y debe ser el mismo que `MERCADOPAGO_WEBHOOK_SECRET`; sin secreto, sin firma o con `ts` fuera de 5 minutos el webhook responde 401.
- **Respuesta rápida:** el webhook valida firma, registra el aviso en `payment_webhook_events` y responde 200. El procesamiento (consultar Mercado Pago y confirmar el pedido o suscripción) corre después con `after()`. Un mismo `event_id` se procesa una sola vez; si falla queda con `processing_status='failed'` y `processing_error` para diagnóstico.
- **Pago de pedidos:** Checkout Pro. El monto sale del pedido guardado; el pedido se confirma solo cuando el webhook consulta el pago en la API y lo ve `approved`.
- **Suscripciones:** `preapproval` en soles (`BILLING_USD_TO_PEN` convierte el precio del plan). La tienda autoriza el débito mensual en Mercado Pago; no se guardan tarjetas.
- **Dinero de ventas en línea:** entra a la cuenta de Mercado Pago de UMANTAI. Los depósitos a tiendas son manuales (Yape, Plin o transferencia) y se registran en `/admin/pagos`; la tienda ve su saldo y puede pedir el depósito en `/negocio/<storeId>`.
- **Verificación tras un cambio:** sin firma el webhook responde `401`; en el carrito aparece Mercado Pago si el token está configurado; `/admin/pagos` responde 200 con sesión de plataforma.
- **Probado con dinero real:** pedido S/ 5.00 con Yape y reembolso total (stock devuelto, aviso a tienda por correo y WhatsApp); suscripción Starter S/ 15.00 con débito automático, activación por webhook, reembolso y cancelación. Ver `PRUEBAS-MANUALES.md`.
- **Pendiente de WhatsApp:** para que los avisos lleguen fuera de la ventana de 24 h, la cuenta de WhatsApp Business necesita tarjeta y plantillas aprobadas por Meta.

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
- Usuarios del CMS: rol `admin` gestiona contenido, usuarios y roles; rol `editor` solo gestiona contenido. Los usuarios nuevos quedan como `editor` por defecto y solo un `admin` puede crear o borrar usuarios. La migración `migrations/20261220_000000_users_role.ts` agrega la columna `payload.users.role`.
- `payload.config.ts` fija `serverURL` y `csrf` a la URL pública en producción; fuera de producción acepta `localhost` para las pruebas. La API vive en `/api/payload/*`.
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
| Deploy por push a `main` | Un merge publica producción sin pasar por `vercel --prod` | Revisar el estado `Vercel` del commit antes de mergear (§10) |
| `MERCADOPAGO_WEBHOOK_SECRET` ausente o incorrecto | Mercado Pago recibe 401 y no se confirman pagos | Copiar el secreto de la aplicación en Vercel y probar un pago de prueba |
| Reembolsos desde Mercado Pago | Si el webhook no llega o falla, el pedido sigue pagado y el stock no vuelve | El webhook `payment` con estado `refunded` o `charged_back` marca `refunded` y devuelve el stock solo (`refund_order`, migración 036). Revisar `payment_webhook_events` y reenviar el aviso desde Mercado Pago si hace falta. Solo aplica a reembolso total. |
| Token de prueba en producción | Pagos reales no aparecen | Usar `APP_USR-…` y `MERCADOPAGO_SANDBOX=false` en Production |
| Saldos de tiendas sin pagar | Deuda acumulada sin control | Revisar `/admin/pagos` y las solicitudes de depósito; registrar cada pago con su referencia |

## 10. Checks en GitHub

GitHub mezcla dos mecanismos en la lista de ramas: *check runs* (GitHub Actions y las GitHub Apps) y *commit statuses* (Vercel publica `Vercel` como estado, no como check run). En `main` y `dev` deben quedar en verde `ci`, `integration` y `Vercel`; cualquier otra entrada es una integración vieja que sigue enganchada al repo (§11).

| Check | Origen | `main` | `dev` |
|---|---|---|---|
| `ci` | Actions (`ci-cd.yml`): tipos, tests unitarios, lint de lo cambiado, build y `payload:migrate --help` | requerido | requerido |
| `integration` | Actions (`ci-cd.yml`): tests contra Postgres 17 efímero | requerido | requerido |
| `Vercel` | GitHub App de Vercel | requerido | requerido |
| `Vercel Preview Comments` | GitHub App de Vercel, solo en previews | — | presente |

- **Los jobs de Actions no despliegan**: `ci` e `integration` solo verifican. El despliegue lo hace la GitHub App de Vercel en cada push (§5): preview en `dev`, producción en `main` desde `11dc2ef`. `npx vercel --prod` sigue disponible para publicar un commit a mano.
- **Verde no significa útil.** `Supabase Preview` reporta `success` en `main` sobre un proyecto ajeno (§11). Lo que importa es que el check pertenezca a un pipeline que conservamos, no que esté en verde.
- **Nada bloquea el merge.** `main` y `dev` no tienen *branch protection* (la API devuelve 404), así que ningún check es requerido: un rojo es una señal para leer, no una puerta.
- El lint del job `ci` es incremental (solo archivos nuevos/modificados contra el merge-base, o contra `github.event.before` en push). No debe fallar por la deuda histórica.
- Un PR de `dev` → `main` cuenta además con el merge que dispara el mismo workflow ya sobre `main`; ambos commits deben quedar en verde.

## 11. Integraciones desconectadas

El repo pasó por varios hostings antes de Vercel + Neon. Las GitHub Apps de la tabla siguen publicando checks aunque el código ya no las use; hay que desinstalarlas para que la `×` desaparezca del listado de ramas.

| Integración | Check que publica | Situación |
|---|---|---|
| Cloudflare Workers and Pages | `Workers Builds: umantai` | Falla en cada push desde siempre, y no por un bug del código. Build `7f010db4-a094-420c-823e-81c7e7f41132` (commit `2086736`, rama `dev`, 2026-12-08): `npm run build` compila y pasa TypeScript, y muere en `Collecting page data` con `❌ Missing critical environment variables: - POSTGRES_URL or POSTGRES_URL_NON_POOLING or DATABASE_URL …` → `Failed to collect page data for /api/account/orders`. Es la validación de `lib/env.ts:131-141`, que aborta un build de producción sin base de datos: correcta. Había dos triggers, ambos con `environment_variables: {}` y creados el 2026-06-01: `Deploy default branch` (`c3414138…`, `main`, `npx wrangler deploy`) y `Deploy non-production branches` (`bbde900f…`, resto de ramas, `npx wrangler versions upload`); se borraron el 2026-12-09 (ver más abajo), así que el Worker ya no construye. El repo no tiene `wrangler.toml`, `open-next.config.ts` ni `@opennextjs/cloudflare`. El Worker `umantai` es el template del dashboard (2 deployments `dash_template` del 2026-06-01, `bindings: []`): nunca desplegó un build de Git. Cloudflare queda **solo como DNS** (§6). |
| Supabase | `Supabase Preview` | El proyecto enlazado (`xsjavlobjafqvjrlulua`) no es nuestro. Supabase no es dependencia: solo aparece en tests y docs. La base es Neon (§2). |
| Netlify | `Netlify` | Queda en `queued` sin runs. Stack retirado, no hay `netlify.toml`. |

Cómo sacarlas: **GitHub → repo → Settings → Integrations → GitHub Apps → Configure** sobre cada una y `Uninstall`/`Revoke`. Hace falta ser admin de la instalación (una cuenta con permisos sobre la GitHub App, no solo sobre el repo). Después de desconectar, se borran también desde el panel del proveedor: Cloudflare (Worker `umantai` + *Disconnect Git*), Supabase (desvincular el proyecto) y Netlify (desvincular el sitio). Los dos triggers de Cloudflare se borraron por API el 2026-12-09, sin tocar la GitHub App: `DELETE /accounts/a91810f9781cedd3a82123e71826fd4c/builds/triggers/bbde900f-7ba5-4e99-84d0-a3bc8909deb5` y `…/triggers/c3414138-c29d-431a-932f-388294c1949a` devolvieron `200 ok`, y `GET /builds/triggers` ahora responde `404 Not found`. Ese camino exige un token *user-owned* con **Workers Builds Configuration: Edit**; el token OAuth de `wrangler login` no sirve para esos endpoints (`10000 Authentication error`). La conexión del repo se borró igual por API (`DELETE /accounts/a91810f9781cedd3a82123e71826fd4c/builds/repos/connections/28d58f63-9f2f-4a73-b5c3-03612490ea19` → `200 ok`), así que Cloudflare ya no tiene triggers ni vínculo con `Bangelh/umantai`. Queda solo la instalación de la GitHub App en GitHub, inerte sin conexión: desinstalarla borra el último rastro.

> **No** agregar `@opennextjs/cloudflare` ni `wrangler.toml` para "arreglar" el check de Workers: eso volvería a desplegar una segunda copia de la app fuera de Vercel. `next.config.ts` documenta que el adaptador se retiró a propósito.

## 12. Rollback

Producción: **Vercel → Deployments → deployment anterior → Promote to Production**, o `npx vercel rollback`. La base no se revierte sola: si el cambio incluyó migraciones, aplicar el `.down.sql`/`migrate:down` correspondiente antes de promover.
