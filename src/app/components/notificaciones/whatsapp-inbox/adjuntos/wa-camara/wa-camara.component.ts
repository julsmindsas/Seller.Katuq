import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  NgZone,
  OnDestroy,
  Output,
  ViewChild,
} from "@angular/core";
import { DomSanitizer, SafeUrl } from "@angular/platform-browser";
import { llevarAlFrente, quitarDelFrente } from "../al-frente";

/** Lado mayor de la foto (la cámara del computador da hasta 1920; WhatsApp la reduce igual). */
const LADO_MAXIMO = 1920;
const CALIDAD_JPEG = 0.88;

type EstadoCamara = "pidiendo" | "viendo" | "tomada" | "error";

/**
 * Cámara del computador (ticket 1677): vista previa en vivo, «Tomar foto», y luego «Usar foto» o «Repetir».
 * La foto sale en JPEG y va a la bandeja de archivos como cualquier otra. En el celular no se usa: allí el clip
 * abre la cámara del teléfono con `capture`. La cámara se suelta al cerrar, al usar la foto y al salir.
 */
@Component({
  selector: "app-wa-camara",
  templateUrl: "./wa-camara.component.html",
  styleUrls: ["./wa-camara.component.scss"],
})
export class WaCamaraComponent implements AfterViewInit, OnDestroy {
  @Output() foto = new EventEmitter<File>();
  @Output() cerrar = new EventEmitter<void>();
  /** No se pudo usar la cámara: clave de traducción del motivo. */
  @Output() fallo = new EventEmitter<string>();

  @ViewChild("caja") caja?: ElementRef<HTMLElement>;
  @ViewChild("video") video?: ElementRef<HTMLVideoElement>;
  @ViewChild("botonPrincipal") botonPrincipal?: ElementRef<HTMLButtonElement>;

  estado: EstadoCamara = "pidiendo";
  motivo = "";
  vista: SafeUrl | null = null;
  private crudaVista: string | null = null;
  private tomada: Blob | null = null;
  private flujo: MediaStream | null = null;
  private cerrada = false;

  constructor(
    private readonly sanitizer: DomSanitizer,
    private readonly zona: NgZone,
    private readonly host: ElementRef<HTMLElement>,
  ) {}

  ngAfterViewInit(): void {
    llevarAlFrente(this.host.nativeElement);
    this.encender();
  }

  ngOnDestroy(): void {
    this.cerrada = true;
    this.apagar();
    this.soltarVista();
    quitarDelFrente(this.host.nativeElement);
  }

  private async encender(): Promise<void> {
    this.estado = "pidiendo";
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!md || typeof md.getUserMedia !== "function") {
      this.fallar("notificaciones.wa2.envio.camara.noSoportada");
      return;
    }
    try {
      const flujo = await md.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (this.cerrada) {
        flujo.getTracks().forEach((t) => t.stop());
        return;
      }
      this.flujo = flujo;
      this.zona.run(() => {
        this.estado = "viendo";
        setTimeout(() => {
          const v = this.video?.nativeElement;
          if (v) {
            v.srcObject = flujo;
            v.play().catch(() => undefined);
          }
          this.botonPrincipal?.nativeElement.focus();
        });
      });
    } catch (e: any) {
      const nombre = String(e?.name || "");
      if (nombre === "NotAllowedError" || nombre === "SecurityError") this.fallar("notificaciones.wa2.envio.camara.permiso");
      else if (nombre === "NotFoundError" || nombre === "OverconstrainedError") this.fallar("notificaciones.wa2.envio.camara.sinCamara");
      else if (nombre === "NotReadableError") this.fallar("notificaciones.wa2.envio.camara.ocupada");
      else this.fallar("notificaciones.wa2.envio.camara.error");
    }
  }

  private fallar(clave: string): void {
    this.zona.run(() => {
      this.estado = "error";
      this.motivo = clave;
      setTimeout(() => this.botonPrincipal?.nativeElement.focus());
    });
  }

  private apagar(): void {
    this.flujo?.getTracks().forEach((t) => t.stop());
    this.flujo = null;
  }

  private soltarVista(): void {
    if (this.crudaVista) URL.revokeObjectURL(this.crudaVista);
    this.crudaVista = null;
    this.vista = null;
    this.tomada = null;
  }

  /** Toma el cuadro actual de la cámara como JPEG. */
  disparar(): void {
    const v = this.video?.nativeElement;
    if (!v || !v.videoWidth || !v.videoHeight) return;
    const escala = Math.min(1, LADO_MAXIMO / Math.max(v.videoWidth, v.videoHeight));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(v.videoWidth * escala);
    lienzo.height = Math.round(v.videoHeight * escala);
    const ctx = lienzo.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height);
    lienzo.toBlob(
      (blob) =>
        this.zona.run(() => {
          if (!blob) return;
          this.soltarVista();
          this.tomada = blob;
          this.crudaVista = URL.createObjectURL(blob);
          this.vista = this.sanitizer.bypassSecurityTrustUrl(this.crudaVista);
          this.estado = "tomada";
          setTimeout(() => this.botonPrincipal?.nativeElement.focus());
        }),
      "image/jpeg",
      CALIDAD_JPEG,
    );
  }

  repetir(): void {
    this.soltarVista();
    this.estado = "viendo";
    setTimeout(() => {
      const v = this.video?.nativeElement;
      if (v && this.flujo) {
        v.srcObject = this.flujo;
        v.play().catch(() => undefined);
      }
      this.botonPrincipal?.nativeElement.focus();
    });
  }

  usar(): void {
    if (!this.tomada) return;
    const ahora = new Date();
    const dos = (n: number) => String(n).padStart(2, "0");
    const nombre = `foto-${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}${dos(ahora.getSeconds())}.jpg`;
    const archivo = new File([this.tomada], nombre, { type: "image/jpeg" });
    this.apagar();
    this.foto.emit(archivo);
  }

  alFondo(ev: MouseEvent): void {
    if (ev.target === ev.currentTarget) this.cerrar.emit();
  }

  @HostListener("document:keydown", ["$event"])
  alTecla(ev: KeyboardEvent): void {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      this.cerrar.emit();
      return;
    }
    if (ev.key !== "Tab") return;
    const caja = this.caja?.nativeElement;
    if (!caja) return;
    const botones = Array.from(caja.querySelectorAll<HTMLElement>("button:not([disabled])"));
    if (!botones.length) return;
    const activo = document.activeElement as HTMLElement | null;
    const primero = botones[0];
    const ultimo = botones[botones.length - 1];
    if (ev.shiftKey && (activo === primero || !caja.contains(activo))) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && (activo === ultimo || !caja.contains(activo))) {
      ev.preventDefault();
      primero.focus();
    }
  }
}
