import { Component, OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subject, takeUntil } from "rxjs";
import { ToastrService } from "ngx-toastr";
import Swal from "sweetalert2";
import { CatalogosLinkService } from "../catalogos-link.service";
import { SitiosService } from "../../../sitios/sitios.service";
import { CatalogoLink, EstadoCatalogo, MAX_PRODUCTOS_CATALOGO, ProductoVitrina, TEMAS_LINK } from "../catalogo-link.modelos";
import {
  ETIQUETA_ESTADO,
  armarLink,
  cambiosCatalogo,
  cambiosPresentacion,
  catalogoVencido,
  datosParaDuplicar,
  diaLocal,
  estadoCatalogo,
  finDelDia,
  nombreArchivoQr,
} from "../catalogo-link.reglas";
import { mensajeDeError } from "../catalogo-link.errores";
import { imagenDeProducto, urlImagenAbsoluta, IMAGEN_PRODUCTO_POR_DEFECTO } from "../../../../shared/utils/imagen-producto";
import { CompanyFeaturesService } from "../../../../shared/services/company-features.service";
import { idsParaUniformar } from "../../../productos/fotos-uniformes/fotos-uniformes-entradas";

/**
 * Crear y administrar un catálogo por link (D-416). Misma pantalla para `nuevo` y para uno
 * existente: los datos y los productos se editan en el mismo formulario; el link y el
 * interruptor de prendido solo existen una vez creado.
 *
 * Solo escribe en el catálogo (`/v1/catalogos`): productos, precios e inventario se leen.
 */
@Component({
  selector: "app-catalogo-link-detalle",
  templateUrl: "./catalogo-link-detalle.component.html",
  styleUrls: ["./catalogo-link-detalle.component.scss"],
})
export class CatalogoLinkDetalleComponent implements OnInit, OnDestroy {
  esNuevo = false;
  catalogo: CatalogoLink | null = null;

  cargando = false;
  error = "";
  guardando = false;
  generandoLink = false;
  cambiandoEstado = false;
  descargandoQr = false;
  duplicando = false;

  // Formulario
  nombre = "";
  descripcion = "";
  vence = "";
  productoIds: string[] = [];
  /** KCAT-E5: tema y modo elegidos ("" = como siempre). */
  tema = "";
  modo = "";
  readonly temas = TEMAS_LINK;
  readonly modos = [
    { id: "", nombre: "Como está" },
    { id: "auto", nombre: "Automático (según el tamaño)" },
    { id: "single", nombre: "Un solo producto" },
    { id: "few", nombre: "Pocos productos" },
    { id: "few_categories", nombre: "Pocas categorías" },
    { id: "many_categories", nombre: "Muchas categorías" },
    { id: "many_products", nombre: "Muchos productos" },
  ];
  /** Productos para pintar, en el orden de `productoIds`. */
  productos: ProductoVitrina[] = [];
  resolviendoProductos = false;
  eligiendo = false;
  /** TX-37 · 7.12: diálogo «Uniformar fotos» abierto con los productos del catálogo guardado, o null. */
  fotosUniformes: string[] | null = null;

  readonly maximo = MAX_PRODUCTOS_CATALOGO;
  readonly etiqueta = ETIQUETA_ESTADO;
  readonly hoy = diaLocal(new Date().toISOString());
  readonly imagenPorDefecto = IMAGEN_PRODUCTO_POR_DEFECTO;

  private destruir = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private service: CatalogosLinkService,
    private sitios: SitiosService,
    private toastr: ToastrService,
    private features: CompanyFeaturesService,
  ) {}

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntil(this.destruir)).subscribe((params) => {
      const id = params.get("id") || "";
      this.esNuevo = id === "nuevo";
      if (this.esNuevo) {
        this.catalogo = null;
        this.llenarFormulario(null);
      } else {
        this.cargar(id);
      }
    });
  }

  ngOnDestroy(): void {
    this.destruir.next();
    this.destruir.complete();
  }

  // ── Carga ──────────────────────────────────────────────────────────────────

  cargar(id = this.catalogo?.id || this.route.snapshot.paramMap.get("id") || ""): void {
    this.cargando = true;
    this.error = "";
    this.service.obtener(id).subscribe({
      next: (res) => {
        this.cargando = false;
        this.catalogo = res.data;
        this.llenarFormulario(res.data);
      },
      error: (err) => {
        this.cargando = false;
        this.error =
          err?.status === 404
            ? "Este catálogo no existe o es de otra empresa. Vuelve a la lista y ábrelo desde ahí."
            : mensajeDeError(err, "No pudimos abrir el catálogo. Intenta de nuevo en un momento.");
      },
    });
  }

  // ── KCAT-E4 (ticket 1393): Opttia toma pedidos y «Redactar con Opttia» ──────────────────────────────

  redactando = false;
  guardandoKai = false;

  /** Pide una sugerencia de descripción a Opttia; queda en el campo para editarla antes de guardar. */
  redactarDescripcion(): void {
    if (this.redactando) return;
    this.redactando = true;
    this.sitios.redactar("descripcion_catalogo", { catalogo: this.nombre.trim(), instruccion: this.descripcion.trim() }).subscribe({
      next: (r) => {
        this.descripcion = r.data.texto;
        this.redactando = false;
        this.toastr.info("Revisa el texto y edítalo si quieres. Se guarda cuando pulses Guardar.");
      },
      error: (err) => {
        this.redactando = false;
        this.toastr.error(mensajeDeError(err, "Opttia no pudo redactar ahora. Intenta de nuevo."));
      },
    });
  }

  /** Enciende o apaga «Opttia toma pedidos» de inmediato (no espera al botón Guardar del formulario). */
  alternarKai(): void {
    if (!this.catalogo || this.guardandoKai) return;
    const encender = this.catalogo.kaiPedidos !== true;
    this.guardandoKai = true;
    this.service.editar(this.catalogo.id, { kaiPedidos: encender }).subscribe({
      next: () => {
        this.guardandoKai = false;
        if (this.catalogo) this.catalogo = { ...this.catalogo, kaiPedidos: encender || undefined };
        this.toastr.success(encender ? "Opttia ya puede tomar pedidos en este catálogo." : "Opttia dejó de tomar pedidos en este catálogo.");
      },
      error: (err) => {
        this.guardandoKai = false;
        this.toastr.error(mensajeDeError(err, "No pudimos cambiarlo. Intenta de nuevo."));
      },
    });
  }

  private llenarFormulario(cat: CatalogoLink | null): void {
    this.nombre = cat?.nombre || "";
    this.descripcion = cat?.descripcion || "";
    this.vence = diaLocal(cat?.fechaVencimiento);
    this.productoIds = [...(cat?.productoIds || [])];
    this.tema = cat?.tema || "";
    this.modo = cat?.modoPresentacion || "";
    this.productos = this.ordenar(cat?.productos || [], this.productoIds);
  }

  /** El backend devuelve los productos en el orden en que los lee; se respeta el del catálogo. */
  private ordenar(productos: ProductoVitrina[], ids: string[]): ProductoVitrina[] {
    const porId = new Map(productos.map((p) => [p.productoId, p]));
    return ids.map((id) => porId.get(id)).filter(Boolean) as ProductoVitrina[];
  }

  // ── Estado y link ──────────────────────────────────────────────────────────

  get estado(): EstadoCatalogo | null {
    return this.catalogo ? estadoCatalogo(this.catalogo) : null;
  }

  get link(): string {
    return armarLink(this.catalogo?.publicToken, window.location.origin);
  }

  generarLink(): void {
    if (!this.catalogo) return;
    this.generandoLink = true;
    this.service.generarLink(this.catalogo.id).subscribe({
      next: (res) => {
        this.generandoLink = false;
        if (this.catalogo && res.data?.token) this.catalogo = { ...this.catalogo, publicToken: res.data.token };
      },
      error: (err) => {
        this.generandoLink = false;
        this.toastr.error(mensajeDeError(err, "No pudimos generar el link. Intenta de nuevo."));
      },
    });
  }

  copiarLink(): void {
    const link = this.link;
    if (!link) return;
    const avisar = () => this.toastr.success("Link copiado. Pégalo donde quieras compartirlo.");
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(avisar, () => this.copiarConRespaldo(link, avisar));
    } else {
      this.copiarConRespaldo(link, avisar);
    }
  }

  private copiarConRespaldo(texto: string, avisar: () => void): void {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(campo);
    if (ok) avisar();
    else this.toastr.warning("No pudimos copiar solos. Selecciona el link y cópialo a mano.");
  }

  /**
   * Ticket 1390 (E2.4): el QR del mismo link de «Copiar», en PNG, para la vitrina, el empaque o la
   * mesa. Se genera en el navegador, igual que el de encuestas y sitios: no llama al backend.
   */
  async descargarQr(): Promise<void> {
    const link = this.link;
    if (!link || this.descargandoQr) return;
    this.descargandoQr = true;
    try {
      const QRCode = await import("qrcode");
      const datos = await QRCode.toDataURL(link, {
        width: 720, margin: 2, errorCorrectionLevel: "M", color: { dark: "#211F3A", light: "#FFFFFF" },
      });
      const a = document.createElement("a");
      a.href = datos;
      a.download = nombreArchivoQr(this.catalogo?.nombre, this.catalogo?.publicToken);
      a.click();
    } catch {
      this.toastr.error("No pudimos generar el QR. Intenta de nuevo.");
    } finally {
      this.descargandoQr = false;
    }
  }

  get linkWhatsapp(): string {
    const texto = `${this.catalogo?.nombre || "Mi catálogo"}: ${this.link}`;
    return `https://wa.me/?text=${encodeURIComponent(texto)}`;
  }

  /** Apagar se confirma porque el link deja de abrir para todos los que lo tengan. */
  async alternarActivo(): Promise<void> {
    if (!this.catalogo || this.cambiandoEstado) return;
    const activo = !this.catalogo.activo;

    if (!activo) {
      const r = await Swal.fire({
        title: "¿Apagar este catálogo?",
        text: "El link deja de abrir para todos los que lo tengan. Puedes volver a prenderlo cuando quieras.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Sí, apagar",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#5F3FE0",
        reverseButtons: true,
      });
      if (!r.isConfirmed) return;
    }

    this.cambiandoEstado = true;
    this.service.editar(this.catalogo.id, { activo }).subscribe({
      next: () => {
        this.cambiandoEstado = false;
        if (!this.catalogo) return;
        this.catalogo = { ...this.catalogo, activo };
        if (activo && catalogoVencido(this.catalogo)) {
          this.toastr.warning("Quedó prendido, pero ya venció: cambia la fecha de vencimiento para que el link vuelva a abrir.");
        } else {
          this.toastr.success(activo ? "Catálogo prendido: el link ya abre." : "Catálogo apagado: el link ya no abre.");
        }
      },
      error: (err) => {
        this.cambiandoEstado = false;
        this.toastr.error(mensajeDeError(err, "No pudimos cambiar el estado. Intenta de nuevo."));
      },
    });
  }

  // ── Productos ──────────────────────────────────────────────────────────────

  get ocultos(): number {
    return this.productos.filter((p) => !p.disponible).length;
  }

  productosElegidos(ids: string[]): void {
    this.eligiendo = false;
    if (ids.length > this.maximo) {
      this.toastr.warning(`Un catálogo admite hasta ${this.maximo} productos.`);
      ids = ids.slice(0, this.maximo);
    }
    this.productoIds = ids;
    this.resolverProductos(ids);
  }

  quitarProducto(id: string): void {
    this.productoIds = this.productoIds.filter((x) => x !== id);
    this.productos = this.productos.filter((p) => p.productoId !== id);
  }

  /** Para pintar la selección antes de guardar; al guardar se relee del backend. */
  private resolverProductos(ids: string[]): void {
    const conocidos = new Map(this.productos.map((p) => [p.productoId, p]));
    const faltan = ids.filter((id) => !conocidos.has(id));
    if (!faltan.length) {
      this.productos = this.ordenar([...conocidos.values()], ids);
      return;
    }
    this.resolviendoProductos = true;
    this.sitios.productosPorIds(faltan).subscribe({
      next: (res) => {
        this.resolviendoProductos = false;
        (res.products || []).forEach((p: any) => conocidos.set(p.cd, this.aVitrina(p)));
        this.productos = this.ordenar([...conocidos.values()], ids);
      },
      error: () => {
        this.resolviendoProductos = false;
        this.productos = this.ordenar([...conocidos.values()], ids);
        this.toastr.warning("Quedaron elegidos, pero no pudimos mostrar su foto y precio. Se verán al guardar.");
      },
    });
  }

  /** Misma regla de disponibilidad que la vitrina (`utils/vitrinaProducto.js`). */
  private aVitrina(p: any): ProductoVitrina {
    const disp = p.disponibilidad || {};
    return {
      productoId: p.cd,
      titulo: p.crearProducto?.titulo || "Sin nombre",
      referencia: p.identificacion?.referencia || "",
      imagen: imagenDeProducto(p, ""),
      precioConIva: Number(p.precio?.precioUnitarioConIva || 0),
      disponible: disp.inventariable === false ? true : Number(disp.cantidadDisponible || 0) > 0,
    };
  }

  imagen(p: ProductoVitrina): string {
    return urlImagenAbsoluta(p.imagen) || this.imagenPorDefecto;
  }

  precio(valor: number | undefined): string {
    return (valor || 0).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
  }

  // ── Uniformar fotos (TX-37 · 7.12; solo con la bandera productPhotoUniform) ─

  get fotosUniformesActiva(): boolean {
    return !!this.catalogo && !this.esNuevo && this.features.isEnabled("productPhotoUniform");
  }

  /** El botón sale solo si el catálogo guardado tiene productos: sin ellos no hay qué uniformar. */
  get hayProductosParaUniformar(): boolean {
    return idsParaUniformar(this.catalogo?.productoIds).length > 0;
  }

  /**
   * Solo con el catálogo guardado: con cambios sin guardar, recargar al cerrar los perdería, así
   * que se avisa con un mensaje visible (también en el celular) y no se abre.
   * Hasta 200 productos (MAX_PRODUCTOS_CATALOGO): más de 100 es una serie de 2 lotes.
   */
  abrirFotosUniformes(): void {
    if (!this.fotosUniformesActiva) return;
    const ids = idsParaUniformar(this.catalogo?.productoIds);
    if (!ids.length) return;
    if (this.hayCambios) {
      this.toastr.warning("Guarda los cambios antes de uniformar las fotos.");
      return;
    }
    this.fotosUniformes = ids;
  }

  /** Al cerrar con cambios, se vuelve a leer el catálogo para mostrar las fotos nuevas. */
  cerrarFotosUniformes(evento: { cambio: boolean }): void {
    this.fotosUniformes = null;
    if (evento && evento.cambio && this.catalogo) this.cargar(this.catalogo.id);
  }

  // ── Guardar ────────────────────────────────────────────────────────────────

  get faltante(): string {
    if (!this.nombre.trim()) return "Ponle un nombre al catálogo.";
    if (!this.productoIds.length) return "Elige al menos un producto.";
    if (this.productoIds.length > this.maximo) return `Un catálogo admite hasta ${this.maximo} productos.`;
    return "";
  }

  private get cambios() {
    if (!this.catalogo) return {};
    return {
      ...cambiosCatalogo(this.catalogo, {
        nombre: this.nombre,
        descripcion: this.descripcion,
        fechaVencimiento: finDelDia(this.vence),
        productoIds: this.productoIds,
      }),
      ...cambiosPresentacion(this.catalogo, this.tema, this.modo),
    };
  }

  get hayCambios(): boolean {
    return this.esNuevo || Object.keys(this.cambios).length > 0;
  }

  get puedeGuardar(): boolean {
    return !this.guardando && !this.faltante && this.hayCambios;
  }

  guardar(): void {
    if (!this.puedeGuardar) return;
    this.guardando = true;

    if (this.esNuevo) {
      this.service
        .crear({
          nombre: this.nombre.trim(),
          descripcion: this.descripcion.trim(),
          fechaVencimiento: finDelDia(this.vence),
          productoIds: this.productoIds,
          ...(this.tema ? { tema: this.tema as any } : {}),
          ...(this.modo ? { modoPresentacion: this.modo } : {}),
        })
        .subscribe({
          next: (res) => {
            this.guardando = false;
            this.toastr.success("Catálogo creado. Genera el link para compartirlo.");
            this.router.navigate(["/cotizaciones/catalogos", res.data.id], { replaceUrl: true });
          },
          error: (err) => {
            this.guardando = false;
            this.toastr.error(mensajeDeError(err, "No pudimos crear el catálogo. Intenta de nuevo."));
          },
        });
      return;
    }

    const id = this.catalogo!.id;
    this.service.editar(id, this.cambios).subscribe({
      next: () => {
        this.guardando = false;
        this.toastr.success("Cambios guardados. El link sigue siendo el mismo.");
        this.cargar(id);
      },
      error: (err) => {
        this.guardando = false;
        this.toastr.error(mensajeDeError(err, "No pudimos guardar los cambios. Intenta de nuevo."));
      },
    });
  }

  // ── Duplicar (ticket 1395, E7.5) ───────────────────────────────────────────

  /**
   * Crea una copia del catálogo guardado con el mismo `crear` de «Nuevo catálogo»: sin link, sin
   * vistas ni pedidos, a nombre de quien la crea. Con cambios sin guardar no se duplica, para no
   * copiar algo distinto de lo que se ve en pantalla.
   */
  async duplicar(): Promise<void> {
    if (!this.catalogo || this.esNuevo || this.duplicando) return;
    if (this.hayCambios) {
      this.toastr.warning("Guarda o descarta los cambios antes de duplicar el catálogo.");
      return;
    }
    const datos = datosParaDuplicar(this.catalogo);
    const r = await Swal.fire({
      title: "¿Duplicar este catálogo?",
      text:
        `Se crea «${datos.nombre}» con los mismos ${datos.productoIds?.length || 0} productos, sin link y a tu nombre. ` +
        "El catálogo original y su link no cambian.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, duplicar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
      reverseButtons: true,
    });
    if (!r.isConfirmed) return;

    this.duplicando = true;
    this.service.crear(datos).subscribe({
      next: (res) => {
        this.duplicando = false;
        this.toastr.success("Copia creada. Cambia lo que necesites y genera su link para compartirla.");
        this.router.navigate(["/cotizaciones/catalogos", res.data.id]);
      },
      error: (err) => {
        this.duplicando = false;
        this.toastr.error(mensajeDeError(err, "No pudimos duplicar el catálogo. Intenta de nuevo."));
      },
    });
  }

  descartar(): void {
    this.llenarFormulario(this.catalogo);
  }

  volver(): void {
    this.router.navigate(["/cotizaciones/catalogos"]);
  }
}
