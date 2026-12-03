import { errores } from "../errors.js";
import { modoDB, pasarelaDB } from "../labels.js";
import { serializarConfiguracion } from "../serializers.js";
import {
  configuracionPara,
  estrategiaDesde,
  parametroDesdeConfiguracion,
} from "../patterns/strategy.js";

/**
 * Estado vigente de la configuración global. Devuelve tanto las filas crudas
 * como la estrategia ya construida (patrón Strategy) y la versión serializada.
 */
export async function obtenerConfiguracion(db) {
  const { rows } = await db.query(
    `SELECT cs.*, e.nombre AS estrategia_nombre, e.tipo, e.configuracion
       FROM configuracion_sistema cs
       JOIN estrategias_precio e ON e.id = cs.estrategia_precio_id
      WHERE cs.id = 1`,
  );
  if (!rows[0]) {
    throw errores.conflicto(
      "La configuración del sistema no está inicializada.",
      "CONFIGURACION_AUSENTE",
    );
  }

  const fila = rows[0];
  const parametro = parametroDesdeConfiguracion(fila.tipo, fila.configuracion);
  const estrategia = {
    tipo: fila.tipo,
    nombre: fila.estrategia_nombre,
    configuracion: fila.configuracion ?? {},
    parametro,
    cotizar: (baseCentimos) =>
      estrategiaDesde(fila.tipo, fila.configuracion).cotizar(baseCentimos),
  };

  const { rows: pasarelas } = await db.query(
    "SELECT codigo, habilitada, modo_pruebas FROM pasarelas_pago ORDER BY id",
  );

  return {
    fila,
    estrategia,
    pasarelas,
    serializada: serializarConfiguracion({ fila, estrategia, pasarelas }),
  };
}

/**
 * Cambia la estrategia vigente, su parámetro y el estado de las pasarelas.
 * Se ejecuta dentro de la transacción que abre la ruta.
 */
export async function actualizarConfiguracion(
  client,
  { modo, parametro, pasarelas },
  usuarioId,
) {
  const tipo = modoDB(modo);
  if (!tipo) {
        throw errores.datosInvalidos(
      `Estrategia de precio desconocida: ${modo}.`,
    );
  }

  let valor = Number(parametro ?? 0);
  if (!Number.isInteger(valor)) {
    throw errores.datosInvalidos("El ajuste porcentual debe ser un número entero.");
  }
  if (tipo === "ESTANDAR") valor = 0;
  if (tipo === "DESCUENTO_PORCENTUAL" && (valor < 0 || valor > 90)) {
    throw errores.datosInvalidos("El descuento debe estar entre 0 y 90%.");
  }
  if (tipo === "DINAMICO" && (valor < -90 || valor > 90)) {
    throw errores.datosInvalidos(
      "El ajuste dinámico debe estar entre -90 y 90%.",
    );
  }

  const { rows: estrategias } = await client.query(
    `SELECT id FROM estrategias_precio
      WHERE tipo = $1 AND activa = true
      ORDER BY id
      LIMIT 1`,
    [tipo],
  );
  if (!estrategias[0]) {
    throw errores.conflicto(
      `No existe una estrategia activa de tipo ${tipo}.`,
      "ESTRATEGIA_AUSENTE",
    );
  }

  await client.query(
    "UPDATE estrategias_precio SET configuracion = $2::jsonb WHERE id = $1",
    [estrategias[0].id, JSON.stringify(configuracionPara(tipo, valor))],
  );

  await client.query(
    `UPDATE configuracion_sistema
        SET estrategia_precio_id = $1,
            actualizado_por_usuario_id = $2
      WHERE id = 1`,
    [estrategias[0].id, usuarioId],
  );

  if (pasarelas && typeof pasarelas === "object") {
    for (const [nombre, habilitada] of Object.entries(pasarelas)) {
      const codigo = pasarelaDB(nombre);
      if (!codigo) {
        throw errores.datosInvalidos(`Pasarela desconocida: ${nombre}.`);
      }
      await client.query(
        "UPDATE pasarelas_pago SET habilitada = $2 WHERE codigo = $1",
        [codigo, Boolean(habilitada)],
      );
    }
  }

  return obtenerConfiguracion(client);
}
