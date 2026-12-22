import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { ChatVentaService, ItemVenta, ProductoBusqueda, VentaContexto, VentaLinea, VentaPreparada } from './chat-venta.service';

interface LineaCarrito { cd: string; titulo: string; cantidad: number }

/**
 * Botón «Vender» del cuadro de escribir (ticket 1402), el mismo en WhatsApp, Instagram y Facebook. Abre un panel para
 * armar el pedido con el cliente del chat: busca productos, ve el precio de su lista y las existencias del canal
 * (siempre calculados por el servidor) y crea el pedido, una cotización o manda el enlace de pago de un pedido suyo.
 * Lo que sale hacia el cliente (enlace) se pone en el cuadro de texto para que la persona lo revise y lo envíe.
 */
@Component({
  selector: 'app-chat-venta',
  templateUrl: './chat-venta.component.html',
  styleUrls: ['./chat-venta.component.scss'],
})
export class ChatVentaComponent {
  @Input() threadId: string | null = null;
  @Input() deshabilitado = false;
  @Output() insertar = new EventEmitter<string>();

  abierto = false;
  cargando = false;
  ctx: VentaContexto | null = null;
  errorCarga = false;
  termino = '';
  resultados: ProductoBusqueda[] = [];
  buscando = false;
  carrito: LineaCarrito[] = [];
  modo: 'domicilio' | 'recoge' = 'domicilio';
  ciudad = '';
  direccion = '';
  medio = '';
  nombre = '';
  prep: VentaPreparada | null = null;
  trabajando = false;
  aviso = '';
  avisoError = false;
  private temporizador: any;

  constructor(private readonly venta: ChatVentaService) {}

  alternar(): void {
    if (this.deshabilitado || !this.threadId) return;
    this.abierto = !this.abierto;
    if (this.abierto) this.cargar();
  }

  cerrar(): void {
    this.abierto = false;
  }

  private cargar(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.venta.contexto(this.threadId as string).subscribe({
      next: (c) => {
        this.cargando = false;
        this.ctx = c;
        if (!this.medio && c.mediosPago.length) this.medio = c.mediosPago[0].paymentMethodId;
        if (!this.nombre && c.comprador.nombre) this.nombre = c.comprador.nombre;
      },
      error: () => {
        this.cargando = false;
        this.errorCarga = true;
      },
    });
  }

  alEscribir(): void {
    clearTimeout(this.temporizador);
    if (this.termino.trim().length < 2) {
      this.resultados = [];
      return;
    }
    this.temporizador = setTimeout(() => {
      this.buscando = true;
      this.venta.buscar(this.termino.trim()).subscribe({
        next: (r) => {
          this.buscando = false;
          this.resultados = r;
        },
        error: () => {
          this.buscando = false;
          this.resultados = [];
        },
      });
    }, 300);
  }

  agregar(p: ProductoBusqueda): void {
    const ya = this.carrito.find((l) => l.cd === p.cd);
    if (ya) ya.cantidad = Math.min(99, ya.cantidad + 1);
    else this.carrito.push({ cd: p.cd, titulo: p.titulo, cantidad: 1 });
    this.termino = '';
    this.resultados = [];
    this.recalcular();
  }

  quitar(l: LineaCarrito): void {
    this.carrito = this.carrito.filter((x) => x !== l);
    this.recalcular();
  }

  cambiarCantidad(l: LineaCarrito, ev: Event): void {
    const n = Math.floor(Number((ev.target as HTMLInputElement).value));
    l.cantidad = n >= 1 && n <= 99 ? n : 1;
    this.recalcular();
  }

  private get items(): ItemVenta[] {
    return this.carrito.map((l) => ({ productoId: l.cd, cantidad: l.cantidad }));
  }

  private get entrega() {
    return { modo: this.modo, ciudad: this.ciudad.trim(), direccion: this.direccion.trim() };
  }

  /** Precio, envío, total y existencias: siempre del servidor. */
  recalcular(): void {
    this.prep = null;
    this.aviso = '';
    if (!this.carrito.length || !this.threadId) return;
    this.trabajando = true;
    this.venta.preparar(this.threadId, this.items, this.entrega).subscribe({
      next: (p) => {
        this.trabajando = false;
        this.prep = p;
      },
      error: (e) => {
        this.trabajando = false;
        const b = e?.error;
        this.prep = b && typeof b === 'object' ? { ok: false, motivo: b.motivo || b.code, lineas: [], totales: null, faltantes: b.faltantes || [] } : null;
        this.avisar(b?.message || 'No se pudo calcular el pedido.', true);
      },
    });
  }

  get puedeCrear(): boolean {
    return !!this.prep?.ok && !!this.medio && !!this.nombre.trim() && !this.trabajando && (this.modo === 'recoge' || (!!this.ciudad.trim() && !!this.direccion.trim()));
  }

  crearPedido(): void {
    if (!this.puedeCrear || !this.threadId) return;
    this.trabajando = true;
    this.venta.crearPedido(this.threadId, { items: this.items, entrega: this.entrega, paymentMethodId: this.medio, cliente: { nombre: this.nombre.trim() } }).subscribe({
      next: (r) => {
        this.trabajando = false;
        this.avisar(`Pedido ${r.nroPedido} creado.`, false);
        if (r.url) this.insertar.emit(`Tu pedido ${r.nroPedido} está listo. Paga aquí: ${r.url}`);
        this.carrito = [];
        this.prep = null;
        this.cargar();
      },
      error: (e) => {
        this.trabajando = false;
        this.avisar(e?.error?.message || 'No se pudo crear el pedido.', true);
        this.recalcular();
      },
    });
  }

  crearCotizacion(): void {
    if (!this.carrito.length || !this.nombre.trim() || !this.threadId) return;
    this.trabajando = true;
    this.venta.crearCotizacion(this.threadId, { items: this.items, entrega: this.entrega, cliente: { nombre: this.nombre.trim() } }).subscribe({
      next: (r) => {
        this.trabajando = false;
        this.avisar(`Cotización ${r?.numero || ''} guardada en borrador.`, false);
        this.carrito = [];
        this.prep = null;
      },
      error: (e) => {
        this.trabajando = false;
        this.avisar(e?.error?.message || 'No se pudo guardar la cotización.', true);
      },
    });
  }

  enlace(nro: string): void {
    if (!this.threadId) return;
    this.venta.enlaceDePago(this.threadId, nro).subscribe({
      next: (r) => {
        this.insertar.emit(`Paga tu pedido ${nro} aquí: ${r.url}`);
        this.cerrar();
      },
      error: (e) => this.avisar(e?.error?.message || 'No se pudo generar el enlace.', true),
    });
  }

  lineaDe(l: LineaCarrito): VentaLinea | undefined {
    return this.prep?.lineas?.find((x: any) => (x.cd || x.productoId) === l.cd);
  }

  private avisar(texto: string, error: boolean): void {
    this.aviso = texto;
    this.avisoError = error;
  }

  @HostListener('document:keydown.escape', ['$event'])
  alEscape(ev: Event): void {
    if (!this.abierto) return;
    ev.stopPropagation();
    this.cerrar();
  }
}
