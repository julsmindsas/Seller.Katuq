import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subject, Subscription, of, firstValueFrom } from "rxjs";
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  switchMap,
} from "rxjs/operators";
import { ToastrService } from "ngx-toastr";
import Swal from "sweetalert2";
import { AlmacenServidorService } from "../../../shared/services/almacen-servidor.service";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { MaestroService } from "../../../shared/services/maestros/maestro.service";
import { VentasService } from "../../../shared/services/ventas/ventas.service";
import { InventarioService } from "../../../shared/services/inventarios/inventario.service";
import { SecurityService } from "../../../shared/services/security/security.service";
import { CotizacionesService } from "../cotizaciones.service";
import { CotizacionConvertService } from "../cotizacion-convert.service";
import {
  Cotizacion,
  EstadoCotizacion,
  ESTADOS_COTIZACION,
  VendedorCotizacion,
  EventoEstadoCotizacion,
} from "../modelo/cotizacion";
import { Carrito, Cliente, ContactoCliente } from "../../ventas/modelo/pedido";
import { Producto } from "../../../shared/models/productos/Producto";
import { ConfProductToCartComponent } from "../../ventas/catalogo/conf-product-to-cart/conf-product-to-cart.component";
import { CrearClienteModalComponent } from "../../ventas/clientes/crear-cliente-modal/crear-cliente-modal.component";
import { LeadToSalesService } from "../../crm/services/lead-to-sales.service";
import { resolverPrecioLinea } from "../../../shared/services/ventas/iva-canonico";
import { environment } from "../../../../environments/environment";
import { urlImagenAbsoluta } from "../../../shared/utils/imagen-producto";
import { nombreClienteCotizacion } from "../modelo/nombre-cliente";
import { nombreVendedorCotizacion } from "../modelo/nombre-vendedor";
import {
  ComboLinea,
  FilaAgrupada,
  FilaCombo,
  agruparLineasCombo,
  comboDeLinea,
  iniciaComboAbierto,
  lineasDelGrupo,
  nuevoGrupoCombo,
  valorComun,
} from "../../../shared/utils/combo-lineas";

import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407
/**
 * Una lista de precios por tipo de cliente, resuelta para una línea concreta.
 * `aplicado` marca la del tipo del cliente de la cotización: es la que fijó el
 * precio que se está cobrando; las demás son referencia.
 */
export interface SegmentoPrecio {
  nombre: string;
  descripcion: string;
  precio: number;
  aplicado: boolean;
}

/**
 * Editor de cotización — T-18 (cliente + fechas + términos).
 *
 * Scaffold del editor: picker de cliente existente (autocomplete vía
 * MaestroService.searchClients), datos del cliente seleccionado, fecha de
 * emisión (auto), validez en días → fecha de vencimiento, vendedor (usuario en
 * sesión) y términos precargados del default de empresa (GET /config), editables
 * por cotización.
 *
 * Productos/popup (T-19), precio·IVA (T-20), totales·estado (T-21) y guardar
 * (T-22) se agregan en las siguientes tareas; el modelo y los bindings ya quedan
 * preparados para extenderse.
 */
@Component({
  selector: "app-cotizacion-editor",
  templateUrl: "./cotizacion-editor.component.html",
  styleUrls: ["./cotizacion-editor.component.scss"],
})
export class CotizacionEditorComponent implements OnInit, OnDestroy {
  cotizacionId: string | null = null;
  loading = false;
  saving = false;
  generandoPDF = false;
  compartiendo = false;

  /** Overlay de "Vista previa del cliente" (documento de cotización). */
  showPreview = false;

  /** Elemento oculto con el documento, capturado por html2pdf para el PDF. */
  @ViewChild("docCapture") docCapture?: ElementRef<HTMLElement>;

  // Modelo en edición.
  cotizacion: Cotizacion = {
    estadoCotizacion: "borrador",
    cliente: null,
    vendedor: null,
    items: [],
    terminos: "",
  };

  // Validez (días) → recalcula fechaVencimiento.
  readonly VALIDEZ_DEFAULT = 15;
  validezDias = this.VALIDEZ_DEFAULT;
  fechaEmision = ""; // yyyy-MM-dd (input date)
  fechaVencimiento = ""; // yyyy-MM-dd (input date)

  // Picker de cliente (autocomplete con debounce).
  clienteTerm = "";
  clienteSuggestions: any[] = [];
  buscandoCliente = false;
  private clienteSearch$ = new Subject<string>();

  // Picker de productos (autocomplete con debounce).
  productoTerm = "";
  productoSuggestions: Producto[] = [];
  buscandoProducto = false;
  // Ticket 1086: los combos viven en su propia colección (D-147), el buscador
  // de productos no los trae. Se cargan una vez y se filtran por nombre aquí.
  private combos: any[] = [];
  comboSuggestions: any[] = [];
  private productoSearch$ = new Subject<string>();

  // Catálogo de tipos de cliente de la empresa. Solo se usa para poner el NOMBRE
  // en los chips de precio por segmento: lo guardado en el producto es la
  // descripción (un párrafo). Si la carga falla, los chips caen al texto
  // recortado y la cotización sigue funcionando igual.
  tiposCliente: any[] = [];

  // Cambia cada vez que se recarga el catálogo de tipos. Es la llave que
  // invalida el caché de segmentos: sin esto las líneas resueltas ANTES de que
  // llegara el catálogo se quedarían con el rótulo recortado para siempre.
  private tiposClienteVersion = 0;

  // Caché de `preciosSegmento` por línea. El template lo llama varias veces por
  // fila (los chips del editor, el rótulo del documento y el anexo de precios
  // sugeridos) y cada llamada recorre el catálogo de tipos con un `find` por
  // precio; multiplicado por las pasadas de detección de cambios pesa. Se
  // invalida cuando cambia la categoría del cliente o el catálogo de tipos, que
  // es de lo único externo a la línea que depende el resultado.
  private segmentosCache = new WeakMap<
    object,
    { clave: string; segmentos: SegmentoPrecio[]; sugeridos: SegmentoPrecio[] }
  >();

  // Se entró desde "Vista previa" del listado (`?preview=1`).
  private abrirPreviewAlCargar = false;
  // …y por eso al cerrar el documento se devuelve al listado: quien venía a ver
  // no pidió abrir el editor, y quedarse dentro con el formulario detrás se
  // siente como si el botón lo hubiera mandado a otra parte.
  private volverAlListadoAlCerrar = false;

  private subs: Subscription[] = [];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private service: CotizacionesService,
    private maestro: MaestroService,
    private ventas: VentasService,
    private security: SecurityService,
    private modal: NgbModal,
    private toastr: ToastrService,
    private convertService: CotizacionConvertService,
    private cdr: ChangeDetectorRef,
    private storage: AlmacenServidorService,
    private inventario: InventarioService
  ) {}

  // ---- Ticket 1679 (D-745): existencias por bodega de cada producto, como en la venta asistida ----
  /** Por producto: total entre bodegas y las bodegas con unidades. Se consulta una vez por producto. */
  existencias: {
    [productoId: string]: {
      cargando: boolean;
      error: boolean;
      total: number;
      bodegas: { idBodega: string; nombre: string; cantidad: number }[];
    };
  } = {};

  /** Igual que la venta asistida: lo que no es inventariable va «Bajo pedido» y no tiene existencias. */
  private esInventariable(p: any): boolean {
    return !!p?.disponibilidad?.inventariable;
  }

  /** Existencias del producto del renglón (la primera vez las pide); null si no aplica. */
  existenciasLinea(item: Carrito): { cargando: boolean; error: boolean; total: number; bodegas: { idBodega: string; nombre: string; cantidad: number }[] } | null {
    const p: any = item?.producto;
    const id = p?.cd || p?._id || p?.id;
    if (!id || !this.esInventariable(p)) return null;
    if (!this.existencias[id]) this.cargarExistencias(id);
    return this.existencias[id];
  }

  private cargarExistencias(id: string): void {
    this.existencias[id] = { cargando: true, error: false, total: 0, bodegas: [] };
    this.inventario.getStockProductoEnBodegas(id).subscribe({
      next: (resp) => {
        const bodegas = (resp?.bodegas || []).filter((b) => Number(b.cantidad) > 0);
        const total = bodegas.reduce((suma, b) => suma + (Number(b.cantidad) || 0), 0);
        this.existencias[id] = { cargando: false, error: false, total, bodegas };
        this.cdr.markForCheck();
      },
      error: () => {
        this.existencias[id] = { cargando: false, error: true, total: 0, bodegas: [] };
        this.cdr.markForCheck();
      },
    });
  }

  /** Unidades de un resultado del buscador con lo que ya trae la búsqueda; null si no es inventariable. */
  unidadesBusqueda(p: any): number | null {
    if (!this.esInventariable(p)) return null;
    if (p?.stockPorBodega && typeof p.stockPorBodega === "object") {
      return Object.values(p.stockPorBodega).reduce((suma: number, c: any) => suma + Math.max(0, Number(c) || 0), 0) as number;
    }
    return Math.max(0, Number(p?.disponibilidad?.cantidadDisponible) || 0);
  }

  // ---- Ticket 1081: condiciones fijas de la empresa y documento anexo ----
  configCotizacion: { terminosBase: string; personalizados?: boolean; anexo?: { url: string; nombre: string } | null; valoresSinDecimales?: boolean; motivosRechazo?: string[] } | null = null;
  subiendoAnexo = false;
  guardandoCondiciones = false;
  guardandoDecimales = false;

  // Ticket 1102: la empresa puede ver sus cotizaciones en pesos enteros.
  // Solo cambia cómo se muestran los valores; los cálculos siguen con sus
  // centavos. Desde el ticket c9ZCSMj4 los pesos enteros son lo normal y solo
  // la empresa que desmarque la opción (valoresSinDecimales === false) ve centavos.
  get sinDecimales(): boolean {
    return this.configCotizacion?.valoresSinDecimales !== false;
  }

  get digitosValor(): string {
    return this.sinDecimales ? "1.0-0" : "1.0-2";
  }

  get digitosValorFijo(): string {
    return this.sinDecimales ? "1.0-0" : "1.2-2";
  }

  /** Guarda para toda la empresa si las cotizaciones se ven sin decimales. */
  cambiarValoresSinDecimales(valor: boolean): void {
    const anterior = this.sinDecimales;
    this.configCotizacion = { ...(this.configCotizacion || { terminosBase: "" }), valoresSinDecimales: valor };
    this.guardandoDecimales = true;
    this.subs.push(this.service.updateConfig({ valoresSinDecimales: valor }).subscribe({
      next: (res) => {
        this.guardandoDecimales = false;
        if (res && res.success) {
          this.toastr.success(valor ? "Las cotizaciones se verán sin decimales." : "Las cotizaciones volverán a mostrar los decimales.", "Guardado");
        } else {
          this.configCotizacion = { ...(this.configCotizacion as any), valoresSinDecimales: anterior };
          this.toastr.error((res && res.message) || "No se pudo guardar la opción.");
        }
      },
      error: (e) => {
        this.guardandoDecimales = false;
        this.configCotizacion = { ...(this.configCotizacion as any), valoresSinDecimales: anterior };
        this.toastr.error(e?.error?.message || "No se pudo guardar la opción.");
      },
    }));
  }

  /** Revisión 1081: el anexo de ESTA cotización solo cambia mientras no se ha enviado. */
  get anexoEditable(): boolean {
    return !this.cotizacionId || String(this.cotizacion.estadoCotizacion || "borrador").toLowerCase() === "borrador";
  }

  /** Solo administradores cambian las condiciones de todas las cotizaciones. */
  get esAdminCotizaciones(): boolean {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "null");
      return /administrador/i.test(String(u?.rol || ""));
    } catch {
      return false;
    }
  }

  /** Guarda el texto de esta cotización como condiciones de todas las nuevas. */
  async guardarCondicionesPredeterminadas(): Promise<void> {
    const texto = (this.cotizacion.terminos || "").trim();
    if (!texto || this.guardandoCondiciones) return;
    const r = await Swal.fire({
      title: "¿Usar estos términos en todas las cotizaciones?",
      text: "Las cotizaciones nuevas saldrán con este texto. Las que ya existen no cambian.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, guardar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
    });
    if (!r.isConfirmed) return;
    this.guardandoCondiciones = true;
    this.subs.push(this.service.updateConfig({ terminosBase: texto }).subscribe({
      next: (res) => {
        this.guardandoCondiciones = false;
        if (res && res.success) {
          this.configCotizacion = { ...(this.configCotizacion || { terminosBase: texto }), terminosBase: texto, personalizados: true };
          this.toastr.success("Las cotizaciones nuevas saldrán con estos términos.", "Guardado");
        } else {
          this.toastr.error((res && res.message) || "No se pudieron guardar los términos.");
        }
      },
      error: (e) => {
        this.guardandoCondiciones = false;
        this.toastr.error(e?.error?.msg || e?.error?.message || "No se pudieron guardar los términos.");
      },
    }));
  }

  /** Sube el PDF de condiciones comerciales y queda como anexo de todas las cotizaciones. */
  onAnexoSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      this.toastr.warning("El anexo debe ser un archivo PDF.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.toastr.warning("El PDF no puede pesar más de 10 MB.");
      return;
    }
    let empresa = "empresa";
    try { empresa = String(JSON.parse(localStorage.getItem("user") || "{}").company || "empresa"); } catch { /* ruta genérica */ }
    empresa = empresa.replace(/[^A-Za-z0-9_-]+/g, "_");
    const limpio = file.name.replace(/[^A-Za-z0-9._-]+/g, "_");
    const ruta = `cotizaciones-anexos/${empresa}/${Date.now()}_${limpio}`;
    const nombre = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Condiciones comerciales";
    this.subiendoAnexo = true;
    Promise.resolve(this.storage.upload(ruta, file, { contentType: "application/pdf" }))
      .then((guardado) => guardado.url)
      .then((url: string) => {
        const anexo = { url, nombre };
        this.subs.push(this.service.updateConfig({ anexo }).subscribe({
          next: (res) => {
            this.subiendoAnexo = false;
            if (res && res.success) {
              this.configCotizacion = { ...(this.configCotizacion || { terminosBase: "" }), anexo };
              if (this.anexoEditable) this.cotizacion.anexoCondiciones = anexo;
              this.toastr.success(this.anexoEditable
                ? "El PDF quedó como anexo de todas las cotizaciones nuevas."
                : "El PDF quedó para las cotizaciones nuevas. Esta ya enviada conserva el suyo.", "Anexo guardado");
            } else {
              this.toastr.error((res && res.message) || "No se pudo guardar el anexo.");
            }
          },
          error: (e) => {
            this.subiendoAnexo = false;
            this.toastr.error(e?.error?.msg || e?.error?.message || "No se pudo guardar el anexo.");
          },
        }));
      })
      .catch((e) => {
        this.subiendoAnexo = false;
        this.toastr.error(this.storage.mensajeDe(e) || "No se pudo subir el PDF. Intenta de nuevo.");
      });
  }

  /** Deja de adjuntar el PDF en las cotizaciones nuevas. */
  async quitarAnexo(): Promise<void> {
    const r = await Swal.fire({
      title: "¿Quitar el PDF de condiciones?",
      text: "Las cotizaciones nuevas saldrán sin anexo. Las que ya enviaste lo conservan.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, quitar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
    });
    if (!r.isConfirmed) return;
    this.subs.push(this.service.updateConfig({ anexo: null }).subscribe({
      next: (res) => {
        if (res && res.success) {
          this.configCotizacion = { ...(this.configCotizacion || { terminosBase: "" }), anexo: null };
          if (this.anexoEditable) this.cotizacion.anexoCondiciones = null;
          this.toastr.success(this.anexoEditable ? "Se quitó el anexo." : "Se quitó para las cotizaciones nuevas. Esta ya enviada conserva el suyo.");
        } else {
          this.toastr.error((res && res.message) || "No se pudo quitar el anexo.");
        }
      },
      error: () => this.toastr.error("No se pudo quitar el anexo."),
    }));
  }

  /** True si la cotización en edición puede convertirse a pedido (aceptada). */
  get puedeConvertir(): boolean {
    return this.convertService.puedeConvertir(this.cotizacion);
  }

  /** Convierte la cotización a pedido (hidrata la venta asistida — spec 008.2). */
  convertirAPedido(): void {
    this.convertService.iniciar(this.cotizacion);
  }

  ngOnInit(): void {
    this.configurarBusquedaCliente();
    this.configurarBusquedaProducto();
    this.cargarCombos();
    this.cargarTiposCliente();
    this.cotizacionId = this.route.snapshot.paramMap.get("id");
    // Llegada desde el botón "Vista previa" del listado: se abre el documento
    // apenas terminen de cargar los datos.
    this.abrirPreviewAlCargar = this.route.snapshot.queryParamMap.get("preview") === "1";
    this.volverAlListadoAlCerrar = this.abrirPreviewAlCargar;

    if (this.cotizacionId) {
      this.cargar(this.cotizacionId);
    } else {
      this.inicializarNueva();
    }
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  /** Catálogo de tipos de cliente (para el rótulo de los chips de segmento). */
  private cargarTiposCliente(): void {
    this.subs.push(
      this.maestro.consultarTiposCliente().subscribe({
        next: (data: any) => {
          const lista = Array.isArray(data)
            ? data
            : Array.isArray(data?.data)
            ? data.data
            : Array.isArray(data?.results)
            ? data.results
            : [];
          this.tiposCliente = lista.map((t: any) => ({
            ...t,
            nombre: t?.nombre || t?.name || "",
            descripcion: t?.descripcion || t?.description || "",
          }));
          this.tiposClienteVersion++;
          this.cdr.detectChanges();
        },
        error: () => {
          this.tiposCliente = [];
          this.tiposClienteVersion++;
        },
      })
    );
  }

  // ---- Inicialización ----
  private inicializarNueva(): void {
    const hoy = new Date();
    this.fechaEmision = this.toInputDate(hoy);
    this.validezDias = this.VALIDEZ_DEFAULT;
    this.recalcularVencimiento();
    this.cotizacion.vendedor = this.vendedorActual();
    this.cargarTerminosDefault();
    this.aplicarClienteDesdeCrmSiAplica();
  }

  /**
   * Cliente precargado desde el botón "Cotizar" del CRM (D-111). El lead vive
   * en `corporate_clients`, así que el buscador de clientes NUNCA lo
   * encontraría: el CRM lo entrega por sessionStorage. Puede ser un cliente
   * real (si el lead ya lo era) o la copia de los datos del lead — la
   * cotización guarda una copia embebida, no un vínculo, así que ambas sirven.
   * Se consume una sola vez para que no reaparezca en la próxima cotización.
   */
  private aplicarClienteDesdeCrmSiAplica(): void {
    const raw = sessionStorage.getItem(LeadToSalesService.COTIZACION_CLIENTE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(LeadToSalesService.COTIZACION_CLIENTE_KEY);
    try {
      const cliente = JSON.parse(raw);
      if (cliente) this.seleccionarCliente(cliente);
    } catch {
      // Payload corrupto: la cotización sigue normal, con el buscador manual.
    }
  }

  private cargar(id: string): void {
    this.loading = true;
    const sub = this.service.getById(id).subscribe({
      next: (res) => {
        const c = res && res.data;
        if (!c) {
          this.toastr.error("No se encontró la cotización.");
          this.loading = false;
          return;
        }
        this.cotizacion = {
          ...c,
          items: c.items || [],
          cliente: c.cliente || null,
          vendedor: c.vendedor || this.vendedorActual(),
        };
        // Fechas → inputs date.
        this.fechaEmision = this.toInputDate(
          c.fechaEmision || c.fechaCreacion || new Date()
        );
        if (c.fechaVencimiento) {
          this.fechaVencimiento = this.toInputDate(c.fechaVencimiento);
          this.validezDias =
            c.validezDias ?? this.diasEntre(this.fechaEmision, this.fechaVencimiento);
        } else {
          this.validezDias = c.validezDias ?? this.VALIDEZ_DEFAULT;
          this.recalcularVencimiento();
        }
        this.actualizarValidezDeBorradorVencido();
        this.clienteTerm = this.clienteNombre(c.cliente);
        // Si no trae términos, precargar el default de empresa. Ticket 1081: la
        // config se lee siempre, para mostrar el anexo y sus acciones.
        this.cargarTerminosDefault();
        this.loading = false;
        if (this.abrirPreviewAlCargar) {
          // Una sola vez: si el usuario cierra el documento, no debe reaparecer.
          this.abrirPreviewAlCargar = false;
          this.abrirVistaPrevia();
        }
      },
      error: () => {
        this.toastr.error("No se pudo cargar la cotización.");
        this.loading = false;
      },
    });
    this.subs.push(sub);
  }

  private cargarTerminosDefault(): void {
    const sub = this.service.getConfig().subscribe({
      next: (res) => {
        const base = res && res.data ? res.data.terminosBase : "";
        if (res && res.data) this.configCotizacion = res.data;
        // Ticket 1213: una cotización nueva muestra el celular de quien la hace desde
        // la vista previa; al guardar, el servidor lo vuelve a tomar de su ficha.
        const contacto = res && res.data && res.data.contactoVendedor;
        const v = this.cotizacion.vendedor;
        if (contacto && contacto.celular && v && !v.celular &&
            String(v.email || "").toLowerCase() === String(contacto.email || "").toLowerCase()) {
          this.cotizacion.vendedor = { ...v, celular: contacto.celular };
        }
        if (base && !this.cotizacion.terminos) {
          this.cotizacion.terminos = base;
        }
        // Ticket 1081: una cotización nueva (o un borrador de antes, que aún no se ha
        // enviado) lleva el anexo vigente de la empresa. Una enviada conserva el suyo.
        if (this.cotizacion.anexoCondiciones === undefined && this.anexoEditable) {
          this.cotizacion.anexoCondiciones = (res && res.data && res.data.anexo) || null;
        }
      },
      error: () => {
        /* términos quedan vacíos; editables a mano */
      },
    });
    this.subs.push(sub);
  }

  // ---- Vendedor (usuario en sesión) ----
  private vendedorActual(): VendedorCotizacion {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return {
        email: u.email || "",
        nombre: u.name || u.nombre || u.email || "",
      };
    } catch {
      return { email: "", nombre: "" };
    }
  }

  get vendedorLabel(): string {
    const v = this.cotizacion.vendedor;
    return (v && nombreVendedorCotizacion(v.email, v.nombre)) || "—";
  }

  /** Vendedor para el documento: nombre · correo. */
  get vendedorMetaDoc(): string {
    const v = this.cotizacion.vendedor;
    if (!v) return "";
    // Ticket 1243 (revisión 2026-10-18): solo un correo de verdad, como en el
    // enlace público; KAI firma con el identificador `kai` y salía «KAI · kai».
    const email = String(v.email || "").includes("@") ? v.email : "";
    return [v.email === "kai" ? nombreVendedorCotizacion(v.email, v.nombre) : v.nombre, email, v.celular].filter(Boolean).join(" · ");
  }

  /**
   * Navega al pedido generado a partir de esta cotización (deep-link a la lista
   * de pedidos filtrada por nroPedido — ver ListOrdersComponent, query `nroPedido`).
   */
  verPedido(): void {
    const nro = this.cotizacion.pedidoGenerado;
    if (!nro) return;
    this.router.navigate(["/ventas/pedidos"], { queryParams: { nroPedido: nro } });
  }

  // ---- Picker de cliente ----
  /** Ticket 1762: la última búsqueda falló (distinto de no encontrar a nadie). */
  errorBusquedaCliente = false;

  private configurarBusquedaCliente(): void {
    const sub = this.clienteSearch$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((term: string) => {
          if (!term || term.length < 2) {
            return of([] as any[]);
          }
          this.buscandoCliente = true;
          this.errorBusquedaCliente = false;
          return this.maestro.searchClients(term, 10).pipe(
            catchError(() => { this.errorBusquedaCliente = true; return of([] as any[]); })
          );
        })
      )
      .subscribe((results: any) => {
        this.clienteSuggestions = (results as any[]) || [];
        this.buscandoCliente = false;
      });
    this.subs.push(sub);
  }

  onClienteInput(term: string): void {
    this.clienteTerm = term || "";
    if (!term) {
      this.clienteSuggestions = [];
    }
    this.clienteSearch$.next(this.clienteTerm);
  }

  seleccionarCliente(cli: any): void {
    this.cotizacion.cliente = cli as Cliente;
    this.clienteTerm = this.clienteNombre(cli);
    this.clienteSuggestions = [];
    // Ticket 1327: se conserva la persona elegida si sigue en la ficha (p. ej. al
    // editar el cliente); si no, se propone la principal.
    const actual = this.cotizacion.contactoDestino?.id;
    const contactos = this.contactosCliente;
    const conservar = actual ? contactos.find((c) => c.id === actual) : null;
    this.fijarContactoDestino(conservar || contactos.find((c) => c.principal) || null);
  }

  quitarCliente(): void {
    this.cotizacion.cliente = null;
    this.cotizacion.contactoDestino = null;
    this.clienteTerm = "";
    this.clienteSuggestions = [];
  }

  // ---- Ticket 1327 (D-537): persona del cliente a la que va dirigida ----

  /** Personas de contacto del cliente seleccionado (pestaña Contactos de la ficha). */
  get contactosCliente(): ContactoCliente[] {
    const lista = (this.cotizacion.cliente as any)?.contactos;
    return Array.isArray(lista) ? lista.filter((c: any) => c && c.id && c.nombre) : [];
  }

  get contactoDestinoId(): string {
    return this.cotizacion.contactoDestino?.id || "";
  }

  elegirContactoDestino(id: string): void {
    this.fijarContactoDestino(this.contactosCliente.find((c) => c.id === id) || null);
  }

  /** Copia de la persona: un cambio posterior en la ficha no altera esta cotización. */
  private fijarContactoDestino(c: ContactoCliente | null): void {
    this.cotizacion.contactoDestino = c
      ? { id: c.id, nombre: c.nombre, cargo: c.cargo || "", correo: c.correo || "", celular: c.celular || "" }
      : null;
  }

  /** "Atención: nombre — cargo · correo · celular" para el documento. */
  get atencionDoc(): string {
    const c = this.cotizacion.contactoDestino;
    if (!c || !c.nombre) return "";
    const quien = [c.nombre, c.cargo].filter(Boolean).join(" — ");
    return [quien, c.correo, c.celular].filter(Boolean).join(" · ");
  }

  /** Celular para WhatsApp: el de la persona si lo tiene (con el indicativo del cliente), si no el del cliente. */
  private celularWhatsApp(cli: any): string {
    const propio = String(this.cotizacion.contactoDestino?.celular || "").replace(/\D/g, "");
    if (!propio) return (this.clienteCelular(cli) || "").replace(/\D/g, "");
    const ind = String(cli?.indicativo_celular_comprador || "").replace(/\D/g, "");
    return ind && propio.length === 10 ? ind + propio : propio;
  }

  /**
   * Abre el modal de cliente para crear uno nuevo y, al guardarlo, lo selecciona
   * en la cotización. Reusa `CrearClienteModalComponent` (ClientesSharedModule).
   * Si lo que se escribió en el buscador es un número de documento, se preplena.
   */
  crearCliente(): void {
    const ref = this.modal.open(CrearClienteModalComponent, {
      size: "lg",
      centered: true,
    });
    ref.componentInstance.isEdit = false;
    const term = (this.clienteTerm || "").trim();
    if (term && /^\d+$/.test(term)) {
      ref.componentInstance.documentoPrellenado = term;
    }
    ref.result.then(
      (result: any) => {
        // 'created' (nuevo) o 'existing_found' (ya existía): en ambos casos hay cliente.
        if (result && result.cliente) {
          this.seleccionarCliente(result.cliente);
        }
      },
      () => {
        /* dismiss → no hacer nada */
      }
    );
  }

  /**
   * Abre el modal de cliente en modo edición con el cliente seleccionado y
   * refleja los cambios en la cotización tras guardar.
   */
  editarCliente(): void {
    if (!this.cotizacion.cliente) {
      return;
    }
    const ref = this.modal.open(CrearClienteModalComponent, {
      size: "lg",
      centered: true,
    });
    ref.componentInstance.isEdit = true;
    ref.componentInstance.clienteData = this.cotizacion.cliente;
    const cdPrevio = (this.cotizacion.cliente as any)?.cd || (this.cotizacion.cliente as any)?.id;
    // Sin `cd` el cliente es una copia que aún no existe en `clients` — típico
    // de una cotización nacida de un lead del CRM (D-111). Editar esa copia NO
    // debe persistir: solo actualiza los datos de esta cotización. Además
    // /v1/clients/edit sin cd busca por documento y, si no hay match, no puede
    // hacer nada. El cliente nacerá al convertir la cotización en pedido.
    ref.componentInstance.persist = !!cdPrevio;
    ref.result.then(
      (result: any) => {
        if (result && result.cliente) {
          // Preservar el doc id si el cliente refrescado no lo trae (para reeditar).
          const actualizado = { cd: cdPrevio, ...result.cliente };
          this.seleccionarCliente(actualizado);
        }
      },
      () => {
        /* dismiss → no hacer nada */
      }
    );
  }

  // ---- Picker de productos (T-19) ----
  private configurarBusquedaProducto(): void {
    const sub = this.productoSearch$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((term: string) => {
          if (!term || term.length < 2) {
            return of({ products: [] } as any);
          }
          this.buscandoProducto = true;
          return this.ventas
            .quickSearchProducts(term, 20, "all")
            .pipe(catchError(() => of({ products: [] } as any)));
        })
      )
      .subscribe((res: any) => {
        this.productoSuggestions = (res && res.products) || [];
        this.buscandoProducto = false;
      });
    this.subs.push(sub);
  }

  onProductoInput(term: string): void {
    this.productoTerm = term || "";
    if (!term) {
      this.productoSuggestions = [];
    }
    this.comboSuggestions = this.filtrarCombos(this.productoTerm);
    this.productoSearch$.next(this.productoTerm);
  }

  /** Solo combos activos: uno desactivado no debe seguir siendo un atajo (igual que venta asistida). */
  private cargarCombos(): void {
    const sub = this.maestro.getCombos().subscribe({
      next: (res: any) => {
        this.combos = (Array.isArray(res) ? res : []).filter((c: any) => c && c.activo !== false);
      },
      error: () => { this.combos = []; },
    });
    this.subs.push(sub);
  }

  private filtrarCombos(term: string): any[] {
    const t = (term || "").toLowerCase().trim();
    if (t.length < 2) return [];
    return this.combos.filter((c: any) => (c.nombre || "").toLowerCase().includes(t)).slice(0, 5);
  }

  /**
   * Ticket 1086: agrega un combo, una línea por producto con el precio del tipo
   * de cliente de la cotización. Un combo no tiene precio propio (D-147).
   * Los productos se resuelven por id porque el buscador es paginado. Sin control
   * de stock: una cotización no reserva existencias.
   *
   * Ticket 1097: las líneas llevan la marca del combo y entran cerradas, así que
   * la cotización lo muestra en una sola fila hasta que el comercial lo abra.
   */
  agregarCombo(combo: any): void {
    const ids: string[] = (combo?.productos || []).map((p: any) => p?.productoId).filter((id: any) => !!id);
    // Ticket 1323 (D-538): unidades por producto definidas en el combo.
    const cantidades = new Map<string, number>(
      (combo?.productos || [])
        .filter((p: any) => p?.productoId && Number.isInteger(p.cantidad) && p.cantidad > 0)
        .map((p: any) => [p.productoId, p.cantidad])
    );
    this.productoTerm = "";
    this.productoSuggestions = [];
    this.comboSuggestions = [];
    if (ids.length === 0) {
      this.toastr.warning(`El combo "${combo?.nombre || ""}" no tiene productos.`, "Combo vacío");
      return;
    }
    const marca = {
      id: String(combo?.id || ""),
      nombre: String(combo?.nombre || "Combo").trim() || "Combo",
      grupo: nuevoGrupoCombo(String(combo?.id || "")),
      // Ticket 1116: la descripción del combo la ve el cliente bajo el nombre.
      descripcion: String(combo?.descripcion || "").trim(),
    };
    this.maestro.getProductsByIds(ids).subscribe({
      next: (res: any) => {
        const porId = new Map<string, Producto>((res?.products || []).map((p: any) => [p.cd, p]));
        // Ticket 1112: el que ya no existe o está inactivo se omite (D-147). Si
        // falta alguno, los demás entran sueltos: un combo incompleto con el
        // nombre del combo engañaría al cliente.
        const agregables = ids
          .map((id) => porId.get(id))
          .filter((p): p is Producto => !!p && (p as any)?.exposicion?.activar !== false);
        const noDisponibles = ids.length - agregables.length;
        if (agregables.length === 0) {
          this.toastr.warning(
            `No se agregó "${marca.nombre}": ninguno de sus productos está disponible.`,
            "Combo sin productos"
          );
          return;
        }
        const completo = noDisponibles === 0;
        let configurables = 0;
        agregables.forEach((producto) => {
          if (this.requiereConfiguracion(producto)) configurables++;
          this.agregarDirecto(producto, false, completo ? marca : undefined, cantidades.get((producto as any).cd));
        });
        const config = configurables > 0 ? ` ${configurables} se configuran al convertirla en pedido.` : "";
        if (completo) {
          this.toastr.success(
            `Combo "${marca.nombre}" agregado en una sola línea (${agregables.length} productos); usa "Abrir combo" si el cliente debe ver cada producto.${config}`,
            "Combo agregado",
            { timeOut: 5000, positionClass: "toast-bottom-right" }
          );
        } else {
          this.toastr.warning(
            `"${marca.nombre}" quedó incompleto: se agregaron por separado ${agregables.length} de ${ids.length} productos; ${noDisponibles} ya no está(n) disponible(s).${config}`,
            "Combo incompleto",
            { timeOut: 7000, positionClass: "toast-bottom-right" }
          );
        }
        this.cdr.detectChanges();
      },
      error: () => this.toastr.error("No se pudo agregar el combo."),
    });
  }

  /**
   * Agrega un producto a la cotización. Si requiere configuración abre el popup
   * (modo returnOnly → no toca el carrito de venta asistida); si no, arma la
   * línea directa con datos de entrega por defecto y precio por categoría.
   */
  agregarProducto(producto: Producto): void {
    if ((producto as any)?.exposicion?.activar === false) {
      this.toastr.warning("Este producto está inactivo.", "Producto inactivo");
      return;
    }
    if (this.requiereConfiguracion(producto)) {
      this.abrirPopupConfig(producto);
    } else {
      this.agregarDirecto(producto);
    }
    // Limpiar el buscador tras agregar.
    this.productoTerm = "";
    this.productoSuggestions = [];
  }

  /** Misma regla que venta asistida: ¿el producto necesita configuración? */
  requiereConfiguracion(producto: Producto): boolean {
    const pc: any = (producto as any)?.procesoComercial;
    if (!pc || !pc.configProcesoComercialActivo) {
      return false;
    }
    return (
      pc.llevaCalendario === true ||
      pc.aceptaVariable === true ||
      pc.llevaTarjeta === true ||
      pc.aceptaAdiciones === true ||
      pc.aceptaOcasion === true ||
      pc.aceptaGenero === true ||
      pc.aceptaComentarios === true ||
      pc.aceptaColorDecoracion === true
    );
  }

  /**
   * Abre `ConfProductToCartComponent` en modo aislado (returnOnly). Para que el
   * popup aplique el precio por categoría usa el cliente de la cotización: se
   * guarda y restaura `sessionStorage['cliente']` alrededor del modal para no
   * contaminar el estado de venta asistida.
   */
  private abrirPopupConfig(producto: Producto): void {
    const prevCliente = sessionStorage.getItem("cliente");
    try {
      if (this.cotizacion.cliente) {
        sessionStorage.setItem("cliente", JSON.stringify(this.cotizacion.cliente));
      }
    } catch {
      /* ignore */
    }

    const ref = this.modal.open(ConfProductToCartComponent, {
      centered: true,
      size: "xl",
      scrollable: true,
      windowClass: "modal-fullscreen",
    });
    const inst = ref.componentInstance as ConfProductToCartComponent;
    inst.producto = producto;
    inst.returnOnly = true;
    inst.modalRef = ref;

    const restaurar = () => {
      try {
        if (prevCliente === null) {
          sessionStorage.removeItem("cliente");
        } else {
          sessionStorage.setItem("cliente", prevCliente);
        }
      } catch {
        /* ignore */
      }
    };

    ref.result.then(
      () => restaurar(),
      (resultado: any) => {
        // dismiss(ProductoCompra) → llega como "reason".
        if (resultado && resultado.producto) {
          this.cotizacion.items = [...this.cotizacion.items, resultado as Carrito];
        }
        restaurar();
      }
    );
  }

  /**
   * Línea directa (sin popup) para productos que no requieren configuración.
   * `combo` (ticket 1097): la línea entra marcada como parte de ese combo, cerrado.
   */
  private agregarDirecto(
    producto: Producto,
    mostrarToast = true,
    combo?: { id: string; nombre: string; grupo: string; descripcion?: string },
    cantidadCombo?: number
  ): void {
    const productoConPrecio = this.aplicarPrecioCategoria(producto);
    // Ticket 1323: la cantidad del combo, si la trae, manda sobre la mínima de venta.
    const cantidadMinima = cantidadCombo && cantidadCombo > 0
      ? cantidadCombo
      : (producto as any)?.disponibilidad?.cantidadMinVenta || 1;
    const hoy = new Date();
    const datosEntrega = {
      fechaEntrega: {
        day: hoy.getDate(),
        month: hoy.getMonth() + 1,
        year: hoy.getFullYear(),
      },
      formaEntrega: "Envío a Domicilio",
      horarioEntrega: "LO MAS PRONTO POSIBLE",
      tipoEntrega: null,
      genero: null,
      ocasion: null,
      colores: [],
      observaciones: null,
    };
    const linea: Carrito = {
      producto: productoConPrecio,
      configuracion: {
        producto: productoConPrecio,
        datosEntrega,
        cantidad: cantidadMinima,
        preferencias: [],
        adiciones: [],
        tarjetas: [],
      } as any,
      cantidad: cantidadMinima,
    };
    if (combo) {
      linea.combo = { ...combo, cantidadPorCombo: cantidadMinima, abierto: false };
    }
    this.cotizacion.items = [...this.cotizacion.items, linea];
    if (!mostrarToast) return;
    this.toastr.success(
      (this.itemTitulo(linea) || "Producto") + " agregado",
      "Agregado",
      { timeOut: 2000, positionClass: "toast-bottom-right" }
    );
  }

  /**
   * Réplica de `obtenerProductoConPrecioCategoria` de venta asistida, pero usando
   * el cliente de la cotización (no sessionStorage). Si el cliente tiene categoría
   * y el producto tiene precio para esa categoría, devuelve una copia con el precio
   * ajustado; si no, el producto original.
   */
  private aplicarPrecioCategoria(producto: Producto): any {
    const categoriaId = (this.cotizacion.cliente as any)?.categoria?.id;
    if (!categoriaId) return producto;
    const preciosPorTipo = (producto as any)?.preciosPorTipoCliente;
    if (!Array.isArray(preciosPorTipo) || preciosPorTipo.length === 0) {
      return producto;
    }
    const pc = preciosPorTipo.find(
      (p: any) => p.tipoClienteId === categoriaId && p.activo === true
    );
    if (!pc) return producto;
    return {
      ...producto,
      precio: {
        ...(producto as any).precio,
        precioUnitarioConIva: pc.precioConIva,
        precioUnitarioSinIva: pc.precio,
        valorIva: pc.valorIva,
        precioUnitarioIva: pc.porcentajeIva ?? (producto as any)?.precio?.precioUnitarioIva,
      },
      _precioAplicadoPorCategoria: {
        tipoClienteId: pc.tipoClienteId,
        tipoClienteNombre: pc.tipoClienteNombre,
        precioOriginalConIva: (producto as any)?.precio?.precioUnitarioConIva,
        precioOriginalSinIva: (producto as any)?.precio?.precioUnitarioSinIva,
      },
    };
  }

  /** Ítem libre (sin producto del catálogo). */
  agregarItemLibre(): void {
    const linea: Carrito = {
      producto: {
        crearProducto: { titulo: "" },
        precio: { precioUnitarioConIva: 0, precioUnitarioSinIva: 0, valorIva: 0 },
      } as any,
      configuracion: { cantidad: 1 } as any,
      cantidad: 1,
    };
    this.cotizacion.items = [...this.cotizacion.items, linea];
  }

  eliminarItem(index: number): void {
    this.cotizacion.items = this.cotizacion.items.filter((_, i) => i !== index);
  }

  setCantidad(item: Carrito, value: number): void {
    const n = Math.max(1, Math.floor(Number(value) || 1));
    item.cantidad = n;
    if (item.configuracion) (item.configuracion as any).cantidad = n;
  }

  // ---- Ticket 1097: combos en una sola línea ----
  // El editor y el documento pintan `filas`: un combo cerrado es UNA fila que
  // suma sus productos; abierto, cada producto vuelve a su fila. Los totales de
  // la cotización no cambian: siguen saliendo de las líneas (D-147).

  private filasMemo: { items: Carrito[]; firma: string; filas: FilaAgrupada<Carrito>[] } | null = null;

  /** Filas de la cotización. Se recalculan solo si cambian las líneas o se abre/cierra un combo. */
  get filas(): FilaAgrupada<Carrito>[] {
    const items = this.cotizacion?.items || [];
    const firma = items
      .map((it) => {
        const c = comboDeLinea(it);
        return c ? `${c.grupo}:${c.abierto ? 1 : 0}` : "-";
      })
      .join("|");
    if (!this.filasMemo || this.filasMemo.items !== items || this.filasMemo.firma !== firma) {
      this.filasMemo = { items, firma, filas: agruparLineasCombo(items) };
    }
    return this.filasMemo.filas;
  }

  /** Productos sueltos que ve el cliente (las líneas de un combo cerrado no salen por separado). */
  get lineasVisibles(): Carrito[] {
    return this.filas.filter((f) => f.tipo === "linea").map((f) => (f as any).item as Carrito);
  }

  /** Mantiene la misma fila en pantalla mientras se escribe (no pierde el foco). */
  trackFila(_i: number, fila: FilaAgrupada<Carrito>): any {
    return fila.tipo === "combo" ? `combo:${fila.combo.grupo}` : fila.item;
  }

  esComboFila(fila: FilaAgrupada<Carrito>): fila is FilaCombo<Carrito> {
    return fila.tipo === "combo";
  }

  /** Encabezado "Combo … · Cerrar combo" antes del primer producto de un combo abierto. */
  iniciaComboAbierto(indice: number): boolean {
    return iniciaComboAbierto(this.cotizacion.items || [], indice);
  }

  comboDe(item: Carrito): ComboLinea | null {
    return comboDeLinea(item);
  }

  productosDelCombo(grupo: string): number {
    return lineasDelGrupo(this.cotizacion.items || [], grupo);
  }

  private marcarCombo(grupo: string, abierto: boolean): void {
    this.cotizacion.items = (this.cotizacion.items || []).map((it) => {
      const c = comboDeLinea(it);
      if (!c || c.grupo !== grupo) return it;
      it.combo = { ...c, abierto };
      return it;
    });
  }

  /** El comercial abre el combo: cada producto se edita y se ve por separado. */
  abrirCombo(grupo: string): void {
    this.marcarCombo(grupo, true);
  }

  /** Vuelve a mostrar el combo en una sola línea. */
  cerrarCombo(grupo: string): void {
    this.marcarCombo(grupo, false);
  }

  eliminarCombo(fila: FilaCombo<Carrito>): void {
    const grupo = fila.combo.grupo;
    this.cotizacion.items = (this.cotizacion.items || []).filter(
      (it) => comboDeLinea(it)?.grupo !== grupo
    );
  }

  /** Cantidad de combos: cada producto queda en sus unidades por combo × la cantidad. */
  setCantidadCombo(fila: FilaCombo<Carrito>, value: any): void {
    const k = Math.max(1, Math.floor(Number(value) || 1));
    fila.lineas.forEach((l) => {
      const base = Number(comboDeLinea(l)?.cantidadPorCombo) || 1;
      this.setCantidad(l, base * k);
    });
    fila.cantidad = k;
  }

  /** El descuento del combo se aplica igual a cada producto. */
  onDescComboChange(fila: FilaCombo<Carrito>, value: any): void {
    fila.lineas.forEach((l) => this.onDescLineaChange(l, value));
  }

  /** % de descuento del combo si todos sus productos llevan el mismo; null si varían. */
  descComboPct(fila: FilaCombo<Carrito>): number | null {
    return valorComun(fila.lineas.map((l) => this.descLineaPct(l)));
  }

  /** % de IVA del combo si todos sus productos llevan el mismo; null = "Varios". */
  ivaCombo(fila: FilaCombo<Carrito>): number | null {
    return valorComun(fila.lineas.map((l) => Number(this.getIvaActual(l)) || 0));
  }

  /** Valor por combo: suma de (valor unitario × unidades) de sus productos ÷ cantidad de combos. */
  private porCombo(fila: FilaCombo<Carrito>, valorUnitario: (l: Carrito) => number): number {
    const total = fila.lineas.reduce((acc, l) => acc + valorUnitario(l) * (Number(l?.cantidad) || 0), 0);
    return total / (fila.cantidad || 1);
  }

  comboPrecio(fila: FilaCombo<Carrito>): number {
    return this.porCombo(fila, (l) => this.itemPrecio(l));
  }

  comboValorBruto(fila: FilaCombo<Carrito>): number {
    return this.porCombo(fila, (l) => this.getValorBruto(l));
  }

  comboDescuentoUnitario(fila: FilaCombo<Carrito>): number {
    return this.porCombo(fila, (l) => this.getDescuentoUnitario(l));
  }

  comboPrecioSinIvaNeto(fila: FilaCombo<Carrito>): number {
    return this.porCombo(fila, (l) => this.getPrecioSinIvaNeto(l));
  }

  comboValorIvaNeto(fila: FilaCombo<Carrito>): number {
    return this.porCombo(fila, (l) => this.getValorIvaNeto(l));
  }

  comboPrecioTotalConIvaNeto(fila: FilaCombo<Carrito>): number {
    return this.porCombo(fila, (l) => this.getPrecioTotalConIvaNeto(l));
  }

  comboSubtotal(fila: FilaCombo<Carrito>): number {
    return fila.lineas.reduce((acc, l) => acc + this.itemSubtotal(l), 0);
  }

  comboSubtotalBruto(fila: FilaCombo<Carrito>): number {
    return fila.lineas.reduce((acc, l) => acc + this.itemSubtotalBruto(l), 0);
  }

  comboTieneDescuento(fila: FilaCombo<Carrito>): boolean {
    return fila.lineas.some((l) => this.descLineaPct(l) > 0);
  }

  // ---- Helpers de presentación de producto / línea ----
  productoTitulo(p: Producto): string {
    return (p as any)?.crearProducto?.titulo || (p as any)?.identificacion?.referencia || "—";
  }

  productoReferencia(p: Producto): string {
    return (p as any)?.identificacion?.referencia || "";
  }

  productoPrecio(p: Producto): number {
    return (p as any)?.precio?.precioUnitarioConIva || 0;
  }

  itemTitulo(item: Carrito): string {
    return (item?.producto as any)?.crearProducto?.titulo || "—";
  }

  itemReferencia(item: Carrito): string {
    return (item?.producto as any)?.identificacion?.referencia || "";
  }

  /**
   * Ruta de la foto principal del producto de la línea. La resuelve el pipe
   * `imagenProducto` (buena parte del catálogo trae rutas relativas de Osmosis
   * que sin resolver devuelven el HTML de la app en vez de la foto) y, si la URL
   * existe pero no carga, `appImageFallback` pone el placeholder.
   */
  itemImagen(item: Carrito): string {
    return (item?.producto as any)?.crearProducto?.imagenesPrincipales?.[0]?.urls || "";
  }

  // ---- T-20: precio/IVA por línea (réplica del carrito de venta asistida) ----

  /** Ítems libres y productos con `permitePrecioManual` admiten editar el precio base. */
  permitePrecioManual(item: Carrito): boolean {
    if (this.itemEsLibre(item)) return true;
    return (item?.producto as any)?.procesoComercial?.permitePrecioManual === true;
  }

  /**
   * Rango de precio por volumen que aplica a la cantidad del ítem (o null).
   * Réplica del carrito (`checkIVAPrice`): NO aplica volumen si el precio ya viene
   * por categoría de cliente (categoría > volumen). Tampoco si hay override manual.
   */
  private getRangoVolumen(item: Carrito): any {
    if ((item?.producto as any)?._precioAplicadoPorCategoria) return null;
    if (item?._precioManualOverride !== undefined && item?._precioManualOverride !== null && this.permitePrecioManual(item)) return null;
    if (item?._ivaManualOverride !== undefined && item?._ivaManualOverride !== null) return null;
    const preciosVolumen = escalasVivas((item?.producto as any)?.precio);
    if (!Array.isArray(preciosVolumen) || preciosVolumen.length === 0) return null;
    const cantidad = Number(item?.cantidad) || 0;
    for (const x of preciosVolumen) {
      const tieneMin = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
      const tieneMax = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
      if (!tieneMin || !tieneMax) continue;
      const ini = Number(x.numeroUnidadesInicial) || 0;
      const lim = Number(x.numeroUnidadesLimite) || Infinity;
      if (cantidad >= ini && cantidad <= lim) return x;
    }
    return null;
  }

  /**
   * Tier de volumen que aplica SOLO por cantidad, ignorando overrides. Se usa para
   * el camino de IVA-override: el override cambia la TARIFA, no qué escala aplica.
   */
  private rangoVolumenPorCantidad(item: Carrito): any {
    if ((item?.producto as any)?._precioAplicadoPorCategoria) return null;
    const preciosVolumen = escalasVivas((item?.producto as any)?.precio);
    if (!Array.isArray(preciosVolumen) || preciosVolumen.length === 0) return null;
    const cantidad = Number(item?.cantidad) || 0;
    for (const x of preciosVolumen) {
      const tieneMin = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
      const tieneMax = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
      if (!tieneMin || !tieneMax) continue;
      const ini = Number(x.numeroUnidadesInicial) || 0;
      const lim = Number(x.numeroUnidadesLimite) || Infinity;
      if (cantidad >= ini && cantidad <= lim) return x;
    }
    return null;
  }

  /**
   * Sin-IVA robusto de un tier de volumen: usa el campo almacenado y, si falta o es 0,
   * lo deriva de `valorUnitarioPorVolumenConIVA / (1 + valorIVAPorVolumen/100)`. Evita
   * que un dato legacy sin `valorUnitarioPorVolumenSinIVA` colapse al precio de 1 unidad.
   */
  private tierSinIva(rango: any, precioFallback: any): number {
    const sinIva = Number(rango?.valorUnitarioPorVolumenSinIVA) || 0;
    if (sinIva > 0) return sinIva;
    const conIva =
      Number(rango?.valorUnitarioPorVolumenConIVA) ||
      Number(rango?.valorUnitarioPorVolumenIva) ||
      0;
    const tierIva = Number(rango?.valorIVAPorVolumen) || 0;
    if (conIva > 0) return conIva / (1 + tierIva / 100);
    return Number(precioFallback?.precioUnitarioSinIva) || 0;
  }

  /**
   * Precio unitario SIN IVA base de la línea, respetando categoría y escala de volumen,
   * SIN aplicar ningún override de IVA. Es la base sobre la que se aplica la tarifa.
   */
  private precioSinIvaBaseLinea(item: Carrito): number {
    const precio = (item?.producto as any)?.precio;
    if ((item?.producto as any)?._precioAplicadoPorCategoria) {
      return Number(precio?.precioUnitarioSinIva) || 0;
    }
    const rango = this.rangoVolumenPorCantidad(item);
    if (rango) return this.tierSinIva(rango, precio);
    return Number(precio?.precioUnitarioSinIva) || 0;
  }

  /**
   * spec 010 — flag de cálculo unificado de IVA. OFF de fábrica → producción
   * intacta (getters legacy). Override por localStorage para QA/dark-launch.
   * Mismo patrón que `PaymentService.ivaCalcUnificadoEnabled`.
   */
  private get ivaCalcUnificadoEnabled(): boolean {
    try {
      const ls = localStorage.getItem("IVA_CALC_UNIFICADO");
      if (ls === "true") return true;
      if (ls === "false") return false;
    } catch {}
    return (environment as any).ivaCalcUnificado === true;
  }

  /**
   * spec 010 (T-14) — resolución canónica de la línea: { precioSinIVA, tarifa }
   * con ancla A (IVA = sinIVA × tarifa), jerarquía manual→categoría→volumen→base.
   * Delega en `resolverPrecioLinea` (núcleo único FE/BE), salvo el caso de precio
   * manual de ÍTEMS LIBRES, que la regla del editor admite (`permitePrecioManual`)
   * pero el núcleo no cubre (exige `procesoComercial.permitePrecioManual`); ese
   * caso se resuelve aquí con el mismo ancla para no romper líneas libres.
   */
  private resolverLineaCanonica(item: Carrito): { precioSinIVA: number; tarifa: number } {
    const precio = (item?.producto as any)?.precio || {};
    const ivaManual =
      item?._ivaManualOverride !== undefined && item?._ivaManualOverride !== null
        ? Number(item._ivaManualOverride)
        : null;
    if (
      item?._precioManualOverride !== undefined &&
      item?._precioManualOverride !== null &&
      this.permitePrecioManual(item)
    ) {
      return {
        precioSinIVA: Number(item._precioManualOverride) || 0,
        tarifa: ivaManual !== null ? ivaManual : Number(precio?.precioUnitarioIva) || 0,
      };
    }
    const ctx = { categoriaClienteId: (this.cotizacion?.cliente as any)?.categoria?.id ?? null };
    const r = resolverPrecioLinea(item, ctx);
    return { precioSinIVA: Number(r.precioSinIVA) || 0, tarifa: Number(r.tarifa) || 0 };
  }

  /** % de IVA vigente: override manual → volumen → del producto. */
  getIvaActual(item: Carrito): number {
    if (this.ivaCalcUnificadoEnabled) return this.resolverLineaCanonica(item).tarifa;
    if (item?._ivaManualOverride !== undefined && item?._ivaManualOverride !== null) {
      return Number(item._ivaManualOverride);
    }
    const rango = this.getRangoVolumen(item);
    if (rango) return Number(rango.valorIVAPorVolumen) || 0;
    return Number((item?.producto as any)?.precio?.precioUnitarioIva) || 0;
  }

  /**
   * Precio unitario CON IVA aplicando overrides (réplica de `checkPriceScale`).
   * - `_precioManualOverride` se interpreta como precio BASE (sin IVA) y se le
   *   aplica el IVA vigente, solo si el ítem permite precio manual.
   * - `_ivaManualOverride` recalcula desde el precio sin IVA del producto.
   * - sin overrides, usa el precio con IVA del producto.
   */
  itemPrecio(item: Carrito): number {
    // spec 010 (T-14): bajo el flag, el precio CON IVA se reconstruye desde el
    // ancla canónica (sinIVA × (1+tarifa)) en vez de des-grossar un conIVA
    // pre-guardado que puede ser incoherente.
    if (this.ivaCalcUnificadoEnabled) {
      const { precioSinIVA, tarifa } = this.resolverLineaCanonica(item);
      return precioSinIVA * (1 + tarifa / 100);
    }
    const precio = (item?.producto as any)?.precio;
    // Prioridad 0: override manual de precio (base sin IVA × (1+IVA)).
    if (
      item?._precioManualOverride !== undefined &&
      item?._precioManualOverride !== null &&
      this.permitePrecioManual(item)
    ) {
      const base = Number(item._precioManualOverride) || 0;
      const iva = this.getIvaActual(item);
      return base * (1 + iva / 100);
    }
    // Prioridad 0b: override manual de IVA. Mantiene la escala de volumen vigente
    // para la cantidad — el override solo cambia la TARIFA, no el precio base.
    // (Bug histórico: antes reseteaba al precio de 1 unidad / primera escala.)
    if (item?._ivaManualOverride !== undefined && item?._ivaManualOverride !== null) {
      const precioSinIva = this.precioSinIvaBaseLinea(item);
      return precioSinIva * (1 + item._ivaManualOverride / 100);
    }
    // Prioridad 2: precio por volumen según la cantidad. (La categoría, si aplica, ya
    // está horneada en precioUnitarioConIva y getRangoVolumen la excluye → categoría > volumen.)
    const rango = this.getRangoVolumen(item);
    if (rango) {
      return Number(rango.valorUnitarioPorVolumenConIVA) || 0;
    }
    // Prioridad 3: precio base (o el de categoría ya horneado).
    return Number(precio?.precioUnitarioConIva) || 0;
  }

  /**
   * La MISMA línea pero sin overrides manuales — base del "precio original".
   * `Carrito` es una interface plana, así que el spread conserva producto/cantidad.
   */
  private itemSinOverrides(item: Carrito): Carrito {
    return {
      ...item,
      _precioManualOverride: undefined,
      _ivaManualOverride: undefined,
    } as Carrito;
  }

  /**
   * Precio unitario CON IVA original (sin overrides) — para el tachado.
   * Delega en `itemPrecio` sobre la línea limpia en vez de leer
   * `precio.precioUnitarioConIva` a secas: así hereda escala de volumen, precio
   * por categoría y el flag de spec 010, igual que el precio vigente. (Antes el
   * tachado mostraba el precio de 1 unidad y salía MENOR que el precio actual
   * en líneas con volumen — D-046 arregló `itemPrecio` y olvidó este camino.)
   */
  itemPrecioOriginal(item: Carrito): number {
    return this.itemPrecio(this.itemSinOverrides(item));
  }

  /** % de IVA que traía la línea antes del override (volumen > producto). */
  itemIvaOriginal(item: Carrito): number {
    return this.getIvaActual(this.itemSinOverrides(item));
  }

  /**
   * ¿Mostrar el tachado? Solo si el precio cambió de verdad: `tieneOverride`
   * pregunta si tocaste el selector, no si el valor se movió (elegir el mismo
   * 19% que ya traía el producto dejaba un tachado idéntico al precio vigente).
   */
  mostrarPrecioOriginal(item: Carrito): boolean {
    if (!this.tieneOverride(item)) return false;
    return Math.abs(this.itemPrecioOriginal(item) - this.itemPrecio(item)) >= 1;
  }

  /** Precio unitario SIN IVA (deriva del precio con IVA y el IVA vigente). */
  getPrecioSinIva(item: Carrito): number {
    // spec 010 (T-14): bajo el flag, el sin-IVA es el resuelto por el núcleo
    // canónico (directo), no el des-grossado de un conIVA pre-guardado.
    if (this.ivaCalcUnificadoEnabled) return this.resolverLineaCanonica(item).precioSinIVA;
    const iva = this.getIvaActual(item);
    return this.itemPrecio(item) / (1 + iva / 100);
  }

  /** Valor del IVA por unidad. */
  getValorIva(item: Carrito): number {
    // spec 010 (T-14): bajo el flag, IVA por unidad = sinIVA × tarifa (ancla A).
    if (this.ivaCalcUnificadoEnabled) {
      const { precioSinIVA, tarifa } = this.resolverLineaCanonica(item);
      return precioSinIVA * (tarifa / 100);
    }
    return this.itemPrecio(item) - this.getPrecioSinIva(item);
  }

  // ---- Desglose numérico por línea (ClickUp wdu9v75qpz) ----
  // Getters puramente derivados para mostrar el desglose Bruto→Descuento→Neto→IVA→Total
  // en columnas separadas. No reemplazan itemPrecio/getPrecioSinIva/getValorIva/itemSubtotal
  // (que siguen siendo la fuente de verdad de precio y totales) — son solo su descomposición
  // para pantalla. Matemáticamente consistentes: getPrecioTotalConIvaNeto(item) * cantidad
  // == itemSubtotal(item), porque (1-d)*(1+r) == (1+r)*(1-d).

  /** Valor Bruto: precio unitario sin IVA, antes del descuento de línea. */
  getValorBruto(item: Carrito): number {
    return this.getPrecioSinIva(item);
  }

  /** Descuento de línea en moneda (el campo guardado es el % 0–100). */
  getDescuentoUnitario(item: Carrito): number {
    return this.getValorBruto(item) * (this.descLineaPct(item) / 100);
  }

  /** Precio Unitario (sin IVA), ya neto del descuento de línea. */
  getPrecioSinIvaNeto(item: Carrito): number {
    return this.getValorBruto(item) - this.getDescuentoUnitario(item);
  }

  /** Valor IVA por unidad, calculado sobre el precio ya neto del descuento. */
  getValorIvaNeto(item: Carrito): number {
    return this.getPrecioSinIvaNeto(item) * (this.getIvaActual(item) / 100);
  }

  /** Precio Unitario Total (con IVA), ya neto del descuento de línea. */
  getPrecioTotalConIvaNeto(item: Carrito): number {
    return this.getPrecioSinIvaNeto(item) + this.getValorIvaNeto(item);
  }

  /** ¿La línea tiene algún override manual (precio o IVA)? */
  tieneOverride(item: Carrito): boolean {
    return (
      (item?._precioManualOverride !== undefined && item?._precioManualOverride !== null) ||
      (item?._ivaManualOverride !== undefined && item?._ivaManualOverride !== null)
    );
  }

  /** Guarda el valor temporal mientras el usuario escribe (permite vacío). */
  onPrecioManualInput(item: Carrito, value: any): void {
    if (!item) return;
    item._precioManualTemp = value;
    if (value !== "" && value !== null && value !== undefined) {
      item._precioManualOverride = Number(value);
    }
  }

  /** Al confirmar (blur/enter): vacío o inválido restaura el precio original. */
  onPrecioManualConfirm(item: Carrito): void {
    if (!item) return;
    const temp = item._precioManualTemp;
    if (
      temp === "" ||
      temp === null ||
      temp === undefined ||
      isNaN(Number(temp)) ||
      Number(temp) < 0
    ) {
      item._precioManualOverride = undefined;
    } else {
      item._precioManualOverride = Number(temp);
    }
    delete item._precioManualTemp;
  }

  /** Cambia el % de IVA de la línea. */
  onIvaManualChange(item: Carrito, value: any): void {
    if (!item) return;
    const iva = Number(value);
    if (isNaN(iva) || iva < 0) return;
    item._ivaManualOverride = iva;
  }

  /** % de descuento de la línea (0–100), saneado. */
  descLineaPct(item: Carrito): number {
    const d = Number(item?.descuentoLinea) || 0;
    return Math.min(100, Math.max(0, d));
  }

  onDescLineaChange(item: Carrito, value: any): void {
    if (!item) return;
    let d = Number(value);
    if (isNaN(d) || d < 0) d = 0;
    if (d > 100) d = 100;
    item.descuentoLinea = d;
  }

  /** Subtotal de la línea CON IVA, ya aplicado el descuento de línea. */
  itemSubtotal(item: Carrito): number {
    const bruto = this.itemPrecio(item) * (item?.cantidad || 0);
    return bruto * (1 - this.descLineaPct(item) / 100);
  }

  /** Subtotal de la línea CON IVA, ANTES del descuento de línea (para tachado). */
  itemSubtotalBruto(item: Carrito): number {
    return this.itemPrecio(item) * (item?.cantidad || 0);
  }

  itemEsLibre(item: Carrito): boolean {
    return !(item?.producto as any)?.identificacion?.referencia;
  }

  /**
   * Precios por tipo de cliente (segmentación) definidos para el producto de la
   * línea. Indicador informativo: nombre de la categoría + precio. Marca como
   * `aplicado` el segmento que coincide con la categoría del cliente seleccionado
   * (el que efectivamente determina el precio de la línea).
   * Devuelve [] para empresas sin segmentación o ítems libres.
   */
  preciosSegmento(item: Carrito): SegmentoPrecio[] {
    return this.segmentosDeLinea(item).segmentos;
  }

  /**
   * Todas las listas del producto, ordenadas de mayor a menor precio, para el
   * anexo de precios sugeridos del documento.
   *
   * Se descartan las de precio 0: en el anexo saldrían como "$0" y se leerían
   * como que ese tipo de cliente se lo lleva gratis. En el editor sí se siguen
   * viendo (el chip es interno y un 0 ahí significa "lista sin tarifar").
   *
   * De mayor a menor porque así se lee una tarifa: se parte del precio más alto
   * y las demás listas se leen como el descuento que representan.
   */
  preciosSugeridos(item: Carrito): SegmentoPrecio[] {
    return this.segmentosDeLinea(item).sugeridos;
  }

  /**
   * Hay algo que anexar: al menos una línea con listas para sugerir. Ticket 1097:
   * los productos de un combo cerrado no van al anexo, sería desglosarlo por la puerta de atrás.
   */
  get hayPreciosSugeridos(): boolean {
    return this.lineasVisibles.some((it) => this.preciosSugeridos(it).length > 0);
  }

  /**
   * Resuelve (y memoriza) los segmentos de una línea. Ver `segmentosCache`: el
   * template pide esto varias veces por fila en cada detección de cambios.
   */
  private segmentosDeLinea(item: Carrito): {
    segmentos: SegmentoPrecio[];
    sugeridos: SegmentoPrecio[];
  } {
    const vacio = { segmentos: [], sugeridos: [] };
    if (!item || this.itemEsLibre(item)) return vacio;
    const lista = (item?.producto as any)?.preciosPorTipoCliente;
    if (!Array.isArray(lista) || lista.length === 0) return vacio;

    const categoriaId = (this.cotizacion.cliente as any)?.categoria?.id || "";
    const clave = `${categoriaId}|${this.tiposClienteVersion}`;
    const previo = this.segmentosCache.get(item as object);
    if (previo && previo.clave === clave) return previo;

    const segmentos: SegmentoPrecio[] = lista
      .filter((p: any) => p && p.activo === true)
      .map((p: any) => {
        const tipo = this.tiposCliente.find((t: any) => t?.id === p.tipoClienteId);
        return {
          nombre: this.rotuloTipoCliente(tipo, p.tipoClienteNombre, p.tipoClienteId) || "Segmento",
          descripcion: (tipo?.descripcion || p.tipoClienteNombre || "").trim(),
          precio: Number(p.precioConIva) || 0,
          aplicado: !!categoriaId && p.tipoClienteId === categoriaId,
        };
      });

    // Copia antes de ordenar: `sort` muta, y `segmentos` es lo que ven los chips
    // del editor, que van en el orden en que la empresa definió las listas.
    const sugeridos = segmentos
      .filter((s) => s.precio > 0)
      .slice()
      .sort((a, b) => b.precio - a.precio);

    const entrada = { clave, segmentos, sugeridos };
    this.segmentosCache.set(item as object, entrada);
    return entrada;
  }

  /**
   * Nombre de la lista de precios que se le aplicó a la línea, para el documento
   * que ve el cliente ("Precio a mayoristas").
   *
   * Va en la fila del producto para dejar claro con qué tarifa se cotizó. Las
   * demás listas ya no se ocultan: desde 2026-09-07 el documento lleva además el
   * anexo de precios sugeridos con todas (`preciosSugeridos`), por pedido de la
   * usuaria — la decisión anterior era mostrar solo esta.
   *
   * Vacío si el cliente no tiene tipo asignado o el producto no tiene precio
   * para ese tipo (ahí el precio salió de otra fuente y no hay lista que nombrar).
   */
  segmentoAplicado(item: Carrito): string {
    const aplicado = this.preciosSegmento(item).find((s) => s.aplicado);
    return aplicado ? aplicado.nombre : "";
  }

  /**
   * Precio de lista del segmento aplicado, para ponerlo junto al nombre en el
   * documento ("Precio a mayoristas: $86.789").
   *
   * Es el precio de la LISTA, no lo que termina cobrando la línea: el descuento
   * por producto, el override manual y los rangos por volumen se aplican después
   * y viajan en sus propias columnas. Va acá porque es la tarifa que nombra el
   * rótulo — igual que el chip del editor, que es de donde salió este dato.
   *
   * 0 cuando el segmento no trae precio: ahí el documento imprime solo el nombre
   * en vez de un "$0" que se leería como que el producto sale gratis.
   */
  segmentoAplicadoPrecio(item: Carrito): number {
    const aplicado = this.preciosSegmento(item).find((s) => s.aplicado);
    return aplicado ? Number(aplicado.precio) || 0 : 0;
  }

  /**
   * Rótulo corto del tipo de cliente para el chip de la línea.
   *
   * El chip tiene que caber al lado del precio, que es el dato que importa. Lo
   * guardado en `tipoClienteNombre` NO sirve: las cotizaciones viejas traen ahí
   * la DESCRIPCIÓN, que es un párrafo entero ("Lista B - Aquel cliente que asume
   * la propiedad de los productos para venderlos dentro de su propia red
   * comercial…") y tapaba el precio empujando la fila fuera de la pantalla.
   *
   * Orden: el nombre del catálogo manda; si el catálogo no cargó, se recorta lo
   * guardado por el primer separador (`Lista B - Aquel cliente…` → `Lista B`),
   * que es como quedaron escritas las descripciones.
   */
  private rotuloTipoCliente(tipo: any, guardado: string, id: string): string {
    const nombre = (tipo?.nombre || "").trim();
    if (nombre) return nombre;
    const texto = (guardado || tipo?.descripcion || "").trim();
    if (texto) {
      const corte = texto.split(/\s+[-–—:]\s+/)[0].trim();
      // Un corte que se come todo el rótulo (o que deja un párrafo igual de
      // largo) no ayuda: en ese caso se trunca por longitud y el texto completo
      // queda en el tooltip.
      if (corte && corte.length <= 32) return corte;
      return texto.length > 32 ? texto.slice(0, 32).trimEnd() + "…" : texto;
    }
    // Vacío, no el id: quien llama decide el respaldo. En el documento del
    // cliente imprimir un id crudo sería peor que no poner nada.
    return id;
  }

  // ---- Fechas / validez ----
  onEmisionChange(value: string): void {
    this.fechaEmision = value;
    this.recalcularVencimiento();
    this.reactivarSiVencidaExtendida();
  }

  onValidezChange(dias: number): void {
    this.validezDias = Number(dias) || 0;
    this.recalcularVencimiento();
    this.reactivarSiVencidaExtendida();
  }

  onVencimientoChange(value: string): void {
    this.fechaVencimiento = value;
    this.validezDias = this.diasEntre(this.fechaEmision, this.fechaVencimiento);
    this.reactivarSiVencidaExtendida();
  }

  /**
   * D-518 (F2-43·6, pregunta C11): un BORRADOR que se abre cuando su fecha de
   * validez ya pasó (p. ej. una solicitud de la página web que se completa
   * días después) propone hoy + los días de validez, y lo avisa. Al guardar o
   * enviar viaja esa fecha. No aplica a cotizaciones ya enviadas.
   */
  private actualizarValidezDeBorradorVencido(): void {
    if (String(this.cotizacion.estadoCotizacion || "borrador").toLowerCase() !== "borrador") return;
    const venc = this.fromInputDate(this.fechaVencimiento);
    if (!venc) return;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    if (venc.getTime() >= hoy.getTime()) return;
    const dias = Number(this.validezDias) > 0 ? Number(this.validezDias) : this.VALIDEZ_DEFAULT;
    this.validezDias = dias;
    this.fechaEmision = this.toInputDate(new Date());
    this.recalcularVencimiento();
    this.toastr.info(`La fecha de validez se actualizó a hoy + ${dias} días.`, "Validez actualizada", { timeOut: 5000 });
  }

  private recalcularVencimiento(): void {
    const base = this.fromInputDate(this.fechaEmision) || new Date();
    const venc = new Date(base);
    venc.setDate(venc.getDate() + (Number(this.validezDias) || 0));
    this.fechaVencimiento = this.toInputDate(venc);
  }

  /**
   * Reactiva una cotización VENCIDA cuando se extiende la vigencia a una fecha
   * futura: vuelve al estado 'enviada' y re-emite con fecha de hoy (D-045).
   * La vigencia elegida por el usuario se conserva; la validez se recalcula
   * desde hoy. No hace nada si la cotización no está vencida o sigue caducada.
   */
  private reactivarSiVencidaExtendida(): void {
    if (this.cotizacion.estadoCotizacion !== ("vencida" as EstadoCotizacion)) return;
    const venc = this.fromInputDate(this.fechaVencimiento);
    if (!venc) return;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    if (venc.getTime() < hoy.getTime()) return; // sigue vencida

    this.cotizacion.estadoCotizacion = "enviada" as EstadoCotizacion;
    this.fechaEmision = this.toInputDate(new Date());
    this.validezDias = this.diasEntre(this.fechaEmision, this.fechaVencimiento);
    this.toastr.info(
      "Cotización reactivada: estado 'Enviada' y emisión actualizada a hoy.",
      "Reactivada",
      { timeOut: 3500 }
    );
  }

  // ---- Helpers de presentación de cliente ----
  clienteNombre(cli: any): string {
    return nombreClienteCotizacion(cli);
  }

  clienteDocumento(cli: any): string {
    if (!cli) return "";
    return cli.documento || "";
  }

  clienteCorreo(cli: any): string {
    if (!cli) return "";
    return cli.correo_electronico_comprador || cli.correo || cli.email || "";
  }

  clienteCelular(cli: any): string {
    if (!cli) return "";
    const ind = cli.indicativo_celular_comprador || "";
    const num = cli.numero_celular_comprador || cli.celular || cli.telefono || "";
    return [ind, num].filter(Boolean).join(" ");
  }

  clienteCiudad(cli: any): string {
    if (!cli) return "";
    return cli.ciudad || cli.municipio || cli.ciudad_comprador || "";
  }

  /**
   * Tipo de cliente (segmentación) a mostrar como indicador. La fuente
   * autoritativa es `categoria` (la misma que define el precio por tipo de
   * cliente); si el cliente solo trae el `tipoCliente` del formulario, se usa
   * como respaldo (solo display, sin efecto en precios).
   */
  clienteTipo(cli: any): string {
    if (!cli) return "";
    const cat = cli.categoria;
    if (cat) {
      // Mismo criterio que los chips: el nombre del catálogo manda. Guardado en
      // el cliente puede venir la descripción, que es un párrafo entero.
      const tipo = this.tiposCliente.find((t: any) => t?.id === cat.id);
      const rotulo = this.rotuloTipoCliente(tipo, cat.nombre || cat.descripcion || "", "");
      if (rotulo) return rotulo;
    }
    return (cli.tipoCliente || "").trim();
  }

  /** Meta del cliente para el documento: documento · ciudad · celular · correo. */
  clienteMetaDoc(cli: any): string {
    return [
      this.clienteDocumento(cli),
      this.clienteCiudad(cli),
      this.clienteCelular(cli),
      this.clienteCorreo(cli),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  // ---- Datos de empresa para el encabezado del documento ----

  /** Nombre comercial / razón social usado como "logo" textual del documento. */
  get empresaNombre(): string {
    const e = this.security.getCompanyInformationLogged();
    return (e && ((e as any).nombreComercio || e.razonSocial)) || "Cotización";
  }

  /**
   * Línea secundaria del encabezado: razón social · NIT (si difiere).
   * El NIT sale de `currentCompany` (empresa), NO de `user` — `user.nit` es el
   * documento del vendedor logueado, no el de la empresa (ClickUp wdu9v75tux/wdu9v75tv2).
   * Mismo origen y formato (`nit-dv`) que `orden-venta.component.ts::getNitFormateado`.
   */
  get empresaMeta(): string {
    const e = this.security.getCompanyInformationLogged();
    const razon = (e && e.razonSocial) || "";
    let nit = "";
    try {
      const empresa = JSON.parse(localStorage.getItem("currentCompany") || "{}");
      const dv = empresa?.digitoVerificacion || "";
      nit = empresa?.nit ? `NIT ${empresa.nit}${dv ? "-" + dv : ""}` : "";
    } catch {
      nit = "";
    }
    return [razon !== this.empresaNombre ? razon : "", nit]
      .filter(Boolean)
      .join(" · ");
  }

  // ---- Banners del documento (paridad con la factura del pedido) ----
  // Encabezado y pie de página de la empresa + publicidad de Katuq al final,
  // tomados de `currentCompany.imageEmail` (igual que payment.service.ts).
  private readonly KATUQ_AD_URL =
    "https://d938ooj87gmqs.cloudfront.net/Empresas/Julsmind/imagenes/Email/Publicidad/Contactanos.png";

  private get _companyImageEmail(): any {
    const e: any = this.security.getCompanyInformationLogged();
    if (e?.imageEmail) return e.imageEmail;
    try {
      return JSON.parse(localStorage.getItem("currentCompany") || "{}")?.imageEmail || {};
    } catch {
      return {};
    }
  }

  // Cache de banners convertidos a data URL (base64). Se llena antes de generar el
  // PDF para que html2canvas pueda rasterizarlos (las URLs remotas se quedan en
  // blanco al rasterizar por CORS/timing, aunque sí se vean en pantalla).
  private bannerDataCache: { [k: string]: string } = {};

  /** Banner de encabezado de la empresa (data URL si está precargado, si no URL). */
  get bannerEncabezado(): string {
    return this.bannerDataCache["encabezado"] || this._companyImageEmail?.encabezado || "";
  }

  /** Banner de pie de página de la empresa (data URL si está precargado, si no URL). */
  get bannerPiePagina(): string {
    return (
      this.bannerDataCache["piepagina"] ||
      this._companyImageEmail?.piepagina ||
      this._companyImageEmail?.piePagina ||
      ""
    );
  }

  /** Publicidad de Katuq: la de la empresa si existe; si no, el banner por defecto. */
  get bannerPublicidad(): string {
    if (this.bannerDataCache["publicidad"]) return this.bannerDataCache["publicidad"];
    const propia = this._companyImageEmail?.publicidad;
    return propia && String(propia).trim() ? propia : this.KATUQ_AD_URL;
  }

  /**
   * Convierte una imagen remota a data URL (base64) vía el proxy del backend.
   * No se puede hacer `fetch` directo a Firebase Storage por CORS (el bucket no
   * expone Access-Control-Allow-Origin); el backend sí puede leerla. "" si falla.
   */
  private async toDataUrl(url: string): Promise<string> {
    if (!url || url.startsWith("data:")) return url || "";
    try {
      const res = await firstValueFrom(this.service.imageToBase64(url));
      return res?.dataUrl || "";
    } catch {
      return "";
    }
  }

  /** Precarga los 3 banners a data URL para incrustarlos en el PDF. Best-effort. */
  private async preloadBannersForPdf(): Promise<void> {
    const encUrl = this._companyImageEmail?.encabezado || "";
    const pieUrl = this._companyImageEmail?.piepagina || this._companyImageEmail?.piePagina || "";
    const adUrl = this.bannerPublicidad; // ya resuelve empresa→Katuq
    const [enc, pie, ad] = await Promise.all([
      this.toDataUrl(encUrl),
      this.toDataUrl(pieUrl),
      this.toDataUrl(adUrl),
    ]);
    if (enc) this.bannerDataCache["encabezado"] = enc;
    if (pie) this.bannerDataCache["piepagina"] = pie;
    if (ad) this.bannerDataCache["publicidad"] = ad;
  }

  // ---- Fotos de producto dentro del documento ----
  // Cache de la foto de cada producto convertida a data URL, indexada por su URL
  // absoluta. Mismo motivo que los banners: html2canvas no puede rasterizar una
  // imagen remota sin CORS (ni Firebase Storage ni el CDN de Osmosis lo exponen),
  // así que la foto se veía en pantalla pero en el PDF quedaba el hueco en blanco.
  private productoImgCache: { [url: string]: string } = {};

  /** URL absoluta de la foto de la línea (resuelve las rutas relativas de Osmosis). */
  private itemImagenAbsoluta(item: Carrito): string {
    return urlImagenAbsoluta(this.itemImagen(item)) || "";
  }

  /**
   * Foto de la línea para el documento: el data URL precargado si ya está, y si
   * no la URL remota (así la vista previa la muestra aunque la precarga falle).
   */
  itemImagenDoc(item: Carrito): string {
    const url = this.itemImagenAbsoluta(item);
    if (!url) return "";
    return this.productoImgCache[url] || url;
  }

  /**
   * Oculta la foto que no cargó. En el documento que recibe el cliente un ícono de
   * "imagen no disponible" estorba más de lo que informa, así que la línea se queda
   * solo con el texto (a diferencia del editor, donde sí va el placeholder).
   */
  ocultarImagenDoc(ev: Event): void {
    const img = ev.target as HTMLImageElement | null;
    if (img) img.style.display = "none";
  }

  /**
   * Precarga a data URL las fotos de los productos de la cotización, por el mismo
   * proxy del backend que usan los banners. Best-effort: la que falle se queda con
   * su URL remota y el resto del documento sale igual.
   */
  private async preloadItemImagesForPdf(): Promise<void> {
    const urls = Array.from(
      new Set(
        // Ticket 1097: un combo cerrado sale sin fotos de sus productos.
        this.lineasVisibles
          .map((it) => this.itemImagenAbsoluta(it))
          // Solo remotas: un `assets/...` local html2canvas ya lo rasteriza sin
          // ayuda, y mandarlo al proxy solo saca un 400 (no es una URL absoluta).
          .filter((u) => /^https?:\/\//i.test(u) && !this.productoImgCache[u])
      )
    );
    if (!urls.length) return;

    // De a 4: una cotización puede traer muchas líneas y cada foto es una llamada
    // al backend que además devuelve la imagen entera en base64.
    const LOTE = 4;
    for (let i = 0; i < urls.length; i += LOTE) {
      const lote = urls.slice(i, i + LOTE);
      const datos = await Promise.all(lote.map((u) => this.toDataUrl(u)));
      for (let j = 0; j < lote.length; j++) {
        if (!datos[j]) continue;
        this.productoImgCache[lote[j]] = await this.reducirDataUrl(datos[j]);
      }
    }
  }

  /**
   * Reduce la foto a miniatura antes de incrustarla. La imagen de catálogo pesa
   * varios MB y en el documento se pinta a 40px: sin esto cada línea mete su
   * imagen completa en el DOM y html2canvas las rasteriza todas a tamaño real.
   * Si algo falla devuelve el data URL original (mejor pesado que sin foto).
   */
  private reducirDataUrl(dataUrl: string, lado = 160): Promise<string> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const escala = Math.min(1, lado / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * escala));
          const h = Math.max(1, Math.round(img.height * escala));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(dataUrl);
          // Fondo blanco: el PNG con transparencia sale con el fondo en negro al
          // pasarlo a JPEG.
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  /** Precio unitario SIN IVA para la columna "Precio" del documento. */
  docPrecioUnit(item: Carrito): number {
    return this.getPrecioSinIva(item);
  }

  get clienteSeleccionado(): any | null {
    return this.cotizacion.cliente || null;
  }

  // ---- T-21: totales + descuento por línea + descuento global ----

  /** Subtotal BRUTO: suma de bases SIN IVA por línea (precio sin IVA × cantidad), antes de descuentos. */
  get subtotal(): number {
    return (this.cotizacion.items || []).reduce(
      (acc, item) => acc + this.getPrecioSinIva(item) * (item?.cantidad || 0),
      0
    );
  }

  /** Suma de descuentos por línea (sobre base SIN IVA). */
  get totalDescuentoLineas(): number {
    return (this.cotizacion.items || []).reduce(
      (acc, item) =>
        acc +
        this.getPrecioSinIva(item) * (item?.cantidad || 0) * (this.descLineaPct(item) / 100),
      0
    );
  }

  /** Subtotal SIN IVA neto de descuentos por línea (base para el descuento global). */
  private get subtotalNetoLineas(): number {
    return this.subtotal - this.totalDescuentoLineas;
  }

  /** IVA por línea ya neto del descuento de línea (antes del descuento global). */
  private get ivaNetoLineas(): number {
    return (this.cotizacion.items || []).reduce(
      (acc, item) =>
        acc +
        this.getValorIva(item) * (item?.cantidad || 0) * (1 - this.descLineaPct(item) / 100),
      0
    );
  }

  /** % de descuento global (0–100), saneado. */
  get descGlobalPct(): number {
    const d = Number(this.cotizacion.descGlobal) || 0;
    return Math.min(100, Math.max(0, d));
  }

  /** Valor del descuento global (sobre el subtotal ya neto de descuentos por línea). */
  get totalDescuentoGlobal(): number {
    return this.subtotalNetoLineas * (this.descGlobalPct / 100);
  }

  /** Descuento total mostrado: descuentos por línea + descuento global. */
  get totalDescuento(): number {
    return this.totalDescuentoLineas + this.totalDescuentoGlobal;
  }

  /** Base gravable: subtotal bruto menos todos los descuentos. */
  get baseGravable(): number {
    return this.subtotal - this.totalDescuento;
  }

  /** IVA sobre la base ya descontada (descuentos de línea y global aplican antes de IVA). */
  get totalImpuesto(): number {
    return this.ivaNetoLineas * (1 - this.descGlobalPct / 100);
  }

  /** Total a pagar. */
  get total(): number {
    return this.baseGravable + this.totalImpuesto;
  }

  onDescGlobalChange(value: any): void {
    let d = Number(value);
    if (isNaN(d) || d < 0) d = 0;
    if (d > 100) d = 100;
    this.cotizacion.descGlobal = d;
  }

  // ---- Estado ----
  get estado(): EstadoCotizacion {
    return this.cotizacion.estadoCotizacion;
  }

  /**
   * Estados que el usuario puede fijar manualmente desde el editor.
   * `vencida` y `convertida` son derivados del sistema (expiración / conversión a
   * pedido) y no se asignan a mano.
   */
  get estadosEditables(): { value: EstadoCotizacion; label: string }[] {
    return ESTADOS_COTIZACION.filter(
      (e) => e.value !== "vencida" && e.value !== "convertida"
    );
  }

  estadoLabel(value: EstadoCotizacion): string {
    return (
      ESTADOS_COTIZACION.find((e) => e.value === value)?.label || value
    );
  }

  /**
   * Ticket 1207: pasar a "Rechazada" pide el motivo (obligatorio). Si se cancela,
   * el estado no cambia y el selector vuelve a mostrar el anterior.
   */
  async cambiarEstado(value: EstadoCotizacion, selector?: HTMLSelectElement): Promise<void> {
    if (value !== "rechazada" || this.estado === "rechazada") {
      this.cotizacion.estadoCotizacion = value;
      return;
    }
    const rechazo = await this.pedirMotivoRechazo();
    if (!rechazo) {
      const i = this.estadosEditables.findIndex((e) => e.value === this.estado);
      if (selector && i >= 0) selector.selectedIndex = i;
      return;
    }
    this.cotizacion.rechazo = rechazo;
    this.cotizacion.estadoCotizacion = value;
    this.toastr.info("Guarda la cotización para registrar el rechazo.", "Motivo anotado");
  }

  /** Ticket 1202: margen mínimo de la empresa y si esta cotización queda por debajo. */
  get margenMinimoEmpresa(): number {
    return Number(this.configCotizacion && (this.configCotizacion as any).margenMinimo) || 0;
  }

  get margenBajo(): boolean {
    const m = this.cotizacion.margen;
    return !!m && m.completo && m.pct !== null && this.margenMinimoEmpresa > 0 && m.pct < this.margenMinimoEmpresa;
  }

  /** Motivos de la empresa (o los de siempre) para el rechazo. */
  get motivosRechazo(): string[] {
    const propios = (this.configCotizacion && this.configCotizacion.motivosRechazo) || [];
    return propios.length ? propios : ["Precio alto", "Tiempo de entrega", "Eligió a la competencia", "Sin respuesta del cliente", "Sin presupuesto", "Producto no disponible", "Otro"];
  }

  private async pedirMotivoRechazo(): Promise<{ motivo: string; detalle: string; competidor: string; comentario: string } | null> {
    const esc = (v: string) => String(v || "").replace(/[&<>"']/g, (ch) => (({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[ch]));
    const opciones = this.motivosRechazo.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("");
    const campo = "display:block;width:100%;margin:4px 0 12px;padding:9px 11px;border:1px solid #dedbea;border-radius:11px;font-size:14px";
    const etiqueta = "display:block;text-align:left;font-size:12px;font-weight:700;color:#6b6880;text-transform:uppercase";
    const r = await Swal.fire({
      title: "¿Por qué se perdió esta cotización?",
      html:
        `<label style="${etiqueta}">Motivo</label><select id="rch-motivo" style="${campo}"><option value="">Escoge uno</option>${opciones}</select>` +
        `<label style="${etiqueta}">Cuál (si es "Otro")</label><input id="rch-detalle" maxlength="300" style="${campo}">` +
        `<label style="${etiqueta}">Competidor (opcional)</label><input id="rch-competidor" maxlength="120" style="${campo}">` +
        `<label style="${etiqueta}">Comentario (opcional)</label><textarea id="rch-comentario" maxlength="500" rows="2" style="${campo}"></textarea>`,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: "Marcar como rechazada",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
      preConfirm: () => {
        const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | null)?.value || "").trim();
        const motivo = val("rch-motivo");
        const detalle = val("rch-detalle");
        if (!motivo) { Swal.showValidationMessage("Escoge el motivo del rechazo."); return false; }
        if (motivo.toLowerCase() === "otro" && !detalle) { Swal.showValidationMessage("Escribe cuál fue el motivo."); return false; }
        return { motivo, detalle, competidor: val("rch-competidor"), comentario: val("rch-comentario") };
      },
    });
    return r.isConfirmed && r.value ? (r.value as any) : null;
  }

  /** Ticket 1207: el administrador ajusta la lista de motivos de la empresa. */
  async editarMotivosRechazo(): Promise<void> {
    const actuales = this.motivosRechazo.filter((m) => m.toLowerCase() !== "otro");
    const r = await Swal.fire({
      title: "Motivos de rechazo",
      input: "textarea",
      inputValue: actuales.join("\n"),
      inputLabel: "Uno por línea. \"Otro\" se agrega siempre al final.",
      showCancelButton: true,
      confirmButtonText: "Guardar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
      inputValidator: (v) => (String(v || "").split("\n").map((x) => x.trim()).filter(Boolean).length ? null : "Escribe al menos un motivo."),
    });
    if (!r.isConfirmed) return;
    const lista = String(r.value || "").split("\n").map((x) => x.trim()).filter(Boolean);
    this.subs.push(this.service.updateConfig({ motivosRechazo: lista }).subscribe({
      next: (res) => {
        if (res && res.success) {
          this.configCotizacion = { ...(this.configCotizacion || { terminosBase: "" }), motivosRechazo: [...lista.filter((m) => m.toLowerCase() !== "otro"), "Otro"] };
          this.toastr.success("Motivos de rechazo guardados.");
        } else {
          this.toastr.error((res && res.message) || "No se pudieron guardar los motivos.");
        }
      },
      error: (e) => this.toastr.error(e?.error?.message || "No se pudieron guardar los motivos."),
    }));
  }

  // ---- Ticket 1208: línea de tiempo de estados ----

  get lineaDeTiempo(): EventoEstadoCotizacion[] {
    return this.cotizacion.lineaDeTiempo || [];
  }

  etiquetaEvento(e: EventoEstadoCotizacion): string {
    if (e.a === "creada") return "Creada";
    return this.estadoLabel(e.a as EstadoCotizacion);
  }

  fechaEvento(iso: string): string {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  // ---- T-22: guardar (create/edit) + validaciones ----

  /** ¿La cotización tiene lo mínimo para guardarse? (cliente + ≥1 producto). */
  get puedeGuardar(): boolean {
    return !!this.cotizacion.cliente && (this.cotizacion.items || []).length > 0;
  }

  guardar(): void {
    if (this.saving) return;

    // Validaciones (EARS persistencia: cliente + ≥1 producto).
    if (!this.cotizacion.cliente) {
      this.toastr.warning("Selecciona un cliente antes de guardar.", "Falta el cliente");
      return;
    }
    if (!this.cotizacion.items || this.cotizacion.items.length === 0) {
      this.toastr.warning("Agrega al menos un producto.", "Sin productos");
      return;
    }
    // Ítems libres deben tener descripción.
    const libreSinNombre = this.cotizacion.items.some(
      (it) =>
        this.itemEsLibre(it) &&
        !((it?.producto as any)?.crearProducto?.titulo || "").trim()
    );
    if (libreSinNombre) {
      this.toastr.warning("Hay un ítem libre sin descripción.", "Ítem incompleto");
      return;
    }

    const emisionIso =
      this.fromInputDate(this.fechaEmision)?.toISOString() || new Date().toISOString();
    const vencIso = this.fromInputDate(this.fechaVencimiento)?.toISOString();

    // Payload: totales del frontend (source of truth, backend no recalcula — T-04).
    const payload: Cotizacion = {
      ...this.cotizacion,
      vendedor: this.cotizacion.vendedor || this.vendedorActual(),
      descGlobal: this.descGlobalPct,
      subtotal: this.subtotal,
      totalDescuento: this.totalDescuento,
      baseGravable: this.baseGravable,
      totalImpuesto: this.totalImpuesto,
      total: this.total,
      fechaEmision: emisionIso,
      fechaVencimiento: vencIso,
      validezDias: this.validezDias,
    };

    this.saving = true;
    // `any`: la unión de los dos Observable (edit/create) no expone una firma de
    // `.subscribe` combinable; ambos respondan `{ success }` para nuestro uso.
    const req$: any = this.cotizacionId
      ? this.service.edit({ ...payload, id: this.cotizacionId })
      : this.service.create(payload);

    const sub = req$.subscribe({
      next: (res: any) => {
        this.saving = false;
        if (res && res.success === false) {
          this.toastr.error(res.message || "No se pudo guardar la cotización.");
          return;
        }
        this.toastr.success(
          this.cotizacionId ? "Cotización actualizada." : "Cotización creada.",
          "Guardado"
        );
        this.router.navigate(["/cotizaciones"]);
      },
      error: (e: any) => {
        this.saving = false;
        // Ticket 1207: el servidor explica qué falta (por ejemplo, el motivo del rechazo).
        this.toastr.error(e?.error?.message || "No se pudo guardar la cotización.");
      },
    });
    this.subs.push(sub);
  }

  // ---- T-23: PDF (jsPDF + autoTable) ----

  /** Formatea un valor como moneda COP (sin decimales). */
  private formatCurrency(value: number): string {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    }).format(Number(value) || 0);
  }

  /** Texto descriptivo de una línea para el PDF / WhatsApp. */
  private itemDescripcion(item: Carrito): string {
    const titulo = this.itemTitulo(item);
    const ref = this.itemReferencia(item);
    return ref ? `${titulo} (Ref: ${ref})` : titulo;
  }

  // ---- Vista previa del documento (mismo HTML que el PDF) ----

  /** Abre el overlay con la vista previa del documento para el cliente. */
  async abrirVistaPrevia(): Promise<void> {
    if (!this.puedeGuardar) {
      this.toastr.warning(
        "Agrega un cliente y al menos un producto para ver la cotización.",
        "Faltan datos"
      );
      return;
    }
    this.showPreview = true;
    // Los banners usan crossorigin="anonymous" (lo necesita html2canvas para el PDF),
    // y Firebase Storage no expone CORS: sin precargarlos a data URL, el navegador
    // bloquea la carga y la vista previa se ve sin encabezado/pie/publicidad.
    // Las fotos de producto se precargan acá mismo para que la vista previa muestre
    // exactamente lo que va a salir impreso (es lo único que hace esta pantalla).
    await Promise.all([this.preloadBannersForPdf(), this.preloadItemImagesForPdf()]);
    this.cdr.detectChanges();
  }

  cerrarVistaPrevia(): void {
    this.showPreview = false;
    if (this.volverAlListadoAlCerrar) {
      this.volverAlListadoAlCerrar = false;
      this.router.navigate(["/cotizaciones"]);
    }
  }

  /**
   * Genera y descarga el PDF capturando el documento HTML (`#docCapture`) con
   * html2pdf.js — el mismo marcado que muestra la vista previa, de modo que el
   * PDF y la previsualización son idénticos al diseño de referencia. html2pdf se
   * importa dinámicamente para no engordar el bundle inicial del módulo.
   */
  async descargarPDF(): Promise<void> {
    if (this.generandoPDF) return;
    if (!this.puedeGuardar) {
      this.toastr.warning(
        "Agrega un cliente y al menos un producto para generar el PDF.",
        "Faltan datos"
      );
      return;
    }
    this.generandoPDF = true;
    try {
      const html2pdf = (await import("html2pdf.js")).default;

      // Incrustar banners y fotos de producto como base64 para que html2canvas los
      // rasterice (las URLs remotas se ven en pantalla pero quedan en blanco en el PDF).
      await Promise.all([this.preloadBannersForPdf(), this.preloadItemImagesForPdf()]);
      this.cdr.detectChanges();
      // Pequeña espera para que el navegador pinte las <img> con el data URL.
      await new Promise((r) => setTimeout(r, 80));

      const element = this.docCapture?.nativeElement?.querySelector(".cot-doc");
      if (!element) {
        throw new Error("Documento no encontrado");
      }

      const filename = `cotizacion-${this.cotizacion.nroCotizacion || "borrador"}.pdf`;
      const options = {
        margin: [10, 10, 12, 10],
        filename,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        // Ticket 1596: 'avoid-all' metía un relleno antes de CUALQUIER elemento que cruzara la página,
        // también de th/td, y eso descuadraba las columnas de la tabla. Solo se evita cortar filas y el encabezado.
        pagebreak: { mode: ["css", "legacy"], avoid: ["tr", ".doc-head"] },
      };

      await html2pdf().from(element).set(options).save();
    } catch (e) {
      this.toastr.error("No se pudo generar el PDF.");
    } finally {
      this.generandoPDF = false;
    }
  }

  // ---- T-24: enviar por WhatsApp ----

  /**
   * Abre WhatsApp (wa.me) con un mensaje prellenado (número, total, validez). Usa
   * el celular del cliente si está disponible; si no, abre WhatsApp sin destino.
   */
  enviarWhatsApp(): void {
    if (!this.puedeGuardar) {
      this.toastr.warning(
        "Agrega un cliente y al menos un producto para compartir.",
        "Faltan datos"
      );
      return;
    }
    // El link público necesita una cotización guardada (con id).
    if (!this.cotizacionId) {
      this.toastr.info(
        "Guarda la cotización antes de compartir el enlace de aprobación.",
        "Guarda primero"
      );
      return;
    }

    this.compartiendo = true;
    this.service.generarShareToken(this.cotizacionId).subscribe({
      next: (res) => {
        this.compartiendo = false;
        const token = res?.data?.token || "";
        const link = token ? `${window.location.origin}/c/${token}` : "";
        // Compartir = enviar: refleja localmente el cambio de estado del backend.
        if (this.cotizacion.estadoCotizacion === "borrador") {
          this.cotizacion.estadoCotizacion = "enviada" as any;
        }

        const cli = this.cotizacion.cliente as any;
        const telefono = this.celularWhatsApp(cli);
        const saludo = this.cotizacion.contactoDestino?.nombre || this.clienteNombre(cli) || "";
        const lineas = [
          `Hola ${saludo}`.trim() + ",",
          "",
          `Te comparto la cotización ${this.cotizacion.nroCotizacion || ""}.`,
          `Total: ${this.formatCurrency(this.total)}`,
          this.fechaVencimiento ? `Válida hasta: ${this.fechaVencimiento}` : "",
          link ? "" : null,
          link ? `Puedes verla y aprobarla aquí: ${link}` : null,
          "",
          "Quedo atento(a) a tus comentarios.",
        ].filter((l) => l !== null && l !== undefined);

        const mensaje = encodeURIComponent(lineas.join("\n"));
        const url = telefono
          ? `https://wa.me/${telefono}?text=${mensaje}`
          : `https://wa.me/?text=${mensaje}`;
        window.open(url, "_blank");
      },
      error: () => {
        this.compartiendo = false;
        this.toastr.error("No se pudo generar el enlace para compartir.", "Error");
      },
    });
  }

  // ---- Navegación ----
  volver(): void {
    this.router.navigate(["/cotizaciones"]);
  }

  // ---- Utilidades de fecha (input date <-> ISO) ----
  private toInputDate(value: string | Date): string {
    const d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  private fromInputDate(value: string): Date | null {
    if (!value) return null;
    const d = new Date(value + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }

  private diasEntre(desde: string, hasta: string): number {
    const a = this.fromInputDate(desde);
    const b = this.fromInputDate(hasta);
    if (!a || !b) return this.VALIDEZ_DEFAULT;
    return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
  }
}
