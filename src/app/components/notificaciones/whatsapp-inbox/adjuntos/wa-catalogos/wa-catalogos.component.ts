import { Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild } from "@angular/core";
import { forkJoin, of } from "rxjs";
import { catchError, map } from "rxjs/operators";
import { environment } from "../../../../../../environments/environment";
import { CatalogosLinkService } from "../../../../cotizaciones/catalogos-link/catalogos-link.service";
import { armarLink, estadoCatalogo } from "../../../../cotizaciones/catalogos-link/catalogo-link.reglas";
import { SitiosService } from "../../../../sitios/sitios.service";

/** Un catálogo que se puede compartir en el chat. Los de link sin enlace lo generan al elegirlos. */
export interface CatalogoParaChat {
  clase: "web" | "link";
  id: string;
  nombre: string;
  url: string;
}

/**
 * Botón «Compartir catálogo» del cuadro de escribir. Lista los catálogos web publicados y los catálogos por link
 * vigentes del comercio; al elegir uno pone su nombre y su enlace donde está el cursor. Solo inserta texto: la
 * persona lo revisa y envía como cualquier mensaje.
 */
@Component({
  selector: "app-wa-catalogos",
  templateUrl: "./wa-catalogos.component.html",
  styleUrls: ["./wa-catalogos.component.scss"],
})
export class WaCatalogosComponent {
  @Input() deshabilitado = false;
  @Output() elegir = new EventEmitter<string>();

  @ViewChild("boton") boton?: ElementRef<HTMLButtonElement>;

  abierto = false;
  cargando = false;
  falloCarga = false;
  /** Id del catálogo por link al que se le está generando el enlace. */
  generando = "";
  falloEnlace = "";
  catalogos: CatalogoParaChat[] = [];

  private readonly dominioSitios = environment.dominioSitios || "katuq.com";

  constructor(
    private readonly sitios: SitiosService,
    private readonly porLink: CatalogosLinkService,
    private readonly host: ElementRef<HTMLElement>
  ) {}

  alternar(): void {
    if (this.deshabilitado) return;
    if (this.abierto) {
      this.cerrar(true);
      return;
    }
    this.abierto = true;
    this.falloEnlace = "";
    this.cargar();
  }

  cerrar(devolverFoco: boolean): void {
    if (!this.abierto) return;
    this.abierto = false;
    if (devolverFoco) setTimeout(() => this.boton?.nativeElement.focus());
  }

  /** Se consulta cada vez que se abre: un catálogo recién creado aparece sin recargar la página. */
  private cargar(): void {
    this.cargando = true;
    this.falloCarga = false;
    const origen = window.location.origin;
    const web$ = this.sitios.listar().pipe(
      map((r) =>
        (r?.data || [])
          .filter((s) => s.tipo === "catalogo" && s.estado === "publicado" && !s.redirigeA)
          .map((s): CatalogoParaChat => ({ clase: "web", id: s.id, nombre: s.nombre, url: `https://${s.slug}.${this.dominioSitios}` }))
      ),
      catchError(() => of(null))
    );
    const link$ = this.porLink.listar().pipe(
      map((r) =>
        (r?.data || [])
          .filter((c) => estadoCatalogo(c) === "activo")
          .map((c): CatalogoParaChat => ({ clase: "link", id: c.id, nombre: c.nombre, url: armarLink(c.publicToken, origen) }))
      ),
      catchError(() => of(null))
    );
    forkJoin([web$, link$]).subscribe(([web, link]) => {
      this.cargando = false;
      this.falloCarga = web === null && link === null;
      this.catalogos = [...(web || []), ...(link || [])];
      setTimeout(() => (this.host.nativeElement.querySelector(".wcat__item") as HTMLButtonElement | null)?.focus());
    });
  }

  alElegir(cat: CatalogoParaChat): void {
    if (this.generando) return;
    this.falloEnlace = "";
    if (cat.url) {
      this.insertar(cat);
      return;
    }
    // Catálogo por link que nunca se compartió: se le pide su enlace (el servidor devuelve siempre el mismo).
    this.generando = cat.id;
    this.porLink.generarLink(cat.id).subscribe({
      next: (r) => {
        this.generando = "";
        cat.url = armarLink(r?.data?.token, window.location.origin);
        if (cat.url) this.insertar(cat);
        else this.falloEnlace = cat.id;
      },
      error: () => {
        this.generando = "";
        this.falloEnlace = cat.id;
      },
    });
  }

  private insertar(cat: CatalogoParaChat): void {
    this.elegir.emit(`${cat.nombre}: ${cat.url}`);
    this.cerrar(false);
  }

  @HostListener("document:keydown.escape", ["$event"])
  alEscape(ev: Event): void {
    if (!this.abierto) return;
    ev.stopPropagation();
    this.cerrar(true);
  }

  /** Clic fuera de la lista y del botón: se cierra. */
  @HostListener("document:mousedown", ["$event"])
  alClicFuera(ev: MouseEvent): void {
    if (!this.abierto) return;
    const destino = ev.target as Node | null;
    if (destino && this.host.nativeElement.contains(destino)) return;
    this.cerrar(false);
  }
}
