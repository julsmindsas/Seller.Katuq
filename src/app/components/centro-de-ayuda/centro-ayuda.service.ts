import { Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BaseService } from '../../shared/services/base.service';
import { SKIP_LOADER } from '../../shared/services/interceptor/loader.interceptor';
import { SIN_AVISO_NEGOCIO } from '../../shared/services/interceptor/sin-aviso-negocio.context';
import {
  ArticuloAdmin, ArticuloAyuda, CambiosArticulo, FiltrosAdmin, HallazgoDato, ModuloAyuda, TipoArticulo, VersionArticulo,
} from './centro-ayuda.models';

/** Arma `?a=1&b=2` sin los valores vacíos. */
function consulta(params: Record<string, string | undefined | null>): string {
  const partes = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return partes.length ? `?${partes.join('&')}` : '';
}

/** Filtros del listado del comercio. `limit` lo acota el servidor (máximo 200). */
export interface FiltrosArticulos {
  q?: string;
  module?: ModuloAyuda | '';
  type?: TipoArticulo | '';
  limit?: number;
}

function consultaArticulos(f: FiltrosArticulos): string {
  return consulta({ q: f.q, module: f.module, type: f.type, limit: f.limit ? String(f.limit) : undefined });
}

/** Un error de dominio del servidor: `code` y, si hay, los datos de clientes encontrados. */
export interface ErrorAyuda {
  status?: number;
  error?: { code?: string; error?: string; hallazgos?: HallazgoDato[]; tipos?: string[] };
}

/**
 * Centro de ayuda, fase 1 (D-628). Lectura del comercio (`/v1/help-center/articles`) y administración
 * de Julsmind (`/v1/help-center/admin/articles`). La empresa y el rol los toma el servidor del JWT.
 */
@Injectable({ providedIn: 'root' })
export class CentroAyudaService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  // ── Comercio ─────────────────────────────────────────────────────────

  articulos(filtros: FiltrosArticulos = {}): Observable<{ success: boolean; data: ArticuloAyuda[] }> {
    return this.get(`/v1/help-center/articles${consultaArticulos(filtros)}`);
  }

  /**
   * El mismo listado, pedido de fondo (panel de Opttia y formulario de soporte, ticket 1440): sin la pantalla de
   * carga global y sin el aviso «Suscripción» del interceptor si la bandera está apagada (403). Quien llama
   * oculta lo suyo si falla.
   */
  articulosDeFondo(filtros: FiltrosArticulos = {}): Observable<{ success: boolean; data: ArticuloAyuda[] }> {
    return this.http.get<{ success: boolean; data: ArticuloAyuda[] }>(
      `${environment.urlApi}/v1/help-center/articles${consultaArticulos(filtros)}`,
      { context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true) },
    );
  }

  articulo(id: string): Observable<{ success: boolean; data: ArticuloAyuda }> {
    return this.get(`/v1/help-center/articles/${encodeURIComponent(id)}`);
  }

  /** El mismo artículo, de fondo (precarga del formulario de soporte, ticket 1440): sin carga global ni aviso. */
  articuloDeFondo(id: string): Observable<{ success: boolean; data: ArticuloAyuda }> {
    return this.http.get<{ success: boolean; data: ArticuloAyuda }>(
      `${environment.urlApi}/v1/help-center/articles/${encodeURIComponent(id)}`,
      { context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true) },
    );
  }

  // ── Administración (Julsmind) ────────────────────────────────────────

  adminArticulos(filtros: FiltrosAdmin = {}): Observable<{ success: boolean; data: ArticuloAdmin[] }> {
    return this.get(`/v1/help-center/admin/articles${consulta({ status: filtros.status, scope: filtros.scope, q: filtros.q })}`);
  }

  adminArticulo(id: string): Observable<{ success: boolean; data: ArticuloAdmin }> {
    return this.get(`/v1/help-center/admin/articles/${encodeURIComponent(id)}`);
  }

  adminVersiones(id: string): Observable<{ success: boolean; data: VersionArticulo[] }> {
    return this.get(`/v1/help-center/admin/articles/${encodeURIComponent(id)}/versions`);
  }

  adminCrear(datos: CambiosArticulo): Observable<{ success: boolean; data: ArticuloAdmin }> {
    return this.post('/v1/help-center/admin/articles', datos);
  }

  /**
   * Borrador desde un ticket resuelto (fase 4, ticket 1438): Opttia lo redacta con el texto anonimizado. Si ya había
   * un artículo de ese ticket devuelve ese (`existente`). 422 DATOS_DE_CLIENTES trae solo los `tipos` encontrados.
   */
  adminDesdeTicket(nroTicket: number): Observable<{ success: boolean; data: ArticuloAdmin; existente: boolean }> {
    return this.post('/v1/help-center/admin/articles/from-ticket', { nroTicket });
  }

  /** Editar un publicado lo devuelve a borrador (`vuelveABorrador`): hay que aprobarlo de nuevo. */
  adminActualizar(id: string, datos: CambiosArticulo): Observable<{ success: boolean; data: ArticuloAdmin; vuelveABorrador: boolean }> {
    return this.put(`/v1/help-center/admin/articles/${encodeURIComponent(id)}`, datos);
  }

  /** 422 DATOS_DE_CLIENTES si un global menciona datos de clientes (con `hallazgos`). */
  adminCambiarEstado(id: string, accion: 'publish' | 'unpublish' | 'archive' | 'restore'): Observable<{ success: boolean; data: ArticuloAdmin }> {
    return this.post(`/v1/help-center/admin/articles/${encodeURIComponent(id)}/${accion}`, {});
  }
}
