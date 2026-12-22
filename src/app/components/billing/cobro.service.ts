import { Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BaseService } from '../../shared/services/base.service';
import { SKIP_LOADER } from '../../shared/services/interceptor/loader.interceptor';
import { SIN_AVISO_NEGOCIO } from '../../shared/services/interceptor/sin-aviso-negocio.context';

export interface AvisoSuspension {
  mostrar: boolean; fase?: 'en_gracia' | 'pasada'; diasRestantes?: number; venceEl?: string; valorCOP?: number | null; enlacePago?: string | null; tarjetaFallida?: boolean;
}
export interface ConsumoItem { id: string; usadas: number; limite: number; porcentaje: number | null; nivel: 'ok' | '80' | '100'; reinicia: string | null; }
export interface ConsumoPlan { plan: string | null; items: ConsumoItem[]; avisos: { id: string; nivel: string }[]; cargoInicioCOP?: number; }
export type EtapaRecordatorio = 'recordatorio_1' | 'recordatorio_2' | 'gracias';
export interface ContactoCobro { email?: string; whatsapp?: string; celular?: string; }
export interface PaquetePrecio { id: string; nombre: string; cantidad: number; precioCOP: number; }
export interface ParametrosCobro {
  diasGraciaDefecto: number | null; diasAvisoSuspension: number | null;
  paquetes: { [tipo: string]: PaquetePrecio[] }; canales: { [canal: string]: { precioMensualCOP: number } };
  diasGraciaAutomatico?: number | null; cargoInicioCOP?: number; recordatorios?: { activo: boolean }; agradecimiento?: { activo: boolean };
  escalones?: { [id: string]: { priceUSD?: number; maxSalesCOP?: number } };
  actualizadoPor?: string | null; actualizadoEn?: string | null;
}

/** Cobro de Katuq (ticket 1619): aviso de suspensión, contacto de cobro y parámetros que define la plataforma. */
@Injectable({ providedIn: 'root' })
export class CobroService extends BaseService {
  constructor(http: HttpClient) { super(http); }

  /** De fondo: sin pantalla de carga y sin aviso de error; si falla, simplemente no hay banner. */
  aviso(): Observable<{ success: boolean; data: AvisoSuspension }> {
    return this.http.get<{ success: boolean; data: AvisoSuspension }>(`${environment.urlApi}/v1/billing/suspension-notice`,
      { context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true) });
  }

  consumo(): Observable<{ success: boolean; data: ConsumoPlan }> {
    return this.http.get<{ success: boolean; data: ConsumoPlan }>(`${environment.urlApi}/v1/billing/usage`,
      { context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true) });
  }
  vistaPrevia(etapa: EtapaRecordatorio): Observable<{ success: boolean; data: { etapa: string; asunto: string; html: string } }> {
    return this.get(`/v1/billing/reminders/preview?etapa=${etapa}`);
  }
  informacion(): Observable<any> { return this.get('/v1/billing/info'); }
  facturas(): Observable<{ success: boolean; invoices: any[] }> { return this.get('/v1/billing/invoices'); }
  contacto(): Observable<{ success: boolean; data: ContactoCobro }> { return this.get('/v1/billing/contact'); }
  guardarContacto(c: ContactoCobro): Observable<{ success: boolean; data: ContactoCobro }> { return this.put('/v1/billing/contact', c); }
  parametros(): Observable<{ success: boolean; data: ParametrosCobro }> { return this.get('/v1/billing/params'); }
  guardarParametros(p: Partial<ParametrosCobro>): Observable<{ success: boolean; data: ParametrosCobro }> { return this.put('/v1/billing/params', p); }
}
