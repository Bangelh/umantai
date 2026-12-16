-- =============================================================================
--  Umantai · Pagos de UMANTAI a las tiendas — 030
--  Archivo: db/migrations/030_store_payouts.sql
--
--  QUÉ CREA
--    · store_payouts        un pago hecho por UMANTAI a una tienda (Yape, Plin,
--                           transferencia, efectivo u otro).
--    · store_payout_items   pedidos pagados en línea que cubre cada pago.
--    · record_store_payout() registra el pago y sus pedidos de forma atómica.
--
--  POR QUÉ
--    Con el pago en línea, el dinero de un pedido entra a la cuenta de Mercado
--    Pago de UMANTAI. Lo que le toca a cada tienda es el total de sus pedidos
--    pagados en línea; UMANTAI se lo paga por Yape/Plin/transferencia y aquí
--    queda el registro de control. `store_payout_items.order_id` es UNIQUE: un
--    pedido no se puede pagar dos veces.
--
--  IDEMPOTENTE: se puede re-ejecutar.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS store_payouts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id    UUID NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
  amount      NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency    TEXT NOT NULL DEFAULT 'PEN' CHECK (currency ~ '^[A-Z]{3}$'),
  method      TEXT NOT NULL CHECK (method IN ('yape', 'plin', 'transfer', 'cash', 'other')),
  reference   TEXT,
  note        TEXT,
  created_by  TEXT,
  paid_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_payouts_store
  ON store_payouts (store_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_payouts_paid_at
  ON store_payouts (paid_at DESC);

CREATE TABLE IF NOT EXISTS store_payout_items (
  payout_id  UUID NOT NULL REFERENCES store_payouts(id) ON DELETE CASCADE,
  order_id   UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  amount     NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (payout_id, order_id),
  CONSTRAINT store_payout_items_order_unique UNIQUE (order_id)
);

CREATE INDEX IF NOT EXISTS idx_store_payout_items_order
  ON store_payout_items (order_id);

-- RLS (misma barrera que 022): sin `app.store_id` fijado, el rol tenant no ve
-- ni toca filas. El panel admin usa el rol dueño, que no está limitado.
ALTER TABLE store_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_payout_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON store_payouts;
CREATE POLICY tenant_isolation ON store_payouts
  USING (store_id = nullif(current_setting('app.store_id', true), '')::uuid)
  WITH CHECK (store_id = nullif(current_setting('app.store_id', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation ON store_payout_items;
CREATE POLICY tenant_isolation ON store_payout_items
  USING (
    EXISTS (
      SELECT 1 FROM store_payouts p
       WHERE p.id = store_payout_items.payout_id
         AND p.store_id = nullif(current_setting('app.store_id', true), '')::uuid
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM store_payouts p
       WHERE p.id = store_payout_items.payout_id
         AND p.store_id = nullif(current_setting('app.store_id', true), '')::uuid
    )
  );

-- Registrar un pago: valida los pedidos, suma sus totales y guarda todo junto.
-- Elegibles: pedidos de la tienda, pagados en línea (Mercado Pago), en modo
-- real, no cancelados/reembolsados y todavía sin pagar a la tienda.
CREATE OR REPLACE FUNCTION record_store_payout(
  p_store_id   UUID,
  p_order_ids  UUID[],
  p_method     TEXT,
  p_reference  TEXT DEFAULT NULL,
  p_note       TEXT DEFAULT NULL,
  p_created_by TEXT DEFAULT NULL
)
RETURNS store_payouts
LANGUAGE plpgsql
AS $$
DECLARE
  v_store   stores;
  v_ids     UUID[];
  v_count   INTEGER;
  v_valid   INTEGER;
  v_total   NUMERIC(12,2);
  v_method  TEXT;
  v_payout  store_payouts;
BEGIN
  v_method := lower(btrim(COALESCE(p_method, '')));
  IF v_method NOT IN ('yape', 'plin', 'transfer', 'cash', 'other') THEN
    RAISE EXCEPTION 'payout_invalid_method' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_store FROM stores WHERE id = p_store_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payout_invalid_store' USING ERRCODE = '22023';
  END IF;
  IF v_store.is_default THEN
    RAISE EXCEPTION 'payout_invalid_store' USING ERRCODE = '22023';
  END IF;

  -- Normaliza la lista: sin nulos, sin duplicados, en orden estable.
  SELECT array_agg(DISTINCT x ORDER BY x) INTO v_ids
    FROM unnest(COALESCE(p_order_ids, ARRAY[]::UUID[])) AS x
   WHERE x IS NOT NULL;

  IF v_ids IS NULL OR cardinality(v_ids) = 0 OR cardinality(v_ids) > 200 THEN
    RAISE EXCEPTION 'payout_invalid_orders' USING ERRCODE = '22023';
  END IF;

  -- Bloquea los pedidos para que dos registros simultáneos del mismo pedido no
  -- pasen los dos. El UNIQUE(order_id) es la última barrera.
  PERFORM 1 FROM orders WHERE id = ANY(v_ids) ORDER BY id FOR UPDATE;

  SELECT COUNT(*) INTO v_count FROM orders WHERE id = ANY(v_ids);
  IF v_count <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'payout_order_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*), COALESCE(SUM(o.total), 0)
    INTO v_valid, v_total
    FROM orders o
   WHERE o.id = ANY(v_ids)
     AND o.store_id = p_store_id
     AND o.currency = 'PEN'
     AND o.payment_status = 'paid'
     AND o.status NOT IN ('cancelled', 'refunded', 'expired')
     AND (o.metadata -> 'payment' ->> 'source') = 'mercadopago'
     AND COALESCE(o.metadata -> 'payment' ->> 'liveMode', 'true') <> 'false'
     AND NOT EXISTS (SELECT 1 FROM store_payout_items i WHERE i.order_id = o.id);

  IF v_valid <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'payout_order_not_eligible' USING ERRCODE = '23514';
  END IF;

  IF v_total <= 0 THEN
    RAISE EXCEPTION 'payout_zero_amount' USING ERRCODE = '23514';
  END IF;

  INSERT INTO store_payouts (store_id, amount, currency, method, reference, note, created_by)
  VALUES (
    p_store_id,
    v_total,
    'PEN',
    v_method,
    NULLIF(btrim(COALESCE(p_reference, '')), ''),
    NULLIF(btrim(COALESCE(p_note, '')), ''),
    NULLIF(btrim(COALESCE(p_created_by, '')), '')
  )
  RETURNING * INTO v_payout;

  INSERT INTO store_payout_items (payout_id, order_id, amount)
  SELECT v_payout.id, o.id, o.total
    FROM orders o
   WHERE o.id = ANY(v_ids);

  RETURN v_payout;
END $$;

COMMENT ON FUNCTION record_store_payout(UUID, UUID[], TEXT, TEXT, TEXT, TEXT) IS
  'Registra un pago de UMANTAI a una tienda con los pedidos pagados en línea que cubre. Atómico; UNIQUE(order_id) impide pagar dos veces el mismo pedido.';

COMMIT;
