-- =============================================================================
--  Umantai · Solicitudes de depósito de las tiendas — 031
--  Archivo: db/migrations/031_store_payout_requests.sql
--
--  QUÉ CREA
--    · store_payout_requests  avisos que envía el dueño de una tienda desde su
--                             panel para pedir el depósito de su saldo pendiente.
--
--  REGLAS
--    · Solo puede haber UNA solicitud abierta (`requested`) por tienda.
--    · Al registrar un pago a la tienda, la solicitud abierta pasa a `fulfilled`.
--    · El admin también puede descartarla (`dismissed`).
--    · El monto es una foto del saldo pendiente al momento de solicitar.
--
--  IDEMPOTENTE: se puede re-ejecutar.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS store_payout_requests (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id             UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  amount               NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency             TEXT NOT NULL DEFAULT 'PEN' CHECK (currency ~ '^[A-Z]{3}$'),
  status               TEXT NOT NULL DEFAULT 'requested'
                       CHECK (status IN ('requested', 'fulfilled', 'dismissed')),
  note                 TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at          TIMESTAMPTZ,
  resolved_by          TEXT
);

-- Una sola solicitud abierta por tienda: el botón es idempotente.
CREATE UNIQUE INDEX IF NOT EXISTS uq_store_payout_requests_open
  ON store_payout_requests (store_id)
  WHERE status = 'requested';

CREATE INDEX IF NOT EXISTS idx_store_payout_requests_store
  ON store_payout_requests (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_payout_requests_status
  ON store_payout_requests (status, created_at ASC);

-- RLS (misma barrera que 030): sin `app.store_id` fijado, el rol tenant no ve
-- ni toca filas. El panel admin usa el rol dueño, que no está limitado.
ALTER TABLE store_payout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON store_payout_requests;
CREATE POLICY tenant_isolation ON store_payout_requests
  USING (store_id = nullif(current_setting('app.store_id', true), '')::uuid)
  WITH CHECK (store_id = nullif(current_setting('app.store_id', true), '')::uuid);

COMMIT;
