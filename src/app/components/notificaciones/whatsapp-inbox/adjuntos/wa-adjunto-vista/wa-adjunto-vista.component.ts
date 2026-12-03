import {
  AfterViewInit,
  Component,
  DoCheck,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from "@angular/core";
import { DomSanitizer, SafeUrl } from "@angular/platform-browser";
import { TranslateService } from "@ngx-translate/core";

import { MediaInfo } from "../../models/whatsapp-thread.model";
import { CacheAdjuntos, EstadoAdjunto } from "../cache-adjuntos";
import { TOPE_AUTOMATICO, duracionLegible, esPdf, pareceDePdf, siguienteVelocidad, tamanoLegible } from "../adjuntos.util";

/** Cuánto vive la dirección del PDF abierto en otra pestaña antes de soltarla. */
const VIDA_PDF_ABIERTO_MS = 120000;

const LOCALE_POR_IDIOMA: Record<string, string> = { es: "es-CO", en: "en-US", pt: "pt-BR", de: "de-DE" };

/**
 * Archivo de un mensaje del chat de WhatsApp (solo presentación, bandeja única):
 *  - foto y sticker: se bajan al quedar a la vista; al tocarlos se abre la galería del chat (`abrirFoto`);
 *  - audio y nota de voz: se bajan al quedar a la vista (hasta 16 MB; con más, un botón con el peso), con la
 *    duración y la velocidad 1x, 1.5x y 2x; si el navegador no lo reproduce (Safari con Ogg), se ofrece descargarlo;
 *  - video: igual, con la portada (primer cuadro) y la duración; se reproduce dentro del chat;
 *  - PDF: miniatura de la primera página, número de páginas, nombre completo, peso, «Abrir» y «Descargar»;
 *  - otro documento: ícono, nombre, tamaño y «Descargar»;
 *  - no disponible: el motivo en palabras.
 * Los archivos se piden por el servicio con la sesión (blob) a través de la caché del chat, que los suelta al
 * cambiar de chat. El único blob que se abre en otra pestaña es el PDF, y solo si sus bytes empiezan como PDF
 * («%PDF-») y con el formato `application/pdf`: así el navegador lo muestra en su visor y nunca como página.
 */
@Component({
  selector: "app-wa-adjunto-vista",
  templateUrl: "./wa-adjunto-vista.component.html",
  styleUrls: ["./wa-adjunto-vista.component.scss"],
})
export class WaAdjuntoVistaComponent implements OnChanges, AfterViewInit, DoCheck, OnDestroy {
  @Input() adjunto: MediaInfo | null = null;
  @Input() cache: CacheAdjuntos | null = null;
  /** Lo envió el comercio (cambia el color de la tarjeta). */
  @Input() saliente = false;

  /** Tocaron una foto o un sticker ya bajados: el chat abre su galería. */
  @Output() abrirFoto = new EventEmitter<MediaInfo>();

  @ViewChild("caja") caja?: ElementRef<HTMLElement>;
  @ViewChild("reproductor") reproductor?: ElementRef<HTMLMediaElement>;

  /** El video se está reproduciendo (o ya se tocó «Reproducir»): se muestran los controles. */
  reproducir = false;
  /** El navegador no pudo mostrar o reproducir el archivo: se ofrece descargarlo. */
  noSeReproduce = false;
  /** Duración del audio o del video (segundos), cuando el navegador la sabe. */
  duracion: number | null = null;
  /** Velocidad del audio o la nota de voz. */
  velocidad = 1;
  /** Páginas del PDF (se saben al dibujar la miniatura). */
  paginas: number | null = null;
  /** No se pudo dibujar la miniatura del PDF: se muestra el ícono. */
  sinMiniatura = false;
  /** «Abrir» no pudo abrir el PDF (el navegador bloqueó la pestaña o el archivo no es un PDF). */
  avisoAbrir: string | null = null;

  private observador: IntersectionObserver | null = null;
  /** Dirección del video con «#t=0.1» (para que Safari pinte el primer cuadro), guardada por archivo. */
  private memoPortada: { cruda: string; url: SafeUrl } | null = null;
  /** «Abrir» se tocó antes de tener el PDF: la pestaña ya está abierta y espera el archivo. */
  private pestanaPendiente: Window | null = null;

  constructor(
    private readonly translate: TranslateService,
    private readonly zona: NgZone,
    private readonly sanitizer: DomSanitizer,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    const cambio = changes["adjunto"];
    if (cambio && !cambio.firstChange) {
      // Cada refresco del chat trae objetos nuevos para el mismo archivo: si es el mismo, no se corta
      // el audio o el video que suena ni se cierra la foto ampliada.
      const previo = cambio.previousValue as MediaInfo | null;
      const actual = this.adjunto;
      if (
        previo &&
        actual &&
        previo.id === actual.id &&
        previo.url === actual.url &&
        previo.disponible === actual.disponible
      ) {
        return;
      }
      this.reproducir = false;
      this.noSeReproduce = false;
      this.duracion = null;
      this.velocidad = 1;
      this.paginas = null;
      this.sinMiniatura = false;
      this.avisoAbrir = null;
      this.memoPortada = null;
      this.cerrarPestanaPendiente();
      this.observar();
    }
  }

  ngAfterViewInit(): void {
    this.observar();
  }

  ngOnDestroy(): void {
    this.dejarDeObservar();
    this.cerrarPestanaPendiente();
  }

  get a(): MediaInfo | null {
    return this.adjunto;
  }

  get estado(): EstadoAdjunto | null {
    return this.cache ? this.cache.estado(this.adjunto) : null;
  }

  get esImagen(): boolean {
    return this.adjunto?.kind === "image" || this.adjunto?.kind === "sticker";
  }

  /** PDF (por el formato o el nombre): miniatura, páginas y «Abrir». */
  get esPdf(): boolean {
    return !!this.adjunto && esPdf(this.adjunto);
  }

  /** Lo que se muestra: foto, audio, video, pdf o documento. */
  get vista(): "imagen" | "audio" | "video" | "pdf" | "documento" {
    const a = this.adjunto;
    if (!a) return "documento";
    if (this.esImagen && !this.soloDescarga && !this.noSeReproduce) return "imagen";
    if (a.kind === "audio") return "audio";
    if (a.kind === "video") return "video";
    if (this.esPdf) return "pdf";
    return "documento";
  }

  /** El archivo ya bajado (para la miniatura del PDF). */
  get blobListo(): Blob | null {
    const e = this.estado;
    return e && e.estado === "listo" ? e.blob : null;
  }

  /** Pesa más de lo que se trae solo: el botón dice cuánto (si se sabe). */
  get pesoPesado(): string {
    const e = this.estado;
    const bytes = (e && e.estado === "pesado" ? e.bytes : null) || this.adjunto?.bytes || null;
    return tamanoLegible(bytes, this.locale);
  }

  get duracionTexto(): string {
    return this.duracion && Number.isFinite(this.duracion) ? duracionLegible(this.duracion) : "";
  }

  /** «1x», «1.5x», «2x» con el separador decimal del idioma. */
  get velocidadTexto(): string {
    try {
      return `${this.velocidad.toLocaleString(this.locale, { maximumFractionDigits: 1 })}x`;
    } catch {
      return `${this.velocidad}x`;
    }
  }

  /** Dirección del video con el primer cuadro como portada (la misma mientras sea el mismo archivo). */
  get portadaVideo(): SafeUrl | null {
    const e = this.estado;
    if (!e || e.estado !== "listo") return null;
    if (!this.memoPortada || this.memoPortada.cruda !== e.cruda) {
      this.memoPortada = { cruda: e.cruda, url: this.sanitizer.bypassSecurityTrustUrl(`${e.cruda}#t=0.1`) };
    }
    return this.memoPortada.url;
  }

  private get locale(): string {
    const idioma = (this.translate.currentLang || "es").slice(0, 2);
    return LOCALE_POR_IDIOMA[idioma] || idioma;
  }

  /** El archivo llegó con un formato que el navegador no muestra: se trata como documento. */
  get soloDescarga(): boolean {
    const e = this.estado;
    return !!e && e.estado === "listo" && e.mime === "application/octet-stream" && this.adjunto?.kind !== "document";
  }

  /** Peso: el que dice el servidor o, si no lo sabe (lo que manda el cliente), el del archivo ya bajado. */
  get tamano(): string {
    const e = this.estado;
    const bytes = this.adjunto?.bytes || (e && e.estado === "listo" ? e.bytes : null);
    return tamanoLegible(bytes, this.locale);
  }

  get nombreArchivo(): string {
    const a = this.adjunto;
    if (!a) return "";
    if (a.filename) return a.filename;
    switch (a.kind) {
      case "image":
      case "sticker":
        return this.translate.instant("notificaciones.wa2.adjuntos.nombreFoto");
      case "audio":
        return this.translate.instant(a.voice ? "notificaciones.wa2.adjuntos.nombreVoz" : "notificaciones.wa2.adjuntos.nombreAudio");
      case "video":
        return this.translate.instant("notificaciones.wa2.adjuntos.nombreVideo");
      default:
        return this.translate.instant("notificaciones.wa2.adjuntos.nombreDocumento");
    }
  }

  /** Nombre con que se guarda en el equipo (con extensión si el servidor no trajo nombre). */
  private get nombreDescarga(): string {
    const a = this.adjunto;
    if (!a) return "archivo";
    if (a.filename) return a.filename;
    const ext: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/gif": "gif",
      "image/webp": "webp",
      "audio/ogg": "ogg",
      "audio/mpeg": "mp3",
      "audio/mp4": "m4a",
      "audio/aac": "aac",
      "audio/amr": "amr",
      "video/mp4": "mp4",
      "video/3gpp": "3gp",
      "application/pdf": "pdf",
    };
    const e = ext[String(a.mime || "").toLowerCase()];
    return e ? `${this.nombreArchivo}.${e}` : this.nombreArchivo;
  }

  get iconoDocumento(): string {
    const m = String(this.adjunto?.mime || "").toLowerCase();
    const n = String(this.adjunto?.filename || "").toLowerCase();
    if (m.includes("pdf") || n.endsWith(".pdf")) return "fa-file-pdf-o";
    if (/sheet|excel/.test(m) || /\.xlsx?$/.test(n)) return "fa-file-excel-o";
    if (/word/.test(m) || /\.docx?$/.test(n)) return "fa-file-word-o";
    if (/presentation|powerpoint/.test(m) || /\.pptx?$/.test(n)) return "fa-file-powerpoint-o";
    if (this.adjunto?.kind === "audio") return "fa-file-audio-o";
    if (this.adjunto?.kind === "video") return "fa-file-video-o";
    if (m.startsWith("image/")) return "fa-file-image-o";
    return "fa-file-o";
  }

  get claveMotivo(): string {
    switch (this.adjunto?.motivo) {
      case "vencido":
        return "notificaciones.wa2.adjuntos.vencido";
      case "compartido":
        return "notificaciones.wa2.adjuntos.compartido";
      default:
        return "notificaciones.wa2.adjuntos.sinArchivo";
    }
  }

  get claveFallo(): string {
    const e = this.estado;
    if (!e || e.estado !== "error") return "";
    if (e.motivo === "vencido") return "notificaciones.wa2.adjuntos.vencido";
    if (e.motivo === "noDisponible") return "notificaciones.wa2.adjuntos.noDisponible";
    if (e.motivo === "muyPesado") return "notificaciones.wa2.adjuntos.muyPesadoBajar";
    return "notificaciones.wa2.adjuntos.errorBajar";
  }

  get puedeReintentarBajar(): boolean {
    const e = this.estado;
    return !!e && e.estado === "error" && e.motivo === "reintentar";
  }

  reintentarBajar(): void {
    if (this.adjunto && this.cache) this.cache.pedir(this.adjunto, true);
  }

  /** Botón con el peso (audio, video o PDF de más de 16 MB): ahora sí se trae. */
  traerPesado(): void {
    if (!this.adjunto || !this.cache) return;
    this.noSeReproduce = false;
    this.cache.pedir(this.adjunto, true);
  }

  /** Portada del video: arranca la reproducción dentro del chat, con los controles del navegador. */
  reproducirVideo(): void {
    this.reproducir = true;
    const v = this.reproductor?.nativeElement;
    if (!v) return;
    v.controls = true;
    const promesa = v.play();
    if (promesa && typeof promesa.catch === "function") promesa.catch(() => undefined);
    setTimeout(() => v.focus());
  }

  /** El navegador ya sabe la duración: se pinta y se aplica la velocidad elegida. */
  alTenerDatos(ev: Event): void {
    const m = ev.target as HTMLMediaElement | null;
    if (!m) return;
    const d = Number(m.duration);
    this.duracion = Number.isFinite(d) && d > 0 ? d : null;
    m.playbackRate = this.velocidad;
  }

  /** 1x → 1.5x → 2x → 1x (audio y nota de voz). */
  cambiarVelocidad(): void {
    this.velocidad = siguienteVelocidad(this.velocidad);
    const m = this.reproductor?.nativeElement;
    if (m) m.playbackRate = this.velocidad;
  }

  alPaginas(n: number): void {
    this.paginas = n > 0 ? n : null;
  }

  alFallarMiniatura(): void {
    this.sinMiniatura = true;
  }

  /**
   * «Abrir» del PDF, en otra pestaña y sin descargarlo. La pestaña se abre en el mismo clic (si se abriera al
   * llegar el archivo, el navegador la bloquearía) y sin acceso a esta página; luego se le pone el PDF.
   */
  abrirPdf(): void {
    const a = this.adjunto;
    if (!a || !this.cache) return;
    this.avisoAbrir = null;
    this.cerrarPestanaPendiente();
    const pestana = window.open("", "_blank");
    if (!pestana) {
      this.avisoAbrir = "notificaciones.wa2.adjuntos.pdf.bloqueada";
      return;
    }
    try {
      pestana.opener = null;
    } catch {
      /* algunos navegadores no lo dejan cambiar */
    }
    const e = this.estado;
    if (e && e.estado === "listo") {
      this.mostrarPdf(pestana, e.blob);
      return;
    }
    this.pestanaPendiente = pestana;
    this.cache.pedir(a, true);
  }

  private async mostrarPdf(pestana: Window, blob: Blob): Promise<void> {
    try {
      const inicio = new Uint8Array(await blob.slice(0, 1100).arrayBuffer());
      if (!pareceDePdf(inicio)) {
        pestana.close();
        this.zona.run(() => (this.avisoAbrir = "notificaciones.wa2.adjuntos.pdf.noEsPdf"));
        return;
      }
      const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      pestana.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), VIDA_PDF_ABIERTO_MS);
    } catch {
      try {
        pestana.close();
      } catch {
        /* ya estaba cerrada */
      }
      this.zona.run(() => (this.avisoAbrir = "notificaciones.wa2.adjuntos.pdf.noAbre"));
    }
  }

  private cerrarPestanaPendiente(): void {
    const p = this.pestanaPendiente;
    this.pestanaPendiente = null;
    if (p) {
      try {
        p.close();
      } catch {
        /* ya estaba cerrada */
      }
    }
  }

  /** «Descargar»: baja el archivo si hace falta y lo guarda con su nombre. */
  descargar(): void {
    const a = this.adjunto;
    if (!a || !this.cache) return;
    if (this.cache.guardarComo(a, this.nombreDescarga)) return;
    this.pendienteGuardar = true;
    this.cache.pedir(a, true);
  }
  /** Se pidió «Descargar» antes de tener el archivo: se guarda en cuanto llega. */
  private pendienteGuardar = false;

  /** Se revisa en cada vuelta: si la descarga pedida ya llegó, se guarda (o se abre el PDF en su pestaña). */
  ngDoCheck(): void {
    if (this.pestanaPendiente && this.adjunto && this.cache) {
      const e = this.estado;
      if (e && e.estado !== "cargando") {
        const pestana = this.pestanaPendiente;
        this.pestanaPendiente = null;
        if (e.estado === "listo") this.mostrarPdf(pestana, e.blob);
        else {
          try {
            pestana.close();
          } catch {
            /* ya estaba cerrada */
          }
        }
      }
    }
    if (!this.pendienteGuardar || !this.adjunto || !this.cache) return;
    const e = this.estado;
    if (!e || e.estado === "cargando") return;
    this.pendienteGuardar = false;
    if (e.estado === "listo") this.cache.guardarComo(this.adjunto, this.nombreDescarga);
  }

  alFallarReproduccion(): void {
    this.noSeReproduce = true;
  }

  /** Foto o sticker ya bajados: la galería del chat la muestra en grande. */
  ampliar(): void {
    if (!this.esImagen || this.estado?.estado !== "listo" || this.soloDescarga || !this.adjunto) return;
    this.abrirFoto.emit(this.adjunto);
  }

  /** Tope con que se pide solo: fotos sin tope (como antes); audio, video y PDF hasta 16 MB. */
  private get topeAutomatico(): number | undefined {
    return this.esImagen ? undefined : TOPE_AUTOMATICO;
  }

  /** ¿Este archivo se trae solo al quedar a la vista? Fotos, stickers, audios, videos y PDF. */
  private get seTraeSolo(): boolean {
    const a = this.adjunto;
    if (!a) return false;
    return a.kind === "image" || a.kind === "sticker" || a.kind === "audio" || a.kind === "video" || esPdf(a);
  }

  /** Se bajan al quedar a la vista (no todos al abrir el chat). */
  private observar(): void {
    this.dejarDeObservar();
    const a = this.adjunto;
    if (!a || !a.disponible || !this.cache || !this.seTraeSolo) return;
    const tope = this.topeAutomatico;
    const el = this.caja?.nativeElement;
    if (!el || typeof IntersectionObserver === "undefined") {
      this.cache.pedir(a, false, tope);
      return;
    }
    this.observador = new IntersectionObserver(
      (entradas) => {
        if (!entradas.some((e) => e.isIntersecting)) return;
        // Dentro de Angular: así la respuesta de la descarga repinta la burbuja.
        this.zona.run(() => {
          this.dejarDeObservar();
          if (this.adjunto && this.cache) this.cache.pedir(this.adjunto, false, this.topeAutomatico);
        });
      },
      { rootMargin: "200px" },
    );
    this.observador.observe(el);
  }

  private dejarDeObservar(): void {
    if (this.observador) this.observador.disconnect();
    this.observador = null;
  }
}
