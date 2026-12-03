import { randomBytes } from "node:crypto";
import { errores } from "../errors.js";

/**
 * Patrón Adapter: cada pasarela simulada expone una interfaz distinta y el
 * adaptador la unifica en `cobrar({ pedidoId, totalCentimos, moneda })`.
 * No se usan credenciales reales: las referencias son simuladas.
 */
class PasarelaSimulada {
  constructor(codigo, prefijo) {
    this.codigo = codigo;
    this.prefijo = prefijo;
  }

  async cobrar({ pedidoId, totalCentimos, moneda }) {
    const referencia = `${this.prefijo}-${randomBytes(5).toString("hex").toUpperCase()}`;
    return {
      referencia,
      codigoRespuesta: "00",
      mensaje: "Pago simulado aprobado.",
      datos: {
        simulado: true,
        pasarela: this.codigo,
        pedido: pedidoId,
        monto_centimos: totalCentimos,
        moneda,
        operacion: referencia,
      },
    };
  }
}

export class PayPalAdapter extends PasarelaSimulada {
  constructor() {
    super("PAYPAL", "PP");
  }
}

export class YapeAdapter extends PasarelaSimulada {
  constructor() {
    super("YAPE", "YA");
  }
}

export class PlinAdapter extends PasarelaSimulada {
  constructor() {
    super("PLIN", "PL");
  }
}

const ADAPTADORES = new Map([
  ["PAYPAL", new PayPalAdapter()],
  ["YAPE", new YapeAdapter()],
  ["PLIN", new PlinAdapter()],
]);

export function adaptadorPara(codigo) {
  const adaptador = ADAPTADORES.get(String(codigo).toUpperCase());
  if (!adaptador) {
    throw errores.datosInvalidos(`La pasarela ${codigo} no está soportada.`);
  }
  return adaptador;
}

export const pasarelasSoportadas = () => [...ADAPTADORES.keys()];
