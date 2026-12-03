-- ============================================================================
-- TechSolutions - Plataforma de Gestión Empresarial
-- Script 00: creación de la base de datos y del usuario de aplicación
-- Motor: PostgreSQL 14 o superior
--
-- Ejecutar conectado a la base "postgres" con un usuario administrador:
--   psql -U postgres -d postgres -f 00_crear_base.sql
--
-- IMPORTANTE:
--   * La contraseña incluida es SOLO para el entorno académico/local.
--     Cámbiela antes de usar la base en otro entorno.
--   * Este script es idempotente: puede ejecutarse más de una vez.
-- ============================================================================

\set ON_ERROR_STOP on

-- 1. Usuario de aplicación (no usar el superusuario para la API REST).
--    Se usa \gexec para ejecutar el CREATE ROLE fuera de una transacción.
SELECT format(
    'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE',
    'techsolutions_app',
    'CambiarClaveLocal_2026!'
)
WHERE NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'techsolutions_app'
)\gexec

-- 2. Base de datos. Se crea fuera de una transacción porque CREATE DATABASE
--    no puede ejecutarse dentro de BEGIN/COMMIT.
SELECT format(
    'CREATE DATABASE %I OWNER %I ENCODING %L TEMPLATE template0',
    'techsolutions_db',
    'techsolutions_app',
    'UTF8'
)
WHERE NOT EXISTS (
    SELECT 1 FROM pg_database WHERE datname = 'techsolutions_db'
)\gexec

-- 3. Extensiones necesarias:
--    pgcrypto -> hash bcrypt para las contraseñas de demostración.
--    pg_trgm  -> búsquedas eficientes por nombre/código de producto.
\connect techsolutions_db

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 4. Permisos mínimos sobre el esquema public para el usuario de la API.
--    En PostgreSQL 15+ el propietario de la base ya administra public, pero
--    se dejan explícitos para facilitar la puesta en marcha en otras versiones.
GRANT USAGE, CREATE ON SCHEMA public TO techsolutions_app;
