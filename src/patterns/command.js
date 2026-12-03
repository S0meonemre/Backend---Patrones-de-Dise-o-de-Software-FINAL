import { errores } from "../errors.js";

/**
 * Patrón Command: encapsula cada acción sobre un pedido. El invocador busca
 * el comando por nombre y lo ejecuta dentro de la transacción abierta por el
 * servicio. Así se pueden añadir acciones sin tocar el enrutador HTTP.
 */
export class ComandoPedido {
  async ejecutar() {
    throw new Error("Comando no implementado.");
  }
}

export class InvocadorComandos {
  constructor(comandos) {
    this.comandos = comandos;
  }

  async ejecutar(nombre, contexto) {
    const Comando = this.comandos[nombre];
    if (!Comando) {
      throw errores.datosInvalidos(`Acción desconocida: ${nombre}.`);
    }
    return new Comando().ejecutar(contexto);
  }
}
