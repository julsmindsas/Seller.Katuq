/**
 * Hoja «Datos» del Excel de Reportes (D-551 7.7, ticket 1345), la misma para la vista guardada y el
 * constructor. Encabezado con empresa, título, período y fecha de generación; columnas con el acento de
 * marca, fila congelada, filtros activados y fila de totales con las medidas que se pueden sumar.
 *
 * Las funciones de datos son PURAS (se prueban con node); `agregarHojaDeDatos` solo escribe en el libro de
 * exceljs que recibe (la librería se sigue cargando bajo demanda en cada pantalla).
 */
import type { Workbook, Worksheet } from 'exceljs';
import { MeasureRef, ReportColumn } from './report-spec.interfaces';
import { diaBogota, esDia, textoDelPeriodo } from './periodos';

/** Colores de marca del sistema de diseño en ARGB de Excel. */
export const ARGB_ACENTO = 'FF5F3FE0';
export const ARGB_ACENTO_OSCURO = 'FF4A2FC0';
export const ARGB_ACENTO_SUAVE = 'FFEFE9FF';
const ARGB_BLANCO = 'FFFFFFFF';
const ARGB_FILA_ALTERNA = 'FFFAF9FE';
const ARGB_TINTA = 'FF211F3A';
const ARGB_TEXTO_SECUNDARIO = 'FF5B5878';

/** Agregaciones cuyo valor por fila se puede sumar para dar el total (la suma de sumas y de conteos). */
const AGREGACIONES_SUMABLES = new Set(['sum', 'count']);

/** Sufijos de las columnas de comparación que agrega el constructor (`<campo>_mes_anterior`). */
const SUFIJOS_COMPARACION = ['mes_anterior', 'período_anterior', 'año_anterior'];

/**
 * Campos de las medidas que se pueden sumar fila a fila: las de suma o conteo del spec (el campo es
 * `alias` o `<id>_<agg>`, como lo arma el motor) y sus columnas de comparación. Promedios, mínimos,
 * máximos, conteos únicos y medidas calculadas no.
 */
export function camposSumables(columnas: ReportColumn[], valores: MeasureRef[] | null | undefined): Set<string> {
  const base = (valores || []).filter((v) => AGREGACIONES_SUMABLES.has(v.agg)).map((v) => v.alias || `${v.id}_${v.agg}`);
  const aceptados = new Set<string>();
  for (const b of base) {
    aceptados.add(b);
    for (const sufijo of SUFIJOS_COMPARACION) aceptados.add(`${b}_${sufijo}`);
  }
  return new Set(columnas.filter((c) => c.type === 'measure' && aceptados.has(c.field)).map((c) => c.field));
}

/** Total de cada campo sumable sobre las filas: lo mismo que suma la fila «Total» de la tabla en pantalla. */
export function totalesSumables(filas: Record<string, unknown>[], sumables: Set<string>): Record<string, number> {
  const totales: Record<string, number> = {};
  for (const campo of Array.from(sumables)) {
    let total = 0;
    for (const fila of filas) {
      const n = Number(fila[campo]);
      if (Number.isFinite(n)) total += n;
    }
    totales[campo] = total;
  }
  return totales;
}

/** «20/05/2026» o «05/2026» para las claves de fecha del motor; otro texto igual. */
export function fechaParaExcel(texto: string): string {
  const dia = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dia) return `${dia[3]}/${dia[2]}/${dia[1]}`;
  const mes = texto.match(/^(\d{4})-(\d{2})$/);
  if (mes) return `${mes[2]}/${mes[1]}`;
  return texto;
}

/** El valor de una celda: «Sí»/«No», fecha legible, número o texto (igual que antes de este cambio). */
export function valorParaExcel(val: unknown, col: ReportColumn): string | number {
  if (val === null || val === undefined || val === '') return '';
  if (col.dataType === 'boolean' || val === true || val === false) {
    if (val === true || val === 'true' || val === 1 || val === '1') return 'Sí';
    if (val === false || val === 'false' || val === 0 || val === '0') return 'No';
  }
  if (col.dataType === 'date') return fechaParaExcel(String(val));
  const n = Number(val);
  if (!Number.isNaN(n) && (col.type === 'measure' || col.dataType === 'number')) return n;
  return String(val);
}

export interface EncabezadoExcel {
  empresa?: string | null;
  titulo: string;
  periodo?: { desde?: string | null; hasta?: string | null } | null;
  /** Filtros aplicados, ya en texto. */
  filtros?: string | null;
  /** Instante de generación (ms); por omisión, ahora. */
  generadoMs?: number;
}

/** Las líneas del encabezado, en orden: empresa, título, período (y filtros) y fecha de generación. */
export function lineasDeEncabezado(e: EncabezadoExcel): string[] {
  const lineas: string[] = [];
  if (e.empresa && e.empresa.trim()) lineas.push(e.empresa.trim());
  lineas.push(e.titulo || 'Reporte');
  const d = e.periodo?.desde;
  const h = e.periodo?.hasta;
  const partes: string[] = [];
  if (esDia(d) && esDia(h)) partes.push(textoDelPeriodo(d <= h ? { desde: d, hasta: h } : { desde: h, hasta: d }));
  else if (esDia(d)) partes.push(`Desde el ${textoDelPeriodo({ desde: d, hasta: d })}`);
  else if (esDia(h)) partes.push(`Hasta el ${textoDelPeriodo({ desde: h, hasta: h })}`);
  if (e.filtros && e.filtros.trim()) partes.push(`Filtros: ${e.filtros.trim()}`);
  if (partes.length) lineas.push(partes.join(' · '));
  const ms = e.generadoMs ?? Date.now();
  const hoy = diaBogota(ms);
  if (hoy) {
    const hora = new Date(ms - 5 * 60 * 60 * 1000);
    const hh = hora.getUTCHours();
    const mm = String(hora.getUTCMinutes()).padStart(2, '0');
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    lineas.push(`Generado el ${textoDelPeriodo({ desde: hoy, hasta: hoy })}, ${h12}:${mm} ${hh < 12 ? 'a. m.' : 'p. m.'}`);
  }
  return lineas;
}

/**
 * Agrega la hoja «Datos» al libro: encabezado, columnas con el acento, filas alternas, fila de totales de
 * las medidas sumables, filtros en la fila de títulos y la fila de títulos congelada.
 */
export function agregarHojaDeDatos(
  wb: Workbook,
  opciones: {
    columnas: ReportColumn[];
    filas: Record<string, unknown>[];
    encabezado: EncabezadoExcel;
    sumables: Set<string>;
    /** Logo de la empresa (ticket 1345): va solo en una fila propia arriba del encabezado. Sin logo, nada cambia. */
    logo?: { base64: string; extension: 'png' | 'jpeg'; ancho: number; alto: number } | null;
  },
): Worksheet {
  const { columnas: cols, filas, encabezado, sumables, logo } = opciones;
  const ws = wb.addWorksheet('Datos');
  const ancho = Math.max(1, cols.length);

  // ── Logo de la empresa, en una fila propia (no tapa ningún dato) ──
  if (logo) {
    const alto = Math.min(48, logo.alto);
    const largo = Math.round(logo.ancho * (alto / logo.alto));
    const filaLogo = ws.addRow([]);
    filaLogo.height = Math.round(alto * 0.75) + 6;
    const id = wb.addImage({ buffer: Uint8Array.from(atob(logo.base64), (ch) => ch.charCodeAt(0)) as any, extension: logo.extension });
    ws.addImage(id, { tl: { col: 0, row: 0 } as any, ext: { width: largo, height: alto } });
  }

  // ── Encabezado del reporte ──
  const lineas = lineasDeEncabezado(encabezado);
  const conEmpresa = !!(encabezado.empresa && encabezado.empresa.trim());
  lineas.forEach((texto, i) => {
    const fila = ws.addRow([texto]);
    const esTitulo = i === (conEmpresa ? 1 : 0);
    const esEmpresa = conEmpresa && i === 0;
    fila.getCell(1).font = esTitulo
      ? { bold: true, size: 14, color: { argb: ARGB_ACENTO } }
      : { bold: esEmpresa, size: esEmpresa ? 11 : 9.5, color: { argb: esEmpresa ? ARGB_TINTA : ARGB_TEXTO_SECUNDARIO } };
    fila.height = esTitulo ? 22 : 16;
    if (ancho > 1) ws.mergeCells(fila.number, 1, fila.number, ancho);
  });
  ws.addRow([]);

  // ── Títulos de columna ──
  const filaTitulos = ws.addRow(cols.map((c) => c.label));
  filaTitulos.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_ACENTO } };
    cell.font = { bold: true, color: { argb: ARGB_BLANCO }, size: 10 };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: ARGB_ACENTO_OSCURO } } };
  });
  filaTitulos.height = 22;
  ws.views = [{ state: 'frozen', ySplit: filaTitulos.number }];

  const formatoCelda = (col: ReportColumn | undefined): string | undefined => {
    if (col?.format === 'currency') return '"$"#,##0';
    if (col?.type === 'measure') return '#,##0.##';
    return undefined;
  };

  // ── Datos ──
  filas.forEach((row, i) => {
    const fila = ws.addRow(cols.map((col) => valorParaExcel(row[col.field], col)));
    const fondo = i % 2 === 0 ? ARGB_BLANCO : ARGB_FILA_ALTERNA;
    fila.eachCell({ includeEmpty: true }, (cell, n) => {
      const col = cols[n - 1];
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fondo } };
      cell.alignment = { horizontal: col?.type === 'measure' ? 'right' : 'left', vertical: 'middle' };
      const fmt = formatoCelda(col);
      if (fmt) cell.numFmt = fmt;
    });
    fila.height = 18;
  });
  const ultimaFilaDatos = filaTitulos.number + filas.length;

  // Filtros activados sobre los títulos y los datos (sin la fila de totales).
  if (cols.length) ws.autoFilter = { from: { row: filaTitulos.number, column: 1 }, to: { row: ultimaFilaDatos, column: cols.length } };

  // ── Totales ──
  if (filas.length && cols.some((c) => sumables.has(c.field))) {
    const totales = totalesSumables(filas, sumables);
    const valores = cols.map((c, i) => (sumables.has(c.field) ? totales[c.field] : i === 0 ? 'Total' : null));
    const fila = ws.addRow(valores);
    fila.eachCell({ includeEmpty: true }, (cell, n) => {
      const col = cols[n - 1];
      cell.font = { bold: true, color: { argb: ARGB_TINTA } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_ACENTO_SUAVE } };
      cell.border = { top: { style: 'thin', color: { argb: ARGB_ACENTO } } };
      cell.alignment = { horizontal: col?.type === 'measure' ? 'right' : 'left', vertical: 'middle' };
      const fmt = formatoCelda(col);
      if (fmt && sumables.has(col.field)) cell.numFmt = fmt;
    });
    fila.height = 20;
  }

  // ── Anchos de columna (mín 10, máx 40) ──
  cols.forEach((col, i) => {
    const largo = Math.max(col.label.length, ...filas.slice(0, 50).map((r) => String(valorParaExcel(r[col.field], col)).length));
    ws.getColumn(i + 1).width = Math.min(40, Math.max(10, largo + 2));
  });
  return ws;
}
