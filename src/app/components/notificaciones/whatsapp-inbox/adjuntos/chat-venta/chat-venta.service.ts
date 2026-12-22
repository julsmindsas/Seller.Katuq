import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { BaseService } from 'src/app/shared/services/base.service';
import { environment } from 'src/environments/environment';

export interface VentaContexto {
  canal: string;
  comprador: { identificado: boolean; nombre: string | null; tieneCelular: boolean };
  lista: { id: string; nombre: string } | null;
  puedeVender: boolean;
  motivoNoVende: string | null;
  mediosPago: { paymentMethodId: string; nombre: string; tipo: string }[];
  recientes: { nroPedido: string; total?: number; en?: string; url?: string | null }[];
}
export interface VentaLinea { cd?: string; productoId?: string; titulo: string; cantidad: number; subtotalConIva?: number; precioUnitarioConIva?: number }
export interface VentaPreparada {
  ok: boolean;
  motivo?: string;
  lineas: VentaLinea[];
  totales: { total: number; envio: number; descuento: number } | null;
  faltantes: { productoId: string; titulo: string; pedido: number; disponible: number }[];
}
export interface ItemVenta { productoId: string; cantidad: number }
export interface EntregaVenta { modo: 'domicilio' | 'recoge'; ciudad?: string; direccion?: string }
export interface ProductoBusqueda { cd: string; titulo: string; referencia: string }

/** Vender desde el chat (ticket 1402): igual para WhatsApp, Instagram y Facebook. El precio y las existencias los calcula el servidor. */
@Injectable({ providedIn: 'root' })
export class ChatVentaService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  private ruta(threadId: string): string {
    return `/v1/messaging/atencion/threads/${encodeURIComponent(threadId)}/venta`;
  }

  contexto(threadId: string): Observable<VentaContexto> {
    return this.get<VentaContexto>(this.ruta(threadId));
  }
  pedidoVivo(threadId: string): Observable<{ pedido: { nroPedido: string; valor: string; estado: string } | null; motivo?: 'sin_cliente' | 'sin_pedido' }> {
    return this.get(`${this.ruta(threadId)}/pedido-vivo`);
  }
  preparar(threadId: string, items: ItemVenta[], entrega: EntregaVenta): Observable<VentaPreparada> {
    return this.post<VentaPreparada>(`${this.ruta(threadId)}/preparar`, { items, entrega });
  }
  crearPedido(threadId: string, body: { items: ItemVenta[]; entrega: EntregaVenta; paymentMethodId: string; cliente?: { nombre: string } }): Observable<any> {
    return this.post<any>(`${this.ruta(threadId)}/pedido`, body);
  }
  crearCotizacion(threadId: string, body: { items: ItemVenta[]; entrega: EntregaVenta; cliente?: { nombre: string } }): Observable<any> {
    return this.post<any>(`${this.ruta(threadId)}/cotizacion`, body);
  }
  enlaceDePago(threadId: string, nroPedido: string): Observable<{ url: string }> {
    return this.post<{ url: string }>(`${this.ruta(threadId)}/enlace`, { nroPedido });
  }
  buscar(termino: string): Observable<ProductoBusqueda[]> {
    const params = new HttpParams().set('q', termino).set('searchBy', 'all').set('limit', '8');
    return this.http.get<any>(`${environment.urlApi}/v1/productos/search/quick`, { params }).pipe(
      map((r) =>
        (r?.products || []).map((p: any) => ({
          cd: p.cd || p.id,
          titulo: p.titulo || p.crearProducto?.titulo || p.referencia || '',
          referencia: p.referencia || p.identificacion?.referencia || '',
        }))
      )
    );
  }
}
