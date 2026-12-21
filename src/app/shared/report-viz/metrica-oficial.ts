import { ReportColumn, ReportResult } from '../../components/dashboard/model/report-spec.interfaces';

/**
 * Qué columnas de medida de un reporte son una métrica del diccionario oficial (D-551,
 * ticket 1346). Clave: `<id de la medida>_<agregación>`, el `field` que el motor le pone
 * a la columna. Solo las que coinciden exactamente con su definición:
 *  - Ventas = suma del valor guardado del pedido (`totalPedididoConDescuento`), con IVA y envío;
 *  - Ticket promedio = ese valor promediado entre los pedidos que cuentan;
 *  - Pedidos = cuántos pedidos cuentan;
 *  - Venta neta = esa suma sin IVA y sin envío.
 * Una medida que no está aquí no lleva (i): nunca se le pone una definición que no es la suya.
 */
const MEDIDAS_OFICIALES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  orders: {
    total_pedido_sum: 'ventas',
    total_pedido_avg: 'ticketPromedio',
    // Ticket 1346: total con descuento, sin IVA y sin envío (la misma cuenta del cuadre y del diccionario).
    venta_neta_sum: 'ventaNeta',
    pedido_doc_id_count: 'pedidos',
    pedido_doc_id_count_distinct: 'pedidos',
  },
};

/**
 * El id de la métrica del diccionario que corresponde a la columna, o `null`.
 * Solo si la cifra se calculó con la definición oficial (`meta.reglaVersion`, que el
 * backend llena únicamente con la bandera `reportsOfficialMetrics` encendida): con la
 * bandera apagada la cifra sale con la regla de siempre y la definición no la describe.
 */
export function metricaOficialDeColumna(
  result: ReportResult | null | undefined,
  columna: ReportColumn | null | undefined,
): string | null {
  if (!result || !columna || columna.type !== 'measure') return null;
  if (!result.meta || !result.meta.reglaVersion) return null;
  const porFuente = MEDIDAS_OFICIALES[result.meta.sourceUsed];
  if (!porFuente || !Object.prototype.hasOwnProperty.call(porFuente, columna.field)) return null;
  return porFuente[columna.field];
}
