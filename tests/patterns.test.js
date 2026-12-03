import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aCentimos, aMonto, redondearCentimos } from "../src/money.js";
import {
  accionUI,
  estadoUI,
  modoDB,
  modoUI,
  pasarelaDB,
  pasarelaUI,
  rolDB,
  rolUI,
} from "../src/labels.js";
import { adaptadorPara, pasarelasSoportadas } from "../src/patterns/adapter.js";
import { IteradorCatalogo } from "../src/patterns/iterator.js";
import {
  configuracionPara,
  estrategiaDesde,
  parametroDesdeConfiguracion,
} from "../src/patterns/strategy.js";

describe("dinero", () => {
  it("convierte entre soles y céntimos sin perder precisión", () => {
    assert.equal(aCentimos("279.60"), 27960);
    assert.equal(aCentimos(251.64), 25164);
    assert.equal(aMonto(25164), "251.64");
    assert.equal(aMonto(0), "0.00");
    assert.equal(redondearCentimos(8038.5), 8039);
  });
});

describe("etiquetas y mapeos", () => {
  it("traduce roles y estados entre PostgreSQL y la interfaz", () => {
    assert.equal(rolUI("GERENTE"), "Gerente");
    assert.equal(rolDB("Gerente"), "GERENTE");
    assert.equal(rolDB("administrador"), "ADMINISTRADOR");
    assert.equal(estadoUI("COMPLETADO"), "Procesado");
    assert.equal(estadoUI("PENDIENTE"), "Pendiente");
    assert.equal(accionUI("APLICAR_DESCUENTO"), "Descontar");
  });

  it("normaliza modos de precio y pasarelas", () => {
    assert.equal(modoDB("Descuento"), "DESCUENTO_PORCENTUAL");
    assert.equal(modoDB("Estándar"), "ESTANDAR");
    assert.equal(modoDB("Dinámico"), "DINAMICO");
    assert.equal(modoUI("DESCUENTO_PORCENTUAL"), "Descuento");
    assert.equal(pasarelaDB("Yape"), "YAPE");
    assert.equal(pasarelaUI("PLIN"), "Plin");
  });
});

describe("Strategy", () => {
  it("calcula el precio según la estrategia configurada", () => {
    assert.equal(estrategiaDesde("ESTANDAR").cotizar(6990), 6990);
    assert.equal(
      estrategiaDesde("DESCUENTO_PORCENTUAL", { porcentaje: 10 }).cotizar(6990),
      6291,
    );
    assert.equal(
      estrategiaDesde("DINAMICO", { porcentaje: 15 }).cotizar(6990),
      8039,
    );
  });

  it("deriva el parámetro y serializa la configuración", () => {
    assert.equal(parametroDesdeConfiguracion("ESTANDAR"), 0);
    assert.equal(
      parametroDesdeConfiguracion("DESCUENTO_PORCENTUAL", { porcentaje: 12 }),
      12,
    );
    assert.deepEqual(configuracionPara("DESCUENTO_PORCENTUAL", 10), {
      porcentaje: 10,
    });
    assert.deepEqual(configuracionPara("ESTANDAR", 30), { porcentaje: 0 });
  });
});

describe("Iterator", () => {
  it("recorre, transforma y filtra sin exponer el arreglo interno", () => {
    const iterador = new IteradorCatalogo([1, 2, 3, 4]);
    const dobles = iterador.map((n) => n * 2);
    const mayores = dobles.filter((n) => n > 4);

    assert.deepEqual(mayores.toArray(), [6, 8]);
    assert.equal(iterador.longitud, 4);
    assert.deepEqual([...new IteradorCatalogo([1, 2, 3, 4])], [1, 2, 3, 4]);
  });
});

describe("Adapter", () => {
  it("ofrece adaptadores simulados para las tres pasarelas", async () => {
    assert.deepEqual(pasarelasSoportadas(), ["PAYPAL", "YAPE", "PLIN"]);

    for (const [codigo, prefijo] of [
      ["PAYPAL", "PP-"],
      ["YAPE", "YA-"],
      ["PLIN", "PL-"],
    ]) {
      const cobro = await adaptadorPara(codigo).cobrar({
        pedidoId: 1,
        totalCentimos: 27960,
        moneda: "PEN",
      });
      assert.ok(cobro.referencia.startsWith(prefijo));
      assert.equal(cobro.codigoRespuesta, "00");
      assert.equal(cobro.datos.simulado, true);
    }

    assert.throws(() => adaptadorPara("TARJETA"), /no está soportada/);
  });
});
