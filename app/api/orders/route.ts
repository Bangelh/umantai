import { NextRequest, NextResponse, after } from 'next/server';
import { getAllOverrides, hasDatabaseConnection } from '@/lib/db';
import { baseProductsData, getProductOptions, type Product } from '@/lib/products';
import {
  COMMERCE_ERROR_MESSAGES,
  classifyCommerceError,
  isFulfillmentType,
  isOrderChannel,
  normalizeVariantSelection,
  variantKeyForSelection,
  type CreateOrderLineInput,
  type ProductVariant,
  type ShippingAddress,
} from '@/lib/commerce';
import {
  createOrder,
  expireStaleOrders,
  getOrderByPublicToken,
  getVariantAvailability,
  isCommerceDbConfigured,
} from '@/lib/commerce.server';
import { buildStockConflictResponse, findStockShortages } from '@/lib/stock-conflict';
import { getSessionUser } from '@/lib/auth.server';
import {
  DEFAULT_STORE_ID,
  DEFAULT_STORE_SLUG,
  getStorePaymentInfoBySlug,
} from '@/lib/stores.server';
import { resolveStoreCheckout } from '@/lib/store-catalog.server';
import { CatalogError } from '@/lib/catalog';
import { rateLimitGate } from '@/lib/rate-limit-http.server';
import { withRequestLogging } from '@/lib/observability.server';
import { notifyStoreNewOrderSafely } from '@/lib/whatsapp.server';
import { notifyNewOrderSafely } from '@/lib/notifications.server';
import { isPlatformAdminUser } from '@/lib/platform-admin.server';
import { ensureOrderCheckout } from '@/lib/order-checkout.server';
import { isMercadoPagoConfigured } from '@/lib/mercadopago.server';

/**
 * POST /api/orders — crea un pedido del carrito y reserva su stock.
 *
 * DECISIÓN DE SEGURIDAD IMPORTANTE
 *   El navegador SOLO manda `productSlug`, `quantity` y `variant`. El precio y el
 *   nombre los resuelve el servidor contra el catálogo (base + overrides de /admin).
 *   Mandar el precio desde el cliente es la forma clásica de que alguien "compre"
 *   un iPhone a S/ 1.00.
 *
 * Body:
 *   {
 *     idempotencyKey?: string,          // UUID que genera el carrito por intento de pago
 *     contactEmail: string,             // requerido
 *     contactPhone?: string,
 *     fullName?: string,
 *     docType?: 'DNI' | 'CE' | ...,     // se guarda en la metadata del pedido
 *     docNumber?: string,
 *     channel?: 'web' | 'kiosk' | 'admin' | 'whatsapp',
 *     fulfillmentType: 'pickup_locker' | 'pickup_counter' | 'delivery',
 *     lockerCode?: string,
 *     customerNote?: string,
 *     shippingAddress?: ShippingAddress,   // requerido si fulfillmentType = 'delivery'
 *     // shippingTotal NO se acepta del cliente: se calcula en el servidor.
 *     items: [{ productSlug: string, quantity: number, variant?: { color?, storage? } }]
 *   }
 *
 * Respuestas: 201 con el pedido · 400 validación · 409 sin stock/transición inválida · 503 sin BD.
 *
 * Moneda: PEN (Soles). El negocio cobra con Yape, Plin, transferencia o efectivo;
 * el comprador sube su comprobante y la tienda lo aprueba.
 */

/** TTL de la reserva de stock. Súbelo si el checkout real es más lento. */
const RESERVATION_TTL_MINUTES = (() => {
  const raw = Number(process.env.COMMERCE_RESERVATION_TTL_MINUTES);
  return Number.isFinite(raw) && raw > 0 ? raw : 15;
})();

/** Límite defensivo por línea (no hay tope en la BD; evita un carrito absurdo). */
const MAX_LINE_QUANTITY = 99;

interface OrderRequestBody {
  idempotencyKey?: unknown;
  contactEmail?: unknown;
  contactPhone?: unknown;
  fullName?: unknown;
  docType?: unknown;
  docNumber?: unknown;
  channel?: unknown;
  fulfillmentType?: unknown;
  lockerCode?: unknown;
  customerNote?: unknown;
  shippingAddress?: unknown;
  items?: unknown;
  /** Tienda de la vitrina. Ausente = catálogo legacy (fase 1). */
  storeSlug?: unknown;
  /** mercadopago | yape | plin | bank | cash. El efectivo exige cuenta y tienda que lo acepte. */
  paymentMethod?: unknown;
}

type OrderPaymentMethod = 'mercadopago' | 'yape' | 'plin' | 'bank' | 'cash';

const PAYMENT_METHODS: readonly OrderPaymentMethod[] = ['mercadopago', 'yape', 'plin', 'bank', 'cash'];

function readPaymentMethod(value: unknown): OrderPaymentMethod {
  return typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value)
    ? (value as OrderPaymentMethod)
    : 'yape';
}

interface RawOrderLine {
  productSlug?: unknown;
  storeSlug?: unknown;
  quantity?: unknown;
  variant?: unknown;
}

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * Costo de envío resuelto SIEMPRE en el servidor. El navegador no puede fijarlo
 * (`body.shippingTotal` se ignora). Solo el delivery puede tener costo; la
 * tarifa plana sale de `SHIPPING_FLAT_FEE_PEN` (vacío o 0 = envío gratis).
 */
function resolveShippingTotal(fulfillmentType: string): number {
  if (fulfillmentType !== 'delivery') return 0;
  const raw = Number(process.env.SHIPPING_FLAT_FEE_PEN);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.round(raw * 100) / 100;
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Imagen de la línea: override de /admin si existe, si no la del catálogo base. */
/**
 * Lee disponibilidad REAL de los SKU del carrito y devuelve solo los cortos.
 * Un fallo de lectura NO bloquea la compra: el motor transaccional sigue siendo
 * la autoridad y devolverá su propio 409.
 */
async function findShortages(
  lines: CreateOrderLineInput[],
  storeId = DEFAULT_STORE_ID,
) {
  try {
    const slugs = [...new Set(lines.map((line) => line.productSlug))];
    const availability = await getVariantAvailability(slugs, 'MAIN', storeId);
    return findStockShortages(
      lines.map((line) => ({
        productSlug: line.productSlug,
        productName: line.productName,
        variantKey: line.variantKey ?? '',
        quantity: line.quantity,
      })),
      availability,
    );
  } catch (error) {
    console.error('POST /api/orders: no se pudo pre-validar stock', error);
    return [];
  }
}

function pickImage(override: Record<string, unknown>, base: Product): string | null {
  const overrideImages = override.images;
  if (Array.isArray(overrideImages) && typeof overrideImages[0] === 'string') {
    return overrideImages[0];
  }
  return base.images?.[0] ?? null;
}

async function handleCreateOrder(request: NextRequest) {
  // Un pedido es una operación cara (reserva stock y crea filas). 12/min por IP
  // frena bucles de doble clic sin estorbar a una persona.
  const gate = await rateLimitGate(request, 'orders', { limit: 12, windowMs: 60_000 });
  if (gate) return gate;

  if (!hasDatabaseConnection() || !isCommerceDbConfigured()) {
    return NextResponse.json(
      { error: 'Database not configured. Run `vercel env pull .env.local` and apply db/migrations/001_commerce_core.sql.' },
      { status: 503 },
    );
  }

  let body: OrderRequestBody;
  try {
    body = (await request.json()) as OrderRequestBody;
  } catch {
    return badRequest('Invalid JSON body');
  }

  // ── Identidad (opcional): el checkout de invitado sigue siendo válido ─────
  // Si hay sesión, el pedido se asocia a `orders.user_id`. Nunca se exige login.
  const sessionUser = await getSessionUser(request.headers);
  if (sessionUser && (await isPlatformAdminUser(sessionUser))) {
    return NextResponse.json(
      {
        error: 'Las cuentas de administración de UMANTAI no pueden comprar. Usa una cuenta de comprador.',
        code: 'platform_admin_cannot_buy',
      },
      { status: 403 },
    );
  }

  // ── Validación del contacto ────────────────────────────────────────────────
  const contactEmail =
    asTrimmedString(body.contactEmail)?.toLowerCase() ?? sessionUser?.email?.toLowerCase() ?? '';
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return badRequest('A valid contactEmail is required');
  }

  const fulfillmentType = body.fulfillmentType;
  if (!isFulfillmentType(fulfillmentType)) {
    return badRequest('fulfillmentType must be one of: pickup_locker, pickup_counter, delivery');
  }

  const shippingAddress = (body.shippingAddress ?? null) as ShippingAddress | null;
  if (fulfillmentType === 'delivery' && !shippingAddress) {
    return badRequest('shippingAddress is required when fulfillmentType is "delivery"');
  }

  const rawItems = body.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return badRequest('items must be a non-empty array');
  }

  // ── Resolución de precios en el SERVIDOR ───────────────────────────────────
  // Dos caminos, ambos con el precio resuelto en el servidor:
  //   · `storeSlug` de una tienda de la plataforma → `store_products`.
  //   · sin tienda (o la legacy)                    → catálogo base + overrides.
  const storeSlug = asTrimmedString(body.storeSlug);
  const paymentMethod = readPaymentMethod(body.paymentMethod);
  const lineStoreHints = rawItems
    .map((raw) => asTrimmedString(((raw ?? {}) as RawOrderLine).storeSlug))
    .filter((slug): slug is string => !!slug);
  const isPlatformStore =
    (!!storeSlug && storeSlug !== DEFAULT_STORE_SLUG) ||
    lineStoreHints.some((slug) => slug !== DEFAULT_STORE_SLUG);

  let storeId = DEFAULT_STORE_ID;
  let lines: CreateOrderLineInput[] = [];

  if (isPlatformStore) {
    // La tienda se deriva de `stores` + `store_products`; el `store_id` que
    // pudiera venir del navegador no se usa. Un carrito cross-store se rechaza.
    try {
      const resolved = await resolveStoreCheckout(
        storeSlug ?? lineStoreHints[0] ?? null,
        rawItems.map((raw) => {
          const line = (raw ?? {}) as RawOrderLine;
          return {
            productSlug: asTrimmedString(line.productSlug) ?? '',
            storeSlug: asTrimmedString(line.storeSlug),
            quantity: Number(line.quantity),
            variant:
              line.variant && typeof line.variant === 'object'
                ? (line.variant as Record<string, unknown>)
                : {},
          };
        }),
      );
      storeId = resolved.store.id;
      lines = resolved.lines;
    } catch (error) {
      if (error instanceof CatalogError) {
        return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
      }
      throw error;
    }
  } else {
    // Una sola query para todos los overrides de /admin (no N queries).
    const overrides = await getAllOverrides();

    for (const [index, raw] of rawItems.entries()) {
      const line = (raw ?? {}) as RawOrderLine;
      const productSlug = asTrimmedString(line.productSlug);
      if (!productSlug) return badRequest(`items[${index}].productSlug is required`);

      const base = baseProductsData.find((product) => product.slug === productSlug);
      if (!base) return badRequest(`Unknown product in items[${index}]: "${productSlug}"`);

      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
        return badRequest(`items[${index}].quantity must be an integer between 1 and ${MAX_LINE_QUANTITY}`);
      }

      const override = (overrides[productSlug] ?? {}) as Record<string, unknown>;
      const overridePrice = override.price;
      const unitPrice =
        typeof overridePrice === 'number' && Number.isFinite(overridePrice) && overridePrice >= 0
          ? overridePrice
          : base.price;

      const variant: ProductVariant =
        line.variant && typeof line.variant === 'object' ? (line.variant as ProductVariant) : {};

      // ── Validación SERVER-SIDE de la variante ───────────────────────────────
      // El navegador solo elige; acá se comprueba que la selección sea una combinación
      // real del producto (una opción por cada eje declarado, sin opciones de más).
      // Producto sin variantes: solo vale la selección vacía (`variant_key = ''`).
      const options = getProductOptions(base);
      const variantKey = variantKeyForSelection(options, variant);
      if (variantKey === null) {
        return badRequest(
          `items[${index}].variant is not a valid selection for "${productSlug}"`,
        );
      }

      lines.push({
        productSlug,
        productName: typeof override.name === 'string' ? override.name : base.name,
        productBrand: typeof override.brand === 'string' ? override.brand : base.brand,
        imageUrl: pickImage(override, base),
        // Se guarda la selección normalizada (sin claves vacías) y la clave canónica
        // que comparte `inventory`. La clave SIEMPRE se deriva acá, nunca del cliente.
        variant: normalizeVariantSelection(variant),
        variantKey,
        quantity,
        unitPrice,
      });
    }
  }

  // ── Efectivo: solo compradores con cuenta y tiendas que lo acepten ──────────
  // El efectivo no se paga por adelantado: la tienda recibe el pedido y confirma
  // si acepta el método antes de prepararlo. Sin sesión no hay a quién reclamarle
  // el pedido, así que se rechaza en el servidor (no solo en la UI).
  if (paymentMethod === 'cash') {
    if (!sessionUser) {
      return NextResponse.json(
        {
          error: 'Inicia sesión para pagar en efectivo al retirar.',
          code: 'cash_requires_account',
        },
        { status: 403 },
      );
    }
    if (!storeSlug) {
      return NextResponse.json(
        { error: 'El pago en efectivo no está disponible para este catálogo.', code: 'cash_unavailable' },
        { status: 400 },
      );
    }
    const payments = await getStorePaymentInfoBySlug(storeSlug).catch(() => null);
    if (!payments?.cash) {
      return NextResponse.json(
        { error: 'Esta tienda no acepta pago en efectivo.', code: 'cash_unavailable' },
        { status: 400 },
      );
    }
  }

  // ── Pago en línea: solo si la pasarela está configurada ────────────────────
  if (paymentMethod === 'mercadopago' && !isMercadoPagoConfigured()) {
    return NextResponse.json(
      {
        error: 'El pago en línea no está disponible en este momento.',
        code: 'online_payment_unavailable',
      },
      { status: 503 },
    );
  }

  // ── Validación de stock FRESCA antes de crear el pedido ─────────────────────
  // El carrito muestra el stock de cuando se agregó el producto; para cuando el
  // comprador confirma, otro checkout pudo llevarse las últimas unidades. Acá se
  // lee `inventory` de nuevo y se responde con el DETALLE por SKU. La autoridad
  // final sigue siendo la reserva transaccional de `createOrder()`.
  const shortages = await findShortages(lines, storeId);
  if (shortages.length > 0) {
    return NextResponse.json(
      buildStockConflictResponse(COMMERCE_ERROR_MESSAGES.insufficient_stock, shortages),
      { status: 409 },
    );
  }

  // ── Metadata: datos del invitado y documento ────────────────────────────────
  // El pedido invitado no crea fila en `customers`; guardamos el snapshot de contacto
  // y el documento aquí. Fase 2 puede promoverlo a cliente registrado.
  const buyer: Record<string, string> = {};
  const fullName = asTrimmedString(body.fullName);
  const docType = asTrimmedString(body.docType);
  const docNumber = asTrimmedString(body.docNumber);
  const contactPhone = asTrimmedString(body.contactPhone);
  if (fullName) buyer.fullName = fullName;
  if (docType) buyer.docType = docType;
  if (docNumber) buyer.docNumber = docNumber;
  if (contactPhone) buyer.phone = contactPhone;

  const metadata: Record<string, unknown> = { channel: 'web_checkout' };
  if (Object.keys(buyer).length > 0) metadata.buyer = buyer;
  if (storeSlug) metadata.storeSlug = storeSlug;
  if (sessionUser) metadata.userId = sessionUser.id;
  metadata.paymentMethod = paymentMethod;

  const idempotencyKey = asTrimmedString(body.idempotencyKey);
  const channel = isOrderChannel(body.channel) ? body.channel : 'web';
  const shippingTotal = resolveShippingTotal(fulfillmentType);

  // ── Expiración perezosa ANTES de reservar ──────────────────────────────────
  // El reaper ya no corre cada minuto (Vercel Hobby sólo admite un cron diario),
  // así que acá se suelta el stock de las reservas vencidas antes de intentar
  // retener el carrito. Sin esto, un producto "vendido" por un carrito abandonado
  // rechazaría esta venta con 409 aunque el stock esté libre.
  //
  // Se usa el MISMO motor que el cron (`expire_stale_orders`): no hay un segundo
  // camino de liberación, y sólo toca reservas realmente vencidas (reloj de Postgres).
  // Un fallo acá NO debe bloquear la compra: se registra y se sigue; en el peor caso
  // el comprador recibe el 409 de stock de siempre y reintenta.
  try {
    const expired = await expireStaleOrders();
    if (expired > 0) {
      console.info(`[orders] reservas vencidas liberadas antes de reservar: ${expired}`);
    }
  } catch (error) {
    console.error('POST /api/orders: el barrido de reservas vencidas falló', error);
  }

  try {
    const order = await createOrder(
      {
        idempotencyKey: idempotencyKey ?? undefined,
        contactEmail,
        contactPhone: contactPhone ?? null,
        channel,
        fulfillmentType,
        lockerCode: asTrimmedString(body.lockerCode),
        shippingAddress,
        customerNote: asTrimmedString(body.customerNote),
        currency: 'PEN',
        shippingTotal,
        reservationTtlMinutes: RESERVATION_TTL_MINUTES,
        storeId,
        userId: sessionUser?.id ?? null,
        items: lines,
      },
      { metadata },
    );

    // Avisos a la tienda (correo + WhatsApp): best-effort y después de responder.
    // El correo va al contacto de la tienda y el WhatsApp a su número; sin
    // credenciales simplemente no se envía y el pedido sigue su curso.
    // Con pago en línea se avisa recién cuando Mercado Pago aprueba el pago
    // (webhook), para no mandar a preparar un pedido que todavía no está pagado.
    if (paymentMethod !== 'mercadopago') {
      after(async () => {
        await Promise.allSettled([
          notifyNewOrderSafely(order.id),
          notifyStoreNewOrderSafely(order.id),
        ]);
      });
    }

    // Pago en línea: se crea la Preference de Mercado Pago con el pedido ya
    // persistido (los montos nunca vienen del navegador). Si falla, el pedido
    // sigue pendiente y el comprador puede reintentar desde /pedido/<token>.
    let checkoutUrl: string | null = null;
    if (paymentMethod === 'mercadopago') {
      try {
        const session = await ensureOrderCheckout(order, request.url);
        if (session.initPoint) checkoutUrl = session.initPoint;
      } catch (error) {
        console.error('POST /api/orders: no se pudo iniciar el pago en línea', error);
      }
    }

    return NextResponse.json(
      { order, ...(checkoutUrl ? { checkoutUrl } : {}) },
      { status: 201 },
    );
  } catch (error) {
    // El motor PL/pgSQL lanza con el código como texto: `insufficient_stock`, etc.
    const code = classifyCommerceError(error);

    if (code === 'insufficient_stock') {
      // 409 Conflict: el carrito es válido, pero el stock cambió bajo los pies
      // del comprador (carrera entre la pre-validación y la reserva). Se vuelve a
      // leer para decir QUÉ SKU falta; si la lectura falla, el 409 igual sale.
      const racedShortages = await findShortages(lines, storeId).catch(() => []);
      return NextResponse.json(
        buildStockConflictResponse(COMMERCE_ERROR_MESSAGES[code], racedShortages),
        { status: 409 },
      );
    }

    if (code) {
      return NextResponse.json({ error: COMMERCE_ERROR_MESSAGES[code], code }, { status: 409 });
    }

    console.error('POST /api/orders error:', error);
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
  }
}

/**
 * GET /api/orders?token=<public_token>
 *
 * Lectura pública del pedido para la página de confirmación (`/pedido/<token>`).
 * Se usa el `public_token`, nunca el UUID interno: es un enlace que se le puede
 * pasar al comprador invitado sin filtrar identificadores de la base.
 */
export async function GET(request: NextRequest) {
  if (!hasDatabaseConnection() || !isCommerceDbConfigured()) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const token = asTrimmedString(request.nextUrl.searchParams.get('token'));
  if (!token) return badRequest('token query parameter is required');

  // Validación barata: evita mandar basura a Postgres con un cast ::uuid.
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(token)) return badRequest('token must be a valid UUID');

  try {
    const order = await getOrderByPublicToken(token);
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    return NextResponse.json({ order });
  } catch (error) {
    console.error('GET /api/orders error:', error);
    return NextResponse.json({ error: 'Failed to load order' }, { status: 500 });
  }
}

export const POST = withRequestLogging('/api/orders', handleCreateOrder as never);
