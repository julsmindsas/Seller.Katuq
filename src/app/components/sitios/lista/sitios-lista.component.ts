import { Component, HostListener, OnDestroy, OnInit } from "@angular/core";
import Swal from "sweetalert2";
import { ActivatedRoute, Router } from "@angular/router";
import { ToastrService } from "ngx-toastr";
import { PlantillaSitio, Sitio, SitiosService, PropuestaCampana } from "../sitios.service";
import { BloqueSitio } from "../../sitio-render/sitio-render.component";
import { environment } from "../../../../environments/environment";
import { CompanyFeaturesService } from "../../../shared/services/company-features.service";
import { AgencyAccessService } from "../../agencia/agencia.service";
import { leerSesionAgencia } from "../../../shared/services/interceptor/agencia-sesion";
import { EstadoDeTarjeta, esperaAlProveedor, estadoDeTarjeta, sitioSinTerminar } from "../tienda-en-un-paso/tienda-en-un-paso.logic";
import {
  DESCRIPCION_MAX,
  DESCRIPCION_MIN,
  EJEMPLOS_DESCRIPCION,
  NOMBRE_MAX,
  letrasQueFaltan,
  mensajeDeErrorPaginaConIA,
  validarDescripcion,
} from "./pagina-con-ia.logic";
import { PrecargaTienda, leerEnlaceTienda, ProveedorDelEnlace } from "./enlace-tienda.logic";

/** Nombre humano de cada tipo de bloque, para los chips de la plantilla. */
const NOMBRE_BLOQUE: { [tipo: string]: string } = {
  encabezado: "Encabezado",
  anuncio: "Barra de anuncios",
  hero: "Portada",
  texto: "Sobre tu negocio",
  galeria: "Galería",
  seccion: "Sección libre",
  columnas: "Columnas",
  popup: "Popup de bienvenida",
  banner: "Banners",
  imagen: "Imagen",
  botones: "Botones",
  separador: "Separador",
  productos: "Productos",
  catalogo: "Catálogo completo",
  buscador: "Busca tu detalle",
  categorias: "Categorías",
  promo: "Foto con argumento",
  destacado: "Producto destacado",
  contador: "Cuenta regresiva",
  suscripcion: "Boletín",
  instagram: "Instagram",
  marcas: "Marcas",
  whatsapp: "WhatsApp",
  formulario: "Formulario",
  faq: "Preguntas frecuentes",
  sobre: "Sobre nosotros",
  comoComprar: "Cómo comprar",
  video: "Video",
  resenas: "Reseñas",
  ubicacion: "Ubicación",
  sucursales: "Sucursales",
  agenda: "Agenda de visitas",
  footer: "Pie de página",
};

/**
 * Listado de sitios del comercio y creación de uno nuevo.
 *
 * Crear es un solo camino: se elige la plantilla del sector y qué se quiere
 * lograr con la página, y Katuq devuelve una primera propuesta ya vestida con la
 * marca del negocio y sus productos reales. No interviene ningún modelo de
 * lenguaje: los textos están escritos a mano, plantilla por plantilla y objetivo
 * por objetivo, así que la misma entrada produce siempre la misma página.
 */
@Component({
  selector: "app-sitios-lista",
  templateUrl: "./sitios-lista.component.html",
  styleUrls: ["./sitios-lista.component.scss"],
})
export class SitiosListaComponent implements OnInit, OnDestroy {
  cargando = true;
  sitios: Sitio[] = [];

  /**
   * Para mostrar la dirección completa en cada tarjeta. El valor por defecto
   * no sobra: los environments están en .gitignore, así que una copia del repo
   * compilada en otra máquina no lo trae y la tarjeta diría "mi-tienda.undefined".
   */
  dominioSitios = environment.dominioSitios || "katuq.com";

  /** Id del sitio cuyo enlace se acaba de copiar, para el "¡Copiado!". */
  copiadoId = "";
  private tempCopiado: any = null;

  // Asistente de creación
  mostrandoAsistente = false;
  paso: "tipo" | "plantilla" | "datos" | "describe" = "tipo";
  plantillas: PlantillaSitio[] = [];
  cargandoPlantillas = false;
  plantillaElegida: PlantillaSitio | null = null;

  /** Filtro de sector del selector de plantillas. "" = todas. */
  sectorFiltro = "";

  /**
   * Qué quiere crear el comerciante. Antes no se preguntaba y TODO nacía como
   * landing, aunque el tipo `tienda` existiera desde el principio.
   */
  tipoElegido: "landing" | "catalogo" | "tienda" = "landing";
  /**
   * Una sola pregunta de intención: qué tipo de página Y para qué. Antes se
   * preguntaba el tipo en el paso 1 y "¿qué quieres lograr?" en el paso 3,
   * que era la misma decisión dos veces.
   */
  intencionElegida = "";
  tipos = [
    {
      id: "tienda-vender",
      tipo: "tienda" as const,
      objetivoId: "vender",
      nombre: "Vender en línea",
      pista: "Tienda con carrito y pago; el pedido entra a Katuq",
    },
    {
      id: "catalogo-vender",
      tipo: "catalogo" as const,
      objetivoId: "vender",
      nombre: "Mostrar mis productos con precio",
      pista: "Catálogo para compartir, sin carrito; te piden por WhatsApp",
    },
    {
      id: "landing-contactos",
      tipo: "landing" as const,
      objetivoId: "contactos",
      nombre: "Conseguir contactos",
      pista: "Un sitio con formulario y WhatsApp para que te escriban",
    },
    {
      id: "landing-conocer",
      tipo: "landing" as const,
      objetivoId: "conocer",
      nombre: "Que conozcan mi negocio",
      pista: "Quién eres, qué haces y cómo llegar",
    },
  ];

  /** Objetivo de la página. Llega del servidor junto con las plantillas. */
  objetivoId = "";
  objetivos: { id: string; nombre: string; pista: string }[] = [];

  /** Productos a destacar, elegidos con el mismo selector del editor. */
  productoIds: string[] = [];
  mostrandoSelector = false;

  nombre = "";
  /**
   * Ticket 1218: dirección pública que va a quedar (antes de crear). Sale del
   * nombre hasta que el comercio la escriba a mano.
   */
  slugNuevo = "";
  slugEditado = false;
  slugEstado: "" | "revisando" | "libre" | "ocupada" | "invalida" = "";
  private slugTimer: any = null;
  private slugConsulta = 0;
  /** Descripción en una línea. Va al SEO de la página, no a ningún modelo. */
  objetivo = "";
  conIA = false;
  creando = false;

  // Página con IA desde una descripción (bandera `landingPrompt`)
  descripcionIA = "";
  nombreIA = "";
  creandoConIA = false;
  readonly ejemplosDescripcion = EJEMPLOS_DESCRIPCION;
  readonly descripcionMax = DESCRIPCION_MAX;
  readonly descripcionMin = DESCRIPCION_MIN;
  readonly nombreMax = NOMBRE_MAX;

  constructor(
    private service: SitiosService,
    private router: Router,
    private toastr: ToastrService,
    // Banderas por comercio: decide si se ofrece "Tu tienda en minutos con IA".
    public features: CompanyFeaturesService,
    // Para leer el enlace que entrega el chat de Opttia (nombre y descripción de la tienda).
    private route: ActivatedRoute,
    // Ticket 1253: enlaces del modo agencia, solo con el interruptor global encendido.
    private agencia: AgencyAccessService
  ) {}

  /** Ticket 1253: el acceso de agencia está disponible, y si esta sesión ya es de agencia. */
  agenciaHabilitada = false;
  enModoAgencia = !!leerSesionAgencia();

  // ── Tienda en minutos con IA, en un solo paso (bandera singleStepStore) ──────
  // Nace APAGADA: con la bandera ausente nada de esto se dibuja y la lista se ve y se
  // comporta exactamente como antes. Quien manda es el servidor (responde 403 si está apagada).

  mostrandoTiendaEnUnPaso = false;
  /** Lo que el chat de Opttia dejó escrito en el enlace: la pantalla abre con esto puesto. */
  precargaNombre = "";
  precargaDescripcion = "";
  /** La tienda nace con los productos de este proveedor de «Qué vender». */
  precargaProveedor: ProveedorDelEnlace | null = null;
  /** El enlace del chat, leído al abrir la pantalla y gastado una sola vez (cuando la lista ya cargó). */
  private enlaceTienda: PrecargaTienda | null = null;
  /** Una tienda de esta función que quedó a medias: se muestra su avance en vez del formulario. */
  sitioPendienteId = "";
  private vigilancia: any = null;

  /**
   * Ticket 1175: la ruta `sitios/catalogos` abre esta misma lista mostrando
   * solo los catálogos y creando catálogos por defecto. Null = todas las páginas.
   */
  get soloTipo(): "catalogo" | "landing" | null {
    // Con la misma guarda que el enlace del chat (línea de queryParamMap): sin ruta, todas.
    const tipo = this.route?.snapshot?.data?.["tipo"];
    // D-546: la ruta `sitios/landings` hace lo mismo con las landings.
    return tipo === "catalogo" || tipo === "landing" ? tipo : null;
  }

  /**
   * Un sitio sin `tipo` es una landing: así lo trata el servidor (`sitio.tipo || "landing"`) al crear, duplicar y
   * armar su respuesta. En producción hoy todos traen tipo (revisado el 2026-10-23: 10 tiendas, 3 landings, 1 catálogo).
   */
  private coincideConElFiltro(sitio: Sitio): boolean {
    const tipo = this.soloTipo;
    if (!tipo) { return true; }
    return tipo === "landing" ? !sitio.tipo || sitio.tipo === "landing" : sitio.tipo === tipo;
  }

  /** Página cuyas métricas se están viendo. Null = ninguna. */
  sitioMetricas: Sitio | null = null;

  /** Kit de marca abierto. */
  mostrandoMarca = false;
  /** Logo de la empresa: si falta, se ofrece cargarlo antes que nada. */
  logoMarca = "";
  /** Sector del kit, para preseleccionar el filtro de plantillas. */
  sectorMarca = "";
  /** Ticket 1223: la frase de Mi marca; con ella el asistente no vuelve a pedir la descripción. */
  fraseMarca = "";
  /** El comerciante quiere otra descripción solo para esta página. */
  objetivoPropio = false;

  /** F5-30: «Traer mi tienda» (el botón solo se ve con la bandera storeMigrationImport). */
  traerMiTienda(): void {
    this.router.navigate(["/migrar-tienda"]);
  }

  ngOnInit(): void {
    this.leerEnlaceDelChat();
    if (!this.enModoAgencia) this.agencia.habilitado().subscribe((h) => (this.agenciaHabilitada = h));
    this.cargar();
    this.cargarMarca();
  }

  /**
   * El chat de Opttia entrega `/sitios?tiendaEnUnPaso=1&nombre=…&descripcion=…`. Con la bandera
   * apagada el enlace no hace nada. Se lee aquí, se limpia de la dirección (un refresco no vuelve a
   * abrirlo) y la pantalla se abre cuando la lista ya cargó, para saber si hay una tienda sin terminar.
   */
  private leerEnlaceDelChat(): void {
    if (!this.features.isEnabled("singleStepStore")) return;
    const mapa = this.route && this.route.snapshot && this.route.snapshot.queryParamMap;
    const precarga = mapa ? leerEnlaceTienda((clave) => mapa.get(clave)) : null;
    if (!precarga) return;
    this.enlaceTienda = precarga;
    if (this.router && typeof this.router.navigate === "function") {
      void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  private abrirDesdeEnlace(): void {
    const enlace = this.enlaceTienda;
    this.enlaceTienda = null;
    if (!enlace || !this.features.isEnabled("singleStepStore")) return;
    this.precargaNombre = enlace.nombre;
    this.precargaDescripcion = enlace.descripcion;
    this.precargaProveedor = enlace.proveedor;
    this.abrirTiendaEnUnPaso();
  }

  ngOnDestroy(): void {
    if (this.slugTimer) clearTimeout(this.slugTimer);
    if (this.vigilancia) {
      clearInterval(this.vigilancia);
      this.vigilancia = null;
    }
  }

  /**
   * Se lee solo para saber si ya hay logo. Si falla, no se avisa: el aviso de
   * "sube tu logo" aparecería igual y el comerciante puede entrar a la pantalla
   * de marca cuando quiera.
   */
  private cargarMarca(): void {
    this.service.kitDeMarca().subscribe({
      next: (res) => {
        const kit = res && res.data;
        this.logoMarca = (kit && kit.logo) || "";
        this.sectorMarca = (kit && kit.sector) || "";
        this.fraseMarca = String((kit && kit.eslogan) || "").trim();
      },
      error: () => undefined,
    });
  }

  alGuardarMarca(kit: any): void {
    this.logoMarca = (kit && kit.logo) || "";
    this.sectorMarca = (kit && kit.sector) || "";
    this.fraseMarca = String((kit && kit.eslogan) || "").trim();
    this.mostrandoMarca = false;
    // Si venía del asistente, se sigue donde estaba en vez de devolverlo al
    // principio: configurar la marca es un desvío, no un reinicio.
  }

  cargar(): void {
    this.cargando = true;
    this.service.listar().subscribe({
      next: (res) => {
        this.cargando = false;
        const todos: Sitio[] = (res && res.data) || [];
        this.sitios = todos.filter((x) => this.coincideConElFiltro(x));
        this.vigilar();
        this.abrirDesdeEnlace();
      },
      error: () => {
        this.cargando = false;
        this.toastr.error("No pudimos cargar tus sitios.");
        this.abrirDesdeEnlace();
      },
    });
  }

  /** Vuelve a leer la lista sin el "Cargando…" (la tienda en un solo paso avanza sola). */
  private refrescar(): void {
    this.service.listar().subscribe({
      next: (res) => {
        this.sitios = (res && res.data) || [];
        this.vigilar();
      },
      error: () => undefined,
    });
  }

  /**
   * Mientras alguna tienda de esta función se esté creando, la lista se refresca sola
   * cada pocos segundos; cuando ninguna se está creando, deja de hacerlo. Una lista sin
   * tiendas de esta función (todas las de hoy) nunca arranca esto.
   */
  private vigilar(): void {
    const trabajando = this.sitios.some((s) => this.tarjeta(s) === "creandose");
    if (trabajando && !this.vigilancia) {
      this.vigilancia = setInterval(() => this.refrescar(), 8000);
    } else if (!trabajando && this.vigilancia) {
      clearInterval(this.vigilancia);
      this.vigilancia = null;
    }
  }

  /**
   * "creandose", "sin-terminar" o null: los sitios de siempre devuelven null. También null con la
   * bandera apagada (por ejemplo, si se apagó después de haber estado encendida): así la tarjeta de
   * una tienda de esta función vuelve a ser la de siempre, con su botón "Editar página", en vez de
   * quedar con un "Retomar" que no abre nada.
   */
  tarjeta(sitio: Sitio): EstadoDeTarjeta {
    if (!this.features.isEnabled("singleStepStore")) return null;
    return estadoDeTarjeta(sitio as any);
  }

  /** Su tienda está lista, pero el proveedor todavía no la autoriza: se confirma desde la tarjeta. */
  faltaProveedor(sitio: Sitio): boolean {
    return this.features.isEnabled("singleStepStore") && esperaAlProveedor(sitio as any);
  }

  abrirTiendaEnUnPaso(): void {
    if (!this.features.isEnabled("singleStepStore")) return;
    this.mostrandoAsistente = false;
    const pendiente = sitioSinTerminar(this.sitios as any[]);
    this.sitioPendienteId = pendiente ? pendiente.id : "";
    this.mostrandoTiendaEnUnPaso = true;
  }

  verAvanceDe(sitio: Sitio): void {
    if (!this.features.isEnabled("singleStepStore")) return;
    this.sitioPendienteId = sitio.id;
    this.mostrandoTiendaEnUnPaso = true;
  }

  cerrarTiendaEnUnPaso(): void {
    this.mostrandoTiendaEnUnPaso = false;
    this.sitioPendienteId = "";
    this.precargaNombre = "";
    this.precargaDescripcion = "";
    this.precargaProveedor = null;
    this.refrescar();
  }

  /** El trabajo terminó (o se detuvo): la tarjeta nueva aparece sin que la persona recargue. */
  alTerminarTiendaEnUnPaso(): void {
    this.refrescar();
  }

  /**
   * URL pública del sitio: cada página vive en su propio subdominio
   * (`flores-maria.katuq.com`). Dejó de colgar del panel a propósito — el link
   * se comparte por WhatsApp y antes decía "sellercenter", que es el nombre
   * interno de la herramienta de vendedores.
   */
  enlacePublico(sitio: Sitio): string {
    return `https://${sitio.slug}.${this.dominioSitios}`;
  }

  copiarEnlace(sitio: Sitio): void {
    const url = this.enlacePublico(sitio);
    navigator.clipboard.writeText(url).then(
      () => {
        // El botón se vuelve verde un momento; es más claro que un toast que
        // tapa la tarjeta desde la esquina.
        this.copiadoId = sitio.id;
        clearTimeout(this.tempCopiado);
        this.tempCopiado = setTimeout(() => (this.copiadoId = ""), 1800);
      },
      () => this.toastr.info(url, "Copia el enlace")
    );
  }

  // ── Ticket 1398 (E4.7): Opttia arma una campaña desde un objetivo; el comercio aprueba y se crea un borrador ──
  kaiAbierto = false;
  kaiObjetivo = "";
  kaiTitular = 0;
  kaiOcupado = false;
  kaiPropuesta: PropuestaCampana | null = null;

  /** Nombre en cristiano de cada tipo de landing que Opttia puede proponer. */
  nombreTipoKai(tipo: string): string {
    const nombres: { [t: string]: string } = {
      general: "Landing de oferta", reserva: "Reserva o cita", referidos: "Referidos", envivo: "Venta en vivo", coleccion: "Colección",
      espera: "Lista de espera", resenas: "Reseñas", mayoristas: "Mayoristas",
    };
    return nombres[tipo] || "Landing";
  }

  kaiNombres(p: PropuestaCampana): string {
    return p.productos.map((x) => x.titulo).join(" · ");
  }

  kaiProponer(): void {
    const objetivo = this.kaiObjetivo.trim();
    if (objetivo.length < 10) { this.toastr.info("Cuéntale a Opttia qué quieres lograr, en una frase."); return; }
    this.kaiOcupado = true;
    this.kaiPropuesta = null;
    this.service.kaiCampanaProponer(objetivo).subscribe({
      next: (res) => { this.kaiOcupado = false; this.kaiPropuesta = res.data.propuesta; this.kaiTitular = 0; },
      error: (e) => { this.kaiOcupado = false; this.toastr.error((e && e.error && e.error.message) || "Opttia no pudo preparar la propuesta."); },
    });
  }

  kaiAprobar(): void {
    if (!this.kaiPropuesta || this.kaiOcupado) return;
    this.kaiOcupado = true;
    this.service.kaiCampanaBorrador(this.kaiPropuesta, this.kaiTitular).subscribe({
      next: (res) => {
        this.kaiOcupado = false;
        this.toastr.success("Creamos el borrador. Revísalo antes de publicar.");
        this.router.navigate(["/sitios/editor", res.data.id]);
      },
      error: (e) => { this.kaiOcupado = false; this.toastr.error((e && e.error && e.error.message) || "No se pudo crear el borrador."); },
    });
  }

  abrir(sitio: Sitio): void {
    this.router.navigate(["/sitios/editor", sitio.id]);
  }

  verPublicado(sitio: Sitio): void {
    window.open(this.enlacePublico(sitio), "_blank");
  }

  // ── Miniatura de la tarjeta ────────────────────────────────────────────────

  /**
   * El contenido que se muestra en la miniatura: lo publicado si existe, si no
   * el borrador. Así la tarjeta enseña lo que el cliente está viendo hoy.
   */
  private contenidoDe(sitio: Sitio): any {
    return (sitio && (sitio.published || sitio.draft)) || {};
  }

  /** Color de marca de la página, para pintar la miniatura con su look. */
  colorDe(sitio: Sitio): string {
    const tema = this.contenidoDe(sitio).tema;
    return (tema && tema.colorPrimario) || "#6a4dfb";
  }

  /** ¿La página tiene una sección de productos? Cambia el dibujo de la miniatura. */
  tieneProductos(sitio: Sitio): boolean {
    const bloques = this.contenidoDe(sitio).bloques || [];
    return bloques.some((b: any) => b && b.tipo === "productos");
  }

  eliminando = "";

  /**
   * Borrar es para siempre: se pide confirmación con el nombre de la página en
   * el mensaje, y si estaba publicada se advierte que el enlace muere.
   *
   * Con SweetAlert2, como TODO diálogo de confirmación del proyecto — nunca
   * window.confirm(), que es el recuadro crudo del navegador.
   */
  eliminarSitio(s: Sitio): void {
    const publicada =
      s.estado === "publicado"
        ? `<br /><br />Está <b>publicado</b>: <code>${s.slug}.katuq.com</code> dejará de existir.`
        : "";
    Swal.fire({
      title: `¿Eliminar "${this.textoSeguro(s.nombre)}"?`,
      html: `Esta acción no se puede deshacer.${publicada}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminarlo",
      cancelButtonText: "Conservarlo",
      confirmButtonColor: "#b42318",
      focusCancel: true,
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.confirmarEliminacion(s);
    });
  }

  /** Ticket 1254: copia en borrador, y se abre para cambiar producto y textos. */
  duplicando = "";

  duplicarSitio(s: Sitio): void {
    if (this.duplicando) return;
    this.duplicando = s.id;
    this.service.duplicar(s.id).subscribe({
      next: (res) => {
        this.duplicando = "";
        const data = res && res.data;
        if (!res || !res.success || !data) {
          this.toastr.error((res && res.message) || "No pudimos duplicar el sitio.");
          return;
        }
        this.toastr.success(`Copia creada: ${data.nombre}. Cambia el producto y los textos y publícala.`);
        this.router.navigate(["/sitios/editor", data.id]);
      },
      error: (err) => {
        this.duplicando = "";
        this.toastr.error(err?.error?.message || "No pudimos duplicar el sitio.");
      },
    });
  }

  /**
   * Ticket 1256: une esta página al sitio principal de la marca como una ruta
   * (almara.katuq.com/coleccion-amarilla). La dirección vieja redirige (301).
   */
  uniendo = "";

  unirSitio(s: Sitio): void {
    if (this.uniendo) return;
    const opciones: { [id: string]: string } = {};
    // SweetAlert2 pinta las etiquetas de inputOptions como HTML: van escapadas.
    this.sitios.filter((x) => x.id !== s.id && !x.redirigeA)
      .forEach((x) => (opciones[x.id] = this.textoSeguro(`${x.nombre} (${x.slug})`)));
    if (!Object.keys(opciones).length) return;
    Swal.fire({
      title: "Unir a tu sitio principal",
      html: `<div style="font-size:14px;line-height:1.5;text-align:left">«${this.textoSeguro(s.nombre)}» pasará a ser una página de tu sitio principal, en la ruta <b>/${this.textoSeguro(s.slug)}</b>. Quien entre por su dirección vieja llega ahí solo. No se borra nada.</div>`,
      input: "select",
      inputOptions: opciones,
      inputPlaceholder: "Elige tu sitio principal",
      showCancelButton: true,
      confirmButtonText: "Unir",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
      inputValidator: (v) => (v ? null : "Elige el sitio principal"),
    }).then((r) => {
      if (!r.isConfirmed || !r.value) return;
      this.uniendo = s.id;
      this.service.unir(s.id, String(r.value)).subscribe({
        next: (res) => {
          this.uniendo = "";
          if (!res || !res.success) {
            this.toastr.error((res && res.message) || "No pudimos unir el sitio.");
            return;
          }
          this.toastr.success(res.message || "Listo: ahora es una página de tu sitio principal.");
          s.redirigeA = { siteId: String(r.value), ruta: (res.data && res.data.ruta) || s.slug };
        },
        error: (err) => {
          this.uniendo = "";
          this.toastr.error(err?.error?.message || "No pudimos unir el sitio.");
        },
      });
    });
  }

  private textoSeguro(v: string): string {
    return String(v || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[c]);
  }

  private confirmarEliminacion(s: Sitio): void {
    this.eliminando = s.id;
    this.service.eliminar(s.id).subscribe({
      next: (res) => {
        this.eliminando = "";
        if (!res || !res.success) {
          this.toastr.error((res && res.message) || "No pudimos eliminar el sitio.");
          return;
        }
        this.sitios = this.sitios.filter((x) => x.id !== s.id);
        this.toastr.success("Sitio eliminado.");
      },
      error: () => {
        this.eliminando = "";
        this.toastr.error("No pudimos eliminar el sitio.");
      },
    });
  }

  verMetricas(sitio: Sitio): void {
    this.sitioMetricas = sitio;
  }

  // ── Asistente ──────────────────────────────────────────────────────────────

  /** Tipos de landing (reserva, mayoristas, en vivo…) para elegirlos al crear la página, sin ir a buscarlos en el editor. */
  landingTiposLista: { id: string; nombre: string; pista: string }[] = [];
  landingTipoElegido = "";

  get pistaLandingTipo(): string {
    const t = this.landingTiposLista.find((x) => x.id === this.landingTipoElegido);
    return t ? t.pista : "";
  }

  abrirAsistente(): void {
    this.landingTipoElegido = "";
    if (!this.landingTiposLista.length) {
      this.service.landingTipos().subscribe({ next: (r) => (this.landingTiposLista = (r && r.data) || []), error: () => {} });
    }
    this.mostrandoAsistente = true;
    this.paso = "tipo";
    this.plantillaElegida = null;
    this.tipoElegido = "landing";
    this.intencionElegida = "";
    this.objetivoId = "";
    this.productoIds = [];
    this.nombre = "";
    this.slugNuevo = "";
    this.slugEditado = false;
    this.slugEstado = "";
    this.objetivo = "";
    this.objetivoPropio = false;
    this.limpiarVistaCreacion();
    this.descripcionIA = "";
    this.nombreIA = "";
    // El sector del kit filtra las plantillas de entrada: quien ya dijo a qué
    // se dedica no debería tener que volver a buscarlo entre todas.
    this.sectorFiltro = this.sectorMarca;
    // Ticket 1175: desde "Catálogos" el asistente arranca en catálogo.
    if (this.soloTipo === "catalogo") this.elegirTipo("catalogo-vender");

    if (this.plantillas.length) return;
    this.cargandoPlantillas = true;
    this.service.plantillas().subscribe({
      next: (res) => {
        this.cargandoPlantillas = false;
        this.plantillas = (res && res.data) || [];
        this.objetivos = (res && res.meta && res.meta.objetivos) || [];
        // Ticket 1257: las recomendadas llegan aparte, en su orden.
        this.recomendadas = (res && res.meta && res.meta.recomendadas) || [];
      },
      error: () => {
        this.cargandoPlantillas = false;
        this.toastr.error("No pudimos cargar las plantillas.");
      },
    });
  }

  cerrarAsistente(): void {
    if (this.creando || this.creandoConIA) return;
    this.mostrandoAsistente = false;
  }

  /** Escape cierra lo que esté abierto encima de la lista, de adentro hacia afuera. */
  @HostListener("document:keydown.escape")
  alEscape(): void {
    // Con un aviso de SweetAlert abierto (p. ej. «Tu tienda va a nacer sin productos»), Escape es su «Volver»: lo
    // cierra SweetAlert y el asistente se queda abierto.
    if (Swal.isVisible()) return;
    if (this.mostrandoSelector) { this.mostrandoSelector = false; return; }
    if (this.mostrandoMarca) { this.mostrandoMarca = false; return; }
    if (this.sitioMetricas) { this.sitioMetricas = null; return; }
    if (this.mostrandoAsistente) this.cerrarAsistente();
  }

  /** Elegir no avanza de paso: se marca y se confirma abajo, como en el diseño. */
  elegirPlantilla(p: PlantillaSitio): void {
    this.plantillaElegida = p;
  }

  // ── Pasos ──────────────────────────────────────────────────────────────────

  elegirTipo(id: string): void {
    const t = this.tipos.find((x) => x.id === id) || this.tipos[0];
    this.intencionElegida = t.id;
    this.tipoElegido = t.tipo;
    this.objetivoId = t.objetivoId;
    const id_ = t.tipo;
    // Al cambiar de intención, la plantilla elegida puede no servir ya.
    if (this.plantillaElegida && !this.aptaParaTipo(this.plantillaElegida)) this.plantillaElegida = null;
    // Con el sector sin plantillas para este tipo, el filtro se suelta solo.
    if (this.sectorFiltro && !this.plantillas.some((p) => p.sector === this.sectorFiltro && this.aptaParaTipo(p))) this.sectorFiltro = "";
    this.elegirTipoBase(id_);
  }

  private elegirTipoBase(id: "landing" | "catalogo" | "tienda"): void {
    this.tipoElegido = id;
    // Una tienda o un catálogo publican lo que esté marcado para Página Web:
    // ahí no se escoge lista a mano. Si el usuario ya había elegido productos
    // y se devuelve a cambiar de tipo, esa lista se suelta — si no, viajaría
    // escondida hasta la página sin que él pueda verla ni quitarla.
    if (id !== "landing") this.productoIds = [];
    // Cada tipo suele vivir en su plantilla: la tienda quiere una con productos.
    this.paso = "plantilla";
  }

  continuar(): void {
    if (!this.plantillaElegida) return;
    this.paso = "datos";
  }

  atras(): void {
    if (this.creando || this.creandoConIA) return;
    this.paso = this.paso === "datos" ? "plantilla" : "tipo";
    this.limpiarVistaCreacion();
  }

  // ── Ticket 1224: ver la página real antes de crearla ──
  vistaCreacion: BloqueSitio[] | null = null;
  temaCreacion: any = null;
  /** Productos que entran a la página; null mientras no se ha armado la vista. */
  productosEnVista: number | null = null;
  cargandoVista = false;
  private avisoTiendaVaciaAceptado = false;

  private limpiarVistaCreacion(): void {
    this.vistaCreacion = null;
    this.temaCreacion = null;
    this.productosEnVista = null;
    this.avisoTiendaVaciaAceptado = false;
  }

  /**
   * Arma la página con la plantilla, la marca y los productos reales, SIN
   * guardarla (`generar` sin `guardar`), y resuelve los productos para verla.
   * Devuelve cuántos productos entran (o null si no se pudo armar).
   */
  verComoQueda(): Promise<number | null> {
    if (!this.plantillaElegida || this.cargandoVista) return Promise.resolve(this.productosEnVista);
    this.cargandoVista = true;
    return new Promise((listo) => {
      this.service.generar({
        templateId: this.plantillaElegida!.id,
        sector: this.plantillaElegida!.sector,
        objetivo: this.objetivo.trim(),
        objetivoId: this.objetivoId,
        productoIds: this.productoIds,
        tipo: this.tipoElegido,
      }).subscribe({
        next: (res: any) => {
          const contenido = res && res.data && res.data.contenido;
          if (!contenido) { this.cargandoVista = false; listo(null); return; }
          const bloques: BloqueSitio[] = contenido.bloques || [];
          const ids = [...new Set(bloques.filter((b) => b.tipo === "productos").flatMap((b) => b.datos.productoIds || []))] as string[];
          const terminar = (mapa: Map<string, any>) => {
            this.vistaCreacion = bloques.map((b) => b.tipo !== "productos" ? b : {
              ...b,
              datos: { ...b.datos, productos: (b.datos.productoIds || []).map((id: string) => mapa.get(id)).filter((p: any) => p && p.disponible) },
            });
            this.temaCreacion = contenido.tema || null;
            this.productosEnVista = [...mapa.values()].filter((p) => p.disponible).length;
            this.cargandoVista = false;
            listo(this.productosEnVista);
          };
          if (!ids.length) { terminar(new Map()); return; }
          this.service.productosPorIds(ids).subscribe({
            next: (r) => {
              const mapa = new Map<string, any>();
              for (const p of (r && r.products) || []) {
                const crear = p.crearProducto || {};
                const disp = p.disponibilidad || {};
                const img = (crear.imagenesPrincipales || [])[0];
                mapa.set(p.cd, {
                  productoId: p.cd,
                  titulo: crear.titulo || "Producto",
                  imagen: typeof img === "string" ? img : (img && img.urls) || null,
                  precioConIva: Number((p.precio || {}).precioUnitarioConIva || 0),
                  disponible: disp.inventariable === false ? true : Number(disp.cantidadDisponible || 0) > 0,
                });
              }
              terminar(mapa);
            },
            error: () => terminar(new Map()),
          });
        },
        error: () => {
          this.cargandoVista = false;
          this.toastr.error("No pudimos armar la vista previa.");
          listo(null);
        },
      });
    });
  }

  // ── Página con IA desde una descripción (bandera landingPrompt) ─────────────

  abrirDescribe(): void {
    if (!this.features.isEnabled("landingPrompt")) return;
    this.paso = "describe";
  }

  usarEjemplo(texto: string): void {
    if (this.creandoConIA) return;
    this.descripcionIA = texto;
  }

  get letrasFaltantes(): number {
    return letrasQueFaltan(this.descripcionIA);
  }

  crearConIA(): void {
    if (this.creandoConIA || !this.features.isEnabled("landingPrompt")) return;
    const v = validarDescripcion(this.descripcionIA);
    // "mensaje" in v y no !v.ok: el build de producción no estrecha la unión por el booleano y fallaba con
    // TS2339 (Property 'mensaje' does not exist on type '{ ok: true; ... }').
    if ("mensaje" in v) {
      this.toastr.warning(v.mensaje);
      return;
    }
    this.creandoConIA = true;
    this.service.crearConDescripcion({ descripcion: v.descripcion, nombre: this.nombreIA.trim() }).subscribe({
      next: (res) => {
        this.creandoConIA = false;
        const data = res && res.data;
        if (!data || !data.id) {
          this.toastr.error((res && res.message) || "No pudimos crear el sitio.");
          return;
        }
        this.mostrandoAsistente = false;
        // PLAN-V2 T27: con el diseño nuevo, Opttia dice qué queda por completar en el editor (dibujo del plano, horario…).
        if (data.disenoNuevo && Array.isArray(data.pendientes) && data.pendientes.length) {
          this.toastr.info(data.pendientes.slice(0, 3).join(" "), "Para terminar tu página", { timeOut: 15000 });
        }
        this.router.navigate(["/sitios/editor", data.id]);
      },
      error: (e) => {
        this.creandoConIA = false;
        this.toastr.error(mensajeDeErrorPaginaConIA(e));
      },
    });
  }

  abrirSelectorProductos(): void {
    this.mostrandoSelector = true;
  }

  aplicarProductos(ids: string[]): void {
    this.productoIds = ids;
    this.mostrandoSelector = false;
  }

  /** Ticket 1218: al escribir el nombre se arma la dirección (si no la escribieron a mano). */
  cambiarNombre(valor: string): void {
    this.nombre = valor;
    if (!this.slugEditado) this.revisarSlug(normalizarSlug(this.baseDeDireccion(valor)));
  }

  cambiarSlug(valor: string): void {
    this.slugEditado = !!String(valor || "").trim();
    this.revisarSlug(normalizarSlug(this.slugEditado ? valor : this.baseDeDireccion(this.nombre)));
  }

  /**
   * Ticket 1256: el PRIMER sitio toma la dirección de la marca (almara.katuq.com),
   * no la del nombre de la página. Los siguientes, el nombre que escriban.
   */
  get esPrimerSitio(): boolean {
    return !this.sitios.length;
  }

  private baseDeDireccion(nombrePagina: string): string {
    if (!this.esPrimerSitio) return nombrePagina;
    try {
      const marca = (JSON.parse(localStorage.getItem("currentCompany") || "{}") || {}).nomComercial;
      return String(marca || "").trim() || nombrePagina;
    } catch (e) {
      return nombrePagina;
    }
  }

  /** Revisa en el servidor si la dirección está libre (con espera, sin ráfagas). */
  private revisarSlug(slug: string): void {
    this.slugNuevo = slug;
    if (this.slugTimer) clearTimeout(this.slugTimer);
    if (!slug) {
      this.slugEstado = String(this.nombre || "").trim() ? "invalida" : "";
      return;
    }
    this.slugEstado = "revisando";
    const consulta = ++this.slugConsulta;
    this.slugTimer = setTimeout(() => {
      this.service.slugDisponible(slug).subscribe({
        next: (r) => {
          if (consulta !== this.slugConsulta) return;
          const d = r && r.data;
          this.slugEstado = !d || !d.slug ? "invalida" : d.disponible ? "libre" : "ocupada";
        },
        error: () => { if (consulta === this.slugConsulta) this.slugEstado = ""; },
      });
    }, 350);
  }

  async crear(): Promise<void> {
    if (this.creando) return;
    // Ticket 1218: el nombre visible se guarda con mayúscula inicial y tildes, tal cual.
    const escrito = this.nombre.trim();
    const nombre = escrito && escrito === escrito.toLowerCase() ? escrito.charAt(0).toUpperCase() + escrito.slice(1) : escrito;
    if (!nombre) {
      this.toastr.warning("Ponle un nombre a tu sitio.");
      return;
    }
    if (this.slugEstado === "ocupada" || this.slugEstado === "invalida") {
      this.toastr.warning(this.slugEstado === "ocupada" ? "Esa dirección ya está ocupada: escribe otra." : "Escribe una dirección con letras o números.");
      return;
    }
    if (!this.plantillaElegida) {
      this.toastr.warning("Elige una plantilla.");
      return;
    }

    // Ticket 1224: una tienda no nace vacía sin avisar.
    if (this.tipoElegido === "tienda" && !this.avisoTiendaVaciaAceptado) {
      const cuantos = this.productosEnVista ?? (await this.verComoQueda());
      if (cuantos === 0) {
        const r = await Swal.fire({
          title: "Tu tienda va a nacer sin productos",
          html: "Ningún producto tiene marcada <b>Página Web</b> en «Canales de Venta», así que la tienda se vería vacía. " +
            "Puedes marcarlos ahora en tus productos, o crearla igual y agregarlos después.",
          icon: "warning",
          showCancelButton: true,
          confirmButtonText: "Crearla igual",
          cancelButtonText: "Volver",
          focusCancel: true,
          // El asistente es un velo colgado del <body> con z-index 1200 (`appAlBody`, `kb-modal-velo`) y SweetAlert
          // pinta a 1060: el aviso quedaba debajo y el clic caía en el velo. Solo este aviso sube por encima del velo.
          willOpen: () => {
            const capa = Swal.getContainer();
            if (capa) capa.style.zIndex = "1300";
          },
        });
        if (!r.isConfirmed) return;
        this.avisoTiendaVaciaAceptado = true;
      }
    }

    this.creando = true;

    // `generar` con `guardar` devuelve la plantilla ya resuelta con la marca del
    // negocio. El `objetivoId` elige la variante de textos escrita a mano, que
    // es lo que hace que la página hable de lo que el comerciante quiere lograr.
    this.service
      .generar({
        templateId: this.plantillaElegida.id,
        sector: this.plantillaElegida.sector,
        objetivo: this.objetivo.trim(),
        objetivoId: this.objetivoId,
        conIA: this.conIA,
        productoIds: this.productoIds,
        tipo: this.tipoElegido,
        nombre,
        slug: this.slugNuevo || undefined,
        guardar: true,
      })
      .subscribe({
        next: (res) => {
          this.creando = false;
          const data = res && res.data;
          if (!data || !data.id) {
            this.toastr.error((res && res.message) || "No pudimos crear el sitio.");
            return;
          }
          this.mostrandoAsistente = false;
          const ir = () => this.router.navigate(["/sitios/editor", data.id]);
          // Si eligió un tipo de landing, se arma sobre la página recién creada (nace vacía de tipo: no pisa nada).
          if (this.tipoElegido === "landing" && this.landingTipoElegido) {
            this.service.landingAplicarTipo(data.id, this.landingTipoElegido, true).subscribe({
              next: () => ir(),
              error: () => { this.toastr.warning("Creamos la página, pero no pudimos armar el tipo de landing. Puedes elegirlo en Pauta."); ir(); },
            });
            return;
          }
          ir();
        },
        error: (e) => {
          this.creando = false;
          const msg = e && e.error && e.error.message;
          this.toastr.error(msg || "No pudimos crear el sitio.");
        },
      });
  }

  // ── Plantillas ─────────────────────────────────────────────────────────────

  /** Sectores presentes en las plantillas, para los chips del filtro. */
  get sectores(): string[] {
    return [...new Set(this.plantillas.map((p) => p.sector))];
  }

  /**
   * Las plantillas se muestran en una sola rejilla y el sector es un filtro.
   * Antes iban agrupadas por sector, y como hay una plantilla por sector cada
   * grupo abría su propia rejilla de tres columnas para una sola tarjeta: se
   * veía una columna flaca con dos tercios de la ventana en blanco.
   */
  /** Ticket 1257: ids de las plantillas recomendadas, en su orden (del servidor). */
  recomendadas: string[] = [];

  esRecomendada(p: PlantillaSitio): boolean {
    return this.recomendadas.includes(p.id);
  }

  get plantillasVisibles(): PlantillaSitio[] {
    const aptas = this.plantillas.filter((p) => this.aptaParaTipo(p));
    const filtradas = this.sectorFiltro ? aptas.filter((p) => p.sector === this.sectorFiltro) : aptas;
    // Ticket 1257: las recomendadas primero, en su orden; las demás como llegan.
    const peso = (p: PlantillaSitio) => (this.esRecomendada(p) ? this.recomendadas.indexOf(p.id) : 1000);
    return filtradas
      .map((p, i) => ({ p, i }))
      .sort((a, b) => peso(a.p) - peso(b.p) || a.i - b.i)
      .map((x) => x.p);
  }

  /** Sectores con al menos una plantilla apta para lo que se quiere crear. */
  get sectoresVisibles(): string[] {
    return this.sectores.filter((s) => this.plantillas.some((p) => p.sector === s && this.aptaParaTipo(p)));
  }

  /**
   * Una tienda o un catálogo necesitan una plantilla con vitrina; una landing
   * sirve con cualquiera. Antes el paso 2 ofrecía "Carta y reservas" a quien
   * acababa de elegir "una tienda que vende".
   */
  aptaParaTipo(p: PlantillaSitio): boolean {
    if (this.tipoElegido === "landing") return true;
    const bloques = p.bloques || [];
    // Vender en línea o mostrar un catálogo exige el bloque de catálogo completo:
    // una plantilla con solo "productos destacados" (vacíos) no es una vitrina.
    return bloques.includes("catalogo");
  }

  etiquetaSector(sector: string): string {
    const nombres: { [k: string]: string } = {
      moda: "Moda",
      belleza: "Belleza",
      alimentos: "Alimentos",
      hogar: "Hogar",
      regalos: "Regalos y detalles",
      servicios: "Servicios",
      tecnologia: "Tecnología",
      restaurantes: "Restaurantes",
      general: "Cualquier negocio",
    };
    return nombres[sector] || sector;
  }

  /** Nombre corto del título de la plantilla: "Moda — Colección" → "Colección". */
  tituloPlantilla(p: PlantillaSitio): string {
    const partes = (p.nombre || "").split("—");
    return (partes.length > 1 ? partes.slice(1).join("—") : partes[0]).trim();
  }

  /** Secciones que trae la plantilla, en nombre humano y sin repetir. */
  seccionesDe(p: PlantillaSitio): string[] {
    const vistos = new Set<string>();
    const salida: string[] = [];
    for (const tipo of p.bloques || []) {
      const nombre = NOMBRE_BLOQUE[tipo] || tipo;
      if (vistos.has(nombre)) continue;
      vistos.add(nombre);
      salida.push(nombre);
    }
    return salida.slice(0, 4);
  }

  colorPlantilla(p: PlantillaSitio): string {
    return (p.tema && p.tema.colorPrimario) || "#6a4dfb";
  }
}

/** Misma regla del servidor (utils/siteBlocks.js normalizarSlug): sin tildes, minúsculas y guiones. */
function normalizarSlug(valor: string): string {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}
