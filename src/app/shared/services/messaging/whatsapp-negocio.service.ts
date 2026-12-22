import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from '../base.service';

export interface PerfilWhatsapp { about: string; address: string; description: string; email: string; websites: string[]; vertical: string; fotoUrl: string | null; verticales: string[] }
export interface FlowWhatsapp { id: string; name: string; status: string; errores: string[] }

/** Ticket 1672: perfil del negocio, formularios (Flows) y catálogo de WhatsApp. Solo números conectados directo con Meta. */
@Injectable({ providedIn: 'root' })
export class WhatsappNegocioService extends BaseService {
  private readonly base = '/v1/messaging/atencion';
  constructor(http: HttpClient) { super(http); }
  perfil(lineId: string): Observable<PerfilWhatsapp> { return this.get(`${this.base}/lineas/${encodeURIComponent(lineId)}/perfil`); }
  guardarPerfil(lineId: string, campos: Partial<PerfilWhatsapp>, foto?: { mime: string; base64: string }): Observable<{ ok: boolean }> {
    return this.put(`${this.base}/lineas/${encodeURIComponent(lineId)}/perfil`, { campos, foto: foto || null });
  }
  flows(lineId: string): Observable<{ flows: FlowWhatsapp[]; plantillas: { clave: string; nombre: string }[] }> { return this.get(`${this.base}/lineas/${encodeURIComponent(lineId)}/flows`); }
  crearFlow(lineId: string, plantilla: string, publicar: boolean): Observable<any> { return this.post(`${this.base}/lineas/${encodeURIComponent(lineId)}/flows`, { plantilla, publicar }); }
  publicarFlow(lineId: string, flowId: string): Observable<any> { return this.post(`${this.base}/lineas/${encodeURIComponent(lineId)}/flows/${flowId}/publicar`, {}); }
  borrarFlow(lineId: string, flowId: string): Observable<any> { return this.delete(`${this.base}/lineas/${encodeURIComponent(lineId)}/flows/${flowId}`); }
  respuestas(): Observable<{ total: number; items: { threadId: string; en: string; verificado: boolean; respuestas: Record<string, string> }[] }> { return this.get(`${this.base}/flows/respuestas`); }
  catalogo(): Observable<{ catalogId: string; activo: boolean }> { return this.get(`${this.base}/catalogo-whatsapp`); }
  guardarCatalogo(catalogId: string, activo: boolean): Observable<{ catalogId: string; activo: boolean }> { return this.put(`${this.base}/catalogo-whatsapp`, { catalogId, activo }); }
}
