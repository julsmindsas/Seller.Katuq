import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface MiCliente {
  id: string | null;
  nombre: string;
  documento: string;
  email: string;
  telefono: string;
  whatsapp: string;
  pedidos: number;
  total: number;
  primeraCompra: string | null;
  ultimaCompra: string | null;
  diasSinComprar: number | null;
}

export interface MisClientesRespuesta {
  success: boolean;
  periodo: { desde: string; hasta: string; dias: number };
  clientes: MiCliente[];
  totalClientes: number;
  recortado: boolean;
}

export interface MiProducto {
  referencia: string;
  nombre: string;
  categoria: string;
  unidades: number;
  pedidos: number;
}

export interface MisProductosRespuesta {
  success: boolean;
  periodo: { desde: string; hasta: string };
  productos: MiProducto[];
  totalUnidades: number;
  totalProductos: number;
  totalPedidos: number;
}

export interface MiPedido {
  nroPedido: string;
  fecha: string;
  fechaEntrega: string | null;
  cliente: string;
  total: number;
  estadoProceso: string | null;
  estadoPago: string | null;
  canal: string | null;
  cancelado: boolean;
}

export interface MisPedidosRespuesta {
  success: boolean;
  periodo: { desde: string; hasta: string; dias: number };
  pedidos: MiPedido[];
  totalPedidos: number;
  recortado: boolean;
}

/** D-890: `GET /v1/analytics/mis-clientes`, los clientes de los pedidos donde la sesión es el asesor. */
@Injectable({ providedIn: 'root' })
export class MiPanelService {
  private base = `${environment.urlApi}/v1/analytics`;

  constructor(private http: HttpClient) {}

  /** Unidades por producto en mis pedidos sin cancelar, entre dos días de Colombia (YYYY-MM-DD). */
  misProductos(desde: string, hasta: string): Observable<MisProductosRespuesta> {
    return this.http.get<MisProductosRespuesta>(`${this.base}/mis-productos`, {
      params: new HttpParams().set('desde', desde).set('hasta', hasta),
    });
  }

  /** Mis pedidos de los últimos `dias` días (1 a 180), del más reciente al más viejo. */
  misPedidos(dias = 30): Observable<MisPedidosRespuesta> {
    return this.http.get<MisPedidosRespuesta>(`${this.base}/mis-pedidos`, { params: new HttpParams().set('dias', String(dias)) });
  }

  misClientes(dias = 180): Observable<MisClientesRespuesta> {
    return this.http.get<MisClientesRespuesta>(`${this.base}/mis-clientes`, {
      params: new HttpParams().set('dias', String(dias)),
    });
  }
}
