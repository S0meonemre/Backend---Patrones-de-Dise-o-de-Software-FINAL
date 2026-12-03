import { aCentimos } from "./money.js";
import { accionUI, estadoUI, modoUI, pasarelaUI, rolUI } from "./labels.js";

export function serializarUsuario(fila) {
  return {
    id: Number(fila.id),
    username: fila.username,
    nombre: fila.nombre_completo,
    rol: rolUI(fila.rol),
    rol_codigo: fila.rol,
  };
}

export function serializarProducto(fila, precioCotizadoCentimos) {
  return {
    id: Number(fila.producto_id ?? fila.id),
    sku: fila.codigo,
    name: fila.nombre,
    nombre: fila.nombre,
    descripcion: fila.descripcion ?? "",
    categoria: fila.categoria ?? "",
    price: aCentimos(fila.precio_base),
    price_quoted: precioCotizadoCentimos ?? aCentimos(fila.precio_base),
    stock: Number(fila.stock_actual),
    minimum: Number(fila.stock_minimo),
    stock_bajo: Boolean(fila.stock_bajo ?? Number(fila.stock_actual) < Number(fila.stock_minimo)),
    estado: fila.estado ?? "ACTIVO",
  };
}

export function serializarPedido(fila) {
  return {
    id: Number(fila.id),
    numero: fila.numero_pedido,
    sku: fila.sku ?? "",
    name: fila.producto ?? fila.nombre ?? "",
    qty: Number(fila.qty ?? fila.unidades ?? 0),
    unit: aCentimos(fila.unit ?? fila.precio_unitario ?? 0),
    subtotal: aCentimos(fila.subtotal),
    discount: Number(fila.descuento_porcentaje ?? 0),
    descuento_porcentaje: Number(fila.descuento_porcentaje ?? 0),
    descuento_monto: aCentimos(fila.descuento_monto),
    total: aCentimos(fila.total),
    status: estadoUI(fila.estado),
    estado: fila.estado,
    moneda: fila.moneda,
    receipt: fila.receipt ?? "",
    puede_deshacer: Boolean(fila.puede_deshacer),
    fecha: fila.fecha_pedido ?? null,
  };
}

export function serializarHistorial(fila) {
  return {
    id: Number(fila.id),
    order_id: Number(fila.pedido_id),
    pedido_id: Number(fila.pedido_id),
    action: accionUI(fila.accion),
    accion: accionUI(fila.accion),
    at: fila.fecha,
    fecha: fila.fecha,
    estado_anterior: fila.estado_anterior ? estadoUI(fila.estado_anterior) : null,
    estado_nuevo: fila.estado_nuevo ? estadoUI(fila.estado_nuevo) : null,
  };
}

export function serializarNotificacion(fila) {
  return {
    id: Number(fila.id),
    tipo: fila.tipo,
    mensaje: fila.mensaje,
    sku: fila.codigo ?? null,
    producto: fila.producto ?? null,
    leida: Boolean(fila.leida),
    fecha: fila.fecha,
  };
}

export function serializarPasarela(fila) {
  return {
    codigo: fila.codigo,
    nombre: pasarelaUI(fila.codigo),
    habilitada: Boolean(fila.habilitada),
    modo_pruebas: Boolean(fila.modo_pruebas),
  };
}

export function serializarConfiguracion({ fila, estrategia, pasarelas }) {
  return {
    empresa: fila.nombre_empresa,
    moneda: fila.moneda,
    precio: {
      modo: modoUI(estrategia.tipo),
      tipo: estrategia.tipo,
      parametro: estrategia.parametro,
    },
    pasarelas: Object.fromEntries(
      pasarelas.map((p) => [pasarelaUI(p.codigo), Boolean(p.habilitada)]),
    ),
    pasarelas_detalle: pasarelas.map(serializarPasarela),
  };
}
