import { Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild } from "@angular/core";
import { forkJoin, of } from "rxjs";
import { catchError, map } from "rxjs/operators";
import { environment } from "../../../../../../environments/environment";
import { CatalogosLinkService } from "../../../../cotizaciones/catalogos-link/catalogos-link.service";
import { armarLink, estadoCatalogo } from "../../../../cotizaciones/catalogos-link/catalogo-link.reglas";
import { ProductoCatalogo, SitiosService } from "../../../../sitios/sitios.service";

/** Un catálogo que se puede compartir en el chat. Los de link sin enlace lo generan al elegirlos. */
export interface CatalogoParaChat {
  clase: "web" | "link";
  id: string;
  nombre: string;
  url: string;
}

/** Un producto encontrado al buscar: su nombre y su precio ya con IVA (ticket 1666: compartir producto en cualquier chat). */
export interface ProductoParaChat {
  id: string;
  nombre: string;
  precio: number | null;
}

/**
 * Botón «Compartir catálogo o producto» del cuadro de escribir. Lista los catálogos web publicados y los catálogos
 * por link vigentes del comercio, y deja buscar un producto; al elegir uno pone su nombre y su enlace (o el nombre y
 * el precio del producto) donde está el cursor. Solo inserta texto: la persona lo revisa y envía como cualquier mensaje.
 * Es el mismo botón en el chat de WhatsApp y en el de Instagram, Facebook, TikTok, Telegram y el chat web.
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

  // Búsqueda de productos (el servidor pide mínimo dos letras y filtra por la empresa de la sesión).
  termino = "";
  productos: ProductoParaChat[] = [];
  buscando = false;
  falloBusqueda = false;
  buscado = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private busquedaVigente = 0;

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
    this.limpiarBusqueda();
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

  /** Escribe en el buscador: espera un momento a que termine de teclear y consulta (la última respuesta es la que vale). */
  alEscribirBusqueda(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    const t = this.termino.trim();
    this.busquedaVigente += 1;
    if (t.length < 2) {
      this.productos = [];
      this.buscando = false;
      this.buscado = false;
      this.falloBusqueda = false;
      return;
    }
    this.temporizador = setTimeout(() => this.buscarProductos(t), 300);
  }

  private buscarProductos(t: string): void {
    const turno = ++this.busquedaVigente;
    this.buscando = true;
    this.falloBusqueda = false;
    this.sitios.buscarProductos(t).subscribe({
      next: (r) => {
        if (turno !== this.busquedaVigente) return;
        this.buscando = false;
        this.buscado = true;
        this.productos = (r?.products || []).slice(0, 8).map((p) => this.aProducto(p)).filter((p) => !!p.nombre);
      },
      error: () => {
        if (turno !== this.busquedaVigente) return;
        this.buscando = false;
        this.buscado = true;
        this.falloBusqueda = true;
        this.productos = [];
      },
    });
  }

  private aProducto(p: ProductoCatalogo): ProductoParaChat {
    const precio = Number(p.precio?.precioUnitarioConIva);
    return { id: p.cd, nombre: String(p.crearProducto?.titulo || "").trim(), precio: Number.isFinite(precio) && precio > 0 ? precio : null };
  }

  precioTexto(p: ProductoParaChat): string {
    return p.precio === null ? "" : `$ ${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(p.precio)}`;
  }

  /** Producto elegido: su nombre y su precio quedan donde está el cursor. */
  alElegirProducto(p: ProductoParaChat): void {
    const precio = this.precioTexto(p);
    this.elegir.emit(precio ? `${p.nombre} — ${precio}` : p.nombre);
    this.cerrar(false);
  }

  private limpiarBusqueda(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    this.busquedaVigente += 1;
    this.termino = "";
    this.productos = [];
    this.buscando = false;
    this.buscado = false;
    this.falloBusqueda = false;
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
