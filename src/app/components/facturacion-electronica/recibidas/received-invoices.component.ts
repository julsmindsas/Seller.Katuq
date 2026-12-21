import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';
import { DianExtraService, PurchaseProposal, ReceivedInvoice, ReceivedList, RadianSummary } from '../dian-extra.service';

const MOTIVOS = ['01', '02', '03', '04'];

/**
 * FE-11 (ticket 1265): bandeja de facturas de proveedores recibidas. Se cargan desde el XML o el ZIP que llega por correo,
 * se da acuse, recibo del bien y aceptación (o reclamo) ante la DIAN y se anotan en la orden de compra, que es la cuenta
 * por pagar. No mueve inventario: la mercancía se recibe en Compras.
 */
@Component({
  selector: 'app-received-invoices',
  templateUrl: './received-invoices.component.html',
  styleUrls: ['./received-invoices.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceivedInvoicesComponent implements OnInit {
  /** Quien puede cargar, responder y anotar (Administrador o Tesorero). */
  @Input() canAct = false;
  list: ReceivedList | null = null;
  radian: RadianSummary | null = null;
  filter = 'all';
  loading = false;
  error = '';
  selected: ReceivedInvoice | null = null;
  proposals: PurchaseProposal[] = [];
  inventoryNote = '';
  busy = false;
  readonly filters = ['all', 'received', 'acknowledged', 'goodsReceived', 'accepted', 'claimed', 'overdue'];

  constructor(private service: DianExtraService, private cdr: ChangeDetectorRef, private translate: TranslateService) {}

  ngOnInit(): void {
    this.service.radianSummary().subscribe({ next: (s) => { this.radian = s; this.cdr.markForCheck(); }, error: () => {} });
    this.load();
  }
  get canRespond(): boolean { return this.canAct && !!this.radian?.supported && !!this.radian?.enabled; }

  load(): void {
    this.loading = true; this.error = '';
    this.service.receivedList(this.filter).subscribe({
      next: (l) => { this.list = l; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('facturacionElectronica.recibidas.errorCarga'); this.loading = false; this.cdr.markForCheck(); },
    });
  }
  setFilter(f: string): void { this.filter = f; this.load(); }

  upload(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.recibidas.archivoGrande') }); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result || '').split(',')[1] || '';
      this.busy = true; this.cdr.markForCheck();
      this.service.receivedUpload(base64).subscribe({
        next: (r) => {
          this.busy = false;
          Swal.fire({ icon: 'success', title: this.translate.instant(r.duplicate ? 'facturacionElectronica.recibidas.yaEstaba' : 'facturacionElectronica.recibidas.cargada', { numero: r.invoice.number }) });
          this.load(); this.open(r.invoice);
        },
        error: (e) => { this.busy = false; this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.recibidas.noSeCargo'), text: (e && e.error && e.error.message) || '' }); },
      });
    };
    reader.readAsDataURL(file);
  }

  open(i: ReceivedInvoice): void {
    this.selected = i; this.proposals = []; this.inventoryNote = '';
    this.service.receivedDetail(i.id).subscribe({ next: (d) => { this.selected = d; this.cdr.markForCheck(); }, error: () => {} });
    if (!i.purchase) this.service.receivedMatches(i.id).subscribe({ next: (m) => { this.proposals = m.proposals; this.inventoryNote = m.inventoryNote; this.cdr.markForCheck(); }, error: () => {} });
    this.cdr.markForCheck();
  }
  close(): void { this.selected = null; this.cdr.markForCheck(); }

  sendEvent(code: string): void {
    const i = this.selected; if (!i) return;
    const enviar = (reason?: string) => {
      this.busy = true; this.cdr.markForCheck();
      this.service.receivedEvent(i.id, code, reason).subscribe({
        next: (r) => { this.busy = false; this.selected = { ...i, ...r.invoice }; this.load(); this.cdr.markForCheck(); },
        error: (e) => { this.busy = false; this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.recibidas.noSeEnvio'), text: (e && e.error && e.error.message) || '' }); },
      });
    };
    if (code === '031') {
      const opciones: Record<string, string> = {};
      MOTIVOS.forEach((m) => { opciones[m] = this.translate.instant('facturacionElectronica.recibidas.motivo.' + m); });
      Swal.fire({ icon: 'warning', title: this.translate.instant('facturacionElectronica.recibidas.reclamarTitulo'), text: this.translate.instant('facturacionElectronica.recibidas.reclamarTexto'),
        input: 'select', inputOptions: opciones, showCancelButton: true, confirmButtonColor: '#5F3FE0',
        confirmButtonText: this.translate.instant('facturacionElectronica.recibidas.reclamar'), cancelButtonText: this.translate.instant('facturacionElectronica.bandeja.ahoraNo') })
        .then((r) => { if (r.isConfirmed) enviar(String(r.value)); });
      return;
    }
    Swal.fire({ icon: 'question', title: this.translate.instant('facturacionElectronica.recibidas.confirmarEvento', { evento: this.translate.instant('facturacionElectronica.recibidas.evento.' + code) }),
      text: this.translate.instant('facturacionElectronica.recibidas.confirmarTexto'), showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: this.translate.instant('facturacionElectronica.recibidas.enviar'), cancelButtonText: this.translate.instant('facturacionElectronica.bandeja.ahoraNo') })
      .then((r) => { if (r.isConfirmed) enviar(); });
  }

  link(p: PurchaseProposal): void {
    const i = this.selected; if (!i) return;
    this.busy = true; this.cdr.markForCheck();
    this.service.receivedLink(i.id, p.id).subscribe({
      next: (r) => { this.busy = false; this.selected = { ...i, ...r.invoice }; this.proposals = []; this.load(); this.cdr.markForCheck(); },
      error: (e) => { this.busy = false; this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.recibidas.noSeAnoto'), text: (e && e.error && e.error.message) || '' }); },
    });
  }
  money(v: number | null | undefined): string { return v == null ? '' : new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(v); }
}
