/**
 * Catálogo de preguntas de negocio de «¿Qué quieres saber hoy?» (ticket 1344, D-551 sección 10). Datos puros.
 * Una pregunta se responde con un clic de una de tres formas:
 *  - `spec`: un reporte del motor (pedidos), con su período y su comparación;
 *  - `productos`: el ranking de ventas por producto (`/v1/reports/ventas-por-producto`);
 *  - `destino`: la pregunta la responde el módulo dueño del dato (inventario, cartera): no se duplica aquí.
 * Todas funcionan con los pedidos de Katuq: no dependen de que la empresa tenga un sistema contable.
 */
import { MeasureRef, ReportSpec, VizType } from './report-spec.interfaces';
import { PresetPeriodo, ModoComparacion } from './periodos';

export type TemaPregunta = 'ventas' | 'productos' | 'clientes' | 'cartera' | 'inventario' | 'canales' | 'vendedores';
export type TipoNegocio = 'regalos' | 'retail' | 'restaurante' | 'distribuidora';

export interface Pregunta {
  id: string;
  tema: TemaPregunta;
  texto: string;
  /** Una línea que dice qué se va a ver. */
  detalle: string;
  periodo: PresetPeriodo;
  comparar: ModoComparacion;
  viz: VizType;
  spec?: Omit<ReportSpec, 'periodo'>;
  productos?: boolean;
  /** Ronda 2 de 1344: productos con existencias y sin ventas en los últimos N días (`/v1/reports/productos-sin-ventas`). */
  sinVentas?: boolean;
  destino?: { ruta: string; boton: string };
}

export const TEMAS: ReadonlyArray<{ id: TemaPregunta; titulo: string; icon: string }> = [
  { id: 'ventas', titulo: 'Ventas', icon: 'fa-line-chart' },
  { id: 'productos', titulo: 'Productos', icon: 'fa-cube' },
  { id: 'clientes', titulo: 'Clientes', icon: 'fa-users' },
  { id: 'cartera', titulo: 'Cartera', icon: 'fa-money' },
  { id: 'inventario', titulo: 'Inventario', icon: 'fa-archive' },
  { id: 'canales', titulo: 'Canales', icon: 'fa-random' },
  { id: 'vendedores', titulo: 'Vendedores', icon: 'fa-user' },
];

const total: MeasureRef = { id: 'total_pedido', agg: 'sum' };
const pedidos: MeasureRef = { id: 'pedido_doc_id', agg: 'count' };

export const PREGUNTAS: ReadonlyArray<Pregunta> = [
  {
    id: 'ventas-mes-vs-anterior', tema: 'ventas', texto: '¿Cuánto vendí este mes vs. el mes pasado?', detalle: 'Lo vendido y los pedidos de este mes, comparados con el mes anterior.',
    periodo: 'mes', comparar: 'periodo_anterior', viz: 'kpi',
    spec: { source: 'orders', rows: [], cols: [], values: [total, pedidos] },
  },
  {
    id: 'ventas-mes-a-mes', tema: 'ventas', texto: '¿Cómo van mis ventas mes a mes?', detalle: 'La venta de cada mes de este año.',
    periodo: 'anio', comparar: 'ninguna', viz: 'line',
    spec: { source: 'orders', rows: [{ id: 'fecha_base', granularity: 'month' }], cols: [], values: [total, pedidos], orderBy: [{ field: 'fecha_base', dir: 'asc' }], limit: 36 },
  },
  {
    id: 'dias-que-mas-vendo', tema: 'ventas', texto: '¿Qué días de la semana vendo más?', detalle: 'Lo vendido en cada día de la semana, en los últimos 30 días.',
    periodo: 'ultimos_30', comparar: 'ninguna', viz: 'bar',
    spec: { source: 'orders', rows: [{ id: 'dia_semana' }], cols: [], values: [total, pedidos], orderBy: [{ field: 'total_pedido', dir: 'desc' }], limit: 7 },
  },
  {
    id: 'horas-que-mas-vendo', tema: 'ventas', texto: '¿A qué horas vendo más?', detalle: 'Los pedidos de cada hora del día, en los últimos 30 días.',
    periodo: 'ultimos_30', comparar: 'ninguna', viz: 'bar',
    spec: { source: 'orders', rows: [{ id: 'hora_dia' }], cols: [], values: [pedidos, total], orderBy: [{ field: 'hora_dia', dir: 'asc' }], limit: 24 },
  },
  {
    id: 'productos-mas-vendidos', tema: 'productos', texto: '¿Qué productos se venden más?', detalle: 'Las unidades y lo vendido por producto este mes, contra el mes anterior.',
    periodo: 'mes', comparar: 'periodo_anterior', viz: 'bar', productos: true,
  },
  {
    id: 'mejores-clientes', tema: 'clientes', texto: '¿Quiénes son mis mejores clientes?', detalle: 'Los 20 clientes que más compraron este año.',
    periodo: 'anio', comparar: 'ninguna', viz: 'bar',
    spec: { source: 'orders', rows: [{ id: 'cliente_nombre' }], cols: [], values: [total, pedidos], orderBy: [{ field: 'total_pedido', dir: 'desc' }], limit: 20 },
  },
  {
    id: 'quien-me-debe', tema: 'cartera', texto: '¿Quién me debe?', detalle: 'El saldo por pagar de los pedidos de este año, por cliente.',
    periodo: 'anio', comparar: 'ninguna', viz: 'bar',
    spec: { source: 'orders', rows: [{ id: 'cliente_nombre' }], cols: [], values: [{ id: 'falta_por_pagar', agg: 'sum' }, pedidos], filters: [{ field: 'falta_por_pagar', op: 'gt', value: 0 }], orderBy: [{ field: 'falta_por_pagar', dir: 'desc' }], limit: 30 },
  },
  {
    id: 'productos-sin-mover', tema: 'inventario', texto: '¿Qué productos no se mueven?', detalle: 'Los productos con existencias que no han tenido ventas en los últimos días que elijas.',
    periodo: 'mes', comparar: 'ninguna', viz: 'table', sinVentas: true,
  },
  {
    id: 'que-reponer', tema: 'inventario', texto: '¿Qué productos debo reponer?', detalle: 'Lo responde Inventario: los productos con poco stock y su sugerencia.',
    periodo: 'mes', comparar: 'ninguna', viz: 'table',
    destino: { ruta: '/inventario/central-abastecimiento', boton: 'Abrir Abastecimiento' },
  },
  {
    id: 'canal-mas-vende', tema: 'canales', texto: '¿Qué canal vende más?', detalle: 'Lo vendido por canal este mes, contra el mes anterior.',
    periodo: 'mes', comparar: 'periodo_anterior', viz: 'bar',
    spec: { source: 'orders', rows: [{ id: 'canal_nombre' }], cols: [], values: [total, pedidos], orderBy: [{ field: 'total_pedido', dir: 'desc' }], limit: 30 },
  },
  {
    id: 'vendedor-mas-vende', tema: 'vendedores', texto: '¿Quién vende más?', detalle: 'Lo vendido por vendedor este mes, contra el mes anterior.',
    periodo: 'mes', comparar: 'periodo_anterior', viz: 'bar',
    spec: { source: 'orders', rows: [{ id: 'asesor_nombre' }], cols: [], values: [total, pedidos], orderBy: [{ field: 'total_pedido', dir: 'desc' }], limit: 30 },
  },
];

/** Qué preguntas pasan adelante para cada tipo de negocio (el resto sigue ahí, detrás). */
export const PAQUETES: Readonly<Record<TipoNegocio, { titulo: string; preguntas: ReadonlyArray<string> }>> = {
  regalos: { titulo: 'Tienda de regalos', preguntas: ['ventas-mes-vs-anterior', 'productos-mas-vendidos', 'mejores-clientes', 'ventas-mes-a-mes'] },
  retail: { titulo: 'Comercio al detal (retail)', preguntas: ['ventas-mes-vs-anterior', 'productos-mas-vendidos', 'que-reponer', 'canal-mas-vende'] },
  restaurante: { titulo: 'Restaurante', preguntas: ['horas-que-mas-vendo', 'dias-que-mas-vendo', 'productos-mas-vendidos', 'ventas-mes-vs-anterior'] },
  distribuidora: { titulo: 'Distribuidora', preguntas: ['quien-me-debe', 'mejores-clientes', 'vendedor-mas-vende', 'que-reponer'] },
};

export function buscarPregunta(id: string): Pregunta | undefined {
  return PREGUNTAS.find((p) => p.id === id);
}

/** Las preguntas con las del paquete de negocio primero (en el orden del paquete). Sin paquete, el orden de siempre. */
export function preguntasOrdenadas(paquete: TipoNegocio | null | undefined): Pregunta[] {
  const lista = [...PREGUNTAS];
  const destacadas = paquete && PAQUETES[paquete] ? PAQUETES[paquete].preguntas : [];
  if (!destacadas.length) return lista;
  return lista.sort((a, b) => {
    const ia = destacadas.indexOf(a.id);
    const ib = destacadas.indexOf(b.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
}

export function esDestacada(p: Pregunta, paquete: TipoNegocio | null | undefined): boolean {
  return !!paquete && !!PAQUETES[paquete] && PAQUETES[paquete].preguntas.includes(p.id);
}

// ── Asistente de 3 pasos ──────────────────────────────────────────────────────

export interface OpcionMedir { id: string; titulo: string; medida: MeasureRef; formato: 'currency' | 'number' }
export const QUE_MEDIR: ReadonlyArray<OpcionMedir> = [
  { id: 'ventas', titulo: 'Ventas en $', medida: { id: 'total_pedido', agg: 'sum' }, formato: 'currency' },
  { id: 'venta-neta', titulo: 'Venta neta (sin IVA ni envío)', medida: { id: 'venta_neta', agg: 'sum' }, formato: 'currency' },
  { id: 'pedidos', titulo: 'Pedidos', medida: { id: 'pedido_doc_id', agg: 'count' }, formato: 'number' },
  { id: 'ticket', titulo: 'Ticket promedio', medida: { id: 'total_pedido', agg: 'avg' }, formato: 'currency' },
  { id: 'por-cobrar', titulo: 'Saldo por cobrar', medida: { id: 'falta_por_pagar', agg: 'sum' }, formato: 'currency' },
];

export interface OpcionVer { id: string; titulo: string; dimension: string; granularidad?: 'day' | 'week' | 'month'; esFecha: boolean }
export const COMO_VER: ReadonlyArray<OpcionVer> = [
  { id: 'dia', titulo: 'Por día', dimension: 'fecha_base', granularidad: 'day', esFecha: true },
  { id: 'semana', titulo: 'Por semana', dimension: 'fecha_base', granularidad: 'week', esFecha: true },
  { id: 'mes', titulo: 'Por mes', dimension: 'fecha_base', granularidad: 'month', esFecha: true },
  { id: 'canal', titulo: 'Por canal', dimension: 'canal_nombre', esFecha: false },
  { id: 'vendedor', titulo: 'Por vendedor', dimension: 'asesor_nombre', esFecha: false },
  { id: 'cliente', titulo: 'Por cliente', dimension: 'cliente_nombre', esFecha: false },
  { id: 'ciudad', titulo: 'Por ciudad', dimension: 'ciudad', esFecha: false },
  { id: 'dia-semana', titulo: 'Por día de la semana', dimension: 'dia_semana', esFecha: false },
  { id: 'hora', titulo: 'Por hora del día', dimension: 'hora_dia', esFecha: false },
];

/** El gráfico que mejor cuenta lo elegido: línea para el tiempo, barras para grupos, indicador si no hay grupo. */
export function graficoRecomendado(comoVer: OpcionVer | null): VizType {
  if (!comoVer) return 'kpi';
  return comoVer.esFecha ? 'line' : 'bar';
}

/** El reporte que arma el asistente con las tres respuestas (siempre pedidos de Katuq). */
export function specDelAsistente(medir: OpcionMedir, ver: OpcionVer | null): Omit<ReportSpec, 'periodo'> {
  const filas = ver ? [{ id: ver.dimension, ...(ver.granularidad ? { granularity: ver.granularidad } : {}) }] : [];
  const orden = ver ? [ver.esFecha || ver.id === 'hora' ? { field: ver.dimension, dir: 'asc' as const } : { field: medir.medida.id, dir: 'desc' as const }] : undefined;
  return { source: 'orders', rows: filas, cols: [], values: [medir.medida], ...(orden ? { orderBy: orden } : {}), limit: ver ? (ver.esFecha ? 400 : 30) : 1 };
}

/** Opciones de «sin ventas en los últimos N días» (ronda 2 de 1344). */
export const DIAS_SIN_VENTAS: ReadonlyArray<number> = [30, 60, 90, 180];
export const DIAS_SIN_VENTAS_POR_OMISION = 60;
