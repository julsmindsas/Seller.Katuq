import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from 'src/app/shared/services/base.service';

/** Un plan de suscripción de un producto de la tienda (ticket 1235). El precio es el final (con IVA) de cada período. */
export interface PlanSuscripcion {
  id?: string;
  nombre: string;
  frecuencia: 'mensual' | 'anual';
  precio: number;
  incluye: string[];
}

export interface RespuestaPlanes {
  success: boolean;
  data?: { activa: boolean; planes: PlanSuscripcion[] };
  code?: string;
  message?: string;
}

/**
 * Planes de suscripción de un producto (ticket 1235). Servicio sobre `BaseService`: el interceptor agrega la sesión y la empresa
 * la fija el servidor. Escribe solo `suscripcionTienda` del producto; no toca precio, inventario ni integraciones.
 */
@Injectable({ providedIn: 'root' })
export class PlanesSuscripcionService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  guardar(cd: string, activa: boolean, planes: PlanSuscripcion[]): Observable<RespuestaPlanes> {
    return this.post<RespuestaPlanes>('/v1/productos/subscription-plans', { cd, activa, planes });
  }
}
