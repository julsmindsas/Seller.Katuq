/**
 * D-551 6.8 (ticket 1348): cuánto pinta la tabla de reportes, sin cambiar las cifras.
 *
 * - Filas: se pintan de 500 en 500 («Ver más»). Los totales, subtotales y la exportación
 *   se calculan siempre con todas las filas; esto solo recorta lo que se dibuja.
 * - Tabla dinámica: con más de 30 columnas se ven las 29 de mayor total y una «Otros».
 *
 * Funciones puras para poder probarlas sin Angular.
 */

export const FILAS_POR_PAGINA = 500;
export const MAX_COLUMNAS_PIVOT = 30;

/** Las primeras `limite` filas (la misma lista si no pasa del límite). */
export function filasAMostrar<T>(filas: T[], limite: number): T[] {
  return filas.length <= limite ? filas : filas.slice(0, limite);
}

export interface GrupoDeFilas<T> {
  key: unknown;
  rows: T[];
  subtotals: Record<string, number>;
}

export interface GrupoVisible<T> extends GrupoDeFilas<T> {
  /** Filas del grupo completo (la cuenta del encabezado no cambia al recortar). */
  totalFilas: number;
}

/**
 * Recorta los grupos para pintar como máximo `limite` filas en total. Cada grupo
 * conserva su cuenta y su subtotal completos; los grupos que no alcanzan a entrar
 * no se pintan hasta el próximo «Ver más».
 */
export function gruposAMostrar<T>(grupos: GrupoDeFilas<T>[], limite: number): { grupos: GrupoVisible<T>[]; filas: number } {
  const visibles: GrupoVisible<T>[] = [];
  let restantes = Math.max(0, limite);
  let filas = 0;
  for (const g of grupos) {
    if (restantes <= 0) break;
    const rows = filasAMostrar(g.rows, restantes);
    visibles.push({ key: g.key, rows, subtotals: g.subtotals, totalFilas: g.rows.length });
    restantes -= rows.length;
    filas += rows.length;
  }
  return { grupos: visibles, filas };
}

/**
 * Con más de `max` columnas, devuelve qué índices se ven (los `max - 1` de mayor total,
 * en su orden original) y cuáles van a «Otros». `null` si no hace falta acotar.
 */
export function acotarColumnas(totales: number[], max = MAX_COLUMNAS_PIVOT): { visibles: number[]; otros: number[] } | null {
  if (max < 2 || totales.length <= max) return null;
  const valor = (i: number) => (Number.isFinite(totales[i]) ? totales[i] : 0);
  const ranking = totales.map((_, i) => i).sort((a, b) => valor(b) - valor(a) || a - b);
  const elegidas = new Set(ranking.slice(0, max - 1));
  const visibles: number[] = [];
  const otros: number[] = [];
  totales.forEach((_, i) => (elegidas.has(i) ? visibles : otros).push(i));
  return { visibles, otros };
}
