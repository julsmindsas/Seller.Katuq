/**
 * «Top N + Otros» de los gráficos de Reportes (D-551 7.2, ticket 1345). Función PURA.
 *
 * Cada fila es una categoría (una barra o una porción) con un valor por serie. Se ordenan de mayor a menor
 * por la suma de sus series; si hay más de `n + 1`, quedan las `n` mayores y una fila «Otros» con la suma
 * de las demás, serie por serie. Así el total del gráfico no cambia y nunca sale un «Otros» de una sola
 * categoría. Con `n` null (o menor que 1) solo se ordena.
 */
import { ReportColumn, ReportResult } from '../../components/dashboard/model/report-spec.interfaces';

export interface FilaGrafico {
  /** Clave original de la categoría (la del motor). */
  clave: string;
  /** Texto que se ve. */
  nombre: string;
  /** Un valor por serie. */
  valores: number[];
  /** Marca la fila que agrupa al resto. */
  esOtros?: boolean;
}

export const CLAVE_OTROS = '__otros__';

/** Barras: las 10 mayores más «Otros» (cambiable a 20 o a todas). */
export const TOP_BARRAS_POR_OMISION = 10;
/** Tortas: 6 porciones como máximo (5 más «Otros»). */
export const TOP_TORTA = 5;

const sumar = (valores: number[]) => valores.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);

export function topConOtros(filas: FilaGrafico[], n: number | null, nombreOtros: string = 'Otros'): FilaGrafico[] {
  const ordenadas = filas
    .map((f, i) => ({ f, i, total: sumar(f.valores) }))
    .sort((a, b) => b.total - a.total || a.i - b.i)
    .map((x) => x.f);
  if (n === null || !Number.isFinite(n) || n < 1 || ordenadas.length <= n + 1) return ordenadas;

  const top = ordenadas.slice(0, n);
  const resto = ordenadas.slice(n);
  const series = Math.max(...filas.map((f) => f.valores.length));
  const valores = Array.from({ length: series }, (_, s) => sumar(resto.map((f) => f.valores[s] ?? 0)));
  return [...top, { clave: CLAVE_OTROS, nombre: nombreOtros, valores, esOtros: true }];
}

/** Opción de «Top N + Otros» de un gráfico: N barras, todas ordenadas, o apagada (null: como siempre). */
export type OpcionTop = number | 'todas' | null;

/** Lo que se puede elegir en las barras: 10 (por omisión), 20 o todas. */
export const OPCIONES_TOP_BARRAS: ReadonlyArray<OpcionTop> = [TOP_BARRAS_POR_OMISION, 20, 'todas'];

/**
 * La dimensión del eje de categorías, con la misma regla que `VizChartComponent`: la primera de filas o,
 * si no hay, la primera de columnas (o la primera dimensión en resultados sin ejes).
 */
export function dimensionDelEje(result: ReportResult | null | undefined): ReportColumn | null {
  const cols = result?.columns || [];
  const hasAxis = cols.some((c) => !!c.axis);
  const filas = hasAxis ? cols.filter((c) => c.axis === 'row') : cols.filter((c) => c.type === 'dimension');
  const columnas = hasAxis ? cols.filter((c) => c.axis === 'col') : [];
  return filas[0] || columnas[0] || null;
}

/**
 * ¿Sirve ofrecer «10 / 20 / Todas» en las barras? Solo si el eje no es de fechas (ahí manda el orden del
 * tiempo) y hay más categorías de las que caben en el Top por omisión.
 */
export function admiteTopEnBarras(result: ReportResult | null | undefined): boolean {
  const dim = dimensionDelEje(result);
  if (!dim || dim.dataType === 'date' || !result) return false;
  const categorias = new Set(result.rows.map((r) => String(r[dim.field] ?? '')));
  return categorias.size > TOP_BARRAS_POR_OMISION + 1;
}
