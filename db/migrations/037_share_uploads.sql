-- =============================================================================
--  037 — CAPTURAS COMPARTIDAS DESDE ANDROID (share_target PWA)
--
--  Qué hace:
--    · Crea `share_uploads`: guarda por 1 día la captura que llega al POST de
--      `/compartir/subir` desde el menú "Compartir" de Android (Yape/Plin).
--    · La imagen aún no pertenece a ningún pedido; `/api/compartir/proof` la
--      valida contra el pedido y la mueve a `media_assets` privado.
--    · Idempotente.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS share_uploads (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mime        TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL CHECK (size_bytes > 0),
  data        BYTEA NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '1 day'
);

CREATE INDEX IF NOT EXISTS idx_share_uploads_expires
  ON share_uploads (expires_at);

COMMIT;
