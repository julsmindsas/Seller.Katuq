import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnInit } from '@angular/core';
import { DianExtraService, RadianDocument, RadianSummary } from '../dian-extra.service';

/**
 * FE-10 (ticket 1273): eventos del comprador sobre una factura aceptada (acuse, recibo del bien, aceptación, reclamo)
 * y si ya es título valor. Se oculta si la empresa no factura con la DIAN directa (con Siigo o World Office no existe).
 */
@Component({
  selector: 'app-radian-events',
  templateUrl: './radian-events.component.html',
  styleUrls: ['./radian.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadianEventsComponent implements OnInit, OnChanges {
  @Input() number = '';
  /** Solo quien puede liberar o anular facturas actualiza a mano. */
  @Input() canRefresh = false;
  data: RadianDocument | null = null;
  loading = false;
  error = false;
  constructor(private service: DianExtraService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  ngOnChanges(): void { this.load(); }
  load(): void {
    if (!this.number) return;
    this.loading = true; this.error = false;
    this.service.radianDocument(this.number).subscribe({
      next: (d) => { this.data = d; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = true; this.loading = false; this.cdr.markForCheck(); },
    });
  }
  refresh(): void {
    this.loading = true; this.error = false; this.cdr.markForCheck();
    this.service.radianRefresh(this.number).subscribe({
      next: (d) => { this.data = d; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = true; this.loading = false; this.cdr.markForCheck(); },
    });
  }
}

/** Aviso de facturas reclamadas por el comprador, arriba de la pantalla (solo si hay). */
@Component({
  selector: 'app-radian-summary',
  template: `
  <div class="rd-aviso rd-aviso--error" *ngIf="summary?.reclamadas?.length" role="alert">
    <i class="pi pi-exclamation-triangle"></i>
    <div>
      <strong>{{ 'facturacionElectronica.radian.hayReclamos' | translate:{n: summary.reclamadas.length} }}</strong>
      <ul><li *ngFor="let r of summary.reclamadas">{{ r.number }} · {{ r.reason || ('facturacionElectronica.radian.sinMotivo' | translate) }}</li></ul>
    </div>
  </div>`,
  styleUrls: ['./radian.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadianSummaryComponent implements OnInit {
  summary: RadianSummary | null = null;
  constructor(private service: DianExtraService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.service.radianSummary().subscribe({ next: (s) => { this.summary = s; this.cdr.markForCheck(); }, error: () => {} });
  }
}
