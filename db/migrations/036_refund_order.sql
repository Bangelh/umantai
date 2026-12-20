-- =============================================================================
--  036 — REEMBOLSO AUTOMÁTICO: estado `refunded` + devolución de stock
--
--  Qué hace:
--    1. Agrega las transiciones que faltaban hacia `refunded` (preparando,
--       listo para retiro, en reparto). `confirmed`, `picked_up`, `delivered`
--       y `completed` ya la tenían desde 001.
--    2. Crea `refund_order()`: en UNA transacción revoca los PIN vigentes,
--       libera la reserva viva (pedido no retirado) o devuelve al inventario
--       las unidades ya vendidas (movimiento `return`), y marca el pedido como
--       `status = 'refunded'` y `payment_status = 'refunded'`.
--
--  Idempotencia:
--    · Si el pedido YA está `refunded`, devuelve el pedido sin tocar stock.
--    · La liberación usa las claves de `inventory_release_order()`.
--    · La devolución usa la clave `refund:<orderId>:<itemId>`: un reintento del
--      webhook no devuelve stock dos veces.
--
--  Solo aplica a pedidos pagados (`payment_status` paid / partially_refunded).
--  Si el pedido no es reembolsable, lanza `order_not_refundable` o
--  `order_not_paid` (ERRCODE 23514).
-- =============================================================================

BEGIN;

INSERT INTO order_status_transitions (from_status, to_status, requires_role, description) VALUES
  ('preparing',        'refunded', 'admin', 'Reembolso durante la preparación'),
  ('ready_for_pickup', 'refunded', 'admin', 'Reembolso antes del retiro'),
  ('out_for_delivery', 'refunded', 'admin', 'Reembolso durante la entrega')
ON CONFLICT (from_status, to_status) DO NOTHING;

CREATE OR REPLACE FUNCTION refund_order(
  p_order_id UUID,
  p_reason   TEXT  DEFAULT 'refunded',
  p_actor    TEXT  DEFAULT 'system',
  p_refund   JSONB DEFAULT '{}'::jsonb
)
RETURNS orders
LANGUAGE plpgsql
AS $$
DECLARE
  v_order       orders;
  v_item        RECORD;
  v_actor       TEXT;
  v_reason      TEXT;
  v_refund_meta JSONB;
BEGIN
  SELECT * INTO v_order
    FROM orders
   WHERE id = p_order_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_actor  := COALESCE(NULLIF(btrim(p_actor), ''), 'system');
  v_reason := COALESCE(NULLIF(btrim(p_reason), ''), 'refunded');

  PERFORM set_config('app.actor', v_actor, TRUE);

  -- Reintento del webhook sobre un pedido ya reembolsado: no-op limpio.
  IF v_order.status = 'refunded' THEN
    RETURN v_order;
  END IF;

  IF v_order.payment_status NOT IN ('paid', 'partially_refunded') THEN
    RAISE EXCEPTION 'order_not_paid: el pedido % no tiene un pago confirmado', p_order_id
      USING ERRCODE = '23514';
  END IF;

  IF v_order.status NOT IN (
    'confirmed', 'preparing', 'ready_for_pickup',
    'picked_up', 'out_for_delivery', 'delivered', 'completed'
  ) THEN
    RAISE EXCEPTION 'order_not_refundable: el pedido % está en %', p_order_id, v_order.status
      USING ERRCODE = '23514';
  END IF;

  -- 1) Ningún PIN vigente puede sobrevivir a un reembolso.
  UPDATE pickup_codes
     SET status = 'revoked',
         revoked_at = COALESCE(revoked_at, NOW()),
         revocation_reason = COALESCE(revocation_reason, v_reason)
   WHERE order_id = p_order_id
     AND status = 'issued';

  -- 2) Pedido no retirado: suelta la reserva viva (no-op si ya se vendió).
  PERFORM inventory_release_order(p_order_id, v_reason);

  -- 3) Pedido ya retirado/entregado: las unidades salieron con `sale`.
  --    Se devuelven al inventario con un movimiento `return`.
  FOR v_item IN
    SELECT oi.id, oi.product_slug, oi.variant_key, oi.quantity
      FROM order_items oi
     WHERE oi.order_id = p_order_id
       AND EXISTS (
             SELECT 1 FROM inventory_movements m
              WHERE m.order_item_id = oi.id AND m.movement_type = 'sale')
       AND NOT EXISTS (
             SELECT 1 FROM inventory_movements m
              WHERE m.order_item_id = oi.id AND m.movement_type = 'return')
     ORDER BY oi.line_number
  LOOP
    PERFORM inventory_apply_movement(
      p_product_slug    => v_item.product_slug,
      p_variant_key     => v_item.variant_key,
      p_movement_type   => 'return',
      p_on_hand_delta   => v_item.quantity,
      p_reserved_delta  => 0,
      p_location_code   => 'MAIN',
      p_order_id        => p_order_id,
      p_order_item_id   => v_item.id,
      p_reason          => v_reason,
      p_performed_by    => v_actor,
      p_idempotency_key => 'refund:' || p_order_id::TEXT || ':' || v_item.id::TEXT
    );
  END LOOP;

  -- 4) Estado final + rastro del reembolso en `metadata.refund`.
  v_refund_meta := CASE
                     WHEN jsonb_typeof(v_order.metadata -> 'refund') = 'object'
                     THEN v_order.metadata -> 'refund'
                     ELSE '{}'::jsonb
                   END
                   || COALESCE(p_refund, '{}'::jsonb)
                   || jsonb_build_object(
                        'refundedAt', NOW(),
                        'reason', v_reason,
                        'actor', v_actor
                      );

  UPDATE orders
     SET status = 'refunded'::order_status,
         payment_status = 'refunded'::payment_status,
         cancelled_reason = COALESCE(cancelled_reason, v_reason),
         metadata = jsonb_set(
                      COALESCE(metadata, '{}'::jsonb),
                      '{refund}',
                      v_refund_meta,
                      TRUE
                    )
   WHERE id = p_order_id
   RETURNING * INTO v_order;

  RETURN v_order;
END $$;

COMMIT;
