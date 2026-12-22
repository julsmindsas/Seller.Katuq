import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from 'src/app/shared/services/base.service';

export type CanalRetencion = 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'telegram' | 'web';

export interface RetencionConfig {
  activa: boolean;
  mesesPorCanal: Partial<Record<CanalRetencion, number>>;
  borrarAlDesconectar: { activo: boolean; dias: number | null };
}

export interface AccionSimulada {
  canal: CanalRetencion;
  motivo: 'retencion' | 'desconexion';
  corte: string;
  mensajes: number;
}

export interface SimulacionRetencion {
  ahora: string;
  config: RetencionConfig;
  acciones: AccionSimulada[];
  nota: string;
}

/** Retención de mensajes por canal (ticket 1400). Solo administradores; la empresa sale de la sesión. */
@Injectable({ providedIn: 'root' })
export class SeguridadCanalesService extends BaseService {
  leerRetencion(): Observable<{ success: boolean; data: RetencionConfig }> {
    return this.get('/v1/meta/retencion');
  }
  guardarRetencion(c: Partial<RetencionConfig>): Observable<{ success: boolean; data: RetencionConfig }> {
    return this.put('/v1/meta/retencion', c);
  }
  simularRetencion(): Observable<{ success: boolean; data: SimulacionRetencion }> {
    return this.get('/v1/meta/retencion/simulacion');
  }
}
