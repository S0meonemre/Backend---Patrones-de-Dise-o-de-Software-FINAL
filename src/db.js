import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

export function createPool(databaseUrl = config.databaseUrl) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  // Sin este manejador, un corte de la conexión inactiva (por ejemplo al
  // detener PGlite o reiniciar PostgreSQL) termina el proceso de la API.
  pool.on("error", (error) => {
    console.error("[db] error en una conexión inactiva:", error.message);
  });

  return pool;
}

/**
 * Ejecuta fn dentro de una transacción. Si fn lanza, se hace ROLLBACK.
 * Las operaciones de pedidos e inventario siempre pasan por aquí para que
 * stock, pagos, historial y snapshots queden consistentes.
 */
export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const resultado = await fn(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Si la conexión ya se perdió, el error original es el relevante.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Bloquea una fila de pedido para serializar acciones concurrentes. */
export async function pedidoParaActualizar(client, pedidoId) {
  const { rows } = await client.query(
    "SELECT * FROM pedidos WHERE id = $1 FOR UPDATE",
    [pedidoId],
  );
  return rows[0] ?? null;
}
