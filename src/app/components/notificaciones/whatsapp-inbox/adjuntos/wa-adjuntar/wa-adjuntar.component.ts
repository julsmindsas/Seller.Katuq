import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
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

import { MediaKind } from "../../models/whatsapp-thread.model";
import {
  ACCEPT_POR_OPCION,
  ACCEPT_WHATSAPP,
  MAX_ARCHIVOS,
  MAX_CAPTION,
  OpcionArchivo,
  duracionLegible,
  esPdf,
  indicePie,
  nuevoClientMessageId,
  revisarArchivo,
  SalidaArchivo,
  tamanoLegible,
} from "../adjuntos.util";
import { DatosEnvioAdjunto, EnvioAdjunto, EnvioAdjuntoService } from "../envio-adjunto.service";
import { ModoFicha } from "../wa-ubicacion-contacto/wa-ubicacion-contacto.component";
import { FalloGrabacion, FormatoVoz, GrabadorVoz, formatoDeVoz } from "../grabador-voz";

/** Por qué no se pudo grabar → texto para el comercio. */
const CLAVE_FALLO_VOZ: Record<FalloGrabacion, string> = {
  permiso: "notificaciones.wa2.adjuntos.voz.permiso",
  sinMicrofono: "notificaciones.wa2.adjuntos.voz.sinMicrofono",
  noSoportado: "notificaciones.wa2.adjuntos.voz.noSoportado",
  error: "notificaciones.wa2.adjuntos.voz.error",
};

const LOCALE_POR_IDIOMA: Record<string, string> = { es: "es-CO", en: "en-US", pt: "pt-BR", de: "de-DE" };

/** Opciones del menú del clip (las de WhatsApp que la API deja enviar). */
export type OpcionMenu = OpcionArchivo | "ubicacion" | "contacto";

interface ItemMenu {
  opcion: OpcionMenu;
  icono: string;
  clave: string;
}

/** Orden e íconos del menú, como en WhatsApp. Encuesta y evento no van: la API de Meta no deja enviarlos. */
const MENU: ReadonlyArray<ItemMenu> = [
  { opcion: "documento", icono: "fa-file-text-o", clave: "notificaciones.wa2.envio.menu.documento" },
  { opcion: "fotosVideos", icono: "fa-picture-o", clave: "notificaciones.wa2.envio.menu.fotosVideos" },
  { opcion: "camara", icono: "fa-camera", clave: "notificaciones.wa2.envio.menu.camara" },
  { opcion: "audio", icono: "fa-headphones", clave: "notificaciones.wa2.envio.menu.audio" },
  { opcion: "ubicacion", icono: "fa-map-marker", clave: "notificaciones.wa2.envio.menu.ubicacion" },
  { opcion: "contacto", icono: "fa-address-card-o", clave: "notificaciones.wa2.envio.menu.contacto" },
];

let siguienteId = 0;

/** Archivo elegido (o nota grabada) antes de enviar. */
interface Elegido {
  /** Para la lista (trackBy). */
  id: number;
  archivo: Blob;
  nombre: string;
  kind: MediaKind;
  voz: boolean;
  segundos: number | null;
  /** Dirección local de la vista previa (foto, audio o nota); se revoca al quitar o enviar. */
  cruda: string | null;
  vista: SafeUrl | null;
  /** La nota se grabó en un formato que el teléfono verá como archivo de audio. */
  comoArchivo: boolean;
  /** Es un PDF: la vista previa dibuja la primera página. */
  pdf: boolean;
  /** Ticket 1693: sale como `enlace` de descarga (vence) o como `documento` (video); sin valor, como archivo. */
  modo?: SalidaArchivo;
  /** Ticket 1693: salidas entre las que se puede cambiar (un video de más de 16 MB). */
  opciones?: SalidaArchivo[];
}

export interface EstadoAdjuntar {
  /** Hay un archivo o una nota listos para enviar con el botón Enviar. */
  conArchivo: boolean;
  /** Es una nota de voz (el cuadro de texto se deshabilita). */
  voz: boolean;
  /** Se está grabando (el botón Enviar espera). */
  grabando: boolean;
}

type EstadoGrabacion = "inactivo" | "pidiendo" | "grabando";

/**
 * Adjuntar en el chat de WhatsApp (bandeja única): clip con menú, micrófono, vista previa y avance del envío.
 *
 *  - Clip con menú (ticket 1677): Documento, Fotos y videos, Cámara, Audio, Ubicación y Contacto. Cada opción
 *    abre el selector con los tipos que WhatsApp acepta para ella; la cámara usa la del celular (`capture`) o la
 *    del computador (ventana con vista previa). Ubicación y contacto se envían desde su propia ventana.
 *  - Hasta 10 archivos a la vez (clip, arrastrar o pegar), revisados uno por uno (tipo y tamaño) al elegirlos.
 *    Bandeja con la vista previa de cada uno y «Quitar»; el texto va con el primero que lo admite.
 *  - Envío en dos etapas por archivo («Subiendo X %», que se cancela; «Enviando a WhatsApp…», que no), uno por
 *    uno con «2 de 4», y reintento con el mismo id. El envío vive en `EnvioAdjuntoService`: cambiar de chat no
 *    lo corta.
 *  - Nota de voz: pidiendo permiso, grabando (tiempo y nivel) y lista para escuchar, descartar o enviar. Corta
 *    sola a las 2:30.
 *  - Con el chat en solo lectura o la ventana de 24 h cerrada no hace nada y lo dice.
 */
@Component({
  selector: "app-wa-adjuntar",
  templateUrl: "./wa-adjuntar.component.html",
  styleUrls: ["./wa-adjuntar.component.scss"],
})
export class WaAdjuntarComponent implements OnChanges, OnDestroy {
  /** Clave del chat (`claveChat`): un envío por chat. */
  @Input() clave = "";
  @Input() phoneHash: string | null = null;
  @Input() lineId: string | null = null;
  /** Chat de otra persona o enviando un texto: no se adjunta. */
  @Input() bloqueado = false;
  /** El servidor dice que pasaron las 24 h: sin plantilla no se puede enviar nada. */
  @Input() ventanaCerrada = false;

  @Output() estadoCambio = new EventEmitter<EstadoAdjuntar>();

  @ViewChild("selector") selector?: ElementRef<HTMLInputElement>;
  @ViewChild("botonClip") botonClip?: ElementRef<HTMLButtonElement>;
  @ViewChild("menu") menu?: ElementRef<HTMLElement>;

  readonly formatoVoz: FormatoVoz | null = formatoDeVoz();
  readonly menuItems = MENU;
  readonly maxArchivos = MAX_ARCHIVOS;

  /** Tipos del selector según la opción del menú (al abrirlo). */
  accept = ACCEPT_WHATSAPP;
  /** Cámara del celular: el selector abre la cámara del teléfono. */
  captura: string | null = null;

  /** Archivos elegidos (o la nota grabada, sola) antes de enviar. */
  elegidos: Elegido[] = [];
  menuAbierto = false;
  /** Cámara del computador abierta. */
  camaraAbierta = false;
  /** Ventana de ubicación o contacto abierta. */
  ficha: ModoFicha | null = null;
  /** Aviso local (tamaño, tipo, micrófono…): clave de traducción. */
  aviso: { clave: string; params?: Record<string, unknown> } | null = null;

  estadoGrabacion: EstadoGrabacion = "inactivo";
  private grabador: GrabadorVoz | null = null;

  constructor(
    readonly envios: EnvioAdjuntoService,
    private readonly sanitizer: DomSanitizer,
    private readonly translate: TranslateService,
    private readonly zona: NgZone,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    // Otro chat: lo elegido o grabado era para el anterior y se descarta (un envío en camino sigue en el servicio).
    if (changes["clave"] && !changes["clave"].firstChange) {
      this.cancelarGrabacion();
      this.quitar();
      this.aviso = null;
      this.menuAbierto = false;
      this.camaraAbierta = false;
      this.ficha = null;
    }
  }

  ngOnDestroy(): void {
    this.cancelarGrabacion();
    this.soltarVista();
  }

  /** Envío en curso o fallido de este chat. */
  get envio(): EnvioAdjunto | null {
    return this.envios.de(this.clave);
  }

  /** Archivos del lote que esperan después del que va. */
  get pendientesLote(): number {
    return this.envios.pendientes(this.clave);
  }

  /** La nota de voz lista (va sola). */
  get voz(): Elegido | null {
    return this.elegidos.length === 1 && this.elegidos[0].voz ? this.elegidos[0] : null;
  }

  /** Archivos elegidos (sin la nota de voz). */
  get archivos(): Elegido[] {
    return this.voz ? [] : this.elegidos;
  }

  /** El archivo que lleva el texto escrito (-1: ninguno lo admite, son audios). */
  get indiceTexto(): number {
    return indicePie(this.archivos.map((e) => e.kind));
  }

  trackElegido(_: number, e: Elegido): number {
    return e.id;
  }

  tamanoDe(e: Elegido): string {
    return tamanoLegible(e.archivo.size, this.locale);
  }

  iconoDe(e: Elegido): string {
    if (e.kind === "video") return "fa-film";
    if (e.kind === "audio") return "fa-music";
    if (e.pdf) return "fa-file-pdf-o";
    return "fa-file-o";
  }

  get grabando(): boolean {
    return this.estadoGrabacion === "grabando";
  }

  /** Clip y micrófono: no con el chat bloqueado, la ventana cerrada, un envío en curso o una grabación. */
  get puedeAdjuntar(): boolean {
    return !!this.phoneHash && !this.bloqueado && !this.ventanaCerrada && !this.envio && this.estadoGrabacion === "inactivo";
  }

  get segundosGrabados(): string {
    return duracionLegible(this.grabador?.segundos || 0);
  }

  get nivelGrabacion(): number {
    return Math.round((this.grabador?.nivel || 0) * 100);
  }

  get duracionElegida(): string {
    return this.voz?.segundos ? duracionLegible(this.voz.segundos) : "";
  }

  private get locale(): string {
    const idioma = (this.translate.currentLang || "es").slice(0, 2);
    return LOCALE_POR_IDIOMA[idioma] || idioma;
  }

  // ─── Menú del clip ──────────────────────────────────────────────────

  alternarMenu(): void {
    if (!this.puedeAdjuntar) {
      this.avisarBloqueo();
      return;
    }
    if (this.menuAbierto) {
      this.cerrarMenu(true);
      return;
    }
    this.menuAbierto = true;
    setTimeout(() => this.enfocarItem(0));
  }

  cerrarMenu(devolverFoco: boolean): void {
    if (!this.menuAbierto) return;
    this.menuAbierto = false;
    if (devolverFoco) setTimeout(() => this.botonClip?.nativeElement.focus());
  }

  private itemsMenu(): HTMLElement[] {
    return Array.from(this.menu?.nativeElement.querySelectorAll<HTMLElement>("[role=menuitem]") || []);
  }

  private enfocarItem(i: number): void {
    const items = this.itemsMenu();
    if (!items.length) return;
    items[(i + items.length) % items.length].focus();
  }

  /** Teclado del menú: flechas, Inicio, Fin, Esc y Tab (cierra). */
  alTeclaMenu(ev: KeyboardEvent): void {
    const items = this.itemsMenu();
    const i = items.indexOf(document.activeElement as HTMLElement);
    switch (ev.key) {
      case "ArrowDown":
        ev.preventDefault();
        this.enfocarItem(i + 1);
        break;
      case "ArrowUp":
        ev.preventDefault();
        this.enfocarItem(i - 1);
        break;
      case "Home":
        ev.preventDefault();
        this.enfocarItem(0);
        break;
      case "End":
        ev.preventDefault();
        this.enfocarItem(items.length - 1);
        break;
      case "Escape":
        ev.preventDefault();
        ev.stopPropagation();
        this.cerrarMenu(true);
        break;
      case "Tab":
        this.cerrarMenu(false);
        break;
    }
  }

  /** Clic fuera del menú: se cierra. */
  @HostListener("document:mousedown", ["$event"])
  alClicFuera(ev: MouseEvent): void {
    if (!this.menuAbierto) return;
    const destino = ev.target as Node | null;
    if (destino && (this.menu?.nativeElement.contains(destino) || this.botonClip?.nativeElement.contains(destino))) return;
    this.cerrarMenu(false);
  }

  elegirOpcion(opcion: OpcionMenu): void {
    this.cerrarMenu(false);
    if (!this.puedeAdjuntar) {
      this.avisarBloqueo();
      return;
    }
    if (opcion === "ubicacion" || opcion === "contacto") {
      this.aviso = null;
      this.ficha = opcion;
      return;
    }
    if (opcion === "camara" && !this.esCelular()) {
      // Computador: ventana con la cámara (vista previa y disparo).
      this.aviso = null;
      this.camaraAbierta = true;
      return;
    }
    this.abrirSelector(opcion);
  }

  /** Celular o tableta (pantalla táctil sin puntero fino): la cámara es la del teléfono. */
  private esCelular(): boolean {
    try {
      return window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(pointer: fine)").matches;
    } catch {
      return false;
    }
  }

  // ─── Elegir archivos ─────────────────────────────────────────────────

  abrirSelector(opcion: OpcionArchivo = "fotosVideos"): void {
    if (!this.puedeAdjuntar) {
      this.avisarBloqueo();
      return;
    }
    const input = this.selector?.nativeElement;
    if (!input) return;
    this.accept = ACCEPT_POR_OPCION[opcion] || ACCEPT_WHATSAPP;
    this.captura = opcion === "camara" ? "environment" : null;
    // Se pone en el elemento antes del clic (Angular pintaría los atributos después).
    input.accept = this.accept;
    if (this.captura) input.setAttribute("capture", this.captura);
    else input.removeAttribute("capture");
    input.multiple = opcion !== "camara";
    input.click();
  }

  alElegir(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const lista = input.files ? Array.from(input.files) : [];
    input.value = "";
    if (lista.length) this.tomarArchivos(lista);
  }

  /** Foto de la cámara del computador. */
  alTomarFoto(foto: File): void {
    this.camaraAbierta = false;
    this.tomarArchivos([foto]);
    setTimeout(() => this.botonClip?.nativeElement.focus());
  }

  cerrarCamara(): void {
    this.camaraAbierta = false;
    setTimeout(() => this.botonClip?.nativeElement.focus());
  }

  cerrarFicha(): void {
    this.ficha = null;
    setTimeout(() => this.botonClip?.nativeElement.focus());
  }

  /** Archivo del clip, pegado o arrastrado (uno). true si quedó listo. */
  tomarArchivo(archivo: File | null | undefined): boolean {
    return archivo ? this.tomarArchivos([archivo]) > 0 : false;
  }

  /**
   * Archivos del clip, la cámara, pegados o arrastrados: misma revisión para todas las vías. Se suman a los que
   * ya estaban (una nota de voz lista se descarta) hasta 10. Devuelve cuántos quedaron agregados.
   */
  tomarArchivos(lista: ReadonlyArray<File | null | undefined>): number {
    const archivos = lista.filter((a): a is File => !!a);
    if (!archivos.length) return 0;
    if (!this.puedeAdjuntar) {
      this.avisarBloqueo();
      return 0;
    }
    if (this.voz) this.quitar();
    let agregados = 0;
    let rechazo: { clave: string; params?: Record<string, unknown>; nombre: string } | null = null;
    let sobran = 0;
    for (const archivo of archivos) {
      const revision = revisarArchivo(archivo);
      if ("clave" in revision) {
        // ZIP, RAR, .md, .doc viejo, HEIC, .mov o muy pesado: se avisa al elegirlo.
        rechazo = { clave: revision.clave, params: revision.params, nombre: archivo.name || "" };
        continue;
      }
      const r = revision;
      if (this.elegidos.length >= MAX_ARCHIVOS) {
        sobran += 1;
        continue;
      }
      const vistaLocal = r.kind === "image" || r.kind === "video";
      const cruda = vistaLocal ? URL.createObjectURL(archivo) : null;
      this.elegidos = [
        ...this.elegidos,
        {
          id: ++siguienteId,
          archivo,
          nombre: archivo.name || this.translate.instant("notificaciones.wa2.adjuntos.nombreDocumento"),
          kind: r.kind,
          voz: false,
          segundos: null,
          cruda,
          vista: cruda ? this.sanitizer.bypassSecurityTrustUrl(cruda) : null,
          comoArchivo: false,
          pdf: esPdf({ kind: r.kind, mime: archivo.type, filename: archivo.name }),
          ...(r.modo ? { modo: r.modo } : {}),
          ...(r.opciones ? { opciones: r.opciones } : {}),
        },
      ];
      agregados += 1;
    }
    if (sobran) {
      this.aviso = { clave: "notificaciones.wa2.envio.archivos.tope", params: { n: MAX_ARCHIVOS } };
    } else if (rechazo) {
      this.aviso =
        archivos.length > 1
          ? {
              clave: "notificaciones.wa2.envio.archivos.noAgregado",
              params: { nombre: rechazo.nombre, motivo: this.translate.instant(rechazo.clave, rechazo.params) },
            }
          : { clave: rechazo.clave, params: rechazo.params };
    } else {
      this.aviso = null;
    }
    if (agregados) this.emitir();
    return agregados;
  }

  /** Ticket 1693: cambia entre mandar el video como documento o como enlace. */
  alternarModo(e: Elegido): void {
    if (!e.opciones || e.opciones.length < 2) return;
    const nuevo: SalidaArchivo = e.modo === "enlace" ? "documento" : "enlace";
    this.elegidos = this.elegidos.map((x) => (x === e ? { ...x, modo: nuevo } : x));
  }

  /** Quita un archivo de la bandeja. */
  quitarUno(e: Elegido): void {
    if (e.cruda) URL.revokeObjectURL(e.cruda);
    this.elegidos = this.elegidos.filter((x) => x !== e);
    this.emitir();
    setTimeout(() => this.botonClip?.nativeElement.focus());
  }

  /** Quita todo lo elegido (y suelta sus vistas previas). */
  quitar(): void {
    if (!this.elegidos.length) return;
    this.soltarVista();
    this.elegidos = [];
    this.emitir();
  }

  /**
   * Envía lo elegido con `texto` como pie de foto (WhatsApp no deja texto en audios ni notas). Lo llama el
   * cuadro de escribir al pulsar Enviar o Enter. 'enviado': el cuadro puede limpiarse; 'nada': no había archivo;
   * 'aviso': no se envió y aquí se dice por qué.
   */
  enviarElegido(texto: string): "enviado" | "nada" | "aviso" {
    const lista = this.elegidos;
    if (!lista.length) return "nada";
    if (!this.phoneHash || this.bloqueado || this.ventanaCerrada) {
      this.avisarBloqueo();
      return "aviso";
    }
    if (this.envio) {
      this.aviso = { clave: "notificaciones.wa2.adjuntos.avisoUnoALaVez" };
      return "aviso";
    }
    const pie = (texto || "").trim();
    // El texto va con el primero que lo admite (WhatsApp no deja texto en un audio ni en una nota de voz).
    const conTexto = indicePie(lista.map((e) => (e.voz ? "audio" : e.kind)));
    if (pie && conTexto < 0) {
      this.aviso = { clave: "notificaciones.wa2.adjuntos.errores.audioConTexto" };
      return "aviso";
    }
    if (pie.length > MAX_CAPTION) {
      this.aviso = { clave: "notificaciones.wa2.adjuntos.errores.textoLargo" };
      return "aviso";
    }
    const phoneHash = this.phoneHash;
    // Cada archivo lleva su id desde ya: reintentar uno no repite los que salieron.
    const datos: DatosEnvioAdjunto[] = lista.map((e, i) => ({
      clave: this.clave,
      phoneHash,
      lineId: this.lineId,
      clientMessageId: nuevoClientMessageId(),
      archivo: e.archivo,
      nombre: e.nombre,
      kind: e.kind,
      voz: e.voz,
      texto: i === conTexto ? pie : "",
      durationSec: e.segundos,
      ...(e.modo ? { modo: e.modo } : {}),
    }));
    const ok = datos.length === 1 ? this.envios.enviar(datos[0]) : this.envios.enviarLote(datos);
    if (!ok) {
      this.aviso = { clave: "notificaciones.wa2.adjuntos.avisoUnoALaVez" };
      return "aviso";
    }
    this.soltarVista();
    this.elegidos = [];
    this.aviso = null;
    this.emitir();
    return "enviado";
  }

  // ─── Envío en curso ──────────────────────────────────────────────────

  cancelarEnvio(): void {
    const enLote = !!this.envio?.total;
    const noSalieron = this.envios.cancelar(this.clave);
    if (noSalieron) {
      this.aviso = enLote
        ? { clave: "notificaciones.wa2.envio.archivos.canceladoLote", params: { n: noSalieron } }
        : { clave: "notificaciones.wa2.adjuntos.cancelado" };
    }
  }

  /** Lote detenido: deja de enviar los que faltaban. */
  descartarResto(): void {
    const quedan = 1 + this.pendientesLote;
    this.envios.descartarResto(this.clave);
    this.aviso = { clave: "notificaciones.wa2.envio.archivos.canceladoLote", params: { n: quedan } };
  }

  reintentarEnvio(): void {
    if (this.bloqueado || this.ventanaCerrada) {
      this.avisarBloqueo();
      return;
    }
    this.envios.reintentar(this.clave);
  }

  quitarEnvio(): void {
    this.envios.quitar(this.clave);
  }

  /** Ticket 1693: el archivo no cabe como archivo; se manda como documento (video) o como enlace de descarga. */
  reenviarComo(modo: 'documento' | 'enlace'): void {
    if (this.bloqueado || this.ventanaCerrada) {
      this.avisarBloqueo();
      return;
    }
    this.envios.reenviarComo(this.clave, modo);
  }

  // ─── Nota de voz ─────────────────────────────────────────────────────

  /** Clic en el micrófono: pide permiso y graba. */
  async grabar(): Promise<void> {
    if (!this.formatoVoz) {
      this.aviso = { clave: "notificaciones.wa2.adjuntos.voz.noSoportado" };
      return;
    }
    if (!this.puedeAdjuntar) {
      this.avisarBloqueo();
      return;
    }
    this.quitar();
    this.aviso = null;
    this.menuAbierto = false;
    this.estadoGrabacion = "pidiendo";
    this.emitir();
    const grabador = new GrabadorVoz(
      this.formatoVoz,
      (nota) => this.zona.run(() => this.alTerminarGrabacion(grabador, nota)),
      () => this.cdr.markForCheck(),
    );
    this.grabador = grabador;
    const fallo: FalloGrabacion | null = await grabador.empezar();
    if (this.grabador !== grabador) return; // se canceló mientras se pedía el permiso
    if (fallo) {
      this.grabador = null;
      this.estadoGrabacion = "inactivo";
      this.aviso = { clave: CLAVE_FALLO_VOZ[fallo] };
      this.emitir();
      return;
    }
    this.estadoGrabacion = "grabando";
    this.emitir();
  }

  detenerGrabacion(): void {
    this.grabador?.detener();
  }

  /** Descarta la grabación en curso y suelta el micrófono. */
  cancelarGrabacion(): void {
    const g = this.grabador;
    if (!g) return;
    this.grabador = null;
    g.cancelar();
    this.estadoGrabacion = "inactivo";
    this.emitir();
  }

  private alTerminarGrabacion(grabador: GrabadorVoz, nota: { blob: Blob; nombre: string; segundos: number; formato: FormatoVoz } | null): void {
    if (this.grabador !== grabador) return;
    this.grabador = null;
    this.estadoGrabacion = "inactivo";
    if (nota && nota.segundos >= 1) {
      const cruda = URL.createObjectURL(nota.blob);
      this.soltarVista();
      this.elegidos = [{
        id: ++siguienteId,
        archivo: nota.blob,
        nombre: nota.nombre,
        kind: "audio",
        voz: true,
        segundos: nota.segundos,
        cruda,
        vista: this.sanitizer.bypassSecurityTrustUrl(cruda),
        comoArchivo: !nota.formato.comoNota,
        pdf: false,
      }];
    } else if (nota) {
      this.aviso = { clave: "notificaciones.wa2.adjuntos.voz.muyCorta" };
    }
    this.emitir();
  }

  // ─────────────────────────────────────────────────────────────────────

  private avisarBloqueo(): void {
    if (this.ventanaCerrada) this.aviso = { clave: "notificaciones.wa2.adjuntos.avisoVentana" };
    else if (this.bloqueado) this.aviso = { clave: "notificaciones.wa2.adjuntos.avisoBloqueado" };
    else if (this.envio) this.aviso = { clave: "notificaciones.wa2.adjuntos.avisoUnoALaVez" };
  }

  private soltarVista(): void {
    for (const e of this.elegidos) {
      if (e.cruda) URL.revokeObjectURL(e.cruda);
      e.cruda = null;
      e.vista = null;
    }
  }

  private emitir(): void {
    this.estadoCambio.emit({
      conArchivo: this.elegidos.length > 0,
      voz: !!this.voz,
      grabando: this.estadoGrabacion !== "inactivo",
    });
  }
}
