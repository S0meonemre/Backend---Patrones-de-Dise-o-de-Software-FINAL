import { errores } from "../errors.js";

/**
 * Patrón Proxy: valida la sesión y el rol antes de cargar el reporte real.
 * El frontend nunca decide quién puede ver los reportes financieros.
 */
export class ProxyReportes {
  constructor({ rolesPermitidos, cargar }) {
    this.rolesPermitidos = rolesPermitidos;
    this.cargar = cargar;
  }

  async leer(rol) {
    if (!this.rolesPermitidos.has(rol)) {
      throw errores.prohibido(
        "Reportes disponibles para Gerencia y Contabilidad.",
      );
    }
    return this.cargar();
  }
}
