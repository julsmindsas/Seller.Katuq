import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateService } from '@ngx-translate/core';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { GroupedInvoice, GroupedInvoiceService, GroupPreview, OrderInvoicing } from './grouped-invoice.service';

/** Revisa y emite una factura de varios pedidos, o una parte de un pedido (ticket 1281). Nada se envía sin confirmar aquí. */
@Component({ selector: 'app-grouped-invoice-modal', templateUrl: './grouped-invoice-modal.component.html', styleUrls: ['./grouped-invoice.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class GroupedInvoiceModalComponent implements OnInit, OnDestroy {
  orderIds: string[] = [];
  borrador = '';
  agrupar: 'pedido' | 'producto' = 'pedido';
  previa: GroupPreview | null = null;
  /** Cantidad por facturar de cada renglón: pedido → renglón → cantidad. */
  cantidades: Record<string, Record<number, number | null>> = {};
  observaciones = '';
  porCantidad = false;
  cargando = false;
  enviando = false;
  error = '';
  lista: GroupedInvoice | null = null;
  private llave = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  /** El pedido con que se calculó lo que está en pantalla: no se emite nada distinto de lo que la persona ve. */
  private vista = '';
  private espera?: ReturnType<typeof setTimeout>;
  private consulta?: Subscription;
  private destroy$ = new Subject<void>();

  constructor(public modal: NgbActiveModal, private servicio: GroupedInvoiceService, private cdr: ChangeDetectorRef, private t: TranslateService) {}

  ngOnInit(): void { this.porCantidad = this.orderIds.length === 1; this.ver(); }
  ngOnDestroy(): void { clearTimeout(this.espera!); this.destroy$.next(); this.destroy$.complete(); }

  /** Al cambiar una cantidad: espera a que termine de escribir. */
  cambio(): void { clearTimeout(this.espera!); this.espera = setTimeout(() => this.ver(), 350); }

  ver(): void {
    clearTimeout(this.espera!);
    this.consulta?.unsubscribe();
    this.cargando = true; this.error = '';
    const pide = JSON.stringify(this.pedido());
    this.consulta = this.servicio.preview(this.pedido()).pipe(takeUntil(this.destroy$)).subscribe({
      next: (p) => {
        this.previa = p; this.cargando = false;
        const primera = p.pedidos.some((o) => !this.cantidades[o.orderId]);
        p.pedidos.forEach((o) => { if (!this.cantidades[o.orderId]) this.cantidades[o.orderId] = Object.fromEntries(o.lineas.map((l) => [l.i, l.pendiente])); });
        this.vista = primera ? JSON.stringify(this.pedido()) : pide;
        this.cdr.markForCheck();
      },
      error: (e) => { this.cargando = false; this.error = e?.error?.message || this.t.instant('facturacionElectronica.agrupadas.error'); this.cdr.markForCheck(); },
    });
  }

  get valida(): boolean { return !!this.previa && this.vista === JSON.stringify(this.pedido()) && (!this.porCantidad || this.previa.pedidos.some((o) => o.lineas.some((l) => Number(this.cantidades[o.orderId]?.[l.i]) > 0))); }
  pasada(o: OrderInvoicing, i: number, pendiente: number): boolean { const v = Number(this.cantidades[o.orderId]?.[i]); return v < 0 || v > pendiente; }
  quitar(id: string): void { this.orderIds = this.orderIds.filter((x) => x !== id); delete this.cantidades[id]; if (this.orderIds.length) this.ver(); else this.modal.dismiss(); }

  private pedido() {
    const lineas = this.porCantidad && Object.keys(this.cantidades).length
      ? Object.fromEntries(this.orderIds.filter((id) => this.cantidades[id]).map((id) => [id, Object.entries(this.cantidades[id]).map(([i, qty]) => ({ i: Number(i), qty: Number(qty) || 0 })).filter((l) => l.qty > 0)])) : undefined;
    return { orderIds: this.orderIds, agrupar: this.agrupar, ...(lineas ? { lineas } : {}) };
  }

  emitir(): void {
    if (this.enviando || !this.valida) return;
    this.enviando = true; this.error = '';
    this.servicio.issue({ ...this.pedido(), llave: this.llave, ...(this.borrador ? { borrador: this.borrador } : {}), ...(this.observaciones.trim() ? { options: { observaciones: this.observaciones.trim() } } : {}) }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => { this.enviando = false; this.lista = r; this.cdr.markForCheck(); },
      error: (e) => { this.enviando = false; this.error = e?.error?.message || this.t.instant('facturacionElectronica.agrupadas.sinRespuesta'); this.cdr.markForCheck(); },
    });
  }
}

/** Abre la ventana. Devuelve true si salió la factura. */
export function abrirFacturaAgrupada(modal: NgbModal, orderIds: string[], opciones: { borrador?: string; agrupar?: 'pedido' | 'producto' } = {}): Promise<boolean> {
  const ref = modal.open(GroupedInvoiceModalComponent, { size: 'lg', scrollable: true, backdrop: 'static' });
  Object.assign(ref.componentInstance, { orderIds: [...orderIds], borrador: opciones.borrador || '', agrupar: opciones.agrupar || 'pedido' });
  return ref.result.then((r) => r === true, () => !!(ref.componentInstance as GroupedInvoiceModalComponent).lista);
}
