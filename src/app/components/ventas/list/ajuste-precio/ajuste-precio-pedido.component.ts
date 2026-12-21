import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { Subscription } from 'rxjs';
import {
  AjustePrecioPedidoService, DecisionLinea, IntencionLinea, IntencionLista, IntencionPrecio, LineaOpcionPrecio,
  ListaPrecioOpcion, OpcionesAjustePrecio, VistaPrevioPrecio,
} from './ajuste-precio-pedido.service';

export type ModoAjustePrecio = 'linePrice' | 'priceList';

/** Motivo máximo que acepta el servidor. */
export const MAX_MOTIVO_AJUSTE_PRECIO = 500;

/** Lo que la persona escogió para una línea (solo cuando se sale de la opción por defecto del servidor). */
interface EleccionLinea {
  accion: 'applyList' | 'keepCurrent' | 'manual' | '';
  precio: number | null;
}

/**
 * «Corregir precio» (ticket 1355) y «Cambiar tipo de precio» (ticket 1356) de un pedido ya creado. Una sola ventana:
 *  1. Elegir qué se cambia (una línea y su precio nuevo, o la lista de precios nueva) y escribir el motivo.
 *  2. «Revisar cambios»: el servidor devuelve el antes y el después exactos (productos, descuentos, domicilio, IVA, total,
 *     pagado y lo que falta por pagar), línea por línea, y los bloqueos (por ejemplo, lo pagado pasaría el nuevo total).
 *  3. «Confirmar cambio»: se aplica lo MISMO que se vio. Cualquier edición posterior vuelve a pedir la revisión.
 * El navegador no calcula dinero. Un fallo de red al confirmar conserva la operación: reintentar no mueve el dinero dos veces.
 * Textos en español fijo (las pantallas de pedidos no traducen). Angular 14: OnPush, sin signals.
 */
@Component({
  selector: 'app-ajuste-precio-pedido',
  templateUrl: './ajuste-precio-pedido.component.html',
  styleUrls: ['./ajuste-precio-pedido.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AjustePrecioPedidoComponent implements OnInit, OnDestroy {
  @Input() pedido: any = null;
  @Input() modo: ModoAjustePrecio = 'linePrice';

  opciones: OpcionesAjustePrecio | null = null;
  cargando = true;
  errorCarga = '';

  // ── Corregir precio ──
  lineaElegida: LineaOpcionPrecio | null = null;
  precioNuevo: number | null = null;

  // ── Cambiar tipo de precio ──
  listaElegida: ListaPrecioOpcion | null = null;
  actualizarFicha = false;
  elecciones: { [indice: number]: EleccionLinea } = {};

  motivo = '';
  readonly maxMotivo = MAX_MOTIVO_AJUSTE_PRECIO;

  vista: VistaPrevioPrecio | null = null;
  /** La vista de pantalla corresponde a lo que hay escrito ahora (nada se editó después de revisar). */
  vistaVigente = false;
  cargandoVista = false;
  errorVista = '';

  guardando = false;
  errorGuardar = '';
  /** Un fallo de red o de servidor al confirmar: se puede reintentar la MISMA operación. */
  puedeReintentar = false;

  private intencionRevisada: IntencionPrecio | null = null;
  private peticion?: Subscription;

  constructor(public activeModal: NgbActiveModal, private servicio: AjustePrecioPedidoService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.peticion = this.servicio.opciones(this.idPedido).subscribe({
      next: (o) => {
        this.opciones = o;
        this.cargando = false;
        if (this.modo === 'linePrice') {
          const elegibles = this.lineasElegibles;
          if (elegibles.length === 1) this.lineaElegida = elegibles[0];
        } else {
          this.listaElegida = null;
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.cargando = false;
        this.errorCarga = err?.error?.message || 'No pudimos revisar el pedido. Inténtalo de nuevo.';
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.peticion?.unsubscribe();
  }

  // ── Datos del pedido ──
  get idPedido(): string {
    return String(this.pedido?._id || this.pedido?.id || '');
  }
  get numeroPedido(): string {
    return this.pedido?.nroPedido ? String(this.pedido.nroPedido) : '';
  }
  get titulo(): string {
    return this.modo === 'linePrice' ? 'Corregir precio' : 'Cambiar tipo de precio';
  }
  get disponible(): boolean {
    const o = this.opciones;
    if (!o) return false;
    if (this.modo === 'linePrice') return o.capabilities.correctLinePrice && this.lineasElegibles.length > 0;
    return o.capabilities.changePriceList && o.lists.length > 0;
  }
  get motivoNoDisponible(): string {
    const o = this.opciones;
    if (!o) return '';
    if (this.modo === 'linePrice' && o.capabilities.correctLinePrice && !this.lineasElegibles.length) {
      return 'Ninguna línea de este pedido tiene precio editable.';
    }
    if (this.modo === 'priceList' && o.capabilities.changePriceList && !o.lists.length) return 'La empresa no tiene listas de precios activas.';
    return o.availability?.reason?.message || 'Esta opción no está disponible para este pedido.';
  }
  get lineasElegibles(): LineaOpcionPrecio[] {
    return (this.opciones?.lines || []).filter((l) => l.eligible);
  }
  get listasOtras(): ListaPrecioOpcion[] {
    return (this.opciones?.lists || []).filter((l) => !l.current);
  }
  get listaActual(): string {
    return this.opciones?.currentList?.nombre || this.pedido?.cliente?.categoria?.nombre || 'Sin lista';
  }
  nombreLinea(indice: number): string {
    const p = this.pedido?.carrito?.[indice]?.producto;
    return String(p?.crearProducto?.titulo || p?.nombre || p?.identificacion?.referencia || `Producto ${indice + 1}`).trim();
  }

  // ── Ediciones: cualquier cambio invalida la revisión ──
  private invalidar(): void {
    this.vistaVigente = false;
    this.errorGuardar = '';
    this.puedeReintentar = false;
    this.cdr.markForCheck();
  }
  alElegirLinea(l: LineaOpcionPrecio): void {
    this.lineaElegida = l;
    this.invalidar();
  }
  alEscribirPrecio(valor: string): void {
    const n = valor === '' ? null : Number(valor);
    this.precioNuevo = n !== null && Number.isFinite(n) && n >= 0 ? n : null;
    this.invalidar();
  }
  alElegirLista(id: string): void {
    this.listaElegida = (this.opciones?.lists || []).find((l) => l.id === id) || null;
    this.elecciones = {};
    this.vista = null;
    this.invalidar();
  }
  alCambiarFicha(valor: boolean): void {
    this.actualizarFicha = valor;
    this.invalidar();
  }
  alEscribirMotivo(): void {
    this.invalidar();
  }
  eleccion(indice: number): EleccionLinea {
    return this.elecciones[indice] || { accion: '', precio: null };
  }
  elegirAccion(indice: number, accion: EleccionLinea['accion']): void {
    this.elecciones = { ...this.elecciones, [indice]: { accion, precio: this.eleccion(indice).precio } };
    this.invalidar();
  }
  escribirPrecioLinea(indice: number, valor: string): void {
    const n = valor === '' ? null : Number(valor);
    this.elecciones = { ...this.elecciones, [indice]: { accion: 'manual', precio: n !== null && Number.isFinite(n) && n >= 0 ? n : null } };
    this.invalidar();
  }
  usarListaEnManual(indice: number, usar: boolean): void {
    this.elecciones = { ...this.elecciones, [indice]: { accion: usar ? 'applyList' : '', precio: null } };
    this.invalidar();
  }

  // ── Revisar ──
  private referencia(indice: number): { index: number; productId: string; fingerprint: string } | null {
    const l = (this.opciones?.lines || []).find((x) => x.index === indice);
    return l ? { index: l.index, productId: l.productId, fingerprint: l.fingerprint } : null;
  }
  private armarIntencion(): IntencionPrecio | null {
    const motivo = this.motivo.trim();
    if (!motivo) return null;
    if (this.modo === 'linePrice') {
      const l = this.lineaElegida;
      if (!l || this.precioNuevo === null) return null;
      const i: IntencionLinea = { kind: 'linePrice', orderId: this.idPedido, line: { index: l.index, productId: l.productId, fingerprint: l.fingerprint },
        unitPriceWithoutTax: this.precioNuevo, reason: motivo };
      return i;
    }
    if (!this.listaElegida) return null;
    const decisiones: DecisionLinea[] = [];
    for (const clave of Object.keys(this.elecciones)) {
      const indice = Number(clave), e = this.elecciones[indice], ref = this.referencia(indice);
      if (!ref || !e.accion) continue;
      if (e.accion === 'manual') {
        if (e.precio === null) return null;
        decisiones.push({ line: ref, action: 'manual', unitPriceWithoutTax: e.precio });
      } else decisiones.push({ line: ref, action: e.accion });
    }
    const i: IntencionLista = { kind: 'priceList', orderId: this.idPedido, priceListId: this.listaElegida.id, lineDecisions: decisiones,
      updateCustomerType: this.actualizarFicha && !!this.opciones?.capabilities.updateCustomerType, reason: motivo };
    return i;
  }
  get puedeRevisar(): boolean {
    return !this.cargandoVista && !this.guardando && this.armarIntencion() !== null;
  }
  revisar(): void {
    const intencion = this.armarIntencion();
    if (!intencion || this.cargandoVista) return;
    this.peticion?.unsubscribe();
    this.cargandoVista = true;
    this.errorVista = '';
    this.errorGuardar = '';
    this.puedeReintentar = false;
    this.peticion = this.servicio.vistaPrevia(intencion).subscribe({
      next: (v) => {
        this.cargandoVista = false;
        this.vista = v;
        this.intencionRevisada = intencion;
        this.vistaVigente = true;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.cargandoVista = false;
        this.vistaVigente = false;
        this.errorVista = err?.error?.message || 'No pudimos revisar el cambio. Inténtalo de nuevo.';
        this.cdr.markForCheck();
      },
    });
  }

  // ── Confirmar ──
  get bloqueos(): { code: string; message: string }[] {
    return this.vista?.blocks || [];
  }
  get puedeConfirmar(): boolean {
    const v = this.vista;
    return !!v && this.vistaVigente && !!v.previewToken && !v.blocks.length && !this.guardando && !this.cargandoVista && !!this.intencionRevisada;
  }
  confirmar(): void {
    const v = this.vista;
    if (!v || !this.puedeConfirmar || !v.previewToken || !this.intencionRevisada) return;
    this.guardando = true;
    this.errorGuardar = '';
    this.puedeReintentar = false;
    this.peticion?.unsubscribe();
    this.peticion = this.servicio.confirmar(v.operationId, v.previewToken, this.intencionRevisada).subscribe({
      next: (r) => {
        this.guardando = false;
        this.activeModal.close({ cambio: true, resultado: r });
      },
      error: (err) => {
        this.guardando = false;
        const estado = Number(err?.status);
        const mensaje = err?.error?.message;
        if (estado === 409 || estado === 410 || estado === 422 || estado === 403 || estado === 400) {
          // El servidor rechazó: lo revisado ya no vale. Hay que revisar de nuevo con los datos vigentes.
          this.vistaVigente = false;
          this.errorGuardar = `${mensaje || 'El pedido cambió.'} Revisa los cambios otra vez.`;
        } else {
          // Sin respuesta o error del servidor: el resultado es incierto. Se conserva la operación y se puede reintentar sin riesgo.
          this.puedeReintentar = true;
          this.errorGuardar = mensaje || 'No pudimos confirmar el resultado. Puedes reintentar: no se cobrará ni se cambiará dos veces.';
        }
        this.cdr.markForCheck();
      },
    });
  }

  cerrar(): void {
    if (this.guardando) return;
    this.activeModal.dismiss('cancelado');
  }

  formatoPesos(n: number | null | undefined): string {
    const valor = Math.round((Number(n) || 0) * 100) / 100;
    return `$${valor.toLocaleString('es-CO', { maximumFractionDigits: 2 })}`;
  }
  /** Diferencia de dos importes que ya vienen del servidor (solo para mostrarla). */
  diferencia(antes: number, despues: number): number {
    return Math.round(((Number(despues) || 0) - (Number(antes) || 0)) * 100) / 100;
  }
  textoAccion(a: string, tieneLista: boolean): string {
    if (a === 'preserveManual') return 'Precio manual conservado';
    if (a === 'keepCurrent') return 'Conserva el precio actual';
    if (a === 'manual') return 'Precio escrito por ti';
    return tieneLista ? 'Precio de la lista nueva' : '';
  }
  trackIndice = (_: number, x: { index: number }) => x.index;
  trackLinea = (_: number, x: { lineKey: string }) => x.lineKey;
  trackBloqueo = (_: number, x: { code: string }) => x.code;
}
