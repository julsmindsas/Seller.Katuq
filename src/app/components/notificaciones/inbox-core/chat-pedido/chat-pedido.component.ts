import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { Subscription } from 'rxjs';

import { VentasService } from '../../../../shared/services/ventas/ventas.service';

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
}

const MAX_PRODUCTOS = 8;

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

  constructor(private ventas: VentasService, private cdr: ChangeDetectorRef) {}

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
