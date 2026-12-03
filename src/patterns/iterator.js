/**
 * Patrón Iterator: recorre el catálogo página a página sin exponer la
 * estructura interna de la consulta SQL al resto de la aplicación.
 */
export class IteradorCatalogo {
  constructor(elementos = []) {
    this.elementos = elementos;
    this.indice = 0;
  }

  [Symbol.iterator]() {
    return this;
  }

  next() {
    if (this.indice >= this.elementos.length) {
      return { done: true, value: undefined };
    }
    const value = this.elementos[this.indice];
    this.indice += 1;
    return { done: false, value };
  }

  map(transformacion) {
    const resultado = [];
    for (const elemento of this) {
      resultado.push(transformacion(elemento));
    }
    return new IteradorCatalogo(resultado);
  }

  filter(predicado) {
    const resultado = [];
    for (const elemento of this) {
      if (predicado(elemento)) resultado.push(elemento);
    }
    return new IteradorCatalogo(resultado);
  }

  toArray() {
    return [...this];
  }

  get longitud() {
    return this.elementos.length;
  }
}
