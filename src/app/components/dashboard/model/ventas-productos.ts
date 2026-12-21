import { ReportColumn, ReportResult } from './report-spec.interfaces';

/** Respuesta de `GET /v1/reports/ventas-por-producto`. */
export interface VentasPorProductoRespuesta {
  periodo: { desde: string; hasta: string; base: string };
  periodoAnterior: { desde: string; hasta: string } | null;
  reglaVersion: string;
  calculadoAt: string;
  pedidosQueCuentan: number;
  productosDistintos: number;
  registrosLeidos: number;
  hayMas: boolean;
  productos: Array<{ producto: string; referencia?: string; unidades: number; ingresos: number; pedidos: number; ingresosAnterior?: number; unidadesAnterior?: number }>;
}

/**
 * Convierte el ranking de productos en un resultado como el del motor, para usar los mismos gráficos, tablas,
 * indicadores, lectura y exportes. Con comparación, trae las columnas `<campo>_período_anterior`.
 */
export function productosAResultado(r: VentasPorProductoRespuesta): ReportResult {
  const conComparacion = !!r.periodoAnterior;
  const columnas: ReportColumn[] = [
    { field: 'producto', label: 'Producto', type: 'dimension', dataType: 'string' },
    { field: 'ingresos', label: 'Ventas del producto', type: 'measure', dataType: 'number', format: 'currency' },
    { field: 'unidades', label: 'Unidades vendidas', type: 'measure', dataType: 'number', format: 'number' },
    { field: 'pedidos', label: 'Pedidos', type: 'measure', dataType: 'number', format: 'number' },
  ];
  if (conComparacion) {
    columnas.push(
      { field: 'ingresos_período_anterior', label: 'Ventas del producto (período anterior)', type: 'measure', dataType: 'number', format: 'currency' },
      { field: 'unidades_período_anterior', label: 'Unidades vendidas (período anterior)', type: 'measure', dataType: 'number', format: 'number' },
    );
  }
  const rows = r.productos.map((p) => ({
    producto: p.producto,
    ingresos: p.ingresos,
    unidades: p.unidades,
    pedidos: p.pedidos,
    ...(conComparacion ? { ingresos_período_anterior: p.ingresosAnterior ?? 0, unidades_período_anterior: p.unidadesAnterior ?? 0 } : {}),
  }));
  return {
    columns: columnas,
    rows,
    meta: {
      totalRows: rows.length,
      totalDocsScanned: r.registrosLeidos,
      totalDocsAfterFilter: r.pedidosQueCuentan,
      truncated: r.hayMas,
      sourceUsed: 'orders',
      durationMs: 0,
      engine: 'ventas-por-producto',
      calculadoAt: r.calculadoAt,
      periodo: { desde: r.periodo.desde, hasta: r.periodo.hasta, base: r.periodo.base },
      reglaVersion: r.reglaVersion,
    } as any,
  } as ReportResult;
}
