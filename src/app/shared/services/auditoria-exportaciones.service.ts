import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from './base.service';

export type TipoExportacion = 'chats' | 'contactos' | 'informe_atencion';

export interface RegistroExportacion {
  id: string;
  en: string | null;
  quien: string | null;
  tipo: TipoExportacion | string | null;
  canal: string | null;
  cantidad: number | null;
}

/**
 * Rastro de quién baja chats o contactos (ticket 1400): quién, qué, cuántos y cuándo. Nunca lleva contenido.
 * Quien exporta lo registra sin esperar y sin estorbar la descarga; el «quién» lo pone el servidor con la sesión.
 */
@Injectable({ providedIn: 'root' })
export class AuditoriaExportacionesService extends BaseService {
  /** Deja el registro de una descarga ya hecha. Si falla, la persona no se entera: la descarga ya salió. */
  registrar(tipo: TipoExportacion, cantidad: number, canal?: string): void {
    const n = Number.isFinite(cantidad) ? Math.max(0, Math.floor(cantidad)) : 0;
    this.postSinLoader('/v1/meta/auditoria/exportaciones', { tipo, cantidad: n, ...(canal ? { canal } : {}) }).subscribe({ error: () => undefined });
  }

  /** Solo administradores. */
  listar(limite = 50): Observable<{ success: boolean; data: RegistroExportacion[] }> {
    return this.get(`/v1/meta/auditoria/exportaciones?limite=${encodeURIComponent(String(limite))}`);
  }
}
