import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from 'src/app/shared/services/base.service';

/** Lo que el comercio ajusta para el catálogo web y el catálogo por link (ticket 1389, E1.7). Vacío = dato del ERP. */
export interface CatalogoProducto {
  precioTachado?: number;
  descripcionPublica?: string;
  etiquetas?: string[];
  destacado?: boolean;
  keywords?: string[];
  imagenesExtra?: string[];
  /** KCAT-E6.6: el catálogo lo vende por empaques (de 4 en 4, de 6 en 6). */
  multiploEmpaque?: number;
}

export interface RespuestaCatalogoProducto {
  success: boolean;
  data?: { catalogo: CatalogoProducto };
  code?: string;
  message?: string;
}

/**
 * Pestaña «Catálogo» del producto. Servicio sobre `BaseService`: el interceptor agrega la sesión y la empresa la fija el servidor.
 * Escribe solo `catalogo` del producto; no toca precio, inventario ni integraciones ni reenvía el producto a las tiendas.
 */
@Injectable({ providedIn: 'root' })
export class CatalogoProductoService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  guardar(cd: string, c: CatalogoProducto): Observable<RespuestaCatalogoProducto> {
    return this.post<RespuestaCatalogoProducto>('/v1/productos/catalog-tab', { cd, ...c });
  }
}
