-- ============================================================================
-- TechSolutions - Plataforma de Gestión Empresarial
-- Script 02: datos iniciales y datos de prueba
--
-- Ejecutar después de 01_esquema.sql:
--   psql -U techsolutions_app -d techsolutions_db -f 02_datos_prueba.sql
--
-- Credenciales de demostración:
--   Usuario: admin | gerente | contador | compras | ventas
--   Contraseña: Demo2026!
--
-- Las contraseñas se guardan como hash bcrypt generado por pgcrypto.
-- No se almacenan credenciales reales de PayPal, Yape ni Plin.
-- ============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Roles
--    Se incluyen los cuatro roles exigidos por el caso y VENTAS para
--    mantener compatibilidad con el frontend existente.
-- ----------------------------------------------------------------------------
INSERT INTO roles (nombre, descripcion) VALUES
    ('ADMINISTRADOR', 'Acceso total: configuración, pasarelas, estrategias, inventario y pedidos.'),
    ('GERENTE',       'Supervisa inventario, pedidos, alertas y reportes financieros.'),
    ('CONTADOR',      'Consulta reportes financieros y conciliaciones.'),
    ('COMPRAS',       'Gestiona inventario, stock mínimo y alertas de reposición.'),
    ('VENTAS',        'Registra y procesa pedidos, sin acceso a reportes financieros completos.')
ON CONFLICT (nombre) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Usuarios de demostración
--    hash bcrypt con costo 10. La contraseña es Demo2026! para todos.
-- ----------------------------------------------------------------------------
INSERT INTO usuarios (
    username, password_hash, nombre_completo, email, rol_id, created_at, updated_at
)
SELECT
    v.username,
    crypt('Demo2026!', gen_salt('bf', 10)),
    v.nombre_completo,
    v.email,
    r.id,
    TIMESTAMPTZ '2026-01-01 08:00:00-05',
    TIMESTAMPTZ '2026-01-01 08:00:00-05'
FROM (VALUES
    ('admin',    'Administrador TechSolutions', 'admin@techsolutions.demo',    'ADMINISTRADOR'),
    ('gerente',  'Gerente de Operaciones',      'gerente@techsolutions.demo',  'GERENTE'),
    ('contador', 'Contador General',            'contador@techsolutions.demo', 'CONTADOR'),
    ('compras',  'Jefe de Compras',             'compras@techsolutions.demo',  'COMPRAS'),
    ('ventas',   'Ejecutivo de Ventas',         'ventas@techsolutions.demo',   'VENTAS')
) AS v(username, nombre_completo, email, rol)
JOIN roles r ON r.nombre = v.rol
ON CONFLICT (username) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Categorías
-- ----------------------------------------------------------------------------
INSERT INTO categorias (nombre, descripcion, created_at, updated_at) VALUES
    ('Audio',                'Audífonos y equipos de sonido.',                 TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Cables y conectividad','Cables, hubs y adaptadores.',                    TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Energía',              'Cargadores y fuentes de alimentación.',          TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Monitores',            'Pantallas y monitores de escritorio.',           TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Periféricos',          'Mouse, teclados, webcams y accesorios de entrada.', TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Accesorios',           'Soportes y accesorios para equipos portátiles.', TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05')
ON CONFLICT (nombre) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Productos
-- ----------------------------------------------------------------------------
INSERT INTO productos (
    codigo, nombre, descripcion, categoria_id, precio_base, moneda, estado,
    created_at, updated_at
)
SELECT
    v.codigo,
    v.nombre,
    v.descripcion,
    c.id,
    v.precio,
    'PEN',
    'ACTIVO',
    TIMESTAMPTZ '2026-01-01 08:00:00-05',
    TIMESTAMPTZ '2026-01-01 08:00:00-05'
FROM (VALUES
    ('TEC-001', 'Audífonos Bluetooth',    'Audífonos inalámbricos con estuche de carga y micrófono integrado.', 'Audio',                 129.90),
    ('TEC-002', 'Cable USB-C',            'Cable USB-C de 2 metros para carga rápida y transferencia de datos.', 'Cables y conectividad',   29.90),
    ('TEC-003', 'Cargador 65 W',          'Cargador GaN de 65 W con puertos USB-C y USB-A.',                    'Energía',               119.90),
    ('TEC-004', 'Hub USB-C',              'Hub de 7 puertos: HDMI, USB 3.0, lector SD y USB-C.',                'Cables y conectividad',  159.90),
    ('TEC-005', 'Monitor 24 pulgadas',    'Monitor Full HD de 24 pulgadas con panel IPS y HDMI.',               'Monitores',              549.90),
    ('TEC-006', 'Mouse inalámbrico',      'Mouse inalámbrico ergonómico con receptor USB y batería recargable.', 'Periféricos',             69.90),
    ('TEC-007', 'Soporte para laptop',    'Soporte ajustable de aluminio para laptops de 11 a 17 pulgadas.',    'Accesorios',              89.90),
    ('TEC-008', 'Teclado mecánico',       'Teclado mecánico compacto con switches táctiles y retroiluminación.', 'Periféricos',            219.90),
    ('TEC-009', 'Webcam Full HD',         'Cámara web Full HD 1080p con micrófono y enfoque automático.',        'Periféricos',            149.90)
) AS v(codigo, nombre, descripcion, categoria, precio)
JOIN categorias c ON c.nombre = v.categoria
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 5. Inventario actual
--    El stock actual ya refleja las ventas completadas del seed.
--    TEC-009 queda por debajo del mínimo para demostrar Observer/alertas.
-- ----------------------------------------------------------------------------
INSERT INTO inventario (
    producto_id, stock_actual, stock_minimo, ubicacion, created_at, updated_at
)
SELECT
    p.id,
    v.stock_actual,
    v.stock_minimo,
    'Almacén principal - Lima',
    TIMESTAMPTZ '2026-01-01 08:00:00-05',
    v.updated_at
FROM (VALUES
    ('TEC-001', 12, 5, TIMESTAMPTZ '2026-01-15 10:30:00-05'),
    ('TEC-002', 32, 10, TIMESTAMPTZ '2026-01-15 10:30:00-05'),
    ('TEC-003', 22, 8, TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('TEC-004', 15, 5, TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('TEC-005', 11, 5, TIMESTAMPTZ '2026-02-20 16:00:00-05'),
    ('TEC-006', 8, 5, TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('TEC-007', 18, 6, TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('TEC-008', 13, 4, TIMESTAMPTZ '2026-02-20 16:00:00-05'),
    ('TEC-009', 4, 5, TIMESTAMPTZ '2026-01-01 08:00:00-05')
) AS v(codigo, stock_actual, stock_minimo, updated_at)
JOIN productos p ON p.codigo = v.codigo
ON CONFLICT (producto_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6. Clientes
-- ----------------------------------------------------------------------------
INSERT INTO clientes (
    tipo_documento, numero_documento, nombre, email, telefono, direccion,
    created_at, updated_at
) VALUES
    ('RUC', '20512345678', 'Comercial Andina S.A.C.', 'compras@andina.demo', '01-555-0101', 'Av. Javier Prado 123, Lima',       TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('RUC', '20623456789', 'Distribuidora Pacífico S.A.C.', 'logistica@pacifico.demo', '01-555-0202', 'Av. Universitaria 456, Lima',  TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('DNI', '45678912', 'María Fernanda Rojas', 'maria.rojas@correo.demo', '987-654-321', 'Jr. Las Begonias 789, Lima',       TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('DNI', '41234567', 'Carlos Alberto Mendoza', 'carlos.mendoza@correo.demo', '999-111-222', 'Calle Los Olivos 321, Lima',   TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('CE', '001234567', 'Laura Gómez Torres', 'laura.gomez@correo.demo', '955-333-444', 'Av. Arequipa 654, Lima',           TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05')
ON CONFLICT (numero_documento) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7. Pasarelas de pago (datos simulados, sin credenciales reales)
-- ----------------------------------------------------------------------------
INSERT INTO pasarelas_pago (
    codigo, nombre, descripcion, habilitada, modo_pruebas, configuracion,
    created_at, updated_at
) VALUES
    ('PAYPAL', 'PayPal',
     'Pasarela internacional simulada para pagos con tarjeta o saldo PayPal.',
     true, true,
     '{"client_id": "demo-paypal-client", "merchant_id": "demo-paypal-merchant", "moneda": "PEN"}'::jsonb,
     TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('YAPE', 'Yape',
     'Billetera digital peruana simulada.',
     true, true,
     '{"telefono_comercio": "999999999", "comercio": "TechSolutions Demo"}'::jsonb,
     TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('PLIN', 'Plin',
     'Billetera digital peruana simulada.',
     true, true,
     '{"telefono_comercio": "988888888", "comercio": "TechSolutions Demo"}'::jsonb,
     TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05')
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 8. Estrategias de precio
-- ----------------------------------------------------------------------------
INSERT INTO estrategias_precio (
    nombre, tipo, descripcion, activa, configuracion, created_at, updated_at
) VALUES
    ('Estándar', 'ESTANDAR',
     'Usa el precio base del producto sin ajustes.',
     true, '{"porcentaje": 0}'::jsonb,
     TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Descuento porcentual', 'DESCUENTO_PORCENTUAL',
     'Aplica un descuento porcentual al precio base.',
     true, '{"porcentaje": 10}'::jsonb,
     TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05'),
    ('Demanda o temporada', 'DINAMICO',
     'Ajusta el precio según un factor de demanda o temporada.',
     true, '{"factor": 1.15}'::jsonb,
     TIMESTAMPTZ '2026-01-01 08:00:00-05', TIMESTAMPTZ '2026-01-01 08:00:00-05')
ON CONFLICT (nombre) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 9. Configuración global (una sola fila)
-- ----------------------------------------------------------------------------
INSERT INTO configuracion_sistema (
    id, nombre_empresa, moneda, estrategia_precio_id,
    actualizado_por_usuario_id, created_at, updated_at
) VALUES (
    1,
    'TechSolutions',
    'PEN',
    (SELECT id FROM estrategias_precio WHERE nombre = 'Estándar'),
    (SELECT id FROM usuarios WHERE username = 'admin'),
    TIMESTAMPTZ '2026-01-01 08:00:00-05',
    TIMESTAMPTZ '2026-01-01 08:00:00-05'
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 10. Pedidos, líneas, pagos, historial y snapshots de demostración
-- ============================================================================
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pedidos) THEN

        INSERT INTO pedidos (
            numero_pedido, cliente_id, usuario_id, estado,
            subtotal, descuento_porcentaje, descuento_monto, total,
            moneda, observaciones, fecha_pedido, fecha_procesamiento,
            fecha_cancelacion, created_at, updated_at
        ) VALUES
        (
            'PED-2026-0001',
            (SELECT id FROM clientes WHERE numero_documento = '20512345678'),
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            'COMPLETADO',
            409.30, 10.00, 40.93, 368.37,
            'PEN', 'Pedido atendido con pago Yape.',
            DATE '2026-01-15',
            TIMESTAMPTZ '2026-01-15 10:30:00-05',
            NULL,
            TIMESTAMPTZ '2026-01-15 10:00:00-05',
            TIMESTAMPTZ '2026-01-15 10:30:00-05'
        ),
        (
            'PED-2026-0002',
            (SELECT id FROM clientes WHERE numero_documento = '20623456789'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'COMPLETADO',
            989.70, 0.00, 0.00, 989.70,
            'PEN', 'Compra de monitor y teclado.',
            DATE '2026-02-20',
            TIMESTAMPTZ '2026-02-20 16:00:00-05',
            NULL,
            TIMESTAMPTZ '2026-02-20 15:30:00-05',
            TIMESTAMPTZ '2026-02-20 16:00:00-05'
        ),
        (
            'PED-2026-0003',
            (SELECT id FROM clientes WHERE numero_documento = '45678912'),
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            'PENDIENTE',
            279.60, 0.00, 0.00, 279.60,
            'PEN', 'Pedido de cuatro mouse inalámbricos.',
            DATE '2026-03-05',
            NULL,
            NULL,
            TIMESTAMPTZ '2026-03-05 09:00:00-05',
            TIMESTAMPTZ '2026-03-05 09:00:00-05'
        ),
        (
            'PED-2026-0004',
            (SELECT id FROM clientes WHERE numero_documento = '41234567'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'CANCELADO',
            119.90, 0.00, 0.00, 119.90,
            'PEN', 'El cliente canceló antes de pagar.',
            DATE '2026-03-02',
            NULL,
            TIMESTAMPTZ '2026-03-02 12:00:00-05',
            TIMESTAMPTZ '2026-03-02 11:00:00-05',
            TIMESTAMPTZ '2026-03-02 12:00:00-05'
        ),
        (
            'PED-2026-0005',
            (SELECT id FROM clientes WHERE numero_documento = '001234567'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'PROCESANDO',
            159.90, 0.00, 0.00, 159.90,
            'PEN', 'Pago pendiente de confirmación.',
            DATE '2026-03-06',
            NULL,
            NULL,
            TIMESTAMPTZ '2026-03-06 08:30:00-05',
            TIMESTAMPTZ '2026-03-06 09:00:00-05'
        );

        INSERT INTO detalle_pedido (
            pedido_id, producto_id, cantidad, precio_unitario,
            descuento_linea, subtotal, created_at
        ) VALUES
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            (SELECT id FROM productos WHERE codigo = 'TEC-001'),
            2, 129.90, 0.00, 259.80, TIMESTAMPTZ '2026-01-15 10:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            (SELECT id FROM productos WHERE codigo = 'TEC-002'),
            5, 29.90, 0.00, 149.50, TIMESTAMPTZ '2026-01-15 10:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0002'),
            (SELECT id FROM productos WHERE codigo = 'TEC-005'),
            1, 549.90, 0.00, 549.90, TIMESTAMPTZ '2026-02-20 15:30:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0002'),
            (SELECT id FROM productos WHERE codigo = 'TEC-008'),
            2, 219.90, 0.00, 439.80, TIMESTAMPTZ '2026-02-20 15:30:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0003'),
            (SELECT id FROM productos WHERE codigo = 'TEC-006'),
            4, 69.90, 0.00, 279.60, TIMESTAMPTZ '2026-03-05 09:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0004'),
            (SELECT id FROM productos WHERE codigo = 'TEC-003'),
            1, 119.90, 0.00, 119.90, TIMESTAMPTZ '2026-03-02 11:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0005'),
            (SELECT id FROM productos WHERE codigo = 'TEC-004'),
            1, 159.90, 0.00, 159.90, TIMESTAMPTZ '2026-03-06 08:30:00-05'
        );

        INSERT INTO pagos (
            pedido_id, pasarela_pago_id, monto, moneda, estado,
            referencia_externa, codigo_respuesta, mensaje_respuesta,
            datos_respuesta, registrado_por_usuario_id, fecha_pago,
            created_at, updated_at
        ) VALUES
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            (SELECT id FROM pasarelas_pago WHERE codigo = 'YAPE'),
            368.37, 'PEN', 'APROBADO',
            'YA-DEMO-0001', '00', 'Pago simulado aprobado.',
            '{"simulado": true, "operacion": "YA-DEMO-0001"}'::jsonb,
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            TIMESTAMPTZ '2026-01-15 10:30:00-05',
            TIMESTAMPTZ '2026-01-15 10:29:00-05',
            TIMESTAMPTZ '2026-01-15 10:30:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0002'),
            (SELECT id FROM pasarelas_pago WHERE codigo = 'PAYPAL'),
            989.70, 'PEN', 'APROBADO',
            'PP-DEMO-0002', '00', 'Pago simulado aprobado.',
            '{"simulado": true, "operacion": "PP-DEMO-0002"}'::jsonb,
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            TIMESTAMPTZ '2026-02-20 16:00:00-05',
            TIMESTAMPTZ '2026-02-20 15:59:00-05',
            TIMESTAMPTZ '2026-02-20 16:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0005'),
            (SELECT id FROM pasarelas_pago WHERE codigo = 'YAPE'),
            159.90, 'PEN', 'PENDIENTE',
            NULL, NULL, 'Esperando confirmación simulada.',
            '{"simulado": true}'::jsonb,
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            NULL,
            TIMESTAMPTZ '2026-03-06 09:00:00-05',
            TIMESTAMPTZ '2026-03-06 09:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0005'),
            (SELECT id FROM pasarelas_pago WHERE codigo = 'PLIN'),
            159.90, 'PEN', 'RECHAZADO',
            'PL-DEMO-RECHAZADO', '51', 'Fondos insuficientes (simulado).',
            '{"simulado": true, "motivo": "fondos_insuficientes"}'::jsonb,
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            NULL,
            TIMESTAMPTZ '2026-03-06 08:55:00-05',
            TIMESTAMPTZ '2026-03-06 08:56:00-05'
        );

        -- Snapshots (Memento)
        INSERT INTO snapshots_pedidos (
            pedido_id, estado, subtotal, descuento_porcentaje, descuento_monto,
            total, detalles, motivo, generado_por_usuario_id, created_at
        ) VALUES
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            'PENDIENTE', 409.30, 10.00, 40.93, 368.37,
            '[
                {"producto_codigo": "TEC-001", "cantidad": 2, "precio_unitario": 129.90, "descuento_linea": 0.00, "subtotal": 259.80},
                {"producto_codigo": "TEC-002", "cantidad": 5, "precio_unitario": 29.90, "descuento_linea": 0.00, "subtotal": 149.50}
            ]'::jsonb,
            'Estado previo al procesamiento del pedido.',
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            TIMESTAMPTZ '2026-01-15 10:20:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0003'),
            'PENDIENTE', 279.60, 0.00, 0.00, 279.60,
            '[
                {"producto_codigo": "TEC-006", "cantidad": 4, "precio_unitario": 69.90, "descuento_linea": 0.00, "subtotal": 279.60}
            ]'::jsonb,
            'Estado actual del pedido pendiente, disponible para restaurar.',
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            TIMESTAMPTZ '2026-03-05 09:05:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0004'),
            'PENDIENTE', 119.90, 0.00, 0.00, 119.90,
            '[
                {"producto_codigo": "TEC-003", "cantidad": 1, "precio_unitario": 119.90, "descuento_linea": 0.00, "subtotal": 119.90}
            ]'::jsonb,
            'Estado previo a la cancelación.',
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            TIMESTAMPTZ '2026-03-02 11:55:00-05'
        );

        -- Historial de acciones (Command)
        INSERT INTO historial_pedidos (
            pedido_id, usuario_id, accion, estado_anterior, estado_nuevo,
            snapshot_id, descripcion, informacion_adicional, created_at
        ) VALUES
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            'CREAR', NULL, 'PENDIENTE', NULL,
            'Pedido creado con dos líneas.',
            '{"origen": "seed"}'::jsonb,
            TIMESTAMPTZ '2026-01-15 10:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            'APLICAR_DESCUENTO', 'PENDIENTE', 'PENDIENTE', NULL,
            'Descuento global del 10 %.',
            '{"porcentaje": 10}'::jsonb,
            TIMESTAMPTZ '2026-01-15 10:10:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001'),
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            'PROCESAR', 'PENDIENTE', 'COMPLETADO',
            (SELECT s.id FROM snapshots_pedidos s
              WHERE s.pedido_id = (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0001')
              ORDER BY s.id LIMIT 1),
            'Pedido procesado y pagado con Yape.',
            '{"pasarela": "YAPE", "referencia": "YA-DEMO-0001", "monto": 368.37}'::jsonb,
            TIMESTAMPTZ '2026-01-15 10:30:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0002'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'CREAR', NULL, 'PENDIENTE', NULL,
            'Pedido creado con dos líneas.',
            '{"origen": "seed"}'::jsonb,
            TIMESTAMPTZ '2026-02-20 15:30:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0002'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'PROCESAR', 'PENDIENTE', 'COMPLETADO', NULL,
            'Pedido procesado y pagado con PayPal.',
            '{"pasarela": "PAYPAL", "referencia": "PP-DEMO-0002", "monto": 989.70}'::jsonb,
            TIMESTAMPTZ '2026-02-20 16:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0003'),
            (SELECT id FROM usuarios WHERE username = 'gerente'),
            'CREAR', NULL, 'PENDIENTE', NULL,
            'Pedido creado y pendiente de pago.',
            '{"origen": "seed"}'::jsonb,
            TIMESTAMPTZ '2026-03-05 09:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0004'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'CREAR', NULL, 'PENDIENTE', NULL,
            'Pedido creado.',
            '{"origen": "seed"}'::jsonb,
            TIMESTAMPTZ '2026-03-02 11:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0004'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'CANCELAR', 'PENDIENTE', 'CANCELADO',
            (SELECT s.id FROM snapshots_pedidos s
              WHERE s.pedido_id = (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0004')
              ORDER BY s.id LIMIT 1),
            'Pedido cancelado antes de pagar.',
            '{"motivo": "cancelación del cliente"}'::jsonb,
            TIMESTAMPTZ '2026-03-02 12:00:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0005'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'CREAR', NULL, 'PENDIENTE', NULL,
            'Pedido creado.',
            '{"origen": "seed"}'::jsonb,
            TIMESTAMPTZ '2026-03-06 08:30:00-05'
        ),
        (
            (SELECT id FROM pedidos WHERE numero_pedido = 'PED-2026-0005'),
            (SELECT id FROM usuarios WHERE username = 'ventas'),
            'PROCESAR', 'PENDIENTE', 'PROCESANDO', NULL,
            'Pedido enviado a la pasarela; pago pendiente.',
            '{"pasarela": "YAPE", "estado_pago": "PENDIENTE"}'::jsonb,
            TIMESTAMPTZ '2026-03-06 09:00:00-05'
        );
    END IF;
END
$$;

-- ============================================================================
-- 11. Movimientos de inventario
--     Carga inicial + salidas de pedidos completados.
-- ============================================================================
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM movimientos_inventario) THEN

        -- Carga inicial. El stock inicial incluye lo que luego se vendió.
        INSERT INTO movimientos_inventario (
            producto_id, tipo, cantidad, stock_anterior, stock_nuevo,
            motivo, usuario_id, created_at
        )
        SELECT
            p.id,
            'ENTRADA',
            v.stock_inicial,
            0,
            v.stock_inicial,
            'Carga inicial de inventario',
            (SELECT id FROM usuarios WHERE username = 'admin'),
            TIMESTAMPTZ '2026-01-01 08:00:00-05'
        FROM (VALUES
            ('TEC-001', 14),
            ('TEC-002', 37),
            ('TEC-003', 22),
            ('TEC-004', 15),
            ('TEC-005', 12),
            ('TEC-006', 8),
            ('TEC-007', 18),
            ('TEC-008', 15),
            ('TEC-009', 4)
        ) AS v(codigo, stock_inicial)
        JOIN productos p ON p.codigo = v.codigo;

        -- Salidas por ventas completadas.
        INSERT INTO movimientos_inventario (
            producto_id, tipo, cantidad, stock_anterior, stock_nuevo,
            motivo, pedido_id, usuario_id, created_at
        )
        SELECT
            p.id,
            'SALIDA',
            v.cantidad,
            v.stock_anterior,
            v.stock_nuevo,
            'Salida por pedido ' || v.numero_pedido,
            ped.id,
            (SELECT id FROM usuarios WHERE username = v.usuario),
            v.fecha
        FROM (VALUES
            ('TEC-001', 2, 14, 12, 'PED-2026-0001', 'gerente', TIMESTAMPTZ '2026-01-15 10:30:00-05'),
            ('TEC-002', 5, 37, 32, 'PED-2026-0001', 'gerente', TIMESTAMPTZ '2026-01-15 10:30:00-05'),
            ('TEC-005', 1, 12, 11, 'PED-2026-0002', 'ventas',  TIMESTAMPTZ '2026-02-20 16:00:00-05'),
            ('TEC-008', 2, 15, 13, 'PED-2026-0002', 'ventas',  TIMESTAMPTZ '2026-02-20 16:00:00-05')
        ) AS v(codigo, cantidad, stock_anterior, stock_nuevo, numero_pedido, usuario, fecha)
        JOIN productos p ON p.codigo = v.codigo
        JOIN pedidos ped ON ped.numero_pedido = v.numero_pedido;
    END IF;
END
$$;

-- ============================================================================
-- 12. Notificaciones de demostración
-- ============================================================================
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM notificaciones) THEN

        -- Observer de stock bajo: se genera una notificación por cada usuario
        -- activo con rol GERENTE o COMPRAS.
        INSERT INTO notificaciones (
            usuario_id, producto_id, tipo, mensaje, leida, created_at
        )
        SELECT
            u.id,
            p.id,
            'STOCK_BAJO',
            format(
                'Stock bajo: %s (%s) tiene %s unidades; el mínimo configurado es %s.',
                p.nombre, p.codigo, i.stock_actual, i.stock_minimo
            ),
            false,
            TIMESTAMPTZ '2026-03-05 09:10:00-05'
        FROM usuarios u
        JOIN roles r ON r.id = u.rol_id
        CROSS JOIN productos p
        JOIN inventario i ON i.producto_id = p.id
        WHERE r.nombre IN ('GERENTE', 'COMPRAS')
          AND u.activo = true
          AND p.codigo = 'TEC-009';

        -- Notificación de pedido completado, ya leída por el gerente.
        INSERT INTO notificaciones (
            usuario_id, producto_id, tipo, mensaje, leida, fecha_lectura, created_at
        )
        SELECT
            u.id,
            NULL,
            'PEDIDO',
            'Pedido PED-2026-0001 completado. Pago aprobado por Yape (S/ 368.37).',
            true,
            TIMESTAMPTZ '2026-01-16 09:00:00-05',
            TIMESTAMPTZ '2026-01-15 10:30:00-05'
        FROM usuarios u
        JOIN roles r ON r.id = u.rol_id
        WHERE r.nombre = 'GERENTE'
          AND u.username = 'gerente';

        -- Notificación de pedido en proceso, pendiente de lectura por Compras.
        INSERT INTO notificaciones (
            usuario_id, producto_id, tipo, mensaje, leida, created_at
        )
        SELECT
            u.id,
            (SELECT id FROM productos WHERE codigo = 'TEC-004'),
            'PEDIDO',
            'Pedido PED-2026-0005 en proceso con pago pendiente de confirmación.',
            false,
            TIMESTAMPTZ '2026-03-06 09:00:00-05'
        FROM usuarios u
        JOIN roles r ON r.id = u.rol_id
        WHERE r.nombre = 'COMPRAS'
          AND u.username = 'compras';
    END IF;
END
$$;

COMMIT;
