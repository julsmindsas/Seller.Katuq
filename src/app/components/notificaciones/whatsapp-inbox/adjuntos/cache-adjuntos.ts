import { HttpErrorResponse, HttpEventType } from "@angular/common/http";
import { DomSanitizer, SafeUrl } from "@angular/platform-browser";
import { Subscription } from "rxjs";

import { MediaInfo } from "../models/whatsapp-thread.model";
import { WhatsappInboxService } from "../whatsapp-inbox.service";
import { esRutaDeMedia, mimeSeguro } from "./adjuntos.util";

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
  private generacion = 0;

  constructor(private readonly inbox: WhatsappInboxService, private readonly sanitizer: DomSanitizer) {}

  estado(a: MediaInfo | null | undefined): EstadoAdjunto | null {
    return a ? this.mapa.get(a.url) || null : null;
  }

  /**
   * Pide el archivo si no está, no va en camino o falló con algo que se puede reintentar (`forzar`, que también
   * trae uno que quedó «pesado»). Con `tope` (bytes), lo que pese más se corta en cuanto se sabe (por la cabecera
   * o por lo que va llegando) y queda «pesado», para traerlo solo si el asesor lo pide.
   */
  pedir(a: MediaInfo, forzar = false, tope?: number): void {
    if (!a || !a.disponible || !esRutaDeMedia(a.url)) return;
    const previo = this.mapa.get(a.url);
    if (previo && !(forzar && (previo.estado === "error" || previo.estado === "pesado"))) return;
    const generacion = this.generacion;
    if (tope && !forzar && a.bytes && a.bytes > tope) {
      this.mapa.set(a.url, { estado: "pesado", bytes: a.bytes });
      return;
    }
    this.mapa.set(a.url, { estado: "cargando" });
    const listo = (blob: Blob | null) => {
      this.enCurso.delete(a.url);
      if (generacion !== this.generacion) return;
      if (!(blob instanceof Blob) || blob.size === 0) {
        this.mapa.set(a.url, { estado: "error", motivo: "reintentar" });
        return;
      }
      const mime = a.kind === "document" ? "application/octet-stream" : mimeSeguro(a.kind, blob.type, a.mime);
      const propio = new Blob([blob], { type: mime });
      const cruda = URL.createObjectURL(propio);
      this.mapa.set(a.url, { estado: "listo", cruda, mime, bytes: blob.size, blob: propio, url: this.sanitizer.bypassSecurityTrustUrl(cruda) });
    };
    if (tope && !forzar) {
      const sub = this.inbox.descargarAdjuntoConAvance(a.url).subscribe({
        next: (ev) => {
          if (ev.type === HttpEventType.DownloadProgress) {
            const total = Number(ev.total) || 0;
            if (total > tope || ev.loaded > tope) {
              // Pesa más del tope: se corta la bajada y se ofrece traerlo con un botón.
              this.enCurso.get(a.url)?.unsubscribe();
              this.enCurso.delete(a.url);
              if (generacion === this.generacion) this.mapa.set(a.url, { estado: "pesado", bytes: total || null });
            }
          } else if (ev.type === HttpEventType.Response) {
            listo(ev.body);
          }
        },
        error: (err) => {
          this.enCurso.delete(a.url);
          if (generacion !== this.generacion) return;
          this.mapa.set(a.url, { estado: "error", motivo: motivoDeFallo(err) });
        },
      });
      if (!sub.closed && this.mapa.get(a.url)?.estado === "cargando") this.enCurso.set(a.url, sub);
      else if (!sub.closed) sub.unsubscribe();
      return;
    }
    const sub = this.inbox.descargarAdjunto(a.url).subscribe({
      next: (blob) => listo(blob),
      error: (err) => {
        this.enCurso.delete(a.url);
        if (generacion !== this.generacion) return;
        this.mapa.set(a.url, { estado: "error", motivo: motivoDeFallo(err) });
      },
    });
    if (!sub.closed) this.enCurso.set(a.url, sub);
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
    this.enCurso.forEach((s) => s.unsubscribe());
    this.enCurso.clear();
    this.mapa.forEach((e) => {
      if (e.estado === "listo") URL.revokeObjectURL(e.cruda);
    });
    this.mapa.clear();
  }
}
