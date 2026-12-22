import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output } from "@angular/core";
import { ToastrService } from "ngx-toastr";
import { PresentacionSitio, SitiosService } from "../../sitios.service";

/** Nombres de los modos, en palabras del comercio (KCAT-E5). */
export const NOMBRES_MODO: Record<string, string> = {
  single: "Un solo producto",
  few: "Pocos productos",
  few_categories: "Pocas categorías",
  many_categories: "Muchas categorías",
  many_products: "Muchos productos",
};

const PISTAS_MODO: Record<string, string> = {
  single: "El inicio es la ficha del producto.",
  few: "Una sola rejilla, sin menú de categorías.",
  few_categories: "Categorías a la mano y rejilla por secciones.",
  many_categories: "Buscador y filtros laterales con subcategorías.",
  many_products: "Buscador protagonista y vista compacta.",
};

/**
 * KCAT-E5 (ticket 1392): «Tema y modo». El comercio escoge el tema (diseño) y la página escoge sola el modo según
 * cuántos productos y categorías hay; aquí se ve «Modo detectado: …» y se puede forzar otro. Todo cambia el BORRADOR:
 * el sitio publicado no se mueve hasta publicar. Antes de cambiar algo en el servidor, el editor guarda lo pendiente
 * (`antes`) y después se recarga (`cambio`).
 */
@Component({
  selector: "app-presentacion-sitio",
  templateUrl: "./presentacion-sitio.component.html",
  styleUrls: ["./presentacion-sitio.component.scss"],
})
export class PresentacionSitioComponent implements OnChanges {
  @Input() sitioId = "";
  /** El editor guarda lo pendiente y corre `accion` cuando el servidor lo confirma. */
  @Output() antes = new EventEmitter<{ que: string; accion: () => void }>();
  /** Algo cambió en el servidor: el editor debe recargar el borrador. */
  @Output() cambio = new EventEmitter<string>();
  /** Un cambio que se puede deshacer: el mensaje y el borrador de antes (el editor ofrece «Volver al anterior»). */
  @Output() deshacible = new EventEmitter<{ mensaje: string; borradorId: string }>();

  cargando = true;
  error = "";
  datos: PresentacionSitio | null = null;
  trabajando = false;
  reordenar = false;
  nombres = NOMBRES_MODO;

  constructor(private service: SitiosService, private toastr: ToastrService, private cd: ChangeDetectorRef) {}

  ngOnChanges(): void {
    if (this.sitioId) this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = "";
    this.service.presentacion(this.sitioId).subscribe({
      next: (r) => {
        this.datos = r && r.success ? r.data : null;
        this.cargando = false;
        if (!this.datos) this.error = "No pudimos leer el tema y el modo.";
        this.cd.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = "No pudimos leer el tema y el modo.";
      },
    });
  }

  get resumenConteo(): string {
    const c = this.datos?.modo.conteos;
    if (!c) return "";
    return `${c.productos} ${c.productos === 1 ? "producto" : "productos"}, ${c.categorias} ${c.categorias === 1 ? "categoría" : "categorías"}`;
  }

  get automatico(): boolean {
    return this.datos?.modo.configurado === "auto";
  }

  get fijo(): string {
    const c = this.datos?.modo.configurado || "";
    return c && c !== "auto" ? c : "";
  }

  pista(modo: string): string {
    return PISTAS_MODO[modo] || "";
  }

  /** `""` = como estaba, `auto` = según el tamaño, o un modo fijo. */
  elegirModo(modo: string): void {
    if (this.trabajando || !this.datos) return;
    this.antes.emit({
      que: "cambiar el modo",
      accion: () => {
        this.trabajando = true;
        this.service.cambiarModo(this.sitioId, modo).subscribe({
          next: (r) => {
            this.trabajando = false;
            if (r && r.success) { this.cambio.emit("Modo guardado en el borrador."); this.cargar(); }
            else this.toastr.error((r && r.message) || "No pudimos guardar el modo.");
          },
          error: (e) => {
            this.trabajando = false;
            this.toastr.error((e && e.error && e.error.message) || "No pudimos guardar el modo.");
          },
        });
      },
    });
  }

  elegirTema(id: string): void {
    if (this.trabajando || !this.datos || id === this.datos.tema.key) return;
    this.antes.emit({
      que: "cambiar el tema",
      accion: () => {
        this.trabajando = true;
        this.service.cambiarTema(this.sitioId, id, this.reordenar).subscribe({
          next: (r) => {
            this.trabajando = false;
            if (r && r.success) {
              const mensaje = "Tema cambiado. Tus textos, secciones y colores siguen igual.";
              const borradorId = (r.data && r.data.borradorId) || "";
              if (borradorId) this.deshacible.emit({ mensaje, borradorId }); else this.cambio.emit(mensaje);
              this.cargar();
            }
            else this.toastr.error((r && r.message) || "No pudimos cambiar el tema.");
          },
          error: (e) => {
            this.trabajando = false;
            this.toastr.error((e && e.error && e.error.message) || "No pudimos cambiar el tema.");
          },
        });
      },
    });
  }
}
