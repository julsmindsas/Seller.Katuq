import { FilterClause, ReportColumn, ReportResult, ReportSpec } from './report-spec.interfaces';

/**
 * Drill-down (ronda 2 de 1345): un clic en una barra, un punto o una fila de la tabla abre el detalle de ESE valor, con el
 * filtro aplicado, y se puede volver al reporte de antes. Son cuentas de presentación: el detalle lo pide al servidor el
 * mismo reporte con un filtro más (nada se calcula en el navegador, nada se guarda).
 */
export interface PasoDrill {
  /** «Canal: Web» */
  etiqueta: string;
  filtro: FilterClause;
}

/** Dimensiones de detalle por fuente: lo que se ve al abrir un valor. Otras fuentes usan la primera dimensión distinta. */
const DETALLE_POR_FUENTE: Record<string, string[]> = {
  orders: ['nro_pedido', 'cliente_nombre', 'estado_proceso'],
};

export function dimensionesDeDetalle(fuente: string, clic: string, disponibles: string[], ya: string[] = []): string[] {
  const elegidas = (DETALLE_POR_FUENTE[fuente] || []).filter((d) => d !== clic && disponibles.includes(d) && !ya.includes(d));
  if (elegidas.length) return elegidas;
  const otra = disponibles.find((d) => d !== clic && !ya.includes(d));
  return otra ? [otra] : [];
}

/** El valor de la dimensión `campo` en la fila `i` del resultado (o undefined si no existe). */
export function valorDeFila(result: ReportResult | null, i: number, campo: string): unknown {
  if (!result || !Array.isArray(result.rows) || i < 0 || i >= result.rows.length) return undefined;
  return (result.rows[i] as Record<string, unknown>)[campo];
}

/** Columna de dimensión a la que se le aplica el filtro cuando se hace clic: la primera de filas. */
export function columnaDeClic(result: ReportResult | null): ReportColumn | null {
  const c = result?.columns?.find((x) => x.type === 'dimension');
  return c || null;
}

/** Un valor vacío o la fila «Otros» / total no se puede abrir. */
export function sePuedeAbrir(valor: unknown, otros = 'Otros'): boolean {
  if (valor === undefined || valor === null) return false;
  const t = String(valor).trim();
  return t !== '' && t !== otros && t !== '(vacío)' && !/^total$/i.test(t);
}

/**
 * La especificación del detalle: el reporte con los filtros de la pila y el detalle por filas. `idDeColumna` traduce la
 * columna del resultado al id de dimensión de la fuente (`claveFormula`/`id` si la trae; si no, el nombre del campo).
 */
export function especificacionDeDrill(base: ReportSpec, pila: PasoDrill[], disponibles: string[]): ReportSpec {
  const clic = pila.length ? pila[pila.length - 1].filtro.field : '';
  const ya = pila.map((p) => p.filtro.field);
  const filas = dimensionesDeDetalle(base.source, clic, disponibles, ya).map((id) => ({ id }));
  return {
    ...base,
    rows: filas.length ? filas : base.rows,
    cols: [],
    filters: [...(base.filters || []), ...pila.map((p) => p.filtro)],
    limit: Math.min(base.limit || 500, 500),
  };
}

/** Agrega un paso a la pila; si ya hay un paso sobre el mismo campo, lo reemplaza (no se apilan dos filtros del mismo campo). */
export function apilar(pila: PasoDrill[], paso: PasoDrill): PasoDrill[] {
  return [...pila.filter((p) => p.filtro.field !== paso.filtro.field), paso];
}

/** Camino de migas: «Reporte › Canal: Web › Estado: Entregado». */
export function migas(nombre: string, pila: PasoDrill[]): string[] {
  return [nombre, ...pila.map((p) => p.etiqueta)];
}

/** Quita el último paso (volver). */
export function volverUno(pila: PasoDrill[]): PasoDrill[] {
  return pila.slice(0, -1);
}

export function pasoDeClic(campo: string, etiquetaCampo: string, valor: unknown): PasoDrill {
  const v = typeof valor === 'number' ? valor : String(valor);
  return { etiqueta: `${etiquetaCampo}: ${v}`, filtro: { field: campo, op: 'eq', value: v } };
}
