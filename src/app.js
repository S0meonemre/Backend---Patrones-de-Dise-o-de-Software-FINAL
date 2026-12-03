import express from "express";
import { config } from "./config.js";
import { ApiError, errores } from "./errors.js";
import { withTransaction } from "./db.js";
import {
  cerrarSesion,
  iniciarSesion,
  resolverSesion,
} from "./services/auth-service.js";
import { listarCatalogo } from "./services/catalog-service.js";
import {
  actualizarConfiguracion,
  obtenerConfiguracion,
} from "./services/config-service.js";
import { actualizarInventario } from "./services/inventory-service.js";
import { listarNotificaciones } from "./services/notification-service.js";
import {
  crearPedido,
  ejecutarAccionPedido,
  listarPedidos,
} from "./services/order-service.js";
import { leerReporteVentas } from "./services/report-service.js";
import { ProxyReportes } from "./patterns/proxy.js";

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

function tokenDe(req) {
  const cabecera = req.get("authorization") ?? "";
  if (cabecera.toLowerCase().startsWith("bearer ")) {
    return cabecera.slice(7).trim();
  }
  const cookie = req.get("cookie") ?? "";
  const encontrada = cookie
    .split(";")
    .map((parte) => parte.trim())
    .find((parte) => parte.startsWith("session="));
  return encontrada ? decodeURIComponent(encontrada.slice("session=".length)) : "";
}

function exigirRol(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.usuario.rol_codigo)) {
      return next(
        errores.prohibido("Tu perfil no tiene permiso para esta operación."),
      );
    }
    next();
  };
}

function idValido(valor) {
  return /^[1-9][0-9]*$/.test(String(valor));
}

/**
 * Construye la aplicación Express. Recibe el pool para que las pruebas puedan
 * inyectar una base PGlite/PostgreSQL temporal.
 */
export function createApp({ pool }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));

  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "no-referrer");
    res.set("Cache-Control", "no-store");
    if (config.corsOrigin) {
      res.set("Access-Control-Allow-Origin", config.corsOrigin);
      res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, OPTIONS");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  // Middleware de autenticación: resuelve el token opaco contra `sesiones`.
  const autenticar = asyncHandler(async (req, _res, next) => {
    const sesion = await resolverSesion(pool, tokenDe(req));
    if (!sesion) throw errores.noAutorizado();
    req.usuario = sesion.usuario;
    req.tokenHash = sesion.tokenHash;
    next();
  });

  const salud = asyncHandler(async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ estado: "ok", servicio: "techsolutions-api", hora: new Date().toISOString() });
  });

  app.get("/api/salud", salud);
  // Alias para los health checks del proveedor (Bunny, Docker, etc.).
  app.get("/health", salud);

  // -------------------------------------------------------------------------
  // Autenticación
  // -------------------------------------------------------------------------
  app.post(
    "/api/auth/login",
    asyncHandler(async (req, res) => {
      const { usuario, password } = req.body ?? {};
      const resultado = await iniciarSesion(pool, usuario, password);
      res.json(resultado);
    }),
  );

  app.get(
    "/api/auth/me",
    autenticar,
    asyncHandler(async (req, res) => {
      res.json({ usuario: req.usuario });
    }),
  );

  app.post(
    "/api/auth/logout",
    autenticar,
    asyncHandler(async (req, res) => {
      await cerrarSesion(pool, tokenDe(req));
      res.status(204).end();
    }),
  );

  // -------------------------------------------------------------------------
  // Catálogo e inventario
  // -------------------------------------------------------------------------
  app.get(
    "/api/catalogo",
    autenticar,
    asyncHandler(async (req, res) => {
      const datos = await listarCatalogo(pool, {
        q: req.query.q ?? "",
        pagina: req.query.pagina ?? req.query.page ?? 1,
        tamano: req.query.tamano ?? req.query.size,
      });
      res.json(datos);
    }),
  );

  app.patch(
    "/api/inventario/:sku",
    autenticar,
    exigirRol("ADMINISTRADOR", "GERENTE", "COMPRAS"),
    asyncHandler(async (req, res) => {
      const producto = await withTransaction(pool, (client) =>
        actualizarInventario(client, {
          sku: req.params.sku,
          stock: req.body?.stock,
          minimo: req.body?.minimo ?? req.body?.minimum,
          usuario: req.usuario,
        }),
      );
      res.json({ producto });
    }),
  );

  // -------------------------------------------------------------------------
  // Pedidos
  // -------------------------------------------------------------------------
  app.get(
    "/api/pedidos",
    autenticar,
    asyncHandler(async (_req, res) => {
      res.json(await listarPedidos(pool));
    }),
  );

  app.post(
    "/api/pedidos",
    autenticar,
    exigirRol("ADMINISTRADOR", "GERENTE", "VENTAS"),
    asyncHandler(async (req, res) => {
      const pedido = await withTransaction(pool, (client) =>
        crearPedido(client, {
          sku: req.body?.sku ?? req.body?.codigo,
          cantidad: req.body?.cantidad ?? req.body?.qty,
          clienteId: req.body?.cliente_id,
          clienteDocumento: req.body?.cliente_documento,
          usuario: req.usuario,
        }),
      );
      res.status(201).json({ pedido });
    }),
  );

  app.post(
    "/api/pedidos/:id/acciones",
    autenticar,
    exigirRol("ADMINISTRADOR", "GERENTE", "VENTAS"),
    asyncHandler(async (req, res) => {
      if (!idValido(req.params.id)) {
        throw errores.datosInvalidos("Identificador de pedido inválido.");
      }
      const pedido = await withTransaction(pool, (client) =>
        ejecutarAccionPedido(
          client,
          req.params.id,
          req.body?.accion ?? req.body?.action,
          req.body,
          req.usuario,
        ),
      );
      res.json({ pedido });
    }),
  );

  // -------------------------------------------------------------------------
  // Notificaciones (Observer)
  // -------------------------------------------------------------------------
  app.get(
    "/api/notificaciones",
    autenticar,
    exigirRol("GERENTE", "COMPRAS"),
    asyncHandler(async (req, res) => {
      res.json(await listarNotificaciones(pool, req.usuario.rol_codigo));
    }),
  );

  // -------------------------------------------------------------------------
  // Reportes (Proxy)
  // -------------------------------------------------------------------------
  app.get(
    "/api/reportes/ventas",
    autenticar,
    asyncHandler(async (req, res) => {
      const proxy = new ProxyReportes({
        rolesPermitidos: new Set(["GERENTE", "CONTADOR"]),
        cargar: () => leerReporteVentas(pool),
      });
      res.json(await proxy.leer(req.usuario.rol_codigo));
    }),
  );

  // -------------------------------------------------------------------------
  // Configuración y pasarelas
  // -------------------------------------------------------------------------
  app.get(
    "/api/configuracion",
    autenticar,
    asyncHandler(async (_req, res) => {
      const cfg = await obtenerConfiguracion(pool);
      res.json(cfg.serializada);
    }),
  );

  app.put(
    "/api/configuracion",
    autenticar,
    exigirRol("ADMINISTRADOR"),
    asyncHandler(async (req, res) => {
      const cfg = await withTransaction(pool, (client) =>
        actualizarConfiguracion(
          client,
          {
            modo: req.body?.modo ?? req.body?.mode ?? req.body?.estrategia,
            parametro: req.body?.parametro ?? req.body?.parameter,
            pasarelas: req.body?.pasarelas,
          },
          req.usuario.id,
        ),
      );
      res.json(cfg.serializada);
    }),
  );

  app.get(
    "/api/pasarelas",
    autenticar,
    asyncHandler(async (_req, res) => {
      const cfg = await obtenerConfiguracion(pool);
      res.json({ pasarelas: cfg.pasarelas.map((p) => ({
        codigo: p.codigo,
        habilitada: Boolean(p.habilitada),
        modo_pruebas: Boolean(p.modo_pruebas),
      })) });
    }),
  );

  // -------------------------------------------------------------------------
  // 404 y manejador central de errores
  // -------------------------------------------------------------------------
  app.use((_req, _res, next) => {
    next(errores.noEncontrado("Ruta no encontrada."));
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof ApiError) {
      return res.status(error.status).json({
        error: {
          codigo: error.codigo,
          mensaje: error.message,
          ...(error.detalles ? { detalles: error.detalles } : {}),
        },
      });
    }

    if (error.type === "entity.too.large") {
      return res.status(413).json({
        error: { codigo: "CUERPO_DEMASIADO_GRANDE", mensaje: "La solicitud es demasiado grande." },
      });
    }

    if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
      return res.status(400).json({
        error: { codigo: "JSON_INVALIDO", mensaje: "El cuerpo JSON no es válido." },
      });
    }

    const codigos = {
      "23505": ["CONFLICTO_UNICIDAD", "El registro ya existe o entra en conflicto con otro."],
      "23503": ["REFERENCIA_INVALIDA", "El registro referencia datos que no existen."],
      "23514": ["RESTRICCION_INCUMPLIDA", "Los datos no cumplen una regla del negocio."],
      "22P02": ["FORMATO_INVALIDO", "Uno de los valores enviados tiene un formato inválido."],
      "42883": ["FUNCION_AUSENTE", "Falta una función requerida en PostgreSQL (pgcrypto)."],
    };
    if (codigos[error.code]) {
      const [codigo, mensaje] = codigos[error.code];
      return res.status(error.code === "23505" ? 409 : 400).json({
        error: { codigo, mensaje },
      });
    }

    console.error("[api] error no controlado:", error);
    return res.status(500).json({
      error: {
        codigo: "ERROR_INTERNO",
        mensaje: "Ocurrió un error inesperado. Revisa los logs del servidor.",
      },
    });
  });

  return app;
}
