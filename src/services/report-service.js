import { aCentimos } from "../money.js";
import { serializarPedido } from "../serializers.js";

/**
 * Reporte financiero a nivel de pedido. Solo se invoca desde el Proxy de
 * reportes, que ya validó el rol GERENTE/CONTADOR.
 */
export async function leerReporteVentas(db) {
  const { rows } = await db.query(
    `SELECT p.id, p.numero_pedido, p.estado, p.subtotal, p.descuento_porcentaje,
            p.descuento_monto, p.total, p.moneda,
            to_char(p.fecha_pedido, 'YYYY-MM-DD') AS fecha,
            (SELECT coalesce(sum(d.cantidad), 0)
               FROM detalle_pedido d WHERE d.pedido_id = p.id)::int AS qty,
            (SELECT string_agg(pr.codigo, ', ' ORDER BY d.id)
               FROM detalle_pedido d
               JOIN productos pr ON pr.id = d.producto_id
              WHERE d.pedido_id = p.id) AS sku,
            (SELECT string_agg(pr.nombre, ', ' ORDER BY d.id)
               FROM detalle_pedido d
               JOIN productos pr ON pr.id = d.producto_id
              WHERE d.pedido_id = p.id) AS producto,
            (SELECT min(d.precio_unitario)
               FROM detalle_pedido d WHERE d.pedido_id = p.id) AS unit,
            (SELECT pa.referencia_externa
               FROM pagos pa
              WHERE pa.pedido_id = p.id AND pa.estado = 'APROBADO'
              LIMIT 1) AS receipt
       FROM pedidos p
      WHERE p.estado = 'COMPLETADO'
      ORDER BY p.id DESC`,
  );

  const pedidos = rows.map(serializarPedido);
  const totalCentimos = pedidos.reduce((suma, pedido) => suma + pedido.total, 0);
  return {
    pedidos,
    total: totalCentimos,
    total_texto: (totalCentimos / 100).toFixed(2),
    cantidad: pedidos.length,
    moneda: rows[0]?.moneda ?? "PEN",
  };
}

export { aCentimos };
