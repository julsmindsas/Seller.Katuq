import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { DianExtraService } from '../dian-extra.service';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';
import { abrirFacturaAgrupada } from '../agrupadas/grouped-invoice-modal.component';
import { IntegrationsService } from '../../integrations/integrations.service';
import { InvoicingTrayService, TrayAction, TrayItem, TrayResponse, TrayView } from './invoicing-tray.service';

/** Seis estados iguales para todos los proveedores (ticket 1277). */
const ESTADOS = ['pending', 'sending', 'accepted', 'rejected', 'providerError', 'voided'];
const TANDA = 20;

/**
 * FE-02 (ticket 1277): bandeja única de facturación. Muestra pedidos por facturar, por refacturar, en curso,
 * facturados y anulados con el proveedor que usa la empresa. Solo ofrece lo que ese proveedor soporta
 * (el servidor manda `actions`); no hay `if (proveedor === …)` aquí.
 */
@Component({
  selector: 'app-invoicing-tray',
  templateUrl: './invoicing-tray.component.html',
  styleUrls: ['./invoicing-tray.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoicingTrayComponent implements OnInit, OnChanges {
  /** Quien puede cambiar la regla (Administrador o Contador). */
  @Input() canConfigure = false;
  @Input() refreshKey = 0;
  /** Pide a la pantalla abrir una factura en «Facturas y notas». */
  @Output() openInvoice = new EventEmitter<string>();
  /** Pide a la pantalla abrir una revisión de factura lista para confirmar (la que deja «Anular y refacturar»). */
  @Output() openReview = new EventEmitter<string>();
  readonly motivosNota = ['1', '2', '3', '4', '5', '6'];

  readonly vistas: { id: TrayView; icon: string }[] = [
    { id: 'toInvoice', icon: 'pi-inbox' },
    { id: 'toReinvoice', icon: 'pi-replay' },
    { id: 'inProgress', icon: 'pi-clock' },
    { id: 'invoiced', icon: 'pi-check-circle' },
    { id: 'voided', icon: 'pi-ban' },
  ];
  view: TrayView = 'toInvoice';
  data: TrayResponse | null = null;
  items: TrayItem[] = [];
  cargando = false;
  error = '';
  seleccion = new Set<string>();
  enviando = new Set<string>();
  procesandoLote = false;
  private readonly COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

  constructor(
    private servicio: InvoicingTrayService,
    private dianExtra: DianExtraService,
    private integraciones: IntegrationsService,
    private router: Router,
    private traducir: TranslateService,
    private cdr: ChangeDetectorRef,
    private modal: NgbModal,
  ) {}

  ngOnInit(): void { this.cargar(true); }

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios.refreshKey && !cambios.refreshKey.firstChange) this.cargar(true);
  }

  get proveedor(): string { return (this.data && this.data.provider && this.data.provider.id) || ''; }
  get nombreProveedor(): string { return (this.data && this.data.provider && this.data.provider.name) || ''; }
  get sinProveedor(): boolean { return !!this.data && !this.proveedor; }
  get conteo(): Record<string, number> { return (this.data && this.data.counts) || {}; }
  get seleccionables(): TrayItem[] { return this.items.filter((i) => this.puede(i, 'invoice') || this.puede(i, 'retry') || this.puede(i, 'invoicePart')); }
  get todosSeleccionados(): boolean { const s = this.seleccionables; return s.length > 0 && s.every((i) => this.seleccion.has(i.orderId)); }

  cambiarVista(v: TrayView): void {
    if (v === this.view) return;
    this.view = v; this.seleccion.clear(); this.cargar(true);
  }

  cargar(reiniciar: boolean): void {
    this.cargando = true; this.error = '';
    const cursor = reiniciar ? null : (this.data && this.data.nextCursor);
    this.servicio.tray(this.view, cursor).subscribe({
      next: (r) => {
        this.data = r;
        this.items = reiniciar ? r.items : [...this.items, ...r.items];
        this.cargando = false; this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargando = false;
        this.error = (e && e.error && e.error.message) || this.traducir.instant('facturacionElectronica.bandeja.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  cambiarRegla(valor: string): void {
    this.servicio.saveRule(valor as TrayResponse['rule']).subscribe({
      next: () => { this.cargar(true); },
      error: (e) => Swal.fire({ icon: 'error', title: this.traducir.instant('facturacionElectronica.bandeja.reglaNoGuardada'), text: (e && e.error && e.error.message) || '' }),
    });
  }

  puede(i: TrayItem, a: TrayAction): boolean { return i.actions.indexOf(a) >= 0; }
  etiquetaEstado(s: string): string { return ESTADOS.indexOf(s) >= 0 ? this.traducir.instant('facturacionElectronica.bandeja.estado.' + s) : s; }
  dinero(v: number): string { return this.COP.format(Math.round(Number(v) || 0)); }
  trackItem(_: number, i: TrayItem): string { return i.orderId + (i.creditNote || '') + i.state; }

  alternar(i: TrayItem): void {
    if (this.seleccion.has(i.orderId)) this.seleccion.delete(i.orderId); else this.seleccion.add(i.orderId);
  }
  alternarTodos(): void {
    if (this.todosSeleccionados) this.seleccion.clear(); else this.seleccionables.forEach((i) => this.seleccion.add(i.orderId));
  }

  /** Ticket 1281: los escogidos en una sola factura, o una parte de un pedido. */
  get agrupables(): TrayItem[] { return this.items.filter((i) => this.seleccion.has(i.orderId) && this.puede(i, 'invoicePart')); }
  async facturarJuntos(): Promise<void> { if (await abrirFacturaAgrupada(this.modal, this.agrupables.map((i) => i.orderId), { agrupar: 'producto' })) { this.seleccion.clear(); this.cargar(true); } }
  async facturarParte(i: TrayItem): Promise<void> { if (await abrirFacturaAgrupada(this.modal, [i.orderId])) this.cargar(true); }

  abrirPedido(i: TrayItem): void { if (i.orderNumber) this.router.navigate(['/ventas/pedidos'], { queryParams: { buscar: i.orderNumber } }); }
  abrirFactura(i: TrayItem): void { if (i.invoice && i.invoice.number != null) this.openInvoice.emit(String(i.invoice.number)); }
  completarCorreo(i: TrayItem): void { this.abrirPedido(i); }

  /**
   * FE-06: anula con nota crédito total y deja lista la factura nueva para confirmar. Primero se explica qué pasa y se pide el
   * motivo (tabla de la DIAN); la factura nueva no se envía hasta que se confirme su resumen.
   */
  /** FE-09 (ticket 1264): tiquete POS electrónico de una venta del punto de venta; el sistema impide emitir dos para la misma venta. */
  tiquetePos(i: TrayItem): void {
    this.enviando.add(i.orderId); this.cdr.markForCheck();
    this.dianExtra.posTicket(i.orderId).subscribe({
      next: (res) => { this.enviando.delete(i.orderId); Swal.fire({ icon: 'success', title: this.traducir.instant('facturacionElectronica.pos.emitido', { numero: res.document.number }) }); this.cargar(true); },
      error: (e) => { this.enviando.delete(i.orderId); this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.traducir.instant('facturacionElectronica.pos.noSeEmitio'), text: (e && e.error && e.error.message) || '' }); },
    });
  }

  /** D-419: «No requiere factura» de una venta POS (se puede deshacer mientras no tenga documento). */
  alternarSinFactura(i: TrayItem): void {
    this.enviando.add(i.orderId); this.cdr.markForCheck();
    this.dianExtra.setNoInvoice(i.orderId, !i.noInvoiceRequested).subscribe({
      next: () => { this.enviando.delete(i.orderId); this.cargar(true); },
      error: (e) => { this.enviando.delete(i.orderId); this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.traducir.instant('facturacionElectronica.pos.noSeMarco'), text: (e && e.error && e.error.message) || '' }); },
    });
  }

  /** FE-09 contingencia: reenviar lo que quedó en cola, con el mismo número. */
  reintentarCola(): void {
    this.procesandoLote = true; this.cdr.markForCheck();
    this.dianExtra.retryQueue().subscribe({
      next: (r) => { this.procesandoLote = false; Swal.fire({ icon: r.enCola ? 'info' : 'success', title: this.traducir.instant('facturacionElectronica.pos.colaResultado', { ok: r.aceptados, cola: r.enCola }) }); this.cargar(true); },
      error: (e) => { this.procesandoLote = false; this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.traducir.instant('facturacionElectronica.pos.colaError'), text: (e && e.error && e.error.message) || '' }); },
    });
  }

  /** FE-09: el cliente pide factura de un tiquete POS ya emitido: se anula el tiquete con su nota de ajuste y se prepara la factura. */
  convertirTiquete(i: TrayItem): void {
    Swal.fire({ icon: 'warning', title: this.traducir.instant('facturacionElectronica.pos.convertirTitulo', { numero: (i.invoice && i.invoice.number) || '' }), text: this.traducir.instant('facturacionElectronica.pos.convertirTexto'),
      showCancelButton: true, confirmButtonColor: '#5F3FE0', confirmButtonText: this.traducir.instant('facturacionElectronica.pos.convertir'), cancelButtonText: this.traducir.instant('facturacionElectronica.bandeja.ahoraNo') }).then((r) => {
      if (!r.isConfirmed) return;
      this.enviando.add(i.orderId); this.cdr.markForCheck();
      this.dianExtra.convertPosTicket(i.orderId).subscribe({
        next: (res) => {
          this.enviando.delete(i.orderId);
          if (res.queued) Swal.fire({ icon: 'info', title: res.message || '' });
          else if (res.warning) Swal.fire({ icon: 'warning', title: this.traducir.instant('facturacionElectronica.bandeja.salioConAvisos'), text: res.warning });
          else Swal.fire({ icon: 'success', title: this.traducir.instant('facturacionElectronica.pos.convertido', { nota: res.adjustment || '' }) });
          if (res.review) this.openReview.emit(res.review.requestId);
          this.cargar(true);
        },
        error: (e) => { this.enviando.delete(i.orderId); this.cdr.markForCheck(); Swal.fire({ icon: 'error', title: this.traducir.instant('facturacionElectronica.pos.noSeConvirtio'), text: (e && e.error && e.error.message) || '' }); },
      });
    });
  }

  refacturar(i: TrayItem): void {
    const opciones: Record<string, string> = {};
    for (const c of this.motivosNota) opciones[c] = this.traducir.instant('facturacionElectronica.bandeja.motivo.' + c);
    Swal.fire({
      icon: 'warning',
      title: this.traducir.instant('facturacionElectronica.bandeja.refacturarTitulo', { pedido: i.orderNumber || i.orderId }),
      html: '<p>' + this.escapar(this.traducir.instant('facturacionElectronica.bandeja.refacturarExplica', { factura: (i.invoice && i.invoice.number) || '' })) + '</p>',
      input: 'select', inputOptions: opciones, inputValue: '2',
      showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: this.traducir.instant('facturacionElectronica.bandeja.siRefacturar'),
      cancelButtonText: this.traducir.instant('facturacionElectronica.bandeja.ahoraNo'),
    }).then((r) => {
      if (!r.isConfirmed) return;
      const code = String(r.value || '2');
      this.enviando.add(i.orderId); this.cdr.markForCheck();
      this.servicio.reinvoice(i.orderId, { code, description: opciones[code] }).subscribe({
        next: (res) => {
          this.enviando.delete(i.orderId);
          const d = res.data;
          if (d.warning) Swal.fire({ icon: 'warning', title: this.traducir.instant('facturacionElectronica.bandeja.salioConAvisos'), text: d.warning });
          else Swal.fire({ icon: 'success', title: this.traducir.instant('facturacionElectronica.bandeja.facturaAnulada'), text: this.traducir.instant('facturacionElectronica.bandeja.revisaLaNueva', { nota: d.creditNote || '' }) });
          if (d.review) this.openReview.emit(d.review.requestId);
          this.cargar(true);
        },
        error: (e) => {
          this.enviando.delete(i.orderId); this.cdr.markForCheck();
          Swal.fire({ icon: 'error', title: this.traducir.instant('facturacionElectronica.bandeja.noSeRefacturo'), text: (e && e.error && e.error.message) || '' });
        },
      });
    });
  }

  facturar(i: TrayItem): void {
    Swal.fire({
      icon: 'question',
      title: this.traducir.instant('facturacionElectronica.bandeja.confirmaUno', { pedido: i.orderNumber || i.orderId }),
      text: this.traducir.instant('facturacionElectronica.bandeja.confirmaCon', { proveedor: this.nombreProveedor }),
      showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: this.traducir.instant('facturacionElectronica.bandeja.siFacturar'),
      cancelButtonText: this.traducir.instant('facturacionElectronica.bandeja.ahoraNo'),
    }).then((r) => { if (r.isConfirmed) this.enviarLote([i]); });
  }

  facturarSeleccion(): void {
    const lote = this.items.filter((i) => this.seleccion.has(i.orderId) && (this.puede(i, 'invoice') || this.puede(i, 'retry')));
    if (!lote.length) return;
    Swal.fire({
      icon: 'question',
      title: this.traducir.instant('facturacionElectronica.bandeja.confirmaVarios', { cantidad: lote.length }),
      text: this.traducir.instant('facturacionElectronica.bandeja.confirmaCon', { proveedor: this.nombreProveedor }),
      showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: this.traducir.instant('facturacionElectronica.bandeja.siFacturar'),
      cancelButtonText: this.traducir.instant('facturacionElectronica.bandeja.ahoraNo'),
    }).then((r) => { if (r.isConfirmed) this.enviarLote(lote); });
  }

  /**
   * Envía en serie, hasta 20 por tanda: el servidor limita las escrituras por IP. Si responde 429 se
   * detiene y deja marcados los que faltan (nunca se reintenta solo, para no duplicar una factura).
   */
  private async enviarLote(lote: TrayItem[]): Promise<void> {
    this.procesandoLote = true; this.cdr.markForCheck();
    const tanda = lote.slice(0, TANDA);
    const fallidos: string[] = [];
    let pausado = false;
    for (const i of tanda) {
      this.enviando.add(i.orderId); this.cdr.markForCheck();
      try {
        await this.integraciones.createAccountingInvoiceAsync(this.proveedor, i.orderId).toPromise();
        this.seleccion.delete(i.orderId);
      } catch (e: any) {
        this.enviando.delete(i.orderId);
        if (e && e.status === 429) { pausado = true; break; }
        fallidos.push((i.orderNumber || i.orderId) + ': ' + ((e && e.error && e.error.message) || ''));
      }
    }
    this.procesandoLote = false;
    const faltan = lote.length - tanda.length;
    const html = [
      fallidos.length ? `<p>${this.traducir.instant('facturacionElectronica.bandeja.noSalieron')}</p><ul style="text-align:left">${fallidos.map((f) => '<li>' + this.escapar(f) + '</li>').join('')}</ul>` : '',
      pausado || faltan > 0 ? `<p>${this.traducir.instant('facturacionElectronica.bandeja.faltanPorEnviar')}</p>` : '',
    ].join('');
    await Swal.fire({
      icon: fallidos.length || pausado ? 'warning' : 'success',
      title: this.traducir.instant(fallidos.length ? 'facturacionElectronica.bandeja.salioConAvisos' : 'facturacionElectronica.bandeja.enviadas'),
      html: html || this.traducir.instant('facturacionElectronica.bandeja.katuqLasProcesa'),
      confirmButtonText: this.traducir.instant('comun.entendido'),
    });
    setTimeout(() => this.cargar(true), 2500);
  }

  private escapar(t: string): string {
    return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
  }
}
