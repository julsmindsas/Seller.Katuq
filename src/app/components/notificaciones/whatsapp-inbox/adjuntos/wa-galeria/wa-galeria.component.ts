import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";

import { SafeUrl } from "@angular/platform-browser";

import { indiceVecino } from "../adjuntos.util";
import { llevarAlFrente, quitarDelFrente } from "../al-frente";

/**
 * Lo que la galería necesita de una foto. Sirve igual para las de WhatsApp (`MediaInfo`) y las de Instagram y
 * Facebook (`MetaAdjunto`); la foto se reconoce por su ruta (`url`).
 */
export interface FotoGaleria {
  url?: string | null;
  filename?: string | null;
  disponible?: boolean;
}

/** Estado de una foto en la caché del chat; solo se usa si está lista (con su dirección) o si falló. */
export type EstadoFotoGaleria = { estado: string; url?: SafeUrl };

/** La caché del chat abierto: la de WhatsApp (`CacheAdjuntos`) o la de redes (`CacheAdjuntosRed`). */
export interface FuenteGaleria<T extends FotoGaleria = FotoGaleria> {
  estado(a: T): EstadoFotoGaleria | null;
  pedir(a: T, forzar?: boolean): void;
}

/**
 * Galería del chat (ticket 1677): la foto en grande, con «Anterior» y «Siguiente» entre las fotos del mismo chat
 * (en el orden del chat). Teclado: ← y → cambian de foto, Esc cierra; Tab se queda dentro (ventana modal). Al
 * cerrar, el foco vuelve a donde estaba. Las fotos se piden por la caché del chat (con la sesión); se pide la
 * que se ve y sus dos vecinas.
 */
@Component({
  selector: "app-wa-galeria",
  templateUrl: "./wa-galeria.component.html",
  styleUrls: ["./wa-galeria.component.scss"],
})
export class WaGaleriaComponent implements OnChanges, AfterViewInit, OnDestroy {
  /** Fotos del chat, en orden. */
  @Input() fotos: FotoGaleria[] = [];
  /** La que se tocó. */
  @Input() inicial: FotoGaleria | null = null;
  @Input() cache: FuenteGaleria<any> | null = null;

  @Output() cerrar = new EventEmitter<void>();

  @ViewChild("caja") caja?: ElementRef<HTMLElement>;
  @ViewChild("botonCerrar") botonCerrar?: ElementRef<HTMLButtonElement>;

  /** La foto que se ve (por su ruta: el chat se refresca con objetos nuevos). */
  actual: FotoGaleria | null = null;
  private focoPrevio: HTMLElement | null = null;

  constructor(private readonly translate: TranslateService, private readonly host: ElementRef<HTMLElement>) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["inicial"] && this.inicial) {
      this.actual = this.inicial;
      this.precargar();
    }
  }

  ngAfterViewInit(): void {
    this.focoPrevio = (document.activeElement as HTMLElement | null) || null;
    llevarAlFrente(this.host.nativeElement);
    setTimeout(() => this.botonCerrar?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    quitarDelFrente(this.host.nativeElement);
    const previo = this.focoPrevio;
    this.focoPrevio = null;
    if (previo && typeof previo.focus === "function" && document.contains(previo)) setTimeout(() => previo.focus());
  }

  /** La lista con la foto actual (si se tocó un sticker o una foto que ya no está, va sola). */
  private get lista(): FotoGaleria[] {
    const a = this.actual;
    if (!a) return [];
    return this.fotos.some((f) => f.url === a.url) ? this.fotos : [a];
  }

  get posicion(): number {
    const a = this.actual;
    return a ? this.lista.findIndex((f) => f.url === a.url) : -1;
  }

  get total(): number {
    return this.lista.length;
  }

  get hayAnterior(): boolean {
    return indiceVecino(this.total, this.posicion, -1) >= 0;
  }

  get haySiguiente(): boolean {
    return indiceVecino(this.total, this.posicion, 1) >= 0;
  }

  get estado(): EstadoFotoGaleria | null {
    return this.cache && this.actual ? this.cache.estado(this.actual) : null;
  }

  get nombre(): string {
    return this.actual?.filename || this.translate.instant("notificaciones.wa2.adjuntos.nombreFoto");
  }

  mover(paso: 1 | -1): void {
    const i = indiceVecino(this.total, this.posicion, paso);
    if (i < 0) return;
    this.actual = this.lista[i];
    this.precargar();
  }

  /** La que se ve y sus vecinas, para que pasar de una a otra no espere. */
  private precargar(): void {
    if (!this.cache || !this.actual) return;
    const lista = this.lista;
    const i = this.posicion;
    for (const j of [i, i + 1, i - 1]) {
      const f = lista[j];
      if (f && f.disponible) this.cache.pedir(f);
    }
  }

  reintentar(): void {
    if (this.cache && this.actual) this.cache.pedir(this.actual, true);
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
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      this.mover(1);
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      this.mover(-1);
    } else if (ev.key === "Tab") {
      this.retenerFoco(ev);
    }
  }

  /** Ventana modal: Tab y Mayús+Tab dan la vuelta entre sus botones. */
  private retenerFoco(ev: KeyboardEvent): void {
    const caja = this.caja?.nativeElement;
    if (!caja) return;
    const botones = Array.from(caja.querySelectorAll<HTMLElement>("button:not([disabled])"));
    if (!botones.length) return;
    const primero = botones[0];
    const ultimo = botones[botones.length - 1];
    const activo = document.activeElement as HTMLElement | null;
    if (ev.shiftKey && (activo === primero || !caja.contains(activo))) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && (activo === ultimo || !caja.contains(activo))) {
      ev.preventDefault();
      primero.focus();
    }
  }
}
