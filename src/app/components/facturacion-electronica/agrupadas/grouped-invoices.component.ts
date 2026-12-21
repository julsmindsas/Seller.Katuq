import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { CarteraService } from '../../../shared/services/cartera/cartera.service';
import { abrirFacturaAgrupada } from './grouped-invoice-modal.component';
import { Cutoff, GroupedInvoice, GroupedInvoiceService } from './grouped-invoice.service';

/** Facturas de varios pedidos, borradores de los cortes y los cortes programados por cliente (ticket 1281). */
@Component({ selector: 'app-grouped-invoices', templateUrl: './grouped-invoices.component.html', styleUrls: ['./grouped-invoice.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class GroupedInvoicesComponent implements OnInit, OnDestroy {
  grupos: GroupedInvoice[] | null = null;
  cortes: Cutoff[] = [];
  clientes: { documento: string; nombre: string }[] = [];
  nuevo = '';
  error = '';
  ocupado = '';
  readonly dias = [1, 2, 3, 4, 5, 6, 7];
  readonly diasMes = Array.from({ length: 31 }, (_, i) => i + 1);
  private guardado = '[]';
  private destroy$ = new Subject<void>();

  constructor(private servicio: GroupedInvoiceService, private cartera: CarteraService, private modal: NgbModal, private toastr: ToastrService, private t: TranslateService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.cargar();
    this.servicio.cutoffs().pipe(takeUntil(this.destroy$)).subscribe({ next: (c) => this.tomar(c), error: () => {} });
    // Los clientes que hoy deben son los que tienen sentido en un corte.
    this.cartera.getCartera().pipe(takeUntil(this.destroy$)).subscribe({ next: (r: any) => { this.clientes = (r?.clientes || []).filter((c: any) => /\d{5}/.test(c.documento || '')).map((c: any) => ({ documento: c.documento, nombre: c.nombre })); this.cdr.markForCheck(); }, error: () => {} });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  get borradores(): GroupedInvoice[] { return (this.grupos || []).filter((g) => g.estado === 'draft'); }
  get emitidas(): GroupedInvoice[] { return (this.grupos || []).filter((g) => g.estado !== 'draft'); }
  get cambio(): boolean { return JSON.stringify(this.cortes) !== this.guardado; }
  get disponibles() { return this.clientes.filter((c) => !this.cortes.some((x) => x.documento === c.documento)); }
  pedidosDe(g: GroupedInvoice): string { return g.pedidos.map((p) => p.nroPedido).join(', '); }

  cargar(): void {
    this.error = '';
    this.servicio.list().pipe(takeUntil(this.destroy$)).subscribe({ next: (g) => { this.grupos = g; this.cdr.markForCheck(); }, error: (e) => { this.error = this.mensaje(e); this.cdr.markForCheck(); } });
  }
  async revisar(g: GroupedInvoice): Promise<void> { if (await abrirFacturaAgrupada(this.modal, g.pedidos.map((p) => p.orderId), { borrador: g.estado === 'draft' ? g.id : '', agrupar: g.agrupar })) this.cargar(); }
  descartar(g: GroupedInvoice): void { this.correr(g.id, this.servicio.discard(g.id), () => this.cargar()); }
  reintentar(g: GroupedInvoice): void { this.correr(g.id, this.servicio.retry(g.id), (r: GroupedInvoice) => { this.toastr.success(this.t.instant('facturacionElectronica.agrupadas.salio', { numero: r.numero })); this.cargar(); }); }
  agregar(): void {
    const c = this.clientes.find((x) => x.documento === this.nuevo);
    if (c) this.cortes = [...this.cortes, { documento: c.documento, nombre: c.nombre, frecuencia: 'mensual', dia: 31, agrupar: 'producto' }];
    this.nuevo = '';
  }
  quitar(c: Cutoff): void { this.cortes = this.cortes.filter((x) => x !== c); }
  ajustar(c: Cutoff): void { if (c.frecuencia === 'quincenal') delete c.dia; else c.dia = c.frecuencia === 'semanal' ? 5 : 31; }
  guardar(): void { this.correr('cortes', this.servicio.saveCutoffs(this.cortes), (c: Cutoff[]) => { this.tomar(c); this.toastr.success(this.t.instant('facturacionElectronica.agrupadas.guardado')); }); }
  armar(): void { this.correr('armar', this.servicio.runCutoffs(), (r: { borradores: number }) => { this.toastr.info(this.t.instant(r.borradores ? 'facturacionElectronica.agrupadas.armados' : 'facturacionElectronica.agrupadas.nadaPorArmar', { n: r.borradores })); this.cargar(); }); }

  private correr(que: string, o: any, bien: (r: any) => void): void {
    this.ocupado = que;
    o.pipe(takeUntil(this.destroy$)).subscribe({ next: (r: any) => { this.ocupado = ''; bien(r); this.cdr.markForCheck(); }, error: (e: any) => { this.ocupado = ''; this.toastr.error(this.mensaje(e)); this.cdr.markForCheck(); } });
  }
  private tomar(c: Cutoff[]): void { this.cortes = JSON.parse(JSON.stringify(c || [])); this.guardado = JSON.stringify(this.cortes); this.cdr.markForCheck(); }
  private mensaje(e: any): string { return e?.error?.message || this.t.instant('facturacionElectronica.agrupadas.error'); }
}
