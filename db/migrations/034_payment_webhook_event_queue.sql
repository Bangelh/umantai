-- =============================================================================
-- 034_payment_webhook_event_queue.sql — cola e idempotencia de webhooks
-- =============================================================================
-- `payment_webhook_events` nació como diagnóstico (004). Acá se agrega lo mínimo
-- para usarla como registro durable de eventos:
--   · event_id: id de la notificación de Mercado Pago (body.id), único cuando
--     existe; un reintento del mismo aviso no se procesa dos veces.
--   · event_type: payment | preapproval | authorized_payment.
--   · processing_status: received | completed | failed | rejected.
--   · processed_at / processing_error: cierre del procesamiento diferido.
--
-- ADITIVA E IDEMPOTENTE.
-- =============================================================================

BEGIN;

ALTER TABLE payment_webhook_events
  ADD COLUMN IF NOT EXISTS event_id TEXT,
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'received',
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS processing_error TEXT;

-- Un mismo aviso (event_id) se acepta una sola vez. Los eventos legacy sin
-- event_id quedan con NULL y no chocan entre sí.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_webhook_events_event_id
  ON payment_webhook_events (event_id)
  WHERE event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_processing
  ON payment_webhook_events (processing_status, received_at DESC);

COMMENT ON COLUMN payment_webhook_events.event_id IS
  'Id de la notificación de Mercado Pago (body.id). Único cuando existe; NULL en avisos legacy.';
COMMENT ON COLUMN payment_webhook_events.processing_status IS
  'received: aceptado y en cola; completed: procesado; failed: error al procesar; rejected: rechazado en la puerta.';
COMMENT ON COLUMN payment_webhook_events.processing_error IS
  'Mensaje corto del error de procesamiento. Nunca guarda secretos ni tokens.';

COMMIT;
