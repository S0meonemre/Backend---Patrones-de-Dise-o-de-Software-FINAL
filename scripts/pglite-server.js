#!/usr/bin/env node
/**
 * Servidor PostgreSQL embebido (PGlite) para probar la integración sin
 * instalar PostgreSQL. No reemplaza a PostgreSQL en producción: sirve para
 * demos y para ejecutar las pruebas automáticas.
 *
 * Uso:
 *   npm run demo:db
 *   PGLITE_PORT=55432 npm run demo:db
 *
 * Luego, en otra terminal:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:55432/postgres npm start
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const aqui = dirname(fileURLToPath(import.meta.url));
const carpetaSql = join(aqui, "..", "..", "TechSolutions- database");
const puerto = Number(process.env.PGLITE_PORT ?? 55432);
const dataDir = process.env.PGLITE_DIR;

const limpiarPsql = (sql) =>
  sql
    .split(/\r?\n/)
    .filter((linea) => !linea.trimStart().startsWith("\\"))
    .join("\n");

async function cargarSql(db, nombre) {
  const sql = limpiarPsql(await readFile(join(carpetaSql, nombre), "utf8"));
  await db.exec(sql);
}

async function main() {
  const db = dataDir
    ? new PGlite(dataDir, { extensions: { pgcrypto, pg_trgm } })
    : new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.waitReady;

  const { rows } = await db.query(
    `SELECT to_regclass('public.roles') IS NOT NULL AS existe`,
  );
  if (!rows[0].existe) {
    console.log("Inicializando base de demostración...");
    await cargarSql(db, "01_esquema.sql");
    await cargarSql(db, "02_datos_prueba.sql");
    await cargarSql(db, "04_integracion_api.sql");
  }

  const server = new PGLiteSocketServer({
    db,
    host: "127.0.0.1",
    port: puerto,
    maxConnections: 10,
  });
  await server.start();

  console.log(`PGlite escuchando en ${server.getServerConn()}`);
  console.log(
    `DATABASE_URL=postgresql://postgres@127.0.0.1:${puerto}/postgres`,
  );
  console.log("Ctrl+C para detener.");

  const cerrar = async () => {
    await server.stop();
    await db.close();
    process.exit(0);
  };
  process.on("SIGINT", cerrar);
  process.on("SIGTERM", cerrar);
}

main().catch((error) => {
  console.error("No se pudo iniciar PGlite:", error);
  process.exit(1);
});
