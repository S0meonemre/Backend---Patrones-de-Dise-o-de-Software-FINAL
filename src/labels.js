/** Traducciones entre los valores de PostgreSQL y las etiquetas del frontend. */

const ROL_UI = {
  ADMINISTRADOR: "Administrador",
  GERENTE: "Gerente",
  CONTADOR: "Contador",
  COMPRAS: "Compras",
  VENTAS: "Ventas",
};

const ESTADO_UI = {
  PENDIENTE: "Pendiente",
  PROCESANDO: "Procesando",
  COMPLETADO: "Procesado",
  CANCELADO: "Cancelado",
};

const ACCION_UI = {
  CREAR: "Crear",
  PROCESAR: "Procesar",
  APLICAR_DESCUENTO: "Descontar",
  CANCELAR: "Cancelar",
  RESTAURAR: "Deshacer",
  ACTUALIZAR: "Actualizar",
};

const MODOS = {
  ESTANDAR: "Estándar",
  DESCUENTO_PORCENTUAL: "Descuento",
  DINAMICO: "Dinámico",
};

const PASARELA_UI = {
  PAYPAL: "PayPal",
  YAPE: "Yape",
  PLIN: "Plin",
};

export const rolUI = (rol) => ROL_UI[rol] ?? rol;
export const estadoUI = (estado) => ESTADO_UI[estado] ?? estado;
export const accionUI = (accion) => ACCION_UI[accion] ?? accion;
export const modoUI = (tipo) => MODOS[tipo] ?? tipo;
export const pasarelaUI = (codigo) => PASARELA_UI[codigo] ?? codigo;

export const rolDB = (rol) => {
  if (!rol) return rol;
  const clave = String(rol).trim().toUpperCase();
  if (ROL_UI[clave]) return clave;
  return Object.keys(ROL_UI).find((k) => ROL_UI[k].toLowerCase() === String(rol).toLowerCase()) ?? clave;
};

export const modoDB = (modo) => {
  if (!modo) return null;
  const clave = String(modo).trim().toUpperCase();
  if (MODOS[clave]) return clave;
  const equivalencias = {
    ESTÁNDAR: "ESTANDAR",
    ESTANDAR: "ESTANDAR",
    DESCUENTO: "DESCUENTO_PORCENTUAL",
    "DESCUENTO PORCENTUAL": "DESCUENTO_PORCENTUAL",
    DINÁMICO: "DINAMICO",
    DINAMICO: "DINAMICO",
    "DEMANDA O TEMPORADA": "DINAMICO",
  };
  return equivalencias[String(modo).trim().toUpperCase()] ?? null;
};

export const pasarelaDB = (nombre) => {
  if (!nombre) return null;
  const clave = String(nombre).trim().toUpperCase();
  if (PASARELA_UI[clave]) return clave;
  return Object.keys(PASARELA_UI).find((k) => PASARELA_UI[k].toLowerCase() === String(nombre).toLowerCase()) ?? null;
};
