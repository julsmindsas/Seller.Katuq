export interface ManualInvoiceItem {
  description: string;
  reference: string;
  quantity: number;
  unitPrice: number;
  /** 0, 5 o 19 (IVA); con `taxType` 'excluido' o 'inc' va 0 y manda el tipo. */
  taxRate: number;
  discountPercent?: number;
  /** FE-08: 'excluido' (sin IVA por ley, ZZ) o 'inc' (impuesto al consumo con `incRate`). Sin él, IVA por tarifa. */
  taxType?: 'iva' | 'excluido' | 'inc';
  incRate?: number;
  /** FE-19: unidad de medida DIAN (UN/ECE); 'EA' = unidad. */
  unitCode?: string;
}

export interface InvoiceConcept {
  id: string;
  description: string;
  reference: string;
  unitPrice: number;
  taxRate: number;
  source: 'saved' | 'history';
}

export interface ManualInvoice {
  customerId: string;
  billingProfile: number;
  addressIndex?: number;
  items: ManualInvoiceItem[];
  payment: { meansId: string; meansCode: string; dueDate?: string };
  adjustments?: FiscalAdjustments;
}

export interface HowToPayOptions { metodos: { id: string; nombre: string; conTexto: boolean; enFacturas: boolean; codigoDian: string }[]; enLinea: boolean; pasarelas: { id: string; nombre: string }[]; }
export type RetentionType = 'reteFuente' | 'reteIva' | 'reteIca';
/** FE-08 / FE-19: ajustes fiscales opcionales de la factura (el servidor valida cada uno). */
export interface FiscalAdjustments {
  retentions?: { type: RetentionType; percent: number }[];
  prepaid?: { id: string; amount: number; date?: string }[];
  export?: { currency: string; rate: number; countryCode: string };
  globalDiscountPercent?: number;
  charge?: { reason: 'Transporte' | 'Seguro' | 'Otros cargos'; amount: number };
  /** FE-19 (ticket 1278) */
  copyEmails?: string[]; seller?: string; costCenter?: string; numberingKey?: string;
  /** Ticket 1732: qué formas de pago del comercio salen en «Cómo pagar». */
  howToPay?: { methods: string[]; online: boolean };
  payments?: { meansCode: string; amount: number }[];
}

export const UNIT_OPTIONS = [
  { code: 'EA', label: 'Unidad' }, { code: 'KGM', label: 'Kilogramo' }, { code: 'GRM', label: 'Gramo' }, { code: 'LTR', label: 'Litro' },
  { code: 'MTR', label: 'Metro' }, { code: 'MTK', label: 'Metro cuadrado' }, { code: 'HUR', label: 'Hora' }, { code: 'DAY', label: 'Día' },
  { code: 'MON', label: 'Mes' }, { code: 'SET', label: 'Juego' }, { code: 'PR', label: 'Par' }, { code: 'BX', label: 'Caja' }, { code: 'DZN', label: 'Docena' },
];
export const RETENTION_LABELS: Record<RetentionType, string> = { reteFuente: 'ReteFuente', reteIva: 'ReteIVA', reteIca: 'ReteICA' };
export const CHARGE_REASONS = ['Transporte', 'Seguro', 'Otros cargos'];

export const MAX_INVOICE_OBSERVATIONS_LENGTH = 1000;
/**
 * D-623 fase 1: la orden de compra del cliente viaja como la primera línea de las observaciones. Como las
 * observaciones, queda en el documento DIAN (el XML las escribe en `cbc:Note` y el PDF las imprime), así que el
 * comprador la ve. Lo que NO hay es un elemento propio (`OrderReference`): no cambia la estructura del XML.
 */
export const MAX_PURCHASE_ORDER_LENGTH = 50;
export const PURCHASE_ORDER_PREFIX = 'Orden de compra: ';
export const CREDIT_TERM_OPTIONS = [30, 60, 90];
export const MAX_CREDIT_DAYS = 365;
export type InvoiceSelection = ({ source: 'manual'; invoice: ManualInvoice } | { source: 'order'; orderId: string }) & {
  observations?: string;
};

export interface InvoicePreview {
  fingerprint: string;
  customerId?: string;
  orderRef?: string;
  observations?: string;
  customer: {
    name: string; documentNumber: string; email: string; dv?: string;
    address?: { line: string; city: string; department: string };
  };
  lines: { id: number; description: string; quantity: number; unitPrice: number;
    lineExtension: number; ivaPct: number; taxAmount: number; discountPercent?: number; discountAmount?: number }[];
  totals: { lineExtension: number; taxTotal: number; allowanceTotal: number; chargeTotal: number; payable: number;
    incTotal?: number; prepaidTotal?: number; retentionTotal?: number; netPayable?: number };
  retentions?: { type: string; name: string; percent: number; base: number; amount: number }[];
  export?: { currency: string; rate: number };
  payment: { meansId: string; meansCode: string; dueDate?: string };
}

export interface InvoiceCustomer {
  id: string; name: string; documentNumber: string;
  billingProfiles: { index: number; label: string }[];
  addresses: { index: number; label: string }[];
  fiscal: { documentType: string; documentNumber: string; name: string; email: string;
    address: string; municipalityCode: string; city: string; department: string };
}

export interface InvoiceRequest {
  requestId: string;
  status: 'draft' | 'ready' | 'processing' | 'accepted' | 'rejected' | 'failed' | 'uncertain';
  source: 'manual' | 'order';
  preview: InvoicePreview;
  orderId?: string;
  invoice?: { number?: string; cufe?: string; invoiceId?: string; artifactsAvailable?: boolean;
    emailDelivery?: { requested: boolean; sent: boolean; recipient?: string; messageId?: string; error?: string } };
  delivery?: { requested: boolean; ready: boolean; message: string };
  message?: string;
  selection?: InvoiceSelection;
  version?: number;
  /** Ticket 1480: facturas aceptadas recientes del mismo cliente y valor (solo aviso). */
  posiblesDuplicados?: { number: string; issueDate: string | null; amount: number }[];
}

export interface InvoiceDraftSummary {
  requestId: string; status: 'draft' | 'ready'; title: string; updatedAt: string;
  source: 'manual' | 'order'; total: number | null;
}

export const PAYMENT_METHODS = [
  { code: '10', label: 'Efectivo' },
  { code: '42', label: 'Consignación bancaria' },
  { code: '47', label: 'Transferencia débito bancaria' },
  { code: '48', label: 'Tarjeta de crédito' },
  { code: '49', label: 'Tarjeta débito' },
];

// Mismo redondeo por línea que ublInvoiceMapper; el servidor confirma el total.
export function invoiceTotals(items: ManualInvoiceItem[], adj?: FiscalAdjustments | null): { subtotal: number; tax: number; total: number; discount: number; inc: number; charge: number; prepaid: number; payable: number; retention: number; net: number } {
  const round = (value: number) => Math.round(value * 100) / 100;
  const global = Math.min(99.99, Math.max(0, Number(adj?.globalDiscountPercent) || 0));
  let subtotal = 0;
  let tax = 0;
  let discount = 0;
  let inc = 0;
  for (const item of items) {
    const gross = round((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0));
    // El descuento general se compone con el de la línea, igual que en el servidor: 1 − (1 − d)(1 − g).
    const own = Math.min(99.99, Math.max(0, Number(item.discountPercent) || 0));
    const pct = global ? Math.min(99.99, round(100 - (100 - own) * (100 - global) / 100)) : own;
    const reduction = round(gross * pct / 100);
    const base = round(gross - reduction);
    discount += reduction;
    subtotal += base;
    if (item.taxType === 'inc') inc += round(base * (Number(item.incRate) || 0) / 100);
    else if (item.taxType !== 'excluido') tax += round(base * (Number(item.taxRate) || 0) / 100);
  }
  subtotal = round(subtotal); tax = round(tax); inc = round(inc);
  const total = round(subtotal + tax + inc);
  const charge = round(Number(adj?.charge?.amount) || 0);
  const prepaid = round((adj?.prepaid || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
  const payable = round(total + charge - prepaid);
  // Retenciones informativas (Anexo Técnico FEV 1.9): ReteFuente y ReteICA sobre el subtotal; ReteIVA sobre el IVA. No cambian lo que se paga en la factura.
  const retention = round((adj?.retentions || []).reduce((sum, r) => sum + round((r.type === 'reteIva' ? tax : subtotal) * (Number(r.percent) || 0) / 100), 0));
  return { subtotal, tax, total, discount: round(discount), inc, charge, prepaid, payable, retention, net: round(payable - retention) };
}

/** Fecha de hoy en Colombia (UTC-5) como 'AAAA-MM-DD'; mismo criterio del servidor para «de hoy en adelante». */
export function todayInColombia(now: number = Date.now()): string {
  return new Date(now - 5 * 3600000).toISOString().slice(0, 10);
}

const DAY_MS = 86400000;
const isoDay = (date: string): number => Date.parse(date + 'T00:00:00Z');

/** Vencimiento = hoy en Colombia + `days` días. Devuelve '' si los días no son un entero de 1 a 365. */
export function dueDateFromDays(days: unknown, now: number = Date.now()): string {
  const value = typeof days === 'string' && days.trim() !== '' ? Number(days) : days;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_CREDIT_DAYS) return '';
  return new Date(isoDay(todayInColombia(now)) + value * DAY_MS).toISOString().slice(0, 10);
}

/** Días entre hoy (Colombia) y el vencimiento; null si la fecha no es válida o ya pasó. */
export function daysUntilDue(dueDate: string | null | undefined, now: number = Date.now()): number | null {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const diff = Math.round((isoDay(dueDate) - isoDay(todayInColombia(now))) / DAY_MS);
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

/** '' si la orden de compra es válida (vacía, hasta 50 caracteres, una sola línea y sin controles). */
export function purchaseOrderProblem(value: string | null | undefined): '' | 'length' | 'chars' {
  const text = String(value ?? '').trim();
  if (text.length > MAX_PURCHASE_ORDER_LENGTH) return 'length';
  // Una sola línea y texto admitido por XML 1.0, igual que las observaciones.
  return /[\u0000-\u001F\u007F]|[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text) ? 'chars' : '';
}

/** Observaciones que viajan al servidor y al documento DIAN (nota del XML y PDF): «Orden de compra: X» arriba y el texto del comercio debajo. */
export function composeObservations(purchaseOrder: string | null | undefined, observations: string): string {
  const order = String(purchaseOrder ?? '').trim();
  const text = observations.trim();
  if (!order) return text;
  return PURCHASE_ORDER_PREFIX + order + (text ? '\n' + text : '');
}

/** Inverso de `composeObservations`: separa la primera línea «Orden de compra: X» del resto. */
export function splitObservations(composed: string | null | undefined): { purchaseOrder: string; observations: string } {
  const text = String(composed ?? '');
  const match = /^Orden de compra: ([^\n]{1,50})(?:\n([\s\S]*))?$/.exec(text);
  if (!match || purchaseOrderProblem(match[1])) return { purchaseOrder: '', observations: text };
  return { purchaseOrder: match[1].trim(), observations: match[2] ?? '' };
}

/** D-711: factura de membresía de Katuq pendiente de enviar a la DIAN (solo la ve un Super Administrador de Julsmind). */
export interface MembresiaPendiente {
  cuentaId: string;
  orderId: string | null;
  nroPedido: string | null;
  comercio: string | null;
  requestId: string | null;
  periodoVentas: { desde: string | null; hasta: string | null };
  corte: string | null;
  montoCOP: number;
  estadoCuenta?: string;
  formaPago: 'contado' | 'credito' | null;
  medioPago: string | null;
  vencimiento: string | null;
  descripcion: string | null;
  observaciones: string | null;
  editada: boolean;
  plan?: string | null;
  /** Ticket 1726: día en que sale sola (AAAA-MM-DD). */
  programada?: string | null;
  tienePagos?: boolean;
  /** Falló o la rechazó la DIAN: sigue en la lista con su motivo. */
  problema?: string | null;
}

export interface MembresiasPendientes { items: MembresiaPendiente[]; automatico: boolean; }

/** Ticket 1727: factura libre del mismo comercio que puede cubrir la cuenta. */
export interface FacturaDelComercio { id: string; numero: string; fecha: string; total: number; saldo: number; pagada: boolean; }

export interface EnvioMembresia { cuentaId: string; estado: string; numero: string | null; mensaje: string | null; }

/** Ticket 1727: qué pasa con los próximos cobros del comercio al descartar una cuenta. */
export interface SiguienteCobro { tipo: 'seguir' | 'desde' | 'no_facturar'; fecha?: string; }

export interface MembresiaCambios {
  formaPago?: 'contado' | 'credito';
  medioPago?: string;
  vencimiento?: string | null;
  descripcion?: string;
  observaciones?: string;
  valor?: number;
  desde?: string;
  hasta?: string;
  plan?: string;
}

/**
 * Ticket 1483 (D-620, paso A): el IVA de la factura revisada, agrupado por tarifa y con su base.
 * Sale de las líneas que ya devolvió el servidor; si la suma no da el IVA total, devuelve vacío
 * y la pantalla muestra solo el total.
 */
export function ivaPorTarifa(preview: InvoicePreview | null): { tarifa: number; base: number; iva: number }[] {
  if (!preview || !Array.isArray(preview.lines) || !preview.lines.length) return [];
  const round = (value: number) => Math.round(value * 100) / 100;
  const grupos = new Map<number, { tarifa: number; base: number; iva: number }>();
  for (const line of preview.lines) {
    const tarifa = Number(line.ivaPct);
    if (!Number.isFinite(tarifa)) return [];
    const grupo = grupos.get(tarifa) || { tarifa, base: 0, iva: 0 };
    grupo.base = round(grupo.base + (Number(line.lineExtension) || 0));
    grupo.iva = round(grupo.iva + (Number(line.taxAmount) || 0));
    grupos.set(tarifa, grupo);
  }
  const filas = Array.from(grupos.values()).sort((a, b) => a.tarifa - b.tarifa);
  const suma = round(filas.reduce((total, fila) => total + fila.iva, 0));
  return Math.abs(suma - (Number(preview.totals?.taxTotal) || 0)) <= 0.01 ? filas : [];
}
