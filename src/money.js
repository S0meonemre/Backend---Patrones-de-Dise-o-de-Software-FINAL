/** Valores monetarios: PostgreSQL usa numeric(14,2); la API usa céntimos. */
export function aCentimos(valor) {
  return Math.round(Number(valor ?? 0) * 100);
}

/** Convierte céntimos al string decimal que espera numeric(14,2). */
export function aMonto(centimos) {
  return (Math.round(Number(centimos)) / 100).toFixed(2);
}

export function redondearCentimos(centimos) {
  return Math.round(Number(centimos));
}
