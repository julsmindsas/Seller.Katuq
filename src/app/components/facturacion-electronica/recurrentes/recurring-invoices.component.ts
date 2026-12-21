import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';
import { DianExtraService, RecurringInvoice } from '../dian-extra.service';

/**
 * Ticket 1278 (FE-19): facturas recurrentes. Por defecto la plantilla deja un BORRADOR para revisar el día que toca;
 * solo emite sola si la persona lo eligió al crearla. Se crean desde «Nueva factura» con «Repetir esta factura».
 */
@Component({
  selector: 'app-recurring-invoices',
  templateUrl: './recurring-invoices.component.html',
  styleUrls: ['./recurring-invoices.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringInvoicesComponent implements OnInit {
  @Input() canAct = false;
  items: RecurringInvoice[] = [];
  loading = false;
  error = '';
  busy = false;
  constructor(private extra: DianExtraService, private cdr: ChangeDetectorRef, private translate: TranslateService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.loading = true; this.error = ''; this.cdr.markForCheck();
    this.extra.recurringList().subscribe({
      next: (r) => { this.items = r.items; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('facturacionElectronica.recurrentes.errorCarga'); this.loading = false; this.cdr.markForCheck(); },
    });
  }
  toggle(item: RecurringInvoice): void {
    this.act(this.extra.recurringUpdate(item.id, { status: item.status === 'active' ? 'paused' : 'active' }));
  }
  async remove(item: RecurringInvoice): Promise<void> {
    const ok = await Swal.fire({ title: this.translate.instant('facturacionElectronica.recurrentes.quitarTitulo', { nombre: item.name }), text: this.translate.instant('facturacionElectronica.recurrentes.quitarTexto'),
      icon: 'question', showCancelButton: true, confirmButtonText: this.translate.instant('facturacionElectronica.recurrentes.quitar'), cancelButtonText: this.translate.instant('facturacionElectronica.recurrentes.cancelar') });
    if (ok.isConfirmed) this.act(this.extra.recurringDelete(item.id));
  }
  runNow(): void {
    this.busy = true; this.cdr.markForCheck();
    this.extra.recurringRun().subscribe({
      next: (r) => { this.busy = false; Swal.fire({ icon: 'success', title: this.translate.instant('facturacionElectronica.recurrentes.corridaListo', { n: r.creadas }), timer: 2500, showConfirmButton: false }); this.load(); },
      error: () => { this.busy = false; this.error = this.translate.instant('facturacionElectronica.recurrentes.errorAccion'); this.cdr.markForCheck(); },
    });
  }
  private act(obs: any): void {
    this.busy = true; this.error = ''; this.cdr.markForCheck();
    obs.subscribe({ next: () => { this.busy = false; this.load(); }, error: () => { this.busy = false; this.error = this.translate.instant('facturacionElectronica.recurrentes.errorAccion'); this.cdr.markForCheck(); } });
  }
}
