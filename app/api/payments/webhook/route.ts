/**
 * POST /api/payments/webhook — notificaciones de Mercado Pago.
 *
 * La ruta solo valida la firma, registra el aviso en `payment_webhook_events`
 * y responde rápido. El procesamiento (consultar el pago, confirmar el pedido o
 * renovar/activar la suscripción) se ejecuta después de la respuesta con
 * `after()` de Next.
 *
 * Reglas:
 *   · `MERCADOPAGO_WEBHOOK_SECRET` es obligatorio: sin él responde 401.
 *   · Toda notificación debe traer `x-signature` válida y `ts` vigente (5 min).
 *   · Un mismo evento (`event_id`) se procesa una sola vez.
 */

import { after } from 'next/server';
import { handleWebhookRequest } from '@/lib/payment-webhook.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return handleWebhookRequest(request, {
    schedule: (task) => {
      after(task);
    },
  });
}
