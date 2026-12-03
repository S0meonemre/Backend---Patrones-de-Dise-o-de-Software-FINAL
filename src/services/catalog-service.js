import { config } from "../config.js";
import { errores } from "../errors.js";
import { aCentimos } from "../money.js";
import { IteradorCatalogo } from "../patterns/iterator.js";
import { serializarProducto } from "../serializers.js";
import { obtenerConfiguracion } from "./config-service.js";

const escaparLike = (texto) => String(texto).replace(/[\\%_]/g, "\\$&");

function entero(valor, porDefecto, minimo, maximo) {
  const numero = Number.parseInt(valor, 10);
  if (Number.isNaN(numero)) return porDefecto;
  return Math.min(Math.max(numero, minimo), maximo);
}

/**
 * Catálogo paginado y filtrado por nombre o código. La consulta usa los
 * índices GIN de pg_trgm definidos en el esquema.
 */
export async function listarCatalogo(db, { q = "", pagina = 1, tamano } = {}) {
  const busqueda = String(q ?? "").trim();
  const limite = entero(tamano ?? config.catalogPageSize, config.catalogPageSize, 1, 24);
  const patron = `%${escaparLike(busqueda)}%`;

  const { rows: conteo } = await db.query(
    `SELECT count(*)::int AS total
       FROM productos p
      WHERE p.estado = 'ACTIVO'
        AND ($1 = '' OR p.nombre ILIKE $2 ESCAPE '\\' OR p.codigo ILIKE $2 ESCAPE '\\')`,
    [busqueda, patron],
  );
  const total = conteo[0]?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / limite));
  const paginaActual = entero(pagina, 1, 1, paginas);
  const desplazamiento = (paginaActual - 1) * limite;

  const { rows } = await db.query(
    `SELECT p.id AS producto_id, p.codigo, p.nombre, p.descripcion,
            c.nombre AS categoria, p.precio_base, p.moneda, p.estado,
            i.stock_actual, i.stock_minimo,
            (i.stock_actual < i.stock_minimo) AS stock_bajo
       FROM productos p
       JOIN categorias c ON c.id = p.categoria_id
       JOIN inventario i ON i.producto_id = p.id
      WHERE p.estado = 'ACTIVO'
        AND ($1 = '' OR p.nombre ILIKE $2 ESCAPE '\\' OR p.codigo ILIKE $2 ESCAPE '\\')
      ORDER BY p.nombre, p.codigo
      LIMIT $3 OFFSET $4`,
    [busqueda, patron, limite, desplazamiento],
  );

  const { rows: estadisticas } = await db.query(
    `SELECT count(*)::int AS productos,
            coalesce(sum(i.stock_actual), 0)::int AS unidades,
            count(*) FILTER (WHERE i.stock_actual < i.stock_minimo)::int AS bajo_minimo
       FROM productos p
       JOIN inventario i ON i.producto_id = p.id
      WHERE p.estado = 'ACTIVO'`,
  );

  const cfg = await obtenerConfiguracion(db);

  const items = new IteradorCatalogo(rows)
    .map((fila) =>
      serializarProducto(
        fila,
        cfg.estrategia.cotizar(aCentimos(fila.precio_base)),
      ),
    )
    .toArray();

  return {
    items,
    pagina: paginaActual,
    paginas,
    total,
    tamano: limite,
    busqueda,
    stats: {
      productos: estadisticas[0]?.productos ?? 0,
      unidades: estadisticas[0]?.unidades ?? 0,
      bajo_minimo: estadisticas[0]?.bajo_minimo ?? 0,
    },
  };
}

export async function obtenerProductoPorCodigo(db, codigo) {
  const { rows } = await db.query(
    `SELECT p.id AS producto_id, p.codigo, p.nombre, p.descripcion,
            c.nombre AS categoria, p.precio_base, p.moneda, p.estado,
            i.id AS inventario_id, i.stock_actual, i.stock_minimo,
            (i.stock_actual < i.stock_minimo) AS stock_bajo
       FROM productos p
       JOIN categorias c ON c.id = p.categoria_id
       JOIN inventario i ON i.producto_id = p.id
      WHERE p.codigo = upper($1)`,
    [String(codigo ?? "").trim()],
  );
  if (!rows[0]) throw errores.noEncontrado("Producto inexistente.");
  return rows[0];
}
