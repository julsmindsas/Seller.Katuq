import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseService } from '../../shared/services/base.service';

export type EstadoCaso = 'abierto' | 'en_proceso' | 'resuelto' | 'cerrado';
export type PrioridadCaso = 'baja' | 'media' | 'alta';
export type CanalCaso = 'manual' | 'whatsapp' | 'instagram' | 'facebook' | 'formulario';

export interface ClienteCaso { nombre?: string; email?: string; telefono?: string; clienteId?: string; }
export interface NotaCaso { en: string; por: string; texto: string; interna?: boolean; sistema?: boolean; }
export interface CasoAyuda {
  id: string; nro: string; asunto: string; estado: EstadoCaso; prioridad: PrioridadCaso; canal: CanalCaso;
  cliente?: ClienteCaso; responsable?: string; creadoEn: string; actualizadoEn: string;
  descripcion?: string; notas?: NotaCaso[]; hiloId?: string; cerradoEn?: string;
}
export interface NuevoCaso { asunto: string; descripcion?: string; prioridad?: PrioridadCaso; cliente?: ClienteCaso; }

/** Mesa de ayuda de los clientes finales del comercio (ticket 1320, Fase 2). La empresa sale de la sesión. */
@Injectable({ providedIn: 'root' })
export class MesaAyudaService extends BaseService {
  constructor(http: HttpClient) { super(http); }

  listar(estado = '', q = ''): Observable<{ success: boolean; data: CasoAyuda[] }> {
    const p = [estado ? `estado=${encodeURIComponent(estado)}` : '', q ? `q=${encodeURIComponent(q)}` : ''].filter(Boolean).join('&');
    return this.get(`/v1/mesa-ayuda/tickets${p ? `?${p}` : ''}`);
  }
  obtener(id: string): Observable<{ success: boolean; data: CasoAyuda }> { return this.get(`/v1/mesa-ayuda/tickets/${encodeURIComponent(id)}`); }
  crear(c: NuevoCaso): Observable<{ success: boolean; data: CasoAyuda }> { return this.post('/v1/mesa-ayuda/tickets', c); }
  desdeChat(canal: string, hiloId: string, c: Partial<NuevoCaso>): Observable<{ success: boolean; data: CasoAyuda; existente: boolean }> {
    return this.post('/v1/mesa-ayuda/tickets/from-chat', { canal, hiloId, ...c });
  }
  cambiar(id: string, cambios: { estado?: EstadoCaso; prioridad?: PrioridadCaso; responsable?: string }): Observable<{ success: boolean; data: CasoAyuda }> {
    return this.patch(`/v1/mesa-ayuda/tickets/${encodeURIComponent(id)}`, cambios);
  }
  anotar(id: string, texto: string): Observable<{ success: boolean; data: CasoAyuda }> { return this.post(`/v1/mesa-ayuda/tickets/${encodeURIComponent(id)}/notes`, { texto }); }
  formulario(): Observable<{ success: boolean; data: { activo: boolean; codigo: string | null } }> { return this.get('/v1/mesa-ayuda/form'); }
  activarFormulario(): Observable<{ success: boolean; data: { activo: boolean; codigo: string | null } }> { return this.post('/v1/mesa-ayuda/form/activate', {}); }
  desactivarFormulario(): Observable<{ success: boolean; data: { activo: boolean; codigo: string | null } }> { return this.post('/v1/mesa-ayuda/form/deactivate', {}); }
}
