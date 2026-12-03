import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, NgZone, OnDestroy, Output, ViewChild } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { Subscription } from "rxjs";

import { GeocodingService } from "../../../../../shared/services/geocoding.service";
import { WhatsappInboxService } from "../../whatsapp-inbox.service";
import { claveDeErrorChat } from "../../errores-envio";
import { EnvioAdjuntoService } from "../envio-adjunto.service";
import { llevarAlFrente, quitarDelFrente } from "../al-frente";
import {
  INDICATIVO_POR_DEFECTO,
  MAX_DIRECCION_UBICACION,
  MAX_NOMBRE_UBICACION,
  MAX_TELEFONOS_CONTACTO,
  ContactoEnvio,
  UbicacionEnvio,
  armarContacto,
  armarUbicacion,
  enlaceMapa,
  nuevoClientMessageId,
} from "../adjuntos.util";

export type ModoFicha = "ubicacion" | "contacto";

/** Errores del servidor propios de estos envíos (los demás, iguales que el texto). */
const CLAVE_422: Record<string, string> = {
  UBICACION_INVALIDA: "notificaciones.wa2.envio.ubicacion.errores.invalida",
  CONTACTO_INVALIDO: "notificaciones.wa2.envio.contacto.errores.invalido",
};

/**
 * Enviar una ubicación o un contacto por WhatsApp (ticket 1677), por la ruta de siempre en JSON.
 *
 *  - Ubicación: «Mi ubicación» (del navegador) o una dirección escrita, con nombre opcional. Una dirección sin
 *    coordenadas se busca primero (geocodificación del Seller, sin inventar un punto aproximado) y se muestra en
 *    el mapa antes de enviar; si no aparece, se pide «Mi ubicación». Nunca sale sin coordenadas.
 *  - Contacto: nombre, de uno a tres teléfonos (con +57 puesto, que se puede cambiar) y correo opcional.
 *
 * El id del envío se guarda mientras no cambie lo que se manda: reintentar no envía dos veces.
 */
@Component({
  selector: "app-wa-ubicacion-contacto",
  templateUrl: "./wa-ubicacion-contacto.component.html",
  styleUrls: ["./wa-ubicacion-contacto.component.scss"],
})
export class WaUbicacionContactoComponent implements AfterViewInit, OnDestroy {
  @Input() modo: ModoFicha = "ubicacion";
  @Input() clave = "";
  @Input() phoneHash: string | null = null;
  @Input() lineId: string | null = null;

  @Output() cerrar = new EventEmitter<void>();
  @Output() enviado = new EventEmitter<void>();

  @ViewChild("caja") caja?: ElementRef<HTMLElement>;
  @ViewChild("primerCampo") primerCampo?: ElementRef<HTMLInputElement>;

  readonly maxNombreUbicacion = MAX_NOMBRE_UBICACION;
  readonly maxDireccion = MAX_DIRECCION_UBICACION;
  readonly maxTelefonos = MAX_TELEFONOS_CONTACTO;

  // Ubicación
  direccion = "";
  nombreLugar = "";
  coords: { lat: number; lng: number; precision: number | null; origen: "gps" | "direccion" } | null = null;
  /** Dirección con que se buscaron las coordenadas (si se cambia, hay que volver a buscar). */
  private direccionBuscada = "";
  ubicando = false;
  buscando = false;

  // Contacto
  nombreContacto = "";
  telefonos: string[] = [`${INDICATIVO_POR_DEFECTO} `];
  correo = "";
  errorCampo: { campo: string; indice?: number } | null = null;

  enviando = false;
  /** Aviso en la ventana: clave de traducción (error, guía). */
  aviso: { clave: string; tipo: "error" | "info" } | null = null;

  private envioId: { firma: string; id: string } | null = null;
  private sub: Subscription | null = null;
  private subGeo: Subscription | null = null;
  private focoPrevio: HTMLElement | null = null;

  constructor(
    private readonly inbox: WhatsappInboxService,
    private readonly geocoding: GeocodingService,
    private readonly envios: EnvioAdjuntoService,
    private readonly zona: NgZone,
    private readonly host: ElementRef<HTMLElement>,
  ) {}

  ngAfterViewInit(): void {
    this.focoPrevio = (document.activeElement as HTMLElement | null) || null;
    llevarAlFrente(this.host.nativeElement);
    setTimeout(() => this.primerCampo?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    quitarDelFrente(this.host.nativeElement);
    this.sub?.unsubscribe();
    this.subGeo?.unsubscribe();
    const previo = this.focoPrevio;
    if (previo && typeof previo.focus === "function" && document.contains(previo)) setTimeout(() => previo.focus());
  }

  get mapa(): string | null {
    return this.coords ? enlaceMapa(this.coords.lat, this.coords.lng) : null;
  }

  get coordsTexto(): string {
    return this.coords ? `${this.coords.lat.toFixed(5)}, ${this.coords.lng.toFixed(5)}` : "";
  }

  // ─── Ubicación ─────────────────────────────────────────────────────

  /** «Mi ubicación»: la del navegador (pide permiso). */
  miUbicacion(): void {
    this.aviso = null;
    const geo = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
    if (!geo) {
      this.aviso = { clave: "notificaciones.wa2.envio.ubicacion.errores.sinGeo", tipo: "error" };
      return;
    }
    this.ubicando = true;
    geo.getCurrentPosition(
      (pos) =>
        this.zona.run(() => {
          this.ubicando = false;
          this.coords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            precision: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
            origen: "gps",
          };
          this.direccionBuscada = this.direccion.trim();
        }),
      (err) =>
        this.zona.run(() => {
          this.ubicando = false;
          this.aviso = {
            clave:
              err && err.code === 1
                ? "notificaciones.wa2.envio.ubicacion.errores.permiso"
                : "notificaciones.wa2.envio.ubicacion.errores.gps",
            tipo: "error",
          };
        }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  /** Al cambiar la dirección escrita, el punto buscado con la anterior ya no vale (el del GPS sí). */
  /** Al corregir el campo marcado, se quitan el rojo y el aviso de ese error. */
  alCorregir(campo: string, indice?: number): void {
    const e = this.errorCampo;
    if (!e || e.campo !== campo || (campo === "telefono" && (e.indice || 0) !== (indice || 0))) return;
    this.errorCampo = null;
    if (this.aviso?.tipo === "error") this.aviso = null;
  }

  alCambiarDireccion(): void {
    if (this.coords && this.coords.origen === "direccion" && this.direccion.trim() !== this.direccionBuscada) {
      this.coords = null;
    }
  }

  /** Busca la dirección escrita (sin punto aproximado): si aparece, se muestra en el mapa antes de enviar. */
  private buscarDireccion(): void {
    const dir = this.direccion.trim();
    if (!dir) {
      this.aviso = { clave: "notificaciones.wa2.envio.ubicacion.errores.falta", tipo: "error" };
      return;
    }
    this.buscando = true;
    this.aviso = null;
    this.subGeo?.unsubscribe();
    this.subGeo = this.geocoding.geocodeDireccion(dir, "", { direccionEntrega: true }).subscribe({
      next: (r) => {
        this.buscando = false;
        const u = armarUbicacion(r?.latitud, r?.longitud);
        if (!u) {
          this.aviso = { clave: "notificaciones.wa2.envio.ubicacion.errores.noEncontrada", tipo: "error" };
          return;
        }
        this.coords = { lat: u.lat, lng: u.lng, precision: null, origen: "direccion" };
        this.direccionBuscada = dir;
        this.aviso = { clave: "notificaciones.wa2.envio.ubicacion.revisa", tipo: "info" };
      },
      error: () => {
        this.buscando = false;
        this.aviso = { clave: "notificaciones.wa2.envio.ubicacion.errores.noEncontrada", tipo: "error" };
      },
    });
  }

  // ─── Contacto ──────────────────────────────────────────────────────

  agregarTelefono(): void {
    if (this.telefonos.length >= MAX_TELEFONOS_CONTACTO) return;
    this.telefonos = [...this.telefonos, `${INDICATIVO_POR_DEFECTO} `];
    const i = this.telefonos.length - 1;
    setTimeout(() => (document.getElementById(`wuc-tel-${i}`) as HTMLInputElement | null)?.focus());
  }

  quitarTelefono(i: number): void {
    if (this.telefonos.length <= 1) return;
    this.telefonos = this.telefonos.filter((_, j) => j !== i);
    this.errorCampo = null;
    setTimeout(() => (document.getElementById(`wuc-tel-${Math.max(0, i - 1)}`) as HTMLInputElement | null)?.focus());
  }

  trackIndice(i: number): number {
    return i;
  }

  tieneError(campo: string, indice?: number): boolean {
    const e = this.errorCampo;
    return !!e && e.campo === campo && (indice === undefined || e.indice === indice);
  }

  // ─── Enviar ────────────────────────────────────────────────────────

  enviar(): void {
    if (this.enviando || this.buscando || this.ubicando || !this.phoneHash) return;
    this.aviso = null;
    this.errorCampo = null;
    if (this.modo === "ubicacion") {
      if (!this.coords) {
        this.buscarDireccion();
        return;
      }
      const u = armarUbicacion(this.coords.lat, this.coords.lng, this.nombreLugar, this.direccion);
      if (!u) {
        this.aviso = { clave: "notificaciones.wa2.envio.ubicacion.errores.invalida", tipo: "error" };
        return;
      }
      this.mandar(u, null);
      return;
    }
    const r = armarContacto(this.nombreContacto, this.telefonos, this.correo);
    if ("error" in r) {
      const e = r.error;
      this.errorCampo = { campo: e.campo, indice: e.indice };
      this.aviso = { clave: e.clave, tipo: "error" };
      const id = e.campo === "telefono" ? `wuc-tel-${e.indice || 0}` : `wuc-${e.campo}`;
      setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.focus());
      return;
    }
    this.mandar(null, r.contacto);
  }

  private mandar(ubicacion: UbicacionEnvio | null, contacto: ContactoEnvio | null): void {
    const hash = this.phoneHash as string;
    // Mismo id mientras no cambie lo que se manda: si el primer intento sí salió, el servidor no envía otro.
    const firma = JSON.stringify(ubicacion || contacto);
    if (!this.envioId || this.envioId.firma !== firma) this.envioId = { firma, id: nuevoClientMessageId() };
    const id = this.envioId.id;
    this.enviando = true;
    const peticion = ubicacion
      ? this.inbox.enviarUbicacion(hash, ubicacion, id, this.lineId)
      : this.inbox.enviarContacto(hash, contacto as ContactoEnvio, id, this.lineId);
    this.sub?.unsubscribe();
    this.sub = peticion.subscribe({
      next: () => {
        this.enviando = false;
        this.envios.avisar(this.clave, "listo");
        this.enviado.emit();
      },
      error: (err: unknown) => {
        this.enviando = false;
        const http = err instanceof HttpErrorResponse ? err : null;
        const cuerpo: any = http && http.error && typeof http.error === "object" ? http.error : {};
        const codigo = String(cuerpo.error || cuerpo.code || "");
        this.aviso = { clave: CLAVE_422[codigo] || claveDeErrorChat(err), tipo: "error" };
        // El chat lo atiende otra persona (409) u otro error del chat: el chat lo pinta como con un archivo.
        if (http && http.status === 409) this.envios.avisar(this.clave, "fallo", err);
      },
    });
  }

  /** Enter en un campo envía (o busca la dirección); nunca llega al formulario del chat. */
  alEnter(ev: Event): void {
    const destino = ev.target as HTMLElement | null;
    ev.stopPropagation();
    if (!destino || destino.tagName !== "INPUT") return;
    ev.preventDefault();
    this.enviar();
  }

  alFondo(ev: MouseEvent): void {
    if (ev.target === ev.currentTarget && !this.enviando) this.cerrar.emit();
  }

  @HostListener("document:keydown", ["$event"])
  alTecla(ev: KeyboardEvent): void {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.enviando) this.cerrar.emit();
      return;
    }
    if (ev.key !== "Tab") return;
    const caja = this.caja?.nativeElement;
    if (!caja) return;
    const enfocables = Array.from(
      caja.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), a[href]"),
    );
    if (!enfocables.length) return;
    const activo = document.activeElement as HTMLElement | null;
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (ev.shiftKey && (activo === primero || !caja.contains(activo))) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && (activo === ultimo || !caja.contains(activo))) {
      ev.preventDefault();
      primero.focus();
    }
  }
}
