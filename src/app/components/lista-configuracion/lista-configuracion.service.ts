import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseService } from '../../shared/services/base.service';

export interface ItemConfiguracion { id: string; grupo: string; titulo: string; ruta: string; critico: boolean; listo: boolean; }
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

  /** Vista del equipo de Katuq (implementador): cada comercio con su avance. */
  comercios(q = '', pagina = 1): Observable<{ ok: boolean; datos: { comercios: ComercioConfiguracion[]; paginacion: { pagina: number; paginas: number; total: number } } }> {
    const consulta = `?pagina=${pagina}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
    return this.get(`/v1/platform/onboarding${consulta}`);
  }

  comercio(docId: string): Observable<{ ok: boolean; datos: ListaConfiguracion & { nomComercial: string } }> {
    return this.get(`/v1/platform/companies/${encodeURIComponent(docId)}/onboarding`);
  }
}
