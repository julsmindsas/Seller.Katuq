/**
 * Lectura automática en palabras (ticket 1344, D-551 sección 10). Funciones PURAS: cada número del texto
 * sale del resultado del motor (o de una cuenta directa sobre sus filas: el total, el porcentaje de una
 * fila sobre el total y la variación contra su columna de comparación). Nunca se estima ni se redondea
 * a algo que no esté ahí, y si no hay con qué decir algo, no se dice.
 */
import { ReportColumn, ReportResult } from './report-spec.interfaces';
import { calcularKpis, calcularVariacion, textoDeVariacion } from '../../../shared/report-viz/kpi-calculo';
import { etiquetaDeFecha, ejeDeMedida, textoPorcentaje } from '../../../shared/report-viz/formato-grafico';

const valorEnPalabras = (n: number, col: ReportColumn): string => {
  if (col.format === 'currency') return ejeDeMedida(n, 'currency');
  if (col.format === 'percent') return ejeDeMedida(n, 'percent');
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(n);
};

const aNumero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const esComparacion = (c: ReportColumn) => /_(período|periodo|año|mes)_anterior$/.test(c.field);

/** Las frases que describen el resultado (hasta 4), o `[]` si no hay nada que decir. */
export function lecturaEnPalabras(result: ReportResult | null | undefined, opciones: { sumables?: Set<string> } = {}): string[] {
  if (!result || !result.rows || result.rows.length === 0) return [];
  const sumables = opciones.sumables || new Set<string>();
  const medidas = result.columns.filter((c) => c.type === 'measure' && !esComparacion(c));
  if (!medidas.length) return [];
  const dimensiones = result.columns.filter((c) => c.type === 'dimension');
  const frases: string[] = [];

  // 1. La cifra principal con su variación. Si el resultado está agrupado (no por fecha), la cifra es el TOTAL de
  //    las filas —solo para las medidas que se suman—; con un promedio no hay un «total» y no se inventa.
  const medida = medidas[0];
  const grupo = dimensiones.find((d) => d.dataType !== 'date');
  if (grupo && result.rows.length > 1) {
    if (sumables.has(medida.field)) {
      const suma = (campo: string) => result.rows.reduce((s, r) => s + (aNumero(r[campo]) ?? 0), 0);
      const total = suma(medida.field);
      let f = `${medida.label}: ${valorEnPalabras(total, medida)} en total`;
      const gemela = result.columns.find((c) => c.field.startsWith(medida.field + '_') && esComparacion(c));
      if (gemela) {
        const v = calcularVariacion(total, suma(gemela.field), /año/.test(gemela.field) ? 'el año pasado' : 'el período anterior');
        if (v && v.direccion !== 'sinBase') f += v.direccion === 'igual' ? `, igual que ${v.contra}` : `, ${textoPorcentaje(Math.abs(v.porcentaje ?? 0))} ${v.direccion === 'sube' ? 'más' : 'menos'} que ${v.contra}`;
      }
      frases.push(`${f}.`);
    }
  } else {
    const k = calcularKpis(result)[0];
    if (k && k.valor !== null) {
      const cuando = k.periodo ? ` en ${etiquetaDeFecha(k.periodo)}` : '';
      let f = `${medida.label}${cuando}: ${valorEnPalabras(k.valor, medida)}`;
      if (k.variacion && k.variacion.direccion !== 'sinBase') {
        const v = k.variacion;
        if (v.direccion === 'igual') f += `, igual que ${v.contra}`;
        else f += `, ${textoPorcentaje(Math.abs(v.porcentaje ?? 0))} ${v.direccion === 'sube' ? 'más' : 'menos'} que ${v.contra}`;
      }
      frases.push(`${f}.`);
    }
  }

  // 2. Por grupo: quién encabeza y cuánto pesa (solo si la medida se puede sumar: el porcentaje es sobre su total).
  if (grupo && result.rows.length > 1) {
    const filas = result.rows
      .map((r) => ({ nombre: String(r[grupo.field] ?? '—'), valor: aNumero(r[medida.field]) }))
      .filter((f): f is { nombre: string; valor: number } => f.valor !== null);
    if (filas.length > 1) {
      filas.sort((a, b) => b.valor - a.valor);
      const total = filas.reduce((s, f) => s + f.valor, 0);
      const primero = filas[0];
      let f = `Por ${grupo.label.toLowerCase()}, el mayor es ${primero.nombre} (${valorEnPalabras(primero.valor, medida)}`;
      if (sumables.has(medida.field) && total > 0) f += `, ${textoPorcentaje((primero.valor / total) * 100)} del total`;
      frases.push(`${f}).`);
      if (filas.length >= 3 && filas[1].valor > 0) {
        frases.push(`Le siguen ${filas[1].nombre} (${valorEnPalabras(filas[1].valor, medida)}) y ${filas[2].nombre} (${valorEnPalabras(filas[2].valor, medida)}).`);
      }
    }
  }

  // 3. Por fecha: el mejor y el peor período.
  const fecha = dimensiones.find((d) => d.dataType === 'date');
  if (fecha && result.rows.length > 2) {
    const filas = result.rows
      .map((r) => ({ cuando: String(r[fecha.field] ?? ''), valor: aNumero(r[medida.field]) }))
      .filter((f): f is { cuando: string; valor: number } => f.valor !== null && !!f.cuando);
    if (filas.length > 2) {
      const mayor = filas.reduce((a, b) => (b.valor > a.valor ? b : a));
      const menor = filas.reduce((a, b) => (b.valor < a.valor ? b : a));
      if (mayor.cuando !== menor.cuando) frases.push(`El mejor período fue ${etiquetaDeFecha(mayor.cuando)} (${valorEnPalabras(mayor.valor, medida)}) y el más bajo ${etiquetaDeFecha(menor.cuando)} (${valorEnPalabras(menor.valor, medida)}).`);
    }
  }
  return frases.slice(0, 4);
}

export { textoDeVariacion };
