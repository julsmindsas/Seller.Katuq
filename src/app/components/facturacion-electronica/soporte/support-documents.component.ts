import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';
import { DianExtraService, DocReadiness, PayrollInfo, SpecialDocument, SupportBody } from '../dian-extra.service';

/**
 * FE-12 (ticket 1272): documento soporte en adquisiciones a quien no está obligado a facturar, con su nota de ajuste.
 * Solo se emite si la empresa tiene la DIAN directa habilitada y la resolución propia de este documento; si no, la pantalla
 * dice qué falta. La nómina electrónica NO se emite aquí: se conecta con el sistema contable (decisión aprobada).
 */
@Component({
  selector: 'app-support-documents',
  templateUrl: './support-documents.component.html',
  styleUrls: ['./support-documents.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportDocumentsComponent implements OnInit {
  @Input() canAct = false;
  readiness: DocReadiness | null = null;
  supported = true;
  items: SpecialDocument[] = [];
  payroll: PayrollInfo | null = null;
  form: FormGroup;
  busy = false;
  loading = false;
  /** Llave de la operación: se conserva hasta que sale bien, así reintentar nunca duplica el documento. */
  private requestId = '';
  readonly ivas = [0, 5, 19];
  readonly mediosPago = ['10', '42', '47', '48', '49'];
  readonly motivos = ['1', '2', '3', '4', '5', '6'];

  constructor(private service: DianExtraService, private fb: FormBuilder, private cdr: ChangeDetectorRef, private translate: TranslateService) {
    this.form = this.fb.group({
      documentType: ['CC', Validators.required], documentNumber: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9-]{3,20}$/)]], name: ['', [Validators.required, Validators.maxLength(200)]],
      email: ['', Validators.email], address: [''], city: [''], department: [''], municipalityCode: ['', Validators.pattern(/^(\d{5})?$/)],
      meansId: ['1', Validators.required], meansCode: ['10', Validators.required], dueDate: [''],
      items: this.fb.array([this.nuevoItem()]),
    });
  }
  /** El sistema contable se muestra con su nombre, no con la clave interna. */
  nombreProveedor(id: string): string { return ({ siigo: 'Siigo', world_office: 'World Office', alegra: 'Alegra', aliaddo: 'Aliaddo' } as Record<string, string>)[id] || id; }
  ngOnInit(): void { this.reload(); }
  get itemsArray(): FormArray { return this.form.get('items') as FormArray; }
  nuevoItem(): FormGroup { return this.fb.group({ description: ['', [Validators.required, Validators.maxLength(300)]], quantity: [1, [Validators.required, Validators.min(0.001)]], unitPrice: [null, [Validators.required, Validators.min(0.01)]], taxRate: [0] }); }
  addItem(): void { if (this.itemsArray.length < 100) this.itemsArray.push(this.nuevoItem()); }
  removeItem(i: number): void { if (this.itemsArray.length > 1) this.itemsArray.removeAt(i); }
  get subtotal(): number { return this.itemsArray.controls.reduce((a, g) => a + (Number(g.value.quantity) || 0) * (Number(g.value.unitPrice) || 0), 0); }
  get iva(): number { return this.itemsArray.controls.reduce((a, g) => a + (Number(g.value.quantity) || 0) * (Number(g.value.unitPrice) || 0) * (Number(g.value.taxRate) || 0) / 100, 0); }

  reload(): void {
    this.loading = true;
    this.service.readiness().subscribe({ next: (r) => { this.supported = r.supported; this.readiness = r.documents.support; this.cdr.markForCheck(); }, error: () => {} });
    this.service.payroll().subscribe({ next: (p) => { this.payroll = p; this.cdr.markForCheck(); }, error: () => {} });
    this.service.supportList().subscribe({ next: (l) => { this.items = l.items; this.loading = false; this.cdr.markForCheck(); }, error: () => { this.loading = false; this.cdr.markForCheck(); } });
  }
  get exterior(): boolean { return this.form.value.documentType === 'EXT'; }
  get ready(): boolean { return this.canAct && !!this.readiness?.ready; }

  private body(): SupportBody {
    const v = this.form.value;
    const clean = (t: string) => (t || '').trim();
    return {
      supplier: { documentType: v.documentType, documentNumber: clean(v.documentNumber), name: clean(v.name),
        ...(v.documentType === 'EXT' ? { countryCode: clean(v.countryCode).toUpperCase() } : {}), ...(clean(v.email) ? { email: clean(v.email) } : {}), ...(clean(v.address) ? { address: clean(v.address) } : {}), ...(clean(v.city) ? { city: clean(v.city) } : {}),
        ...(clean(v.department) ? { department: clean(v.department) } : {}), ...(clean(v.municipalityCode) ? { municipalityCode: clean(v.municipalityCode) } : {}) },
      items: v.items.map((g: any) => ({ description: clean(g.description), quantity: Number(g.quantity), unitPrice: Number(g.unitPrice), taxRate: Number(g.taxRate) })),
      payment: { meansId: v.meansId, meansCode: v.meansCode, ...(v.meansId === '2' ? { dueDate: v.dueDate } : {}) },
    };
  }

  issue(): void {
    if (this.form.invalid || this.busy) { this.form.markAllAsTouched(); return; }
    Swal.fire({ icon: 'question', title: this.translate.instant('facturacionElectronica.soporte.confirmarTitulo'),
      text: this.translate.instant('facturacionElectronica.soporte.confirmarTexto', { total: this.money(this.subtotal + this.iva) }), showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: this.translate.instant('facturacionElectronica.soporte.emitir'), cancelButtonText: this.translate.instant('facturacionElectronica.bandeja.ahoraNo') }).then((r) => {
      if (!r.isConfirmed) return;
      if (!this.requestId) this.requestId = (window.crypto && (window.crypto as any).randomUUID) ? (window.crypto as any).randomUUID() : 'ds-' + Date.now() + '-' + Math.random().toString(16).slice(2);
      this.busy = true; this.cdr.markForCheck();
      this.service.supportCreate(this.requestId, this.body()).subscribe({
        next: (res) => {
          this.busy = false; this.requestId = '';
          Swal.fire({ icon: 'success', title: this.translate.instant('facturacionElectronica.soporte.emitido', { numero: res.document.number }) });
          this.form.reset({ documentType: 'CC', meansId: '1', meansCode: '10' }); this.itemsArray.clear(); this.itemsArray.push(this.nuevoItem());
          this.reload();
        },
        error: (e) => {
          this.busy = false;
          // Un rechazo de la DIAN es definitivo para esa llave: se corrige y se manda con una operación nueva.
          if (e && e.error && ['DIAN_REJECTED', 'DIAN_REQUEST_ID_INVALID'].includes(e.error.code)) this.requestId = '';
          this.cdr.markForCheck(); this.reload();
          Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.soporte.noSeEmitio'), text: (e && e.error && e.error.message) || '' });
        },
      });
    });
  }

  adjust(d: SpecialDocument): void {
    const opciones: Record<string, string> = {};
    this.motivos.forEach((c) => { opciones[c] = this.translate.instant('facturacionElectronica.soporte.motivo.' + c); });
    Swal.fire({ icon: 'warning', title: this.translate.instant('facturacionElectronica.soporte.ajusteTitulo', { numero: d.number }), text: this.translate.instant('facturacionElectronica.soporte.ajusteTexto'),
      input: 'select', inputOptions: opciones, inputValue: '2', showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: this.translate.instant('facturacionElectronica.soporte.ajustar'), cancelButtonText: this.translate.instant('facturacionElectronica.bandeja.ahoraNo') }).then((r) => {
      if (!r.isConfirmed || !d.number) return;
      const requestId = (window.crypto && (window.crypto as any).randomUUID) ? (window.crypto as any).randomUUID() : 'na-' + Date.now() + '-' + Math.random().toString(16).slice(2);
      this.busy = true; this.cdr.markForCheck();
      this.service.supportAdjust(requestId, { documentNumber: d.number, correction: { code: String(r.value), description: opciones[String(r.value)] } }).subscribe({
        next: (res) => { this.busy = false; Swal.fire({ icon: 'success', title: this.translate.instant('facturacionElectronica.soporte.ajusteEmitido', { numero: res.document.number }) }); this.reload(); },
        error: (e) => { this.busy = false; this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.soporte.noSeAjusto'), text: (e && e.error && e.error.message) || '' }); },
      });
    });
  }
  money(v: number | null | undefined): string { return v == null ? '' : new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(v); }
}
