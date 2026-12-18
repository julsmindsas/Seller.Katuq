import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseService } from '../base.service';
import {
  DetalleAlistamiento,
  InformacionEmbalaje,
  PedidoAlistamiento,
  PickingVista,
} from '../../../components/picking-packing/picking-mensajes';

export interface PaginaAlistamiento {
  pedidos: PedidoAlistamiento[];
  pagina: number;
  hayMas: boolean;
  porPagina: number;
  rango: { desde: string; hasta: string } | null;
}

/**
 * Alistamiento (picking y packing) — openspec/changes/alistamiento-flujo-completo. Todo pasa por el
 * servidor, que decide la empresa por la sesión, pide la bandera `pickingAlistamiento` y el permiso
 * del rol (`alistamiento: alistar` / `alistamiento: empacar`).
 */
@Injectable({
  providedIn: 'root'
})
export class PickingPackingService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  /** Pedidos listos para alistar (Producido totalmente o Para despachar), del más viejo al más nuevo. */
  pendientes(filtro: { desde?: string; hasta?: string; pagina?: number; buscar?: string }): Observable<PaginaAlistamiento> {
    const partes = Object.entries(filtro)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    return this.get<PaginaAlistamiento>(`/v1/inventory/alistamiento/pendientes${partes.length ? '?' + partes.join('&') : ''}`);
  }

  /** La hoja del pedido (productos con su ubicación), su picking y su empaque. */
  detalle(ordenId: string): Observable<DetalleAlistamiento> {
    return this.get<DetalleAlistamiento>('/v1/inventory/alistamiento/pedido/' + encodeURIComponent(ordenId));
  }

  /** Empieza el picking; si ya hay uno en curso, el servidor devuelve ese. */
  iniciarPicking(ordenId: string): Observable<{ pickingId: string; yaEnCurso: boolean }> {
    return this.post('/v1/inventory/picking/iniciar', { ordenId });
  }

  completarPicking(
    pickingId: string,
    productos: { productoId: string; idBodega: string | null; cantidadRecolectada: number; motivo: string }[],
    operationKey: string,
  ): Observable<{ pickingId: string; estado: PickingVista['estado']; faltantes: PickingVista['faltantes']; duplicado: boolean }> {
    return this.post('/v1/inventory/picking/completar', { pickingId, productos, operationKey });
  }

  cancelarPicking(pickingId: string): Observable<{ pickingId: string }> {
    return this.post('/v1/inventory/picking/cancelar', { pickingId });
  }

  /** Guarda el empaque y deja el pedido «Empacado», en un solo paso del servidor. */
  completarPacking(
    ordenId: string,
    informacionEmbalaje: InformacionEmbalaje,
    operationKey: string,
  ): Observable<{ packingId: string; duplicado: boolean; estadoProceso: string }> {
    return this.post('/v1/inventory/packing/completar', { ordenId, informacionEmbalaje, operationKey });
  }
}
