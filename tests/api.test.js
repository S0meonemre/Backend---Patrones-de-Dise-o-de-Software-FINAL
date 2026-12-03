import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { iniciarEntorno } from "./helpers/harness.js";

let entorno;
let gerente;
let admin;
let ventas;
let contador;
let compras;
let pedidoId;

before(async () => {
  entorno = await iniciarEntorno();
  gerente = await entorno.tokenDe("gerente");
  admin = await entorno.tokenDe("admin");
  ventas = await entorno.tokenDe("ventas");
  contador = await entorno.tokenDe("contador");
  compras = await entorno.tokenDe("compras");
});

after(async () => {
  await entorno?.cerrar();
});

describe("autenticación y salud", () => {
  it("expone un endpoint de salud sin sesión", async () => {
    const respuesta = await entorno.pedir("GET", "/salud");
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.estado, "ok");
  });

  it("rechaza credenciales inválidas", async () => {
    const respuesta = await entorno.login("gerente", "incorrecta");
    assert.equal(respuesta.status, 401);
    assert.equal(respuesta.body.error.codigo, "NO_AUTORIZADO");
  });

  it("inicia sesión y devuelve el perfil con su rol de interfaz", async () => {
    const respuesta = await entorno.login("gerente");
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.usuario.username, "gerente");
    assert.equal(respuesta.body.usuario.rol, "Gerente");
    assert.equal(respuesta.body.usuario.rol_codigo, "GERENTE");
    assert.ok(respuesta.body.token.length >= 40);
  });

  it("resuelve la sesión y la elimina al cerrar sesión", async () => {
    const token = await entorno.tokenDe("ventas");
    const antes = await entorno.pedir("GET", "/auth/me", { token });
    assert.equal(antes.status, 200);
    assert.equal(antes.body.usuario.username, "ventas");

    const salida = await entorno.pedir("POST", "/auth/logout", { token });
    assert.equal(salida.status, 204);

    const despues = await entorno.pedir("GET", "/auth/me", { token });
    assert.equal(despues.status, 401);
  });

  it("exige token en las rutas privadas", async () => {
    const respuesta = await entorno.pedir("GET", "/catalogo");
    assert.equal(respuesta.status, 401);
  });
});

describe("catálogo e inventario", () => {
  it("pagina el catálogo y calcula estadísticas", async () => {
    const primera = await entorno.pedir("GET", "/catalogo", { token: gerente });
    assert.equal(primera.status, 200);
    assert.equal(primera.body.total, 9);
    assert.equal(primera.body.paginas, 2);
    assert.equal(primera.body.items.length, 6);
    assert.equal(primera.body.stats.productos, 9);
    assert.equal(primera.body.stats.unidades, 135);
    assert.equal(primera.body.stats.bajo_minimo, 1);

    const segunda = await entorno.pedir("GET", "/catalogo?pagina=2", {
      token: gerente,
    });
    assert.equal(segunda.body.items.length, 3);
  });

  it("busca por código y mantiene el precio en céntimos", async () => {
    const respuesta = await entorno.pedir("GET", "/catalogo?q=TEC-006", {
      token: gerente,
    });
    assert.equal(respuesta.body.total, 1);
    const producto = respuesta.body.items[0];
    assert.equal(producto.sku, "TEC-006");
    assert.equal(producto.price, 6990);
    assert.equal(producto.price_quoted, 6990);
    assert.equal(producto.stock, 8);
    assert.equal(producto.minimum, 5);
  });

  it("permite ajustar inventario a Compras y rechaza a Ventas", async () => {
    const permitido = await entorno.pedir("PATCH", "/inventario/TEC-009", {
      token: compras,
      body: { stock: 6, minimo: 5 },
    });
    assert.equal(permitido.status, 200);
    assert.equal(permitido.body.producto.stock, 6);

    const prohibido = await entorno.pedir("PATCH", "/inventario/TEC-009", {
      token: ventas,
      body: { stock: 1, minimo: 5 },
    });
    assert.equal(prohibido.status, 403);
    assert.equal(prohibido.body.error.codigo, "PROHIBIDO");
  });
});

describe("control de acceso por rol", () => {
  it("permite reportes a Gerencia y Contabilidad, no a Ventas", async () => {
    const gerencia = await entorno.pedir("GET", "/reportes/ventas", {
      token: gerente,
    });
    assert.equal(gerencia.status, 200);
    assert.equal(gerencia.body.total, 135807);
    assert.equal(gerencia.body.cantidad, 2);

    const contabilidad = await entorno.pedir("GET", "/reportes/ventas", {
      token: contador,
    });
    assert.equal(contabilidad.status, 200);

    const ventasReporte = await entorno.pedir("GET", "/reportes/ventas", {
      token: ventas,
    });
    assert.equal(ventasReporte.status, 403);
  });

  it("permite alertas a Gerencia y Compras, no a Contabilidad", async () => {
    const gerencia = await entorno.pedir("GET", "/notificaciones", {
      token: gerente,
    });
    assert.equal(gerencia.status, 200);
    assert.ok(gerencia.body.notificaciones.length >= 1);

    const contabilidad = await entorno.pedir("GET", "/notificaciones", {
      token: contador,
    });
    assert.equal(contabilidad.status, 403);
  });

  it("solo el Administrador cambia la configuración", async () => {
    const gerencia = await entorno.pedir("PUT", "/configuracion", {
      token: gerente,
      body: { modo: "Estándar", parametro: 0 },
    });
    assert.equal(gerencia.status, 403);

    const administracion = await entorno.pedir("GET", "/configuracion", {
      token: admin,
    });
    assert.equal(administracion.status, 200);
    assert.equal(administracion.body.precio.tipo, "ESTANDAR");
    assert.equal(administracion.body.pasarelas.Yape, true);
  });
});

describe("ciclo de un pedido", () => {
  it("crea el pedido con la estrategia vigente y un número correlativo", async () => {
    const respuesta = await entorno.pedir("POST", "/pedidos", {
      token: gerente,
      body: { sku: "TEC-006", cantidad: 4 },
    });
    assert.equal(respuesta.status, 201);
    const pedido = respuesta.body.pedido;
    pedidoId = pedido.id;
    assert.match(pedido.numero, /^PED-\d{4}-\d{4}$/);
    assert.equal(pedido.sku, "TEC-006");
    assert.equal(pedido.qty, 4);
    assert.equal(pedido.unit, 6990);
    assert.equal(pedido.total, 27960);
    assert.equal(pedido.status, "Pendiente");
    assert.equal(pedido.estado, "PENDIENTE");
  });

  it("valida cantidad, producto y stock disponible", async () => {
    const cantidad = await entorno.pedir("POST", "/pedidos", {
      token: gerente,
      body: { sku: "TEC-006", cantidad: 0 },
    });
    assert.equal(cantidad.status, 400);

    const producto = await entorno.pedir("POST", "/pedidos", {
      token: gerente,
      body: { sku: "NO-EXISTE", cantidad: 1 },
    });
    assert.equal(producto.status, 404);

    const stock = await entorno.pedir("POST", "/pedidos", {
      token: gerente,
      body: { sku: "TEC-006", cantidad: 99 },
    });
    assert.equal(stock.status, 409);
    assert.equal(stock.body.error.codigo, "STOCK_INSUFICIENTE");
  });

  it("aplica un descuento de 10 % sin alterar el estado", async () => {
    const respuesta = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "DESCONTAR", porcentaje: 10 } },
    );
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.pedido.discount, 10);
    assert.equal(respuesta.body.pedido.total, 25164);
    assert.equal(respuesta.body.pedido.status, "Pendiente");
  });

  it("procesa el pago simulado, descuenta stock y notifica stock bajo", async () => {
    const respuesta = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "PROCESAR", pasarela: "Yape" } },
    );
    assert.equal(respuesta.status, 200);
    const pedido = respuesta.body.pedido;
    assert.equal(pedido.status, "Procesado");
    assert.match(pedido.receipt, /^YA-/);
    assert.equal(pedido.puede_deshacer, true);

    const catalogo = await entorno.pedir("GET", "/catalogo?q=TEC-006", {
      token: gerente,
    });
    assert.equal(catalogo.body.items[0].stock, 4);

    const alertas = await entorno.pedir("GET", "/notificaciones", {
      token: gerente,
    });
    const mensajes = alertas.body.notificaciones.map((n) => n.mensaje);
    assert.ok(mensajes.some((m) => m.includes("quedan 4 unidades")));

    const reporte = await entorno.pedir("GET", "/reportes/ventas", {
      token: gerente,
    });
    assert.equal(reporte.body.total, 160971);
    assert.equal(reporte.body.cantidad, 3);
    assert.ok(reporte.body.pedidos.some((p) => p.id === pedidoId));
  });

  it("deshace el procesamiento y restituye stock, pago y reporte", async () => {
    const respuesta = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "DESHACER" } },
    );
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.pedido.status, "Pendiente");
    assert.equal(respuesta.body.pedido.total, 25164);
    assert.equal(respuesta.body.pedido.puede_deshacer, true);

    const catalogo = await entorno.pedir("GET", "/catalogo?q=TEC-006", {
      token: gerente,
    });
    assert.equal(catalogo.body.items[0].stock, 8);

    const reporte = await entorno.pedir("GET", "/reportes/ventas", {
      token: gerente,
    });
    assert.equal(reporte.body.total, 135807);
    assert.equal(reporte.body.cantidad, 2);
  });

  it("deshace también el descuento y deja el pedido sin acciones pendientes", async () => {
    const respuesta = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "DESHACER" } },
    );
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.pedido.total, 27960);
    assert.equal(respuesta.body.pedido.discount, 0);
    assert.equal(respuesta.body.pedido.puede_deshacer, false);

    const otraVez = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "DESHACER" } },
    );
    assert.equal(otraVez.status, 409);
    assert.equal(otraVez.body.error.codigo, "NADA_QUE_DESHACER");
  });

  it("cancela y restaura un pedido pendiente", async () => {
    const cancelado = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "CANCELAR" } },
    );
    assert.equal(cancelado.status, 200);
    assert.equal(cancelado.body.pedido.status, "Cancelado");
    assert.equal(cancelado.body.pedido.puede_deshacer, true);

    const restaurado = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "DESHACER" } },
    );
    assert.equal(restaurado.body.pedido.status, "Pendiente");
  });

  it("rechaza procesar con una pasarela deshabilitada", async () => {
    const deshabilitar = await entorno.pedir("PUT", "/configuracion", {
      token: admin,
      body: {
        modo: "Estándar",
        parametro: 0,
        pasarelas: { Yape: false },
      },
    });
    assert.equal(deshabilitar.status, 200);
    assert.equal(deshabilitar.body.pasarelas.Yape, false);

    const rechazado = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "PROCESAR", pasarela: "Yape" } },
    );
    assert.equal(rechazado.status, 409);
    assert.equal(rechazado.body.error.codigo, "PASARELA_DESHABILITADA");

    const rehabilitar = await entorno.pedir("PUT", "/configuracion", {
      token: admin,
      body: { modo: "Estándar", parametro: 0, pasarelas: { Yape: true } },
    });
    assert.equal(rehabilitar.body.pasarelas.Yape, true);

    const aprobado = await entorno.pedir(
      "POST",
      `/pedidos/${pedidoId}/acciones`,
      { token: gerente, body: { accion: "PROCESAR", pasarela: "Yape" } },
    );
    assert.equal(aprobado.status, 200);
    assert.equal(aprobado.body.pedido.status, "Procesado");
  });
});

describe("estrategia de precios", () => {
  it("cotiza con descuento y lo aplica solo a pedidos nuevos", async () => {
    const cambio = await entorno.pedir("PUT", "/configuracion", {
      token: admin,
      body: { modo: "Descuento", parametro: 10 },
    });
    assert.equal(cambio.status, 200);
    assert.equal(cambio.body.precio.tipo, "DESCUENTO_PORCENTUAL");

    const catalogo = await entorno.pedir("GET", "/catalogo?q=TEC-006", {
      token: gerente,
    });
    assert.equal(catalogo.body.items[0].price, 6990);
    assert.equal(catalogo.body.items[0].price_quoted, 6291);

    const creado = await entorno.pedir("POST", "/pedidos", {
      token: gerente,
      body: { sku: "TEC-006", cantidad: 1 },
    });
    assert.equal(creado.status, 201);
    assert.equal(creado.body.pedido.unit, 6291);
    assert.equal(creado.body.pedido.total, 6291);

    const restaurado = await entorno.pedir("PUT", "/configuracion", {
      token: admin,
      body: { modo: "Estándar", parametro: 0 },
    });
    assert.equal(restaurado.body.precio.tipo, "ESTANDAR");

    const otro = await entorno.pedir("POST", "/pedidos", {
      token: gerente,
      body: { sku: "TEC-006", cantidad: 1 },
    });
    assert.equal(otro.body.pedido.total, 6990);
  });

  it("rechaza ajustes fuera de rango", async () => {
    const respuesta = await entorno.pedir("PUT", "/configuracion", {
      token: admin,
      body: { modo: "Descuento", parametro: 95 },
    });
    assert.equal(respuesta.status, 400);
    assert.equal(respuesta.body.error.codigo, "DATOS_INVALIDOS");
  });
});
