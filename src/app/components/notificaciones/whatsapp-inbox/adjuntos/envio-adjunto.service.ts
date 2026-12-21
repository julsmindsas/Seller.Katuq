import { HttpErrorResponse, HttpEventType } from "@angular/common/http";
import { Injectable, OnDestroy } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { ToastrService } from "ngx-toastr";
import { Subject, Subscription } from "rxjs";

import { MediaKind } from "../models/whatsapp-thread.model";
import { WhatsappInboxService } from "../whatsapp-inbox.service";
import { claveDeErrorChat, seArreglaReintentando } from "../errores-envio";
import { SALIDAS_ARCHIVO, SalidaArchivo } from "./adjuntos.util";

/**
 * Etapas de un envío de archivo:
 *  - `subiendo`: el archivo va del navegador a Katuq («Subiendo X %»); se puede cancelar.
 *  - `enviando`: Katuq ya lo tiene y lo está mandando a WhatsApp; ya no se cancela.
 *  - `fallo`: no salió (o no se sabe); se puede reintentar con el mismo id o quitar.
 */
export type EtapaEnvioAdjunto = "subiendo" | "enviando" | "fallo";

export interface EnvioAdjunto {
  clave: string;
  phoneHash: string;
  lineId: string | null;
  clientMessageId: string;
  archivo: Blob;
  nombre: string;
  kind: MediaKind;
  voz: boolean;
  texto: string;
  durationSec: number | null;
  etapa: EtapaEnvioAdjunto;
  progreso: number;
  /** Clave de traducción del error (solo en `fallo`). */
  errorClave: string | null;
  /** Se cortó después de subir: puede que sí haya salido. Se refresca el chat antes de reintentar. */
  quizaEnviado: boolean;
  /** false: el error no se arregla reintentando (tipo no admitido, muy pesado…): no se ofrece «Reintentar». */
  reintentable?: boolean;
  /** Ticket 1693: salidas que el servidor ofrece cuando rechaza el archivo (muy pesado o tipo no admitido). */
  opciones?: SalidaArchivo[];
  /** Ticket 1693: cómo se manda: `documento` (un video como documento) o `enlace` (descarga con vencimiento). */
  modo?: SalidaArchivo;
  /** Varios archivos de una vez (ticket 1677): cuál va (desde 1) y cuántos son. Sin lote, ausentes. */
  indice?: number;
  total?: number;
}

/** Lo que se pasa para enviar un archivo (el servicio pone la etapa, el avance y el error). */
export type DatosEnvioAdjunto = Omit<EnvioAdjunto, "etapa" | "progreso" | "errorClave" | "quizaEnviado" | "indice" | "total">;

export interface EventoEnvioAdjunto {
  clave: string;
  tipo: "listo" | "fallo" | "revisar";
  /** `voz_pesada`: la nota salió, pero en el celular puede verse como archivo para descargar. */
  aviso?: string | null;
  /** Error HTTP del fallo (para 409 CHAT_CON_DUENO). */
  error?: unknown;
  /** Archivos del lote que faltan por salir después de este (0 o ausente: era el último). */
  quedan?: number;
}

/** Errores después de subir que SÍ dicen que el mensaje salió: no se reintenta. */
const SALIO_IGUAL = new Set(["debit_failed_after_send"]);

/**
 * Envíos de archivos del chat de WhatsApp (bandeja única). Vive en root para que cambiar de chat no corte la
 * subida ni deje una suscripción colgada: al volver, el chat pinta el envío en curso, y si termina mientras se
 * mira otro chat sale un aviso. Un envío por chat a la vez.
 *
 * El envío NO usa el `sending` del texto: el sondeo de respaldo y la señal del canal en vivo siguen corriendo.
 * El servidor revisa en orden tipo y tamaño, ventana de 24 h, saldo, dueño y envío repetido (`clientMessageId`)
 * antes de subir a WhatsApp; aquí no se decide nada de eso.
 */
@Injectable({ providedIn: "root" })
export class EnvioAdjuntoService implements OnDestroy {
  private readonly envios = new Map<string, EnvioAdjunto>();
  private readonly subs = new Map<string, Subscription>();
  /** Archivos de un lote que esperan su turno, por chat (cada uno ya con su `clientMessageId`). */
  private readonly colas = new Map<string, DatosEnvioAdjunto[]>();
  readonly eventos$ = new Subject<EventoEnvioAdjunto>();
  /** Chat que se está mirando: si un envío de otro termina, se avisa con un toast. */
  chatVisible: string | null = null;

  constructor(
    private readonly inbox: WhatsappInboxService,
    private readonly toastr: ToastrService,
    private readonly translate: TranslateService,
  ) {}

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    this.subs.clear();
  }

  de(clave: string | null | undefined): EnvioAdjunto | null {
    return clave ? this.envios.get(clave) || null : null;
  }

  /** ¿Hay un envío en curso o pendiente de decidir en este chat? */
  ocupado(clave: string | null | undefined): boolean {
    return !!this.de(clave);
  }

  enviar(datos: DatosEnvioAdjunto): boolean {
    if (this.envios.has(datos.clave)) return false;
    this.envios.set(datos.clave, { ...datos, etapa: "subiendo", progreso: 0, errorClave: null, quizaEnviado: false });
    this.lanzar(datos.clave);
    return true;
  }

  /**
   * Varios archivos del mismo chat (ticket 1677): salen uno por uno, en orden, cada uno con su id. Si uno falla,
   * el lote espera: «Reintentar» lo vuelve a mandar con el MISMO id (los que ya salieron no se repiten) y luego
   * sigue con los demás; «Omitir» lo deja y sigue. Con un solo archivo es igual que `enviar`.
   */
  enviarLote(lista: DatosEnvioAdjunto[]): boolean {
    if (!lista.length) return false;
    const clave = lista[0].clave;
    if (this.envios.has(clave) || lista.some((d) => d.clave !== clave)) return false;
    if (lista.length === 1) return this.enviar(lista[0]);
    const total = lista.length;
    this.colas.set(clave, lista.slice(1));
    this.envios.set(clave, { ...lista[0], etapa: "subiendo", progreso: 0, errorClave: null, quizaEnviado: false, indice: 1, total });
    this.lanzar(clave);
    return true;
  }

  /** Archivos del lote que esperan después del que va. */
  pendientes(clave: string | null | undefined): number {
    return clave ? (this.colas.get(clave) || []).length : 0;
  }

  /**
   * Solo mientras sube: corta la subida (el servidor no recibió el archivo completo) y deja el chat libre. En un
   * lote también se descartan los que faltaban (los que ya salieron, salieron). Devuelve cuántos no salieron, o
   * 0 si no había nada que cancelar.
   */
  cancelar(clave: string): number {
    const e = this.envios.get(clave);
    if (!e || e.etapa !== "subiendo") return 0;
    const noSalen = 1 + this.pendientes(clave);
    this.cortar(clave);
    this.envios.delete(clave);
    this.colas.delete(clave);
    return noSalen;
  }

  /** Lote detenido en un archivo que falló: descarta los que faltaban (el fallido se quita con `quitar`). */
  descartarResto(clave: string): void {
    const e = this.envios.get(clave);
    if (!e || e.etapa !== "fallo") return;
    this.colas.delete(clave);
    this.envios.delete(clave);
  }

  /** Reintenta con el MISMO id: si el primero sí salió, el servidor responde «repetido» y no envía otro. */
  reintentar(clave: string): void {
    const e = this.envios.get(clave);
    if (!e || e.etapa !== "fallo" || e.reintentable === false) return;
    e.etapa = "subiendo";
    e.progreso = 0;
    e.errorClave = null;
    e.quizaEnviado = false;
    this.lanzar(clave);
  }

  /** Ticket 1693: manda el mismo archivo por una de las salidas que el servidor ofreció (con el mismo id: nada salió). */
  reenviarComo(clave: string, modo: SalidaArchivo): void {
    const e = this.envios.get(clave);
    if (!e || e.etapa !== "fallo" || !e.opciones || !e.opciones.includes(modo)) return;
    e.modo = modo;
    e.opciones = undefined;
    e.etapa = "subiendo";
    e.progreso = 0;
    e.errorClave = null;
    e.quizaEnviado = false;
    this.lanzar(clave);
  }

  /** Quita (u omite, en un lote) un envío que falló; si quedan archivos del lote, sigue con el siguiente. */
  quitar(clave: string): void {
    const e = this.envios.get(clave);
    if (!e || e.etapa !== "fallo") return;
    this.envios.delete(clave);
    this.siguienteDelLote(clave, e);
  }

  /** Lanza el siguiente archivo del lote, si queda alguno. */
  private siguienteDelLote(clave: string, anterior: EnvioAdjunto): boolean {
    const cola = this.colas.get(clave);
    if (!cola || !cola.length) {
      this.colas.delete(clave);
      return false;
    }
    const siguiente = cola.shift() as DatosEnvioAdjunto;
    if (!cola.length) this.colas.delete(clave);
    this.envios.set(clave, {
      ...siguiente,
      etapa: "subiendo",
      progreso: 0,
      errorClave: null,
      quizaEnviado: false,
      indice: (anterior.indice || 1) + 1,
      total: anterior.total,
    });
    this.lanzar(clave);
    return true;
  }

  private cortar(clave: string): void {
    const s = this.subs.get(clave);
    if (s) s.unsubscribe();
    this.subs.delete(clave);
  }

  private lanzar(clave: string): void {
    const e = this.envios.get(clave);
    if (!e) return;
    this.cortar(clave);
    const form = new FormData();
    form.append("clientMessageId", e.clientMessageId);
    form.append("kind", e.voz ? "voice" : e.modo === "documento" ? "document" : e.modo === "enlace" ? "link" : "auto");
    if (e.durationSec && e.durationSec > 0) form.append("durationSec", String(Math.round(e.durationSec)));
    if (e.texto && !e.voz) form.append("text", e.texto);
    // El archivo va al final: así el servidor ya tiene los campos cuando empieza a leerlo.
    form.append("file", e.archivo, e.nombre);

    const sub = this.inbox.enviarAdjunto(e.phoneHash, form, e.lineId).subscribe({
      next: (ev) => {
        const actual = this.envios.get(clave);
        if (!actual) return;
        if (ev.type === HttpEventType.UploadProgress) {
          const total = ev.total || e.archivo.size || 0;
          actual.progreso = total ? Math.min(100, Math.round((100 * ev.loaded) / total)) : actual.progreso;
          if (total && ev.loaded >= total) actual.etapa = "enviando";
        } else if (ev.type === HttpEventType.Response) {
          this.subs.delete(clave);
          this.envios.delete(clave);
          const cuerpo: any = ev.body || {};
          const quedan = this.pendientes(clave);
          this.terminar({ clave, tipo: "listo", aviso: typeof cuerpo.aviso === "string" ? cuerpo.aviso : null, quedan });
          // Lote: sigue el siguiente archivo (el chat ya pidió refrescar con el que salió).
          this.siguienteDelLote(clave, actual);
        }
      },
      error: (err: unknown) => {
        this.subs.delete(clave);
        const actual = this.envios.get(clave);
        if (!actual) return;
        const http = err instanceof HttpErrorResponse ? err : null;
        const cuerpo: any = http && http.error && typeof http.error === "object" ? http.error : {};
        const codigo = String(cuerpo.code || cuerpo.error || "");
        // Salió, pero falló el cobro: no se ofrece reintentar (sería un segundo mensaje real).
        if (SALIO_IGUAL.has(codigo)) {
          this.envios.delete(clave);
          this.terminar({ clave, tipo: "listo", error: err, quedan: this.pendientes(clave) });
          this.toastr.error(this.translate.instant(claveDeErrorChat(err)));
          this.siguienteDelLote(clave, actual);
          return;
        }
        const yaSubio = actual.etapa === "enviando";
        const status = http ? http.status : 0;
        const incierto = yaSubio && (status === 0 || (status >= 500 && !codigo));
        actual.etapa = "fallo";
        actual.quizaEnviado = incierto;
        actual.reintentable = incierto || seArreglaReintentando(err);
        actual.opciones = !incierto && Array.isArray(cuerpo.opciones) ? cuerpo.opciones.filter((o: unknown): o is SalidaArchivo => SALIDAS_ARCHIVO.includes(o as SalidaArchivo)) : undefined;
        actual.errorClave = incierto
          ? "notificaciones.wa2.adjuntos.quizaEnviado"
          : claveDeErrorChat(err, "notificaciones.wa2.adjuntos.errores.generico");
        this.terminar({ clave, tipo: incierto ? "revisar" : "fallo", error: err, quedan: this.pendientes(clave) });
      },
    });
    if (!sub.closed) this.subs.set(clave, sub);
  }

  /**
   * Ubicación o contacto enviados desde el chat (ticket 1677): el chat se refresca igual que con un archivo. Un
   * error (por ejemplo, el chat lo atiende otra persona) se le pasa al chat para que lo pinte.
   */
  avisar(clave: string, tipo: "listo" | "fallo", error?: unknown): void {
    this.eventos$.next({ clave, tipo, ...(error ? { error } : {}) });
  }

  private terminar(ev: EventoEnvioAdjunto): void {
    this.eventos$.next(ev);
    if (ev.clave === this.chatVisible) return;
    // De un lote se avisa una vez: cuando sale el último (o cuando uno se detiene).
    if (ev.tipo === "listo" && ev.quedan) return;
    // Terminó mientras se miraba otro chat (o ninguno): se avisa aparte.
    if (ev.tipo === "listo" && !ev.error) {
      this.toastr.success(this.translate.instant("notificaciones.wa2.adjuntos.enviadoOtroChat"));
    } else if (ev.tipo !== "listo") {
      this.toastr.warning(this.translate.instant("notificaciones.wa2.adjuntos.falloOtroChat"));
    }
  }
}
