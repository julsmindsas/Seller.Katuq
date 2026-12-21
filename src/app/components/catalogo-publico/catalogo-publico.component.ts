import { Component, OnDestroy, OnInit } from "@angular/core";
import { Meta } from "@angular/platform-browser";
import { ActivatedRoute } from "@angular/router";
import {
  PRODUCTOS_POR_PAGINA,
  agruparPorCategoria,
  conBuscador as conBuscadorDe,
  conSecciones as conSeccionesDe,
  idSeccion,
  paginar,
  temaEfectivo,
} from "./catalogo-publico.presentacion";
import {
  CatalogoPublicoProducto,
  CatalogoPublicoService,
  CatalogoPublicoView,
  InfoCatalogoV3,
} from "./catalogo-publico.service";

interface LineaCarrito {
  producto: CatalogoPublicoProducto;
  cantidad: number;
}

/**
 * Vitrina pública de un catálogo (D-141). La abre el comprador desde el link
 * del vendedor, sin login.
 *
 * El total que se muestra es una referencia para que el comprador sepa en qué
 * orden de magnitud está: la cifra que vale es la de la cotización que calcula
 * el backend. Al enviar solo viajan producto y cantidad.
 */
@Component({
  selector: "app-catalogo-publico",
  templateUrl: "./catalogo-publico.component.html",
  styleUrls: ["./catalogo-publico.component.scss"],
})
export class CatalogoPublicoComponent implements OnInit, OnDestroy {
  cargando = true;
  error: string | null = null;
  catalogo: CatalogoPublicoView | null = null;

  carrito: LineaCarrito[] = [];
  mostrandoCarrito = false;
  /** Filtro local: la vitrina ya trae todos los productos, no hace falta ir al servidor. */
  filtro = "";

  // Datos de contacto
  nombre = "";
  telefono = "";
  email = "";
  mensaje = "";

  enviando = false;
  errorEnvio: string | null = null;
  referencia: string | null = null;

  /** KCAT-E2: con `resultado: "pedido"` la página es el catálogo de pedidos (carrito, checkout, seguimiento). */
  v3: InfoCatalogoV3 | null = null;
  token = "";
  /** KCAT-E2.8: contacto del comercio cuando el catálogo no está disponible (410). */
  contactoWhatsapp = "";

  // ── KCAT-E5: tema y modo (solo con `catalogo.presentacion`) ───────────────
  pagina = 1;
  /** Secciones cerradas por el comprador (en «muchas categorías» arrancan cerradas todas menos la primera). */
  private abiertas = new Map<string, boolean>();
  readonly idSeccion = idSeccion;
  readonly porPagina = PRODUCTOS_POR_PAGINA;

  constructor(
    private route: ActivatedRoute,
    private service: CatalogoPublicoService,
    private meta: Meta
  ) {}

  ngOnInit(): void {
    // Ticket 1390 (E2.11): el catálogo se comparte por link y no debe salir en buscadores.
    // Va antes de pedir el catálogo para cubrir también el link inválido, el 404 y el error.
    this.meta.updateTag({ name: "robots", content: "noindex" });
    this.token = this.route.snapshot.paramMap.get("token") || "";
    if (!this.token) {
      this.cargando = false;
      this.error = "Este enlace no es válido.";
      return;
    }
    // KCAT-E2: primero se pregunta cómo está configurado. Solo «pedido» usa la pantalla nueva; todo lo demás (los
    // catálogos de siempre, con resultado cotización) sigue por el camino de antes, sin cambios.
    this.service.info(this.token).subscribe({
      next: (r) => {
        if (r?.data?.resultado === "pedido") { this.v3 = r.data; this.cargando = false; }
        else this.cargarVitrina();
      },
      error: (e) => {
        if (e?.status === 410) {
          this.cargando = false;
          const motivo = e?.error?.motivo;
          const w = String(e?.error?.whatsapp || "").replace(/[^0-9]/g, "");
          this.contactoWhatsapp = w ? `https://wa.me/${w}` : "";
          this.error = motivo === "programado" ? "Este catálogo aún no está disponible." : motivo === "vencido" ? "Este catálogo ya venció." : "Este catálogo no está disponible por ahora.";
        } else this.cargarVitrina();
      },
    });
  }

  private cargarVitrina(): void {
    this.service.getPublico(this.token).subscribe({
      next: (r) => {
        this.catalogo = r?.data || null;
        this.cargando = false;
        if (!this.catalogo?.productos?.length) {
          this.error = "Este catálogo no tiene productos disponibles por ahora.";
        }
      },
      error: (e) => {
        this.cargando = false;
        // 404 es el caso normal de un catálogo apagado o vencido, no un fallo.
        this.error =
          e?.status === 404
            ? "Este catálogo ya no está disponible."
            : "No pudimos cargar el catálogo. Intenta de nuevo en un momento.";
      },
    });
  }

  ngOnDestroy(): void {
    // index.html no trae meta robots: se quita para no dejarla pegada en otra ruta.
    this.meta.removeTag('name="robots"');
  }

  /** Productos que pasan el filtro, por título o referencia. */
  get productosFiltrados(): CatalogoPublicoProducto[] {
    const todos = this.catalogo?.productos || [];
    const texto = this.filtro.trim().toLowerCase();
    if (!texto) return todos;
    return todos.filter(
      (p) =>
        p.titulo.toLowerCase().includes(texto) ||
        (p.referencia || "").toLowerCase().includes(texto)
    );
  }

  get modo(): string {
    return this.catalogo?.presentacion?.modo || "";
  }

  get tema(): "grilla" | "lista-rapida" | "tabla-mayorista" {
    const t = this.catalogo?.presentacion?.tema || "grilla";
    return temaEfectivo(t, this.modo as any);
  }

  get conBuscador(): boolean {
    return conBuscadorDe(this.modo as any);
  }

  get grupos() {
    return agruparPorCategoria(this.productosFiltrados);
  }

  get conSecciones(): boolean {
    return conSeccionesDe(this.modo as any, this.grupos.length);
  }

  /** Chips para saltar a una categoría: con más de una categoría y fuera de «pocos productos». */
  get conChips(): boolean {
    return this.modo !== "few" && this.modo !== "single" && this.grupos.length > 1 && this.conSecciones;
  }

  /** Solo «muchas categorías» se pliega. */
  get colapsables(): boolean {
    return this.modo === "many_categories";
  }

  get paginado(): { items: CatalogoPublicoProducto[]; paginas: number; pagina: number } {
    // Solo «muchos productos» se pagina; en los demás modos se ve la lista completa.
    if (this.modo !== "many_products") {
      return { items: this.productosFiltrados, paginas: 1, pagina: 1 };
    }
    return paginar(this.productosFiltrados, this.pagina, this.porPagina);
  }

  cambiarFiltro(valor: string): void {
    this.filtro = valor;
    this.pagina = 1;
  }

  irAPagina(n: number): void {
    this.pagina = n;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  cerrada(nombre: string): boolean {
    if (!this.colapsables || this.filtro.trim()) return false;
    const guardada = this.abiertas.get(nombre);
    if (guardada !== undefined) return !guardada;
    return this.grupos[0]?.nombre !== nombre;
  }

  alternar(nombre: string): void {
    this.abiertas.set(nombre, this.cerrada(nombre));
  }

  irA(nombre: string): void {
    this.abiertas.set(nombre, true);
    setTimeout(() => document.getElementById(idSeccion(nombre))?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  /** Un solo producto: «Pedir» lo agrega (si aún no está) y abre el pedido. */
  pedirUnico(producto: CatalogoPublicoProducto): void {
    if (this.cantidadDe(producto) === 0) this.agregar(producto);
    this.mostrandoCarrito = true;
  }

  // ── Carrito ────────────────────────────────────────────────────────────────

  cantidadDe(producto: CatalogoPublicoProducto): number {
    return this.carrito.find((l) => l.producto.productoId === producto.productoId)?.cantidad || 0;
  }

  agregar(producto: CatalogoPublicoProducto): void {
    const linea = this.carrito.find((l) => l.producto.productoId === producto.productoId);
    if (linea) {
      linea.cantidad++;
    } else {
      this.carrito.push({ producto, cantidad: 1 });
    }
  }

  quitar(producto: CatalogoPublicoProducto): void {
    const i = this.carrito.findIndex((l) => l.producto.productoId === producto.productoId);
    if (i === -1) return;
    if (this.carrito[i].cantidad > 1) {
      this.carrito[i].cantidad--;
    } else {
      this.carrito.splice(i, 1);
    }
  }

  vaciar(): void {
    this.carrito = [];
    this.mostrandoCarrito = false;
  }

  get totalItems(): number {
    return this.carrito.reduce((t, l) => t + l.cantidad, 0);
  }

  /** Estimado para orientar al comprador; la cifra oficial la calcula Katuq. */
  get totalEstimado(): number {
    return this.carrito.reduce((t, l) => t + l.producto.precioConIva * l.cantidad, 0);
  }

  get puedeEnviar(): boolean {
    const tieneContacto = !!this.telefono.trim() || !!this.email.trim();
    return !this.enviando && this.carrito.length > 0 && !!this.nombre.trim() && tieneContacto;
  }

  // ── Envío ──────────────────────────────────────────────────────────────────

  enviar(): void {
    if (!this.puedeEnviar) return;
    this.enviando = true;
    this.errorEnvio = null;
    this.service
      .enviarSolicitud(this.token, {
        nombre: this.nombre.trim(),
        telefono: this.telefono.trim() || undefined,
        email: this.email.trim() || undefined,
        mensaje: this.mensaje.trim() || undefined,
        // Solo producto y cantidad: ningún precio sale del navegador.
        items: this.carrito.map((l) => ({
          productoId: l.producto.productoId,
          cantidad: l.cantidad,
        })),
      })
      .subscribe({
        next: (r) => {
          this.enviando = false;
          if (r?.success) {
            this.referencia = r.data?.referencia || "";
            this.carrito = [];
          } else {
            this.errorEnvio = r?.message || "No pudimos registrar tu solicitud.";
          }
        },
        error: (e) => {
          this.enviando = false;
          this.errorEnvio =
            e?.error?.message || "No pudimos registrar tu solicitud. Intenta de nuevo.";
        },
      });
  }
}
