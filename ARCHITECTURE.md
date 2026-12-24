# UMANTAI — Arquitectura y especificación funcional

| Campo | Valor |
| --- | --- |
| Producto | UMANTAI — marketplace local con retiro en tienda |
| Versión del documento | 1.3 |
| Estado | Vigente (producción en `https://umantai.com`) |
| Documentos relacionados | `README.md`, `DEPLOYMENT.md`, `UI-UX-LAWS.md`, `COSTOS-LANZAMIENTO.md` |

---

## 1. Resumen ejecutivo

UMANTAI conecta compradores con comercios de barrio. El comprador busca productos
cercanos, compra en la vitrina de una tienda y retira en el mostrador con un PIN.
El comerciante administra su catálogo, stock y pedidos; la plataforma supervisa
tiendas, planes, reclamos y pagos a tiendas; el contenido editorial se gestiona en
un CMS. El comprador paga en línea con **Mercado Pago Checkout Pro** o de forma
manual con comprobante. El dinero de las ventas en línea entra a la cuenta de
Mercado Pago de UMANTAI y se controla en `/admin/pagos` cuánto se le debe a cada
tienda hasta registrar el depósito hecho por Yape, Plin o transferencia.

La aplicación es un monolito modular en **Next.js 16 (App Router)** desplegado en
**Vercel Hobby**, con **PostgreSQL 17 en Neon** como única fuente de verdad. La
lógica de negocio vive en `lib/` (TypeScript puro y testeable) y las rutas de
`app/api` solo orquestan: validan entrada, llaman a la capa de dominio y traducen
errores a HTTP. **Payload 3** corre en el mismo proyecto, aislado en el esquema
`payload`, y sirve el panel `/cms`.

Además del sitio actual en `/`, existe un **rediseño** en `/rediseno` (portada
con mapa del barrio y marco propio). No es una maqueta: reutiliza las mismas
pantallas y datos reales mediante reescritura de rutas en `proxy.ts`, de modo que
`/rediseno/<ruta>` sirve la pantalla real de `/<ruta>` sin duplicar lógica.

**Verificado con dinero real:** pedido de S/ 5.00 pagado con Yape
(webhook `handled:order_payment`), su reembolso total (`handled:order_refund`,
stock devuelto y aviso a la tienda por correo y WhatsApp) y una suscripción al
plan Starter de S/ 15.00/mes con débito automático (`handled:preapproval_authorized`,
`handled:authorized_payment`, `handled:subscription_renewal`), luego reembolsada
y cancelada (`handled:preapproval_cancelled`). Detalle en `PRUEBAS-MANUALES.md`.

---

## 2. Problemática

1. **El comercio de barrio no tiene canal digital propio.** Publica en redes
   sociales, responde pedidos por WhatsApp y lleva el stock en la cabeza o en un
   cuaderno. No puede competir con marketplaces grandes ni pagar una suscripción
   alta.
2. **Los marketplaces existentes cobran comisiones altas y no resuelven el
   retiro inmediato.** El comprador quiere saber qué hay cerca y recoger hoy, no
   esperar un envío.
3. **El stock se vende dos veces.** Sin reserva temporal, dos compradores pagan
   el último producto y la tienda queda mal.
4. **La operación se desordena.** Pedidos por chat, comprobantes por WhatsApp y
   sin estados claros: nadie sabe qué está pagado, preparado o entregado.
5. **Los stacks anteriores fragmentaron la operación** (Netlify, Railway,
   Supabase y Cloudflare). Mantener varios proveedores encarece y hace frágil el
   despliegue; hoy Mercado Pago es la única pasarela y cubre pagos y
   suscripciones.

---

## 3. Objetivo

**Objetivo general.** Dar a cada comercio local una vitrina digital con stock
real, pedidos trazables y retiro en tienda, operando con costo de infraestructura
cercano a cero y un despliegue reproducible.

**Objetivos específicos**

| ID | Objetivo | Métrica |
| --- | --- | --- |
| OE-1 | Catálogo multi-tienda con búsqueda y disponibilidad | Producto visible con stock en ≤ 2 s |
| OE-2 | Checkout sin doble venta | 0 sobreventas por reserva vencida concurrente |
| OE-3 | Pedido trazable de punta a punta | 100 % de pedidos con estado e historial |
| OE-4 | Retiro verificado | PIN de un solo uso, validado por el kiosco |
| OE-5 | Autonomía del comerciante | Catálogo, stock y pedidos sin soporte técnico |
| OE-6 | Operación sostenible | Producción gratuita, sin suspensión por inactividad |
| OE-7 | Base mantenible | Dominio aislado de HTTP, pruebas unitarias e integración |
| OE-8 | Cobros y liquidación trazables | Pago en línea confirmado por webhook; saldo por tienda y depósitos registrados |

---

## 4. Solución

- **Una sola aplicación Next.js** con dos raíces: el sitio (`app/(site)`) y el CMS
  (`app/(payload)`), cada una con su propio layout raíz porque Payload renderiza
  su `<html>`.
- **PostgreSQL único** para plataforma, catálogo, pedidos e inventario; Payload en
  el esquema `payload` para no colisionar con `public.users` de Better Auth.
- **Lógica de dominio en `lib/`**: precios, reservas, transiciones de estado,
  cupones, facturación y tenancy se prueban sin levantar HTTP.
- **Reserva de stock transaccional**: el pedido nace en `pending_payment` y retiene
  el stock; si el comprador no paga, un barrido idempotente (`expire_stale_orders`)
  libera la reserva.
- **Doble vía de pago**: el checkout ofrece pago en línea con **Mercado Pago
  Checkout Pro** cuando la pasarela está configurada y, además, los medios
  manuales (Yape, Plin, transferencia o efectivo con comprobante). El pago
  manual lo aprueba la tienda; el pago en línea se confirma solo con el webhook
  firmado que consulta Mercado Pago y ve `approved`.
- **Suscripciones con débito automático**: los planes de pago se cobran por
  `preapproval` de Mercado Pago (débito mensual en soles) o, en staging, con el
  proveedor `manual`.
- **Control del dinero de las tiendas**: el dinero de las ventas en línea entra a
  la cuenta de Mercado Pago de UMANTAI. El panel `/admin/pagos` muestra el saldo
  pendiente por tienda, registra los depósitos hechos por Yape, Plin o
  transferencia y atiende las solicitudes de depósito de las tiendas.
- **Retiro con PIN**: al pasar el pedido a `ready_for_pickup` se emite un PIN de 6
  dígitos válido 7 días; el kiosco lo canjea una sola vez.
- **Multi-tenant por tienda**: `store_members` con roles `owner`/`admin`; el
  `platform_admin` administra la plataforma, no la operación diaria.
- **CMS con roles**: `payload.users.role` es `admin` (contenido, usuarios y
  roles) o `editor` (solo contenido). Los usuarios nuevos nacen como `editor`.
- **Carrito bilingüe con URL propia**: `/carrito` en español y `/cart` en inglés
  (en el rediseño: `/rediseno/carrito` y `/rediseno/cart`). Las dos rutas sirven
  la misma pantalla y el selector de idioma cambia la URL.
- **Rediseño en `/rediseno`**: portada propia (El Mapa del Barrio) y marco de
  navegación nuevos; las demás pantallas (vitrina, producto, carrito, checkout,
  reclamos, login, paneles de tienda y admin, kiosco) son las pantallas reales
  servidas bajo `/rediseno/...` por reescritura en `proxy.ts`. El idioma del
  rediseño (ES/EN) se guarda en el navegador.
- **Avisos de reembolso a la tienda**: al confirmarse un reembolso total por el
  webhook, se avisa a la tienda por correo (Resend) y por WhatsApp (con
  plantilla opcional `WHATSAPP_TEMPLATE_REFUNDED`); ambos avisos son best-effort
  y nunca bloquean el reembolso.
- **Infraestructura mínima**: Vercel Hobby (funciones + CDN) y Neon (Postgres),
  ambos en `us-east-1`/`iad1`. Cron diario para reservas vencidas.

---

## 5. Alcance

### 5.1 Dentro del alcance

- Vitrina pública por tienda, home, búsqueda y página de producto.
- Rediseño navegable en `/rediseno` (portada con mapa y pantallas reales bajo ese prefijo).
- Carrito de una sola tienda, checkout de invitado y de usuario registrado.
- Reserva de stock con vencimiento y liberación automática.
- Pedido con estados, historial y enlace público por token.
- Comprobante de pago manual y aprobación por la tienda.
- Pago en línea con Mercado Pago Checkout Pro y confirmación por webhook firmado.
- Suscripciones de tienda con débito automático por Mercado Pago.
- Control de saldo pendiente por tienda, solicitud de depósito y registro de pagos a tiendas.
- Retiro en mostrador con PIN y kiosco operativo.
- Panel del comerciante: catálogo, variantes, inventario, pedidos, medios.
- Panel de plataforma: tiendas, planes, suscripciones, reclamos, analítica.
- CMS editorial en `/cms`.
- Libro de reclamaciones, contacto y geo (ubigeo, geocodificación).
- Seguridad de base: sesiones, CSRF, CSP con nonce, rate limiting.
- Despliegue documentado y verificable (`/api/health`).

### 5.2 Fuera del alcance (v1)

- Liquidación automática (*split*) del dinero retenido por Mercado Pago: UMANTAI
  deposita a cada tienda por Yape, Plin o transferencia y lo registra a mano.
- Conciliación contable automática y facturación electrónica.
- Logística de terceros y seguimiento de reparto en tiempo real.
- Aplicaciones móviles nativas.
- Facturación electrónica SUNAT.
- Búsqueda geoespacial avanzada (el MVP ordena por cercanía calculada).
- Multi-idioma completo del CMS.

---

## 6. Actores y roles

| Actor | Descripción | Acceso |
| --- | --- | --- |
| Visitante | Navega sin cuenta | Vitrina, búsqueda, carrito |
| Comprador | Invitado o registrado | Checkout, pago en línea o manual, estado de su pedido, comprobante |
| Comerciante (`owner`) | Dueño de la tienda | Todo en su tienda, incluidos miembros, planes y solicitud de depósito |
| Operador (`admin`) | Empleado de tienda | Catálogo, stock, pedidos; no miembros |
| Operador de kiosco | Valida retiros | PIN y cola de pedidos |
| Platform Admin | Equipo UMANTAI | Tiendas, planes, reclamos, pagos a tiendas, QA, diagnóstico |
| Editor de contenido (`editor`) | Gestiona contenido en el CMS | Payload `/cms`; no gestiona usuarios |
| Admin de contenido (`admin`) | Gestiona contenido y usuarios del CMS | Payload `/cms`; crea, borra y cambia roles |
| Mercado Pago | Pasarela de pagos y suscripciones | API de pagos/preapproval y webhook firmado |

---

## 7. Arquitectura

### 7.1 Contexto

```mermaid
flowchart LR
  comprador["Comprador"] --> web["UMANTAI<br/>web + kiosco"]
  comerciante["Comerciante"] --> web
  admin["Platform Admin"] --> web
  editor["Editor de contenido"] --> cms["CMS /cms"]
  admincms["Admin de contenido"] --> cms
  web --> db[("PostgreSQL<br/>Neon")]
  cms --> db
  web --> mp["Mercado Pago<br/>Checkout Pro + preapproval"]
  mp --> web
  web --> resend["Resend<br/>correo"]
  web --> geo["Geocodificación"]
  kiosco["Kiosco en tienda"] --> web
```

### 7.2 Contenedores y despliegue

```mermaid
flowchart TB
  subgraph vercel["Vercel Hobby · iad1"]
    next["Next.js 16<br/>App Router + proxy"]
    api["Route Handlers<br/>/api/*"]
    payload["Payload 3<br/>/cms + /api/payload"]
    cron["Cron diario<br/>03:00 UTC"]
  end
  subgraph neon["Neon · us-east-1"]
    pg[("Postgres 17<br/>public + payload")]
  end
  browser["Navegador"] --> next
  next --> api
  next --> payload
  api --> pg
  payload --> pg
  cron --> api
  api --> resend["Resend API"]
  api --> mp["Mercado Pago API<br/>pagos y suscripciones"]
  mp --> api
  next --> cdn["CDN de Vercel<br/>imágenes y estáticos"]
```

### 7.3 Capas

| Capa | Ubicación | Responsabilidad |
| --- | --- | --- |
| Presentación | `app/(site)`, `components/` | Server Components, UI, i18n, accesibilidad |
| Borde HTTP | `app/api/*`, `proxy.ts` | Validación, auth, CSRF, rate limit, códigos HTTP |
| Dominio | `lib/*` (sin `next`) | Reglas de negocio, cálculo de precios, estados |
| Persistencia | `lib/*.server.ts` | SQL transaccional, adaptadores Neon/`pg` |
| Contenido | `payload.config.ts`, `migrations/` | Colecciones editoriales, esquema `payload` |
| Esquema | `db/migrations/`, `migrations/` | Tablas de plataforma y de Payload |

**Regla de dependencia:** `app` → `lib` → base de datos. `lib` no importa de `app`.
Los módulos `*.server.ts` nunca se importan desde componentes cliente.

### 7.4 Estructura de carpetas

```text
app/
  (site)/            # sitio público: home, tienda, carrito, checkout, admin, kiosco
  (payload)/         # admin de Payload en /cms
  api/               # route handlers (dominio delgado)
components/          # UI reutilizable
lib/                 # dominio + acceso a datos + integraciones
db/migrations/       # SQL de la plataforma (001…031)
migrations/          # migraciones de Payload (esquema payload)
scripts/             # operación: migrar, sembrar, auditar, smoke tests
tests/               # unitarias e integración (Node test runner)
e2e/                 # Playwright
```

### 7.5 Decisiones de arquitectura

| ID | Decisión | Motivo | Consecuencia |
| --- | --- | --- | --- |
| AD-01 | Monolito modular Next.js | Un solo despliegue, dominio compartido | Escalar exige extraer módulos, no microservicios prematuros |
| AD-02 | Postgres como única fuente de verdad | Transacciones, integridad, RLS-like guards | Neon es dependencia crítica |
| AD-03 | Payload en esquema `payload` | Evitar choque con `public.users` | Migraciones calificadas y layout raíz propio |
| AD-04 | Reserva de stock en el pedido | No sobrevender | Requiere reaper idempotente |
| AD-05 | Pago manual con comprobante | Cubre Yape/Plin/transferencia/efectivo sin comisión de pasarela | La tienda concilia; el estado lo cambia un humano |
| AD-06 | PIN de retiro de un solo uso | Evitar entregas sin verificación | El kiosco es parte del flujo |
| AD-07 | Deploy automático desde `main` (GitHub App de Vercel) | Un push a `main` publica y `dev` genera preview | Todo cambio pasa por rama y PR antes de `main` |
| AD-08 | Lógica en `lib/` sin HTTP | Testeable y reutilizable | Duplicar reglas en la UI es un defecto |
| AD-09 | Mercado Pago Checkout Pro para pedidos | La cuenta de UMANTAI recibe el dinero y la validación vive en el servidor | Dependencia de Mercado Pago y webhook firmado obligatorio |
| AD-10 | Suscripciones con `preapproval` de Mercado Pago | Débito mensual automático en soles sin guardar tarjetas | Cada cambio de plan actualiza el monto del preapproval |
| AD-11 | Liquidación manual a tiendas registrada en `/admin/pagos` | No hay split automático; el control queda en la base | Solicitudes y pagos se revisan desde el panel admin |

---

## 8. Modelo de datos

### 8.1 Dominios

| Dominio | Tablas principales |
| --- | --- |
| Identidad | `users`, `sessions`, `auth_accounts`, `verifications`, `platform_admins` |
| Tiendas | `stores`, `store_members`, `reserved_store_slugs`, `store_subscriptions`, `plans`, `subscription_events` |
| Catálogo | `master_products`, `store_products`, `product_variants`, `categories`, `brands`, `product_overrides` |
| Inventario | `inventory`, `inventory_movements`, `store_sku_usage` |
| Pedidos | `orders`, `order_items`, `order_status_history`, `order_status_transitions`, `pickup_codes`, `pickup_attempts` |
| Pagos y liquidaciones | `payment_webhook_events`, comprobante en `orders.metadata`, `store_payouts`, `store_payout_items`, `store_payout_requests` |
| Promociones | `promotions`, `promotion_redemptions` |
| Clientes | `customers`, `customer_profiles` |
| Geolocalización | `ubigeo_departments`, `ubigeo_provinces`, `ubigeo_districts` |
| Comunicación | `contact_messages`, `consumer_complaints`, `email_outbox` |
| Medios | `media_assets` |
| Contenido | Esquema `payload.*` (Payload 3), incluido `payload.users.role` (`admin`/`editor`) |

### 8.2 Relación principal

```mermaid
erDiagram
  users ||--o{ store_members : participa
  stores ||--o{ store_members : tiene
  stores ||--o{ store_products : publica
  master_products ||--o{ store_products : base
  store_products ||--o{ product_variants : ofrece
  product_variants ||--o{ inventory : stock
  stores ||--o{ orders : recibe
  orders ||--|{ order_items : contiene
  orders ||--o{ order_status_history : registra
  orders ||--o| pickup_codes : emite
  stores ||--o{ store_subscriptions : contrata
  plans ||--o{ store_subscriptions : define
  stores ||--o{ store_payouts : liquida
  store_payouts ||--|{ store_payout_items : cubre
  orders ||--o| store_payout_items : liquidado
  stores ||--o{ store_payout_requests : solicita
  users ||--o{ platform_admins : autoriza
```

**Convenciones**

- Importes en `NUMERIC(10,2)` en **unidades** (no centavos), moneda de pedidos
  **PEN**; los planes se expresan en **USD**.
- Fechas `timestamptz`; el negocio opera en `America/Lima`.
- El pedido guarda **snapshot** de nombre, marca, precio y variante: un cambio de
  catálogo no reescribe la historia.

---

## 9. Requisitos funcionales (RQF)

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RQF-01 | Listar tiendas y su vitrina pública por slug | Alta |
| RQF-02 | Buscar productos por texto, categoría, marca y tienda | Alta |
| RQF-03 | Mostrar disponibilidad real por tienda y variante | Alta |
| RQF-04 | Mantener carrito de una sola tienda por sesión | Alta |
| RQF-05 | Crear pedido con reserva de stock transaccional | Alta |
| RQF-06 | Soportar checkout de invitado y de usuario registrado | Alta |
| RQF-07 | Emitir enlace público del pedido por token | Alta |
| RQF-08 | Permitir subir comprobante de pago (Yape/Plin/transferencia) | Alta |
| RQF-09 | Aprobar o rechazar comprobante desde la tienda | Alta |
| RQF-10 | Gestionar estados del pedido con historial | Alta |
| RQF-11 | Emitir PIN de retiro y validarlo en kiosco | Alta |
| RQF-12 | Liberar reservas vencidas de forma idempotente | Alta |
| RQF-13 | Administrar catálogo, variantes y stock por tienda | Alta |
| RQF-14 | Invitar/revocar miembros con roles `owner`/`admin` | Media |
| RQF-15 | Gestionar planes y suscripciones de tienda | Media |
| RQF-16 | Panel de plataforma: tiendas, pedidos, reclamos, analítica | Media |
| RQF-17 | Libro de reclamaciones con seguimiento | Media |
| RQF-18 | Formulario de contacto con rate limit y correo | Media |
| RQF-19 | CMS editorial con colecciones y medios | Media |
| RQF-20 | Diagnóstico de entorno y healthcheck | Baja |
| RQF-21 | Exportar/informar métricas operativas básicas | Baja |
| RQF-22 | Interfaz en español con textos centralizados (i18n) | Media |
| RQF-23 | Permitir pago en línea con Mercado Pago Checkout Pro y confirmar solo por webhook `approved` | Alta |
| RQF-24 | Cobrar suscripciones de tienda con débito mensual por Mercado Pago | Alta |
| RQF-25 | Mostrar saldo pendiente de la tienda, permitir solicitar depósito y registrar pagos hechos a tiendas | Alta |

---

## 10. Requisitos no funcionales (RQNF)

| ID | Categoría | Requisito | Criterio verificable |
| --- | --- | --- | --- |
| RQNF-01 | Rendimiento | Vitrina y catálogo con caché de consultas e imágenes | Respuesta objetivo < 2 s en 4G |
| RQNF-02 | Rendimiento | Imágenes servidas desde CDN con cache inmutable | `Cache-Control: immutable` |
| RQNF-03 | Disponibilidad | Producción siempre en línea | Vercel Hobby no suspende; `/api/health` 200 |
| RQNF-04 | Recuperación | Neon despierta en el primer request tras suspensión | Health `database.reachable=true` |
| RQNF-05 | Integridad | Ninguna operación de stock fuera de transacción | Pruebas de concurrencia en verde |
| RQNF-06 | Idempotencia | Reintentos de checkout y cron no duplican efectos | `idempotency_key` única |
| RQNF-07 | Seguridad | Sesiones con Better Auth y cookies seguras | `AUTH_REQUIRE_EMAIL_VERIFICATION` en prod |
| RQNF-08 | Seguridad | CSRF en `/api/*` salvo webhooks/cron | Prueba `csrf-proxy` |
| RQNF-09 | Seguridad | CSP con nonce por request y headers estrictos | `proxy.ts` + `next.config.ts` |
| RQNF-10 | Seguridad | Autorización por tienda en cada endpoint | Pruebas de tenancy |
| RQNF-11 | Privacidad | Tokens públicos, nunca IDs internos en enlaces | `orders.public_token` |
| RQNF-12 | Privacidad | Diagnóstico enmascara secretos | `/api/debug/env` solo admin |
| RQNF-13 | Mantenibilidad | Dominio sin dependencias de Next | `lib/*` testeable con Node |
| RQNF-14 | Mantenibilidad | Cobertura de reglas críticas | `npm test` + `npm run test:integration` en verde |
| RQNF-15 | Escalabilidad | Conexiones serverless acotadas | `PGPOOL_MAX=1` + pooler |
| RQNF-16 | Escalabilidad | Esquema preparado para más tiendas y productos | Índices por tienda/slug |
| RQNF-17 | Accesibilidad | Contraste, foco, `aria` y tamaños táctiles | Revisión UI + pruebas de clases |
| RQNF-18 | Compatibilidad | Chrome/Edge/Safari/Firefox actuales y móvil | Playwright responsive |
| RQNF-19 | Observabilidad | Health con build, commit y tipo de base | `/api/health` |
| RQNF-20 | Operación | Despliegue reproducible en un comando | `vercel --prod --archive=tgz` |
| RQNF-21 | Documentación | Runbook y arquitectura versionados | Este documento + `DEPLOYMENT.md` |
| RQNF-22 | Coste | Infraestructura gratuita en el volumen actual | Vercel Hobby + Neon Free |
| RQNF-23 | Seguridad | Webhook de Mercado Pago firmado y validado contra la API | Firma HMAC `x-signature`; 401 sin firma válida |
| RQNF-24 | Integridad financiera | Cada pedido pagado en línea se liquida una sola vez | `store_payout_items.order_id` único; pruebas de integración |

---

## 11. Casos de uso

### UC-01 · Explorar la vitrina de una tienda
- **Actor:** visitante.
- **Precondición:** la tienda existe y está publicada.
- **Flujo:** abre `/<slug>` → ve categorías, productos y stock → filtra → abre un producto.
- **Alternos:** tienda inexistente → 404; sin stock → botón deshabilitado.
- **RQF:** 01, 03, 22.

### UC-02 · Buscar un producto
- **Actor:** visitante.
- **Flujo:** escribe un término → resultados por nombre/marca/categoría → puede filtrar por tienda o cercanía.
- **Alternos:** sin resultados → estado vacío con sugerencias.
- **RQF:** 02.

### UC-03 · Agregar al carrito
- **Actor:** comprador.
- **Flujo:** elige variante y cantidad → se agrega al carrito → el carrito queda ligado a esa tienda.
- **Alternos:** producto de otra tienda → se ofrece vaciar o conservar el carrito actual.
- **Regla:** RN-04, RN-05.
- **RQF:** 04.

### UC-04 · Crear un pedido
- **Actor:** comprador (invitado o registrado).
- **Precondición:** carrito con líneas y stock disponible.
- **Flujo:** completa contacto y tipo de entrega → confirma → el sistema reserva stock, calcula totales y crea el pedido `pending_payment` → devuelve token y número.
- **Alternos:** stock insuficiente → 409 con detalle; reintento con la misma clave → mismo pedido; base caída → 503.
- **Postcondición:** stock retenido por 15 minutos (configurable).
- **RQF:** 05, 06, 07; **RN-01…RN-06**.

### UC-05 · Pagar de forma manual y subir comprobante
- **Actor:** comprador.
- **Flujo:** abre `/pedido/<token>` → ve total y datos de la tienda (Yape/Plin/transferencia/efectivo) → sube imagen del comprobante → el pedido queda "en revisión".
- **Alternos:** archivo inválido o demasiado grande → error de validación; reserva vencida → se libera el stock y se pide reintentar.
- **RQF:** 08; **RN-07…RN-10**.

### UC-06 · Aprobar o rechazar el comprobante
- **Actor:** comerciante.
- **Flujo:** abre el pedido en el panel → revisa el comprobante → aprueba (pedido `confirmed`, pago `paid`) o rechaza (vuelve a `pending_payment`, se avisa al comprador).
- **Regla:** solo miembros de la tienda; auditoría en historial.
- **RQF:** 09, 10.

### UC-07 · Preparar y marcar listo para retiro
- **Actor:** comerciante.
- **Flujo:** `confirmed` → `preparing` → al marcar `ready_for_pickup` se emite PIN de 6 dígitos (7 días) y se notifica.
- **Alternos:** conflicto de stock al preparar → se resuelve antes de emitir PIN.
- **RQF:** 10, 11; **RN-11**.

### UC-08 · Retirar en tienda / kiosco
- **Actor:** comprador y operador de kiosco.
- **Flujo:** el comprador dicta su PIN → el operador lo ingresa en el kiosco → el sistema valida vigencia y estado → marca `picked_up` y consume el PIN.
- **Alternos:** PIN vencido, ya usado o pedido no listo → rechazo con motivo; intentos quedan registrados.
- **RQF:** 11; **RN-12, RN-13**.

### UC-09 · Liberar reservas vencidas
- **Actor:** sistema (cron).
- **Flujo:** a las 03:00 UTC se ejecuta `expire_stale_orders()` → pedidos `pending_payment` con reserva vencida pasan a `expired` y el stock vuelve.
- **Alternos:** ejecución concurrente → no duplica liberaciones; fallo → siguiente ejecución reintenta.
- **RQF:** 12; **RN-02, RN-03**.

### UC-10 · Gestionar catálogo, variantes e inventario
- **Actor:** comerciante.
- **Flujo:** crea/edita producto de su tienda (desde maestro o propio) → define variantes y precios → registra ingresos de stock → consulta historial de movimientos.
- **Alternos:** SKU inexistente → se crea en 0; movimiento negativo no permitido.
- **RQF:** 13; **RN-14, RN-15**.

### UC-11 · Administrar la plataforma
- **Actor:** Platform Admin.
- **Flujo:** revisa tiendas, pedidos, reclamos y planes → ajusta suscripciones → consulta analítica y diagnóstico.
- **Restricción:** no opera el catálogo de una tienda sin rol en ella.
- **RQF:** 15, 16, 20.

### UC-12 · Publicar contenido editorial
- **Actor:** editor.
- **Flujo:** entra a `/cms` con su cuenta de Payload → edita colecciones y medios → publica.
- **Alternos:** sin usuario creado → pantalla de primer administrador.
- **RQF:** 19.

### UC-13 · Registrar un reclamo
- **Actor:** consumidor.
- **Flujo:** completa el libro de reclamaciones → recibe constancia → la plataforma lo revisa y responde.
- **RQF:** 17.

### UC-14 · Contactar a la tienda o a la plataforma
- **Actor:** visitante.
- **Flujo:** envía formulario o WhatsApp → se registra el mensaje → rate limit por IP/correo.
- **RQF:** 18.

### UC-15 · Pagar en línea con Mercado Pago
- **Actor:** comprador.
- **Precondición:** pedido `pending_payment` con método `mercadopago` y pasarela configurada.
- **Flujo:** el carrito crea el pedido → `POST /api/orders/[token]/checkout` devuelve la URL de Checkout Pro → el comprador paga → Mercado Pago envía el webhook → el sistema consulta el pago y, si está `approved`, confirma el pedido y avisa a la tienda.
- **Alternos:** pago rechazado o pendiente → el pedido sigue esperando; reserva vencida → se libera el stock y se pide reintentar; webhook inválido → 401; reembolso total en Mercado Pago → el webhook `refunded`/`charged_back` marca el pedido `refunded`, revoca PIN y devuelve el stock.
- **RQF:** 23; **RN-10, RN-21, RN-22, RN-27**.

### UC-16 · Suscribir la tienda a un plan con Mercado Pago
- **Actor:** comerciante y Mercado Pago.
- **Flujo:** la tienda elige un plan de pago → se crea un `preapproval` pendiente y se redirige a Mercado Pago → al autorizar, el webhook activa el plan → cada cobro mensual aprobado renueva el período.
- **Alternos:** pago rechazado o preapproval pausado → se marca fallo; cancelación desde la app o desde Mercado Pago → el acceso sigue hasta el fin del período pagado; cambio de plan con débito activo → actualiza el monto y aplica el nuevo plan.
- **RQF:** 24; **RN-26**.

### UC-17 · Consultar saldo y solicitar depósito
- **Actor:** comerciante (owner/admin de la tienda) y Platform Admin.
- **Flujo:** la tienda ve en `/negocio/<storeId>` su saldo pendiente (pedidos pagados en línea aún no liquidados) y pulsa **Solicitar depósito** → el admin ve la solicitud y el aviso en `/admin/pagos` → cuando hace el pago real por Yape/Plin/transferencia, registra el pago y la solicitud abierta pasa a atendida.
- **Alternos:** ya hay una solicitud abierta → el botón devuelve la misma; el admin puede descartar una solicitud; deshacer un pago devuelve sus pedidos a pendientes.
- **RQF:** 25; **RN-23, RN-24, RN-25**.

---

## 12. Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-01 | Un pedido se crea únicamente si **todo** el carrito tiene stock; si una línea falla, no se reserva nada. |
| RN-02 | La reserva dura **15 minutos** por defecto (`COMMERCE_RESERVATION_TTL_MINUTES`). |
| RN-03 | El stock se libera solo con el reloj de Postgres y de forma **idempotente**. |
| RN-04 | El carrito pertenece a **una sola tienda**; mezclar tiendas obliga a decidir. |
| RN-05 | La cantidad por línea es un entero entre 1 y **99**. |
| RN-06 | El cliente **no** envía precios ni totales: se calculan desde la base. |
| RN-07 | El checkout acepta pago en línea con Mercado Pago cuando está configurado y, siempre, medios manuales (Yape, Plin, transferencia o efectivo con comprobante). |
| RN-08 | El comprobante se guarda como metadata del pedido (`paymentProof`), con estado `submitted`, `approved` o `rejected`. |
| RN-09 | Un comprobante enviado **retiene** la reserva: la tienda debe revisarlo antes de que un barrido libere el stock. |
| RN-10 | Un pedido manual se confirma cuando la tienda aprueba el comprobante; un pedido en línea se confirma solo cuando el webhook firmado consulta Mercado Pago y el pago está `approved`. |
| RN-11 | El PIN se emite al pasar a `ready_for_pickup`, tiene **6 dígitos** y vence a los **7 días**. |
| RN-12 | El PIN es de **un solo uso**; un intento inválido queda auditado. |
| RN-13 | Los estados `pending_payment`, `confirmed` y `preparing` **retienen** stock. |
| RN-14 | El inventario se modifica solo mediante movimientos (`inventory_movements`), nunca con un `UPDATE` suelto. |
| RN-15 | Un movimiento no puede dejar el disponible en negativo. |
| RN-16 | `owner` puede todo en su tienda; `admin` opera el día a día pero no gestiona miembros. |
| RN-17 | El Platform Admin se valida en **cada** petición contra `platform_admins`. |
| RN-18 | Los importes del pedido son un snapshot inmutable. |
| RN-19 | Todo pedido conserva historial de estados con actor y fecha. |
| RN-20 | El acceso público al pedido es por `public_token`, nunca por el UUID interno. |
| RN-21 | El webhook de Mercado Pago exige `MERCADOPAGO_WEBHOOK_SECRET` y firma `x-signature` válida (con `ts` vigente dentro de 5 minutos), registra el `event_id` en `payment_webhook_events`, responde rápido y procesa después; siempre vuelve a consultar el recurso en la API antes de confirmar. |
| RN-22 | El monto del pago en línea y del preapproval se calcula en el servidor desde el pedido o el plan; nunca se confía en el navegador. |
| RN-23 | El saldo pendiente de una tienda es la suma de sus pedidos pagados en línea en modo real, no cancelados, reembolsados o vencidos, y todavía no cubiertos por un pago registrado. |
| RN-24 | Un pedido no se puede liquidar dos veces: `store_payout_items.order_id` es único y el registro es atómico. |
| RN-25 | Cada tienda tiene como máximo una solicitud de depósito abierta; registrar un pago la marca `fulfilled` y el admin puede `dismissed`. |
| RN-26 | Una suscripción de pago se activa cuando Mercado Pago autoriza el `preapproval`; un cobro aprobado renueva el período y un fallo o pausa queda registrado. |
| RN-27 | Un reembolso total notificado por Mercado Pago (`refunded` o `charged_back`) marca el pedido `refunded` y devuelve el stock en una sola transacción (`refund_order`, migración 036): revoca PIN vigentes, libera la reserva si no hubo retiro o repone las unidades vendidas con un movimiento `return`. Los reintentos son idempotentes; un reembolso parcial no cambia el pedido. |

---

## 13. Diagramas de flujo

### 13.1 Compra y retiro (flujo general)

```mermaid
flowchart TD
  A["Comprador entra a la vitrina"] --> B{"¿Hay stock?"}
  B -- No --> B1["Producto sin botón de compra"]
  B -- Sí --> C["Agrega variante al carrito"]
  C --> D["Checkout: contacto y entrega"]
  D --> E["POST /api/orders"]
  E --> F{"Stock y datos válidos"}
  F -- No --> F1["409 / 400 con motivo"] --> D
  F -- Sí --> G["Pedido pending_payment<br/>stock reservado 15 min"]
  G --> H{"¿Método de pago?"}
  H -- "Mercado Pago" --> MP["Checkout Pro<br/>POST /api/orders/[token]/checkout"]
  MP --> MPW["Webhook firmado<br/>consulta pago en API MP"]
  MPW -- "approved" --> K["confirmed → preparing"]
  MPW -- "rechazado / pendiente" --> G
  H -- "Yape/Plin/transferencia/efectivo" --> I["Sube comprobante"]
  I --> J["Tienda revisa"]
  J -- Rechaza --> G
  J -- Aprueba --> K
  K --> L["ready_for_pickup<br/>emite PIN 6 dígitos"]
  L --> M["Comprador va a la tienda"]
  M --> N{"Kiosco valida PIN"}
  N -- Inválido --> M
  N -- Válido --> O["picked_up · PIN consumido"]
  G -. "sin pago ni comprobante" .-> P["Cron: reserva vencida → expired"]
```

### 13.2 Estados del pedido

```mermaid
stateDiagram-v2
  [*] --> pending_payment
  pending_payment --> confirmed: comprobante aprobado
  pending_payment --> cancelled: anulación
  pending_payment --> expired: reserva vencida
  confirmed --> preparing: tienda prepara
  confirmed --> cancelled: anulación
  preparing --> ready_for_pickup: PIN emitido
  preparing --> cancelled: anulación
  ready_for_pickup --> picked_up: PIN validado
  ready_for_pickup --> out_for_delivery: reparto
  ready_for_pickup --> refunded: reembolso
  confirmed --> refunded: reembolso
  preparing --> refunded: reembolso
  out_for_delivery --> delivered: entregado
  out_for_delivery --> refunded: reembolso
  picked_up --> completed
  picked_up --> refunded: reembolso
  delivered --> completed
  delivered --> refunded: reembolso
  completed --> refunded: devolución
  cancelled --> [*]
  expired --> [*]
  refunded --> [*]
```

### 13.3 Diagrama de actividad — checkout y retiro

```mermaid
flowchart LR
  subgraph comprador["Comprador"]
    c1["Elige productos"] --> c2["Confirma checkout"]
    c2 --> c7["Paga en línea o sube comprobante"]
    c8["Se presenta en tienda"]
  end
  subgraph sistema["Sistema"]
    s1["Valida carrito y stock"] --> s2{"¿Stock?"}
    s2 -- No --> s3["Responde 409"]
    s2 -- Sí --> s4["Reserva stock y crea pedido"]
    s4 --> s5["Muestra instrucciones de pago"]
    s5 --> s6{"¿Pago en línea?"}
    s6 -- Sí --> s7["Redirige a Mercado Pago"]
    s7 --> s8["Webhook approved confirma pedido"]
    s6 -- No --> s9["Recibe comprobante"]
    s9 --> s10["Tienda aprueba y confirma"]
    s8 --> s11["Al preparar: emite PIN"]
    s10 --> s11
    s11 --> s12["Valida PIN en kiosco"]
    s12 --> s13["Marca picked_up"]
  end
  subgraph tienda["Tienda"]
    t1["Revisa comprobante"] --> t2{"¿Pago correcto?"}
    t2 -- No --> t3["Rechaza y avisa"]
    t2 -- Sí --> t4["Aprueba pago"]
    t4 --> t5["Prepara pedido"]
    t5 --> t6["Marca listo"]
  end
  c2 --> s1
  s4 --> c7
  c7 --> s6
  s9 --> t1
  t4 --> s10
  t6 --> s11
  c8 --> s12
```

### 13.4 Secuencia — comprobante y aprobación (pago manual)

```mermaid
sequenceDiagram
  participant C as Comprador
  participant API as API Next.js
  participant DB as Postgres
  participant T as Tienda
  C->>API: POST /api/orders/{token}/proof (imagen)
  API->>API: valida token, tamaño y tipo
  API->>DB: guarda metadata.paymentProof = submitted
  DB-->>API: ok
  API-->>C: 200 comprobante recibido
  T->>API: POST /api/merchant/stores/{id}/orders/{orderId}/proof
  API->>API: valida rol en la tienda
  API->>DB: confirm_order_payment() + historial
  DB-->>API: pedido confirmed
  API-->>T: 200 pedido confirmado
```

### 13.5 Secuencia — pago en línea con Mercado Pago

```mermaid
sequenceDiagram
  participant C as Comprador
  participant API as API Next.js
  participant MP as Mercado Pago
  participant DB as Postgres
  C->>API: POST /api/orders/{token}/checkout
  API->>DB: lee pedido pending_payment y su monto
  API->>MP: POST /checkout/preferences
  MP-->>API: preferenceId + init_point
  API-->>C: checkoutUrl
  C->>MP: paga en Checkout Pro
  MP->>API: webhook payment (x-signature)
  API->>API: verifica firma
  API->>MP: GET /v1/payments/{id}
  MP-->>API: status = approved
  API->>DB: applyApprovedPayment() idempotente
  DB-->>API: pedido confirmed y pagado
  API-->>MP: 200
```

### 13.6 Secuencia — saldo y solicitud de depósito de la tienda

```mermaid
sequenceDiagram
  participant T as Tienda (owner/admin)
  participant API as API Next.js
  participant DB as Postgres
  participant A as Platform Admin
  T->>API: GET /api/merchant/stores/{id}/payouts
  API->>DB: saldo pendiente + solicitud abierta
  API-->>T: saldo y estado
  T->>API: POST /api/merchant/stores/{id}/payouts/request
  API->>DB: inserta solicitud abierta (una por tienda)
  API-->>T: solicitud creada (idempotente)
  A->>API: GET /api/admin/payouts
  API-->>A: solicitudes + saldos por tienda
  A->>API: POST /api/admin/payouts {storeId, orderIds, method}
  API->>DB: record_store_payout() atómico
  API->>DB: solicitud abierta → fulfilled
  API-->>A: pago registrado
```

---

## 14. Superficie HTTP

| Dominio | Endpoints |
| --- | --- |
| Catálogo público | `GET /api/products/[slug]`, `/api/categories`, `/api/brands`, `/api/search`, `/api/catalog/availability` |
| Tiendas | `GET /api/stores/[slug]/payment`, `GET /api/stores` |
| Pedidos | `POST/GET /api/orders`, `POST /api/orders/[token]/proof`, `POST /api/orders/[token]/checkout` |
| Pagos | `POST /api/payments/webhook` (Mercado Pago: pagos, reembolsos y suscripciones) |
| Cuenta | `/api/account/orders`, `/api/account/profile`, `/api/account/sessions`, `/api/account/verification/resend` |
| Comerciante | `/api/merchant/stores/[storeId]/{products,inventory,orders,media,billing,payouts}`, `POST /api/merchant/stores/[storeId]/payouts/request` |
| Plataforma | `/api/admin/{stores,orders,inventory,master-products,plans,promotions,complaints,analytics,billing,payouts}`, `DELETE /api/admin/payouts/[payoutId]`, `DELETE /api/admin/payouts/requests/[requestId]` |
| Kiosco de la tienda | `GET /api/merchant/stores/[storeId]/kiosco/queue`, `POST /api/merchant/stores/[storeId]/kiosco/pickup` |
| Operación | `/api/cron/{daily,expire-reservations,billing}`, `/api/health`, `/api/debug/env` |
| Contenido | `/api/payload/*` (Payload) y `/cms` |
| Público | `/api/contact`, `/api/complaints`, `/api/geo/{ubigeo,geocode,reverse}` |
| Páginas del carrito | `/carrito` (español) y `/cart` (inglés); bajo el rediseño, `/rediseno/carrito` y `/rediseno/cart` |

Convenciones: JSON, errores `{ error, code }`, 400 validación, 401/403 auth,
404 inexistente, 409 conflicto de estado/stock, 503 dependencia no configurada.

---

## 15. Operación y despliegue

- **Producción:** Vercel Hobby, región `iad1`; Neon Postgres 17 en `us-east-1`.
- **Dominio:** `umantai.com` con CNAME a Vercel y proxy DNS desactivado.
- **Deploy:** la GitHub App de Vercel construye cada push (`dev` preview,
  `main` producción); `npx vercel --prod --archive=tgz` republica un commit a mano.
- **Migraciones:** `db/migrations/001…036` con `scripts/apply-migrations.ts` para
  plataforma y `payload migrate` para el CMS, siempre con la cadena **directa**.
- **Mercado Pago:** webhook `/api/payments/webhook` (eventos `payment`,
  `subscription_preapproval`, `subscription_authorized_payment`) con
  `MERCADOPAGO_ACCESS_TOKEN` y `MERCADOPAGO_WEBHOOK_SECRET`; suscripciones con
  `BILLING_PROVIDER=mercadopago` y `BILLING_USD_TO_PEN`.
- **Pagos a tiendas:** `/admin/pagos` concentra saldos, solicitudes de depósito y
  pagos registrados; no hay split automático de Mercado Pago.
- **Avisos WhatsApp:** plantillas opcionales `WHATSAPP_TEMPLATE_NEW_ORDER`,
  `_READY`, `_DELIVERED` y `_REFUNDED`. Sin plantilla aprobada, WhatsApp solo
  entrega texto libre dentro de la ventana de 24 h desde que el destinatario
  escribió.
- **Cron:** `/api/cron/daily` diario a las 03:00 UTC (`vercel.json`): libera
  reservas vencidas y corre el ciclo de planes en una sola solicitud,
  autorizado con `CRON_SECRET`.
- **Rollback:** promover el deployment anterior en Vercel; revertir migraciones si
  las hubo.
- **Verificación:** `/api/health` debe responder `ok:true` con commit y tipo `neon`.

Detalle completo en `DEPLOYMENT.md`.

---

## 16. Seguridad

| Control | Implementación |
| --- | --- |
| Autenticación | Better Auth (email + contraseña, verificación configurable) |
| Autorización | `platform_admins`, `store_members` y guards por endpoint; en Payload, accesos por rol `admin`/`editor` |
| CSRF | `proxy.ts` valida origen en `/api/*` (exime webhooks/cron/payload); Payload valida su propia lista `csrf` con `serverURL` explícito |
| Importes del cliente | `shippingTotal` se ignora: el servidor calcula el envío con `SHIPPING_FLAT_FEE_PEN` y solo para `delivery` |
| Errores de base | Los mensajes crudos de PostgreSQL se registran en servidor; al cliente se devuelve un mensaje genérico |
| Sanitización | HTML enriquecido con DOMPurify actualizado (`^3.5.1`) |
| XSS | React + CSP con nonce por request |
| Clickjacking | `X-Frame-Options: DENY` |
| Transporte | HSTS, HTTPS de Vercel |
| Rate limiting | Contacto y auth con ventanas por IP/correo |
| Secretos | Variables de entorno; nunca en el repo; diagnóstico enmascarado |
| Acceso admin | Token de plataforma validado en servidor |
| Webhook Mercado Pago | Firma HMAC `x-signature` + consulta del recurso en la API antes de confirmar |
| Liquidaciones | Solo Platform Admin; `record_store_payout()` atómico y `store_payout_items.order_id` único |
| Datos públicos | Tokens opacos para pedidos, sin IDs internos |

---

## 17. Observabilidad

- `/api/health`: estado, versión, commit, build, entorno, base alcanzable.
- `orders.metadata` y `order_status_history`: auditoría funcional.
- `payment_webhook_events`: auditoría de webhooks de Mercado Pago; los avisos
  firmados se validan contra la API antes de confirmar un pago.
- Eventos estructurados `store_payout_recorded` y `store_payout_request_dismissed`
  para trazabilidad de las liquidaciones.
- Logs estructurados en funciones de Vercel; errores con contexto, sin secretos.
- `scripts/security-smoke.mjs` y `scripts/smoke-billing.mjs` para verificaciones
  manuales tras un despliegue.

---

## 18. Escalabilidad y evolución

**Ahora:** un solo despliegue y una base; cuellos de botella medidos por
`/api/health` y logs.

**Siguientes pasos, en orden de costo/beneficio:**

1. **Caché de catálogo** con invalidación por tienda (ya hay base de caché).
2. **Índices y partición** de `orders`/`inventory_movements` cuando crezcan.
3. **Extracción de módulos** (catálogo, pedidos, billing) si el equipo crece;
   el dominio ya está aislado en `lib/`.
4. **Conciliación automática de Mercado Pago** (reportes y alertas de webhooks)
   para reducir el control manual de saldos y depósitos.
5. **Búsqueda geoespacial** con PostGIS si el volumen lo exige.
6. **Observabilidad externa** (alertas de health y errores) cuando haya tráfico.

---

## 19. Riesgos y deuda técnica

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Neon Free suspende cómputo | Primer request lento | Aceptable; cron diario lo despierta |
| Cron diario en Hobby | Reservas vencidas tardan en liberarse | Barrido dirigido al visitar el pedido |
| Push accidental a `main` | Publica producción sin pasar por `vercel --prod` | Todo cambio va por rama + PR; revisar checks antes de mergear |
| Deuda de lint histórica | CI estricto solo en archivos nuevos | Lint incremental; saldar por módulos |
| Dependencia de Mercado Pago | Sin webhook no se confirman pagos en línea | Webhook firmado, reintentos y consulta del pago en la API; el pago manual sigue disponible |
| Liquidación manual a tiendas | Saldos sin pagar u olvidos | Solicitud de depósito desde la tienda y panel `/admin/pagos` con historial y deshacer |
| Credenciales del CMS | Un acceso filtrado permite editar contenido | Roles `admin`/`editor`, `PAYLOAD_SECRET` robusto y contraseña fuerte; rotar si se comparte |
| Sin alertas externas | Fallos detectados tarde | Añadir monitoreo cuando haya tráfico |

---

## 20. Matriz de trazabilidad

| RQF | Caso de uso | Pruebas / verificación |
| --- | --- | --- |
| RQF-01, 02, 03 | UC-01, UC-02 | `catalog.availability`, `discovery`, `tenancy` |
| RQF-04 | UC-03 | `cart.single-store` |
| RQF-05, 06, 07 | UC-04 | `commerce.reservations`, `checkout.confirmation` |
| RQF-08, 09, 10 | UC-05, UC-06 | `payment-proof`, `commerce.duplicate-payments` |
| RQF-11 | UC-07, UC-08 | `commerce.stock-conflict-fulfillment`, pruebas de kiosco |
| RQF-12 | UC-09 | `inventory-release`, `cron` |
| RQF-13 | UC-10 | `inventory.admin`, `inventory-audit` |
| RQF-14, 15, 16 | UC-11 | `platform-admin`, `billing.domain` |
| RQF-17, 18 | UC-13, UC-14 | `complaints`, `contact`, `contact-rate-limit` |
| RQF-19 | UC-12 | Build de `/cms` + migraciones de Payload |
| RQF-23 | UC-15 | `mercadopago.payments` + webhook firmado |
| RQF-24 | UC-16 | `billing.domain` + flujo preapproval verificado |
| RQF-25 | UC-17 | `store-payouts` + `store-payouts.integration` |
| RQNF-07…12, 23 | — | `security-headers`, `csrf-proxy`, `rate-limit` |
| RQNF-24 | UC-17 | `store-payouts.integration` |
| RQNF-19 | — | `health`, `build-info` |

**Comandos de verificación**

```bash
npx tsc --noEmit
npm test
npm run test:integration
npm run build
```

---

## 21. Glosario

| Término | Significado |
| --- | --- |
| Vitrina | Página pública de una tienda (`/<slug>`) |
| Maestro | Producto base de la plataforma (`master_products`) |
| Producto de tienda | Publicación de un maestro con precio y stock propios |
| Variante | Combinación concreta (color, presentación) con su propio SKU |
| Reserva | Retención temporal de stock asociada a un pedido |
| PIN | Código de 6 dígitos para retirar el pedido |
| Kiosco | Pantalla operativa en tienda para validar retiros |
| Platform Admin | Usuario con acceso transversal a la plataforma |
| Comprobante | Imagen de pago manual subida por el comprador |
| Pago en línea | Pago dentro de Mercado Pago Checkout Pro |
| Preapproval | Autorización de débito automático mensual de Mercado Pago para una suscripción |
| Saldo pendiente | Dinero que UMANTAI debe a una tienda por pedidos pagados en línea aún no depositados |
| Liquidación (pago a tienda) | Depósito hecho por UMANTAI a una tienda y registrado en `store_payouts` |
| Solicitud de depósito | Aviso del dueño de la tienda pidiendo el depósito de su saldo pendiente |
