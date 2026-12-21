import { ReportResult } from './report-spec.interfaces';

/**
 * Suma al resultado actual las medidas del período anterior como columnas paralelas
 * `<campo>_<etiqueta>` (por ejemplo `total_sum_período_anterior`), emparejando las filas por sus dimensiones.
 * Es la misma forma que arma el constructor, para que indicadores, lectura y exportes la entiendan igual.
 * Devuelve un resultado nuevo; no toca los de entrada.
 */
export function fusionarComparacion(actual: ReportResult, anterior: ReportResult, etiqueta: 'período_anterior' | 'año_anterior'): ReportResult {
  const dims = actual.columns.filter((c) => c.type === 'dimension');
  const medidas = actual.columns.filter((c) => c.type === 'measure');
  const clave = (fila: Record<string, unknown>) => dims.map((c) => String(fila[c.field] ?? '')).join('|');
  const indice = new Map<string, Record<string, unknown>>();
  for (const f of anterior.rows) indice.set(clave(f), f);
  const columnas = [
    ...actual.columns,
    ...medidas.map((c) => ({ ...c, field: `${c.field}_${etiqueta}`, label: `${c.label} (${etiqueta.replace(/_/g, ' ')})` })),
  ];
  const filas = actual.rows.map((fila) => {
    const previa = indice.get(clave(fila));
    const nueva: Record<string, unknown> = { ...fila };
    for (const c of medidas) nueva[`${c.field}_${etiqueta}`] = previa ? previa[c.field] : null;
    return nueva;
  });
  return { ...actual, columns: columnas, rows: filas };
}
