import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { BaseService } from '../../shared/services/base.service';
import { cerrarSesionAgencia, guardarSesionAgencia, leerSesionAgencia, SesionAgencia } from '../../shared/services/interceptor/agencia-sesion';

export type RolAgencia = 'agency_editor' | 'agency_publisher';
export type EstadoConcesion = 'invited' | 'active' | 'revoked' | 'declined' | 'expired';

export interface Concesion {
  id: string;
  merchantCompany: string;
  granteeEmail: string;
  role: RolAgencia;
  status: EstadoConcesion;
  expiresAt: string | null;
  inviteExpiresAt: string | null;
  permissions: { measurement: boolean };
  agencyCompany: string | null;
  invitedAt: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  lastSessionAt: string | null;
}

export interface MiConcesion extends Concesion {
  comercio: { nombre: string; logo: string };
}

export interface EventoConcesion {
  id: string;
  type: string;
  at: string;
  actor: { email: string; name: string; agencyCompany: string };
  details: { [k: string]: any };
}

export const ROLES_AGENCIA: { valor: RolAgencia; nombre: string; ayuda: string }[] = [
  { valor: 'agency_editor', nombre: 'Editor de agencia', ayuda: 'Edita el borrador y pide aprobación. No publica.' },
  { valor: 'agency_publisher', nombre: 'Publicador de agencia', ayuda: 'Edita y publica, si la lista «quién publica» del sitio lo permite.' },
];

/**
 * Accesos de agencia (ticket 1253, F5-29·8).
 *
 * Todas las llamadas de `/v1/agency/*` viajan con la sesión PROPIA de la persona: el interceptor no les cambia el
 * token. Solo `entrar` crea la sesión delegada (60 minutos) que el interceptor usa en el resto de las llamadas.
 */
@Injectable({ providedIn: 'root' })
export class AgencyAccessService extends BaseService {
  private renovando = false;

  /**
   * Mientras haya una sesión de agencia abierta, el token se renueva solo antes de vencer (dura 60 minutos). El servicio
   * es único en toda la app, así la renovación sigue aunque la persona pase de la lista al editor. Si la concesión ya
   * no sirve, la sesión de agencia se cierra y el siguiente acceso devuelve a «Mis comercios».
   */
  constructor(http: HttpClient, private router: Router) {
    super(http);
    setInterval(() => { if (leerSesionAgencia()) this.renovarSiHaceFalta().subscribe((ok) => { if (!ok) this.router.navigate(['/agencia/comercios']); }); }, 60000);
  }

  /** ¿El acceso de agencia está disponible en la plataforma? Si falla, se trata como apagado. */
  habilitado(): Observable<boolean> {
    return this.get<{ data: { habilitado: boolean } }>('/v1/agency/estado').pipe(
      map((r) => !!r?.data?.habilitado),
      catchError(() => of(false)),
    );
  }

  // ── Comercio ──
  concesiones(): Observable<Concesion[]> {
    return this.get<{ data: Concesion[] }>('/v1/agency/grants').pipe(map((r) => r.data || []));
  }
  invitar(datos: { email: string; role: RolAgencia; expiresAt?: string | null; permissions?: { measurement: boolean } }): Observable<Concesion> {
    return this.post<{ data: Concesion }>('/v1/agency/grants', datos).pipe(map((r) => r.data));
  }
  actualizar(id: string, datos: { role?: RolAgencia; expiresAt?: string | null; permissions?: { measurement: boolean } }): Observable<Concesion> {
    return this.put<{ data: Concesion }>(`/v1/agency/grants/${id}`, datos).pipe(map((r) => r.data));
  }
  revocar(id: string): Observable<Concesion> {
    return this.post<{ data: Concesion }>(`/v1/agency/grants/${id}/revoke`, {}).pipe(map((r) => r.data));
  }
  actividad(id: string): Observable<EventoConcesion[]> {
    return this.get<{ data: EventoConcesion[] }>(`/v1/agency/grants/${id}/activity`).pipe(map((r) => r.data || []));
  }

  // ── Agencia ──
  misComercios(): Observable<MiConcesion[]> {
    return this.get<{ data: MiConcesion[] }>('/v1/agency/my-grants').pipe(map((r) => r.data || []));
  }
  aceptar(id: string): Observable<MiConcesion> {
    return this.post<{ data: MiConcesion }>(`/v1/agency/my-grants/${id}/accept`, {}).pipe(map((r) => r.data));
  }
  rechazar(id: string): Observable<MiConcesion> {
    return this.post<{ data: MiConcesion }>(`/v1/agency/my-grants/${id}/decline`, {}).pipe(map((r) => r.data));
  }

  /** Abre la sesión delegada del comercio y la deja guardada para el interceptor. */
  entrar(grantId: string): Observable<SesionAgencia> {
    return this.post<{ data: any }>('/v1/agency/sessions', { grantId }).pipe(
      map((r) => {
        const d = r.data;
        const s: SesionAgencia = {
          token: d.token,
          expiresAt: d.expiresAt,
          company: d.company.nomComercial,
          empresaNombre: d.company.nombre || d.company.nomComercial,
          logo: d.company.logo || '',
          role: d.role,
          grantId: d.grantId,
          permissions: d.permissions || { measurement: false },
          featureFlags: d.company.featureFlags || {},
        };
        return s;
      }),
      tap((s) => guardarSesionAgencia(s)),
    );
  }

  /** Renueva el token si le quedan menos de 10 minutos. Devuelve false si ya no se pudo (concesión cerrada). */
  renovarSiHaceFalta(): Observable<boolean> {
    const s = leerSesionAgencia();
    if (!s) return of(false);
    if (Date.parse(s.expiresAt) - Date.now() > 10 * 60000 || this.renovando) return of(true);
    this.renovando = true;
    return this.entrar(s.grantId).pipe(
      map(() => true),
      catchError(() => { cerrarSesionAgencia(); return of(false); }),
      tap(() => (this.renovando = false)),
    );
  }

  salir(): void {
    cerrarSesionAgencia();
  }
}
