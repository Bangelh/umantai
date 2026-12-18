import { NextRequest, NextResponse } from 'next/server';
import { expireStaleOrders, isCommerceDbConfigured } from '@/lib/commerce.server';
import { runBillingCycle, type BillingCycleResult } from '@/lib/billing/lifecycle.server';
import { isAdminApiConfigured, requireAdminAccess } from '@/lib/admin.server';
import { getPrefixedEnv } from '@/lib/env';
import { isPlatformDbConfigured } from '@/lib/platform-db.server';

/**
 * GET /api/cron/daily — los dos trabajos diarios en UNA sola solicitud.
 *
 *  1. billing   — renueva, cancela y expira suscripciones de tienda (`runBillingCycle`).
 *  2. reservas  — libera el stock de pedidos sin pagar vencidos (`expireStaleOrders`).
 *
 * ─── POR QUÉ UN ENDPOINT ÚNICO ──────────────────────────────────────────────
 * En Vercel Hobby la entrega del cron es «best effort» y la hora es imprecisa
 * (±59 min dentro de la hora). Con dos crons separados (03:00 y 03:30) la
 * segunda ejecución no llegó a correr. Un solo cron a las 03:00 reduce los
 * puntos de fallo: si Vercel entrega la solicitud, corren los dos trabajos.
 *
 * Cada trabajo va en su propio `try`: si billing falla, las reservas se liberan
 * igual, y al revés. Ambos son idempotentes, así que un reintento manual no
 * duplica efectos.
 *
 * Los endpoints `/api/cron/billing` y `/api/cron/expire-reservations` siguen
 * disponibles para disparos manuales; ya no están programados en `vercel.json`.
 *
 * Autorización (igual que los otros crons):
 *   · `Authorization: Bearer <CRON_SECRET>` si existe (lo manda Vercel Cron);
 *   · si no, `x-admin-token` válido (disparo manual);
 *   · en desarrollo sin secretos configurados, se permite.
 *
 * 200 con el resultado de cada trabajo · 401 sin autorización · 503 sin base.
 */
async function isAuthorized(request: NextRequest): Promise<boolean> {
  const cronSecret = (getPrefixedEnv('CRON_SECRET') ?? '').trim();
  if (cronSecret) return request.headers.get('authorization') === `Bearer ${cronSecret}`;
  if ((await requireAdminAccess(request)).ok) return true;
  return !isAdminApiConfigured();
}

interface JobResult<T> {
  ok: boolean;
  durationMs: number;
  detail?: T;
  error?: string;
}

async function runJob<T>(name: string, job: () => Promise<T>): Promise<JobResult<T>> {
  const startedAt = Date.now();
  try {
    const detail = await job();
    return { ok: true, durationMs: Date.now() - startedAt, detail };
  } catch (error) {
    console.error(`[cron] daily: ${name} failed:`, error);
    return {
      ok: false,
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : `${name}_failed`,
    };
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Billing usa la base de plataforma; las reservas, la de comercio. En la
  // práctica es la misma base, pero cada módulo valida su propia cadena.
  const platform = isPlatformDbConfigured();
  const commerce = isCommerceDbConfigured();
  if (!platform && !commerce) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const billing: JobResult<BillingCycleResult> = platform
    ? await runJob('billing', () => runBillingCycle())
    : { ok: false, durationMs: 0, error: 'Database not configured' };

  // Un fallo parcial de billing (200 con `failed > 0`) cuenta como job fallido.
  if (billing.ok && billing.detail && billing.detail.failed > 0) {
    billing.ok = false;
    console.error('[cron] daily: billing partial failures', billing.detail.errors);
  }

  const reservations: JobResult<{ expiredOrders: number }> = commerce
    ? await runJob('expire-reservations', async () => ({ expiredOrders: await expireStaleOrders() }))
    : { ok: false, durationMs: 0, error: 'Database not configured' };

  const expiredOrders = reservations.detail?.expiredOrders ?? 0;
  if (expiredOrders > 0) console.info(`[cron] reservas vencidas liberadas: ${expiredOrders}`);

  const ok = billing.ok && reservations.ok;
  return NextResponse.json({ ok, billing, reservations });
}
