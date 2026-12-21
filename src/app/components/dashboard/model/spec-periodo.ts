/**
 * Cómo viajan las fechas de un reporte al servidor (tickets 1347 y 1348). Funciones PURAS.
 *
 * Pedidos: con las dos fechas, el servidor recibe `periodo { desde, hasta, base }` en días de Colombia y
 * lee solo ese período (antes salía `T00:00:00.000Z`, que corría el corte cinco horas, y el motor leía
 * toda la historia). Con una sola fecha, o en las demás fuentes (que aún no leen por período), se mantiene
 * el filtro de fecha de siempre.
 */
import { FilterClause } from './report-spec.interfaces';
import { esDia } from './periodos';

export type BaseDeFecha = 'entrega' | 'creacion' | 'factura';

/** La base guardada en un reporte; lo desconocido vale entrega. */
export function baseDeSpec(b: unknown): BaseDeFecha {
  return b === 'creacion' || b === 'factura' ? b : 'entrega';
}

export interface FechasAplicadas {
  filters: FilterClause[];
  periodo?: { desde: string; hasta: string; base: BaseDeFecha };
}

export function aplicarFechas(
  filtrosBase: FilterClause[],
  fuente: { id: string; dimensions: Array<{ id: string; type: string }> } | null,
  desde: string,
  hasta: string,
  base: BaseDeFecha = 'entrega',
): FechasAplicadas {
  const filters = [...(filtrosBase || [])];
  if (fuente && fuente.id === 'orders' && esDia(desde) && esDia(hasta) && desde <= hasta) {
    return { filters, periodo: { desde, hasta, base } };
  }
  if (fuente && (desde || hasta)) {
    const campo = fuente.dimensions.find((d) => d.type === 'date');
    if (campo) {
      if (desde) filters.push({ field: campo.id, op: 'gte', value: desde + 'T00:00:00.000Z' });
      if (hasta) filters.push({ field: campo.id, op: 'lte', value: hasta + 'T23:59:59.999Z' });
    }
  }
  return { filters };
}

/**
 * Al reabrir un reporte viejo, sus filtros guardados traen las fechas en UTC que el constructor agregaba.
 * Como ahora las fechas viajan como `periodo`, se quitan para que no se apliquen dos veces.
 */
export function quitarFiltrosDeFecha(filtros: FilterClause[], desde: string, hasta: string): FilterClause[] {
  return (filtros || []).filter((f) => {
    const v = (f as { value?: unknown }).value;
    const esDesde = desde && f.op === 'gte' && v === desde + 'T00:00:00.000Z';
    const esHasta = hasta && f.op === 'lte' && v === hasta + 'T23:59:59.999Z';
    return !(esDesde || esHasta);
  });
}
