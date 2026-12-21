import { ReportColumn, ReportResult } from '../../components/dashboard/model/report-spec.interfaces';

/**
 * Indicadores (KPI) con variación y mini tendencia (ticket 1345, D-551 7.1). Funciones PURAS: toman solo
 * lo que trae el resultado del motor y nunca inventan una cifra.
 *
 * - Si el resultado viene por una fecha (varias filas), el indicador muestra el período más reciente, lo
 *   compara contra el anterior y dibuja la serie completa como mini tendencia.
 * - Si trae las columnas de comparación («… (período anterior)» / «… (año anterior)»), la variación sale de ahí.
 * - Si no hay con qué comparar, no hay variación: no se muestra nada en lugar de una flecha sin base.
 */

export type DireccionVariacion = 'sube' | 'baja' | 'igual' | 'sinBase';

export interface Variacion {
  direccion: DireccionVariacion;
  /** Porcentaje de cambio con un decimal, o `null` cuando el período anterior fue 0 (no se puede dividir). */
  porcentaje: number | null;
  /** Contra qué se compara, en palabras: «el período anterior», «el año pasado», «mayo de 2026». */
  contra: string;
}

export interface KpiCalculado {
  col: ReportColumn;
  label: string;
  valor: number | null;
  variacion: Variacion | null;
  serie: number[];
  /** El período al que corresponde la cifra (solo si el resultado venía por fecha). */
  periodo: string | null;
}

const SUFIJOS: ReadonlyArray<{ sufijo: string; contra: string }> = [
  { sufijo: '_período_anterior', contra: 'el período anterior' },
  { sufijo: '_año_anterior', contra: 'el año pasado' },
];

const aNumero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Variación de `actual` contra `anterior`. `null` si falta alguno de los dos. */
export function calcularVariacion(actual: number | null, anterior: number | null, contra: string): Variacion | null {
  if (actual === null || anterior === null) return null;
  if (anterior === 0) {
    return actual === 0 ? { direccion: 'igual', porcentaje: 0, contra } : { direccion: 'sinBase', porcentaje: null, contra };
  }
  const pct = Math.round(((actual - anterior) / Math.abs(anterior)) * 1000) / 10;
  if (pct === 0) return { direccion: 'igual', porcentaje: 0, contra };
  return { direccion: pct > 0 ? 'sube' : 'baja', porcentaje: pct, contra };
}

/** El texto de la variación: «+12,5 % frente al período anterior». */
export function textoDeVariacion(v: Variacion): string {
  if (v.direccion === 'sinBase') return `Sin cifra en ${v.contra} para comparar`;
  const signo = v.direccion === 'sube' ? '+' : v.direccion === 'baja' ? '−' : '';
  const n = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(Math.abs(v.porcentaje ?? 0));
  return `${signo}${n} % frente ${/^el /.test(v.contra) ? 'al ' + v.contra.slice(3) : 'a ' + v.contra}`;
}

/** Puntos de una mini tendencia en una caja de `ancho` × `alto`, o `''` si no hay al menos dos puntos. */
export function puntosDeTendencia(serie: number[], ancho = 100, alto = 28, margen = 2): string {
  if (!serie || serie.length < 2) return '';
  const min = Math.min(...serie);
  const max = Math.max(...serie);
  const rango = max - min || 1;
  return serie
    .map((v, i) => {
      const x = margen + (i * (ancho - 2 * margen)) / (serie.length - 1);
      const y = alto - margen - ((v - min) * (alto - 2 * margen)) / rango;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Los indicadores de un resultado. Vacío si no hay filas. */
export function calcularKpis(result: ReportResult | null | undefined): KpiCalculado[] {
  if (!result || !result.rows || result.rows.length === 0) return [];
  const medidas = result.columns.filter((c) => c.type === 'measure' && !SUFIJOS.some((s) => c.field.endsWith(s.sufijo)));
  const fecha = result.columns.find((c) => c.type === 'dimension' && c.dataType === 'date');
  const filas = [...result.rows];
  const porFecha = !!fecha && filas.length > 1;
  if (porFecha) filas.sort((a, b) => String(a[fecha!.field] ?? '').localeCompare(String(b[fecha!.field] ?? '')));
  const actual = porFecha ? filas[filas.length - 1] : filas[0];
  const previa = porFecha && filas.length > 1 ? filas[filas.length - 2] : null;

  return medidas.map((col) => {
    const valor = aNumero(actual[col.field]);
    let variacion: Variacion | null = null;
    for (const s of SUFIJOS) {
      const gemela = result.columns.find((c) => c.field === col.field + s.sufijo);
      if (gemela) { variacion = calcularVariacion(valor, aNumero(actual[gemela.field]), s.contra); break; }
    }
    if (!variacion && previa) variacion = calcularVariacion(valor, aNumero(previa[col.field]), `el período anterior`);
    const serie = porFecha ? filas.map((f) => aNumero(f[col.field])).filter((n): n is number => n !== null) : [];
    return {
      col,
      label: col.label,
      valor,
      variacion,
      serie,
      periodo: porFecha ? String(actual[fecha!.field] ?? '') || null : null,
    };
  });
}
