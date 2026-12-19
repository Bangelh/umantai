/**
 * lib/billing/mercadopago-provider.server.ts — cobro de PLANES con Mercado Pago.
 *
 * Flujo:
 *   1. La tienda elige un plan → se crea un `preapproval` PENDIENTE (débito
 *      automático mensual en soles) y se devuelve `checkoutUrl`.
 *   2. La tienda autoriza la suscripción en Mercado Pago.
 *   3. El webhook (`subscription_preapproval` autorizado) activa el plan.
 *   4. Cada cobro mensual aprobado renueva el período (`renewProviderSubscription`).
 *
 * Si la tienda ya tiene una suscripción activa de Mercado Pago, cambiar de plan
 * actualiza el monto del `preapproval` y aplica el plan de inmediato.
 */

import {
  BillingError,
  usdCentsToPenCents,
  type StoreBillingView,
  type StoreSubscriptionView,
} from '@/lib/billing';
import {
  createPreapproval,
  isMercadoPagoConfigured,
  MercadoPagoApiError,
  updatePreapproval,
} from '@/lib/mercadopago.server';
import { requirePlatformSql } from '@/lib/platform-db.server';
import {
  cancelStoreSubscription,
  changeStorePlan,
  getPlanByCode,
  getStoreBillingView,
  getStoreSubscription,
  markSubscriptionPaymentFailed,
  renewStoreSubscription,
  type CancelSubscriptionInput,
  type ChangePlanInput,
} from './subscriptions.server';

const PROVIDER = 'mercadopago';

function readUsdToPenRate(): number {
  const raw = Number(process.env.BILLING_USD_TO_PEN);
  return Number.isFinite(raw) && raw > 0 ? raw : 3.8;
}

function truncateReason(value: string): string {
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed.length <= 60 ? trimmed : `${trimmed.slice(0, 59)}…`;
}

async function loadStoreForBilling(
  storeId: string,
): Promise<{ name: string; ownerEmail: string | null } | null> {
  const sql = requirePlatformSql();
  const rows = (await sql`
    SELECT s.name,
           (
             SELECT u.email
               FROM store_members sm
               JOIN users u ON u.id = sm.user_id
              WHERE sm.store_id = s.id
                AND sm.role = 'owner'
              ORDER BY sm.created_at ASC
              LIMIT 1
           ) AS owner_email
      FROM stores s
     WHERE s.id = ${storeId}::uuid
     LIMIT 1
  `) as Array<Record<string, unknown>>;
  const row = rows[0];
  if (!row) return null;
  return {
    name: String(row.name ?? 'Tienda'),
    ownerEmail: typeof row.owner_email === 'string' && row.owner_email ? row.owner_email : null,
  };
}

/** Traduce errores de la API de Mercado Pago a un error de negocio con status. */
function asBillingError(error: unknown): never {
  if (error instanceof MercadoPagoApiError) {
    throw new BillingError(
      'mercadopago_error',
      error.httpStatus === 400
        ? 'Mercado Pago rechazó la solicitud. Revisa los datos e intenta de nuevo.'
        : 'No se pudo conectar con Mercado Pago. Intenta de nuevo.',
      error.httpStatus >= 500 || error.httpStatus === 503 ? 502 : error.httpStatus,
    );
  }
  throw error;
}

function normalizeOrigin(raw: string | null | undefined): string {
  return (raw ?? process.env.NEXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '');
}

export class MercadoPagoBillingProvider {
  readonly code = PROVIDER;

  async createSubscription(input: {
    storeId: string;
    planCode: string;
    actorUserId?: string | null;
    reason?: string | null;
    backUrlBase?: string | null;
  }): Promise<StoreBillingView> {
    return this.changePlan(input);
  }

  async changePlan(input: ChangePlanInput): Promise<StoreBillingView> {
    const sql = requirePlatformSql();
    const target = await getPlanByCode(input.planCode, sql);
    if (!target || !target.active) {
      throw new BillingError('plan_not_found', 'El plan solicitado no existe o no está activo.', 404);
    }
    if (target.code === 'free') {
      throw new BillingError(
        'use_cancel_for_free',
        'Para volver a Free, cancela el plan de pago.',
        400,
      );
    }

    const subscription = await getStoreSubscription(input.storeId, sql);
    const store = await loadStoreForBilling(input.storeId);
    if (!store) throw new BillingError('store_not_found', 'Tienda no encontrada.', 404);

    // Los planes ya están en soles. Solo se convierte si quedara algún plan
    // legado configurado en USD.
    const amountPenCents =
      target.currency === 'PEN'
        ? target.priceCents
        : usdCentsToPenCents(target.priceCents, readUsdToPenRate());
    if (amountPenCents <= 0) {
      throw new BillingError('invalid_plan_amount', 'El plan no tiene un precio cobrable.', 400);
    }
    const reason = truncateReason(`UMANTAI ${target.name} - ${store.name}`);

    // Ya tiene débito automático activo: actualizar el monto en Mercado Pago y
    // cambiar el plan de inmediato (el próximo cobro ya sale con el nuevo monto).
    if (
      subscription.provider === PROVIDER &&
      subscription.providerSubscriptionId &&
      subscription.status !== 'free' &&
      subscription.status !== 'expired'
    ) {
      try {
        await updatePreapproval(subscription.providerSubscriptionId, {
          amountPenCents,
          reason,
        });
      } catch (error) {
        asBillingError(error);
      }
      return changeStorePlan({
        storeId: input.storeId,
        planCode: target.code,
        effective: 'immediate',
        actorUserId: input.actorUserId ?? null,
        reason: input.reason ?? 'mercadopago_change_plan',
        source: 'provider',
        provider: PROVIDER,
        providerCustomerId: subscription.providerCustomerId,
        providerSubscriptionId: subscription.providerSubscriptionId,
      });
    }

    // Primera suscripción: crear el preapproval pendiente y devolver la URL.
    if (!store.ownerEmail) {
      throw new BillingError(
        'store_owner_email_missing',
        'La tienda no tiene un dueño con correo electrónico para la suscripción.',
        400,
      );
    }
    const origin = normalizeOrigin(input.backUrlBase);
    if (!origin) {
      throw new BillingError(
        'billing_origin_missing',
        'No se pudo determinar la dirección del sitio para la suscripción.',
        500,
      );
    }

    let created;
    try {
      created = await createPreapproval({
        storeId: input.storeId,
        planCode: target.code,
        reason,
        payerEmail: store.ownerEmail,
        backUrl: `${origin}/negocio/${input.storeId}?billing=ok`,
        amountPenCents,
      });
    } catch (error) {
      asBillingError(error);
    }

    const pendingCheckout = {
      provider: PROVIDER,
      preapprovalId: created.preapprovalId,
      planCode: target.code,
      initPoint: created.initPoint,
      createdAt: new Date().toISOString(),
    };

    await sql`
      UPDATE store_subscriptions
         SET metadata = CASE
               WHEN jsonb_typeof(metadata) = 'object' THEN metadata
               ELSE '{}'::jsonb
             END || jsonb_build_object('pendingCheckout', ${JSON.stringify(pendingCheckout)}::jsonb),
             updated_at = NOW()
       WHERE store_id = ${input.storeId}::uuid
    `;

    const view = await getStoreBillingView(input.storeId, sql);
    return { ...view, checkoutUrl: created.initPoint };
  }

  async cancelSubscription(input: CancelSubscriptionInput): Promise<StoreBillingView> {
    const subscription = await getStoreSubscription(input.storeId);
    if (
      subscription.provider === PROVIDER &&
      subscription.providerSubscriptionId &&
      ['active', 'trialing', 'past_due', 'cancelled'].includes(subscription.status)
    ) {
      try {
        await updatePreapproval(subscription.providerSubscriptionId, { status: 'cancelled' });
      } catch (error) {
        // Si ya estaba cancelada en Mercado Pago, seguimos con la cancelación local.
        if (
          !(error instanceof MercadoPagoApiError) ||
          (error.httpStatus !== 404 && error.httpStatus !== 400)
        ) {
          asBillingError(error);
        }
      }
    }
    return cancelStoreSubscription({
      storeId: input.storeId,
      immediate: input.immediate,
      actorUserId: input.actorUserId ?? null,
      reason: input.reason ?? 'mercadopago_cancel',
      source: 'provider',
    });
  }

  async getSubscription(storeId: string): Promise<StoreSubscriptionView> {
    return getStoreSubscription(storeId);
  }

  async processWebhook(payload: {
    type: 'payment_failed' | 'renewal' | 'cancelled';
    storeId: string;
    reason?: string | null;
    immediate?: boolean;
  }): Promise<{ handled: boolean; reason?: string }> {
    if (payload.type === 'payment_failed') {
      await markSubscriptionPaymentFailed({
        storeId: payload.storeId,
        reason: payload.reason ?? 'mercadopago_payment_failed',
      });
      return { handled: true };
    }
    if (payload.type === 'cancelled') {
      await cancelStoreSubscription({
        storeId: payload.storeId,
        immediate: payload.immediate === true,
        reason: payload.reason ?? 'mercadopago_cancelled',
        source: 'provider',
      });
      return { handled: true };
    }
    if (payload.type === 'renewal') {
      const result = await renewStoreSubscription(payload.storeId);
      return { handled: result.renewed || result.cancelled, reason: result.reason };
    }
    return { handled: false, reason: 'unsupported_event' };
  }
}

let cachedProvider: MercadoPagoBillingProvider | null = null;

export function getMercadoPagoBillingProvider(): MercadoPagoBillingProvider {
  if (!isMercadoPagoConfigured()) {
    throw new BillingError(
      'mercadopago_not_configured',
      'Mercado Pago no está configurado para cobrar suscripciones.',
      503,
    );
  }
  if (!cachedProvider) cachedProvider = new MercadoPagoBillingProvider();
  return cachedProvider;
}
