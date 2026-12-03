import { aCentimos, redondearCentimos } from "../money.js";

/**
 * Patrón Strategy: el precio unitario se cotiza con la estrategia vigente.
 * La base de datos solo guarda el tipo y sus parámetros; la fórmula vive aquí.
 */
export class EstrategiaPrecio {
  constructor(parametro = 0) {
    this.parametro = Number(parametro) || 0;
  }

  cotizar(baseCentimos) {
    return redondearCentimos(baseCentimos);
  }
}

export class EstrategiaEstandar extends EstrategiaPrecio {
  constructor() {
    super(0);
  }
}

export class EstrategiaDescuento extends EstrategiaPrecio {
  cotizar(baseCentimos) {
    // Se multiplica antes de dividir para no introducir errores de coma
    // flotante (por ejemplo 69.90 * 0.90 en céntimos).
    return redondearCentimos((baseCentimos * (100 - this.parametro)) / 100);
  }
}

export class EstrategiaDinamica extends EstrategiaPrecio {
  cotizar(baseCentimos) {
    return redondearCentimos((baseCentimos * (100 + this.parametro)) / 100);
  }
}

/** Extrae el porcentaje de ajuste desde el JSONB de la estrategia. */
export function parametroDesdeConfiguracion(tipo, configuracion = {}) {
  if (tipo === "ESTANDAR") return 0;
  if (configuracion.porcentaje !== undefined && configuracion.porcentaje !== null) {
    return Math.round(Number(configuracion.porcentaje));
  }
  if (tipo === "DINAMICO" && configuracion.factor !== undefined) {
    return Math.round((Number(configuracion.factor) - 1) * 100);
  }
  return 0;
}

export function estrategiaDesde(tipo, configuracion = {}) {
  const parametro = parametroDesdeConfiguracion(tipo, configuracion);
  switch (tipo) {
    case "DESCUENTO_PORCENTUAL":
      return new EstrategiaDescuento(parametro);
    case "DINAMICO":
      return new EstrategiaDinamica(parametro);
    default:
      return new EstrategiaEstandar();
  }
}

/** Genera el JSONB que se persiste al guardar la configuración. */
export function configuracionPara(tipo, parametro) {
  const valor = Math.round(Number(parametro) || 0);
  switch (tipo) {
    case "DESCUENTO_PORCENTUAL":
      return { porcentaje: valor };
    case "DINAMICO":
      return {
        porcentaje: valor,
        factor: Number(((100 + valor) / 100).toFixed(4)),
      };
    default:
      return { porcentaje: 0 };
  }
}

/** Precio de lista en céntimos a partir de un numeric de PostgreSQL. */
export const precioBaseEnCentimos = (fila) => aCentimos(fila.precio_base);
