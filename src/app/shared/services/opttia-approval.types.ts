/**
 * Tarjeta de aprobación de un cambio de estado de pedido hecha desde el chat de Opttia.
 * El comprobante firmado viaja solo en memoria: la vista nunca lo recibe.
 */

/** Nombre del evento que el ADK emite al Seller. Es el único lugar donde está escrito. */
export const OPTTIA_APPROVAL_EVENT = 'katuq:APPROVAL_PROPOSAL';
export const OPTTIA_APPROVAL_TOOL = 'update_order_status';
export const OPTTIA_APPROVAL_STATES = ['Empacado', 'ParaDespachar', 'EnDespacho', 'Despachado'] as const;
export type OpttiaApprovalState = typeof OPTTIA_APPROVAL_STATES[number];

export interface OpttiaApprovalArguments {
  nroPedido: string;
  newStatus: OpttiaApprovalState;
  observaciones?: string;
}

export interface OpttiaApprovalDisplay {
  titulo: string;
  etiqueta: string;
  estadoActual: string;
  estadoNuevo: string;
  resumen: string;
  efectos: string[];
  advertencias: string[];
  motivoEtiqueta: string | null;
  motivoMax: number;
}

export interface OpttiaApprovalCard {
  comprobante: string;
  argumentos: OpttiaApprovalArguments;
  display: OpttiaApprovalDisplay;
  expiresAt: string;
}

export interface OpttiaApprovalResult {
  status: 'aplicado' | 'ya_aplicado';
  nroPedido: string;
  estadoAnterior: string;
  estadoNuevo: string;
}

/** Vista sin capacidades privadas: puede enlazarse a la plantilla. */
export interface OpttiaApprovalView {
  status: 'review' | 'submitting' | 'done' | 'already' | 'retry' | 'uncertain' | 'failed' | 'cancelled' | 'expired' | 'revoked';
  display: OpttiaApprovalDisplay;
  expiresAt: string;
  result?: OpttiaApprovalResult;
  message?: string;
}

const MAX_COMPROBANTE = 16384;
const MAX_VIGENCIA_MS = 11 * 60 * 1000;

function texto(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length <= max ? value : null;
}

function lista(value: unknown, maxItems: number, maxLen: number): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const out: string[] = [];
  for (const item of value) {
    const t = texto(item, maxLen);
    if (t === null) return null;
    if (t.trim()) out.push(t);
  }
  return out;
}

/** Devuelve la tarjeta solo si es coherente; si algo no cuadra, no se muestra nada. */
export function parseApprovalCard(input: unknown): OpttiaApprovalCard | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const card = input as Record<string, any>;
  if (card.tipo !== 'pedido_estado' || card.herramienta !== OPTTIA_APPROVAL_TOOL) return null;
  if (typeof card.comprobante !== 'string' || !card.comprobante.trim() || card.comprobante.length > MAX_COMPROBANTE) return null;
  const args = card.argumentos;
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  if (Object.keys(args).some(key => !['nroPedido', 'newStatus', 'observaciones'].includes(key))) return null;
  const nro = typeof args.nroPedido === 'number' && Number.isSafeInteger(args.nroPedido) && args.nroPedido > 0
    ? String(args.nroPedido) : args.nroPedido;
  if (typeof nro !== 'string' || !nro.trim() || nro.length > 64) return null;
  if (!OPTTIA_APPROVAL_STATES.includes(args.newStatus)) return null;
  if (args.observaciones !== undefined && texto(args.observaciones, 500) === null) return null;
  const pedido = card.pedido;
  if (!pedido || typeof pedido !== 'object') return null;
  // La tarjeta debe decir lo mismo que lo que se va a aprobar.
  if (String(pedido.nroPedido) !== nro || pedido.estadoNuevo !== args.newStatus) return null;
  const etiqueta = texto(pedido.etiqueta, 120), actual = texto(pedido.estadoActual, 80);
  const titulo = texto(card.titulo, 160), resumen = texto(card.resumen, 300);
  const efectos = lista(card.efectos, 10, 300), advertencias = lista(card.advertencias, 10, 300);
  if (!etiqueta || !actual || !resumen || efectos === null || advertencias === null) return null;
  const vence = typeof card.venceEn === 'string' ? Date.parse(card.venceEn) : NaN;
  if (!Number.isFinite(vence) || vence <= Date.now() || vence > Date.now() + MAX_VIGENCIA_MS) return null;
  const motivo = card.motivo && typeof card.motivo === 'object' ? card.motivo : null;
  const motivoMax = motivo && Number.isSafeInteger(motivo.max) && motivo.max > 0 ? Math.min(motivo.max, 500) : 500;
  const argumentos: OpttiaApprovalArguments = { nroPedido: nro, newStatus: args.newStatus,
    ...(typeof args.observaciones === 'string' ? { observaciones: args.observaciones } : {}) };
  return {
    comprobante: card.comprobante, argumentos, expiresAt: new Date(vence).toISOString(),
    display: { titulo: titulo || 'Cambiar el estado del pedido', etiqueta, estadoActual: actual,
      estadoNuevo: args.newStatus, resumen, efectos, advertencias,
      motivoEtiqueta: motivo ? (texto(motivo.etiqueta, 80) || 'Motivo (opcional)') : null, motivoMax },
  };
}

export function parseApprovalResult(input: unknown): OpttiaApprovalResult | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Record<string, any>;
  if (value.success !== true || !['aplicado', 'ya_aplicado'].includes(value.status)) return null;
  const first = Array.isArray(value.pedidos) ? value.pedidos[0] : null;
  if (!first || typeof first !== 'object') return null;
  const nro = typeof first.nroPedido === 'number' ? String(first.nroPedido) : first.nroPedido;
  if (typeof nro !== 'string' || typeof first.estadoNuevo !== 'string') return null;
  return { status: value.status, nroPedido: nro,
    estadoAnterior: typeof first.estadoAnterior === 'string' ? first.estadoAnterior : '', estadoNuevo: first.estadoNuevo };
}
