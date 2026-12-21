/**
 * Aviso antes de una consulta pesada (ticket 1348, D-551 6.8, design D5). Funciones PURAS.
 *
 * Antes de correr un reporte de pedidos sin período, o con un período de más de 90 días, el constructor
 * pregunta al servidor cuántos registros traería (`POST /v1/reports/estimar`, que solo cuenta). Si el
 * servidor dice «pesada», la pantalla avisa con el filtro sugerido (el mes en curso) a un clic.
 * Si no se puede estimar, se corre sin aviso: nunca se inventa una cifra.
 */
import { esDia } from './periodos';

export const DIAS_SIN_ESTIMAR = 90;

export interface EstimacionConsulta {
  registros: number | null;
  pesada: boolean;
  filtroSugerido: { periodo: { desde: string; hasta: string; base: 'entrega' | 'creacion' | 'factura' } } | null;
}

export interface AvisoPesada {
  /** «120.000», con puntos de miles. */
  registros: string;
  desde: string;
  hasta: string;
  base: 'entrega' | 'creacion' | 'factura';
}

const MS_DIA = 24 * 60 * 60 * 1000;

/** ¿Vale la pena preguntar cuántos registros trae? Solo pedidos, sin período o con más de 90 días. */
export function necesitaEstimar(spec: { source?: string; periodo?: { desde?: string; hasta?: string } | null } | null): boolean {
  if (!spec || spec.source !== 'orders') return false;
  const p = spec.periodo;
  if (!p || !esDia(p.desde) || !esDia(p.hasta)) return true;
  const dias = Math.round((Date.parse(`${p.hasta}T00:00:00Z`) - Date.parse(`${p.desde}T00:00:00Z`)) / MS_DIA) + 1;
  return dias > DIAS_SIN_ESTIMAR;
}

/** Miles con punto, como se lee en Colombia. */
export function conMiles(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** El aviso a mostrar, o null si la consulta no es pesada o el servidor no dio filtro válido. */
export function avisoDeConsultaPesada(est: EstimacionConsulta | null | undefined): AvisoPesada | null {
  if (!est || est.pesada !== true || !Number.isFinite(est.registros as number)) return null;
  const p = est.filtroSugerido?.periodo;
  if (!p || !esDia(p.desde) || !esDia(p.hasta)) return null;
  return { registros: conMiles(est.registros as number), desde: p.desde, hasta: p.hasta, base: p.base === 'creacion' || p.base === 'factura' ? p.base : 'entrega' };
}
