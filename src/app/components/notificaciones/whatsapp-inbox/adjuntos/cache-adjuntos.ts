import { HttpErrorResponse, HttpEventType } from "@angular/common/http";
import { DomSanitizer, SafeUrl } from "@angular/platform-browser";
import { Subscription } from "rxjs";

import { MediaInfo } from "../models/whatsapp-thread.model";
import { WhatsappInboxService } from "../whatsapp-inbox.service";
import { esRutaDeMedia, mimeSeguro } from "./adjuntos.util";
import { FilaDescargas, MAX_REINTENTOS_OCUPADO, esRespuestaOcupado, esperaReintento } from "./fila-descargas";

/**
 * Por qué no se pudo bajar un archivo: 410 ya venció, 404 no está disponible, 413 es más pesado de lo que Katuq
 * puede abrir (se mira en el celular; reintentar no lo arregla), lo demás se puede reintentar.
 */
export type MotivoFalloAdjunto = "vencido" | "noDisponible" | "muyPesado" | "reintentar";

export type EstadoAdjunto =
  | { estado: "cargando" }
  | { estado: "listo"; url: SafeUrl; cruda: string; mime: string; bytes: number; blob: Blob }
  | { estado: "error"; motivo: MotivoFalloAdjunto }
  /** Pesa más del tope con que se pidió solo (video, audio, PDF): se trae con un botón. `bytes` si se supo. */
  | { estado: "pesado"; bytes: number | null };

export function motivoDeFallo(err: unknown): MotivoFalloAdjunto {
  const status = err instanceof HttpErrorResponse ? err.status : Number((err as any)?.status);
  if (status === 410) return "vencido";
  if (status === 413) return "muyPesado";
  if (status === 404 || status === 403 || status === 422) return "noDisponible";
  return "reintentar";
}

/** ¿El servidor no tenía cupo (503 MEDIA_OCUPADO)? El cuerpo del error llega como Blob porque se pidió un archivo. */
async function esOcupado(err: unknown): Promise<boolean> {
  const status = err instanceof HttpErrorResponse ? err.status : Number((err as any)?.status);
  if (status !== 503) return false;
  let codigo: string | null = null;
  try {
    const cuerpo = err instanceof HttpErrorResponse ? err.error : null;
    const texto = cuerpo instanceof Blob ? await cuerpo.text() : typeof cuerpo === "string" ? cuerpo : null;
    const datos = texto ? JSON.parse(texto) : cuerpo;
    codigo = datos && typeof datos.error === "string" ? datos.error : null;
  } catch {
    codigo = null;
  }
  return esRespuestaOcupado(status, codigo);
}

/**
 * Archivos ya bajados del chat abierto (ruta del archivo → dirección `blob:` local). La crea y la suelta el
 * detalle del chat: al cambiar de chat o al salir, `soltar()` revoca todas las direcciones y sube la
 * generación, así una descarga que llegue tarde (del chat anterior) se descarta y se libera.
 *
 * Solo se marca como segura la dirección que acaba de crear este navegador con el archivo que entregó nuestro
 * servidor, y el `Blob` se crea con un formato de la lista blanca (si no, `application/octet-stream`, que solo
 * se descarga). Angular 14 no deja pasar `blob:` en `[src]` sin marcarla.
 */
export class CacheAdjuntos {
  private readonly mapa = new Map<string, EstadoAdjunto>();
  private readonly enCurso = new Map<string, Subscription>();
  /** Descargas automáticas, de a una por pestaña (el servidor tiene pocos cupos por empresa). */
  private readonly fila = new FilaDescargas(1);
  /** Reintentos programados de descargas automáticas que encontraron el servidor ocupado. */
  private readonly reintentos = new Map<string, ReturnType<typeof setTimeout>>();
  private generacion = 0;

  constructor(private readonly inbox: WhatsappInboxService, private readonly sanitizer: DomSanitizer) {}

  estado(a: MediaInfo | null | undefined): EstadoAdjunto | null {
    return a ? this.mapa.get(a.url) || null : null;
  }

  /**
   * Pide el archivo si no está, no va en camino o falló con algo que se puede reintentar (`forzar`, que también
   * trae uno que quedó «pesado»). Con `tope` (bytes), lo que pese más se corta en cuanto se sabe (por la cabecera
   * o por lo que va llegando) y queda «pesado», para traerlo solo si el asesor lo pide.
   *
   * Sin `forzar` es una descarga automática (el archivo quedó a la vista): va en la fila, de a una por pestaña, y
   * si el servidor está ocupado (503 MEDIA_OCUPADO) se reintenta sola con espera creciente. Con `forzar` la pidió
   * el asesor con un clic: sale enseguida, y si estaba esperando en la fila o un reintento, se saca de ahí.
   */
  pedir(a: MediaInfo, forzar = false, tope?: number): void {
    if (!a || !a.disponible || !esRutaDeMedia(a.url)) return;
    const clave = a.url;
    const previo = this.mapa.get(clave);
    if (!previo) {
      if (forzar) {
        // Clic del asesor: si esperaba turno en la fila, sale de ahí y se trae ya.
        this.fila.sacar(clave);
        this.mapa.set(clave, { estado: "cargando" });
        this.iniciar(a, true, undefined, 0);
        return;
      }
      if (tope && a.bytes && a.bytes > tope) {
        this.mapa.set(clave, { estado: "pesado", bytes: a.bytes });
        return;
      }
      // Mientras espera turno no tiene estado: la burbuja sigue con su botón (Reproducir, Abrir) para saltarse la fila.
      const generacion = this.generacion;
      this.fila.encolar(clave, () => {
        if (generacion !== this.generacion || this.mapa.has(clave)) {
          this.fila.terminar(clave);
          return;
        }
        this.mapa.set(clave, { estado: "cargando" });
        this.iniciar(a, false, tope, 0);
      });
      return;
    }
    if (forzar && previo.estado === "cargando" && this.cancelarReintento(clave)) {
      // Esperaba un reintento porque el servidor estaba ocupado: el clic lo trae ya.
      this.iniciar(a, true, undefined, 0);
      return;
    }
    if (!(forzar && (previo.estado === "error" || previo.estado === "pesado"))) return;
    this.mapa.set(clave, { estado: "cargando" });
    this.iniciar(a, true, undefined, 0);
  }

  /** Cuántas descargas automáticas esperan turno (para pruebas y diagnóstico). */
  get enFila(): number {
    return this.fila.pendientes;
  }

  private iniciar(a: MediaInfo, manual: boolean, tope: number | undefined, intento: number): void {
    const clave = a.url;
    const generacion = this.generacion;
    // Suelta el lugar en la fila (solo las automáticas lo ocupan) si sigue siendo el mismo chat.
    const soltarLugar = () => {
      if (!manual && generacion === this.generacion) this.fila.terminar(clave);
    };
    const listo = (blob: Blob | null) => {
      this.enCurso.delete(clave);
      soltarLugar();
      if (generacion !== this.generacion) return;
      if (!(blob instanceof Blob) || blob.size === 0) {
        this.mapa.set(clave, { estado: "error", motivo: "reintentar" });
        return;
      }
      const mime = a.kind === "document" ? "application/octet-stream" : mimeSeguro(a.kind, blob.type, a.mime);
      const propio = new Blob([blob], { type: mime });
      const cruda = URL.createObjectURL(propio);
      this.mapa.set(clave, { estado: "listo", cruda, mime, bytes: blob.size, blob: propio, url: this.sanitizer.bypassSecurityTrustUrl(cruda) });
    };
    const fallo = (err: unknown) => {
      this.enCurso.delete(clave);
      if (generacion !== this.generacion) return;
      if (manual) {
        this.mapa.set(clave, { estado: "error", motivo: motivoDeFallo(err) });
        return;
      }
      void esOcupado(err).then((ocupado) => {
        if (generacion !== this.generacion) return;
        if (this.mapa.get(clave)?.estado !== "cargando") {
          soltarLugar();
          return;
        }
        if (ocupado && intento < MAX_REINTENTOS_OCUPADO) {
          // Servidor ocupado: se espera y se reintenta sin soltar el lugar (así esta pestaña no le suma carga).
          const t = setTimeout(() => {
            this.reintentos.delete(clave);
            if (generacion === this.generacion) this.iniciar(a, false, tope, intento + 1);
          }, esperaReintento(intento + 1));
          this.reintentos.set(clave, t);
          return;
        }
        soltarLugar();
        if (!ocupado) {
          this.mapa.set(clave, { estado: "error", motivo: motivoDeFallo(err) });
        } else if (a.kind === "image" || a.kind === "sticker") {
          // Siguió ocupado: la foto queda con «Reintentar» (no tiene otro botón).
          this.mapa.set(clave, { estado: "error", motivo: "reintentar" });
        } else {
          // Siguió ocupado: audio, video y PDF vuelven a su botón, sin aviso de error.
          this.mapa.delete(clave);
        }
      });
    };
    if (tope && !manual) {
      const sub = this.inbox.descargarAdjuntoConAvance(clave).subscribe({
        next: (ev) => {
          if (ev.type === HttpEventType.DownloadProgress) {
            const total = Number(ev.total) || 0;
            if (total > tope || ev.loaded > tope) {
              // Pesa más del tope: se corta la bajada y se ofrece traerlo con un botón.
              this.enCurso.get(clave)?.unsubscribe();
              this.enCurso.delete(clave);
              soltarLugar();
              if (generacion === this.generacion) this.mapa.set(clave, { estado: "pesado", bytes: total || null });
            }
          } else if (ev.type === HttpEventType.Response) {
            listo(ev.body);
          }
        },
        error: fallo,
      });
      if (!sub.closed && this.mapa.get(clave)?.estado === "cargando") this.enCurso.set(clave, sub);
      else if (!sub.closed) sub.unsubscribe();
      return;
    }
    const sub = this.inbox.descargarAdjunto(clave).subscribe({ next: (blob) => listo(blob), error: fallo });
    if (!sub.closed) this.enCurso.set(clave, sub);
  }

  /** Corta la espera de un reintento (el asesor lo pidió con un clic) y suelta su lugar en la fila. */
  private cancelarReintento(clave: string): boolean {
    const t = this.reintentos.get(clave);
    if (t === undefined) return false;
    clearTimeout(t);
    this.reintentos.delete(clave);
    this.fila.terminar(clave);
    return true;
  }

  /** Guarda el archivo ya bajado con su nombre (sin abrir pestañas con el blob). */
  guardarComo(a: MediaInfo, nombre: string): boolean {
    const e = this.mapa.get(a.url);
    if (!e || e.estado !== "listo") return false;
    const enlace = document.createElement("a");
    enlace.href = e.cruda;
    enlace.download = nombre || "archivo";
    enlace.rel = "noopener";
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    return true;
  }

  /** Suelta todo (al cambiar de chat o al salir): revoca las direcciones y corta las descargas en camino. */
  soltar(): void {
    this.generacion += 1;
    this.fila.vaciar();
    this.reintentos.forEach((t) => clearTimeout(t));
    this.reintentos.clear();
    this.enCurso.forEach((s) => s.unsubscribe());
    this.enCurso.clear();
    this.mapa.forEach((e) => {
      if (e.estado === "listo") URL.revokeObjectURL(e.cruda);
    });
    this.mapa.clear();
  }
}
