-- =============================================================================
-- 032_master_catalog_price.sql — precio promedio en el catálogo maestro
-- =============================================================================
-- El catálogo maestro es el único catálogo de la plataforma. Cada producto
-- guarda su precio promedio sugerido en la moneda de la tienda (PEN por
-- defecto). El dueño de la tienda puede dejar ese precio o cambiarlo al
-- agregar el producto a su catálogo.
--
-- Para los productos maestros ya existentes, se calcula el promedio de los
-- precios de los productos de tienda vinculados.
-- IDEMPOTENTE.
-- =============================================================================

BEGIN;

ALTER TABLE master_products
  ADD COLUMN IF NOT EXISTS price_cents BIGINT NOT NULL DEFAULT 0;

ALTER TABLE master_products
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'PEN';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'master_products_price_cents_chk'
  ) THEN
    ALTER TABLE master_products
      ADD CONSTRAINT master_products_price_cents_chk CHECK (price_cents >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'master_products_currency_chk'
  ) THEN
    ALTER TABLE master_products
      ADD CONSTRAINT master_products_currency_chk CHECK (currency ~ '^[A-Z]{3}$');
  END IF;
END $$;

UPDATE master_products mp
   SET price_cents = avg.avg_price
  FROM (
    SELECT master_product_id, ROUND(AVG(price_cents))::bigint AS avg_price
      FROM store_products
     WHERE master_product_id IS NOT NULL
       AND archived_at IS NULL
     GROUP BY master_product_id
  ) avg
 WHERE mp.id = avg.master_product_id
   AND mp.price_cents = 0;

COMMIT;
