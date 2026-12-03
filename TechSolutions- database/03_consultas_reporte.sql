-- ============================================================================
-- TechSolutions - Plataforma de Gestión Empresarial
-- Script 03: consultas de apoyo para reportes y endpoints REST
--
-- Estas consultas son ejemplos ejecutables. En el backend deben usarse
-- consultas parametrizadas (por ejemplo, con $1, $2, ... en JDBC/Node/Python)
-- para evitar inyección SQL.
--
-- Los reportes financieros completos deben exponerse solo a usuarios con rol
-- GERENTE o CONTADOR. Esa validación pertenece al Proxy del backend; la base
-- de datos solo entrega los datos y el rol del usuario.
-- ============================================================================

\set ON_ERROR_STOP on

-- Valores de demostración para ejecutar el archivo directamente con psql.
-- En el backend estos valores deben llegar como parámetros ($1, $2, ...).
\set busqueda ''
\set categoria ''
\set limite 6
\set offset 0

-- ----------------------------------------------------------------------------
-- 1. Catálogo con búsqueda, filtro, ordenamiento y paginación (Iterator)
--    En la API: $1 = texto, $2 = categoría, $3 = límite, $4 = offset.
--    Para probar otro valor con psql:
--      \set busqueda 'teclado'
--      \set categoria 'Periféricos'
-- ----------------------------------------------------------------------------
SELECT
    producto_id,
    codigo,
    nombre,
    categoria,
    precio_base,
    stock_actual,
    stock_minimo,
    stock_bajo,
    estado
FROM vista_catalogo
WHERE estado = 'ACTIVO'
  AND (
        :'busqueda' = ''
        OR nombre ILIKE '%' || :'busqueda' || '%'
        OR codigo ILIKE '%' || :'busqueda' || '%'
      )
  AND (:'categoria' = '' OR categoria = :'categoria')
ORDER BY nombre, codigo
LIMIT :limite OFFSET :offset;

-- Conteo total para la paginación:
SELECT count(*) AS total
FROM vista_catalogo
WHERE estado = 'ACTIVO'
  AND (
        :'busqueda' = ''
        OR nombre ILIKE '%' || :'busqueda' || '%'
        OR codigo ILIKE '%' || :'busqueda' || '%'
      )
  AND (:'categoria' = '' OR categoria = :'categoria');

-- ----------------------------------------------------------------------------
-- 2. Stock bajo (Observer)
-- ----------------------------------------------------------------------------
SELECT
    codigo,
    nombre,
    categoria,
    stock_actual,
    stock_minimo,
    faltante
FROM vista_stock_bajo
ORDER BY faltante DESC, nombre;

-- Destinatarios de una alerta de stock bajo:
SELECT u.id, u.username, r.nombre AS rol
FROM usuarios u
JOIN roles r ON r.id = u.rol_id
WHERE u.activo = true
  AND r.nombre IN ('GERENTE', 'COMPRAS')
ORDER BY r.nombre, u.username;

-- ----------------------------------------------------------------------------
-- 3. Ventas por rango de fechas (reporte financiero)
--    Cambiar las fechas por parámetros del backend.
-- ----------------------------------------------------------------------------
WITH ventas AS (
    SELECT
        p.id,
        p.fecha_pedido,
        p.subtotal,
        p.descuento_monto,
        p.total,
        sum(d.cantidad) AS unidades,
        sum(d.subtotal) AS venta_lineas
    FROM pedidos p
    JOIN detalle_pedido d ON d.pedido_id = p.id
    WHERE p.estado = 'COMPLETADO'
      AND p.fecha_pedido BETWEEN DATE '2026-01-01' AND DATE '2026-12-31'
    GROUP BY p.id, p.fecha_pedido, p.subtotal, p.descuento_monto, p.total
)
SELECT
    count(*)                AS pedidos,
    coalesce(sum(unidades), 0) AS unidades,
    coalesce(sum(venta_lineas), 0) AS venta_bruta,
    coalesce(sum(descuento_monto), 0) AS descuentos,
    coalesce(sum(total), 0) AS venta_neta
FROM ventas;

-- ----------------------------------------------------------------------------
-- 4. Reporte mensual, trimestral y anual
-- ----------------------------------------------------------------------------
WITH ventas AS (
    SELECT
        p.id,
        p.fecha_pedido,
        p.total,
        p.descuento_monto,
        sum(d.cantidad) AS unidades
    FROM pedidos p
    JOIN detalle_pedido d ON d.pedido_id = p.id
    WHERE p.estado = 'COMPLETADO'
    GROUP BY p.id, p.fecha_pedido, p.total, p.descuento_monto
)
SELECT
    date_trunc('month', fecha_pedido)::date AS periodo_mensual,
    count(*)                 AS pedidos,
    sum(unidades)            AS unidades,
    sum(descuento_monto)     AS descuentos,
    sum(total)               AS venta_neta
FROM ventas
GROUP BY 1
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- 5. Ventas por categoría y producto
-- ----------------------------------------------------------------------------
SELECT
    categoria,
    producto_codigo,
    producto,
    sum(cantidad)                         AS unidades,
    sum(cantidad * precio_unitario)       AS venta_bruta_lineas,
    sum(linea_subtotal)                   AS venta_neta_lineas
FROM vista_ventas_detalle
WHERE fecha_pedido BETWEEN DATE '2026-01-01' AND DATE '2026-12-31'
GROUP BY categoria, producto_codigo, producto
ORDER BY venta_neta_lineas DESC;

-- ----------------------------------------------------------------------------
-- 6. Ventas por pasarela de pago (Adapter)
-- ----------------------------------------------------------------------------
SELECT
    pp.nombre                  AS pasarela,
    count(*)                   AS pagos_aprobados,
    coalesce(sum(pg.monto), 0) AS total_cobrado
FROM pagos pg
JOIN pasarelas_pago pp ON pp.id = pg.pasarela_pago_id
WHERE pg.estado = 'APROBADO'
GROUP BY pp.nombre
ORDER BY total_cobrado DESC;

-- ----------------------------------------------------------------------------
-- 7. Ranking de clientes
-- ----------------------------------------------------------------------------
SELECT
    c.nombre                  AS cliente,
    c.numero_documento,
    count(p.id)               AS pedidos,
    coalesce(sum(p.total), 0) AS total_comprado
FROM clientes c
JOIN pedidos p ON p.cliente_id = c.id
WHERE p.estado = 'COMPLETADO'
GROUP BY c.id, c.nombre, c.numero_documento
ORDER BY total_comprado DESC
LIMIT 20;

-- ----------------------------------------------------------------------------
-- 8. Conciliación: pedidos completados sin pago aprobado o con monto distinto
-- ----------------------------------------------------------------------------
SELECT
    p.numero_pedido,
    p.total                    AS total_pedido,
    coalesce(sum(pg.monto) FILTER (WHERE pg.estado = 'APROBADO'), 0) AS total_aprobado,
    count(pg.id) FILTER (WHERE pg.estado = 'APROBADO') AS pagos_aprobados
FROM pedidos p
LEFT JOIN pagos pg ON pg.pedido_id = p.id
WHERE p.estado = 'COMPLETADO'
GROUP BY p.id, p.numero_pedido, p.total
HAVING coalesce(sum(pg.monto) FILTER (WHERE pg.estado = 'APROBADO'), 0) <> p.total
    OR count(pg.id) FILTER (WHERE pg.estado = 'APROBADO') <> 1;

-- ----------------------------------------------------------------------------
-- 9. Usuarios y roles para el Proxy de reportes
-- ----------------------------------------------------------------------------
SELECT
    u.id,
    u.username,
    u.nombre_completo,
    r.nombre AS rol,
    u.activo,
    (r.nombre IN ('GERENTE', 'CONTADOR')) AS puede_ver_reportes_financieros
FROM usuarios u
JOIN roles r ON r.id = u.rol_id
ORDER BY u.username;

-- ----------------------------------------------------------------------------
-- 10. Configuración vigente y estrategia de precios (Strategy)
-- ----------------------------------------------------------------------------
SELECT
    cs.nombre_empresa,
    cs.moneda,
    ep.nombre  AS estrategia_actual,
    ep.tipo,
    ep.configuracion,
    cs.updated_at
FROM configuracion_sistema cs
JOIN estrategias_precio ep ON ep.id = cs.estrategia_precio_id
WHERE cs.id = 1;

-- ----------------------------------------------------------------------------
-- 11. Pasarelas habilitadas para el Adapter
-- ----------------------------------------------------------------------------
SELECT
    codigo,
    nombre,
    habilitada,
    modo_pruebas,
    configuracion
FROM pasarelas_pago
WHERE habilitada = true
ORDER BY nombre;

-- ----------------------------------------------------------------------------
-- 12. Historial de acciones de un pedido (Command)
-- ----------------------------------------------------------------------------
SELECT
    h.id,
    p.numero_pedido,
    h.accion,
    h.estado_anterior,
    h.estado_nuevo,
    u.username AS usuario,
    h.descripcion,
    h.informacion_adicional,
    h.created_at
FROM historial_pedidos h
JOIN pedidos p ON p.id = h.pedido_id
LEFT JOIN usuarios u ON u.id = h.usuario_id
WHERE p.numero_pedido = 'PED-2026-0001'
ORDER BY h.created_at, h.id;

-- ----------------------------------------------------------------------------
-- 13. Snapshots/Mementos disponibles para un pedido
-- ----------------------------------------------------------------------------
SELECT
    s.id,
    p.numero_pedido,
    s.estado,
    s.subtotal,
    s.descuento_porcentaje,
    s.descuento_monto,
    s.total,
    s.detalles,
    s.motivo,
    u.username AS generado_por,
    s.created_at
FROM snapshots_pedidos s
JOIN pedidos p ON p.id = s.pedido_id
LEFT JOIN usuarios u ON u.id = s.generado_por_usuario_id
WHERE p.numero_pedido = 'PED-2026-0001'
ORDER BY s.created_at DESC;

-- ----------------------------------------------------------------------------
-- 14. Notificaciones pendientes por usuario y por rol
-- ----------------------------------------------------------------------------
SELECT
    n.id,
    u.username,
    r.nombre AS rol,
    n.tipo,
    n.mensaje,
    n.leida,
    n.created_at
FROM notificaciones n
JOIN usuarios u ON u.id = n.usuario_id
JOIN roles r ON r.id = u.rol_id
WHERE n.leida = false
ORDER BY n.created_at DESC;

-- ----------------------------------------------------------------------------
-- 15. Movimientos de inventario por producto
-- ----------------------------------------------------------------------------
SELECT
    p.codigo,
    p.nombre,
    m.tipo,
    m.cantidad,
    m.stock_anterior,
    m.stock_nuevo,
    m.motivo,
    m.created_at
FROM movimientos_inventario m
JOIN productos p ON p.id = m.producto_id
WHERE p.codigo = 'TEC-001'
ORDER BY m.created_at, m.id;

-- ----------------------------------------------------------------------------
-- 16. Pedidos con su resumen (para GET /api/pedidos)
-- ----------------------------------------------------------------------------
SELECT *
FROM vista_pedidos_resumen
ORDER BY fecha_pedido DESC, pedido_id DESC
LIMIT 50;

-- ----------------------------------------------------------------------------
-- 17. Detalle de un pedido y sus líneas (para GET /api/pedidos/{id})
-- ----------------------------------------------------------------------------
SELECT
    p.numero_pedido,
    p.estado,
    c.nombre AS cliente,
    u.username AS usuario,
    p.subtotal,
    p.descuento_porcentaje,
    p.descuento_monto,
    p.total,
    pr.codigo,
    pr.nombre AS producto,
    d.cantidad,
    d.precio_unitario,
    d.descuento_linea,
    d.subtotal AS subtotal_linea
FROM pedidos p
JOIN clientes c ON c.id = p.cliente_id
JOIN usuarios u ON u.id = p.usuario_id
JOIN detalle_pedido d ON d.pedido_id = p.id
JOIN productos pr ON pr.id = d.producto_id
WHERE p.numero_pedido = 'PED-2026-0001'
ORDER BY d.id;
