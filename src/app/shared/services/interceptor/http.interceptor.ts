import { Injectable, Injector } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor
} from '@angular/common/http';
import { Observable, catchError, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../firebase/auth.service';
import { ToastrService } from 'ngx-toastr';
import * as Sentry from '@sentry/angular';
import { SIN_AVISO_NEGOCIO } from './sin-aviso-negocio.context';
import { isOpttiaMcpEndpoint, OPTTIA_MCP_TRANSPORT } from './opttia-mcp.context';
import { cerrarSesionAgencia, CODIGOS_AGENCIA_CERRADA, leerSesionAgencia } from './agencia-sesion';
import { Router } from '@angular/router';

@Injectable()
export class HttpInterceptor2 implements HttpInterceptor {

  // Throttling para notificaciones de conexión - máximo 1 cada 30 segundos
  private static lastConnectionErrorTime: number = 0;
  private static readonly CONNECTION_ERROR_THROTTLE_MS = 30000;

  constructor(
    private injector: Injector,
    private toastr: ToastrService
  ) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    // Verificar si es una ruta pública (diagnóstico/encuesta/video-agent/login)
    const isPublicRoute = request.url.includes('/diagnostics/saveSurveyResponse') ||
                         request.url.includes('/v1/registro/') ||
                         request.url.includes('/diagnostico') ||
                         window.location.pathname.includes('/registrarse') ||
                         window.location.pathname.includes('/nuevo-registro') ||
                         window.location.pathname.includes('/video-agent') ||
                         window.location.pathname.includes('/login') ||
                         window.location.pathname.includes('/authentication');

    return this.handleAccess(request, next)
      .pipe(
        catchError((err: any) => {
          // Detectar errores de conexión a internet
          const isConnectionError = err.status === 0 ||
                                   err.error instanceof ProgressEvent ||
                                   err.name === 'TimeoutError';

          if (isConnectionError) {
            this.showConnectionError();
          } else {
            console.error('Error en petición HTTP:', err);
          }

          // Los 5xx del backend suelen quedar "manejados" por el subscribe del
          // componente y nunca llegarían al ErrorHandler global — se capturan
          // acá explícitamente para verlos en Sentry con la URL agrupadora.
          if (err.status >= 500) {
            Sentry.captureException(err, {
              fingerprint: ['http-5xx', String(err.status), request.method, request.url.split('?')[0]],
              tags: { http_status: String(err.status), http_method: request.method },
              extra: { url: request.url, backendMessage: err.error?.message || null },
            });
          }

          // Cuenta en SOLO LECTURA (suspendida o pausada). Llega como 423 y no
          // como 403 justamente para no caer en la rama de abajo: un 403 se
          // evalúa como posible sesión inválida, y sacar al login a un cliente
          // suspendido lo deja sin poder ver su información ni pagar para
          // reactivarse. Acá no se cierra nada: se explica y se sigue.
          if (err.status === 423 && err.error?.code === 'TENANT_SOLO_LECTURA') {
            // Las llamadas de fondo (sin acción de la persona) marcan SIN_AVISO_NEGOCIO y no muestran el aviso.
            if (!request.context.get(SIN_AVISO_NEGOCIO)) this.avisarSoloLectura(err.error?.message);
            return throwError(err);
          }

          // Modo agencia (ticket 1253): la sesión delegada tiene su propio ciclo. Una ruta fuera de Sitios responde
          // AGENCY_SCOPE_DENIED (no es un error de la persona: se calla); un acceso retirado, cambiado o vencido cierra
          // solo la sesión de agencia y devuelve a «Mis comercios», sin sacar a la persona de su propia cuenta.
          const codigoAgencia = err.error?.code;
          if (typeof codigoAgencia === 'string' && codigoAgencia.startsWith('AGENCY_') && !request.url.includes('/v1/agency/')) {
            if (codigoAgencia === 'AGENCY_SCOPE_DENIED') return throwError(err);
            if (CODIGOS_AGENCIA_CERRADA.includes(codigoAgencia)) {
              this.cerrarSesionDeAgencia(err.error?.message);
              return throwError(err);
            }
          }
          if (err.status === 401 && leerSesionAgencia() && !request.url.includes('/v1/agency/')) {
            this.cerrarSesionDeAgencia();
            return throwError(err);
          }

          if ([401, 403].indexOf(err.status) !== -1 && !isPublicRoute) {
            if (err.error?.code === 'FILE_NOT_OWNED') {
              // Ticket 1413: no es suscripción; la pantalla que borra la imagen
              // explica qué pasó.
            } else if (this.esSesionInvalida(err)) {
              // Sesión inservible: seguir "adentro" de la app solo produce
              // fallos sueltos en cada llamada hasta que el usuario intenta
              // guardar algo. Se saca al login.
              this.cerrarSesionPorSesionInvalida();
            } else {
              // El backend usa DOS claves distintas según el caso: `message`
              // (límites de suscripción, rol no permitido) y `error` (token
              // inválido en middleware/auth.js). Leyendo solo `message`, un 403
              // de sesión caía al texto cableado y se anunciaba como "Límite de
              // suscripción alcanzado" — mandaba a diagnosticar otra cosa.
              //
              // Un permiso que le falta al usuario no es de suscripción: antes
              // salía «Suscripción» con los nombres de los roles permitidos.
              const sinPermiso = ['ROLE_NOT_ALLOWED', 'PERMISSION_DENIED', 'ROLE_NOT_FOUND', 'INSUFFICIENT_ROLE'].includes(err.error?.code);
              const mensajeBackend = err.error?.message || err.error?.error;
              if (!request.context.get(SIN_AVISO_NEGOCIO)) this.toastr.warning(
                sinPermiso
                  ? 'No tienes permiso para hacer esto. Pídele a un administrador de tu empresa que lo haga o que te dé el permiso.'
                  : mensajeBackend || 'Límite de suscripción alcanzado',
                sinPermiso ? 'Sin permiso' : 'Suscripción',
                {
                  timeOut: 8000,
                  closeButton: true,
                  progressBar: true
                }
              );
            }
          }

          return throwError(err);
        }));
  }

  private static cerrandoAgencia = false;

  /** Termina la sesión delegada de agencia y lleva a «Mis comercios». La sesión propia no se toca. */
  private cerrarSesionDeAgencia(mensaje?: string): void {
    if (HttpInterceptor2.cerrandoAgencia) return;
    HttpInterceptor2.cerrandoAgencia = true;
    cerrarSesionAgencia();
    this.toastr.warning(
      mensaje || 'Tu acceso a este comercio terminó. Entra de nuevo desde «Mis comercios».',
      'Acceso de agencia',
      { timeOut: 8000, closeButton: true, progressBar: true }
    );
    setTimeout(() => {
      try { this.injector.get(Router).navigate(['/agencia/comercios']); } finally { HttpInterceptor2.cerrandoAgencia = false; }
    }, 300);
  }

  /** Momento del último aviso de solo lectura, para no repetirlo en ráfaga. */
  private static ultimoAvisoSoloLectura = 0;

  /**
   * Avisa que la cuenta está en solo lectura.
   *
   * Una pantalla puede disparar varias escrituras de golpe (guardar + subir
   * imagen + recalcular) y las tres rebotarían: sin este freno, el usuario
   * recibe tres avisos idénticos por un solo clic. Se muestra uno cada 10
   * segundos y el resto se traga.
   */
  private avisarSoloLectura(mensaje?: string): void {
    const ahora = Date.now();
    if (ahora - HttpInterceptor2.ultimoAvisoSoloLectura < 10000) {
      return;
    }
    HttpInterceptor2.ultimoAvisoSoloLectura = ahora;

    this.toastr.warning(
      mensaje ||
        'Tu cuenta está en solo lectura: puedes consultar toda tu información, pero no registrar cambios.',
      'Cuenta en solo lectura',
      { timeOut: 12000, closeButton: true, progressBar: true }
    );
  }

  /**
   * ¿El error indica que la SESIÓN no sirve (a diferencia de "no tenés permiso
   * para esto" o "se te acabó el plan")?
   *
   * Es una lista POSITIVA a propósito. No se puede sacar al usuario ante
   * cualquier 401/403, porque el backend usa 403 para tres cosas distintas:
   *
   *  1. Sesión inválida — `middleware/auth.js`: `{ error: 'Token inválido o
   *     dañado' }` cuando la firma del JWT no coincide con SECRET_TOKEN.
   *  2. Permiso insuficiente — `middleware/requireRole.js`: códigos
   *     `ROLE_NOT_ALLOWED` / `PERMISSION_DENIED` / `ROLE_NOT_FOUND`. La sesión
   *     es válida; al usuario solo le falta el rol. Sacarlo al login sería
   *     absurdo y además le borraría el trabajo en pantalla.
   *  3. Límites de plan — `middleware/subscriptionValidator.js`:
   *     `ORDER_LIMIT_REACHED`, `SUBSCRIPTION_SUSPENDED`, etc.
   *
   * Los 401 sí son todos de autenticación (falta el header, formato inválido o
   * token expirado), así que ese caso entra completo.
   */
  private esSesionInvalida(err: any): boolean {
    if (err.status === 401) {
      return true;
    }
    if (err.status !== 403) {
      return false;
    }

    const cuerpo = err.error || {};

    // requireRole con JWT sin rol: el propio mensaje del backend pide
    // "Cerrá sesión y volvé a entrar".
    if (cuerpo.code === 'NO_ROLE_IN_JWT') {
      return true;
    }

    // Firma inválida. Se compara contra `error` (no `message`) porque es la
    // clave que usa auth.js, y los códigos de suscripción/rol que viajan en esa
    // misma clave nunca mencionan el token.
    return typeof cuerpo.error === 'string' && /token/i.test(cuerpo.error);
  }

  /**
   * Cierra la sesión y manda al login. El flag es estático porque cuando el
   * token deja de servir suelen fallar varias peticiones a la vez, y sin él
   * cada una dispararía su propio toast y su propia navegación.
   */
  private static cerrandoSesion = false;

  private cerrarSesionPorSesionInvalida(): void {
    if (HttpInterceptor2.cerrandoSesion) {
      return;
    }
    HttpInterceptor2.cerrandoSesion = true;

    this.toastr.error(
      'Tu sesión ya no es válida. Volvé a iniciar sesión.',
      'Sesión finalizada',
      { timeOut: 6000, closeButton: true, progressBar: true }
    );

    // Un instante para que el mensaje se alcance a leer antes del salto.
    setTimeout(() => {
      try {
        // AuthService usa ServiciosService y este, a su vez, usa HttpClient.
        // Resolverlo al construir el interceptor crea el ciclo:
        // HttpClient -> HTTP_INTERCEPTORS -> AuthService -> HttpClient.
        // La resolución perezosa solo ocurre cuando de verdad hay que cerrar
        // una sesión inválida y mantiene disponibles las rutas públicas.
        this.injector.get(AuthService).SignOut();
      } finally {
        HttpInterceptor2.cerrandoSesion = false;
      }
    }, 700);
  }

  /**
   * Muestra un mensaje discreto cuando no hay conexión a internet
   * Implementa throttling para no ser invasivo
   */
  private showConnectionError(): void {
    const now = Date.now();
    const timeSinceLastError = now - HttpInterceptor2.lastConnectionErrorTime;

    // Solo mostrar si han pasado más de 30 segundos desde el último mensaje
    if (timeSinceLastError >= HttpInterceptor2.CONNECTION_ERROR_THROTTLE_MS) {
      this.toastr.warning(
        'Por favor verifica tu conexión.',
        'Sin conexión a internet',
        {
          timeOut: 3000,
          closeButton: false,
          progressBar: true,
          positionClass: 'toast-bottom-right'
        }
      );
      HttpInterceptor2.lastConnectionErrorTime = now;
    }
  }

  private handleAccess(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const userString = localStorage.getItem('user');

    // Lista de URLs del backend de Katuq que necesitan los headers personalizados
    const katuqBackendUrls = [
      'back.katuq.com',
      'api.katuq.com',
      'localhost:3300',
      '100.27.36.49:3300',
      'us-central1-bluerp-107bd.cloudfunctions.net'
    ];

    // Verificar si la request va al backend de Katuq
    const isKatuqBackend = katuqBackendUrls.some(url => request.url.includes(url));

    if (userString && isKatuqBackend) {
      try {
        const user = JSON.parse(userString);
        let token = user.token;
        let company = user.company;
        // Modo agencia: con una sesión delegada vigente, todo (menos /v1/agency/*, que es de la persona) viaja con el
        // token del comercio, que solo sirve para Sitios.
        const agencia = leerSesionAgencia();
        const delegada = !!agencia && !request.url.includes('/v1/agency/');
        if (delegada && agencia) {
          token = agencia.token;
          company = agencia.company;
        }

        let headers = {};

        // En un envío multipart (FormData) el Content-Type lo tiene que poner el
        // navegador porque incluye el boundary; forzar application/json rompe la
        // subida de archivos.
        const esFormData = request.body instanceof FormData;
        const contentType = esFormData ? {} : { 'Content-Type': 'application/json' };
        const accept = request.context.get(OPTTIA_MCP_TRANSPORT) && isOpttiaMcpEndpoint(request.url)
          ? 'application/json, text/event-stream' : 'application/json';

        if (company) {
          headers = {
            "Authorization": 'Bearer ' + token,
            "company": company,
            'user': delegada ? undefined : user?.nit,
            'usage-code': delegada ? undefined : user?.authorizationCode,
            ...contentType,
            'Accept': accept,
            'email': user.email,
            'Access-Control-Allow-Origin': environment.urlPermitidas
          };
        } else {
          headers = {
            "Authorization": 'Bearer ' + token,
            'user': user?.nit,
            ...contentType,
            'Accept': accept,
            'email': user.email,
            'Access-Control-Allow-Origin': environment.urlPermitidas
          };
        }

        // Sin valores indefinidos: Angular no admite un encabezado sin valor.
        Object.keys(headers).forEach((k) => (headers as any)[k] === undefined && delete (headers as any)[k]);
        const newReq = request.clone({
          setHeaders: headers
        });

        return next.handle(newReq);
      } catch (error) {
        console.error('Error al procesar información de usuario:', error);
      }
    }

    return next.handle(request);
  }
}
