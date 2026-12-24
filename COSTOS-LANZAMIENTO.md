# Costos al lanzar UMANTAI al público

Lista de lo que cuesta hoy, lo que empezará a cobrarse cuando el sitio venda de
verdad y lo que hay que contratar antes de abrirlo. Precios en USD sin IGV,
revisados en las páginas oficiales de cada proveedor. El tipo de
cambio usado es S/ 3.80 por USD (el mismo de `BILLING_USD_TO_PEN`).

## Resumen

| Momento | Costo fijo mensual aproximado |
|---|---|
| Hoy (demo con número de prueba) | S/ 0 |
| Lanzamiento con poco volumen (≈50 pedidos/mes) | US$ 20–25 + WhatsApp + comisión de Mercado Pago (≈S/ 100–130) |
| Crecimiento (≈500 pedidos/mes) | US$ 40–60 + WhatsApp + comisión de Mercado Pago (≈S/ 230–330) |

Lo variable más importante es WhatsApp (por mensaje) y Mercado Pago (por venta).

## 1. Hosting: Vercel

- **Hoy:** plan Hobby, US$ 0. Sirve para la demo, pero sus términos lo limitan a
  uso **personal o no comercial**. Un sitio que cobra por vender no puede quedarse
  en Hobby.
- **Al lanzar:** plan **Pro**, **US$ 20/mes** por el asiento que publica. Incluye
  US$ 20 de crédito de uso al mes; lo que pase de ese crédito se cobra por uso
  (sin tope, salvo que se configure un límite en *Spend Management*).
- Asientos extra para desarrolladores: US$ 20/mes cada uno. Los de solo lectura
  son gratis.
- En la práctica, con el tráfico actual el crédito alcanza y el costo es
  US$ 20/mes (≈S/ 76 + impuestos).

## 2. Base de datos: Neon (Postgres)

- **Hoy:** plan Free, US$ 0. Incluye 100 CU-horas de cómputo al mes, 1 GB de
  almacenamiento, 5 GB de tráfico y escala a cero a los 5 minutos sin uso.
- **Cuándo pagar:** si pasa de 1 GB de datos o de 100 CU-horas al mes. El plan
  **Launch** no tiene mínimo mensual: cobra **US$ 0.106 por CU-hora** y
  **US$ 0.35 por GB-mes**, con 500 GB de tráfico incluido.
- Estimado realista para UMANTAI con poco tráfico: **US$ 0–5/mes**. El ejemplo
  típico de Neon es US$ 15–16/mes para un proyecto con más carga.
- **Ojo:** hoy las imágenes se guardan en la base (`MEDIA_DRIVER=db`). Cada foto
  de producto y cada comprobante consumen ese 1 GB. Antes de crecer conviene
  pasar las imágenes a Cloudflare R2 (ver punto 6).

## 3. Correos: Resend

- **Hoy:** plan Free, US$ 0. Incluye 3,000 correos al mes con tope de **100 por
  día** y 1 dominio verificado (`umantai.com` ya está verificado con SPF/DKIM).
- **Cuándo pagar:** si se pasan los 100 correos diarios o 3,000 al mes. Plan
  **Pro**: **US$ 20/mes** por 50,000 correos (US$ 35 por 100,000). Excedente:
  US$ 0.90 por cada 1,000.
- Un pedido manda 2–4 correos (comprador y tienda). Con menos de 25 pedidos al
  día, el plan gratis alcanza.

## 4. WhatsApp Business (Meta) — el gasto variable principal

Para avisos automáticos a números reales hace falta:

1. **Un número de teléfono que no esté en WhatsApp** (chip nuevo o número fijo).
   El costo depende del operador; Meta no cobra por el número.
2. **Método de pago en Meta Business** (tarjeta). Sin tarjeta, Meta corta el
   envío al pasar el límite gratuito.
3. **Plantillas aprobadas** por Meta    para cada aviso. Meta no deja iniciar una
   conversación con texto libre: fuera de las 24 h desde que el destinatario
   escribe, solo pasan plantillas aprobadas. Hoy el código ya soporta plantillas
   para pedido nuevo, pedido listo, entregado y reembolsado
   (`WHATSAPP_TEMPLATE_NEW_ORDER`, `_READY`, `_DELIVERED`, `_REFUNDED`). Faltan
   plantillas para **stock bajo**, **comprobante recibido** y **tienda nueva pendiente**.

**Tarifa de Meta para Perú (desde el 01/10/2026, por mensaje entregado):**

| Tipo | USD | Soles |
|---|---|---|
| Utilidad (pedido, PIN, entrega, stock bajo) | US$ 0.03 | S/ 0.0998 |
| Marketing (promociones) | US$ 0.0703 | S/ 0.2339 |
| Servicio (respuestas dentro de la ventana de 24 h) | US$ 0.03 | S/ 0.0998, después de 1,000 gratis al mes por número |
| Autenticación (códigos) | US$ 0.03 | S/ 0.0998 |

Los mensajes de utilidad se cobran aunque estén dentro de la ventana de 24 h.

**Estimado por pedido** (avisos que ya existen en el código):

| Aviso | Destino | Costo |
|---|---|---|
| Pedido nuevo | tienda | S/ 0.0998 |
| Stock bajo (solo si el stock cruza el punto de reorden) | tienda | S/ 0.0998 |
| Pedido listo con PIN | comprador | S/ 0.0998 |
| Pedido entregado | comprador | S/ 0.0998 |
| Comprobante recibido (cuando se sube captura) | tienda | S/ 0.0998 |

- **≈S/ 0.30 a S/ 0.40 por pedido** (3–4 mensajes).
- 50 pedidos/mes ≈ **S/ 15–20/mes**.
- 500 pedidos/mes ≈ **S/ 150–200/mes**.
- Si se agregan mensajes de marketing, suben a S/ 0.2339 cada uno; conviene no
  usar esa categoría sin necesidad.

## 5. Mercado Pago (pagos y suscripciones)

- **Mensualidad:** no cobra. **Afiliación:** no cobra. Pasar el dinero a tu banco
  tampoco tiene costo según su web.
- **Comisión por venta con Checkout / Link de pago en Perú:** **3.49 % +
  S/ 1.00 + IGV** si recibes el dinero al instante, o **3.29 % + S/ 1.00 + IGV**
  a 14 días. Sobre S/ 25,000 en ventas al mes la tarifa publicada sube a 3.99 % +
  S/ 1.00. Esa tasa aplica igual a tarjeta, Yape, PagoEfectivo y saldo.
- **Ejemplo:** venta de S/ 50 → 3.49 % (S/ 1.75) + S/ 1.00 = S/ 2.75 + IGV
  (S/ 0.50) ≈ **S/ 3.25** de comisión. Queda ≈ S/ 46.75.
- **Consecuencia para UMANTAI:** hoy el dinero de las ventas en línea entra a la
  cuenta de Mercado Pago de UMANTAI (no la de cada tienda). La comisión se paga
  una vez por cada cobro. Después se deposita a la tienda por Yape, Plin o
  transferencia y se registra en `/admin/pagos`. Al depositar sale también la
  comisión del banco, si la hay.
- **Reembolsos:** el total devuelto sale de la cuenta de Mercado Pago; conviene
  confirmar en el panel si la comisión se devuelve o no (no está documentado de
  forma clara).
- **Suscripciones de planes** (`BILLING_PROVIDER=mercadopago`): la tienda paga
  el plan con débito automático en Mercado Pago; aplica la misma comisión por
  cobro. El cobro manual por Yape/transferencia sigue disponible y no tiene
  comisión de pasarela, pero exige trabajo manual.

## 6. Imágenes: Cloudflare R2

- **Hoy:** las imágenes van a la base de datos (`MEDIA_DRIVER=db`), así que su
  costo es el almacenamiento de Neon.
- **R2:** 10 GB gratis al mes, 1 millón de escrituras y 10 millones de lecturas
  gratis. Después: **US$ 0.0185 por GB-mes** (sube desde el 01/01/2027; antes
  US$ 0.015) y sin costo por tráfico de salida.
- Para una tienda con cientos de fotos, R2 cuesta **US$ 0–2/mes**. Conviene
  activarlo (`MEDIA_DRIVER=r2` + variables `R2_*`) antes de que las imágenes
  llenen el 1 GB del plan gratis de Neon.

## 7. Otros costos

| Servicio | Hoy | Al crecer |
|---|---|---|
| Dominio `umantai.com` | Renovación anual al registrador (consultar precio en el panel; suele ser US$ 10–20/año) | Igual |
| DNS Cloudflare | US$ 0 | US$ 0 (Pro opcional US$ 20–25/mes) |
| Mapa (MapLibre + OpenStreetMap) | US$ 0 | Las teselas públicas de OpenStreetMap son gratis, pero su política de uso limita el tráfico alto. Con mucho tráfico: proveedor de teselas (hay planes gratis y de pago). |
| Upstash Redis (límite de intentos global, opcional) | US$ 0 (plan gratis) | Según uso; pequeño |
| Vercel Cron | Incluido en el plan | Incluido |

## 8. Lo que hay que hacer antes de abrir al público

1. [ ] Pasar Vercel a **Pro** (US$ 20/mes) y activar un límite de gasto en
       *Spend Management*.
2. [ ] Configurar **método de pago en Meta Business**, comprar o asignar el
       número real de WhatsApp y crear/aprobar las plantillas de los 6 avisos.
       Cargar `WHATSAPP_TEMPLATE_*` en Vercel y completar el soporte de plantilla
       para stock bajo, comprobante y admin.
3. [ ] Revisar el consumo de **Neon** (almacenamiento y CU-horas) y pasar las
       imágenes a **R2** si las fotos crecen.
4. [ ] Confirmar la fecha de renovación de **umantai.com**.
5. [ ] Definir quién revisa `/admin/pagos` y deposita a las tiendas el saldo de
       Mercado Pago.
6. [ ] Completar los datos legales en `config/business.ts` (razón social, RUC,
       dirección, correo legal, teléfono, redes y jurisdicción).

> Verificado con dinero real: compra con Yape y reembolso total, y
> suscripción de plan cobrada, reembolsada y cancelada (ver `PRUEBAS-MANUALES.md`).
> La infraestructura sigue en planes gratuitos (Vercel Hobby, Neon Free, Resend
> Free); el paso a Pro es el punto 1 de esta lista.

## Fuentes

- Vercel: https://vercel.com/pricing · https://vercel.com/docs/limits/fair-use-guidelines
- Neon: https://neon.com/docs/introduction/plans · https://neon.com/pricing
- Resend: https://resend.com/pricing
- WhatsApp (Meta): https://developers.facebook.com/docs/whatsapp/pricing ·
  tarifas de Perú revisadas en fuentes públicas
  (https://rexenda.com/whatsapp/pricing/peru · https://conit.pe/blog/whatsapp-business-api-peru-precio)
- Mercado Pago Perú: https://www.mercadopago.com.pe/herramientas-para-vender/check-out ·
  https://conit.pe/herramientas/calculadora-mercado-pago
- Cloudflare R2: https://developers.cloudflare.com/r2/platform/pricing/
