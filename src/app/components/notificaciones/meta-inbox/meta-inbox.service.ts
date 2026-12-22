import { Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse, HttpEvent, HttpRequest } from '@angular/common/http';
import { EMPTY, Observable, of, throwError, timer } from 'rxjs';
import { catchError, expand, map, reduce, retry } from 'rxjs/operators';

import { environment } from 'src/environments/environment';
import { BaseService } from 'src/app/shared/services/base.service';
import { SKIP_LOADER } from 'src/app/shared/services/interceptor/loader.interceptor';
import { SIN_AVISO_NEGOCIO } from 'src/app/shared/services/interceptor/sin-aviso-negocio.context';
import { DuenoChat, esErrorChatConDueno } from 'src/app/shared/services/messaging/messaging.models';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import {
  META_CANAL_LABEL,
  MetaCanal,
  MetaConexiones,
  MetaErrorCarga,
  MetaErrorServidor,
  MetaHilo,
  MetaImagenAdjunta,
  MetaMensaje,
  MetaPerfilContacto,
  MetaVentana,
  MetaVentanaEstado,
} from './models/meta-thread.model';
import { esRutaDeMediaRed } from './adjuntos/adjuntos-red.util';

/** Ticket 1301: páginas de hilos que la bandeja pide como máximo por canal (500 chats cada una). */
const MAX_PAGINAS_HILOS = 5;

const VENTANA_SIN_DATOS: MetaVentana = { abierta: false, minutosRestantes: 0, expiraEn: null };

/**
 * Lleva la ventana de TikTok (D-709: `estado`, `restantes`, `venceEn`) a la forma que usa el resto de la
 * pantalla (`abierta`, `minutosRestantes`, `expiraEn`) sin perder los datos propios de TikTok. La de
 * Instagram y Facebook ya viene en esa forma y pasa tal cual.
 *
 * Sin mensajes que enviar (`restantes` en 0 fuera de la ventana abierta) cuenta como cerrada: el servidor
 * rechazaría el envío igual, y así el botón Enviar ya sale desactivado.
 */
export function normalizarVentana(cruda: any): MetaVentana {
  if (!cruda || typeof cruda !== 'object') return { ...VENTANA_SIN_DATOS };
  if (typeof cruda.estado !== 'string') return cruda as MetaVentana;

  const estadoServidor = cruda.estado as MetaVentanaEstado;
  const restantes = typeof cruda.restantes === 'number' ? cruda.restantes : null;
  const venceEn = typeof cruda.venceEn === 'string' && cruda.venceEn ? cruda.venceEn : null;
  const sinMensajes = estadoServidor !== 'abierta' && restantes === 0;
  const estado: MetaVentanaEstado = sinMensajes ? 'cerrada' : estadoServidor;
  const ms = venceEn ? Date.parse(venceEn) - Date.now() : NaN;

  return {
    abierta: estado !== 'cerrada',
    minutosRestantes: Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 60000)) : 0,
    expiraEn: venceEn,
    estado,
    restantes,
    venceEn,
  };
}

/** TikTok llega como `{estado, cuenta}`; el resto de la pantalla lee `cuentaNombre`, como Instagram y Facebook. */
function normalizarConexiones(datos: any): MetaConexiones | null {
  if (!datos || typeof datos !== 'object') return null;
  const t = datos.tiktok;
  if (!t || typeof t !== 'object') return datos as MetaConexiones;
  return {
    ...datos,
    tiktok: {
      estado: t.estado || 'sin_conectar',
      cuentaNombre: t.cuentaNombre ?? t.cuenta ?? null,
      cuentaId: t.cuentaId ?? null,
      conectadoEn: t.conectadoEn ?? null,
      motivo: t.motivo ?? null,
    },
  } as MetaConexiones;
}

/**
 * Tipo de fallo al leer un chat. Solo un rechazo del servidor sobre ESTE chat es definitivo: 401/403 (sin
 * acceso; por ejemplo `FUERA_DE_ALCANCE` de las colas) y 400/404/410 (no existe o el pedido no vale). Sin
 * conexión (0), 5xx, 429 o cualquier otro cuentan como corte breve.
 */
export function tipoErrorCarga(err: any): MetaErrorCarga {
  const status = Number(err?.status);
  if (status === 401 || status === 403) return 'acceso';
  if (status === 400 || status === 404 || status === 410) return 'no_existe';
  return 'red';
}

/** Códigos con que el servidor dice que la persona no es administrador (routers/meta.js y requireRole). */
const CODIGOS_SOLO_ADMINISTRADOR = ['FUERA_DE_ALCANCE', 'ROLE_NOT_ALLOWED', 'INSUFFICIENT_ROLE'];

/**
 * Clave de traducción para un rechazo al conectar o desconectar Instagram o Facebook; null si no tiene una
 * explicación propia (entonces la pantalla dice lo de siempre). Solo por el código del servidor, nunca por el
 * estado HTTP solo ni por el `message`: un 403 de otra cosa (suscripción, bandera, sesión) no es «solo un
 * administrador», y un 409 o 503 sin código tampoco se adivina.
 */
export function claveErrorConexion(err: any): string | null {
  const cuerpo = err && err.error && typeof err.error === 'object' ? err.error : {};
  const codigo = typeof cuerpo.code === 'string' ? cuerpo.code : '';
  if (codigo === 'META_CUENTA_EN_USO') return 'notificaciones.redes3.conexion.cuentaEnUso';
  if (CODIGOS_SOLO_ADMINISTRADOR.includes(codigo)) return 'notificaciones.redes3.conexion.soloAdministrador';
  if (codigo === 'NO_SE_PUDO_REVISAR') return 'notificaciones.redes3.conexion.noSePudoRevisar';
  // Meta autorizó, pero la cuenta no compartió páginas o ninguna tiene Instagram profesional vinculado.
  if (codigo === 'META_SIN_PAGINAS') return 'notificaciones.redes3.conexion.sinPaginas';
  if (codigo === 'META_SIN_INSTAGRAM') return 'notificaciones.redes3.conexion.sinInstagram';
  return null;
}

/** Código y mensaje con que el servidor rechazó una petición (`400 {code, message}`), si los trae. */
function errorDelServidor(err: any): MetaErrorServidor {
  const cuerpo = err && err.error && typeof err.error === 'object' ? err.error : {};
  const fuente =
    typeof cuerpo.code === 'string' || typeof cuerpo.message === 'string'
      ? cuerpo
      : cuerpo.data && typeof cuerpo.data === 'object'
        ? cuerpo.data
        : {};
  return {
    code: typeof fuente.code === 'string' ? fuente.code : undefined,
    message: typeof fuente.message === 'string' && fuente.message.trim() ? fuente.message : undefined,
    parcial: fuente.parcial === true ? true : undefined,
  };
}

/**
 * Servicio de los buzones de Meta.
 *
 * Extiende BaseService para que el interceptor adjunte auth y `company`
 * (regla del proyecto: nunca HttpClient directo en componentes).
 *
 * Endpoints (backend `routers/meta.js`):
 *   GET    /v1/meta/connections
 *   POST   /v1/meta/connections/:canal
 *   DELETE /v1/meta/connections/:canal
 *   GET    /v1/meta/conversations/:canal
 *   GET    /v1/meta/conversations/:canal/:hash
 *   GET    /v1/meta/conversations/:canal/:hash/perfil
 *   POST   /v1/meta/conversations/:canal/:hash/vincular
 *   DELETE /v1/meta/conversations/:canal/:hash/vincular
 *   PUT    /v1/meta/conversations/:canal/:hash/cliente/etiquetas   (ticket 1664)
 *   POST   /v1/meta/conversations/:canal/:hash/reply
 *   PATCH  /v1/meta/conversations/:canal/:hash/leido   (bandeja única: marca leído; TikTok va por su ruta propia)
 *
 * TikTok (D-709), detrás de la bandera `tiktokMensajes`, usa los mismos y además:
 *   GET    /v1/meta/connections/tiktok/autorizar?redirectUri=   → {url, state} de la autorización de TikTok
 *   GET    {mediaUrl}   imagen que escribió el cliente: ruta del propio servidor que pide la sesión (blob)
 */
@Injectable({ providedIn: 'root' })
export class MetaInboxService extends BaseService {
  constructor(
    http: HttpClient,
    private readonly toastr: ToastrService,
    private readonly translate: TranslateService,
  ) {
    super(http);
  }

  // ─── Conexiones ────────────────────────────────────────────────────────

  obtenerConexiones(): Observable<MetaConexiones | null> {
    return this.get<any>('/v1/meta/connections').pipe(
      map((r) => (r && r.data ? normalizarConexiones(r.data) : null)),
      catchError(() => of(null)),
    );
  }

  /**
   * Completa la conexión con el código que devuelve el diálogo de Meta.
   *
   * Los rechazos que tienen explicación no se tragan: la página ya está en otra empresa (409
   * `META_CUENTA_EN_USO`), solo un administrador conecta (403 `FUERA_DE_ALCANCE`) o no se pudo revisar (503
   * `NO_SE_PUDO_REVISAR`). Se avisa en palabras del comercio y se devuelve el estado de las conexiones tal como
   * quedó (sin cambios), para que la tarjeta no diga además «revisa los permisos de la cuenta». Cualquier otro
   * fallo devuelve null, como siempre.
   */
  conectar(
    canal: MetaCanal,
    code: string,
    redirectUri?: string,
    agregar = false,
  ): Observable<MetaConexiones | null> {
    const contexto = new HttpContext().set(SIN_AVISO_NEGOCIO, true);
    const cuerpo: any = agregar ? { code, redirectUri, agregar: true } : { code, redirectUri };
    return this.http
      .post<any>(`${environment.urlApi}/v1/meta/connections/${canal}`, cuerpo, { context: contexto })
      .pipe(
        map((r) => (r && r.data ? normalizarConexiones(r.data) : null)),
        catchError((err) => this.alFallarConexion(err, canal)),
      );
  }

  /**
   * Desconecta una red. En Instagram y Facebook, igual que `conectar`: los rechazos con código propio se explican
   * en vez de quedar en silencio. TikTok queda como siempre (sus 403 vienen también de la bandera
   * `tiktokMensajes`, y el interceptor y la pantalla de canales ya los cuentan).
   */
  /** Desconecta UNA cuenta de un canal con varias (tickets 1301 y 1700). */
  desconectarCuenta(canal: MetaCanal, cuentaId: string): Observable<MetaConexiones | null> {
    return this.delete<any>(`/v1/meta/connections/${canal}?cuentaId=${encodeURIComponent(cuentaId)}`).pipe(
      map((r) => (r && r.data ? normalizarConexiones(r.data) : null)),
      catchError(() => of(null)),
    );
  }

  /** Nombre corto para reconocer la cuenta («Ventas Bogotá»). */
  ponerAlias(canal: MetaCanal, cuentaId: string, alias: string): Observable<boolean> {
    return this.patch<any>(`/v1/meta/connections/${canal}/${encodeURIComponent(cuentaId)}/alias`, { alias }).pipe(
      map(() => true),
      catchError(() => of(false)),
    );
  }

  desconectar(canal: MetaCanal): Observable<MetaConexiones | null> {
    if (canal === 'tiktok') {
      return this.delete<any>(`/v1/meta/connections/${canal}`).pipe(
        map((r) => (r && r.data ? normalizarConexiones(r.data) : null)),
        catchError(() => of(null)),
      );
    }
    const contexto = new HttpContext().set(SIN_AVISO_NEGOCIO, true);
    return this.http.delete<any>(`${environment.urlApi}/v1/meta/connections/${canal}`, { context: contexto }).pipe(
      map((r) => (r && r.data ? normalizarConexiones(r.data) : null)),
      catchError((err) => this.alFallarConexion(err, canal)),
    );
  }

  /**
   * Rechazo al conectar o desconectar: si tiene explicación, aviso claro y el estado actual de las conexiones
   * (null si tampoco se pudo leer); si no, null como antes.
   */
  private alFallarConexion(err: any, canal: MetaCanal): Observable<MetaConexiones | null> {
    const clave = claveErrorConexion(err);
    if (!clave) return of(null);
    this.toastr.warning(
      this.translate.instant(clave, { canal: META_CANAL_LABEL[canal] }),
      this.translate.instant('notificaciones.redes3.conexion.titulo', { canal: META_CANAL_LABEL[canal] }),
      { timeOut: 9000, closeButton: true },
    );
    return this.obtenerConexiones();
  }

  /**
   * TikTok (D-709): el servidor arma la dirección de autorización (la app y sus llaves son suyas) y el
   * front solo abre esa dirección en la ventana emergente. Devuelve también el `state` firmado: hay que
   * guardarlo y mandarlo de vuelta al conectar, que es como el servidor sabe que el código es de esta
   * empresa y de este intento. Sin `url`, trae en `error` el motivo del servidor (p. ej. TikTok sin
   * configurar, `503`) para mostrarlo tal cual.
   */
  autorizarTiktok(
    redirectUri: string,
  ): Observable<{ url: string | null; state: string | null; error?: MetaErrorServidor }> {
    return this.get<any>(
      `/v1/meta/connections/tiktok/autorizar?redirectUri=${encodeURIComponent(redirectUri)}`,
    ).pipe(
      map((r) => {
        const datos = r && r.data ? r.data : r;
        const url = datos && datos.url;
        if (typeof url !== 'string' || !url) return { url: null, state: null };
        return { url, state: typeof datos.state === 'string' && datos.state ? datos.state : null };
      }),
      catchError((err) => of({ url: null, state: null, error: errorDelServidor(err) })),
    );
  }

  /**
   * TikTok (D-709): completa la conexión con el código de la autorización (y el `state` que devolvió
   * `autorizarTiktok`). Si el servidor rechaza la cuenta (`400 TIKTOK_CUENTA_NO_APTA` con su `message` en
   * palabras sencillas) el mensaje vuelve en `error` para mostrarlo tal cual. Sin `conexiones` pero con
   * `ok`, hay que volver a pedir el estado.
   */
  conectarTiktok(
    code: string,
    redirectUri: string,
    state?: string | null,
  ): Observable<{ ok: boolean; conexiones: MetaConexiones | null; error?: MetaErrorServidor }> {
    const cuerpo: { code: string; redirectUri: string; state?: string } = { code, redirectUri };
    if (state) cuerpo.state = state;
    return this.post<any>('/v1/meta/connections/tiktok', cuerpo).pipe(
      map((r) => ({
        ok: Boolean(r) && r.success !== false,
        conexiones: r && r.data ? normalizarConexiones(r.data) : null,
      })),
      catchError((err) => of({ ok: false, conexiones: null, error: errorDelServidor(err) })),
    );
  }

  // ─── Conversaciones ────────────────────────────────────────────────────

  /** Lista los hilos de un canal; si la petición falla devuelve vacío (lo que usan los buzones). */
  listarHilos(canal: MetaCanal, dias = 90): Observable<MetaHilo[]> {
    return this.listarHilosEstricto(canal, dias).pipe(catchError(() => of([])));
  }

  /** Igual que `listarHilos`, pero no tapa el error: quien lo necesita (la bandeja) distingue «sin chats» de «no cargó». */
  listarHilosEstricto(canal: MetaCanal, dias = 90): Observable<MetaHilo[]> {
    return this.paginaDeHilos(canal, dias, null).pipe(
      expand((p) => (p.hayMas && p.siguiente && p.numero < MAX_PAGINAS_HILOS ? this.paginaDeHilos(canal, dias, p.siguiente, p.numero + 1) : EMPTY)),
      reduce((todos, p) => todos.concat(p.items), [] as MetaHilo[]),
    );
  }

  /** Ticket 1301: una página de hilos (hasta 500) con el cursor `antes` de la anterior. Sin cursor, la más reciente. */
  private paginaDeHilos(canal: MetaCanal, dias: number, antes: string | null, numero = 1): Observable<{ items: MetaHilo[]; hayMas: boolean; siguiente: string | null; numero: number }> {
    const cursor = antes ? `&antes=${encodeURIComponent(antes)}` : '';
    return this.get<any>(`/v1/meta/conversations/${canal}?dias=${dias}&limite=500${cursor}`).pipe(
      map((r) => {
        const d = r && r.data;
        const items: MetaHilo[] = d && Array.isArray(d.items) ? (d.items as MetaHilo[]).map((h) => ({ ...h, ventana: normalizarVentana(h.ventana) })) : [];
        return { items, hayMas: !!(d && d.hayMas), siguiente: (d && d.siguiente) || null, numero };
      }),
    );
  }

  /**
   * Mensajes y ventana de una conversación. Si la petición falla no se inventa una ventana cerrada: vuelve
   * `error` (con lista vacía) y su tipo. Con `red` la pantalla conserva lo que ya mostraba o, en la primera
   * carga, dice que no cargó: un refresco fallido nunca debe parecer «ya pasaron 24 horas». Con `acceso` o
   * `no_existe` el chat ya no es para esta persona y la pantalla deja de mostrarlo.
   *
   * La pantalla explica esos rechazos con su propio texto: el interceptor no saca su aviso de 403 (que con el
   * refresco de 4 s saldría una y otra vez). Una sesión vencida sigue cerrando la sesión como siempre.
   */
  mensajesDeHilo(
    canal: MetaCanal,
    identidadHash: string,
  ): Observable<{ items: MetaMensaje[]; ventana: MetaVentana; permiteImagen?: boolean; error?: MetaErrorCarga }> {
    const ruta = `/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}`;
    const contexto = new HttpContext().set(SIN_AVISO_NEGOCIO, true);
    return this.http.get<any>(`${environment.urlApi}${ruta}`, { context: contexto }).pipe(
      map((r) =>
        r && r.data
          ? {
              ...r.data,
              items: Array.isArray(r.data.items) ? r.data.items : [],
              ventana: normalizarVentana(r.data.ventana),
            }
          : { items: [], ventana: { ...VENTANA_SIN_DATOS } },
      ),
      catchError((err) =>
        of({
          items: [] as MetaMensaje[],
          ventana: { ...VENTANA_SIN_DATOS },
          error: tipoErrorCarga(err),
        }),
      ),
    );
  }

  /**
   * Imagen que escribió un cliente de TikTok. `mediaUrl` es una ruta relativa del propio servidor, no una
   * dirección pública: se pide con la sesión (el interceptor adjunta la autorización) y llega como blob;
   * un `<img src>` directo daría 401. Null si no se pudo traer.
   */
  imagenEntrante(ruta: string): Observable<Blob | null> {
    // Sin la pantalla de carga: la imagen llega dentro del chat, que se refresca solo.
    const contexto = new HttpContext().set(SKIP_LOADER, true);
    return this.http.get(`${environment.urlApi}${ruta}`, { responseType: 'blob', context: contexto }).pipe(
      map((blob) => blob || null),
      catchError(() => of(null)),
    );
  }

  // ─── Archivos de Instagram y Facebook (bandeja única) ─────────────────

  /**
   * Baja como blob, con la sesión, el archivo de un mensaje de Instagram o Facebook (la ruta la arma el servidor).
   * Solo se piden rutas de archivos del chat (`/v1/meta/conversations/<canal>/<hash>/media/<docId>?i=<n>`): el
   * interceptor le pone la sesión a cualquier dirección del backend, así que una ruta rara no se pide. Sin
   * pantalla de carga ni avisos sueltos: el chat dice qué pasó con cada archivo (410 vencido, 404 no está, 5xx
   * reintentar).
   */
  descargarAdjunto(ruta: string): Observable<Blob> {
    if (!esRutaDeMediaRed(ruta)) {
      return throwError(() => new HttpErrorResponse({ status: 404, statusText: 'ruta_no_valida' }));
    }
    return this.http.get(`${environment.urlApi}${ruta}`, {
      responseType: 'blob',
      context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true),
    });
  }

  /**
   * Envía un archivo por Instagram o Facebook (multipart a la misma ruta de respuesta), con el avance de la
   * subida. El formulario lleva `file`, `clientMessageId`, `kind` y, si hay, `texto` (sale como un segundo
   * mensaje, después del archivo). Sin pantalla de carga; la pantalla explica los 403 con su propio texto.
   */
  enviarAdjunto(canal: MetaCanal, identidadHash: string, form: FormData): Observable<HttpEvent<any>> {
    const url = `${environment.urlApi}/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/reply`;
    const req = new HttpRequest('POST', url, form, {
      reportProgress: true,
      context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true),
    });
    return this.http.request<any>(req);
  }

  // ─── No leídos (bandeja única) ─────────────────────────────────────────

  /**
   * Marca como leído el chat de una red (solo con la bandeja única; sin ella el servidor responde
   * `disponible:false` y no escribe). `hasta` es el `sentAt` del último mensaje entrante que la persona tiene
   * en pantalla. Sin respuesta fingida: un reintento a los 2 s para los fallos del servidor (5xx o de red) y,
   * si aún falla (403 porque el chat no es suyo, 503 al no poder comprobar el permiso…), `{updated:0}`: la
   * insignia vuelve en el próximo refresco, que es lo honesto. No se muestra aviso ni cierra la sesión por esto.
   */
  marcarLeido(
    canal: MetaCanal,
    identidadHash: string,
    hasta: string,
  ): Observable<{ updated: number; disponible: boolean; reintentar?: boolean }> {
    const ruta = `/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/leido`;
    const contexto = new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true);
    return this.http.patch<any>(`${environment.urlApi}${ruta}`, { hasta }, { context: contexto }).pipe(
      retry({
        count: 1,
        delay: (err: any) => (err && err.status >= 400 && err.status < 500 ? throwError(() => err) : timer(2000)),
      }),
      map((r) => ({
        updated: r && typeof r.updated === 'number' ? r.updated : 0,
        disponible: !!r && r.disponible !== false,
      })),
      // `reintentar`: falló el servidor o la red (no un rechazo 4xx): vale la pena volver a intentarlo más tarde.
      catchError((err: any) =>
        of({ updated: 0, disponible: true, reintentar: !(err && err.status >= 400 && err.status < 500) }),
      ),
    );
  }

  // ─── Panel de contacto y vinculación ───────────────────────────────────

  perfilDeHilo(
    canal: MetaCanal,
    identidadHash: string,
  ): Observable<MetaPerfilContacto | null> {
    return this.get<any>(
      `/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/perfil`,
    ).pipe(
      map((r) => (r && r.data ? (r.data as MetaPerfilContacto) : null)),
      catchError(() => of(null)),
    );
  }

  vincularCliente(
    canal: MetaCanal,
    identidadHash: string,
    clienteId: string,
  ): Observable<MetaPerfilContacto | null> {
    return this.post<any>(
      `/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/vincular`,
      { clienteId },
    ).pipe(
      map((r) => (r && r.data ? (r.data as MetaPerfilContacto) : null)),
      catchError(() => of(null)),
    );
  }

  desvincularCliente(
    canal: MetaCanal,
    identidadHash: string,
  ): Observable<MetaPerfilContacto | null> {
    return this.delete<any>(
      `/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/vincular`,
    ).pipe(
      map((r) => (r && r.data ? (r.data as MetaPerfilContacto) : null)),
      catchError(() => of(null)),
    );
  }

  /**
   * Ticket 1664: guarda las etiquetas de contacto (las de Clientes) del cliente vinculado al chat. Va la lista
   * completa; el servidor toma la ficha del vínculo y solo acepta etiquetas del catálogo. Devuelve las que
   * quedaron. Los errores llegan a la ficha, que los muestra (sin avisos sueltos).
   */
  etiquetasDeCliente(canal: MetaCanal, identidadHash: string, etiquetas: string[]): Observable<string[]> {
    return this.http
      .put<any>(
        `${environment.urlApi}/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/cliente/etiquetas`,
        { etiquetas },
        { context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true) },
      )
      .pipe(
        map((r: any) =>
          Array.isArray(r?.data?.etiquetas) ? r.data.etiquetas.filter((e: unknown) => typeof e === 'string') : etiquetas,
        ),
      );
  }

  // ─── Envío ─────────────────────────────────────────────────────────────

  /**
   * Responde un hilo. El backend valida la ventana ANTES de llamar a Meta, así
   * que un `success:false` con motivo `ventana_cerrada` es una respuesta
   * normal, no un error de red.
   *
   * TikTok (D-709): el cuerpo es JSON, `{texto?, imagen?: {base64, mime, nombre}}`, con al menos uno de los
   * dos. Con los dos, el servidor manda dos mensajes (la imagen primero). Rechaza con un HTTP 4xx o 5xx
   * `{code, message}` cuyo `message` ya viene en palabras sencillas: `TIKTOK_VENTANA_CERRADA` es la
   * ventana cerrada y cualquier otro `TIKTOK_*` es un rechazo (cuenta que hay que reconectar, cupo que no
   * alcanza para los dos mensajes, TikTok que no aceptó…); en todos el mensaje vuelve en `mensaje`.
   * `parcial` avisa que la imagen salió y el texto no.
   */
  responder(
    canal: MetaCanal,
    identidadHash: string,
    texto: string,
    imagen?: MetaImagenAdjunta | null,
  ): Observable<{ enviado: boolean; motivo?: string; mensaje?: string; parcial?: boolean; owner?: DuenoChat | null }> {
    const cuerpo: { texto?: string; imagen?: { base64: string; mime: string; nombre: string } } = {};
    if (texto) cuerpo.texto = texto;
    if (imagen) cuerpo.imagen = { base64: imagen.base64, mime: imagen.mime, nombre: imagen.nombre };

    return this.post<any>(
      `/v1/meta/conversations/${canal}/${encodeURIComponent(identidadHash)}/reply`,
      cuerpo,
    ).pipe(
      map((r) => ({
        enviado: Boolean(r && r.success),
        motivo: r && r.motivo ? r.motivo : undefined,
      })),
      catchError((err) => {
        // [D-725] Con la bandeja única, otro asesor ya atiende el chat (409): se devuelve el dueño.
        if (esErrorChatConDueno(err)) {
          return of({
            enviado: false,
            motivo: 'chat_con_dueno',
            mensaje: err.error.message,
            owner: err.error.owner || null,
          });
        }
        const { code, message, parcial } = errorDelServidor(err);
        if (code === 'TIKTOK_VENTANA_CERRADA') {
          return of({ enviado: false, motivo: 'ventana_cerrada', mensaje: message });
        }
        if (code && code.startsWith('TIKTOK_')) {
          return of({ enviado: false, motivo: 'rechazado_por_meta', mensaje: message, parcial });
        }
        return of({ enviado: false, motivo: 'error_red' });
      }),
    );
  }
}
