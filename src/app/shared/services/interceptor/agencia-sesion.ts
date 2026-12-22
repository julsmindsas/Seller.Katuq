import { Subject } from "rxjs";
/**
 * Modo agencia (ticket 1253): la sesión delegada que una agencia abre para trabajar en el sitio de un comercio.
 *
 * Vive en `sessionStorage` (solo esa pestaña, se borra al cerrarla); la sesión propia de la persona sigue en
 * `localStorage['user']` y nunca se mezcla. Son funciones sueltas, sin inyección, porque las lee el interceptor HTTP
 * y este no puede depender de servicios que usen `HttpClient`.
 */
export interface SesionAgencia {
  token: string;
  /** ISO. El token dura 60 minutos; el servicio de acceso lo renueva antes de que venza. */
  expiresAt: string;
  /** Empresa del comercio al que se entró. */
  company: string;
  empresaNombre: string;
  logo?: string;
  role: string;
  grantId: string;
  permissions: { measurement: boolean };
  featureFlags?: { [k: string]: any };
}

export const CLAVE_SESION_AGENCIA = 'kq_agency_session';

export function leerSesionAgencia(): SesionAgencia | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_SESION_AGENCIA);
    if (!crudo) return null;
    const s = JSON.parse(crudo) as SesionAgencia;
    if (!s || !s.token || !s.company || !s.expiresAt) return null;
    // Un token vencido ya no sirve: se trata como si no hubiera sesión.
    if (Date.parse(s.expiresAt) <= Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

/** Avisa cuando se abre o se cierra la sesión de agencia (el menú se vuelve a calcular). */
export const cambioSesionAgencia$ = new Subject<void>();

export function guardarSesionAgencia(s: SesionAgencia): void {
  sessionStorage.setItem(CLAVE_SESION_AGENCIA, JSON.stringify(s));
  cambioSesionAgencia$.next();
}

export function cerrarSesionAgencia(): void {
  sessionStorage.removeItem(CLAVE_SESION_AGENCIA);
  cambioSesionAgencia$.next();
}

/** Códigos del servidor que significan «esta sesión de agencia ya no sirve». */
export const CODIGOS_AGENCIA_CERRADA = [
  'AGENCY_TOKEN_INVALID', 'AGENCY_ACCESS_DISABLED', 'AGENCY_GRANT_INACTIVE', 'AGENCY_GRANT_CHANGED',
];
