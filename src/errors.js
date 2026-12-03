/**
 * Error controlado de la API. El manejador central lo traduce a JSON con el
 * código HTTP correcto, sin filtrar detalles internos de PostgreSQL.
 */
export class ApiError extends Error {
  constructor(status, codigo, mensaje, detalles = undefined) {
    super(mensaje);
    this.name = "ApiError";
    this.status = status;
    this.codigo = codigo;
    this.detalles = detalles;
  }
}

export const errores = {
  noAutorizado: (mensaje = "Inicia sesión para continuar.") =>
    new ApiError(401, "NO_AUTORIZADO", mensaje),

  prohibido: (mensaje = "Tu perfil no tiene permiso para esta operación.") =>
    new ApiError(403, "PROHIBIDO", mensaje),

  noEncontrado: (mensaje = "El recurso solicitado no existe.") =>
    new ApiError(404, "NO_ENCONTRADO", mensaje),

  conflicto: (mensaje, codigo = "CONFLICTO") =>
    new ApiError(409, codigo, mensaje),

  datosInvalidos: (mensaje, detalles = undefined) =>
    new ApiError(400, "DATOS_INVALIDOS", mensaje, detalles),
};
