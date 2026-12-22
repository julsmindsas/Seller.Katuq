import { Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { SKIP_LOADER } from '../../shared/services/interceptor/loader.interceptor';
import { SIN_AVISO_NEGOCIO } from '../../shared/services/interceptor/sin-aviso-negocio.context';
import { Observable } from 'rxjs';
import { BaseService } from '../../shared/services/base.service';

export interface ItemConfiguracion { id: string; grupo: string; titulo: string; ruta: string; critico: boolean; opcional?: boolean; listo: boolean; }
export interface GrupoConfiguracion { id: string; titulo: string; ruta: string; listos: number; total: number; items: ItemConfiguracion[]; }
export interface ListaConfiguracion {
  porcentaje: number; listos: number; total: number;
  criticos: { listos: number; total: number };
  faltanCriticos: { id: string; titulo: string; ruta: string }[];
  grupos: GrupoConfiguracion[];
}
export interface ComercioConfiguracion {
  docId: string; nomComercial: string; ciclo?: string; porcentaje?: number; listos?: number; total?: number;
  criticos?: { listos: number; total: number }; faltanCriticos?: { id: string; titulo: string; ruta: string }[]; error?: boolean;
}

/** Lista completa de configuración (ticket 1620). La empresa sale de la sesión; el servidor calcula todo en vivo. */
@Injectable({ providedIn: 'root' })
export class ListaConfiguracionService extends BaseService {
  constructor(http: HttpClient) { super(http); }

  lista(): Observable<{ success: boolean; data: ListaConfiguracion }> {
    return this.get('/v1/onboarding/checklist');
  }

  /** Aviso «cambia tu contraseña» de quien tiene la sesión (apagado salvo que la empresa lo encienda). */
  avisoContrasena(): Observable<{ success: boolean; data: { aviso: boolean; vencida?: boolean; diasRestantes?: number } }> {
    return this.http.get<any>(`${environment.urlApi}/v1/seguridad/password-expiry`, { context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true) });
  }
  politicaContrasena(): Observable<{ success: boolean; data: { caducidadDias: number | null } }> { return this.get('/v1/seguridad/password-policy'); }
  guardarPoliticaContrasena(caducidadDias: number | null): Observable<{ success: boolean; data: { caducidadDias: number | null } }> {
    return this.put('/v1/seguridad/password-policy', { caducidadDias });
  }

  /** Vista del equipo de Katuq (implementador): cada comercio con su avance. */
  comercios(q = '', pagina = 1): Observable<{ ok: boolean; datos: { comercios: ComercioConfiguracion[]; paginacion: { pagina: number; paginas: number; total: number } } }> {
    const consulta = `?pagina=${pagina}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
    return this.get(`/v1/platform/onboarding${consulta}`);
  }

  comercio(docId: string): Observable<{ ok: boolean; datos: ListaConfiguracion & { nomComercial: string } }> {
    return this.get(`/v1/platform/companies/${encodeURIComponent(docId)}/onboarding`);
  }
}
