import { NextRequest, NextResponse } from 'next/server';
import { expireStaleOrders, isCommerceDbConfigured } from '@/lib/commerce.server';
import { getPrefixedEnv } from '@/lib/env';
import { isAdminApiConfigured, requireAdminAccess } from '@/lib/admin.server';

/**
 * GET /api/cron/expire-reservations — libera la reserva de pedidos sin pagar vencidos.
 *
 * Llama a `expire_stale_orders()`, que libera el stock retenido y marca el pedido
 * `expired`. Un pago puede confirmarse después del vencimiento (webhook tardío o
 * aprobación manual): la migración 002 re-reserva el stock en ese caso.
 *
 * ─── POR QUÉ EL CRON ES DIARIO Y NO CADA MINUTO ─────────────────────────────
 * El proyecto está en Vercel **Hobby**, y Hobby sólo admite cron una vez al día:
 * una expresión más frecuente hace fallar el DEPLOYMENT entero (`vercel.json` es
 * parte de la configuración del build). Un cron de cada minuto no es viable ahí.
 *
 * La frescura la dan las expiraciones perezosas, que llaman al MISMO reaper:
 *   · `POST /api/orders`    — antes de reservar (liberar lo vencido y así no rechazar la venta);
 *   · `/pedido/<token>` — liberación dirigida del pedido.
 *
 * Este endpoint queda como **backstop de limpieza**: barre lo que nadie volvió a
 * mirar (un carrito abandonado cuyo SKU nadie vuelve a comprar ni a consultar).
 * Sigue valiendo la pena: sin él, esas reservas quedarían congeladas para siempre.
 *
 * La ejecución diaria entra por `/api/cron/daily`, que corre este barrido junto
 * al de planes en una sola solicitud; aquí queda el disparo manual y directo.
 *
 * Autorización:
 *   · Si hay `CRON_SECRET` configurado, se exige `Authorization: Bearer <CRON_SECRET>`
 *     (así lo manda Vercel Cron automáticamente).
 *   · Si no, se acepta un `x-admin-token` válido (disparo manual).
 *   · En desarrollo sin ningún secreto configurado, se permite para poder probar.
 *
 * 200 con el conteo · 401 sin autorización · 503 sin base de datos.
 */
async function isAuthorized(request: NextRequest): Promise<boolean> {
  const cronSecret = (getPrefixedEnv('CRON_SECRET') ?? '').trim();
  if (cronSecret) {
    return request.headers.get('authorization') === `Bearer ${cronSecret}`;
  }

  if ((await requireAdminAccess(request)).ok) return true;

  // Ni CRON_SECRET ni ADMIN_API_SECRET: entorno de desarrollo.
  return !isAdminApiConfigured();
}

export async function GET(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isCommerceDbConfigured()) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  try {
    const expired = await expireStaleOrders();
    if (expired > 0) console.info(`[cron] reservas vencidas liberadas: ${expired}`);
    return NextResponse.json({ ok: true, expiredOrders: expired });
  } catch (error) {
    console.error('[cron] expire-reservations failed:', error);
    return NextResponse.json({ error: 'Could not expire reservations' }, { status: 500 });
  }
}
