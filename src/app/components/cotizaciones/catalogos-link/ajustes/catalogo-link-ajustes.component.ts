import { Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges } from "@angular/core";
import { Subject, debounceTime, takeUntil } from "rxjs";
import { ToastrService } from "ngx-toastr";
import { CatalogosLinkService } from "../catalogos-link.service";
import { CatalogoLink, ClienteCrm, ConfigCatalogo, NodoCategoria, OpcionesCatalogo, PreviaSeleccion, ResultadoCatalogo, SeleccionCatalogo, StockModo } from "../catalogo-link.modelos";
import { mensajeDeError } from "../catalogo-link.errores";

interface FilaCategoria { nombre: string; clave: string; nivel: number; }

/**
 * KCAT-E2 · Ajustes del catálogo por link (v3): si recibe pedidos o cotizaciones, qué productos entran por categoría,
 * lista de precios, pedido mínimo, entrega, medios de pago, vigencia, WhatsApp, comercial, enlace corto y reserva.
 *
 * Solo escribe en `/v1/catalogos/:id/config`. Un catálogo que no se toca aquí sigue comportándose como siempre.
 */
@Component({
  selector: "app-catalogo-link-ajustes",
  templateUrl: "./catalogo-link-ajustes.component.html",
  styleUrls: ["./catalogo-link-ajustes.component.scss"],
})
export class CatalogoLinkAjustesComponent implements OnInit, OnChanges, OnDestroy {
  @Input() catalogo!: CatalogoLink;
  @Output() guardado = new EventEmitter<void>();

  opciones: OpcionesCatalogo | null = null;
  cargando = true;
  guardando = false;
  error = "";
  filas: FilaCategoria[] = [];

  resultado: ResultadoCatalogo = "cotizacion";
  modoSeleccion: "estatico" | "dinamico" = "estatico";
  categorias = new Set<string>();
  excluidos: string[] = [];
  listaPreciosId = "";
  pedidoMinimo: number | null = null;
  domicilio = true;
  recoge = false;
  medios = new Set<string>();
  stockModo: StockModo = "ocultar-agotados";
  sinInventario = false;
  repartoVendedores = false;
  colecciones = false;
  inicia = "";
  whatsapp = "";
  mensajeWhatsapp = "";
  sellerId = "";
  slug = "";
  reservaHoras: number | null = null;
  cuotasDesde: number | null = null;
  cuotasMeses: number | null = null;
  previa: PreviaSeleccion | null = null;
  /** Ticket 1390 (E2): link de un cliente concreto (usa su lista de precios) y productos excluidos elegidos con el selector. */
  destinatarioId = "";
  destinatarioNombre = "";
  eligiendoExcluidos = false;

  private cambioSeleccion = new Subject<void>();
  private destruir = new Subject<void>();

  constructor(private service: CatalogosLinkService, private toastr: ToastrService) {}

  ngOnInit(): void {
    this.cambioSeleccion.pipe(debounceTime(350), takeUntil(this.destruir)).subscribe(() => this.calcularPrevia());
    this.service.opciones().subscribe({
      next: (r) => {
        this.opciones = r.data;
        this.filas = this.aplanar(r.data.categorias, 0);
        this.cargando = false;
        this.calcularPrevia();
      },
      error: (e) => { this.cargando = false; this.error = mensajeDeError(e, "No pudimos cargar las opciones."); },
    });
  }

  ngOnChanges(c: SimpleChanges): void {
    if (c["catalogo"] && this.catalogo) this.llenar(this.catalogo);
  }

  ngOnDestroy(): void { this.destruir.next(); this.destruir.complete(); }

  private aplanar(nodos: NodoCategoria[], nivel: number): FilaCategoria[] {
    return nodos.flatMap((n) => [{ nombre: n.nombre, clave: n.clave, nivel }, ...this.aplanar(n.hijos, nivel + 1)]);
  }

  private llenar(c: CatalogoLink): void {
    this.resultado = c.resultado || "cotizacion";
    this.modoSeleccion = c.seleccion?.modo || "estatico";
    this.categorias = new Set(c.seleccion?.categorias || []);
    this.excluidos = [...(c.seleccion?.excluidos || [])];
    this.listaPreciosId = c.listaPreciosId || "";
    this.pedidoMinimo = c.pedidoMinimo || null;
    this.domicilio = c.entrega ? c.entrega.domicilio : true;
    this.recoge = c.entrega ? c.entrega.recoge : false;
    this.medios = new Set(c.mediosPago || []);
    this.stockModo = c.stockModo || "ocultar-agotados";
    this.sinInventario = c.sinInventario === true;
    this.repartoVendedores = c.repartoVendedores === true;
    this.colecciones = c.colecciones === true;
    this.inicia = c.inicia ? c.inicia.slice(0, 10) : "";
    this.whatsapp = c.whatsapp || "";
    this.mensajeWhatsapp = c.mensajeWhatsapp || "";
    this.sellerId = c.sellerId || "";
    this.slug = c.slug || "";
    this.reservaHoras = c.reservaHoras || null;
    this.cuotasDesde = c.cuotas?.desde || null;
    this.cuotasMeses = c.cuotas?.meses || null;
    this.destinatarioId = c.destinatarioId || "";
    this.destinatarioNombre = "";
    if (this.destinatarioId) this.service.cliente(this.destinatarioId).subscribe({ next: (cl) => (this.destinatarioNombre = cl.nombre), error: () => (this.destinatarioNombre = "Cliente elegido") });
  }

  get esPedido(): boolean { return this.resultado === "pedido"; }

  alternarCategoria(clave: string, marcada: boolean): void {
    if (marcada) this.categorias.add(clave); else this.categorias.delete(clave);
    this.cambioSeleccion.next();
  }

  alternarMedio(id: string, marcado: boolean): void {
    if (marcado) this.medios.add(id); else this.medios.delete(id);
  }

  elegirDestinatario(c: ClienteCrm): void { this.destinatarioId = c.cd; this.destinatarioNombre = c.nombre; }
  quitarDestinatario(): void { this.destinatarioId = ""; this.destinatarioNombre = ""; }
  excluidosElegidos(ids: string[]): void { this.excluidos = [...ids]; this.eligiendoExcluidos = false; this.cambioSeleccion.next(); }

  quitarExclusiones(): void { this.excluidos = []; this.cambioSeleccion.next(); }

  private seleccion(): SeleccionCatalogo {
    return { modo: this.modoSeleccion, categorias: [...this.categorias], productoIds: this.catalogo?.seleccion?.productoIds || this.catalogo?.productoIds || [], excluidos: this.excluidos };
  }

  calcularPrevia(): void {
    if (!this.categorias.size && !this.excluidos.length) { this.previa = null; return; }
    this.service.previa(this.seleccion()).subscribe({ next: (r) => (this.previa = r.data), error: () => (this.previa = null) });
  }

  guardar(): void {
    if (!this.domicilio && !this.recoge) { this.toastr.warning("Elige al menos una forma de entrega."); return; }
    const cfg: ConfigCatalogo = {
      resultado: this.resultado,
      listaPreciosId: this.listaPreciosId || null,
      destinatarioId: this.destinatarioId || null,
      pedidoMinimo: this.pedidoMinimo && this.pedidoMinimo > 0 ? this.pedidoMinimo : null,
      entrega: { domicilio: this.domicilio, recoge: this.recoge },
      mediosPago: this.medios.size ? [...this.medios] : null,
      stockModo: this.stockModo,
      sinInventario: this.sinInventario ? true : null,
      repartoVendedores: this.repartoVendedores ? true : null,
      colecciones: this.colecciones ? true : null,
      inicia: this.inicia ? new Date(`${this.inicia}T00:00:00`).toISOString() : null,
      whatsapp: this.whatsapp.trim() || null,
      mensajeWhatsapp: this.mensajeWhatsapp.trim() || null,
      sellerId: this.sellerId || null,
      slug: this.slug.trim().toLowerCase() || null,
      reservaHoras: this.reservaHoras && this.reservaHoras > 0 ? this.reservaHoras : null,
      cuotas: this.cuotasDesde || this.cuotasMeses ? { desde: this.cuotasDesde || null, meses: this.cuotasMeses || null } : null,
    };
    if (this.categorias.size || this.excluidos.length || this.modoSeleccion === "dinamico") cfg.seleccion = this.seleccion();
    this.guardando = true;
    this.service.guardarConfig(this.catalogo.id, cfg).subscribe({
      next: () => { this.guardando = false; this.toastr.success("Ajustes guardados."); this.guardado.emit(); },
      error: (e) => { this.guardando = false; this.toastr.error(mensajeDeError(e, "No pudimos guardar los ajustes.")); },
    });
  }
}
