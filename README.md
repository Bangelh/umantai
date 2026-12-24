# UMANTAI

Marketplace local: buscador de productos por cercanía, vitrina pública por tienda,
pedidos con retiro en tienda y panel de gestión para comerciantes.

**Estado:** en producción en https://umantai.com. Probados con dinero
real un pedido con Yape (S/ 5.00) y su reembolso total, y una suscripción de plan
con débito automático (S/ 15.00) cobrada, reembolsada y cancelada. El rediseño
vive en `/rediseno` (mismas pantallas reales con el marco del mapa del barrio).
Antes de abrir al público faltan los datos legales en `config/business.ts`,
WhatsApp Business con tarjeta y plantillas, y Vercel Pro.

La arquitectura, los requisitos (RQF/RQNF), los casos de uso y los diagramas están
en **[ARCHITECTURE.md](./ARCHITECTURE.md)** (y `ARCHITECTURE.pdf`). El runbook de
despliegue está en **[DEPLOYMENT.md](./DEPLOYMENT.md)**. Para presentar el producto
a Omar: **[docs/UMANTAI-PARA-OMAR.md](./docs/UMANTAI-PARA-OMAR.md)** (PDF al lado),
**[docs/UMANTAI-ESTADO-Y-PRUEBAS.md](./docs/UMANTAI-ESTADO-Y-PRUEBAS.md)** (PDF al
lado) y la guía interna **[PRESENTACION-OMAR.md](./PRESENTACION-OMAR.md)**.

## Stack

- **Next.js 16** (App Router) + **TypeScript**
- **PostgreSQL 17** en **Neon** (driver `pg` + driver HTTP de Neon en runtime)
- **Better Auth** para sesiones y contraseñas
- **Payload 3** para el contenido editorial, aislado en el esquema `payload` y servido en `/cms`, con roles `admin` (contenido + usuarios) y `editor` (solo contenido)
- **Tailwind CSS 4**
- **Mercado Pago Perú** para pagos de pedidos (Checkout Pro) y suscripciones (`preapproval`)
- **Vercel Hobby** para producción (sin suspensión por inactividad)

## Requisitos

- Node.js 20.12 o superior
- PostgreSQL 17 (Neon o local)

## Desarrollo local

```bash
npm install
npm run dev
```

La aplicación queda en `http://localhost:3000` y el CMS en `http://localhost:3000/cms`.

## Variables de entorno

Plantilla completa en `.env.example`. Las principales:

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` / `POSTGRES_URL` | Conexión pooled de Neon (runtime) |
| `POSTGRES_URL_NON_POOLING` | Conexión directa (migraciones, seeds, dumps, Payload) |
| `BETTER_AUTH_SECRET` | Secreto de sesiones (mínimo 32 caracteres) |
| `PAYLOAD_SECRET` | Firma de las sesiones del CMS |
| `NEXT_PUBLIC_SITE_URL` | URL pública del sitio |
| `CRON_SECRET` | Autorización de las tareas programadas |
| `RESEND_API_KEY`, `EMAIL_FROM` | Correos transaccionales |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` | Pagos en línea y suscripciones con Mercado Pago |
| `MERCADOPAGO_BACK_URL_BASE`, `MERCADOPAGO_SANDBOX` | Opcionales: URL base y modo prueba de Mercado Pago |
| `BILLING_PROVIDER` (`manual` o `mercadopago`), `BILLING_USD_TO_PEN` | Cobro de planes y tipo de cambio a soles |
| `MEDIA_DRIVER` (`db` o `r2`) | Almacenamiento de imágenes |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Solo si `MEDIA_DRIVER=r2` |

El checkout ofrece pago en línea con **Mercado Pago Checkout Pro** cuando la
pasarela está configurada, además de pago manual con Yape, Plin, transferencia o
efectivo y comprobante. El pago en línea se confirma solo con el webhook firmado
de Mercado Pago.

El carrito tiene dos URLs según el idioma: **`/carrito`** en español y **`/cart`**
en inglés (en el rediseño: `/rediseno/carrito` y `/rediseno/cart`). Las dos rutas
muestran la misma pantalla y el selector de idioma cambia la URL.

El dinero de las ventas en línea entra a la cuenta de Mercado Pago de UMANTAI.
El panel `/admin/pagos` muestra el saldo pendiente por tienda, las solicitudes de
depósito y los pagos hechos (Yape, Plin o transferencia). El dueño ve su saldo
pendiente y el botón **Solicitar depósito** en `/negocio/<storeId>`.

## Base de datos

Hay dos juegos de migraciones, en este orden:

```bash
# 1. Tablas de la plataforma (db/migrations, idempotentes)
node --import tsx scripts/apply-migrations.ts

# 2. Tablas de Payload en su propio esquema
POSTGRES_URL_NON_POOLING=... PAYLOAD_SECRET=... npm run payload:migrate

# 3. Datos de ejemplo (idempotentes)
npm run seed:platform
npm run seed:inventory
```

La migración `031_store_payout_requests.sql` crea las solicitudes de depósito de
las tiendas; se aplica con `node --import tsx scripts/apply-migrations.ts 031`.
La migración `035_catalog_brands_categories.sql` crea las tablas `brands`,
`categories` y `product_overrides` que usan `/api/brands` y `/api/categories`;
se aplica con `node --import tsx scripts/apply-migrations.ts 035`.

Las migraciones de Payload agregan el rol de usuario del CMS (`admin` o `editor`)
en el esquema `payload`.

## Verificación

```bash
npx tsc --noEmit
npm test                # pruebas unitarias
npm run test:integration
npm run lint
npm run build
npm run e2e             # Playwright
```

## Despliegue

Producción se publica desde `main`: la GitHub App de Vercel construye cada push. Para republicar un commit concreto a mano:

```bash
npx vercel --prod --archive=tgz
curl -s https://umantai.com/api/health
```

`vercel.json` ya no fija `git.deploymentEnabled` (se reactivó en `11dc2ef`): un push a `main` publica producción y uno a `dev` genera preview.
Los detalles (variables, dominio, CMS, cron, rollback) están en `DEPLOYMENT.md`.
