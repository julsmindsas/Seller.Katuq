import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from 'src/app/shared/services/base.service';

export type TipoPaso = 'mensaje' | 'preguntar' | 'opciones' | 'etiquetar' | 'cola' | 'asesor' | 'esperar' | 'terminar';
export type TipoDisparador = 'primer_mensaje' | 'palabra' | 'enlace' | 'fuera_horario';

export interface PasoFlujo {
  id: string;
  tipo: TipoPaso;
  texto?: string;
  campo?: string;
  opciones?: { texto: string; siguiente: string }[];
  etiqueta?: string;
  colaId?: string;
  email?: string;
  segundos?: number;
  siguiente?: string;
}

export interface DefFlujo {
  disparador: { tipo: TipoDisparador; palabras?: string[]; codigo?: string };
  pasos: PasoFlujo[];
}

export interface Flujo {
  id: string;
  nombre: string;
  activo: boolean;
  borrador: DefFlujo;
  publicado: DefFlujo | null;
  publicadoEn: string | null;
}

export interface AccionPrueba {
  tipo: 'enviar' | 'cliente' | 'campo' | 'etiqueta' | 'cola' | 'asesor' | 'espera';
  texto?: string;
  id?: string;
  valor?: string;
  colaId?: string;
  email?: string;
  segundos?: number;
}

/** Constructor de flujos de chat (ticket 1673). Todo con la sesión del comercio; publicar y borrar es de administradores. */
@Injectable({ providedIn: 'root' })
export class FlujosChatService extends BaseService {
  private base = '/v1/messaging/atencion';

  listar(): Observable<{ flujos: Flujo[]; campos: { id: string; nombre: string }[]; topes: { flujos: number; pasos: number } }> {
    return this.get(`${this.base}/flujos`);
  }
  crear(f: { nombre: string; borrador: DefFlujo }): Observable<{ flujo: Flujo }> {
    return this.post(`${this.base}/flujos`, f);
  }
  guardar(id: string, f: { nombre: string; borrador: DefFlujo }): Observable<{ flujo: Flujo }> {
    return this.put(`${this.base}/flujos/${encodeURIComponent(id)}`, f);
  }
  publicar(id: string): Observable<{ flujo: Flujo }> {
    return this.post(`${this.base}/flujos/${encodeURIComponent(id)}/publicar`, {});
  }
  apagar(id: string): Observable<{ flujo: Flujo }> {
    return this.post(`${this.base}/flujos/${encodeURIComponent(id)}/apagar`, {});
  }
  borrar(id: string): Observable<any> {
    return this.delete(`${this.base}/flujos/${encodeURIComponent(id)}`);
  }
  probar(borrador: DefFlujo, respuestas: string[]): Observable<{ transcript: AccionPrueba[]; termino: boolean; esperando: string | null }> {
    return this.post(`${this.base}/flujos-probar`, { borrador, respuestas });
  }
}
