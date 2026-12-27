# Guía para presentar UMANTAI a Omar (uso interno)

Esta guía es para ti, no para enviársela a Omar.
Los documentos para enviarle son `docs/UMANTAI-PARA-OMAR.pdf` y
`docs/UMANTAI-ESTADO-Y-PRUEBAS.pdf` (y sus `.md` en `docs/`).

---

## 1. Antes de escribirle (5 minutos)

- [ ] Abre https://umantai.com/api/health y confirma `ok: true`.
- [ ] Abre https://umantai.com y https://umantai.com/rediseno en el celular y
      en la laptop: deben verse bien y cargar.
- [ ] Revisa que la tienda demo esté en plan Free (no dejamos cobros activos).
- [ ] Ten a la mano `docs/UMANTAI-PARA-OMAR.pdf` y
      `docs/UMANTAI-ESTADO-Y-PRUEBAS.pdf` para enviarlos por WhatsApp o correo.
- [ ] Decide la fecha y hora de la reunión ANTES de escribirle: mejor dar una
      opción concreta que preguntar "cuándo puedes". Ejemplo: "¿te va el lunes
      a las 7 p. m. o el martes a las 11 a. m.?".
- [ ] Elige cómo se la muestras: videollamada (Google Meet o WhatsApp) o en
      persona con tu laptop.

## 2. Mensaje para Omar por WhatsApp (copiar y pegar)

> Oye Omar, feliz Navidad 🎄. Te escribo con calma. No nos hemos hablado en un
> par de semanas y quería contarte que UMANTAI ya está terminado y en
> producción en umantai.com. Está la web pública, el panel para las tiendas, el
> panel de administración, el CMS, los pagos con Mercado Pago, los avisos por
> correo y WhatsApp, y el rediseño nuevo en umantai.com/rediseno.
> Probé de verdad una compra, su reembolso y una suscripción de plan cobrada y
> devuelta, así que sé que funciona. Te armé dos PDFs con capturas y todo lo
> que hace (y lo que falta antes de abrirlo al público). ¿Cuándo te cae bien
> que te lo muestre? Te propongo el lunes 29 a las 7 p. m. o el martes 30 a las
> 11 a. m., 30 minutos y te comparto pantalla. Si prefieres en persona, voy
> donde estés. Cualquier día me acomoda.

Notas sobre el mensaje:
- No mandes un texto largo con viñetas: se ve artificial.
- Si te responde con otra fecha, confirma esa y listo.
- Puedes pegar los PDFs justo después de la primera respuesta, no en el primer
  mensaje.
- Si te pregunta "¿ya está listo para abrir?", sé honesto: está listo para
  mostrar y para un piloto; para abrir al público faltan datos legales,
  WhatsApp con tarjeta/plantillas y Vercel Pro.

## 3. Si te pide que le digas "qué le voy a mostrar" (resumen de 30 segundos)

"Es un marketplace de barrio. El vecino busca cerca de su casa, ve el stock
real de la tienda y paga con Mercado Pago o con Yape mandando su comprobante.
La tienda maneja su catálogo, sus pedidos y su kiosco de entrega con PIN. Y
nosotros, desde el panel de plataforma, vemos tiendas, planes, reclamos y a
quién hay que depositarle el dinero que ya se cobró. Está todo en producción."

## 4. Recorrido de la reunión (20–30 minutos)

1. **Portada actual** (`umantai.com`): busca "arroz" en vivo. Muestra que los
   productos y tiendas son datos reales de la base.
2. **Rediseño** (`umantai.com/rediseno`): el mapa del barrio, "Ver las tiendas",
   categorías y productos con stock hoy. Explica: es la misma app real con otra
   piel, no una maqueta; se entra por `/rediseno`.
3. **Vitrina de Bodega La Esquina** (`/bodega-la-esquina`): stock real, ficha
   del producto con variantes (1 kg / 5 kg). Ejemplo directo:
   `/bodega-la-esquina/p/arroz-granel`.
4. **Carrito y checkout** (`/carrito`): pago con Mercado Pago o pago manual con
   comprobante. En el rediseño: `/rediseno/carrito`.
5. **Panel de la tienda** (`/negocio/<id>`): pedidos por preparar, listos, stock
   bajo, saldo pendiente y botón "Solicitar depósito". Los pedidos están en la
   misma pantalla, sección "Pedidos" (`/negocio/<id>#pedidos`).
6. **Kiosco** (`/negocio/<id>/kiosco`): entrega con número de pedido + PIN.
7. **Panel de admin** (`/admin`, `/admin/pagos`, `/admin/tiendas`,
   `/admin/reclamaciones`, `/admin/planes`): resumen, tiendas, reclamos y pagos
   a tiendas.
8. **Libro de reclamaciones** (`/libro-de-reclamaciones`): obligatorio en Perú;
   muestra que existe y su seguimiento.
9. **Pruebas reales**: enséñale el resumen de la sección 2 del PDF para Omar
   (pago S/ 5, reembolso, suscripción S/ 15 cobrada y reembolsada) o, si
   quieres, haz un cobro en vivo y reembálsalo en Mercado Pago delante de él.
10. **Pendientes y próximos pasos**: los 3 puntos de la sección 5 del PDF
    (datos legales, WhatsApp, Vercel Pro) y la propuesta de piloto.

No leas los documentos en voz alta. La reunión es para mostrar el sitio.

## 5. Qué NO decir

- No digas que "ya está listo para abrir al público" sin aclarar los tres
  pendientes (datos legales, WhatsApp, Vercel Pro).
- No presentes los números del panel admin como ventas reales: las tiendas y
  pedidos de la demo son datos de prueba. Los cobros reales fueron S/ 5.00 y
  S/ 15.00, ya reembolsados.
- No prometas reparto a domicilio ni app nativa: no existen en esta versión.
- No digas que el dinero llega solo a cada tienda: hoy entra a Mercado Pago de
  UMANTAI y se deposita manualmente desde `/admin/pagos`.
- No inventes razón social, RUC ni fechas legales.
- No digas que WhatsApp funciona siempre: hoy solo con la ventana de 24 h
  abierta.

## 6. Preguntas que Omar puede hacer y respuestas cortas

| Pregunta | Respuesta |
| --- | --- |
| ¿Cuánto cuesta mantenerlo? | Hoy S/ 0 fijos. Al abrir: US$ 20 de Vercel Pro + WhatsApp (≈ S/ 15–20) + comisión de Mercado Pago (≈ S/ 100–130 al mes de total con poco volumen). Detalle en `COSTOS-LANZAMIENTO.md`. |
| ¿Cómo ganamos dinero? | Suscripción mensual de las tiendas: Free (25 productos), Starter S/ 15/mes (50), Growth S/ 29/mes (100). No hay comisión por venta ni publicidad. |
| ¿El dinero de las ventas a dónde va? | A la cuenta de Mercado Pago de UMANTAI. Se ve el saldo por tienda en `/admin/pagos` y se registra el depósito al hacerlo. |
| ¿Puedo cobrar con tarjeta? | Sí, para planes con débito automático (ya probado con cobro real). Para pedidos se paga con Mercado Pago (tarjeta, Yape, etc.) o manual con comprobante. |
| ¿Se puede usar en el celular? | Sí, todo el sitio y los paneles están pensados para celular. No hay app para descargar. |
| ¿Hace envíos? | No en esta versión. El pedido se recoge en la tienda con PIN. |
| ¿Qué falta para abrir? | Datos legales (razón social, RUC, domicilio, jurisdicción), WhatsApp con tarjeta y plantillas, y Vercel Pro. |
| ¿Quién lo hizo? | Tú, y el código está documentado en `ARCHITECTURE.md` y `DEPLOYMENT.md`. |

## 7. Después de la reunión

- [ ] Anota las 3 a 5 cosas que Omar pidió cambiar o priorizar.
- [ ] Si pidió una fecha de apertura, valida que queden cubiertos los 7 puntos
      de la sección 5 del PDF para Omar.
- [ ] Si Omar define los datos legales, pídelos por escrito (razón social, RUC,
      domicilio fiscal, jurisdicción) y actualízalos en `config/business.ts`.
- [ ] Envía por correo o WhatsApp el PDF de estado y pruebas si lo pidió.
- [ ] No hagas push ni cambies producción sin decidirlo con calma.

## 8. Documentos que puedes enviarle

| Archivo | Para qué sirve |
| --- | --- |
| `docs/UMANTAI-PARA-OMAR.pdf` | Documento principal con capturas: qué es, qué hace, qué no hace, pendientes y pasos. |
| `docs/UMANTAI-ESTADO-Y-PRUEBAS.pdf` | Respaldo técnico: pruebas reales, seguridad, costos y decisiones abiertas. |
| `ARCHITECTURE.pdf` | Arquitectura y especificación, si te pide detalle técnico. |

## 9. Estado de la demo (para ti)

- Tienda demo: Bodega La Esquina (`/bodega-la-esquina`), plan Free.
- Se probaron y reembolsaron: pedido `UM-2026-001019` (S/ 5.00, Yape) y
  suscripción Starter (S/ 15.00, tarjeta). Todo quedó revertido.
- No hay cobros activos.
- El token de Vercel que quedó en `.env.local` no tiene acceso al equipo; hay
  que rotarlo.
