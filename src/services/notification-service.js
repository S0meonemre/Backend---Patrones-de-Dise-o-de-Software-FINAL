import { serializarNotificacion } from "../serializers.js";

/**
 * Bandeja de notificaciones de un rol. Para stock bajo, el Observer inserta
 * una fila por cada usuario GERENTE/COMPRAS; aquí se agrupan por rol para que
 * la bandeja del frontend muestre el mismo mensaje una sola vez.
 */
export async function listarNotificaciones(db, rolCodigo) {
  const { rows } = await db.query(
    `SELECT DISTINCT ON (n.mensaje)
            n.id, n.tipo, n.mensaje, n.leida,
            to_char(n.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS fecha,
            pr.codigo, pr.nombre AS producto
       FROM notificaciones n
       JOIN usuarios u ON u.id = n.usuario_id
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN productos pr ON pr.id = n.producto_id
      WHERE r.nombre = $1
        AND u.activo = true
      ORDER BY n.mensaje, n.id DESC
      LIMIT 50`,
    [rolCodigo],
  );

  const notificaciones = rows
    .map(serializarNotificacion)
    .sort((a, b) => b.id - a.id);

  return { notificaciones };
}
