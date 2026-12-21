import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, timeout } from 'rxjs/operators';
import { BaseService } from '../../shared/services/base.service';

/** Eventos del comprador (RADIAN) de una factura emitida con la DIAN directa (ticket 1273). */
export interface RadianEvent { code: string; name: string; date: string | null; time: string | null; reasonCode: string | null; reason: string | null; }
export interface RadianDocument {
  supported: boolean; enabled: boolean; missing: string[]; number?: string; eventos: RadianEvent[];
  status: 'sinEventos' | 'acusada' | 'recibida' | 'aceptada' | 'aceptadaTacita' | 'tituloValor' | 'reclamada'; tituloValor: boolean;
}
export interface RadianSummary {
  supported: boolean; enabled: boolean; missing: string[];
  reclamadas?: { cufe: string; number: string; reason: string | null; date: string | null }[]; tituloValor?: number; conEventos?: number;
}

/** Facturas de proveedores recibidas (ticket 1265). */
export type ReceivedStatus = 'received' | 'acknowledged' | 'goodsReceived' | 'accepted' | 'claimed';
export interface ReceivedInvoice {
  id: string; number: string; cufe: string; supplier: { nit: string; dv: string | null; name: string | null };
  issueDate: string | null; dueDate: string | null; currency: string; totals: { payable: number; tax: number; lineExtension: number };
  status: ReceivedStatus; overdue: boolean; dianVerified: boolean | null; allowedEvents: string[]; orderRef: string | null;
  purchase: { orderId: string } | null; events: { code: string; name: string; status: string; error?: string }[];
  lines?: { description: string | null; quantity: number | null; unitPrice: number | null; lineTotal: number | null }[];
}
export interface ReceivedList { items: ReceivedInvoice[]; summary: { total: number; toPay: number; overdue: number; toPayValue: number } }
export interface PurchaseProposal { id: string; number: string; supplier: string; state: string; expected: number; invoiced: number; toInvoice: number; difference: number; reason: 'nit' | 'name' }

/** Qué le falta al comercio para cada documento de la DIAN directa (ticket 1268). */
export interface DocReadiness { ready: boolean; missing: string[] }
export interface Readiness { supported: boolean; numberings?: { key: string; prefix: string; resolutionNumber: string; validTo: string | null; remaining: number }[]; documents: Record<'invoice' | 'support' | 'supportAdjust' | 'pos' | 'events', DocReadiness> }

/** Asistente de habilitación y consumo del mes (ticket 1268). */
export interface EnablementStep { id: string; state: 'done' | 'current' | 'pending'; detail: string | null }
export interface Enablement {
  supported: boolean; steps: EnablementStep[]; next: string | null; complete: boolean; plan: string;
  usage: { month: string; total: number; byType: Record<string, number>; limit: number | null; percent: number | null; nearLimit: boolean; overLimit: boolean };
}

/** Documento soporte y su nota de ajuste (ticket 1272). */
export interface SupportItem { description: string; quantity: number; unitPrice: number; taxRate: 0 | 5 | 19 }
export interface SupportBody {
  supplier: { documentType: 'NIT' | 'CC' | 'EXT'; countryCode?: string; documentNumber: string; name: string; email?: string; address?: string; city?: string; department?: string; municipalityCode?: string };
  items: SupportItem[]; payment: { meansId: '1' | '2'; meansCode: string; dueDate?: string };
}
export interface SpecialDocument {
  id: string | null; type: 'supportDocument' | 'supportAdjustment' | 'posTicket'; status: 'accepted' | 'rejected' | 'processing' | 'failed' | 'uncertain';
  number: string | null; cufe: string | null; issueDate: string | null; amount: number | null; customer: { nombre: string; documento: string } | null;
  reference: { number: string } | null; requestId: string; createdAt?: string; error?: string | null;
}
export interface PayrollInfo { mode: 'connect'; emits: boolean; providers: { id: string; connected: boolean }[] }

/** Servicios nuevos de facturación electrónica con la DIAN directa que no pertenecen al compositor de facturas. */
@Injectable({ providedIn: 'root' })
export class DianExtraService extends BaseService {
  constructor(http: HttpClient) { super(http); }
  private unwrap<T>() {
    return map((r: { success: boolean; data: T; message?: string }) => {
      if (!r.success) throw new Error(r.message || 'No pudimos completar la consulta.');
      return r.data;
    });
  }
  radianSummary() {
    return this.get<{ success: boolean; data: RadianSummary }>('/v1/accounting/dian/events/summary').pipe(timeout(20000), this.unwrap<RadianSummary>());
  }
  radianDocument(number: string) {
    return this.get<{ success: boolean; data: RadianDocument }>('/v1/accounting/dian/documents/' + encodeURIComponent(number) + '/events').pipe(timeout(20000), this.unwrap<RadianDocument>());
  }
  radianRefresh(number: string) {
    return this.post<{ success: boolean; data: RadianDocument }>('/v1/accounting/dian/documents/' + encodeURIComponent(number) + '/events/refresh', {}).pipe(timeout(60000), this.unwrap<RadianDocument>());
  }
  receivedList(status = 'all') {
    return this.get<{ success: boolean; data: ReceivedList }>('/v1/accounting/dian/received?status=' + encodeURIComponent(status)).pipe(timeout(30000), this.unwrap<ReceivedList>());
  }
  receivedDetail(id: string) {
    return this.get<{ success: boolean; data: ReceivedInvoice }>('/v1/accounting/dian/received/' + encodeURIComponent(id)).pipe(timeout(30000), this.unwrap<ReceivedInvoice>());
  }
  receivedUpload(fileBase64: string) {
    return this.post<{ success: boolean; data: { id: string; duplicate: boolean; invoice: ReceivedInvoice } }>('/v1/accounting/dian/received', { fileBase64 }).pipe(timeout(60000), this.unwrap<{ id: string; duplicate: boolean; invoice: ReceivedInvoice }>());
  }
  receivedEvent(id: string, code: string, reasonCode?: string) {
    return this.post<{ success: boolean; data: { invoice: ReceivedInvoice } }>('/v1/accounting/dian/received/' + encodeURIComponent(id) + '/events', { code, ...(reasonCode ? { reasonCode } : {}) }).pipe(timeout(90000), this.unwrap<{ invoice: ReceivedInvoice }>());
  }
  receivedMatches(id: string) {
    return this.get<{ success: boolean; data: { proposals: PurchaseProposal[]; inventoryNote: string } }>('/v1/accounting/dian/received/' + encodeURIComponent(id) + '/purchase-matches').pipe(timeout(30000), this.unwrap<{ proposals: PurchaseProposal[]; inventoryNote: string }>());
  }
  receivedLink(id: string, purchaseOrderId: string) {
    return this.post<{ success: boolean; data: { invoice: ReceivedInvoice } }>('/v1/accounting/dian/received/' + encodeURIComponent(id) + '/link-purchase', { purchaseOrderId }).pipe(timeout(30000), this.unwrap<{ invoice: ReceivedInvoice }>());
  }
  readiness(caja = 'default') {
    return this.get<{ success: boolean; data: Readiness }>('/v1/accounting/dian/readiness?caja=' + encodeURIComponent(caja)).pipe(timeout(20000), this.unwrap<Readiness>());
  }
  supportList() {
    return this.get<{ success: boolean; data: { items: SpecialDocument[] } }>('/v1/accounting/dian/support-documents').pipe(timeout(30000), this.unwrap<{ items: SpecialDocument[] }>());
  }
  supportCreate(requestId: string, body: SupportBody) {
    return this.post<{ success: boolean; data: { duplicate: boolean; document: SpecialDocument } }>('/v1/accounting/dian/support-documents/' + requestId, body).pipe(timeout(120000), this.unwrap<{ duplicate: boolean; document: SpecialDocument }>());
  }
  supportAdjust(requestId: string, body: { documentNumber: string; correction: { code: string; description: string } }) {
    return this.post<{ success: boolean; data: { duplicate: boolean; document: SpecialDocument } }>('/v1/accounting/dian/support-adjustments/' + requestId, body).pipe(timeout(120000), this.unwrap<{ duplicate: boolean; document: SpecialDocument }>());
  }
  payroll() {
    return this.get<{ success: boolean; data: PayrollInfo }>('/v1/accounting/dian/payroll').pipe(timeout(20000), this.unwrap<PayrollInfo>());
  }
  posTicket(orderId: string, caja = 'default') {
    return this.post<{ success: boolean; data: { duplicate: boolean; document: SpecialDocument } }>('/v1/accounting/dian/pos-tickets/' + encodeURIComponent(orderId), { caja }).pipe(timeout(120000), this.unwrap<{ duplicate: boolean; document: SpecialDocument }>());
  }
  posList() {
    return this.get<{ success: boolean; data: { items: SpecialDocument[] } }>('/v1/accounting/dian/pos-tickets').pipe(timeout(30000), this.unwrap<{ items: SpecialDocument[] }>());
  }
  enablement() {
    return this.get<{ success: boolean; data: Enablement }>('/v1/accounting/dian/enablement').pipe(timeout(30000), this.unwrap<Enablement>());
  }
  setNoInvoice(orderId: string, noInvoice: boolean) {
    return this.put<{ success: boolean; data: { noInvoiceRequested: boolean } }>('/v1/accounting/dian/pos-orders/' + encodeURIComponent(orderId) + '/no-invoice', { noInvoice }).pipe(timeout(30000), this.unwrap<{ noInvoiceRequested: boolean }>());
  }
  /** Ticket 1278: facturas recurrentes. */
  recurringList() { return this.get<{ success: boolean; data: { items: RecurringInvoice[] } }>('/v1/accounting/dian/recurring').pipe(timeout(30000), this.unwrap<{ items: RecurringInvoice[] }>()); }
  recurringCreate(body: unknown) { return this.post<{ success: boolean; data: RecurringInvoice }>('/v1/accounting/dian/recurring', body).pipe(timeout(30000), this.unwrap<RecurringInvoice>()); }
  recurringUpdate(id: string, body: unknown) { return this.put<{ success: boolean; data: RecurringInvoice }>('/v1/accounting/dian/recurring/' + encodeURIComponent(id), body).pipe(timeout(30000), this.unwrap<RecurringInvoice>()); }
  recurringDelete(id: string) { return this.delete<{ success: boolean; data: { id: string } }>('/v1/accounting/dian/recurring/' + encodeURIComponent(id)).pipe(timeout(30000), this.unwrap<{ id: string }>()); }
  recurringRun() { return this.post<{ success: boolean; data: { creadas: number; emitidas: number; errores: number } }>('/v1/accounting/dian/recurring/run', {}).pipe(timeout(120000), this.unwrap<{ creadas: number; emitidas: number; errores: number }>()); }
  retryQueue() {
    return this.post<{ success: boolean; data: { revisados: number; aceptados: number; enCola: number; rechazados: number } }>('/v1/accounting/dian/pos-tickets/retry-queue', {}).pipe(timeout(120000), this.unwrap<{ revisados: number; aceptados: number; enCola: number; rechazados: number }>());
  }
  convertPosTicket(orderId: string) {
    return this.post<{ success: boolean; data: { converted: boolean; queued?: boolean; adjustment: string | null; review?: { requestId: string } | null; warning?: string | null; message?: string } }>('/v1/accounting/dian/pos-tickets/' + encodeURIComponent(orderId) + '/convert', {}).pipe(timeout(120000), this.unwrap<{ converted: boolean; queued?: boolean; adjustment: string | null; review?: { requestId: string } | null; warning?: string | null; message?: string }>());
  }
}

export interface RecurringInvoice { id: string; name: string; status: 'active' | 'paused'; mode: 'draft' | 'auto'; frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly'; nextRunDate: string; lastRunDate: string | null; lastRequestId: string | null; lastError: string | null; runs: number; customerId: string; items: number; }
