-- =============================================================================
-- 033_plans_in_pen.sql — planes en soles (PEN)
-- =============================================================================
-- Los precios se expresan en soles peruanos, la moneda real de las tiendas:
--   Free    S/ 0    (25 SKU)
--   Starter S/ 15   (50 SKU)
--   Growth  S/ 29   (100 SKU)
-- Precios simples y accesibles para tiendas de pueblo.
--
-- También normaliza los movimientos históricos que se habían registrado en
-- USD (plan_changed de $4 y $6) al precio del plan en soles, para que el
-- dashboard de ganancias no mezcle monedas. El trigger append-only se
-- desactiva solo durante esta corrección y se vuelve a activar.
-- IDEMPOTENTE.
-- =============================================================================

BEGIN;

UPDATE plans
   SET price_cents = 0,
       currency = 'PEN',
       updated_at = NOW()
 WHERE lower(code) = 'free';

UPDATE plans
   SET price_cents = 1500,
       currency = 'PEN',
       updated_at = NOW()
 WHERE lower(code) = 'starter';

UPDATE plans
   SET price_cents = 2900,
       currency = 'PEN',
       updated_at = NOW()
 WHERE lower(code) = 'growth';

ALTER TABLE subscription_events DISABLE TRIGGER subscription_events_append_only;

UPDATE subscription_events e
   SET amount_cents = p.price_cents,
       currency = p.currency
  FROM plans p
 WHERE p.id = e.to_plan_id
   AND e.currency = 'USD'
   AND e.amount_cents IN (400, 600)
   AND p.currency = 'PEN'
   AND lower(p.code) IN ('starter', 'growth')
   AND e.event_type IN (
     'plan_changed',
     'plan_change_applied',
     'renewal',
     'payment_recovered',
     'admin_grant',
     'manual_adjustment'
   );

ALTER TABLE subscription_events ENABLE TRIGGER subscription_events_append_only;

COMMIT;
