import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { TranslateService } from "@ngx-translate/core";

import {
  AccionMasiva,
  DatosMasiva,
  GestionService,
  ResultadoMasiva,
  SeleccionMasiva,
  VistaPreviaMasiva,
} from "../../../../../shared/services/messaging/gestion.service";
import { EtiquetaChat, MiembroAtencion } from "../../../../../shared/services/messaging/messaging.models";

/**
 * Acciones en bloque (ticket 1663) sobre los chats marcados de la lista o, para limpiar chats viejos sin asignar
 * (ticket 1661), sobre un filtro. Solo se muestra a quien coordina (el servidor lo vuelve a exigir). Siempre pide
 * primero la vista previa (cuántos, con tope) y solo hace el cambio con la confirmación; el servidor deja
 * registrado quién lo hizo.
 */
@Component({
  selector: "app-bandeja-masivas",
  templateUrl: "./bandeja-masivas.component.html",
  styleUrls: ["./bandeja-masivas.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaMasivasComponent implements OnInit {
  /** Con qué origen abre (la guía de puesta en marcha lo abre en «viejos»). */
  @Input() origenInicial: "marcados" | "viejos" = "marcados";
  /** Hilos marcados en la lista. */
  @Input() ids: string[] = [];
  @Input() asesores: MiembroAtencion[] = [];
  @Input() etiquetas: EtiquetaChat[] = [];
  @Input() motivos: string[] = [];
  @Output() hecho = new EventEmitter<ResultadoMasiva>();
  @Output() cerrar = new EventEmitter<void>();

  /** «marcados» (los de la lista) o «viejos» (sin asignar con más de N días sin actividad). */
  origen: "marcados" | "viejos" = "marcados";
  dias = 7;
  accion: AccionMasiva = "cerrar";
  motivo = "";
  email = "";
  etiqueta = "";
  vista: VistaPreviaMasiva | null = null;
  resultado: ResultadoMasiva | null = null;
  ocupado = false;
  error = "";

  constructor(
    private readonly gestion: GestionService,
    private readonly translate: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (this.origenInicial === "viejos") this.cambiarOrigen("viejos");
  }

  get acciones(): AccionMasiva[] {
    return this.origen === "viejos" ? ["cerrar", "pasar"] : ["cerrar", "pasar", "etiquetar", "quitar_etiqueta"];
  }

  get puedePreparar(): boolean {
    if (this.ocupado) return false;
    if (this.origen === "marcados" && !this.ids.length) return false;
    if (this.origen === "viejos" && !(this.dias >= 1)) return false;
    if (this.accion === "cerrar") return !!this.motivo;
    if (this.accion === "pasar") return !!this.email;
    return !!this.etiqueta;
  }

  cambiarOrigen(o: "marcados" | "viejos"): void {
    this.origen = o;
    if (!this.acciones.includes(this.accion)) this.accion = "cerrar";
    this.limpiar();
  }

  limpiar(): void {
    this.vista = null;
    this.resultado = null;
    this.error = "";
  }

  preparar(): void {
    if (!this.puedePreparar) return;
    this.limpiar();
    this.ocupado = true;
    this.gestion.masivaPreparar(this.accion, this.seleccion(), this.datos()).subscribe({
      next: (v) => this.listo(() => (this.vista = v)),
      error: (e) => this.fallo(e),
    });
  }

  confirmar(): void {
    const v = this.vista;
    if (!v || this.ocupado || v.alcanzados < 1) return;
    this.ocupado = true;
    this.error = "";
    this.gestion.masivaEjecutar(this.accion, this.seleccion(), this.datos(), v.alcanzados).subscribe({
      next: (r) =>
        this.listo(() => {
          this.vista = null;
          this.resultado = r;
          this.hecho.emit(r);
        }),
      error: (e) => this.fallo(e),
    });
  }

  private seleccion(): SeleccionMasiva {
    return this.origen === "marcados"
      ? { ids: this.ids }
      : { filtro: { sinAsignar: true, sinActividadDias: Math.floor(this.dias) } };
  }

  private datos(): DatosMasiva {
    if (this.accion === "cerrar") return { motivo: this.motivo };
    if (this.accion === "pasar") return { email: this.email };
    return { etiqueta: this.etiqueta };
  }

  private listo(fn: () => void): void {
    this.ocupado = false;
    fn();
    this.cdr.markForCheck();
  }

  private fallo(e: HttpErrorResponse): void {
    this.ocupado = false;
    const msg = e && e.error && typeof e.error.message === "string" ? e.error.message : "";
    this.error = msg || this.translate.instant("notificaciones.gestion.error");
    this.cdr.markForCheck();
  }
}
