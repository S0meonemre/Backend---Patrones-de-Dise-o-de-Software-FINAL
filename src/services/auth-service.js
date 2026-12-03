import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { errores } from "../errors.js";
import { serializarUsuario } from "../serializers.js";
import { config } from "../config.js";

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

/**
 * Autenticación con contraseñas bcrypt verificadas por pgcrypto.
 * El token que recibe el navegador es opaco y aleatorio; en la base solo se
 * guarda su SHA-256, de modo que una filtración de la tabla no permite usarlo.
 */
export async function iniciarSesion(pool, usuario, password) {
  if (typeof usuario !== "string" || typeof password !== "string" || !usuario || !password) {
    throw errores.datosInvalidos("Usuario y contraseña son obligatorios.");
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.nombre_completo, u.password_hash,
            r.nombre AS rol,
            (u.password_hash = crypt($2, u.password_hash)) AS valido
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
      WHERE u.username = lower($1)
        AND u.activo = true`,
    [usuario.trim(), password],
  );

  const fila = rows[0];
  if (!fila || !fila.valido) {
    throw errores.noAutorizado("Usuario o contraseña incorrectos.");
  }

  await pool.query("DELETE FROM sesiones WHERE expira_en <= now()");

  const token = randomBytes(32).toString("base64url");
  await pool.query(
    `INSERT INTO sesiones (token_hash, usuario_id, expira_en)
     VALUES ($1, $2, now() + make_interval(hours => $3))`,
    [hashToken(token), fila.id, config.sessionHours],
  );
  await pool.query("UPDATE usuarios SET ultimo_acceso = now() WHERE id = $1", [fila.id]);

  return { token, usuario: serializarUsuario(fila) };
}

export async function resolverSesion(pool, token) {
  if (!token || typeof token !== "string") return null;
  const hash = hashToken(token);
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.nombre_completo, r.nombre AS rol, s.token_hash
       FROM sesiones s
       JOIN usuarios u ON u.id = s.usuario_id
       JOIN roles r ON r.id = u.rol_id
      WHERE s.token_hash = $1
        AND s.expira_en > now()
        AND u.activo = true`,
    [hash],
  );
  if (!rows[0]) return null;
  return { usuario: serializarUsuario(rows[0]), tokenHash: rows[0].token_hash };
}

export async function cerrarSesion(pool, token) {
  if (!token) return;
  await pool.query("DELETE FROM sesiones WHERE token_hash = $1", [hashToken(token)]);
}

/** Comparación en tiempo constante para usos futuros (p. ej. webhooks). */
export function iguales(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
