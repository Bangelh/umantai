/**
 * lib/whatsapp.server.ts — aviso de pedido nuevo al WhatsApp de la tienda.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  QUÉ HACE
 *
 *  Cuando el comprador crea un pedido, la tienda recibe un WhatsApp con el
 *  número, el total y el enlace directo al pedido en su panel. Es BEST-EFFORT:
 *  el pedido ya existe y la reserva ya está hecha; un WhatsApp caído no puede
 *  revertir la venta.
 *
 *  ─── PARA QUÉ SIRVE HOY ─────────────────────────────────────────────────────
 *  Sin credenciales configuradas devuelve `not_configured` y no hace nada: el
 *  comprador igual ve el botón "Avisar a la tienda por WhatsApp" en su pedido,
 *  que abre WhatsApp con el mensaje ya escrito. Ese camino funciona sin
 *  proveedor y es el que se usa en staging.
 *
 *  ─── ACTIVAR EL ENVÍO AUTOMÁTICO ────────────────────────────────────────────
 *  WhatsApp Cloud API (Meta), sin SDK:
 *
 *    WHATSAPP_ACCESS_TOKEN       token permanente de la app de Meta
 *    WHATSAPP_PHONE_NUMBER_ID    id del número emisor (no el teléfono)
 *
 *  El destinatario sale de `stores.contact_phone`, nunca del entorno: cada
 *  tienda recibe en SU número. Un número inválido devuelve `no_phone` y no se
 *  inventa un destinatario.
 */

import { getPrefixedEnv } from './env';
import { normalizeWhatsAppPhone } from './whatsapp';
import { requirePlatformSql } from './platform-db.server';

export type StoreWhatsAppStatus =
  | 'sent'
  | 'not_configured'
  | 'no_phone'
  | 'order_not_found'
  | 'failed';

const GRAPH_VERSION = 'v21.0';
const SEND_TIMEOUT_MS = 5_000;

/**
 * Idioma de las plantillas aprobadas en Meta (`es`, `es_PE`, `en_US`…).
 *
 * Meta sólo deja mandar texto libre dentro de las 24 h siguientes a un mensaje del
 * cliente. Un pedido recién creado o una entrega son mensajes que INICIA el negocio,
 * así que fuera de esa ventana la API rechaza el texto (`131047`) y hay que usar una
 * PLANTILLA aprobada. Si `WHATSAPP_TEMPLATE_<EVENTO>` está vacío se manda texto y se
 * acepta que Meta lo rechace cuando no haya ventana abierta.
 */
function templateLanguage(): string {
  return readEnv('WHATSAPP_TEMPLATE_LANG') || 'es';
}

interface TemplateSpec {
  name: string;
  /** Valores para las variables {{1}}, {{2}}… del cuerpo de la plantilla. */
  params: string[];
}


function readEnv(key: string): string {
  return (getPrefixedEnv(key) ?? '').trim();
}

function appBaseUrl(): string {
  const raw =
    readEnv('NEXT_PUBLIC_APP_URL') ||
    (process.env.NEXT_PUBLIC_APP_URL ?? '').trim() ||
    (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim();
  return (raw || 'https://umantai.com').replace(/\/+$/, '');
}

/**
 * Envía un mensaje: plantilla aprobada si hay nombre configurado, texto si no.
 * NUNCA lanza.
 */
async function sendText(
  to: string,
  message: string,
  orderId: string,
  template?: TemplateSpec,
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const payload = template?.name
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: template.name,
            language: { code: templateLanguage() },
            components: [
              {
                type: 'body',
                parameters: template.params.map((text) => ({ type: 'text', text })),
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body: message },
        };

    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      // El cuerpo de Meta dice el motivo exacto (por ejemplo 131047: hace falta
      // plantilla porque no hay ventana de 24 h abierta).
      const detail = (await response.text().catch(() => '')).slice(0, 300);
      console.error('[whatsapp] Meta rechazó el aviso', { orderId, status: response.status, detail });
      return 'failed';
    }
    return 'sent';
  } finally {
    clearTimeout(timer);
  }
}

/** Avisa a la tienda de un pedido recién creado. NUNCA lanza. */
export async function notifyStoreNewOrderSafely(
  orderId: string,
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';

  try {
    const sql = requirePlatformSql();
    const rows = await sql`
      SELECT s.id AS store_id, s.name AS store_name, s.contact_phone,
             o.order_number, o.total, o.currency, o.item_count, o.metadata,
             o.status, o.payment_status
        FROM orders o
        JOIN stores s ON s.id = o.store_id
       WHERE o.id = ${orderId}::uuid
       LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return 'order_not_found';

    const to = normalizeWhatsAppPhone(row.contact_phone as string | null);
    if (!to) return 'no_phone';

    const currency = String(row.currency ?? 'PEN');
    const total = new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency,
    }).format(Number(row.total));

    const metadata =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    const cash = metadata.paymentMethod === 'cash';
    const status = String(row.status ?? '');
    const paymentStatus = String(row.payment_status ?? '');
    const proof =
      metadata.paymentProof && typeof metadata.paymentProof === 'object' && !Array.isArray(metadata.paymentProof)
        ? (metadata.paymentProof as Record<string, unknown>)
        : {};
    const hasProof =
      typeof proof.url === 'string' && proof.url.length > 0 && proof.status !== 'rejected';

    let paymentLine: string;
    if (
      paymentStatus === 'paid' ||
      status === 'confirmed' ||
      status === 'preparing' ||
      status === 'ready_for_pickup'
    ) {
      paymentLine = 'Pago: YA PAGADO. No tienes que confirmar el pago.';
    } else if (cash) {
      paymentLine =
        'Pago: EFECTIVO al retirar (contraentrega). Entra al kiosco y acepta o rechaza el pedido.';
    } else if (hasProof) {
      paymentLine =
        'Pago: POR CONFIRMAR. El cliente subió su comprobante. Entra al kiosco para confirmarlo o rechazarlo.';
    } else {
      paymentLine =
        'Pago: PENDIENTE. El cliente todavía no subió el comprobante de pago.';
    }

    const message = [
      `Nuevo pedido ${String(row.order_number)} · ${String(row.store_name ?? 'tu tienda')}`,
      `Total: ${total} · ${Number(row.item_count)} artículo(s)`,
      paymentLine,
      `Abrir kiosco: ${appBaseUrl()}/rediseno/negocio/${String(row.store_id)}/kiosco`,
    ].join('\n');

    const templateName = readEnv('WHATSAPP_TEMPLATE_NEW_ORDER');

    return await sendText(
      to,
      message,
      orderId,
      templateName ? { name: templateName, params: [String(row.order_number), total] } : undefined,
    );
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar a la tienda', {
      orderId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

/**
 * Avisa a la tienda que un pedido fue reembolsado (total) y quedó cancelado.
 * NUNCA lanza: el reembolso ya ocurrió y el aviso es solo operativo.
 */
export async function notifyStoreOrderRefundedSafely(
  orderId: string,
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';

  try {
    const sql = requirePlatformSql();
    const rows = await sql`
      SELECT s.id AS store_id, s.name AS store_name, s.contact_phone,
             o.order_number, o.total, o.currency, o.status, o.payment_status
        FROM orders o
        JOIN stores s ON s.id = o.store_id
       WHERE o.id = ${orderId}::uuid
       LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return 'order_not_found';

    const to = normalizeWhatsAppPhone(row.contact_phone as string | null);
    if (!to) return 'no_phone';

    const total = new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: String(row.currency ?? 'PEN'),
    }).format(Number(row.total));

    const message = [
      `Pedido reembolsado y cancelado · ${String(row.order_number)} · ${String(row.store_name ?? 'tu tienda')}`,
      `Total reembolsado: ${total}. El pedido quedó Reembolsado y el stock volvió a tu tienda.`,
      'No lo prepares ni lo entregues.',
      `Revisa el detalle: ${appBaseUrl()}/negocio/${String(row.store_id)}/pedidos/${orderId}`,
    ].join('\n');

    const templateName = readEnv('WHATSAPP_TEMPLATE_REFUNDED');

    return await sendText(
      to,
      message,
      orderId,
      templateName ? { name: templateName, params: [String(row.order_number), total] } : undefined,
    );
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar del reembolso a la tienda', {
      orderId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

/**
 * Avisa al WhatsApp del Platform Admin que una tienda espera aprobación.
 *
 * El destinatario es único y sale del entorno (`PLATFORM_ADMIN_WHATSAPP_PHONE`),
 * nunca de la tienda. NUNCA lanza: el alta ya ocurrió.
 */
export async function notifyPlatformAdminNewStoreSafely(input: {
  storeId: string;
  storeName: string;
  ownerEmail: string;
  category: string | null;
}): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';

  const to = normalizeWhatsAppPhone(readEnv('PLATFORM_ADMIN_WHATSAPP_PHONE'));
  if (!to) return 'no_phone';

  const message = [
    `Tienda por aprobar: ${input.storeName}`,
    `Cuenta: ${input.ownerEmail}`,
    `Rubro: ${input.category ?? 'sin especificar'}`,
    `Revisar y activar: ${appBaseUrl()}/admin/tiendas`,
  ].join('\n');

  try {
    return await sendText(to, message, input.storeId);
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar de la tienda pendiente', {
      storeId: input.storeId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

/**
 * Avisa al COMPRADOR que su pedido quedó entregado. NUNCA lanza.
 *
 * Se llama desde los dos caminos que cierran la entrega (kiosco y panel del
 * comerciante). El destinatario es `orders.contact_phone`, o sea el número que el
 * comprador dejó en el checkout: nunca el de la tienda.
 */
export async function notifyBuyerOrderDeliveredSafely(
  orderId: string,
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';

  try {
    const sql = requirePlatformSql();
    const rows = await sql`
      SELECT s.name AS store_name, o.contact_phone, o.contact_email,
             o.order_number, o.total, o.currency, o.metadata
        FROM orders o
        JOIN stores s ON s.id = o.store_id
       WHERE o.id = ${orderId}::uuid
       LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return 'order_not_found';

    const to = normalizeWhatsAppPhone(row.contact_phone as string | null);
    if (!to) return 'no_phone';

    const metadata =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    const buyer = metadata.buyer;
    const buyerName =
      buyer && typeof buyer === 'object' && !Array.isArray(buyer) &&
      typeof (buyer as Record<string, unknown>).fullName === 'string'
        ? String((buyer as Record<string, unknown>).fullName).trim()
        : '';

    const storeName = String(row.store_name ?? 'la tienda');
    const orderNumber = String(row.order_number);
    const total = new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: String(row.currency ?? 'PEN'),
    }).format(Number(row.total));

    const message = [
      buyerName ? `Hola ${buyerName},` : 'Hola,',
      `tu pedido ${orderNumber} de ${storeName} ya fue entregado.`,
      `Total: ${total}. ¡Gracias por comprar!`,
    ].join('\n');

    const templateName = readEnv('WHATSAPP_TEMPLATE_DELIVERED');

    return await sendText(
      to,
      message,
      orderId,
      templateName
        ? { name: templateName, params: [buyerName || 'cliente', orderNumber, storeName, total] }
        : undefined,
    );
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar al comprador de la entrega', {
      orderId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

/**
 * Avisa al COMPRADOR que su pedido ya está listo para recoger, con su PIN.
 * NUNCA lanza. El destinatario es `orders.contact_phone`.
 */
export async function notifyBuyerOrderReadySafely(
  orderId: string,
  pickupCode: string,
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';

  try {
    const sql = requirePlatformSql();
    const rows = await sql`
      SELECT s.name AS store_name, o.contact_phone, o.order_number, o.metadata
        FROM orders o
        JOIN stores s ON s.id = o.store_id
       WHERE o.id = ${orderId}::uuid
       LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return 'order_not_found';

    const to = normalizeWhatsAppPhone(row.contact_phone as string | null);
    if (!to) return 'no_phone';

    const metadata =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    const buyer = metadata.buyer;
    const buyerName =
      buyer && typeof buyer === 'object' && !Array.isArray(buyer) &&
      typeof (buyer as Record<string, unknown>).fullName === 'string'
        ? String((buyer as Record<string, unknown>).fullName).trim()
        : '';

    const storeName = String(row.store_name ?? 'la tienda');
    const orderNumber = String(row.order_number);

    const message = [
      buyerName ? `Hola ${buyerName},` : 'Hola,',
      `tu pedido ${orderNumber} de ${storeName} ya está listo para recoger.`,
      `Tu PIN de retiro es: ${pickupCode}`,
      'Dicta el PIN en el mostrador de la tienda.',
    ].join('\n');

    const templateName = readEnv('WHATSAPP_TEMPLATE_READY');

    return await sendText(
      to,
      message,
      orderId,
      templateName
        ? { name: templateName, params: [buyerName || 'cliente', orderNumber, storeName, pickupCode] }
        : undefined,
    );
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar al comprador de que el pedido está listo', {
      orderId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

/** Línea de stock bajo que se reporta a la tienda. */
export interface LowStockWhatsAppLine {
  productName: string;
  variantKey: string;
  quantityAvailable: number;
  reorderPoint: number;
}

/**
 * Avisa a la TIENDA por WhatsApp que uno o más productos quedaron con stock bajo.
 * NUNCA lanza. El destinatario es `stores.contact_phone`.
 */
export async function notifyStoreLowStockSafely(
  orderId: string,
  lines: LowStockWhatsAppLine[],
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';
  if (lines.length === 0) return 'order_not_found';

  try {
    const sql = requirePlatformSql();
    const rows = await sql`
      SELECT s.id AS store_id, s.name AS store_name, s.contact_phone
        FROM orders o
        JOIN stores s ON s.id = o.store_id
       WHERE o.id = ${orderId}::uuid
       LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return 'order_not_found';

    const to = normalizeWhatsAppPhone(row.contact_phone as string | null);
    if (!to) return 'no_phone';

    const items = lines.map(
      (line) =>
        `- ${line.productName}${line.variantKey ? ` (${line.variantKey})` : ''}: quedan ${line.quantityAvailable} (reorden en ${line.reorderPoint})`,
    );

    const message = [
      `Stock bajo · ${String(row.store_name ?? 'tu tienda')}`,
      ...items,
      `Registra un ingreso de mercadería: ${appBaseUrl()}/rediseno/negocio/${String(row.store_id)}#inventario`,
    ].join('\n');

    return await sendText(to, message, orderId);
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar de stock bajo a la tienda', {
      orderId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

/** Avisa a la tienda que el cliente subió la captura del pago. NUNCA lanza. */
export async function notifyStorePaymentProofSafely(
  orderId: string,
): Promise<StoreWhatsAppStatus> {
  const token = readEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return 'not_configured';

  try {
    const sql = requirePlatformSql();
    const rows = await sql`
      SELECT s.id AS store_id, s.contact_phone,
             o.order_number, o.total, o.currency, o.metadata
        FROM orders o
        JOIN stores s ON s.id = o.store_id
       WHERE o.id = ${orderId}::uuid
       LIMIT 1
    `;

    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return 'order_not_found';

    const to = normalizeWhatsAppPhone(row.contact_phone as string | null);
    if (!to) return 'no_phone';

    const metadata =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    const buyer = metadata.buyer;
    const buyerName =
      buyer && typeof buyer === 'object' && !Array.isArray(buyer) &&
      typeof (buyer as Record<string, unknown>).fullName === 'string'
        ? String((buyer as Record<string, unknown>).fullName).trim()
        : '';

    const total = new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: String(row.currency ?? 'PEN'),
    }).format(Number(row.total));

    const message = [
      `Comprobante recibido · pedido ${String(row.order_number)}`,
      `${buyerName || 'Tu cliente'} subió la captura del pago (${total}).`,
      'Revísala y confirma o rechaza el pago en el kiosco.',
      `${appBaseUrl()}/rediseno/negocio/${String(row.store_id)}/kiosco`,
    ].join('\n');

    return await sendText(to, message, orderId);
  } catch (error) {
    console.error('[whatsapp] no se pudo avisar del comprobante', {
      orderId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}
