import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, timeout } from 'rxjs/operators';
import { BaseService } from '../../../shared/services/base.service';
import { InvoiceConcept, InvoiceCustomer, InvoicePreview, InvoiceRequest, InvoiceSelection, ManualInvoice, InvoiceDraftSummary, MembresiasPendientes, MembresiaCambios, FacturaDelComercio, EnvioMembresia, SiguienteCobro, RetentionType, HowToPayOptions } from './invoice-composer.models';

@Injectable({ providedIn: 'root' })
export class DianInvoiceService extends BaseService {
  /** Ticket 1732: formas de pago del comercio que se pueden ofrecer en la factura. */
  howToPay() { return this.getSinLoader<{ data: HowToPayOptions }>('/v1/accounting/dian/how-to-pay').pipe(map((r) => r.data)); }
  constructor(http: HttpClient) { super(http); }
  searchConcepts(term: string) {
    return this.get<{ success: boolean; data: { items: InvoiceConcept[]; historyLimit: number } }>(
      '/v1/accounting/dian/invoice-concepts?q=' + encodeURIComponent(term),
    ).pipe(timeout(15000), this.unwrap<{ items: InvoiceConcept[]; historyLimit: number }>());
  }
  saveConcept(item: Pick<InvoiceConcept, 'description' | 'reference' | 'unitPrice' | 'taxRate'>) {
    return this.post<{ success: boolean; data: InvoiceConcept }>('/v1/accounting/dian/invoice-concepts', item)
      .pipe(timeout(15000), this.unwrap<InvoiceConcept>());
  }
  private unwrap<T>() {
    return map((response: { success: boolean; data: T; message?: string }) => {
      if (!response.success || !response.data) throw new Error(response.message || 'No pudimos completar la consulta.');
      return response.data;
    });
  }
  customer(id: string, billingProfile = -1, addressIndex?: number) {
    const query = '?billingProfile=' + billingProfile + (addressIndex == null ? '' : '&addressIndex=' + addressIndex);
    return this.get<{ success: boolean; data: InvoiceCustomer }>(
      '/v1/accounting/dian/invoice-customers/' + encodeURIComponent(id) + query,
    ).pipe(timeout(45000), this.unwrap<InvoiceCustomer>());
  }
  /** D-623 fase 1: medio de pago de la última factura libre aceptada del cliente (solo lectura). */
  lastPaymentMethod(customerId: string) {
    return this.get<{ success: boolean; data: { meansCode: string | null } }>(
      '/v1/accounting/dian/invoice-customers/' + encodeURIComponent(customerId) + '/last-payment-method',
    ).pipe(timeout(15000), this.unwrap<{ meansCode: string | null }>());
  }
  /** FE-08: retenciones de la última factura libre aceptada del cliente (sugerencia, solo lectura). */
  suggestedRetentions(customerId: string) {
    return this.get<{ success: boolean; data: { retentions: { type: RetentionType; percent: number }[] } }>(
      '/v1/accounting/dian/invoice-customers/' + encodeURIComponent(customerId) + '/suggested-retentions',
    ).pipe(timeout(15000), this.unwrap<{ retentions: { type: RetentionType; percent: number }[] }>());
  }
  /** FE-19: PDF de vista previa de la revisión (sin consecutivo ni envío). */
  previewPdf(requestId: string) {
    return this.get<{ success: boolean; data: { pdfBase64: string } }>(
      '/v1/accounting/dian/invoice-requests/' + encodeURIComponent(requestId) + '/preview-pdf',
    ).pipe(timeout(45000), this.unwrap<{ pdfBase64: string }>());
  }
  /** FE-19: copia una factura libre como borrador nuevo. */
  duplicate(requestId: string) {
    return this.post<{ success: boolean; data: InvoiceRequest }>(
      '/v1/accounting/dian/invoice-requests/' + encodeURIComponent(requestId) + '/duplicate', {},
    ).pipe(timeout(45000), this.unwrap<InvoiceRequest>());
  }
  drafts() {
    return this.get<{success: boolean; data: {items: InvoiceDraftSummary[]; limit: number}}>('/v1/accounting/dian/invoice-drafts')
      .pipe(timeout(45000), this.unwrap<{items: InvoiceDraftSummary[]; limit: number}>());
  }
  /** D-711: membresías de Katuq por enviar a la DIAN (el servidor exige Super Administrador de Julsmind). */
  membresiasPendientes() {
    return this.get<{success: boolean; data: MembresiasPendientes}>('/v1/accounting/dian/membresias/pendientes')
      .pipe(timeout(45000), this.unwrap<MembresiasPendientes>());
  }
  editarMembresia(cuentaId: string, cambios: MembresiaCambios) {
    return this.put<{success: boolean; data: {requestId: string}}>('/v1/accounting/dian/membresias/' + encodeURIComponent(cuentaId) + '/factura', cambios)
      .pipe(timeout(45000), this.unwrap<{requestId: string}>());
  }
  /** Tickets 1726 y 1727: acciones sobre las cuentas de membresía. Solo Super Administrador de Julsmind (lo exige el servidor). */
  private membresia<T>(metodo: 'post' | 'put', ruta: string, cuerpo: any, espera = 45000) {
    const url = '/v1/accounting/dian/membresias/' + ruta;
    const r = metodo === 'post' ? this.post<{success: boolean; data: T}>(url, cuerpo) : this.put<{success: boolean; data: T}>(url, cuerpo);
    return r.pipe(timeout(espera), this.unwrap<T>());
  }
  descartarMembresia(cuentaId: string, motivo: string, siguiente: SiguienteCobro) {
    return this.membresia<{proximoCobro: string | null}>('post', encodeURIComponent(cuentaId) + '/descartar', {motivo, siguiente});
  }
  facturasDeMembresia(cuentaId: string) {
    return this.get<{success: boolean; data: {valor: number; facturas: FacturaDelComercio[]}}>('/v1/accounting/dian/membresias/' + encodeURIComponent(cuentaId) + '/facturas')
      .pipe(timeout(45000), this.unwrap<{valor: number; facturas: FacturaDelComercio[]}>());
  }
  membresiaYaFacturada(cuentaId: string, facturaId: string) {
    return this.membresia<{factura: string; cerrada: boolean}>('post', encodeURIComponent(cuentaId) + '/ya-facturada', {facturaId});
  }
  programarMembresia(cuentaId: string, fecha: string | null) {
    return this.membresia<{programada: string | null}>('put', encodeURIComponent(cuentaId) + '/programar', {fecha});
  }
  /** Cada factura va a la DIAN una por una: varias tardan. */
  enviarMembresias(cuentas: string[]) {
    return this.membresia<{enviadas: number; total: number; resultados: EnvioMembresia[]}>('post', 'enviar', {cuentas, confirmado: true}, 300000);
  }
  automaticoMembresias(automatico: boolean) {
    return this.membresia<{automatico: boolean}>('put', 'automatico', {automatico});
  }
  saveDraft(requestId: string, invoice: ManualInvoice, version: number, observations?: string) {
    return this.put<{success: boolean; data: InvoiceRequest}>('/v1/accounting/dian/invoice-drafts/' + encodeURIComponent(requestId),
      {source: 'manual', invoice, version, ...(observations ? {observations} : {})}).pipe(timeout(45000), this.unwrap<InvoiceRequest>());
  }
  createReview(requestId: string, selection: InvoiceSelection, draftVersion?: number) {
    return this.post<{ success: boolean; data: InvoiceRequest }>(
      '/v1/accounting/dian/invoice-requests/' + encodeURIComponent(requestId),
      {...selection, ...(draftVersion == null ? {} : {draftVersion})},
    ).pipe(timeout(45000), this.unwrap<InvoiceRequest>());
  }
  submit(requestId: string, fingerprint: string) {
    return this.put<{ success: boolean; data: InvoiceRequest }>(
      '/v1/accounting/dian/invoice-requests/' + encodeURIComponent(requestId) + '/submit', { confirmed: true, fingerprint },
    ).pipe(timeout(150000), this.unwrap<InvoiceRequest>());
  }
  status(requestId: string) {
    return this.get<{ success: boolean; data: InvoiceRequest }>(
      '/v1/accounting/dian/invoice-requests/' + encodeURIComponent(requestId),
    ).pipe(timeout(45000), this.unwrap<InvoiceRequest>());
  }
  recoverDocuments(requestId: string) {
    return this.post<{success: boolean; data: InvoiceRequest}>(
      '/v1/accounting/dian/invoice-requests/' + encodeURIComponent(requestId) + '/recover-documents', {})
      .pipe(timeout(150000), this.unwrap<InvoiceRequest>());
  }

  preview(selection: InvoiceSelection) {
    return this.post<{ success: boolean; data: InvoicePreview; message?: string }>(
      '/v1/accounting/dian/invoice-preview', selection,
    ).pipe(timeout(45000), map(response => {
      if (!response.success || !response.data?.fingerprint) throw new Error(response.message || 'No pudimos preparar la vista previa.');
      return response.data;
    }));
  }
}
