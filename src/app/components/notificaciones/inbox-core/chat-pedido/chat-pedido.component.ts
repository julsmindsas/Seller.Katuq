import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { Subscription } from 'rxjs';

import { VentasService } from '../../../../shared/services/ventas/ventas.service';
import { TranslateService } from '@ngx-translate/core';
import { ChatInsercionService } from '../chat-insercion.service';

/** Lo que el asesor necesita ver de un pedido sin salir del chat. */
export interface ResumenPedidoChat {
  nroPedido: string;
  fechaCreacion: string | null;
  estadoPago: string | null;
  estadoProceso: string | null;
  productos: { nombre: string; cantidad: number }[];
  total: number | null;
  anticipo: number | null;
  faltaPorPagar: number | null;
  formaEntrega: string | null;
  fechaEntrega: string | null;
  horarioEntrega: string | null;
  direccion: string | null;
  asesor: string | null;
  /** Pago cancelado, anulado o rechazado: no se muestra «Falta por pagar». */
  caido: boolean;
  /** Ticket 1671: enlace de pago del pedido (Wompi o Bold) si el pedido tiene uno; vacío = no. */
  enlacePago: string | null;
  /** …y ya venció según su fecha (no se ofrece mandarlo). */
  enlaceVencido: boolean;
  /** …y el pedido ya está pagado (no se ofrece mandarlo). */
  pagado: boolean;
}

const MAX_PRODUCTOS = 8;

/** Pura: enlace de pago del pedido (solo https), si ya venció y si el pedido ya está pagado. */
export function enlaceDe(p: any): Pick<ResumenPedidoChat, 'enlacePago' | 'enlaceVencido' | 'pagado'> {
  const info = p && typeof p.pagoInformation === 'object' && p.pagoInformation ? p.pagoInformation : {};
  const crudo = typeof info.linkPago === 'string' ? info.linkPago.trim() : '';
  const enlacePago = /^https:\/\/[^\s]+$/i.test(crudo) ? crudo : null;
  const vence = Date.parse(String(info.venceEn || ''));
  return {
    enlacePago,
    enlaceVencido: Number.isFinite(vence) && vence <= Date.now(),
    pagado: /^(aprobado|pagado)$/i.test(String((p && p.estadoPago) || '').trim()),
  };
}

/** Pura: del pedido completo saca solo lo que se muestra en el chat. */
export function resumirPedido(p: any): ResumenPedidoChat | null {
  if (!p || typeof p !== 'object') return null;
  const num = (v: any): number | null => {
    const n = typeof v === 'string' ? Number(v.replace(/[^0-9.-]/g, '')) : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const texto = (v: any): string | null => {
    const t = typeof v === 'string' ? v.trim() : '';
    return t || null;
  };
  const carrito = Array.isArray(p.carrito) ? p.carrito : [];
  const productos = carrito
    .map((l: any) => ({
      nombre: texto(l?.producto?.crearProducto?.titulo) || texto(l?.producto?.titulo) || texto(l?.producto?.nombre) || '—',
      cantidad: num(l?.cantidad) ?? 1,
    }))
    .slice(0, MAX_PRODUCTOS);
  const entrega = carrito[0]?.configuracion?.datosEntrega || {};
  const envio = p.envio || {};
  const direccion = [texto(envio.direccionEntrega), texto(envio.ciudad)].filter(Boolean).join(', ') || null;
  const asesor = p.asesorAsignado && typeof p.asesorAsignado === 'object'
    ? texto(p.asesorAsignado.name) || texto(p.asesorAsignado.nombre) || texto(p.asesorAsignado.email)
    : texto(p.asesorAsignado);
  return {
    nroPedido: String(p.nroPedido || ''),
    fechaCreacion: texto(p.fechaCreacion),
    estadoPago: texto(p.estadoPago),
    estadoProceso: texto(p.estadoProceso),
    productos,
    total: num(p.totalPedididoConDescuento) ?? num(p.subtotal),
    anticipo: num(p.anticipo),
    faltaPorPagar: num(p.faltaPorPagar),
    formaEntrega: texto(entrega.formaEntrega) || texto(p.formaEntrega),
    fechaEntrega: texto(p.fechaEntrega),
    horarioEntrega: texto(p.horarioEntrega),
    direccion,
    asesor,
    caido: /^(cancelado|anulado|rechazado)$/i.test(String(p.estadoPago || '').trim()),
    ...enlaceDe(p),
  };
}

/**
 * Detalle corto de un pedido dentro de la ficha del chat (WhatsApp y redes): productos, pago, entrega y
 * dirección, con el botón para abrirlo en Pedidos. Lee el pedido por su número (misma empresa, del token).
 */
@Component({
  selector: 'app-chat-pedido',
  templateUrl: './chat-pedido.component.html',
  styleUrls: ['./chat-pedido.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPedidoComponent implements OnChanges, OnDestroy {
  @Input() nroPedido = '';

  cargando = false;
  fallo = false;
  resumen: ResumenPedidoChat | null = null;
  readonly maxProductos = MAX_PRODUCTOS;
  totalLineas = 0;

  private sub: Subscription | null = null;

  /** Ticket 1671: aviso de que el enlace ya está en el cuadro de mensaje. */
  enlaceListo = false;

  constructor(
    private ventas: VentasService,
    private cdr: ChangeDetectorRef,
    private insercion: ChatInsercionService,
    private traducir: TranslateService,
  ) {}

  /** El botón existe si el cuadro de mensaje puede recibirlo y el pedido tiene un enlace que aún sirve. */
  get puedePonerEnlace(): boolean {
    const r = this.resumen;
    return !!r && !!r.enlacePago && !r.enlaceVencido && !r.pagado && !r.caido && this.insercion.disponible;
  }

  get enlaceVencidoVisible(): boolean {
    const r = this.resumen;
    return !!r && !!r.enlacePago && r.enlaceVencido && !r.pagado && !r.caido;
  }

  /** Pone el enlace en el cuadro de mensaje; el asesor lo revisa y lo envía él (nunca sale solo). */
  ponerEnlace(): void {
    const r = this.resumen;
    if (!r || !r.enlacePago) return;
    const monto = r.faltaPorPagar !== null && r.faltaPorPagar > 0 ? r.faltaPorPagar : r.total;
    const valor = monto !== null ? `$${Math.round(monto).toLocaleString('es-CO')}` : '';
    this.insercion.insertar(
      this.traducir.instant('notificaciones.chatPedido.textoEnlace', { nro: r.nroPedido, monto: valor, enlace: r.enlacePago }),
    );
    this.enlaceListo = true;
    this.cdr.markForCheck();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['nroPedido']) this.cargar();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  get enlacePedidos(): Record<string, string> {
    return { buscar: this.nroPedido };
  }

  cargar(): void {
    this.sub?.unsubscribe();
    this.resumen = null;
    this.enlaceListo = false;
    this.fallo = false;
    const nro = String(this.nroPedido || '').trim();
    if (!nro) return;
    this.cargando = true;
    this.sub = this.ventas.getPedidoPorNumero(nro).subscribe((pedido) => {
      this.cargando = false;
      this.totalLineas = Array.isArray((pedido as any)?.carrito) ? (pedido as any).carrito.length : 0;
      this.resumen = resumirPedido(pedido);
      this.fallo = !this.resumen;
      this.cdr.markForCheck();
    });
  }
}
