import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from '../base.service';

/** Ticket 1506: una sesión propia (transparencia). */
export interface SesionPropia {
  id: string;
  estado: 'abierta' | 'inactiva' | 'salio' | 'vencio';
  inicio: string;
  ultimaActividad: string;
  cierre: string | null;
  navegador: string;
  sistema: string;
  equipo: string;
  segundosPorDia: { [dia: string]: number };
}

export interface UsuarioSesiones {
  email: string;
  primerIngreso: string;
  ultimaActividad: string;
  segundosHoy: number;
  segundosSemana: number;
  segundosMes: number;
  sesionesAbiertas: number;
  equiposDistintos: number;
  variosEquipos: boolean;
  abiertas: Array<{ navegador: string; sistema: string; equipo: string; inicio: string; ultimaActividad: string }>;
}

export interface ComercioSesiones {
  company: string;
  usuarios: number;
  sesionesAbiertas: number;
  usuariosConVariosEquipos: number;
  segundosMes: number;
  ultimaActividad: string;
}

/**
 * Ticket 1506 (fase 1: medir). Latido, cierre y las tres vistas de sesiones. Todo va por el interceptor de siempre
 * (la empresa y el usuario salen del token en el servidor) y sin la pantalla de carga: nada de esto lo pidió la persona.
 */
@Injectable({ providedIn: 'root' })
export class SesionesService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  latido(): Observable<{ success: boolean; registrado?: boolean }> {
    return this.postSinLoader(`/v1/sessions/heartbeat`, {});
  }

  cerrar(): Observable<{ success: boolean }> {
    return this.postSinLoader(`/v1/sessions/logout`, {});
  }

  mias(dias = 30): Observable<{ success: boolean; activo: boolean; sesiones: SesionPropia[] }> {
    return this.getSinLoader(`/v1/sessions/mine?dias=${dias}`);
  }

  empresa(dias = 30): Observable<{ success: boolean; activo: boolean; dias: number; usuarios: UsuarioSesiones[]; truncado: boolean }> {
    return this.getSinLoader(`/v1/sessions/company?dias=${dias}`);
  }

  plataforma(dias = 30): Observable<{ success: boolean; activo: boolean; dias: number; comercios: ComercioSesiones[] }> {
    return this.getSinLoader(`/v1/sessions/platform?dias=${dias}`);
  }
}
