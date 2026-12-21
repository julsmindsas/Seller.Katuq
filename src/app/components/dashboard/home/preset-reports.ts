import { ReportSpec, VizType } from '../model/report-spec.interfaces';

/**
 * Plantillas pre-armadas de reportes — Harmony Lens 2026-05-21 (punto 6 del documento).
 *
 * Cada preset define una `spec` directamente compatible con el builder + el viz
 * sugerido. El usuario hace click en el preset y el builder se llena con esa
 * configuración (sin guardar nada hasta que el usuario lo decida).
 *
 * Los presets de productos requieren la integración World Office activa
 * (los sources `accounting_document_lines`, `accounting_documents` lo exigen
 * vía `requiresIntegration: 'worldoffice'`).
 */
export type TemaPlantilla = 'ventas' | 'productos' | 'clientes' | 'cartera' | 'inventario';

/** Los temas en el orden en que se muestran, con su título de negocio y su ícono (Font Awesome 4.7). */
export const TEMAS_PLANTILLA: ReadonlyArray<{ id: TemaPlantilla; titulo: string; icon: string }> = [
  { id: 'ventas', titulo: 'Ventas', icon: 'fa-line-chart' },
  { id: 'productos', titulo: 'Productos', icon: 'fa-cube' },
  { id: 'clientes', titulo: 'Clientes', icon: 'fa-users' },
  { id: 'cartera', titulo: 'Cartera', icon: 'fa-money' },
  { id: 'inventario', titulo: 'Inventario', icon: 'fa-archive' },
];

export interface ReportPreset {
  id: string;
  name: string;
  description: string;
  category: TemaPlantilla;
  icon: string;
  spec: ReportSpec;
  viz: { type: VizType; activeTypes?: VizType[] };
  requiresIntegration?: string;
  /** Período con el que se abre la plantilla (fechas rápidas); sin él, se abre con las fechas que ya tenía. */
  periodo?: 'mes' | 'anio' | 'ultimos_30';
}

export const REPORT_PRESETS: ReportPreset[] = [
  // ── VENTAS (pedidos de Katuq; no necesitan integración) ─────────────────
  {
    id: 'ventas-por-mes',
    periodo: 'anio',
    name: '¿Cuánto vendo cada mes?',
    description: 'Lo vendido y el número de pedidos de cada mes. Elige el período arriba y compáralo con el anterior.',
    category: 'ventas',
    icon: 'fa-line-chart',
    spec: {
      source: 'orders',
      rows: [{ id: 'fecha_base', granularity: 'month' }],
      cols: [],
      values: [{ id: 'total_pedido', agg: 'sum' }, { id: 'pedido_doc_id', agg: 'count' }],
      orderBy: [{ field: 'fecha_base', dir: 'asc' }],
      limit: 36,
    },
    viz: { type: 'line', activeTypes: ['line', 'table'] },
  },
  {
    id: 'ventas-por-canal',
    periodo: 'mes',
    name: '¿Qué canal vende más?',
    description: 'Lo vendido por cada canal: tienda en línea, punto de venta, WhatsApp… Para saber dónde poner el esfuerzo.',
    category: 'ventas',
    icon: 'fa-random',
    spec: {
      source: 'orders',
      rows: [{ id: 'canal_nombre' }],
      cols: [],
      values: [{ id: 'total_pedido', agg: 'sum' }, { id: 'pedido_doc_id', agg: 'count' }],
      orderBy: [{ field: 'total_pedido', dir: 'desc' }],
      limit: 30,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  {
    id: 'ventas-por-vendedor',
    periodo: 'mes',
    name: '¿Quién vende más?',
    description: 'Lo vendido por cada vendedor y cuántos pedidos cerró. Sirve para reconocer y para acompañar.',
    category: 'ventas',
    icon: 'fa-user',
    spec: {
      source: 'orders',
      rows: [{ id: 'asesor_nombre' }],
      cols: [],
      values: [{ id: 'total_pedido', agg: 'sum' }, { id: 'pedido_doc_id', agg: 'count' }],
      orderBy: [{ field: 'total_pedido', dir: 'desc' }],
      limit: 30,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  {
    id: 'ticket-promedio-por-mes',
    periodo: 'anio',
    name: '¿Cuánto gasta cada cliente por compra?',
    description: 'El valor promedio de un pedido en cada mes. Si sube, tus clientes compran más por vez.',
    category: 'ventas',
    icon: 'fa-shopping-basket',
    spec: {
      source: 'orders',
      rows: [{ id: 'fecha_base', granularity: 'month' }],
      cols: [],
      values: [{ id: 'total_pedido', agg: 'avg' }],
      orderBy: [{ field: 'fecha_base', dir: 'asc' }],
      limit: 36,
    },
    viz: { type: 'line', activeTypes: ['line', 'table'] },
  },
  {
    id: 'ventas-por-ciudad',
    periodo: 'mes',
    name: '¿A qué ciudades vendo más?',
    description: 'Lo vendido por ciudad de entrega, de la mayor a la menor.',
    category: 'ventas',
    icon: 'fa-map-marker',
    spec: {
      source: 'orders',
      rows: [{ id: 'ciudad' }],
      cols: [],
      values: [{ id: 'total_pedido', agg: 'sum' }, { id: 'pedido_doc_id', agg: 'count' }],
      orderBy: [{ field: 'total_pedido', dir: 'desc' }],
      limit: 30,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  // ── CLIENTES ──────────────────────────────────────────────────────────────
  {
    id: 'mejores-clientes',
    periodo: 'anio',
    name: 'Tus 20 mejores clientes',
    description: 'Quiénes más te compran: lo gastado y cuántos pedidos hicieron. Para cuidarlos y agradecerles.',
    category: 'clientes',
    icon: 'fa-star',
    spec: {
      source: 'orders',
      rows: [{ id: 'cliente_nombre' }],
      cols: [],
      values: [{ id: 'total_pedido', agg: 'sum' }, { id: 'pedido_doc_id', agg: 'count' }],
      orderBy: [{ field: 'total_pedido', dir: 'desc' }],
      limit: 20,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  // ── INVENTARIO ────────────────────────────────────────────────────────────
  {
    id: 'unidades-por-bodega',
    name: '¿Cuántas unidades tengo en cada bodega?',
    description: 'Las unidades disponibles y los productos distintos de cada bodega.',
    category: 'inventario',
    icon: 'fa-archive',
    spec: {
      source: 'inventory',
      rows: [{ id: 'bodega_nombre' }],
      cols: [],
      values: [{ id: 'cantidad', agg: 'sum' }, { id: 'producto_id', agg: 'count_distinct' }],
      orderBy: [{ field: 'cantidad', dir: 'desc' }],
      limit: 30,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  // ── PRODUCTOS ─────────────────────────────────────────────────────────────
  {
    id: 'top20-productos-unidades',
    name: 'Los 20 productos que más unidades venden',
    description: 'Cuántas unidades se vendieron de cada producto, según tus facturas.',
    category: 'productos',
    icon: 'fa-trophy',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_document_lines',
      rows: [{ id: 'concepto' }],
      cols: [],
      values: [{ id: 'cantidad', agg: 'sum' }],
      filters: [{ field: 'doc_code', op: 'eq', value: 'FV' }],
      orderBy: [{ field: 'cantidad', dir: 'desc' }],
      limit: 20,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  {
    id: 'top20-productos-ingreso',
    name: 'Los 20 productos que más dinero dejan',
    description: 'Cuánto se facturó de cada producto. Solo cuenta facturas de venta.',
    category: 'productos',
    icon: 'fa-money',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_document_lines',
      rows: [{ id: 'concepto' }],
      cols: [],
      values: [{ id: 'valor_total', agg: 'sum' }],
      filters: [{ field: 'doc_code', op: 'eq', value: 'FV' }],
      orderBy: [{ field: 'valor_total', dir: 'desc' }],
      limit: 20,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  {
    id: 'tendencia-mensual-productos',
    name: 'Ventas de productos mes a mes',
    description: 'Unidades y valor vendido cada mes. Puedes separarlo por producto.',
    category: 'productos',
    icon: 'fa-line-chart',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_document_lines',
      rows: [{ id: 'doc_fecha', granularity: 'month' }],
      cols: [],
      values: [
        { id: 'cantidad', agg: 'sum' },
        { id: 'valor_total', agg: 'sum' },
      ],
      filters: [{ field: 'doc_code', op: 'eq', value: 'FV' }],
      orderBy: [{ field: 'doc_fecha', dir: 'asc' }],
      limit: 24,
    },
    viz: { type: 'line', activeTypes: ['line', 'table'] },
  },
  {
    id: 'descuento-por-producto',
    name: 'Descuentos dados en cada producto',
    description: 'Cuánto se descontó en cada producto. Sirve para revisar tus precios.',
    category: 'productos',
    icon: 'fa-tags',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_document_lines',
      rows: [{ id: 'concepto' }],
      cols: [],
      values: [
        { id: 'valor_descuento', agg: 'sum' },
        { id: 'cantidad', agg: 'sum' },
      ],
      filters: [
        { field: 'doc_code', op: 'eq', value: 'FV' },
        { field: 'valor_descuento', op: 'gt', value: 0 },
      ],
      orderBy: [{ field: 'valor_descuento', dir: 'desc' }],
      limit: 30,
    },
    viz: { type: 'table', activeTypes: ['table'] },
  },
  {
    id: 'ventas-producto-x-tercero',
    name: 'Qué productos compra cada cliente',
    description: 'Una fila por producto y una columna por cliente, con las unidades compradas.',
    category: 'productos',
    icon: 'fa-th',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_document_lines',
      rows: [{ id: 'concepto' }],
      cols: [{ id: 'tercero_nombre' }],
      values: [{ id: 'cantidad', agg: 'sum' }],
      filters: [{ field: 'doc_code', op: 'eq', value: 'FV' }],
      limit: 500,
    },
    viz: { type: 'pivot', activeTypes: ['pivot'] },
  },
  // ── CARTERA ───────────────────────────────────────────────────────────────
  {
    id: 'cartera-cxc-por-vendedor',
    name: 'Cartera por cobrar de cada vendedor',
    description: 'Cuánto deben los clientes de cada vendedor, según tu contabilidad.',
    category: 'cartera',
    icon: 'fa-user',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_balances',
      rows: [{ id: 'vendedor_nombre' }],
      cols: [],
      values: [{ id: 'saldo_cxc', agg: 'sum' }],
      filters: [{ field: 'es_cliente', op: 'eq', value: true }],
      orderBy: [{ field: 'saldo_cxc', dir: 'desc' }],
      limit: 30,
    },
    viz: { type: 'bar', activeTypes: ['bar', 'table'] },
  },
  {
    id: 'cartera-aging-buckets',
    name: '¿Quién te debe y desde cuándo?',
    description: 'Saldos por cobrar según los días de atraso: al día, hasta 30, de 31 a 60, de 61 a 90 y más de 90 días.',
    category: 'cartera',
    icon: 'fa-hourglass-half',
    requiresIntegration: 'worldoffice',
    spec: {
      source: 'accounting_balances',
      rows: [{ id: 'estado_cartera' }],
      cols: [],
      values: [
        { id: 'saldo_corriente', agg: 'sum' },
        { id: 'saldo_vencido_0_30', agg: 'sum' },
        { id: 'saldo_vencido_31_60', agg: 'sum' },
        { id: 'saldo_vencido_61_90', agg: 'sum' },
        { id: 'saldo_vencido_90_plus', agg: 'sum' },
      ],
      filters: [{ field: 'es_cliente', op: 'eq', value: true }],
      limit: 10,
    },
    viz: { type: 'table', activeTypes: ['table', 'bar'] },
  },
];

export function findPreset(id: string): ReportPreset | undefined {
  return REPORT_PRESETS.find((p) => p.id === id);
}

export function presetsByCategory(category: ReportPreset['category']): ReportPreset[] {
  return REPORT_PRESETS.filter((p) => p.category === category);
}

/** Las plantillas de cada tema, en el orden de los temas, y solo los temas que tienen alguna. */
export function plantillasPorTema(
  presets: ReportPreset[] = REPORT_PRESETS,
): Array<{ id: TemaPlantilla; titulo: string; icon: string; plantillas: ReportPreset[] }> {
  return TEMAS_PLANTILLA.map((t) => ({ ...t, plantillas: presets.filter((p) => p.category === t.id) })).filter((t) => t.plantillas.length > 0);
}

/**
 * ¿La plantilla se puede usar hoy? Las que leen el sistema contable (`requiresIntegration`) solo si la
 * empresa lo tiene conectado: `fuentesDisponibles` son las fuentes que el servidor le ofrece a la empresa.
 */
export function plantillaDisponible(p: ReportPreset, fuentesDisponibles: ReadonlySet<string> | null): boolean {
  if (!p.requiresIntegration) return true;
  if (!fuentesDisponibles) return true; // sin saberlo, no se opaca: el servidor responde si no hay datos
  return fuentesDisponibles.has(p.spec.source);
}
