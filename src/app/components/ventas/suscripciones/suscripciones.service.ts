import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from '../../../shared/services/base.service';

/**
 * Suscripciones desde un pedido (tickets 1230 y 1235). Servicio sobre `BaseService`: el interceptor agrega la sesión y la
 * empresa la fija el servidor con el token; aquí no se manda. Todo precio, fecha y regla la decide el servidor.
 */

export type FrecuenciaSuscripcion = 'semanal' | 'quincenal' | 'mensual' | 'bimestral' | 'fechas';
export type EstadoSuscripcion = 'activa' | 'pausada' | 'cancelada' | 'completada';

export interface CuerpoSuscripcion {
  pedidoId: string;
  frecuencia: FrecuenciaSuscripcion;
  /** Primera entrega (AAAA-MM-DD). Con `fechas` no se manda. */
  desde?: string;
  /** Última fecha posible (AAAA-MM-DD). Alternativa a `entregas`. */
  hasta?: string;
  entregas?: number;
  /** Frecuencia «fechas»: la lista exacta. */
  fechas?: string[];
  formaDePago?: string;
  bodegaId?: string;
}

export interface EntregaPrevia { n: number; fecha: string; valor: number; }

export interface VistaPreviaSuscripcion {
  pedidoBase: { id: string; nroPedido: string };
  cliente: string;
  lineas: { productoId: string; titulo: string; cantidad: number; precioUnitario: number }[];
  valorPorEntrega: number;
  formaDePago: string;
  bodegaId: string;
  entregas: EntregaPrevia[];
  total: number;
  aviso: string;
}

export interface AlertaSuscripcion { tipo: string; fecha?: string; mensaje: string; cuando?: string; }

export interface Suscripcion {
  id: string;
  estado: EstadoSuscripcion;
  origen: string;
  modoCobro: string;
  pedidoBaseId: string;
  pedidoBaseNro: string;
  cliente: string;
  frecuencia: FrecuenciaSuscripcion;
  fechas: string[];
  cerradas: string[];
  proxima: string | null;
  valorPorEntrega: number;
  lineas: { titulo: string; cantidad: number }[];
  bodegaId: string;
  formaDePago: string;
  alertas: AlertaSuscripcion[];
  creadaEn?: string;
}

export interface RespuestaSuscripcion<T> { success: boolean; data: T; code?: string; message?: string; }

@Injectable({ providedIn: 'root' })
export class SuscripcionesService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  vistaPrevia(cuerpo: CuerpoSuscripcion): Observable<RespuestaSuscripcion<VistaPreviaSuscripcion>> {
    return this.postSinLoader<RespuestaSuscripcion<VistaPreviaSuscripcion>>('/v1/order-subscriptions/preview', cuerpo);
  }

  crear(cuerpo: CuerpoSuscripcion): Observable<RespuestaSuscripcion<Suscripcion>> {
    return this.post<RespuestaSuscripcion<Suscripcion>>('/v1/order-subscriptions', cuerpo);
  }

  listar(estado?: EstadoSuscripcion): Observable<RespuestaSuscripcion<Suscripcion[]>> {
    return this.get<RespuestaSuscripcion<Suscripcion[]>>(`/v1/order-subscriptions${estado ? '?estado=' + encodeURIComponent(estado) : ''}`);
  }

  cambiarEstado(id: string, accion: 'pause' | 'resume' | 'cancel'): Observable<RespuestaSuscripcion<Suscripcion>> {
    return this.post<RespuestaSuscripcion<Suscripcion>>(`/v1/order-subscriptions/${encodeURIComponent(id)}/${accion}`, {});
  }
}
