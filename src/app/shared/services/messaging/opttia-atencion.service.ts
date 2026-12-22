import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from '../base.service';

export interface OpttiaFaq { pregunta: string; palabras: string[]; respuesta: string }
export interface OpttiaConfig {
  faq?: OpttiaFaq[];
  conocimiento?: string;
  archivoIlegible?: string;
  encuesta?: { activa: boolean; escala: 'estrellas' | 'pulgares'; texto?: string };
  redes?: { instagram?: boolean; facebook?: boolean };
}
export interface OpttiaEstado {
  borrador: OpttiaConfig;
  publicado: OpttiaConfig;
  sinPublicar: boolean;
  publicadoEn?: string | null;
  cupo: { restantes: number | null; tope: number | null } | null;
  motivos: Record<string, string>;
}
export interface OpttiaInforme {
  rango: { desde: string; hasta: string };
  desborde: { chats: number; porMotivo: { motivo: string; nombre: string; chats: number }[] };
  calificaciones?: { arriba: number; abajo: number; motivosAbajo: { motivo: string; n: number }[] };
  encuesta: { enviadas: number; respondidas: number; noEnviadas: number; tasaRespuestaPct: number | null; promedio: number | null;
    porAsesor: { nombre: string; respondidas: number; promedio: number | null }[] };
}

/** Ticket 1311: Opttia en la atención (preguntas frecuentes, políticas, encuesta, redes). */
@Injectable({ providedIn: 'root' })
export class OpttiaAtencionService extends BaseService {
  private readonly base = '/v1/messaging/atencion/opttia';
  constructor(http: HttpClient) { super(http); }
  leer(): Observable<OpttiaEstado> { return this.get(this.base); }
  guardarBorrador(c: OpttiaConfig): Observable<{ borrador: OpttiaConfig }> { return this.put(`${this.base}/borrador`, c); }
  probar(pregunta: string): Observable<{ intento: string | null; respuesta: string | null; usaIA: boolean; conocimiento: boolean }> { return this.post(`${this.base}/probar`, { pregunta }); }
  publicar(): Observable<any> { return this.post(`${this.base}/publicar`, {}); }
  informe(desde?: string, hasta?: string): Observable<OpttiaInforme> {
    const q = desde && hasta ? `?desde=${desde}&hasta=${hasta}` : '';
    return this.get(`${this.base}/informe${q}`);
  }
}
