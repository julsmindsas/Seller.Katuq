/**
 * Ticket 1681 (D-744, ALMARA): un pedido puede traer el mismo producto en varias líneas del carrito (cada una con su
 * personalización, como DAD-015587 con dos «Caja de Chocolates Navideños»). El tablero de producción recibe una fila
 * por línea, multiplicada por proceso y centro de trabajo, y cada fila dice su posición en el carrito
 * (`indiceCarrito`). Las filas de una misma línea son una sola; las líneas distintas suman.
 */

/** Identifica la línea de una fila. Sin `indiceCarrito` (backend anterior) se agrupa por pedido, como antes. */
export function claveLineaProduccion(nroPedido: any, indiceCarrito: any): string {
  return Number.isInteger(indiceCarrito) ? `${nroPedido}|${indiceCarrito}` : `${nroPedido}|*`;
}

/**
 * Reparte las piezas producidas de un pedido entre sus líneas, en orden: cada línea recibe lo que le falta y lo que
 * sobre (si se produjo de más) va a la última. Con una sola línea, todo va a esa (lo de antes).
 * @param total piezas registradas para el pedido
 * @param faltantes lo que le falta a cada línea, en el orden del carrito
 */
export function repartirPiezasEntreLineas(total: number, faltantes: number[]): number[] {
  const n = faltantes.length;
  if (n === 0) return [];
  let resto = Math.max(0, Number(total) || 0);
  const partes = faltantes.map((f) => {
    const parte = Math.min(resto, Math.max(0, Number(f) || 0));
    resto -= parte;
    return parte;
  });
  partes[n - 1] += resto;
  return partes;
}
