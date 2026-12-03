import { Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";

/**
 * Botón de emojis del cuadro de escribir (ticket 1677). Abre el selector de emoji-mart con los textos en el idioma
 * del Seller y emojis del sistema (sin imágenes de otro sitio). Cada emoji elegido se pasa a `elegir`, que lo pone
 * donde está el cursor; el selector queda abierto para poner varios, como en WhatsApp. Esc o el botón lo cierran
 * y el foco vuelve al botón. Solo inserta texto: enviar sigue igual.
 */
@Component({
  selector: "app-wa-emojis",
  templateUrl: "./wa-emojis.component.html",
  styleUrls: ["./wa-emojis.component.scss"],
})
export class WaEmojisComponent {
  @Input() deshabilitado = false;
  @Output() elegir = new EventEmitter<string>();

  @ViewChild("boton") boton?: ElementRef<HTMLButtonElement>;

  abierto = false;
  /** Textos del selector en el idioma actual (se arman al abrir). */
  i18n: Record<string, unknown> = {};

  constructor(private readonly translate: TranslateService, private readonly host: ElementRef<HTMLElement>) {}

  alternar(): void {
    if (this.deshabilitado) return;
    if (this.abierto) {
      this.cerrar(true);
      return;
    }
    this.i18n = this.textos();
    this.abierto = true;
    // El buscador del selector toma el foco al abrir.
    setTimeout(() => (this.host.nativeElement.querySelector(".emoji-mart-search input") as HTMLInputElement | null)?.focus());
  }

  cerrar(devolverFoco: boolean): void {
    if (!this.abierto) return;
    this.abierto = false;
    if (devolverFoco) setTimeout(() => this.boton?.nativeElement.focus());
  }

  alElegir(ev: any): void {
    const nativo = ev?.emoji?.native;
    if (typeof nativo === "string" && nativo) this.elegir.emit(nativo);
  }

  @HostListener("document:keydown.escape", ["$event"])
  alEscape(ev: Event): void {
    if (!this.abierto) return;
    ev.stopPropagation();
    this.cerrar(true);
  }

  /** Clic fuera del selector y del botón: se cierra. */
  @HostListener("document:mousedown", ["$event"])
  alClicFuera(ev: MouseEvent): void {
    if (!this.abierto) return;
    const destino = ev.target as Node | null;
    if (destino && this.host.nativeElement.contains(destino)) return;
    this.cerrar(false);
  }

  /** Claves literales (no armadas en ejecución) para que el revisor de textos las encuentre. */
  private textos(): Record<string, unknown> {
    const t = (k: string) => this.translate.instant(k);
    return {
      search: t("notificaciones.wa2.emojis.buscar"),
      emojilist: t("notificaciones.wa2.emojis.lista"),
      notfound: t("notificaciones.wa2.emojis.sinResultados"),
      clear: t("notificaciones.wa2.emojis.limpiar"),
      categories: {
        search: t("notificaciones.wa2.emojis.categorias.busqueda"),
        recent: t("notificaciones.wa2.emojis.categorias.recientes"),
        people: t("notificaciones.wa2.emojis.categorias.personas"),
        nature: t("notificaciones.wa2.emojis.categorias.naturaleza"),
        foods: t("notificaciones.wa2.emojis.categorias.comida"),
        activity: t("notificaciones.wa2.emojis.categorias.actividades"),
        places: t("notificaciones.wa2.emojis.categorias.lugares"),
        objects: t("notificaciones.wa2.emojis.categorias.objetos"),
        symbols: t("notificaciones.wa2.emojis.categorias.simbolos"),
        flags: t("notificaciones.wa2.emojis.categorias.banderas"),
        custom: t("notificaciones.wa2.emojis.categorias.otros"),
      },
      skintones: {
        1: t("notificaciones.wa2.emojis.tonos.1"),
        2: t("notificaciones.wa2.emojis.tonos.2"),
        3: t("notificaciones.wa2.emojis.tonos.3"),
        4: t("notificaciones.wa2.emojis.tonos.4"),
        5: t("notificaciones.wa2.emojis.tonos.5"),
        6: t("notificaciones.wa2.emojis.tonos.6"),
      },
    };
  }
}
