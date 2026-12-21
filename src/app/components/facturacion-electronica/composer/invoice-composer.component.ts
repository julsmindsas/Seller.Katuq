import { Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { defer, Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { IntegrationsService } from '../../integrations/integrations.service';
import { DianInvoiceService } from './dian-invoice.service';
import { ManualInvoiceFormComponent } from './manual-invoice-form.component';
import { InvoicePreview, InvoiceRequest, InvoiceSelection, ManualInvoice, PAYMENT_METHODS, MAX_INVOICE_OBSERVATIONS_LENGTH, MAX_PURCHASE_ORDER_LENGTH, composeObservations, invoiceTotals, ivaPorTarifa, purchaseOrderProblem, splitObservations } from './invoice-composer.models';

import { TranslateService } from '@ngx-translate/core';
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

@Component({
  selector: 'app-invoice-composer',
  templateUrl: './invoice-composer.component.html',
  styleUrls: ['./invoice-composer.component.scss'],
})
export class InvoiceComposerComponent implements OnInit, OnDestroy {
  @Input() integration: any;
  @Output() issued = new EventEmitter<void>();
  @Output() documentsRequested = new EventEmitter<void>();
  @ViewChild(ManualInvoiceFormComponent) manualForm?: ManualInvoiceFormComponent;
  /** Ticket 1724: el aviso del resultado, para llevar la vista hasta él después de emitir. */
  @ViewChild('statusBox') statusBox?: ElementRef<HTMLElement>;
  mode: 'manual' | 'order' = 'manual';
  companyId: string;
  loading = false;
  /** Ticket 1724: la factura va camino a la DIAN (distinto de revisar o consultar). */
  emitting = false;
  preview: InvoicePreview | null = null;
  selection: InvoiceSelection | null = null;
  record: InvoiceRequest | null = null;
  requestId = '';
  phase: 'review' | 'submit' = 'review';
  confirmed = false;
  unknown = false;
  restored = false;
  error = '';
  storageError = '';
  showDrafts = false;
  draftId = '';
  draftVersion = 0;
  draftMessage = '';
  observations = '';
  /** D-623: orden de compra o referencia del cliente; viaja como primera línea de las observaciones. */
  purchaseOrder = '';
  readonly maxObservationsLength = MAX_INVOICE_OBSERVATIONS_LENGTH;
  readonly maxPurchaseOrderLength = MAX_PURCHASE_ORDER_LENGTH;
  private observationsDirty = false;
  private checkingStoredRequest = false;
  private startNewAfterRecovery = false;
  private notified = '';
  private request?: Subscription;

  constructor(private invoices: DianInvoiceService, private integrations: IntegrationsService, private translate: TranslateService, private features: CompanyFeaturesService) {
    this.companyId = this.activeCompanyId();
  }
  ngOnInit(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
      if (saved && /^[a-zA-Z0-9-]{16,80}$/.test(saved.requestId)) {
        this.requestId = saved.requestId; this.phase = saved.phase === 'submit' ? 'submit' : 'review';
        this.unknown = true; this.restored = true; this.checkingStoredRequest = true; this.refreshStatus();
      }
    } catch (_) { this.storageError = this.translate.instant('facturacionElectronica.composer.noPudimosRecuperarElUltimo'); }
  }
  private activeCompanyId(): string {
    try { return this.integrations.getActiveCompanyId(); } catch (_) { return ''; }
  }
  get storageKey(): string { return 'katuq.dian.invoice-request.' + this.companyId; }
  get companyChanged(): boolean { return !this.companyId || this.companyId !== this.activeCompanyId(); }
  get pending(): boolean { return this.unknown || ['processing', 'uncertain'].includes(this.record?.status || ''); }
  get editorDisabled(): boolean { return this.loading || this.companyChanged || this.pending || this.record?.status === 'accepted' || this.restored; }
  get canEmit(): boolean {
    return !this.loading && !this.companyChanged && !this.storageError && !this.observationsError && !this.pending &&
      !this.purchaseOrderError && this.record?.status === 'ready' && this.record?.delivery?.ready !== false && this.confirmed &&
      this.integration?.enabled === true && this.integration?.config?.environment === 'produccion';
  }
  get nextNumber(): string {
    const numbering = this.integration?.config?.numbering;
    return numbering?.prefix && numbering?.current ? numbering.prefix + numbering.current : this.translate.instant('facturacionElectronica.composer.seAsignaAlEmitir');
  }
  get statusTitle(): string {
    const labels = { draft: this.translate.instant('facturacionElectronica.composer.borradorGuardadoPorCompletar'), ready: this.translate.instant('facturacionElectronica.composer.revisionGuardadaAunNoEmitida'), processing: this.translate.instant('facturacionElectronica.composer.envioEnProceso'),
      accepted: this.translate.instant('facturacionElectronica.composer.facturaAceptadaPorLaDian'), rejected: this.translate.instant('facturacionElectronica.composer.laDianRechazoLaFactura'),
      failed: this.translate.instant('facturacionElectronica.composer.noSeEnvioLaFactura'), uncertain: this.translate.instant('facturacionElectronica.composer.faltaConfirmarElResultado') };
    return this.unknown ? this.translate.instant('facturacionElectronica.composer.consultemosElResultadoAntesDe') : labels[this.record?.status || 'ready'];
  }
  private remember(): boolean {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({ requestId: this.requestId, phase: this.phase }));
      this.storageError = ''; return true;
    } catch (_) {
      this.storageError = this.translate.instant('facturacionElectronica.composer.elNavegadorNoPermiteGuardar');
      return false;
    }
  }
  setMode(mode: 'manual' | 'order'): void {
    if (this.editorDisabled || this.mode === mode) return;
    this.mode = mode; this.invalidate();
  }
  /** Bandera `facturaFormularioMejorado` (D-623 fase 1). */
  get improved(): boolean { return this.features.isEnabled('facturaFormularioMejorado'); }
  get usesPurchaseOrder(): boolean { return this.improved && this.mode === 'manual'; }
  get purchaseOrderError(): string {
    if (!this.usesPurchaseOrder) return '';
    const problem = purchaseOrderProblem(this.purchaseOrder);
    if (problem === 'length') return this.translate.instant('facturacionElectronica.composer.laOrdenDeCompraAdmite', { max: this.maxPurchaseOrderLength });
    return problem === 'chars' ? this.translate.instant('facturacionElectronica.composer.laOrdenDeCompraTieneCaracteres') : '';
  }
  /** Observaciones tal como viajan al servidor: la orden de compra (si hay) arriba y el texto del comercio debajo. */
  private observationsFor(source: 'manual' | 'order'): string {
    return this.improved && source === 'manual' ? composeObservations(this.purchaseOrder, this.observations) : this.observations.trim();
  }
  private loadObservations(text: string, source: 'manual' | 'order'): void {
    if (this.improved && source === 'manual') {
      const parts = splitObservations(text);
      this.purchaseOrder = parts.purchaseOrder; this.observations = parts.observations;
    } else { this.purchaseOrder = ''; this.observations = text; }
  }
  changePurchaseOrder(value: string): void {
    if (this.editorDisabled) return;
    this.purchaseOrder = value;
    this.observationsDirty = true;
    this.invalidate();
  }
  /** Largo que cuenta contra el límite: con la bandera incluye «Orden de compra: X» y el salto de línea, que también viajan. */
  get observationsLength(): number {
    return this.usesPurchaseOrder ? composeObservations(this.purchaseOrder, this.observations).length : this.observations.length;
  }
  get observationsError(): string {
    if (this.observationsLength > this.maxObservationsLength) return this.translate.instant('facturacionElectronica.composer.lasObservacionesAdmitenHasta1000');
    if (/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(this.observations)) {
      return this.translate.instant('facturacionElectronica.composer.lasObservacionesContienenCaracteresNo');
    }
    return '';
  }
  changeObservations(value: string): void {
    if (this.editorDisabled) return;
    this.observations = value.replace(/\r\n?/g, '\n');
    this.observationsDirty = true;
    this.invalidate();
  }
  invalidate(): void {
    if (this.loading || this.pending || this.record?.status === 'accepted') return;
    if (this.draftId) this.draftMessage = this.translate.instant('facturacionElectronica.composer.hayCambiosSinGuardarEn');
    this.preview = null; this.selection = null; this.record = null; this.requestId = '';
    this.confirmed = false; this.error = '';
    try { localStorage.removeItem(this.storageKey); } catch (_) {}
  }
  requestNewInvoice(): void {
    if (this.companyChanged) return;
    // El clic explícito puede llegar mientras ngOnInit consulta la referencia
    // anterior. Esperar su resultado sin destruir el componente ni repetir envíos.
    if (this.checkingStoredRequest && this.loading) {
      this.startNewAfterRecovery = true;
      return;
    }
    if (this.loading || this.pending) {
      this.error ||= this.translate.instant('facturacionElectronica.composer.primeroDebemosConfirmarLaOperacion');
      return;
    }
    this.startNew();
  }
  startNew(): void {
    if (this.loading || this.pending || this.companyChanged) return;
    if (!this.record && (this.manualForm?.form.dirty || this.observationsDirty)) {
      this.confirm(this.translate.instant('facturacionElectronica.composer.empezarUnaFacturaNueva'), this.translate.instant('facturacionElectronica.composer.tienesDatosSinGuardarLos'), this.translate.instant('facturacionElectronica.composer.siEmpezarOtra'))
        .then(ok => { if (ok) this.resetComposer(); });
      return;
    }
    this.resetComposer();
  }
  private confirm(title: string, text: string, confirmButtonText: string): Promise<boolean> {
    return Swal.fire({ icon: 'question', title, text, showCancelButton: true, confirmButtonText, cancelButtonText: this.translate.instant('comun.cancelar'), confirmButtonColor: '#6c4ce0' })
      .then(result => result.isConfirmed);
  }
  private resetComposer(): void {
    if (this.loading || this.pending || this.companyChanged) return;
    this.record = null; this.restored = false; this.invalidate(); this.manualForm?.resetDraft();
    this.mode = 'manual'; this.phase = 'review'; this.unknown = false; this.showDrafts = false;
    this.draftId = ''; this.draftVersion = 0; this.draftMessage = '';
    this.observations = ''; this.purchaseOrder = ''; this.observationsDirty = false;
  }
  /** Ticket 1480: 'AAAA-MM-DD' → 'DD/MM/AAAA' sin pasar por zona horaria. */
  fechaCorta(fecha: string | null | undefined): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (fecha || '');
  }
  get canCorrect(): boolean {
    return !this.loading && !this.pending && !this.companyChanged &&
      ['rejected', 'failed'].includes(this.record?.status || '') && !!this.record?.selection;
  }
  correctInvoice(): void {
    if (!this.canCorrect) return;
    if (/Regla:\s*90\b|procesado anteriormente/i.test(this.record?.message || '')) {
      this.confirm(this.translate.instant('facturacionElectronica.composer.documentoProcesadoAnteriormente'),
        this.translate.instant('facturacionElectronica.composer.laDianReportoUnDocumento'),
        this.translate.instant('facturacionElectronica.composer.continuar')).then(ok => { if (ok && this.canCorrect) this.restoreForCorrection(); });
      return;
    }
    this.restoreForCorrection();
  }
  private restoreForCorrection(): void {
    const original = this.record!.selection!;
    this.restored = false; this.record = null; this.unknown = false;
    this.invalidate(); this.draftId = ''; this.draftVersion = 0;
    this.mode = original.source;
    this.loadObservations(original.observations || '', original.source); this.observationsDirty = false;
    if (original.source === 'manual') {
      this.manualForm?.restoreDraft({ ...original.invoice, ...((original as any).adjustments ? { adjustments: (original as any).adjustments } : {}) });
      this.draftMessage = this.translate.instant('facturacionElectronica.composer.datosRecuperadosDelIntentoAnterior');
    } else this.reviewOrder(original.orderId);
  }
  saveDraft(invoice: ManualInvoice): void {
    if (this.editorDisabled) return;
    if (this.observationsError) { this.error = this.observationsError; return; }
    if (this.purchaseOrderError) { this.error = this.purchaseOrderError; return; }
    this.invalidate(); this.showDrafts = false; this.draftMessage = '';
    try { this.draftId ||= crypto.randomUUID(); } catch (_) { this.error = this.translate.instant('facturacionElectronica.composer.noPudimosIdentificarElBorrador'); return; }
    this.loading = true;
    this.request = defer(() => this.invoices.saveDraft(this.draftId, invoice, this.draftVersion, this.observationsFor('manual')))
      .pipe(finalize(() => this.loading = false)).subscribe({
        next: record => {
          if (this.companyChanged) return;
          this.draftVersion = record.version || 0;
          if (this.observationsFor('manual') !== (record.selection?.observations || '')) {
            this.error = this.translate.instant('facturacionElectronica.composer.elServidorNoConfirmoLas');
            return;
          }
          this.draftMessage = this.translate.instant('facturacionElectronica.composer.borradorGuardadoEnEsteComercio');
          this.manualForm?.form.markAsPristine();
          this.observationsDirty = false;
        },
        error: error => { if (!this.companyChanged) this.error = error?.error?.message || this.translate.instant('facturacionElectronica.composer.noSeConfirmoElGuardado'); },
      });
  }
  openDraft(id: string): void {
    if (this.loading || this.pending || this.companyChanged) return;
    if (this.manualForm?.form.dirty || this.observationsDirty) {
      this.confirm(this.translate.instant('facturacionElectronica.composer.abrirEsteBorrador'), this.translate.instant('facturacionElectronica.composer.abrirOtroBorradorReemplazaLos'), this.translate.instant('facturacionElectronica.composer.siAbrir'))
        .then(ok => { if (ok) this.loadDraft(id); });
      return;
    }
    this.loadDraft(id);
  }
  private loadDraft(id: string): void {
    if (this.loading || this.pending || this.companyChanged) return;
    this.loading = true; this.error = '';
    this.request = defer(() => this.invoices.status(id)).pipe(finalize(() => this.loading = false)).subscribe({
      next: record => {
        if (this.companyChanged) return;
        if (record.status === 'draft' && record.selection?.source === 'manual') {
          this.restored = false; this.mode = 'manual'; this.record = null; this.preview = null;
          this.requestId = ''; this.confirmed = false; this.unknown = false;
          try { localStorage.removeItem(this.storageKey); } catch (_) {}
          this.manualForm?.restoreDraft({ ...record.selection.invoice, ...((record.selection as any).adjustments ? { adjustments: (record.selection as any).adjustments } : {}) });
          this.loadObservations(record.selection.observations || '', 'manual'); this.observationsDirty = false;
          this.draftId = id; this.draftVersion = record.version || 0;
          this.draftMessage = this.translate.instant('facturacionElectronica.composer.borradorRecuperadoComprobamosNuevamenteLos');
        } else {
          this.draftId = ''; this.draftVersion = 0; this.draftMessage = '';
          this.requestId = id; this.phase = record.status === 'ready' ? 'review' : 'submit';
          this.restored = true; this.remember(); this.adopt(record);
        }
        this.showDrafts = false;
      },
      error: error => { if (!this.companyChanged) this.error = this.message(error); },
    });
  }
  reviewManual(invoice: ManualInvoice): void { this.review({ source: 'manual', invoice }); }
  reviewOrder(orderId: string): void { this.review({ source: 'order', orderId }); }
  review(selection: InvoiceSelection): void {
    if (this.editorDisabled) return;
    if (this.observationsError) { this.error = this.observationsError; return; }
    if (this.purchaseOrderError) { this.error = this.purchaseOrderError; return; }
    const observations = this.observationsFor(selection.source);
    selection = { ...selection, ...(observations ? { observations } : {}) };
    this.preview = null; this.record = null; this.confirmed = false; this.error = '';
    this.selection = selection;
    try { this.requestId = this.mode === 'manual' && this.draftId ? this.draftId : crypto.randomUUID(); }
    catch (_) { this.error = this.translate.instant('facturacionElectronica.composer.abreKatuqEnUnNavegador'); return; }
    this.phase = 'review';
    if (!this.remember()) return;
    this.loading = true;
    this.request = defer(() => this.invoices.createReview(this.requestId, selection, this.draftId === this.requestId ? this.draftVersion : undefined)).pipe(finalize(() => this.loading = false)).subscribe({
      next: record => this.adopt(record),
      error: error => {
        if (this.companyChanged) return;
        this.error = this.message(error);
        if (error?.status >= 400 && error?.status < 500) {
          this.requestId = ''; try { localStorage.removeItem(this.storageKey); } catch (_) {}
        } else this.unknown = true;
      },
    });
  }
  emitInvoice(): void {
    if (!this.canEmit || !this.preview) return;
    this.phase = 'submit';
    if (!this.remember()) return;
    this.loading = true; this.emitting = true; this.confirmed = false; this.error = '';
    this.request = defer(() => this.invoices.submit(this.requestId, this.preview!.fingerprint))
      .pipe(finalize(() => { this.loading = false; this.emitting = false; })).subscribe({
        next: record => { this.adopt(record); this.showResult(record); },
        error: error => {
          if (this.companyChanged) return;
          this.error = this.message(error);
          // Sólo un rechazo explícito antes del envío permite revisar; timeout/5xx son inciertos.
          if (!(error?.status >= 400 && error?.status < 500)) this.unknown = true;
          this.scrollToStatus();
        },
      });
  }
  /** Ticket 1724: la factura ya salió; el formulario lleno y bloqueado se oculta para que no parezca congelado. */
  get issuedHere(): boolean { return this.record?.status === 'accepted'; }
  /**
   * Ticket 1724: el resultado de emitir se ve donde el usuario está mirando. Aceptada: ventana con el número
   * y qué sigue. Cualquier otro resultado: la vista baja hasta el aviso, que ya trae el mensaje y las acciones.
   */
  private showResult(record: InvoiceRequest): void {
    if (this.companyChanged || record.requestId !== this.requestId) return;
    this.scrollToStatus();
    if (record.status !== 'accepted') return;
    const invoice = record.invoice;
    const delivery = invoice?.emailDelivery;
    const lines = [
      this.translate.instant(invoice?.artifactsAvailable ? 'facturacionElectronica.invoiceComposer.pdfYXmlGuardadosPuedes' : 'facturacionElectronica.invoiceComposer.laFacturaEstaAceptadaPero'),
      delivery?.sent ? this.translate.instant('facturacionElectronica.invoiceComposer.correoEnviadoAReferenciaEl', { recipient: delivery.recipient, messageId: delivery.messageId })
        : delivery?.requested ? this.translate.instant('facturacionElectronica.invoiceComposer.noSePudoEnviarEl', { error: delivery.error })
        : delivery ? this.translate.instant('facturacionElectronica.invoiceComposer.noSeSolicitoEnvioPor') : '',
    ].filter(Boolean);
    Swal.fire({
      icon: 'success',
      title: this.translate.instant('facturacionElectronica.composer.facturaAceptadaPorLaDian') + (invoice?.number ? ' · ' + invoice.number : ''),
      text: lines.join(' '),
      showDenyButton: true, showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.invoiceComposer.prepararOtraFactura'),
      denyButtonText: this.translate.instant('facturacionElectronica.invoiceComposer.verFacturasYNotas'),
      cancelButtonText: this.translate.instant('comun.cerrar'),
      confirmButtonColor: '#6c4ce0', denyButtonColor: '#6B6880',
    }).then(result => {
      // Si mientras tanto cambió de factura o de comercio, la ventana ya no manda.
      if (this.companyChanged || this.record?.requestId !== record.requestId) return;
      if (result.isConfirmed) this.startNew();
      else if (result.isDenied) this.documentsRequested.emit();
    });
  }
  private scrollToStatus(): void {
    setTimeout(() => this.statusBox?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  refreshStatus(): void {
    if (this.loading || this.companyChanged || !this.requestId) return;
    this.loading = true; this.error = '';
    this.request = defer(() => this.invoices.status(this.requestId)).pipe(finalize(() => {
      this.loading = false;
      this.checkingStoredRequest = false;
      if (this.startNewAfterRecovery) {
        this.startNewAfterRecovery = false;
        this.requestNewInvoice();
      }
    })).subscribe({
      next: record => this.adopt(record),
      error: error => {
        if (this.companyChanged) return;
        this.error = this.message(error);
        if (error?.error?.code === 'DIAN_REQUEST_NOT_FOUND' && this.phase === 'review') {
          // Crear una revisión no envía. Una revisión perdida puede prepararse de nuevo.
          this.unknown = false; this.restored = false; this.requestId = '';
          try { localStorage.removeItem(this.storageKey); } catch (_) {}
        } else this.unknown = true;
      },
    });
  }
  /** FE-19: abre la vista previa en PDF de la revisión, con marca de agua y sin consecutivo. */
  openPdfPreview(): void {
    if (!this.requestId || this.loading || this.companyChanged) return;
    const ventana = window.open('', '_blank');
    this.loading = true;
    this.invoices.previewPdf(this.requestId).pipe(finalize(() => this.loading = false)).subscribe({
      next: ({ pdfBase64 }) => {
        const bytes = Uint8Array.from(atob(pdfBase64), c => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        if (ventana) ventana.location.href = url; else window.open(url, '_blank');
      },
      error: error => { ventana?.close(); this.error = error?.error?.message || this.translate.instant('facturacionElectronica.ajustes.noPudimosAbrirLaVistaPrevia'); },
    });
  }
  /** FE-19: copia la factura libre que se está viendo como borrador nuevo. */
  duplicateInvoice(): void {
    if (!this.requestId || this.loading || this.companyChanged) return;
    this.loading = true;
    this.invoices.duplicate(this.requestId).pipe(finalize(() => this.loading = false)).subscribe({
      next: record => { this.openDraft(record.requestId); },
      error: error => { this.error = error?.error?.message || this.translate.instant('facturacionElectronica.ajustes.noPudimosDuplicar'); },
    });
  }
  get canDuplicate(): boolean { return this.record?.source === 'manual' && ['accepted', 'rejected', 'failed', 'ready'].includes(this.record?.status || '') && !this.pending; }
  recoverDocuments(): void {
    if (this.loading || this.companyChanged || this.record?.status !== 'accepted' || this.record.invoice?.artifactsAvailable) return;
    this.loading = true; this.error = '';
    this.request = defer(() => this.invoices.recoverDocuments(this.requestId)).pipe(finalize(() => this.loading = false)).subscribe({
      next: record => this.adopt(record),
      error: error => { if (!this.companyChanged) this.error = error?.error?.message || this.translate.instant('facturacionElectronica.composer.noSeCompletoLaRecuperacion'); },
    });
  }
  private adopt(record: InvoiceRequest): void {
    if (this.companyChanged || record.requestId !== this.requestId) return;
    if (record.status === 'ready' && this.selection &&
      (record.preview?.observations || '') !== (this.selection.observations || '')) {
      this.error = this.translate.instant('facturacionElectronica.composer.lasObservacionesDelResumenNo');
      this.record = null; this.preview = null; this.confirmed = false;
      return;
    }
    this.record = record; this.preview = record.preview; this.mode = record.source;
    this.loadObservations(record.preview?.observations || record.selection?.observations || '', record.source);
    this.observationsDirty = false;
    if (record.status !== 'draft') { this.draftId = ''; this.draftVersion = 0; this.draftMessage = ''; }
    this.unknown = false; this.confirmed = false;
    if (record.status === 'accepted' && this.notified !== record.requestId) {
      this.notified = record.requestId; this.issued.emit();
    }
  }
  private message(error: any): string {
    return error?.error?.message || (error?.name === 'TimeoutError' || error?.status === 0
      ? this.translate.instant('facturacionElectronica.composer.laConexionNoConfirmoEl')
      : error?.status === 404 ? this.translate.instant('facturacionElectronica.composer.noEncontramosEstaOperacionVerifica')
      : this.translate.instant('facturacionElectronica.composer.noPudimosCompletarLaOperacion'));
  }
  // ===== IVA de la factura revisada (ticket 1483, D-620 paso A) =====
  private ivaCalculado: { de: InvoicePreview | null; filas: { tarifa: number; base: number; iva: number }[] } = { de: null, filas: [] };
  /** IVA por tarifa de la revisión; vacío si no hay revisión o si no cuadra con el total. */
  get ivaFilas(): { tarifa: number; base: number; iva: number }[] {
    if (this.ivaCalculado.de !== this.preview) this.ivaCalculado = { de: this.preview, filas: ivaPorTarifa(this.preview) };
    return this.ivaCalculado.filas;
  }
  /** La factura revisada no cobra IVA en ninguna línea: se avisa, sin impedir emitir. */
  get sinIva(): boolean {
    return !!this.preview && this.preview.lines?.length > 0 && !(Number(this.preview.totals?.taxTotal) > 0);
  }
  // ===== Resumen en vivo y lista de pendientes (panel lateral) =====
  get liveTotals() {
    return invoiceTotals(this.manualForm?.lineValues() || [], this.manualForm?.adjustmentsValue());
  }
  get liveItemCount(): number { return this.manualForm?.items.length || 0; }
  get customerDone(): boolean { return !!this.manualForm?.form.get('customerId')?.value; }
  get itemsDone(): boolean {
    const items = this.manualForm?.items;
    if (!items || !items.length) return false;
    return items.controls.every(item => item.valid && (item.get('taxRate')?.value !== 'inc' || Number(item.get('incRate')?.value) > 0)) && this.liveTotals.total > 0 && !this.manualForm?.form.get('adjustments')?.invalid;
  }
  get paymentDone(): boolean { return !!this.manualForm?.form.get('payment')?.valid; }
  get readyToReview(): boolean {
    return this.mode === 'manual' ? this.customerDone && this.itemsDone && this.paymentDone && !this.observationsError && !this.purchaseOrderError : false;
  }
  get checks(): { ok: boolean; label: string }[] {
    return [
      { ok: this.customerDone, label: this.customerDone ? this.translate.instant('facturacionElectronica.composer.clienteConDatosFiscalesCompletos') : this.translate.instant('facturacionElectronica.composer.eligeUnClienteRegistrado') },
      { ok: this.itemsDone, label: this.itemsDone ? this.translate.instant('facturacionElectronica.composer.conceptosConNombreYValor') : this.translate.instant('facturacionElectronica.composer.agregaAlMenosUnConcepto') },
      { ok: this.paymentDone, label: this.paymentDone ? this.translate.instant('facturacionElectronica.composer.formaYMedioDePago') : this.translate.instant('facturacionElectronica.composer.eligeElMedioDePago') },
    ];
  }
  reviewFromSummary(): void { if (!this.editorDisabled) this.manualForm?.reviewInvoice(); }
  saveDraftFromSummary(): void { if (!this.editorDisabled) this.manualForm?.storeDraft(); }
  get observationTemplates(): { label: string; text: string }[] {
    const now = new Date();
    return [
      { label: this.translate.instant('facturacionElectronica.composer.periodoDelServicio'), text: `Servicio correspondiente a ${MONTHS[now.getMonth()]} de ${now.getFullYear()}.` },
      { label: this.translate.instant('facturacionElectronica.composer.instruccionesDePago'), text: 'Indicar el número de factura al realizar el pago.' },
      { label: this.translate.instant('facturacionElectronica.composer.graciasPorTuCompra'), text: 'Gracias por tu compra. Cualquier inquietud sobre esta factura escríbenos.' },
    ];
  }
  applyTemplate(text: string): void {
    if (this.editorDisabled) return;
    const next = (this.observations.trim() ? this.observations.trim() + ' ' : '') + text;
    this.changeObservations(next.slice(0, this.maxObservationsLength));
  }
  paymentLabel(code: string): string { return PAYMENT_METHODS.find(item => item.code === code)?.label || code; }
  ngOnDestroy(): void {
    this.startNewAfterRecovery = false;
    this.request?.unsubscribe();
  }
}
