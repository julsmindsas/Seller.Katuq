import { escaparHtml } from './escapar-html';

/**
 * Tooltip de la referencia `OSM-<número>` de un pedido enviado a Guía Cereza:
 * estado allá, transportadora, última novedad y última consulta.
 *
 * `lastNote` llega de dos formas: un texto (aviso de Cereza) o la lista completa
 * de notas del pedido (consulta cada 30 min), que mezcla datos `{ name, value }`
 * con novedades `{ note, status, created_at }`. El tooltip es HTML: todo dato
 * que venga de Cereza se escapa.
 */
const ESTADOS: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  processing: 'En producción',
  shipped: 'Despachado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

function fecha(valor: any): string {
  if (!valor) { return ''; }
  const segundos = valor?._seconds ?? valor?.seconds;
  const d = segundos != null ? new Date(segundos * 1000) : new Date(valor);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
}

function texto(valor: any): string {
  return typeof valor === 'string' || typeof valor === 'number' ? String(valor).trim() : '';
}

function leerNotas(lastNote: any): { transportadora: string; novedad: string } {
  if (!Array.isArray(lastNote)) {
    return { transportadora: '', novedad: texto(lastNote) };
  }
  let transportadora = '';
  let novedad = '';
  let masReciente = '';
  for (const n of lastNote) {
    if (texto(n)) { novedad = texto(n); continue; }
    if (texto(n?.name).toLowerCase() === 'transportadora') { transportadora = texto(n.value); }
    const creada = texto(n?.created_at);
    if (texto(n?.note) && creada >= masReciente) {
      novedad = texto(n.note);
      masReciente = creada;
    }
  }
  return { transportadora, novedad };
}

/** @param osmosis `integrations.osmosis` del pedido */
export function tooltipCereza(osmosis: any): string {
  if (!osmosis) { return ''; }
  const parts: string[] = ['<strong>Guía Cereza</strong>'];
  if (osmosis.status) {
    const estado = ESTADOS[String(osmosis.status).toLowerCase()] || osmosis.status;
    parts.push(`Estado: <b>${escaparHtml(estado)}</b>`);
  }
  const { transportadora, novedad } = leerNotas(osmosis.lastNote);
  if (transportadora) { parts.push(`Transportadora: ${escaparHtml(transportadora)}`); }
  if (novedad) { parts.push(`Última novedad: ${escaparHtml(novedad)}`); }
  const consulta = fecha(osmosis.lastStatusSync);
  if (consulta) { parts.push(`Última consulta: ${consulta}`); }
  return parts.join('<br>');
}
