import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { BaseService } from "../../shared/services/base.service";

/** Producto tal como lo ve el comprador: sin stock, sin costo, sin datos internos. */
export interface CatalogoPublicoProducto {
  productoId: string;
  titulo: string;
  descripcion: string;
  referencia: string;
  imagen: string | null;
  precioConIva: number;
  disponible: boolean;
  /** KCAT-E5: solo viene si el vendedor eligió tema o modo. */
  categoria?: string;
}

export interface CatalogoPublicoView {
  nombre: string;
  descripcion: string;
  /** Identidad del comercio; opcional hasta que el servidor la envíe. */
  tienda?: { nombre?: string; logo?: string | null };
  productos: CatalogoPublicoProducto[];
  /** KCAT-E5: cómo presentarse. Sin esto, la grilla de siempre. */
  presentacion?: { tema: "grilla" | "lista-rapida" | "tabla-mayorista"; modo: "" | "single" | "few" | "few_categories" | "many_categories" | "many_products" };
}

export interface SolicitudCatalogo {
  nombre: string;
  telefono?: string;
  email?: string;
  mensaje?: string;
  items: { productoId: string; cantidad: number }[];
}

@Injectable({ providedIn: "root" })
export class CatalogoPublicoService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  /** Vitrina por token público (sin login). */
  getPublico(token: string): Observable<{ success: boolean; data: CatalogoPublicoView }> {
    return this.get<{ success: boolean; data: CatalogoPublicoView }>(
      `/v1/catalogos/public/${encodeURIComponent(token)}`
    );
  }

  /**
   * Envía el carrito del comprador. Solo viajan producto y cantidad: el precio
   * lo resuelve el servidor, así que aquí no se manda ninguna cifra.
   */
  enviarSolicitud(
    token: string,
    body: SolicitudCatalogo
  ): Observable<{ success: boolean; message?: string; data?: { referencia: string } }> {
    return this.post<{ success: boolean; message?: string; data?: { referencia: string } }>(
      `/v1/catalogos/public/${encodeURIComponent(token)}/solicitud`,
      body
    );
  }

  // ── KCAT-E1/E2: API pública v3 (`/public/:ref/*`, `ref` = token o enlace corto) ──────────────────────────────

  info(ref: string): Observable<{ success: boolean; data: InfoCatalogoV3 }> {
    return this.get<{ success: boolean; data: InfoCatalogoV3 }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/info`);
  }

  productosV3(ref: string, q: Record<string, string | number>): Observable<{ success: boolean; data: ListadoV3 }> {
    const qs = Object.entries(q).filter(([, v]) => v !== "" && v !== undefined && v !== null).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
    return this.get<{ success: boolean; data: ListadoV3 }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/products?${qs}`);
  }

  productoV3(ref: string, id: string): Observable<{ success: boolean; data: FichaV3 }> {
    return this.get<{ success: boolean; data: FichaV3 }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/products/${encodeURIComponent(id)}`);
  }

  categoriasV3(ref: string): Observable<{ success: boolean; data: CategoriaV3[] }> {
    return this.get<{ success: boolean; data: CategoriaV3[] }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/categories`);
  }

  coberturaV3(ref: string): Observable<{ success: boolean; data: { entrega: { domicilio: boolean; recoge: boolean }; ciudades: CiudadV3[] } }> {
    return this.get<any>(`/v1/catalogos/public/${encodeURIComponent(ref)}/coverage`);
  }

  validarCarritoV3(ref: string, body: unknown): Observable<{ success: boolean; data: ValidacionV3 }> {
    return this.post<{ success: boolean; data: ValidacionV3 }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/cart/validate`, body);
  }

  checkoutV3(ref: string, body: unknown): Observable<{ success: boolean; data: ResultadoPedidoV3 }> {
    return this.post<{ success: boolean; data: ResultadoPedidoV3 }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/checkout`, body);
  }

  /** E6.8: el comprador adjunta el comprobante de su transferencia (foto o PDF, máx. 3 MB). */
  subirComprobanteV3(ref: string, nro: string, token: string, archivo: { nombre: string; base64: string }): Observable<{ success: boolean; data: { ok: boolean; subidoEn: string } }> {
    return this.post<{ success: boolean; data: { ok: boolean; subidoEn: string } }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/orders/${encodeURIComponent(nro)}/comprobante?token=${encodeURIComponent(token)}`, archivo);
  }

  pedidoV3(ref: string, nro: string, token: string): Observable<{ success: boolean; data: EstadoPedidoV3 }> {
    return this.get<{ success: boolean; data: EstadoPedidoV3 }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/orders/${encodeURIComponent(nro)}?token=${encodeURIComponent(token)}`);
  }

  /** KCAT-E4.5: KAI lee el mensaje y propone el pedido (no crea nada). */
  kaiProponer(ref: string, body: unknown): Observable<{ success: boolean; data: PropuestaKai }> {
    return this.post<{ success: boolean; data: PropuestaKai }>(`/v1/sites/public/catalogo/${encodeURIComponent(ref)}/kai/proponer`, body);
  }

  /** KCAT-E4.5: con el «sí» de la persona crea el pedido. */
  kaiConfirmar(ref: string, body: unknown): Observable<{ success: boolean; data: ResultadoPedidoV3 & { etiqueta?: string } }> {
    return this.post<{ success: boolean; data: ResultadoPedidoV3 & { etiqueta?: string } }>(`/v1/sites/public/catalogo/${encodeURIComponent(ref)}/kai/confirmar`, body);
  }

  /** KCAT-E6.4: deja celular o correo (con consentimiento) para que le avisen cuando vuelva a haber. */
  avisameV3(ref: string, body: { productoId: string; contacto: string; consentimiento: boolean; sessionId?: string }): Observable<{ success: boolean; data: { ok: boolean; yaRegistrado?: boolean } }> {
    return this.post<{ success: boolean; data: { ok: boolean; yaRegistrado?: boolean } }>(`/v1/catalogos/public/${encodeURIComponent(ref)}/avisame`, body);
  }

  eventoV3(ref: string, body: unknown): Observable<unknown> {
    return this.post<unknown>(`/v1/catalogos/public/${encodeURIComponent(ref)}/events`, body);
  }
}

export interface InfoCatalogoV3 {
  nombre: string; descripcion: string; tienda: { nombre: string; logo: string | null; banner?: string; horario?: string; redes?: { nombre: string; url: string }[] }; colores: { primario: string | null; secundario: string | null; texto: string | null } | null;
  whatsapp: string; resultado: "pedido" | "cotizacion"; stockModo: string; entrega: { domicilio: boolean; recoge: boolean }; pedidoMinimo: number;
  medios: { paymentMethodId: string; nombre: string; tipo: string; instrucciones?: string }[]; identificado: boolean; kai?: boolean; vigencia: { inicia: string | null; vence: string | null };
}
export interface PropuestaKai {
  propuesta: { lineas: { productoId: string; titulo: string; cantidad: number; precioConIva: number }[]; totales: TotalesV3; avisos: { tipo: string; mensaje: string }[]; valido: boolean } | null;
  aclaracion: string; pregunta?: string; token?: string;
}
export interface TarjetaV3 {
  productoId: string; titulo: string; referencia: string; imagen: string | null; precioConIva: number; precioAntes: number | null; descuentoPorcentaje: number | null;
  lista: string | null; ivaIncluido: boolean; tarifaIva?: number; precioSinIva?: number; disponible: boolean; nuevo?: boolean; tiempoEntrega?: string | null;
  etiquetas: string[]; destacado: boolean; badge: string; unidades?: number;
  /** E6.5: cuota de referencia; solo viene si el canal tiene un medio de cuotas encendido y el precio llega al umbral. */
  cuota?: { mensual: number; meses: number; proveedores: string[] };
  /** E6.6: cantidad mínima, múltiplo de empaque y escalones por volumen (solo si el producto los tiene). */
  minimo?: number; multiplo?: number; volumen?: { desde: number; hasta: number | null; precioConIva: number }[];
}
export interface ListadoV3 { productos: TarjetaV3[]; total: number; pagina: number; porPagina: number; resultado: string; }
export interface FichaV3 extends TarjetaV3 { imagenes: string[]; descripcion: string; cantidadMinima: number; preciosVolumen: { desde: number; hasta: number | null; precioConIva: number }[]; ivaIncluidoNota: string; }
export interface CategoriaV3 { nombre: string; clave: string; slug?: string; imagen?: string; orden?: number | null; cantidad: number; hijos: CategoriaV3[]; }
export interface CiudadV3 { cityId: string; city: string; department: string; envio: number; }
export interface TotalesV3 {
  lineas: { productoId: string; titulo: string; cantidad: number; precioUnitarioConIva: number; subtotalConIva: number; tarifaIva: number }[];
  productosConIva: number; descuento: number; envio: number; impuesto: number; desgloseIVA: Record<string, number>; subtotal: number; total: number;
  entrega: { modo: string; zona: { nombre: string } | null; pendiente?: boolean }; pedidoMinimo: { requerido: number; cumple: boolean };
}
export interface ValidacionV3 { totales: TotalesV3 | null; avisos: { tipo: string; mensaje: string; productoId?: string; sugerida?: number }[]; valido: boolean; }
export interface ResultadoPedidoV3 { nroPedido: string; estadoPago: string; total: number; trackingToken: string; pago: { url?: string; error?: string } | null; whatsappUrl: string | null; posibleDuplicado: boolean; }
export interface EstadoPedidoV3 { nroPedido: string; estadoPago: string; pagoRecibido: boolean; pagoVencido: boolean; total: number; formaDePago: string; motivoRechazo?: string; pagoUrl?: string; aceptaComprobante?: boolean; comprobanteSolicitado?: boolean; comprobanteSubidoEn?: string; lineas: { titulo: string; cantidad: number }[]; }
