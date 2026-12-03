-- ============================================================================
-- TechSolutions - Plataforma de Gestión Empresarial
-- Script 04: objetos de soporte para la API REST (integración frontend)
--
-- Ejecutar después de 01_esquema.sql y 02_datos_prueba.sql:
--   psql -U techsolutions_app -d techsolutions_db -f 04_integracion_api.sql
--
-- Contenido:
--   * Tabla de sesiones opacas para el login del backend.
--   * Columna deshecho en historial_pedidos para el Memento/Deshacer.
--   * Secuencia para numerar pedidos nuevos sin colisiones.
--
-- Este script es idempotente: puede ejecutarse más de una vez.
-- ============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Sesiones de la API
--    El backend nunca guarda el token en claro: persiste su SHA-256.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones (
    token_hash  char(64)    NOT NULL,
    usuario_id  bigint      NOT NULL,
    expira_en   timestamptz NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_sesiones PRIMARY KEY (token_hash),
    CONSTRAINT fk_sesiones_usuario FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT ck_sesiones_token CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

COMMENT ON TABLE sesiones IS
'Sesiones opacas emitidas por la API REST. Solo se almacena el hash SHA-256 del token.';
COMMENT ON COLUMN sesiones.expira_en IS
'Instante de expiración. El backend rechaza y elimina sesiones vencidas.';

CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones (usuario_id);
CREATE INDEX IF NOT EXISTS idx_sesiones_expira ON sesiones (expira_en);

-- ----------------------------------------------------------------------------
-- 2. Marca de deshacer en el historial
--    Permite que el comando Deshacer consuma una sola vez cada snapshot.
-- ----------------------------------------------------------------------------
ALTER TABLE historial_pedidos
    ADD COLUMN IF NOT EXISTS deshecho boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN historial_pedidos.deshecho IS
'Indica que la acción ya fue revertida por el comando Deshacer (Memento).';

-- Solo puede existir una acción pendiente de deshacer por pedido; el backend
-- siempre consume la más reciente. Este índice acelera esa búsqueda.
CREATE INDEX IF NOT EXISTS idx_historial_deshacer
    ON historial_pedidos (pedido_id, id DESC)
    WHERE deshecho = false AND snapshot_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Secuencia para el número de pedido
--    Se sincroniza con los pedidos existentes del seed (PED-2026-0005).
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS seq_numero_pedido AS bigint;

DO $$
DECLARE
    v_ultimo bigint;
BEGIN
    SELECT coalesce(
               max((regexp_match(numero_pedido, '([0-9]+)$'))[1]::bigint),
               0
           )
      INTO v_ultimo
      FROM pedidos;

    IF v_ultimo > 0 THEN
        PERFORM setval('seq_numero_pedido', v_ultimo, true);
    ELSE
        PERFORM setval('seq_numero_pedido', 1, false);
    END IF;
END
$$;

COMMENT ON SEQUENCE seq_numero_pedido IS
'Correlativo de pedidos. El backend compone PED-<año>-<correlativo de 4 dígitos>.';

COMMIT;
