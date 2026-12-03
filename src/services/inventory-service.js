import { errores } from "../errors.js";
import { aCentimos } from "../money.js";
import { ObservadorStockBajo } from "../patterns/observer.js";
import { serializarProducto } from "../serializers.js";
import { obtenerConfiguracion } from "./config-service.js";
import { obtenerProductoPorCodigo } from "./catalog-service.js";

const observador = new ObservadorStockBajo();

function validarEntero(valor, nombre) {
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 0 || numero > 1_000_000) {
    throw errores.datosInvalidos(
      `${nombre} debe ser un entero entre 0 y 1 000 000.`,
    );
  }
  return numero;
}

/**
 * Fija stock y mínimo de un producto. Genera un movimiento append-only y
 * dispara el Observer si el stock cruza por debajo del mínimo.
 */
export async function actualizarInventario(
  client,
  { sku, stock, minimo, usuario },
) {
  const codigo = String(sku ?? "").trim().toUpperCase();
  if (!codigo) throw errores.datosInvalidos("El código del producto es obligatorio.");
  const stockNuevo = validarEntero(stock, "El stock");
  const minimoNuevo = validarEntero(minimo, "El mínimo");

  const producto = await obtenerProductoPorCodigo(client, codigo);
  const { rows } = await client.query(
    "SELECT stock_actual, stock_minimo FROM inventario WHERE id = $1 FOR UPDATE",
    [producto.inventario_id],
  );
  if (!rows[0]) throw errores.noEncontrado("Inventario inexistente.");

  const stockAnterior = Number(rows[0].stock_actual);
  const minimoAnterior = Number(rows[0].stock_minimo);

  await client.query(
    "UPDATE inventario SET stock_actual = $2, stock_minimo = $3 WHERE id = $1",
    [producto.inventario_id, stockNuevo, minimoNuevo],
  );

  const diferencia = stockNuevo - stockAnterior;
  if (diferencia !== 0) {
    await client.query(
      `INSERT INTO movimientos_inventario
         (producto_id, tipo, cantidad, stock_anterior, stock_nuevo, motivo, usuario_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        producto.producto_id,
        diferencia > 0 ? "ENTRADA" : "SALIDA",
        Math.abs(diferencia),
        stockAnterior,
        stockNuevo,
        "Ajuste manual de inventario",
        usuario.id,
      ],
    );
  }

  await observador.notificarSiCruza(client, {
    productoId: producto.producto_id,
    productoNombre: producto.nombre,
    stockAnterior,
    stockNuevo,
    minimoAnterior,
    minimoNuevo,
  });

  const actualizado = await obtenerProductoPorCodigo(client, codigo);
  const cfg = await obtenerConfiguracion(client);
  return serializarProducto(
    actualizado,
    cfg.estrategia.cotizar(aCentimos(actualizado.precio_base)),
  );
}
