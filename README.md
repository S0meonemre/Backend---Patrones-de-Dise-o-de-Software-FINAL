# Backend REST — TechSolutions

API REST en **Node.js + Express 4 + PostgreSQL** que conecta el frontend Python con la base `techsolutions_db`. El frontend nunca recibe la cadena de conexión ni ejecuta SQL: todas las operaciones pasan por esta API, que valida la sesión, los roles, las reglas de negocio y las transacciones.

```text
TechSolutions- front (Python/WSGI)
        │  HTTP + token Bearer
        ▼
TechSolutions- backend (Node.js/Express)
        │  pool de conexiones + SQL parametrizado
        ▼
PostgreSQL 14+ (techsolutions_db)
```

Los siete patrones del caso práctico (Adapter, Proxy, Observer, Command, Memento, Strategy e Iterator) están implementados en `src/patterns/` y se ejercitan desde los servicios y las rutas.

---

## 1. Requisitos

- Node.js 20 o superior (probado con Node 24).
- PostgreSQL 14 o superior para el modo real. El modo demostración usa PGlite y no requiere instalar PostgreSQL.
- Los scripts de `TechSolutions- database` aplicados en la base.

Instalación de dependencias:

```powershell
npm install --prefix "TechSolutions- backend"
```

Dependencias: `express` y `pg`. Para demo y pruebas: `@electric-sql/pglite` y `@electric-sql/pglite-socket` (dev).

---

## 2. Configuración

Copia `.env.example` como `.env` y ajusta los valores. La API lee variables de entorno del proceso; si usas un archivo, arráncala con `node --env-file=.env src/server.js`.

| Variable | Valor por defecto | Uso |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interfaz donde escucha la API. |
| `PORT` | `8001` | Puerto HTTP. |
| `DATABASE_URL` | `postgresql://techsolutions_app:CambiarClaveLocal_2026%21@127.0.0.1:5432/techsolutions_db` | Conexión PostgreSQL. |
| `DEFAULT_CLIENTE_DOCUMENTO` | `45678912` | Cliente asociado cuando el formulario no envía uno (María Fernanda Rojas en el seed). |
| `SESSION_HOURS` | `8` | Vigencia de la sesión opaca. |
| `CATALOG_PAGE_SIZE` | `6` | Tarjetas por página del catálogo. |
| `CORS_ORIGIN` | vacío | Origen permitido si el navegador llamara directamente a la API. |

No se versionan credenciales reales. El usuario `techsolutions_app` lo crea `00_crear_base.sql` con privilegios mínimos.

---

## 3. Puesta en marcha

### 3.1 PostgreSQL real

```powershell
# Base, esquema, datos y migración de integración
psql -U postgres -d postgres      -f "TechSolutions- database/00_crear_base.sql"
psql -U techsolutions_app -d techsolutions_db -f "TechSolutions- database/01_esquema.sql"
psql -U techsolutions_app -d techsolutions_db -f "TechSolutions- database/02_datos_prueba.sql"
psql -U techsolutions_app -d techsolutions_db -f "TechSolutions- database/04_integracion_api.sql"

# API
npm install --prefix "TechSolutions- backend"
$env:DATABASE_URL = "postgresql://techsolutions_app:CambiarClaveLocal_2026%21@127.0.0.1:5432/techsolutions_db"
npm start --prefix "TechSolutions- backend"
```

La API queda en `http://127.0.0.1:8001/api`. Comprueba con `GET /api/salud`.

Si no tienes `psql`, `node scripts/setup-db.js` carga el esquema, los datos y la migración usando el cliente `pg`:

```powershell
$env:DATABASE_URL = "postgresql://techsolutions_app:CambiarClaveLocal_2026%21@127.0.0.1:5432/techsolutions_db"
node "TechSolutions- backend/scripts/setup-db.js"
# --recreate elimina y vuelve a crear el esquema public (solo demostración)
node "TechSolutions- backend/scripts/setup-db.js" --recreate
```

### 3.2 Modo demostración sin PostgreSQL (PGlite)

PGlite ejecuta PostgreSQL compilado a WASM y escucha por TCP, por lo que la API usa el mismo driver `pg` y el mismo código que en producción. No reemplaza a PostgreSQL para producción.

Terminal 1 — base embebida:

```powershell
$env:PGLITE_PORT = "55432"
npm run demo:db --prefix "TechSolutions- backend"
```

Terminal 2 — API:

```powershell
$env:DATABASE_URL = "postgresql://postgres@127.0.0.1:55432/postgres"
$env:PORT = "8001"
npm start --prefix "TechSolutions- backend"
```

Terminal 3 — frontend:

```powershell
python "TechSolutions- front/src/app.py" --port 8000 --api http://127.0.0.1:8001
```

Abre `http://127.0.0.1:8000`. La base de demostración se inicializa sola la primera vez y se pierde al cerrar PGlite, salvo que definas `PGLITE_DIR` para persistirla.

---

## 4. Roles y credenciales

Contraseña de todos los perfiles de demostración: `Demo2026!`. Las contraseñas se validan con `crypt()` de `pgcrypto` contra `usuarios.password_hash`; nunca se comparan en texto plano.

| Usuario | Rol PostgreSQL | Etiqueta de interfaz | Operaciones permitidas |
| --- | --- | --- | --- |
| `admin` | `ADMINISTRADOR` | Administrador | Todo, incluida la configuración. |
| `gerente` | `GERENTE` | Gerente | Catálogo, inventario, pedidos, alertas y reportes. |
| `contador` | `CONTADOR` | Contador | Catálogo y reportes. |
| `compras` | `COMPRAS` | Compras | Catálogo, inventario y alertas. |
| `ventas` | `VENTAS` | Ventas | Catálogo y operaciones de pedidos. |

El rol `VENTAS` se conserva para no romper el frontend existente; los cuatro roles exigidos por el caso siguen presentes.

---

## 5. Endpoints

Todas las rutas privadas requieren `Authorization: Bearer <token>` o la cookie `session` que usa el frontend. Los errores siguen el formato:

```json
{ "error": { "codigo": "STOCK_INSUFICIENTE", "mensaje": "..." } }
```

### Autenticación

| Método | Ruta | Rol | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/salud` | público | Estado del servicio y conexión a la base. |
| `POST` | `/api/auth/login` | público | `{ "usuario": "gerente", "password": "Demo2026!" }` → `{ token, usuario }`. |
| `GET` | `/api/auth/me` | sesión | Perfil de la sesión vigente. |
| `POST` | `/api/auth/logout` | sesión | Invalida el token (204). |

El token es opaco y aleatorio; en `sesiones` solo se guarda su SHA-256.

### Catálogo e inventario

| Método | Ruta | Rol | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/catalogo?q=&pagina=` | sesión | Productos en céntimos, precio cotizado, stock, mínimo, estadísticas y paginación. |
| `PATCH` | `/api/inventario/:sku` | ADMINISTRADOR, GERENTE, COMPRAS | `{ "stock": 6, "minimo": 5 }`; registra movimiento y notifica stock bajo. |

### Pedidos

| Método | Ruta | Rol | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/pedidos` | sesión | Pedidos con estado de interfaz, totales e historial reciente. |
| `POST` | `/api/pedidos` | ADMINISTRADOR, GERENTE, VENTAS | `{ "sku": "TEC-006", "cantidad": 4 }`. Aplica la estrategia vigente y asigna número correlativo. |
| `POST` | `/api/pedidos/:id/acciones` | ADMINISTRADOR, GERENTE, VENTAS | Ejecuta una acción del ciclo de vida. |

Acciones aceptadas (se normalizan mayúsculas y nombres de interfaz):

| Acción | Efecto |
| --- | --- |
| `PROCESAR` / `Procesar` | Cobra con la pasarela indicada, descuenta stock, registra pago y genera comprobante simulado. Requiere `{ "pasarela": "Yape" }`. |
| `APLICAR_DESCUENTO` / `Descontar` | Aplica `{ "porcentaje": 10 }` a un pedido pendiente. |
| `CANCELAR` / `Cancelar` | Marca el pedido como cancelado. |
| `DESHACER` / `Deshacer` | Restaura el último snapshot (procesamiento, descuento o cancelación). |

Cada acción con efecto guarda un snapshot en `snapshots_pedidos` y un evento en `historial_pedidos`; la columna `deshecho` impide revertir dos veces el mismo evento.

### Reportes, alertas y configuración

| Método | Ruta | Rol | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/notificaciones` | GERENTE, COMPRAS | Alertas de stock bajo del rol. |
| `GET` | `/api/reportes/ventas` | GERENTE, CONTADOR | Ventas procesadas, total en céntimos y cantidad. |
| `GET` | `/api/configuracion` | sesión | Estrategia de precio y pasarelas habilitadas. |
| `PUT` | `/api/configuracion` | ADMINISTRADOR | `{ "modo": "Descuento", "parametro": 10, "pasarelas": { "Yape": true } }`. |
| `GET` | `/api/pasarelas` | sesión | Estado de PayPal, Yape y Plin en modo pruebas. |

### Ejemplo con `curl`

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8001/api/auth/login `
  -ContentType "application/json" -Body '{"usuario":"gerente","password":"Demo2026!"}'
$headers = @{ Authorization = "Bearer $($login.token)" }

Invoke-RestMethod -Uri "http://127.0.0.1:8001/api/catalogo?q=TEC-006" -Headers $headers
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8001/api/pedidos" `
  -Headers $headers -ContentType "application/json" -Body '{"sku":"TEC-006","cantidad":4}'
```

---

## 6. Patrones de diseño

| Patrón | Archivo | Participación |
| --- | --- | --- |
| **Adapter** | `src/patterns/adapter.js` | `PayPalAdapter`, `YapeAdapter` y `PlinAdapter` unifican el cobro simulado en `cobrar({ pedidoId, totalCentimos, moneda })`. |
| **Proxy** | `src/patterns/proxy.js` | `ProxyReportes` valida el rol antes de cargar el reporte; la ruta no decide permisos por sí sola. |
| **Observer** | `src/patterns/observer.js` | `ObservadorStockBajo` inserta notificaciones para GERENTE y COMPRAS cuando el stock cruza el mínimo. |
| **Command** | `src/patterns/command.js` + `src/services/order-service.js` | `InvocadorComandos` ejecuta `PROCESAR`, `APLICAR_DESCUENTO`, `CANCELAR` y `DESHACER` dentro de la transacción. |
| **Memento** | `src/patterns/memento.js` | `MementoPedido.capturar` guarda cabecera y líneas en `snapshots_pedidos`; `DESHACER` las restaura. |
| **Strategy** | `src/patterns/strategy.js` | `EstrategiaEstandar`, `EstrategiaDescuento` y `EstrategiaDinamica` cotizan el precio en céntimos. |
| **Iterator** | `src/patterns/iterator.js` | `IteradorCatalogo` encapsula recorrido, `map`, `filter` y paginación del catálogo. |

Los servicios de `src/services/` orquestan estos patrones y las consultas SQL. `src/money.js` concentra la conversión entre céntimos y `numeric(14,2)`, y `src/labels.js` los mapeos de roles, estados, modos y pasarelas.

---

## 7. Contrato con el frontend

- **Dinero:** la API expone céntimos enteros (`price`, `total`, `unit`, `subtotal`) y persiste soles con `numeric(14,2)`. La conversión nunca se duplica en el frontend.
- **Estados:** PostgreSQL usa `PENDIENTE`, `PROCESANDO`, `COMPLETADO` y `CANCELADO`; la API agrega `status` con `Pendiente`, `Procesando`, `Procesado` y `Cancelado`.
- **Roles:** la API agrega `rol` (etiqueta) y `rol_codigo` (valor PostgreSQL).
- **Pedidos:** cada pedido nuevo se guarda como una línea en `pedidos` + `detalle_pedido`. Los pedidos multi-línea del seed se agregan para visualización.
- **Cliente:** si el formulario no envía `cliente_id` ni `cliente_documento`, se usa `DEFAULT_CLIENTE_DOCUMENTO`.
- **Precio:** el catálogo muestra el precio base en `price` y la cotización vigente en `price_quoted`; la estrategia se congela al crear el pedido.
- **Sesión:** el frontend guarda el token en una cookie y lo reenvía como `Bearer`. La API no usa sesiones en memoria: sobreviven a un reinicio.

---

## 8. Pruebas

```powershell
npm test --prefix "TechSolutions- backend"
```

La suite usa `node --test` con un arnés que levanta PGlite por TCP, carga `01_esquema.sql`, `02_datos_prueba.sql` y `04_integracion_api.sql`, y publica la API en un puerto efímero. Resultado esperado: **28 pruebas aprobadas, 0 fallos**.

| Archivo | Cobertura |
| --- | --- |
| `tests/api.test.js` | Salud, login/logout, permisos por rol, catálogo, inventario, pedidos, descuento, pago, stock, alertas, reporte, deshacer, cancelación y estrategias. |
| `tests/patterns.test.js` | Dinero, etiquetas, Strategy, Iterator, Adapter y sus referencias simuladas. |
| `tests/helpers/harness.js` | PGlite + socket + API HTTP + cliente directo para verificar persistencia. |

Las pruebas no tocan una base real ni requieren `psql`. Para validar el frontend: `python -m unittest discover -s "TechSolutions- front/tests" -v`.

---

## 9. Estructura

```text
TechSolutions- backend/
├── package.json
├── .env.example
├── scripts/
│   ├── pglite-server.js      # PostgreSQL embebido para demo
│   └── setup-db.js           # carga SQL sin psql
├── src/
│   ├── server.js             # arranque y cierre ordenado
│   ├── app.js                # rutas, auth, roles y errores
│   ├── config.js             # variables de entorno
│   ├── db.js                 # pool y transacciones
│   ├── errors.js             # errores de API
│   ├── labels.js             # mapeos UI ↔ PostgreSQL
│   ├── money.js              # céntimos ↔ numeric(14,2)
│   ├── serializers.js        # respuestas JSON
│   ├── patterns/             # los siete patrones
│   └── services/             # lógica de cada recurso
└── tests/
    ├── helpers/harness.js
    ├── api.test.js
    └── patterns.test.js
```

---

## 10. Seguridad y decisiones

- **SQL parametrizado** en todas las consultas; no se concatenan valores de usuario.
- **Transacciones con bloqueo** (`FOR UPDATE`) para pedidos e inventario: stock, pago, snapshot e historial se confirman juntos o se revierten.
- **Token opaco:** solo se almacena SHA-256; el valor en claro existe únicamente en la cookie del navegador.
- **Contraseñas:** `crypt()` de `pgcrypto`; el backend nunca recibe el hash.
- **Errores:** los códigos de PostgreSQL se traducen a mensajes de negocio sin filtrar detalles internos.
- **Pool con manejo de errores:** `pool.on("error")` evita que un corte de conexión inactiva termine la API.
- **Pasarelas simuladas:** no se usan credenciales reales de PayPal, Yape ni Plin; las referencias (`PP-`, `YA-`, `PL-`) son de demostración.
- **PGlite es solo para demo/pruebas:** no reemplaza a PostgreSQL en producción.

Para el detalle del esquema, los scripts SQL y el diccionario de tablas, consulta `TechSolutions- database/README.md`.
