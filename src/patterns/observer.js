/**
 * Patrón Observer: cuando el stock cruza por debajo del mínimo se insertan
 * notificaciones para todos los usuarios activos con rol GERENTE o COMPRAS.
 * La base de datos es el canal de persistencia; el backend es el sujeto.
 */
export class ObservadorStockBajo {
  async notificarSiCruza(
    client,
    { productoId, productoNombre, stockAnterior, stockNuevo, minimoAnterior, minimoNuevo },
  ) {
    const cruzoHaciaAbajo =
      stockNuevo < minimoNuevo && !(stockAnterior < minimoAnterior);
    if (!cruzoHaciaAbajo) return 0;

    const mensaje = `${productoNombre}: quedan ${stockNuevo} unidades (mínimo ${minimoNuevo}).`;
    const { rowCount } = await client.query(
      `INSERT INTO notificaciones (usuario_id, producto_id, tipo, mensaje)
       SELECT u.id, $1, 'STOCK_BAJO', $2
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       WHERE u.activo = true
         AND r.nombre IN ('GERENTE', 'COMPRAS')`,
      [productoId, mensaje],
    );
    return rowCount;
  }
}
