BEGIN;

DROP INDEX IF EXISTS idx_payment_webhook_events_processing;
DROP INDEX IF EXISTS uq_payment_webhook_events_event_id;

ALTER TABLE payment_webhook_events
  DROP COLUMN IF EXISTS processing_error,
  DROP COLUMN IF EXISTS processed_at,
  DROP COLUMN IF EXISTS processing_status,
  DROP COLUMN IF EXISTS event_type,
  DROP COLUMN IF EXISTS event_id;

COMMIT;
