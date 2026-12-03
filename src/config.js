import process from "node:process";

/**
 * Configuración de la API. Todo se puede sobreescribir con variables de
 * entorno para no dejar credenciales fijas en el código.
 */
export const config = {
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8001),

  // La contraseña del rol de aplicación vive en 00_crear_base.sql.
  // En un entorno real debe cambiarse y entregarse por variable de entorno.
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgresql://techsolutions_app:CambiarClaveLocal_2026%21@127.0.0.1:5432/techsolutions_db",

  // Cliente que se usa cuando el formulario del frontend no envía uno.
  // Corresponde a María Fernanda Rojas en el seed.
  defaultClienteDocumento: process.env.DEFAULT_CLIENTE_DOCUMENTO ?? "45678912",

  // Duración de la sesión opaca emitida por la API.
  sessionHours: Number(process.env.SESSION_HOURS ?? 8),

  // Tamaño de página del catálogo (el frontend usa 6 tarjetas por página).
  catalogPageSize: Number(process.env.CATALOG_PAGE_SIZE ?? 6),

  // Orígenes permitidos si en el futuro el frontend llama a la API desde el
  // navegador. Por defecto vacío: el frontend actual llama desde el servidor.
  corsOrigin: process.env.CORS_ORIGIN ?? "",
};
