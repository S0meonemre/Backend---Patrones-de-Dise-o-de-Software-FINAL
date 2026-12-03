#!/usr/bin/env node
/**
 * Carga el esquema, los datos de prueba y la migración de integración usando
 * el cliente `pg`, sin depender de `psql`.
 *
 * Uso:
 *   DATABASE_URL=postgresql://... node scripts/setup-db.js
 *   DATABASE_URL=postgresql://... node scripts/setup-db.js --recreate
 *
 * --recreate elimina el esquema public y lo vuelve a crear. Úsalo solo en
 * entornos de demostración.
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { config } from "../src/config.js";

const { Client } = pg;
const aqui = dirname(fileURLToPath(import.meta.url));
const carpetaSql = join(aqui, "..", "..", "TechSolutions- database");
const recrear = process.argv.includes("--recreate");

function limpiarPsql(sql) {
  return sql
    .split(/\r?\n/)
    .filter((linea) => !linea.trimStart().startsWith("\\"))
    .join("\n");
}

async function leer(nombre) {
  return limpiarPsql(await readFile(join(carpetaSql, nombre), "utf8"));
}

async function main() {
  const client = new Client({ connectionString: config.databaseUrl });
  await client.connect();

  try {
    if (recrear) {
      console.log("Recreando el esquema public...");
      await client.query("DROP SCHEMA IF EXISTS public CASCADE");
      await client.query("CREATE SCHEMA public");
    }

    const { rows: existentes } = await client.query(
      `SELECT to_regclass('public.roles') AS roles`,
    );

    if (!existentes[0].roles) {
      console.log("Cargando 01_esquema.sql...");
      await client.query(await leer("01_esquema.sql"));
    } else {
      console.log("El esquema ya existe; se omite 01_esquema.sql.");
    }

    console.log("Cargando 02_datos_prueba.sql...");
    await client.query(await leer("02_datos_prueba.sql"));

    console.log("Cargando 04_integracion_api.sql...");
    await client.query(await leer("04_integracion_api.sql"));

    const { rows } = await client.query(
      `SELECT
         (SELECT count(*) FROM usuarios)::int AS usuarios,
         (SELECT count(*) FROM productos)::int AS productos,
         (SELECT count(*) FROM pedidos)::int AS pedidos,
         (SELECT count(*) FROM sesiones)::int AS sesiones`,
    );
    console.log("Base lista:", rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("No se pudo preparar la base:", error.message);
  process.exitCode = 1;
});
