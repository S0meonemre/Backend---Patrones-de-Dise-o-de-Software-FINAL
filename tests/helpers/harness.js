/**
 * Arnés de pruebas: levanta un PostgreSQL compatible (PGlite) escuchando en
 * TCP, carga el esquema y los datos de prueba, y publica la API Express en un
 * puerto efímero. Así las pruebas ejercitan el mismo código que producción sin
 * exigir una instalación local de PostgreSQL.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";

import { createApp } from "../../src/app.js";
import { createPool } from "../../src/db.js";

const { Client } = pg;
const aqui = dirname(fileURLToPath(import.meta.url));
const carpetaSql = join(aqui, "..", "..", "..", "TechSolutions- database");
const archivos = ["01_esquema.sql", "02_datos_prueba.sql", "04_integracion_api.sql"];

const limpiarPsql = (sql) =>
  sql
    .split(/\r?\n/)
    .filter((linea) => !linea.trimStart().startsWith("\\"))
    .join("\n");

async function puertoLibre() {
  return new Promise((resolve, reject) => {
    const servidor = createServer();
    servidor.once("error", reject);
    servidor.listen(0, "127.0.0.1", () => {
      const { port } = servidor.address();
      servidor.close(() => resolve(port));
    });
  });
}

async function cargarBase() {
  const db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.waitReady;
  for (const archivo of archivos) {
    const sql = limpiarPsql(await readFile(join(carpetaSql, archivo), "utf8"));
    await db.exec(sql);
  }
  return db;
}

export async function iniciarEntorno() {
  const db = await cargarBase();
  const puertoPg = await puertoLibre();
  const socket = new PGLiteSocketServer({
    db,
    host: "127.0.0.1",
    port: puertoPg,
    maxConnections: 8,
  });
  await socket.start();

  const pool = createPool(
    `postgresql://postgres@127.0.0.1:${puertoPg}/postgres`,
  );

  const app = createApp({ pool });
  const servidor = await new Promise((resolve) => {
    const http = app.listen(0, "127.0.0.1", () => resolve(http));
  });
  const baseUrl = `http://127.0.0.1:${servidor.address().port}/api`;

  async function pedir(method, ruta, { token, body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const respuesta = await fetch(`${baseUrl}${ruta}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const texto = await respuesta.text();
    let datos = null;
    if (texto) {
      try {
        datos = JSON.parse(texto);
      } catch {
        datos = texto;
      }
    }
    return { status: respuesta.status, body: datos };
  }

  async function login(usuario, password = "Demo2026!") {
    const respuesta = await pedir("POST", "/auth/login", {
      body: { usuario, password },
    });
    return respuesta;
  }

  async function tokenDe(usuario) {
    const respuesta = await login(usuario);
    if (respuesta.status !== 200) {
      throw new Error(`No se pudo autenticar ${usuario}: ${respuesta.status}`);
    }
    return respuesta.body.token;
  }

  async function cerrar() {
    await new Promise((resolve) => servidor.close(resolve));
    try {
      await pool.end();
    } catch {
      // La conexión puede haberse cerrado junto con PGlite.
    }
    await socket.stop();
    await db.close();
  }

  return { db, pool, socket, baseUrl, pedir, login, tokenDe, cerrar };
}

/** Cliente `pg` directo para verificar efectos persistidos en la base. */
export async function conectarDirecto(puertoPg) {
  const client = new Client({
    connectionString: `postgresql://postgres@127.0.0.1:${puertoPg}/postgres`,
  });
  await client.connect();
  return client;
}
