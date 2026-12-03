import { config } from "../config.js";
import { errores } from "../errors.js";
import { accionUI, pasarelaDB } from "../labels.js";
import { aCentimos, aMonto } from "../money.js";
import { adaptadorPara } from "../patterns/adapter.js";
import { ComandoPedido, InvocadorComandos } from "../patterns/command.js";
import { MementoPedido } from "../patterns/memento.js";
import { ObservadorStockBajo } from "../patterns/observer.js";
import { estrategiaDesde } from "../patterns/strategy.js";
import { serializarHistorial, serializarPedido } from "../serializers.js";
import { obtenerConfiguracion } from "./config-service.js";

const observador = new ObservadorStockBajo();

// ---------------------------------------------------------------------------
// Helpers transaccionales
// ---------------------------------------------------------------------------

async function cargarPedidoBloqueado(client, pedidoId) {
  const { rows } = await client.query(
    "SELECT * FROM pedidos WHERE id = $1 FOR UPDATE",
    [pedidoId],
  );
  const pedido = rows[0];
  if (!pedido) throw errores.noEncontrado("Pedido inexistente.");

  const { rows: detalles } = await client.query(
    `SELECT d.*, pr.codigo, pr.nombre AS producto_nombre,
            i.id AS inventario_id, i.stock_actual, i.stock_minimo
       FROM detalle_pedido d
       JOIN productos pr ON pr.id = d.producto_id
       JOIN inventario i ON i.producto_id = pr.id
      WHERE d.pedido_id = $1
      ORDER BY d.id`,
    [pedidoId],
  );
  if (detalles.length === 0) {
    throw errores.conflicto(
      "El pedido no tiene líneas registradas.",
      "PEDIDO_SIN_DETALLE",
    );
  }

  for (const detalle of detalles) {
    await client.query("SELECT 1 FROM inventario WHERE id = $1 FOR UPDATE", [
      detalle.inventario_id,
    ]);
    detalle.stock_actual = Number(detalle.stock_actual);
    detalle.stock_minimo = Number(detalle.stock_minimo);
  }

  return { pedido, detalles };
}

function requerirPendiente(pedido) {
  if (pedido.estado !== "PENDIENTE") {
    throw errores.conflicto(
      "El pedido debe estar pendiente para esta operación.",
      "ESTADO_INVALIDO",
    );
  }
}

async function moverStock(client, { detalle, delta, motivo, pedidoId, usuarioId }) {
  const stockNuevo = detalle.stock_actual + delta;
  if (stockNuevo < 0) {
    throw errores.conflicto(
      `Stock insuficiente para ${detalle.codigo} (disponible: ${detalle.stock_actual}).`,
      "STOCK_INSUFICIENTE",
    );
  }

  await client.query(
    "UPDATE inventario SET stock_actual = $2 WHERE id = $1",
    [detalle.inventario_id, stockNuevo],
  );

  await client.query(
    `INSERT INTO movimientos_inventario
       (producto_id, tipo, cantidad, stock_anterior, stock_nuevo, motivo, pedido_id, usuario_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      detalle.producto_id,
      delta > 0 ? "ENTRADA" : "SALIDA",
      Math.abs(delta),
      detalle.stock_actual,
      stockNuevo,
      motivo,
      pedidoId,
      usuarioId,
    ],
  );

  await observador.notificarSiCruza(client, {
    productoId: detalle.producto_id,
    productoNombre: detalle.producto_nombre,
    stockAnterior: detalle.stock_actual,
    stockNuevo,
    minimoAnterior: detalle.stock_minimo,
    minimoNuevo: detalle.stock_minimo,
  });

  detalle.stock_actual = stockNuevo;
}

async function registrarHistorial(
  client,
  {
    pedidoId,
    usuarioId,
    accion,
    estadoAnterior,
    estadoNuevo,
    snapshotId = null,
    descripcion,
    informacion = {},
  },
) {
  await client.query(
    `INSERT INTO historial_pedidos
       (pedido_id, usuario_id, accion, estado_anterior, estado_nuevo,
        snapshot_id, descripcion, informacion_adicional)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      pedidoId,
      usuarioId,
      accion,
      estadoAnterior,
      estadoNuevo,
      snapshotId,
      descripcion ?? null,
      JSON.stringify(informacion),
    ],
  );
}

async function resolverCliente(client, { clienteId, clienteDocumento }) {
  if (clienteId !== undefined && clienteId !== null && clienteId !== "") {
    const { rows } = await client.query(
      "SELECT id FROM clientes WHERE id = $1 AND activo = true",
      [clienteId],
    );
    if (rows[0]) return rows[0].id;
    throw errores.datosInvalidos("El cliente indicado no existe o está inactivo.");
  }

  const documento = String(
    clienteDocumento ?? config.defaultClienteDocumento,
  ).trim();
  const { rows } = await client.query(
    "SELECT id FROM clientes WHERE numero_documento = $1 AND activo = true",
    [documento],
  );
  if (!rows[0]) {
    throw errores.conflicto(
      `No se encontró el cliente por defecto (${documento}). Ejecuta el seed o configura DEFAULT_CLIENTE_DOCUMENTO.`,
      "CLIENTE_AUSENTE",
    );
  }
  return rows[0].id;
}

async function siguienteNumeroPedido(client) {
  const { rows } = await client.query(
    `SELECT to_char(now(), 'YYYY') AS anio,
            nextval('seq_numero_pedido')::int AS correlativo`,
  );
  return `PED-${rows[0].anio}-${String(rows[0].correlativo).padStart(4, "0")}`;
}

// ---------------------------------------------------------------------------
// Consultas de lectura
// ---------------------------------------------------------------------------

const SQL_PEDIDO = `
  SELECT p.id, p.numero_pedido, p.estado, p.subtotal, p.descuento_porcentaje,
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
           LIMIT 1) AS receipt,
         EXISTS (
           SELECT 1 FROM historial_pedidos h
            WHERE h.pedido_id = p.id
              AND h.snapshot_id IS NOT NULL
              AND h.deshecho = false
         ) AS puede_deshacer
    FROM pedidos p`;

export async function obtenerPedido(db, pedidoId) {
  const { rows } = await db.query(`${SQL_PEDIDO} WHERE p.id = $1`, [pedidoId]);
  if (!rows[0]) throw errores.noEncontrado("Pedido inexistente.");
  return serializarPedido(rows[0]);
}

export async function listarPedidos(db) {
  const { rows } = await db.query(`${SQL_PEDIDO} ORDER BY p.id DESC`);
  const { rows: eventos } = await db.query(
    `SELECT h.id, h.pedido_id, h.accion, h.estado_anterior, h.estado_nuevo,
            to_char(h.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS fecha
       FROM historial_pedidos h
      ORDER BY h.id DESC
      LIMIT 50`,
  );
  return {
    pedidos: rows.map(serializarPedido),
    historial: eventos.map(serializarHistorial),
  };
}

// ---------------------------------------------------------------------------
// Comandos (patrón Command)
// ---------------------------------------------------------------------------

class ComandoProcesar extends ComandoPedido {
  async ejecutar({ client, pedido, detalles, usuario, datos }) {
    requerirPendiente(pedido);

    const codigo = pasarelaDB(datos.pasarela ?? datos.gateway);
    if (!codigo) {
      throw errores.datosInvalidos("Selecciona una pasarela de pago válida.");
    }

    const { rows: pasarelas } = await client.query(
      "SELECT * FROM pasarelas_pago WHERE codigo = $1",
      [codigo],
    );
    const pasarela = pasarelas[0];
    if (!pasarela) {
      throw errores.datosInvalidos("La pasarela seleccionada no existe.");
    }
    if (!pasarela.habilitada) {
      throw errores.conflicto(
        "La pasarela seleccionada está deshabilitada.",
        "PASARELA_DESHABILITADA",
      );
    }

    for (const detalle of detalles) {
      if (detalle.stock_actual < detalle.cantidad) {
        throw errores.conflicto(
          `Stock insuficiente para ${detalle.codigo} (disponible: ${detalle.stock_actual}, solicitado: ${detalle.cantidad}).`,
          "STOCK_INSUFICIENTE",
        );
      }
    }

    const snapshotId = await MementoPedido.capturar(client, {
      pedidoId: pedido.id,
      motivo: "Antes de procesar el pedido",
      usuarioId: usuario.id,
    });

    for (const detalle of detalles) {
      await moverStock(client, {
        detalle,
        delta: -Number(detalle.cantidad),
        motivo: "Salida por procesamiento de pedido",
        pedidoId: pedido.id,
        usuarioId: usuario.id,
      });
    }

    const adaptador = adaptadorPara(codigo);
    const cobro = await adaptador.cobrar({
      pedidoId: pedido.id,
      totalCentimos: aCentimos(pedido.total),
      moneda: pedido.moneda,
    });

    await client.query(
      `INSERT INTO pagos
         (pedido_id, pasarela_pago_id, monto, moneda, estado,
          referencia_externa, codigo_respuesta, mensaje_respuesta,
          datos_respuesta, registrado_por_usuario_id, fecha_pago)
       VALUES ($1,$2,$3,$4,'APROBADO',$5,$6,$7,$8::jsonb,$9, now())`,
      [
        pedido.id,
        pasarela.id,
        pedido.total,
        pedido.moneda,
        cobro.referencia,
        cobro.codigoRespuesta,
        cobro.mensaje,
        JSON.stringify(cobro.datos),
        usuario.id,
      ],
    );

    await client.query(
      `UPDATE pedidos
          SET estado = 'COMPLETADO',
              fecha_procesamiento = now(),
              fecha_cancelacion = NULL
        WHERE id = $1`,
      [pedido.id],
    );

    await registrarHistorial(client, {
      pedidoId: pedido.id,
      usuarioId: usuario.id,
      accion: "PROCESAR",
      estadoAnterior: "PENDIENTE",
      estadoNuevo: "COMPLETADO",
      snapshotId,
      descripcion: `Pago aprobado con ${pasarela.nombre}.`,
      informacion: { pasarela: codigo, referencia: cobro.referencia },
    });
  }
}

class ComandoAplicarDescuento extends ComandoPedido {
  async ejecutar({ client, pedido, usuario, datos }) {
    requerirPendiente(pedido);

    const porcentaje = Number(datos.porcentaje ?? datos.percent);
    if (!Number.isInteger(porcentaje) || porcentaje < 0 || porcentaje > 90) {
      throw errores.datosInvalidos("El descuento debe estar entre 0 y 90%.");
    }

    const snapshotId = await MementoPedido.capturar(client, {
      pedidoId: pedido.id,
      motivo: "Antes de aplicar el descuento",
      usuarioId: usuario.id,
    });

    const subtotalCentimos = aCentimos(pedido.subtotal);
    const descuentoCentimos = Math.round((subtotalCentimos * porcentaje) / 100);
    const totalCentimos = subtotalCentimos - descuentoCentimos;

    await client.query(
      `UPDATE pedidos
          SET descuento_porcentaje = $2,
              descuento_monto = $3,
              total = $4
        WHERE id = $1`,
      [
        pedido.id,
        porcentaje,
        aMonto(descuentoCentimos),
        aMonto(totalCentimos),
      ],
    );

    await registrarHistorial(client, {
      pedidoId: pedido.id,
      usuarioId: usuario.id,
      accion: "APLICAR_DESCUENTO",
      estadoAnterior: pedido.estado,
      estadoNuevo: pedido.estado,
      snapshotId,
      descripcion: `Descuento de ${porcentaje}% aplicado.`,
      informacion: {
        porcentaje,
        descuento_monto: aMonto(descuentoCentimos),
        total: aMonto(totalCentimos),
      },
    });
  }
}

class ComandoCancelar extends ComandoPedido {
  async ejecutar({ client, pedido, usuario }) {
    requerirPendiente(pedido);

    const snapshotId = await MementoPedido.capturar(client, {
      pedidoId: pedido.id,
      motivo: "Antes de cancelar el pedido",
      usuarioId: usuario.id,
    });

    await client.query(
      `UPDATE pedidos
          SET estado = 'CANCELADO',
              fecha_cancelacion = now(),
              fecha_procesamiento = NULL
        WHERE id = $1`,
      [pedido.id],
    );

    await registrarHistorial(client, {
      pedidoId: pedido.id,
      usuarioId: usuario.id,
      accion: "CANCELAR",
      estadoAnterior: "PENDIENTE",
      estadoNuevo: "CANCELADO",
      snapshotId,
      descripcion: "Pedido cancelado por el usuario.",
    });
  }
}

class ComandoDeshacer extends ComandoPedido {
  async ejecutar({ client, pedido, detalles, usuario }) {
    const { rows } = await client.query(
      `SELECT * FROM historial_pedidos
        WHERE pedido_id = $1
          AND snapshot_id IS NOT NULL
          AND deshecho = false
        ORDER BY id DESC
        LIMIT 1
        FOR UPDATE`,
      [pedido.id],
    );
    const historial = rows[0];
    if (!historial) {
      throw errores.conflicto(
        "El pedido ya está en su estado inicial.",
        "NADA_QUE_DESHACER",
      );
    }

    const snapshot = await MementoPedido.obtener(client, historial.snapshot_id);
    const estadoAnterior = pedido.estado;

    if (pedido.estado === "COMPLETADO" && snapshot.estado !== "COMPLETADO") {
      for (const detalle of detalles) {
        await moverStock(client, {
          detalle,
          delta: Number(detalle.cantidad),
          motivo: "Reversión de procesamiento de pedido",
          pedidoId: pedido.id,
          usuarioId: usuario.id,
        });
      }
      await client.query(
        `UPDATE pagos
            SET estado = 'REEMBOLSADO',
                datos_respuesta = datos_respuesta || $2::jsonb
          WHERE pedido_id = $1
            AND estado = 'APROBADO'`,
        [pedido.id, JSON.stringify({ reembolsado: true })],
      );
    }

    const fechaProcesamiento =
      snapshot.estado === "COMPLETADO" ? pedido.fecha_procesamiento : null;
    const fechaCancelacion =
      snapshot.estado === "CANCELADO"
        ? pedido.fecha_cancelacion ?? new Date()
        : null;

    await client.query(
      `UPDATE pedidos
          SET estado = $2,
              subtotal = $3,
              descuento_porcentaje = $4,
              descuento_monto = $5,
              total = $6,
              fecha_procesamiento = $7,
              fecha_cancelacion = $8
        WHERE id = $1`,
      [
        pedido.id,
        snapshot.estado,
        snapshot.subtotal,
        snapshot.descuento_porcentaje,
        snapshot.descuento_monto,
        snapshot.total,
        fechaProcesamiento,
        fechaCancelacion,
      ],
    );

    await client.query("UPDATE historial_pedidos SET deshecho = true WHERE id = $1", [
      historial.id,
    ]);

    await registrarHistorial(client, {
      pedidoId: pedido.id,
      usuarioId: usuario.id,
      accion: "RESTAURAR",
      estadoAnterior,
      estadoNuevo: snapshot.estado,
      descripcion: `Se deshizo la acción ${accionUI(historial.accion)}.`,
      informacion: {
        accion_revertida: historial.accion,
        historial_id: historial.id,
      },
    });
  }
}

const COMANDOS = {
  PROCESAR: ComandoProcesar,
  APLICAR_DESCUENTO: ComandoAplicarDescuento,
  CANCELAR: ComandoCancelar,
  DESHACER: ComandoDeshacer,
};

const invocador = new InvocadorComandos(COMANDOS);

function normalizarAccion(accion) {
  const clave = String(accion ?? "").trim().toUpperCase();
  const equivalencias = {
    PROCESAR: "PROCESAR",
    DESCONTAR: "APLICAR_DESCUENTO",
    APLICAR_DESCUENTO: "APLICAR_DESCUENTO",
    CANCELAR: "CANCELAR",
    DESHACER: "DESHACER",
    RESTAURAR: "DESHACER",
  };
  return equivalencias[clave] ?? null;
}

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

export async function crearPedido(
  client,
  { sku, cantidad, clienteId, clienteDocumento, usuario },
) {
  const codigo = String(sku ?? "").trim().toUpperCase();
  const unidades = Number(cantidad);
  if (!codigo) throw errores.datosInvalidos("El producto es obligatorio.");
  if (!Number.isInteger(unidades) || unidades < 1 || unidades > 1_000_000) {
    throw errores.datosInvalidos("La cantidad debe ser un entero mayor que cero.");
  }

  const { rows: productos } = await client.query(
    `SELECT p.*, i.id AS inventario_id
       FROM productos p
       JOIN inventario i ON i.producto_id = p.id
      WHERE p.codigo = $1 AND p.estado = 'ACTIVO'`,
    [codigo],
  );
  const producto = productos[0];
  if (!producto) throw errores.noEncontrado("Producto inexistente o inactivo.");

  const { rows: inventarios } = await client.query(
    "SELECT stock_actual, stock_minimo FROM inventario WHERE id = $1 FOR UPDATE",
    [producto.inventario_id],
  );
  const inventario = inventarios[0];
  if (!inventario) throw errores.noEncontrado("Inventario inexistente.");
  if (Number(inventario.stock_actual) < unidades) {
    throw errores.conflicto(
      "Cantidad fuera del stock disponible.",
      "STOCK_INSUFICIENTE",
    );
  }

  const cfg = await obtenerConfiguracion(client);
  const estrategia = estrategiaDesde(cfg.estrategia.tipo, cfg.estrategia.configuracion);
  const precioUnitarioCentimos = estrategia.cotizar(
    aCentimos(producto.precio_base),
  );
  const subtotalCentimos = precioUnitarioCentimos * unidades;

  const cliente = await resolverCliente(client, { clienteId, clienteDocumento });
  const numero = await siguienteNumeroPedido(client);

  const { rows: pedidos } = await client.query(
    `INSERT INTO pedidos
       (numero_pedido, cliente_id, usuario_id, estado, subtotal,
        descuento_porcentaje, descuento_monto, total, moneda, observaciones)
     VALUES ($1, $2, $3, 'PENDIENTE', $4, 0, 0, $4, 'PEN', $5)
     RETURNING id`,
    [
      numero,
      cliente,
      usuario.id,
      aMonto(subtotalCentimos),
      `Pedido creado desde el panel web (${codigo}).`,
    ],
  );
  const pedidoId = pedidos[0].id;

  await client.query(
    `INSERT INTO detalle_pedido
       (pedido_id, producto_id, cantidad, precio_unitario, descuento_linea, subtotal)
     VALUES ($1, $2, $3, $4, 0, $5)`,
    [
      pedidoId,
      producto.id,
      unidades,
      aMonto(precioUnitarioCentimos),
      aMonto(subtotalCentimos),
    ],
  );

  await registrarHistorial(client, {
    pedidoId,
    usuarioId: usuario.id,
    accion: "CREAR",
    estadoAnterior: null,
    estadoNuevo: "PENDIENTE",
    descripcion: `Pedido ${numero} creado.`,
    informacion: {
      sku: codigo,
      cantidad: unidades,
      precio_unitario: aMonto(precioUnitarioCentimos),
      estrategia: cfg.estrategia.tipo,
      parametro: cfg.estrategia.parametro,
    },
  });

  return obtenerPedido(client, pedidoId);
}

export async function ejecutarAccionPedido(
  client,
  pedidoId,
  accion,
  datos,
  usuario,
) {
  const nombre = normalizarAccion(accion);
  if (!nombre) {
    throw errores.datosInvalidos(`Acción desconocida: ${accion}.`);
  }

  const { pedido, detalles } = await cargarPedidoBloqueado(client, pedidoId);
  await invocador.ejecutar(nombre, {
    client,
    pedido,
    detalles,
    usuario,
    datos: datos ?? {},
  });

  return obtenerPedido(client, pedidoId);
}
