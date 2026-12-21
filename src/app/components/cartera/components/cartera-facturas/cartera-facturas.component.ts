import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { CarteraService } from '../../../../shared/services/cartera/cartera.service';
import { EstadoPagoFactura, FacturaCartera, FacturasCarteraResponse, RetencionPorCertificar } from '../../../../shared/services/cartera/cartera.models';
import { copiarEnlaceCliente } from '../cartera-portal/copiar-enlace';
import { abrirPagoCartera, abrirPdf, DocumentoPorPagar } from '../pago-cartera/pago-cartera.component';

const ESTADOS: EstadoPagoFactura[] = ['vencida', 'pendiente', 'abonada', 'pagada', 'anulada'];
const POR_PAGINA = 50;
const diaISO = (d: Date) => new Date(d.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * Ticket 1280: las facturas del comercio (propias y de otros proveedores) con lo que falta por cobrar de cada una. El
 * saldo de la factura de un pedido es el del pedido; el de una factura sin pedido vive en la factura. Nada se suma dos veces.
 */
@Component({
  selector: 'app-cartera-facturas',
  templateUrl: './cartera-facturas.component.html',
  styleUrls: ['./cartera-facturas.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarteraFacturasComponent implements OnInit, OnDestroy {
  /** Quedó un pago: la cartera por cliente también cambia. */
  @Output() cambio = new EventEmitter<void>();

  data: FacturasCarteraResponse | null = null;
  retenciones: RetencionPorCertificar[] = [];
  verRetenciones = false;
  cargando = false;
  error = '';
  desde = diaISO(new Date(Date.now() - 90 * 86400000));
  hasta = diaISO(new Date());
  estado: EstadoPagoFactura | '' = '';
  buscar = '';
  tope = POR_PAGINA;
  readonly estados = ESTADOS;
  private destroy$ = new Subject<void>();

  constructor(
    private cartera: CarteraService,
    private modal: NgbModal,
    private cdr: ChangeDetectorRef,
    private toastr: ToastrService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  copiarEnlace(f: FacturaCartera): void { copiarEnlaceCliente(this.cartera, this.toastr, this.translate, f.documento, f.numero); }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.cartera.getFacturas(this.desde, this.hasta).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.data = r;
        this.cargando = false;
        this.tope = POR_PAGINA;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.cargando = false;
        this.error = err?.status === 400 && err?.error?.message ? err.error.message : this.translate.instant('cartera.facturas.noCargo');
        this.cdr.markForCheck();
      },
    });
    this.cartera.getRetenciones().pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.retenciones = r?.retenciones || [];
        this.cdr.markForCheck();
      },
      error: () => (this.retenciones = []),
    });
  }

  get filtradas(): FacturaCartera[] {
    const q = this.buscar.trim().toLowerCase();
    return (this.data?.facturas || []).filter((f) => (!this.estado || f.estado === this.estado) &&
      (!q || [f.numero, f.nroPedido, f.clienteNombre, f.documento].some((t) => String(t || '').toLowerCase().includes(q))));
  }

  get visibles(): FacturaCartera[] {
    return this.filtradas.slice(0, this.tope);
  }

  get porCobrar(): number {
    return (this.data?.facturas || []).reduce((s, f) => s + f.saldo, 0);
  }

  elegirEstado(e: EstadoPagoFactura): void {
    this.estado = this.estado === e ? '' : e;
    this.tope = POR_PAGINA;
  }

  verMas(): void {
    this.tope += POR_PAGINA;
  }

  verPdf(f: FacturaCartera): void {
    this.cartera.facturaPdf(f.numero).subscribe({ next: abrirPdf, error: () => this.toastr.error(this.translate.instant('cartera.facturas.sinPdf')) });
  }

  /** El pago se puede repartir entre todo lo que el mismo cliente debe en el período. */
  pagar(f: FacturaCartera): void {
    const documentos: DocumentoPorPagar[] = (this.data?.facturas || [])
      .filter((x) => x.saldo > 0 && x.documento === f.documento)
      .map((x) => ({ id: x.id, nroPedido: x.nroPedido, factura: x.numero, saldo: x.saldo, diasVencido: x.diasVencido }));
    abrirPagoCartera(this.modal, { documento: f.documento, nombre: f.clienteNombre, documentos, elegido: f.id }).then((hubo) => {
      if (!hubo) return;
      this.cargar();
      this.cambio.emit();
    });
  }

  recibirCertificado(r: RetencionPorCertificar): void {
    this.cartera.recibirCertificado(r.paymentId).subscribe({
      next: () => {
        this.retenciones = this.retenciones.filter((x) => x !== r);
        this.toastr.success(this.translate.instant('cartera.facturas.certificadoListo'));
        this.cdr.markForCheck();
      },
      error: () => this.toastr.error(this.translate.instant('cartera.pago.noSePudo')),
    });
  }

  trackById(_i: number, f: FacturaCartera): string {
    return f.numero + f.id;
  }
}
