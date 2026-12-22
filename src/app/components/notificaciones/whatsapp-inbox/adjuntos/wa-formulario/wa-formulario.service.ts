import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from 'src/app/shared/services/base.service';

export interface WaListo {
  formularios: { listos: { id: string; name: string }[]; motivo: string | null };
  catalogo: { listo: boolean; motivo: string | null };
}

/** Ticket 1672: lo que el cuadro de escribir de WhatsApp puede ofrecer (formularios publicados y catálogo) y por qué no. */
@Injectable({ providedIn: 'root' })
export class WaFormularioService extends BaseService {
  constructor(http: HttpClient) { super(http); }
  private ruta(t: string): string { return `/v1/messaging/atencion/threads/${encodeURIComponent(t)}`; }
  listo(threadId: string): Observable<WaListo> { return this.get(`${this.ruta(threadId)}/whatsapp-listo`); }
  enviarFormulario(threadId: string, flowId: string, cta?: string, texto?: string): Observable<{ ok: boolean }> { return this.post(`${this.ruta(threadId)}/flow`, { flowId, cta, texto }); }
  enviarCatalogo(threadId: string, texto?: string): Observable<{ ok: boolean }> { return this.post(`${this.ruta(threadId)}/catalogo-whatsapp`, { texto }); }
}
