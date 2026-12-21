import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, timeout } from 'rxjs/operators';
import { BaseService } from '../../shared/services/base.service';

/** Eventos del comprador (RADIAN) de una factura emitida con la DIAN directa (ticket 1273). */
export interface RadianEvent { code: string; name: string; date: string | null; time: string | null; reasonCode: string | null; reason: string | null; }
export interface RadianDocument {
  supported: boolean; enabled: boolean; missing: string[]; number?: string; eventos: RadianEvent[];
  status: 'sinEventos' | 'acusada' | 'recibida' | 'aceptada' | 'aceptadaTacita' | 'tituloValor' | 'reclamada'; tituloValor: boolean;
}
export interface RadianSummary {
  supported: boolean; enabled: boolean; missing: string[];
  reclamadas?: { cufe: string; number: string; reason: string | null; date: string | null }[]; tituloValor?: number; conEventos?: number;
}

/** Servicios nuevos de facturación electrónica con la DIAN directa que no pertenecen al compositor de facturas. */
@Injectable({ providedIn: 'root' })
export class DianExtraService extends BaseService {
  constructor(http: HttpClient) { super(http); }
  private unwrap<T>() {
    return map((r: { success: boolean; data: T; message?: string }) => {
      if (!r.success) throw new Error(r.message || 'No pudimos completar la consulta.');
      return r.data;
    });
  }
  radianSummary() {
    return this.get<{ success: boolean; data: RadianSummary }>('/v1/accounting/dian/events/summary').pipe(timeout(20000), this.unwrap<RadianSummary>());
  }
  radianDocument(number: string) {
    return this.get<{ success: boolean; data: RadianDocument }>('/v1/accounting/dian/documents/' + encodeURIComponent(number) + '/events').pipe(timeout(20000), this.unwrap<RadianDocument>());
  }
  radianRefresh(number: string) {
    return this.post<{ success: boolean; data: RadianDocument }>('/v1/accounting/dian/documents/' + encodeURIComponent(number) + '/events/refresh', {}).pipe(timeout(60000), this.unwrap<RadianDocument>());
  }
}
