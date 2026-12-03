import { errores } from "../errors.js";

/**
 * Patrón Memento: captura el estado del pedido antes de una acción para poder
 * restaurarlo después con el comando Deshacer.
 */
export class MementoPedido {
  static async capturar(client, { pedidoId, motivo, usuarioId }) {
    const { rows } = await client.query(
      `INSERT INTO snapshots_pedidos (
         pedido_id, estado, subtotal, descuento_porcentaje, descuento_monto,
         total, detalles, motivo, generado_por_usuario_id
       )
       SELECT
         p.id, p.estado, p.subtotal, p.descuento_porcentaje, p.descuento_monto,
         p.total,
         coalesce(
           (SELECT jsonb_agg(
                     jsonb_build_object(
                       'producto_id', d.producto_id,
                       'codigo', pr.codigo,
                       'cantidad', d.cantidad,
                       'precio_unitario', d.precio_unitario,
                       'descuento_linea', d.descuento_linea,
                       'subtotal', d.subtotal
                     ) ORDER BY d.id)
              FROM detalle_pedido d
              JOIN productos pr ON pr.id = d.producto_id
             WHERE d.pedido_id = p.id),
           '[]'::jsonb
         ),
         $2, $3
       FROM pedidos p
       WHERE p.id = $1
       RETURNING id`,
      [pedidoId, motivo, usuarioId],
    );
    if (!rows[0]) throw errores.noEncontrado("Pedido inexistente.");
    return rows[0].id;
  }

  static async obtener(client, snapshotId) {
    const { rows } = await client.query(
      "SELECT * FROM snapshots_pedidos WHERE id = $1",
      [snapshotId],
    );
    if (!rows[0]) throw errores.conflicto("El snapshot ya no existe.", "SNAPSHOT_INEXISTENTE");
    return rows[0];
  }
}
