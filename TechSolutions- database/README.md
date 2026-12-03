# Base de datos — Plataforma de Gestión Empresarial TechSolutions

Diseño relacional PostgreSQL para el caso práctico de **Patrones de Diseño de Software**. Esta carpeta contiene el esquema, las restricciones, los índices, los datos de prueba, las consultas de reporte y la documentación de la base. La integración con el frontend ya está implementada mediante el backend REST de `TechSolutions- backend`:

```text
Frontend Python (WSGI)  →  API REST (Node.js/Express)  →  PostgreSQL
```

El frontend **no se conecta directamente** a PostgreSQL ni recibe la cadena de conexión. Todo pasa por la API, que valida la sesión, los roles y las transacciones.

---

## 1. Archivos entregados

| Archivo | Contenido |
| --- | --- |
| `00_crear_base.sql` | Crea el rol de aplicación y la base `techsolutions_db`. Instala `pgcrypto` y `pg_trgm`. |
| `01_esquema.sql` | DDL completo: tablas, PK, FK, CHECK, índices, triggers, vistas y comentarios. |
| `02_datos_prueba.sql` | Datos iniciales y de demostración, idempotentes. |
| `03_consultas_reporte.sql` | Consultas de apoyo para catálogo, reportes, historial, snapshots y endpoints. |
| `04_integracion_api.sql` | Tabla `sesiones`, columna `historial_pedidos.deshecho` y secuencia de numeración de pedidos. Idempotente. |
| `README.md` | Este documento: diagrama, diccionario, decisiones y mapeo de patrones. |

---

## 2. Requisitos e instalación

### Requisitos

- PostgreSQL 14 o superior (recomendado 16/17).
- Cliente `psql` en el `PATH`.
- Codificación UTF-8 para ejecutar los scripts con acentos.
- Extensiones `pgcrypto` y `pg_trgm` (incluidas en la distribución estándar de PostgreSQL).

### Instalación con `psql`

Desde la carpeta `TechSolutions- database`:

```powershell
# Windows PowerShell
$env:PGCLIENTENCODING = "UTF8"

psql -U postgres -d postgres -f 00_crear_base.sql
psql -U techsolutions_app -d techsolutions_db -f 01_esquema.sql
psql -U techsolutions_app -d techsolutions_db -f 02_datos_prueba.sql
psql -U techsolutions_app -d techsolutions_db -f 04_integracion_api.sql
psql -U techsolutions_app -d techsolutions_db -f 03_consultas_reporte.sql
```

En Linux/macOS:

```bash
export PGCLIENTENCODING=UTF8

psql -U postgres -d postgres -f 00_crear_base.sql
psql -U techsolutions_app -d techsolutions_db -f 01_esquema.sql
psql -U techsolutions_app -d techsolutions_db -f 02_datos_prueba.sql
psql -U techsolutions_app -d techsolutions_db -f 04_integracion_api.sql
psql -U techsolutions_app -d techsolutions_db -f 03_consultas_reporte.sql
```

> `00_crear_base.sql` usa comandos de `psql` (`\gexec`, `\connect`). Si se ejecuta desde una herramienta gráfica, hay que adaptar esas instrucciones o crear la base manualmente. La contraseña del rol `techsolutions_app` es de demostración: **cámbiela antes de usar la base fuera del entorno académico**.

### Instalación sin crear un rol dedicado

También puede crear solo la base y ejecutar el esquema con un usuario administrador:

```sql
CREATE DATABASE techsolutions_db ENCODING 'UTF8' TEMPLATE template0;
```

```powershell
psql -U postgres -d techsolutions_db -f 01_esquema.sql
psql -U postgres -d techsolutions_db -f 02_datos_prueba.sql
psql -U postgres -d techsolutions_db -f 04_integracion_api.sql
psql -U postgres -d techsolutions_db -f 03_consultas_reporte.sql
```

### Verificación rápida

```sql
-- Debe devolver 9 productos, 5 usuarios y 5 pedidos
SELECT
    (SELECT count(*) FROM productos) AS productos,
    (SELECT count(*) FROM usuarios)  AS usuarios,
    (SELECT count(*) FROM pedidos)   AS pedidos;

-- Producto con stock bajo (TEC-009)
SELECT * FROM vista_stock_bajo;

-- Resumen de pedidos
SELECT * FROM vista_pedidos_resumen ORDER BY fecha_pedido;

-- Verificar que los hashes corresponden a Demo2026!
SELECT username,
       password_hash = crypt('Demo2026!', password_hash) AS password_valida
FROM usuarios
ORDER BY username;
```

### Credenciales de demostración

| Usuario | Rol | Contraseña |
| --- | --- | --- |
| `admin` | ADMINISTRADOR | `Demo2026!` |
| `gerente` | GERENTE | `Demo2026!` |
| `contador` | CONTADOR | `Demo2026!` |
| `compras` | COMPRAS | `Demo2026!` |
| `ventas` | VENTAS | `Demo2026!` |

Las contraseñas se almacenan como **hash bcrypt** generado por `pgcrypto`. No hay contraseñas en texto plano.

---

## 3. Diagrama lógico/relacional

### 3.1 Diagrama textual

```text
roles (1) ─────────────< (N) usuarios
categorias (1) ────────< (N) productos
productos (1) ────────── (1) inventario
productos (1) ─────────< (N) detalle_pedido
productos (1) ─────────< (N) movimientos_inventario
productos (1) ─────────< (N) notificaciones

clientes (1) ──────────< (N) pedidos
usuarios (1) ──────────< (N) pedidos
usuarios (1) ──────────< (N) pagos
usuarios (1) ──────────< (N) historial_pedidos
usuarios (1) ──────────< (N) snapshots_pedidos
usuarios (1) ──────────< (N) notificaciones

pedidos (1) ───────────< (N) detalle_pedido
pedidos (1) ───────────< (N) pagos
pedidos (1) ───────────< (N) historial_pedidos
pedidos (1) ───────────< (N) snapshots_pedidos
pedidos (1) ───────────< (N) movimientos_inventario

pasarelas_pago (1) ────< (N) pagos
estrategias_precio (1) ─ (1) configuracion_sistema
usuarios (1) ──────────< (N) configuracion_sistema (usuario que actualizó)
snapshots_pedidos (1) ─< (N) historial_pedidos (snapshot referenciado)
```

### 3.2 Diagrama Mermaid

```mermaid
erDiagram
    ROLES ||--o{ USUARIOS : asigna
    CATEGORIAS ||--o{ PRODUCTOS : clasifica
    PRODUCTOS ||--|| INVENTARIO : tiene
    PRODUCTOS ||--o{ DETALLE_PEDIDO : aparece
    PRODUCTOS ||--o{ MOVIMIENTOS_INVENTARIO : registra
    PRODUCTOS ||--o{ NOTIFICACIONES : referencia

    CLIENTES ||--o{ PEDIDOS : realiza
    USUARIOS ||--o{ PEDIDOS : registra
    USUARIOS ||--o{ PAGOS : registra
    USUARIOS ||--o{ HISTORIAL_PEDIDOS : ejecuta
    USUARIOS ||--o{ SNAPSHOTS_PEDIDOS : genera
    USUARIOS ||--o{ NOTIFICACIONES : recibe

    PEDIDOS ||--o{ DETALLE_PEDIDO : contiene
    PEDIDOS ||--o{ PAGOS : tiene
    PEDIDOS ||--o{ HISTORIAL_PEDIDOS : audita
    PEDIDOS ||--o{ SNAPSHOTS_PEDIDOS : respalda
    PEDIDOS ||--o{ MOVIMIENTOS_INVENTARIO : origina

    PASARELAS_PAGO ||--o{ PAGOS : procesa
    ESTRATEGIAS_PRECIO ||--o{ CONFIGURACION_SISTEMA : seleccionada
    USUARIOS ||--o{ CONFIGURACION_SISTEMA : actualiza
    SNAPSHOTS_PEDIDOS ||--o{ HISTORIAL_PEDIDOS : referencia
```

### 3.3 Diccionario de tablas

| Tabla | Propósito | PK | Claves foráneas principales |
| --- | --- | --- | --- |
| `roles` | Catálogo de roles. | `id` | No tiene. `nombre` es único. |
| `usuarios` | Usuarios, credenciales hasheadas, estado y rol. | `id` | `rol_id → roles.id`. `username` y `email` son únicos. |
| `categorias` | Categorías del catálogo. | `id` | No tiene. `nombre` es único. |
| `productos` | Datos comerciales del producto. | `id` | `categoria_id → categorias.id`. `codigo` es único. |
| `inventario` | Stock actual y stock mínimo por producto (1:1). | `id` | `producto_id → productos.id`, único. |
| `movimientos_inventario` | Historial de entradas, salidas y ajustes. | `id` | `producto_id → productos.id`; `pedido_id → pedidos.id`; `usuario_id → usuarios.id`. |
| `clientes` | Clientes de los pedidos. | `id` | No tiene. `numero_documento` es único. |
| `pedidos` | Cabecera del pedido, estado, importes y fechas. | `id` | `cliente_id → clientes.id`; `usuario_id → usuarios.id`. `numero_pedido` es único. |
| `detalle_pedido` | Líneas del pedido con precio congelado. | `id` | `pedido_id → pedidos.id`; `producto_id → productos.id`. Único `(pedido_id, producto_id)`. |
| `pasarelas_pago` | PayPal, Yape y Plin; habilitación y configuración básica. | `id` | No tiene. `codigo` y `nombre` son únicos. |
| `pagos` | Intentos y resultados de pago por pedido. | `id` | `pedido_id → pedidos.id`; `pasarela_pago_id → pasarelas_pago.id`; `registrado_por_usuario_id → usuarios.id`. |
| `notificaciones` | Mensajes por usuario destinatario. | `id` | `usuario_id → usuarios.id`; `producto_id → productos.id`. |
| `snapshots_pedidos` | Mementos con el estado anterior de un pedido. | `id` | `pedido_id → pedidos.id`; `generado_por_usuario_id → usuarios.id`. |
| `historial_pedidos` | Bitácora de acciones y cambios de estado. | `id` | `pedido_id → pedidos.id`; `usuario_id → usuarios.id`; `snapshot_id → snapshots_pedidos.id`. |
| `estrategias_precio` | Estrategias de precio y sus parámetros. | `id` | No tiene. `nombre` es único. |
| `configuracion_sistema` | Configuración global de una sola fila. | `id` (siempre 1) | `estrategia_precio_id → estrategias_precio.id`; `actualizado_por_usuario_id → usuarios.id`. |

### 3.4 Reglas de integridad destacadas

- Un usuario pertenece a un rol (`usuarios.rol_id`).
- Un producto pertenece a una categoría (`productos.categoria_id`).
- Cada producto tiene exactamente un registro de inventario (`inventario.producto_id` es `UNIQUE`).
- Un pedido no puede tener dos líneas del mismo producto: `UNIQUE (pedido_id, producto_id)`.
- Solo puede existir **un pago aprobado por pedido**: índice único parcial `WHERE estado = 'APROBADO'`.
- La referencia externa de pago no se repite para la misma pasarela.
- `pedidos.total = pedidos.subtotal - pedidos.descuento_monto` y ambos importes son no negativos.
- `detalle_pedido.subtotal = cantidad * precio_unitario - descuento_linea`.
- Los estados están restringidos con `CHECK`: pedidos, pagos, movimientos, notificaciones, estrategias y roles.
- Los productos, clientes, usuarios, categorías y roles se desactivan lógicamente (`estado`/`activo`); las FK con `RESTRICT` impiden borrados accidentales.
- Todos los importes usan `numeric(14,2)`, nunca `float`/`double`.
- Las fechas de auditoría usan `timestamptz`; las fechas de negocio usan `date`.
- La suma de `detalle_pedido.subtotal` debe coincidir con `pedidos.subtotal`. Esa regla involucra varias filas y se valida en la transacción del backend; la base valida la coherencia interna de cada línea y del total del pedido.
- El stock se descuenta y se registra en `movimientos_inventario` dentro de la misma transacción del backend, para que stock y movimiento queden consistentes.

---

## 4. Cómo la base soporta cada requisito

### 4.1 Procesamiento de pagos — Adapter

**Tablas:** `pasarelas_pago`, `pagos`, `pedidos`.

- `pasarelas_pago` guarda PayPal, Yape y Plin, su estado `habilitada`, modo de pruebas y configuración básica en JSONB.
- `pagos` registra cada intento: pedido, pasarela, monto, moneda, estado (`PENDIENTE`, `APROBADO`, `RECHAZADO`, `REEMBOLSADO`), referencia externa, código/mensaje de respuesta y datos adicionales.
- El índice único parcial garantiza un solo pago aprobado por pedido, aunque se permitan varios intentos.
- La base **no implementa el patrón Adapter**. El backend tendrá una interfaz común `PagoAdapter` y adaptadores concretos (`PayPalAdapter`, `YapeAdapter`, `PlinAdapter`) que traduzcan la solicitud y persistan la respuesta.

### 4.2 Control de acceso a reportes — Proxy

**Tablas:** `roles`, `usuarios`.

- Los roles requeridos están en el catálogo: `GERENTE`, `CONTADOR`, `COMPRAS`, `ADMINISTRADOR`.
- Se incluye además `VENTAS` para conservar la compatibilidad con el frontend existente.
- `usuarios` guarda `password_hash`, `activo`, `rol_id`, `created_at` y `updated_at`.
- El backend valida la sesión y el rol antes de consultar los reportes. La consulta de apoyo en `03_consultas_reporte.sql` calcula `puede_ver_reportes_financieros` para `GERENTE` y `CONTADOR`.
- La base **no implementa el Proxy**; solo proporciona los datos de identidad y autorización.

### 4.3 Gestión de inventario — Observer

**Tablas:** `productos`, `inventario`, `movimientos_inventario`, `notificaciones`.

- `inventario.stock_actual` y `inventario.stock_minimo` son configurables por producto.
- `movimientos_inventario` deja trazabilidad de cada entrada, salida o ajuste.
- `notificaciones` guarda destinatario (`usuario_id`), producto, tipo, mensaje, estado de lectura y fecha.
- El seed incluye **TEC-009 con stock 4 y mínimo 5** y notificaciones para `gerente` y `compras`.
- El backend implementará el Observer: al modificar el stock, compara actual vs. mínimo y crea notificaciones para los usuarios activos con rol `GERENTE` o `COMPRAS`.

### 4.4 Procesamiento de pedidos — Command y Memento

**Tablas:** `pedidos`, `detalle_pedido`, `historial_pedidos`, `snapshots_pedidos`, `movimientos_inventario`.

- `pedidos` almacena cabecera, cliente, usuario, estado, subtotal, descuento porcentual, descuento monetario, total y fechas relevantes.
- `detalle_pedido` almacena producto, cantidad, precio unitario, descuento de línea y subtotal.
- `historial_pedidos` registra pedido, usuario, acción, estado anterior, estado nuevo, snapshot relacionado, descripción, información adicional y fecha/hora.
- `snapshots_pedidos` almacena el estado del pedido (estado, subtotal, descuento, total), las líneas en JSONB, el motivo, el usuario que generó el snapshot y la fecha. Esto permite restaurar un estado anterior.
- Las acciones sugeridas en `historial_pedidos.accion` son `CREAR`, `PROCESAR`, `APLICAR_DESCUENTO`, `CANCELAR`, `RESTAURAR` y `ACTUALIZAR`.
- El backend implementará los comandos (`CrearPedido`, `ProcesarPedido`, `AplicarDescuento`, `CancelarPedido`) y el memento (crear/restaurar snapshots).

### 4.5 Políticas de precios — Strategy

**Tablas:** `estrategias_precio`, `configuracion_sistema`.

- `estrategias_precio` almacena nombre, tipo (`ESTANDAR`, `DESCUENTO_PORCENTUAL`, `DINAMICO`), estado activo/inactivo, configuración JSONB y fechas.
- Ejemplos de configuración: `{"porcentaje": 0}`, `{"porcentaje": 10}`, `{"factor": 1.15}`.
- `configuracion_sistema` tiene una sola fila (`id = 1`) y referencia la estrategia vigente.
- El backend implementará las clases de estrategia y aplicará la fórmula al crear el pedido. El precio final se congela en `detalle_pedido.precio_unitario`, de modo que un cambio posterior de estrategia no altera pedidos históricos.

### 4.6 Catálogo de productos — Iterator

**Tablas y objetos:** `productos`, `categorias`, `inventario`, `vista_catalogo`.

- `vista_catalogo` entrega producto, categoría, precio, stock actual, stock mínimo y bandera `stock_bajo`.
- Índices GIN con `pg_trgm` sobre `productos.nombre` y `productos.codigo` para búsquedas `ILIKE` eficientes.
- Índices por categoría, estado y stock bajo.
- La consulta de catálogo de `03_consultas_reporte.sql` soporta búsqueda, filtro, ordenamiento y paginación.
- El backend implementará el Iterator para recorrer páginas; PostgreSQL solo resuelve las consultas de forma eficiente.

### 4.7 Reportes financieros

**Objetos:** `vista_ventas_detalle`, `vista_pedidos_resumen`, `pedidos`, `pagos`, `detalle_pedido`, `clientes`.

`03_consultas_reporte.sql` incluye consultas para:

- ventas por rango de fechas;
- ventas mensuales, trimestrales y anuales;
- ventas por categoría y producto;
- ventas por pasarela;
- ranking de clientes;
- conciliación de pedidos completados contra pagos aprobados;
- usuarios y roles para el Proxy;
- configuración vigente y estrategia actual;
- pasarelas habilitadas;
- historial, snapshots, notificaciones y movimientos.

---

## 5. PostgreSQL vs. backend: responsabilidades por patrón

| Patrón | Qué hace PostgreSQL | Qué debe hacer el backend |
| --- | --- | --- |
| **Adapter** | Guarda pasarelas, configuración, intentos de pago, estado y referencia externa. | Define la interfaz común y los adaptadores de PayPal, Yape y Plin; invoca la pasarela y persiste la respuesta. |
| **Proxy** | Guarda usuarios, roles, hash de contraseña y estado activo. | Autentica, valida sesión y rol, y protege el acceso a reportes financieros completos. |
| **Observer** | Guarda stock mínimo, notificaciones, destinatario, tipo y estado de lectura. | Detecta el cruce por debajo del mínimo y crea una notificación por cada usuario GERENTE/COMPRAS. |
| **Command** | Persiste pedidos, líneas e historial de acciones. | Implementa los comandos, valida transiciones y registra cada acción. |
| **Memento** | Persiste snapshots del pedido y las líneas en JSONB. | Crea snapshots antes de una acción y restaura el estado cuando se solicita. |
| **Strategy** | Guarda estrategias, tipo, configuración y la estrategia vigente. | Implementa las fórmulas de precio y selecciona la estrategia configurada. |
| **Iterator** | Ofrece índices, vistas y consultas paginadas. | Implementa el iterador/paginador y recorre los resultados. |
| **Reportes** | Calcula agregados con SQL y vistas. | Autoriza la consulta, formatea la respuesta y expone el endpoint. |

> La base de datos **no intenta implementar los patrones mediante tablas**. Las tablas solo almacenan el estado necesario para que el backend aplique los patrones.

---

## 6. Endpoints REST implementados

| Endpoint | Rol requerido | Tablas/vistas principales |
| --- | --- | --- |
| `GET /api/salud` | público | Verificación de conexión. |
| `POST /api/auth/login` | público | `usuarios`, `roles`, `sesiones` |
| `GET /api/auth/me` | sesión | `sesiones`, `usuarios`, `roles` |
| `POST /api/auth/logout` | sesión | `sesiones` |
| `GET /api/catalogo?q=&pagina=` | sesión | `productos`, `categorias`, `inventario`, `configuracion_sistema` |
| `PATCH /api/inventario/:sku` | ADMINISTRADOR, GERENTE, COMPRAS | `inventario`, `movimientos_inventario`, `notificaciones` |
| `GET /api/pedidos` | sesión | `pedidos`, `detalle_pedido`, `pagos`, `historial_pedidos` |
| `POST /api/pedidos` | ADMINISTRADOR, GERENTE, VENTAS | `pedidos`, `detalle_pedido`, `historial_pedidos`, secuencia |
| `POST /api/pedidos/:id/acciones` | ADMINISTRADOR, GERENTE, VENTAS | `pedidos`, `pagos`, `snapshots_pedidos`, `historial_pedidos` |
| `GET /api/notificaciones` | GERENTE, COMPRAS | `notificaciones`, `usuarios`, `roles` |
| `GET /api/reportes/ventas` | GERENTE, CONTADOR | `pedidos`, `detalle_pedido`, `pagos` |
| `GET /api/configuracion` | sesión | `configuracion_sistema`, `estrategias_precio`, `pasarelas_pago` |
| `PUT /api/configuracion` | ADMINISTRADOR | `configuracion_sistema`, `estrategias_precio`, `pasarelas_pago` |
| `GET /api/pasarelas` | sesión | `pasarelas_pago` |

Las acciones de `POST /api/pedidos/:id/acciones` son `PROCESAR` (o `Procesar`), `APLICAR_DESCUENTO` (o `Descontar`), `CANCELAR` y `DESHACER`. La API usa un **pool de conexiones**, consultas parametrizadas, transacciones con bloqueo de fila y el usuario de aplicación con privilegios mínimos. El frontend nunca recibe la cadena de conexión.

---

## 7. Integración con el frontend

El frontend de `TechSolutions- front` ya no abre SQLite: `src/service.py` es un cliente HTTP de esta API. `src/domain.py` conserva solo las etiquetas de presentación y la lógica de dominio (Adapter, Proxy, Observer, Command, Memento, Strategy e Iterator) vive en `TechSolutions- backend/src/patterns`.

Para ejecutar la integración completa:

```powershell
# 1. Base de datos real
psql -U postgres -d postgres -f 00_crear_base.sql
psql -U techsolutions_app -d techsolutions_db -f 01_esquema.sql
psql -U techsolutions_app -d techsolutions_db -f 02_datos_prueba.sql
psql -U techsolutions_app -d techsolutions_db -f 04_integracion_api.sql

# 2. API REST
cd "TechSolutions- backend"
npm install
$env:DATABASE_URL = "postgresql://techsolutions_app:CambiarClaveLocal_2026%21@127.0.0.1:5432/techsolutions_db"
npm start

# 3. Frontend, en otra terminal
cd "TechSolutions- front"
python src/app.py --api http://127.0.0.1:8001
```

Si no hay PostgreSQL instalado, `npm run demo:db` levanta PGlite (PostgreSQL embebido) y `node scripts/setup-db.js --recreate` carga los scripts sin `psql`. Consulte `TechSolutions- backend/README.md` para el modo demostración.

| Concepto del frontend | Equivalente en PostgreSQL |
| --- | --- |
| `products.sku` | `productos.codigo` |
| `products.name` | `productos.nombre` |
| `products.price` | `productos.precio_base` |
| `products.stock` | `inventario.stock_actual` |
| `products.minimum` | `inventario.stock_minimo` |
| `orders` | `pedidos` + `detalle_pedido` |
| `orders.status = Pendiente` | `pedidos.estado = 'PENDIENTE'` |
| `orders.status = Procesado` | `pedidos.estado = 'COMPLETADO'` |
| `orders.status = Cancelado` | `pedidos.estado = 'CANCELADO'` |
| `alerts.role` | `notificaciones.usuario_id` + `roles.nombre` |
| `users.name` | `usuarios.username` |
| `users.role` | `roles.nombre` (mayúsculas) |
| `config.price` | `configuracion_sistema.estrategia_precio_id` |
| `config.parameter` | `estrategias_precio.configuracion` |
| `config.PayPal/Yape/Plin` | `pasarelas_pago.habilitada` |
| `history` | `historial_pedidos` |
| Snapshot de `Order` | `snapshots_pedidos` |
| Token de sesión | `sesiones.token_hash` (SHA-256; el token en claro nunca se guarda) |

Decisiones de la integración:

- **Sesiones opacas.** El login valida `crypt()` de `pgcrypto`. La API emite un token aleatorio y guarda solo su SHA-256 en `sesiones`.
- **Roles y estados.** La API traduce `ADMINISTRADOR/GERENTE/CONTADOR/COMPRAS/VENTAS` a las etiquetas del frontend y `PENDIENTE/PROCESANDO/COMPLETADO/CANCELADO` a `Pendiente/Procesando/Procesado/Cancelado`.
- **Importes.** La API expone céntimos enteros al frontend y escribe `numeric(14,2)` en soles. La conversión se concentra en `src/money.js`.
- **Pedidos.** Cada pedido del frontend se guarda como una línea en `pedidos` + `detalle_pedido`. Los pedidos multi-línea del seed se agregan para mostrarlos. El número se obtiene de `seq_numero_pedido`.
- **Cliente.** La UI no solicita cliente; la API asocia `45678912` (María Fernanda Rojas) y permite cambiarlo con `DEFAULT_CLIENTE_DOCUMENTO`.
- **Deshacer.** Cada acción con efecto guarda un snapshot y un registro en `historial_pedidos`; `deshecho` impide revertir dos veces el mismo evento.
- **Ventas.** Se conserva el rol `VENTAS` para no romper el frontend; los cuatro roles del caso siguen presentes.

---

## 8. Datos de prueba incluidos

| Entidad | Cantidad | Detalle |
| --- | --- | --- |
| Roles | 5 | ADMINISTRADOR, GERENTE, CONTADOR, COMPRAS, VENTAS |
| Usuarios | 5 | `admin`, `gerente`, `contador`, `compras`, `ventas` |
| Categorías | 6 | Audio, cables, energía, monitores, periféricos, accesorios |
| Productos | 9 | `TEC-001` a `TEC-009`, con precios y stock |
| Clientes | 5 | Empresas y personas de demostración |
| Pasarelas | 3 | PayPal, Yape, Plin (habilitadas y en modo pruebas) |
| Estrategias | 3 | Estándar, descuento porcentual, dinámica |
| Pedidos | 5 | 2 completados, 1 pendiente, 1 procesando, 1 cancelado |
| Líneas de pedido | 7 | Productos, cantidades, precios y subtotales |
| Pagos | 4 | 2 aprobados, 1 pendiente, 1 rechazado |
| Snapshots | 3 | Estados previos de pedidos |
| Historial | 10 | Acciones de creación, descuento, proceso y cancelación |
| Movimientos de inventario | 13 | Carga inicial y salidas por ventas completadas |
| Notificaciones | 4 | Stock bajo y eventos de pedidos |

Datos destacados:

- **TEC-009 (Webcam Full HD)**: stock 4, mínimo 5 → alerta de stock bajo para Gerencia y Compras.
- **PED-2026-0001**: pedido completado con 10 % de descuento, total **S/ 368.37**, pagado con Yape.
- **PED-2026-0002**: pedido completado, total **S/ 989.70**, pagado con PayPal.
- **PED-2026-0003**: pedido pendiente de 4 mouse inalámbricos, total **S/ 279.60**.
- **PED-2026-0004**: pedido cancelado, con snapshot previo a la cancelación.
- **PED-2026-0005**: pedido en proceso con un pago pendiente y un intento rechazado.

Los datos son reproducibles e idempotentes: el script puede ejecutarse más de una vez sin duplicar roles, usuarios, productos, pedidos, pagos, notificaciones ni movimientos.

---

## 9. Decisiones de diseño

1. **Una sola moneda (PEN).** El caso no exige multi-sucursal ni conversión de moneda, así que no se agregaron tablas de sucursales, monedas o tasas de cambio. El campo `moneda` se conserva con valor por defecto `PEN` y validación ISO de 3 letras.
2. **Inventario separado de productos.** El stock cambia con frecuencia y el catálogo no; separarlo en `inventario` (1:1) evita mezclar datos maestros con datos operativos. `vista_catalogo` entrega la vista desnormalizada que necesita el frontend.
3. **Stock mínimo por producto.** Se guarda en `inventario.stock_minimo`, configurable de forma independiente.
4. **Pagos con múltiples intentos.** Un pedido puede tener varios intentos (pendiente, rechazado, aprobado), pero el índice único parcial impide más de un pago aprobado.
5. **Configuración flexible con JSONB.** `pasarelas_pago.configuracion` y `estrategias_precio.configuracion` usan JSONB para no crear columnas específicas por proveedor o por estrategia. No se guardan credenciales reales.
6. **Snapshots con detalle completo.** `snapshots_pedidos` guarda los totales en columnas y las líneas en JSONB. Así el backend puede restaurar el estado completo del pedido, no solo la cabecera.
7. **Historial vinculado a snapshots.** `historial_pedidos.snapshot_id` permite explicar en la sustentación qué estado previo se guardó para cada acción.
8. **Borrado lógico.** Productos, clientes, usuarios, categorías y roles usan `estado`/`activo`. Las FK con `RESTRICT` protegen la integridad histórica; `CASCADE` se usa solo en registros dependientes del pedido (líneas, historial, snapshots) y en notificaciones de un usuario eliminado.
9. **Fechas y dinero.** `timestamptz` para auditoría, `date` para la fecha de negocio del pedido, `numeric(14,2)` para importes.
10. **Nombres consistentes.** Tablas en plural y `snake_case`; columnas en `snake_case`; claves foráneas `<entidad>_id`; restricciones nombradas (`pk_`, `fk_`, `uq_`, `ck_`, `idx_`).
11. **No se implementa H2.** El caso exige PostgreSQL. Si el backend usa Spring Boot, puede probar con Testcontainers/PostgreSQL o con un perfil de pruebas sobre PostgreSQL real.
12. **No se incluye código JPA.** El alcance es exclusivamente la base de datos. Las tablas y relaciones están preparadas para un mapeo JPA posterior.

### Diferencias con el modelo de referencia (proyecto de importaciones)

- No se usan `sucursales`, `monedas` ni `tasas_cambio` porque TechSolutions no es multi-sucursal ni multi-moneda en este caso.
- Se reemplazó la venta de una sola línea por `pedidos` + `detalle_pedido`, permitiendo varias líneas por pedido.
- Se agregaron entidades propias del caso: `pasarelas_pago`, `pagos`, `notificaciones`, `snapshots_pedidos`, `estrategias_precio` y `configuracion_sistema`.
- Se incorporaron roles y credenciales hasheadas para el control de acceso a reportes.
- Se añadieron vistas y consultas de reporte orientadas a los endpoints REST.

---

## 10. Seguridad

- **Contraseñas:** `usuarios.password_hash` almacena bcrypt (seed con `pgcrypto`) o Argon2. Nunca texto plano. La verificación puede hacerse con `crypt('Demo2026!', password_hash) = password_hash` o con la librería bcrypt del backend.
- **Usuario de base de datos:** `techsolutions_app` no es superusuario, no crea bases ni roles. El backend debe usar este usuario, no `postgres`.
- **Credenciales de pasarelas:** los JSONB contienen datos de demostración (`demo-*`, teléfonos ficticios). No hay claves reales de PayPal, Yape o Plin.
- **Autorización:** la base guarda el rol, pero la decisión de permitir o negar un reporte corresponde al Proxy del backend.
- **Integridad:** las FK, CHECK y UNIQUE evitan datos inconsistentes incluso si el backend tiene un error.
- **Producción:** usar TLS, variables de entorno/gestor de secretos, contraseñas fuertes y respaldos. No versionar cadenas de conexión reales.

---

## 11. Validación realizada

Los scripts se ejecutaron sobre un motor PostgreSQL 17 compatible (PGlite/WASM) mediante `node scripts/setup-db.js --recreate`, verificando:

- creación de las 17 tablas (16 del esquema base más `sesiones`), 4 vistas y la secuencia `seq_numero_pedido`;
- carga de `01_esquema.sql`, `02_datos_prueba.sql` y `04_integracion_api.sql` sin errores;
- idempotencia: una segunda ejecución de `setup-db.js` sin `--recreate` no duplica datos y termina con `usuarios: 5, productos: 9, pedidos: 5, sesiones: 0`;
- trigger de `updated_at`;
- restricciones de username duplicado, precio negativo, stock negativo, segundo pago aprobado, total de pedido incorrecto, subtotal de línea incorrecto, notificación leída sin fecha y borrado restringido por FK;
- hashes bcrypt válidos para `Demo2026!` verificados con `crypt()`;
- consultas de reporte y conciliación sin diferencias.

La API REST se validó con una suite automatizada que levanta PGlite por TCP y ejecuta el mismo código de producción:

```powershell
npm test --prefix "TechSolutions- backend"
# 28 pruebas aprobadas, 0 fallos
```

La suite cubre autenticación, sesión y cierre, permisos por rol, catálogo e inventario, creación de pedidos, descuento, pago simulado, descuento de stock, alertas, reporte, deshacer y cancelación, y las pruebas unitarias de los siete patrones. El frontend Python se validó con `python -m unittest discover -s "TechSolutions- front/tests" -v` (**16 pruebas aprobadas**) usando un stub del contrato REST, de modo que no requiere Node ni PostgreSQL para ejecutarse.

No se probó H2 porque no forma parte del alcance técnico solicitado.

---

## 12. Checklist de cumplimiento

- [x] Script SQL completo para PostgreSQL.
- [x] Creación de base de datos indicada.
- [x] Tablas, PK, FK, UNIQUE, CHECK e índices.
- [x] `numeric(14,2)` para dinero, `timestamptz` para auditoría.
- [x] Datos iniciales y de prueba suficientes.
- [x] Contraseñas hasheadas, sin texto plano.
- [x] Usuarios y roles para Proxy.
- [x] Pasarelas, configuración y pagos para Adapter.
- [x] Inventario, stock mínimo, movimientos y notificaciones para Observer.
- [x] Pedidos, líneas, historial y snapshots para Command/Memento.
- [x] Estrategias de precio y configuración vigente para Strategy.
- [x] Catálogo con búsqueda, filtros, ordenamiento y paginación para Iterator.
- [x] Vistas y consultas para reportes financieros.
- [x] Diagrama textual y diccionario de tablas.
- [x] Explicación de responsabilidades PostgreSQL vs. backend.
- [x] Frontend adaptado a la API REST, sin conexión directa a PostgreSQL.
- [x] Backend REST con los siete patrones implementados y probados.
- [x] Sin credenciales reales ni datos sensibles reales.
