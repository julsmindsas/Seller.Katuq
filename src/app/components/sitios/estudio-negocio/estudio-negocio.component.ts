import { Component, OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subscription } from "rxjs";
import { CompanyFeaturesService } from "../../../shared/services/company-features.service";
import { SecurityService } from "../../../shared/services/security/security.service";
import { Catalogo, Contacto, EntradaEstudio, Estudio, EstudioNegocioService, Fuente, Oportunidad, Proveedor, ResumenEstudio } from "./estudio-negocio.service";

const CADA_MS = 5000;
const MAX_FALLOS = 5;
const MEJORES = 3;
const VACIA: EntradaEstudio = { idea: "", gustos: "", ciudad: "", presupuesto: "" };

interface ProveedorCorto {
  indice: number;
  datos: Proveedor;
  catalogo: Catalogo | null;
  /** La compra mínima en pesos que publica; 0 si no la dice. */
  minimo: number;
}

/**
 * «Qué vender» (bandera `estudioNegocio`): la persona cuenta su idea, o pide ideas, y Opttia investiga en
 * internet el mercado y los proveedores que podrían despachar por ella. El trabajo ocurre en el servidor y
 * tarda minutos: aquí se pide, se consulta el avance y se muestra. Salir de la pantalla no lo detiene.
 *
 * No le escribe a ningún proveedor.
 */
@Component({
  selector: "app-estudio-negocio",
  templateUrl: "./estudio-negocio.component.html",
  styleUrls: ["./estudio-negocio.component.scss"],
})
export class EstudioNegocioComponent implements OnInit, OnDestroy {
  readonly VEREDICTO = {
    buena_oportunidad: { texto: "Buena oportunidad", clase: "cfg-pill--ok" },
    con_cuidado: { texto: "Con cuidado", clase: "cfg-pill--warn" },
    poco_recomendable: { texto: "Poco recomendable", clase: "cfg-pill--error" },
  };
  readonly SIN_INVENTARIO = {
    facil: { texto: "Fácil sin inventario", clase: "cfg-pill--ok" },
    posible: { texto: "Posible sin inventario", clase: "cfg-pill--info" },
    dificil: { texto: "Difícil sin inventario", clase: "cfg-pill--warn" },
  };
  readonly DESPACHO = {
    si: { texto: "Despacha a tu cliente", clase: "cfg-pill--ok" },
    no: { texto: "No despacha a tu cliente", clase: "cfg-pill--neutro" },
    por_confirmar: { texto: "Despacho por confirmar", clase: "cfg-pill--warn" },
  };
  readonly ESTADO = {
    running: { texto: "En curso", clase: "cfg-pill--info" },
    done: { texto: "Listo", clase: "cfg-pill--ok" },
    failed: { texto: "Sin terminar", clase: "cfg-pill--warn" },
  };
  readonly ICONO = { correo: "pi-envelope", telefono: "pi-phone", whatsapp: "pi-whatsapp", instagram: "pi-instagram" };

  codigo = "";
  /** El nombre elegido entre los que propone Opttia. Se puede cambiar al crear la tienda. */
  nombre = "";

  conIdea = true;
  entrada: EntradaEstudio = { ...VACIA };
  enviando = false;
  error = "";

  estudios: ResumenEstudio[] = [];
  cargandoLista = true;
  errorLista = false;

  estudio: Estudio | null = null;
  abriendo = false;
  fuentes: Fuente[] = [];
  /** Los tres proveedores del resultado corto. El resto está en «Ver detalle». */
  mejores: ProveedorCorto[] = [];
  verDetalle = false;
  revisando = false;

  private requestId = "";
  private huella = "";
  private reloj: ReturnType<typeof setTimeout> | null = null;
  private consulta: Subscription | null = null;
  private fallos = 0;

  constructor(
    readonly features: CompanyFeaturesService,
    private readonly service: EstudioNegocioService,
    private readonly security: SecurityService,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    // El chat de Opttia trae la idea escrita: solo se precarga, la persona decide si empieza.
    this.entrada.idea = (q.get("idea") || "").replace(/[<>\u0000-\u001f\u007f]/g, " ").trim().slice(0, 600);
    this.codigo = (q.get("codigo") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
    if (this.activa) this.cargar();
  }

  private cargar(): void {
    this.cargarLista(true);
    const id = this.route.snapshot.queryParamMap.get("estudio");
    if (id) this.abrir(id);
  }

  // ── Código especial ──

  /** Decide qué se muestra; el servidor responde 403 sin la función encendida. */
  get activa(): boolean {
    return this.features.isEnabled("estudioNegocio");
  }

  usarCodigo(): void {
    if (this.enviando || !this.codigo.trim()) return;
    this.enviando = true;
    this.error = "";
    this.service.usarCodigo(this.codigo.trim()).subscribe({
      next: () => {
        this.enviando = false;
        // Las banderas llegan al iniciar sesión: se actualiza la copia de esta sesión para no pedir que entre otra vez.
        const empresa = JSON.parse(localStorage.getItem("currentCompany") || "{}");
        this.security.setCompanyInformationLogged({ ...empresa, featureFlags: { ...empresa.featureFlags, estudioNegocio: true } });
        this.enDireccion(null);
        this.cargar();
      },
      error: (e) => {
        this.enviando = false;
        this.error = this.mensaje(e);
      },
    });
  }

  ngOnDestroy(): void {
    this.soltar();
  }

  // ── Pedir ──

  get puedeEmpezar(): boolean {
    return !this.enviando && (this.conIdea ? this.entrada.idea : this.entrada.gustos).trim().length >= 4;
  }

  empezar(): void {
    if (!this.puedeEmpezar) return;
    // Solo viaja lo que se ve en la pantalla.
    const entrada = this.conIdea ? { ...this.entrada, gustos: "" } : { ...this.entrada, idea: "" };
    // Un reintento de lo mismo reusa el identificador, para no crear dos estudios.
    const huella = JSON.stringify(entrada);
    if (huella !== this.huella) {
      this.huella = huella;
      this.requestId = this.nuevoId();
    }
    this.enviando = true;
    this.error = "";
    this.service.empezar(this.requestId, entrada).subscribe({
      next: (r) => {
        this.enviando = false;
        this.huella = "";
        this.entrada = { ...VACIA };
        this.mostrar(r.data);
        this.cargarLista();
      },
      error: (e) => {
        this.enviando = false;
        this.error = this.mensaje(e);
      },
    });
  }

  /** De una idea propuesta a su propio estudio: la persona la revisa y decide. */
  estudiarIdea(o: Oportunidad): void {
    const previa = this.estudio ? this.estudio.input : VACIA;
    this.nuevo();
    this.conIdea = true;
    this.entrada = { idea: `${o.titulo}. ${o.porQue}`.slice(0, 600), gustos: "", ciudad: previa.ciudad, presupuesto: previa.presupuesto };
  }

  nuevo(): void {
    this.soltar();
    this.estudio = null;
    this.error = "";
    this.enDireccion(null);
    this.cargarLista();
  }

  continuar(): void {
    if (!this.estudio || this.enviando) return;
    this.enviando = true;
    this.error = "";
    this.service.continuar(this.estudio.id).subscribe({
      next: (r) => {
        this.enviando = false;
        this.mostrar(r.data);
      },
      error: (e) => {
        this.enviando = false;
        this.error = this.mensaje(e);
      },
    });
  }

  // ── Ver ──

  cargarLista(abrirEnCurso = false): void {
    this.errorLista = false;
    this.service.listar().subscribe({
      next: (r) => {
        this.cargandoLista = false;
        this.estudios = r.data || [];
        const enCurso = this.estudios.find((e) => e.status === "running");
        if (abrirEnCurso && enCurso && !this.estudio && !this.abriendo && !this.entrada.idea) this.abrir(enCurso.id);
      },
      error: () => {
        this.cargandoLista = false;
        this.errorLista = true;
      },
    });
  }

  abrir(id: string): void {
    this.soltar();
    this.abriendo = true;
    this.error = "";
    this.consulta = this.service.ver(id).subscribe({
      next: (r) => {
        this.abriendo = false;
        this.mostrar(r.data);
      },
      error: (e) => {
        this.abriendo = false;
        this.error = this.mensaje(e);
        this.enDireccion(null);
      },
    });
  }

  private mostrar(estudio: Estudio): void {
    this.soltar();
    this.fallos = 0;
    this.verDetalle = false;
    this.nombre = "";
    this.recibir(estudio);
    this.enDireccion(estudio.id);
  }

  private recibir(estudio: Estudio): void {
    this.estudio = estudio;
    const vistas = new Map<string, Fuente>();
    for (const fase of [estudio.market, estudio.suppliers]) {
      for (const f of (fase && fase.fuentes) || []) vistas.set(f.url, f);
    }
    this.fuentes = [...vistas.values()];
    this.mejores = this.elegirMejores(estudio);
    if (this.corto && estudio.suppliers && !estudio.catalogs) this.revisarCatalogos(estudio.id);
    if (estudio.status === "running") this.reloj = setTimeout(() => this.consultar(estudio.id), CADA_MS);
  }

  /** El resultado corto es para un estudio terminado con una idea; mientras tanto se ve lo que va llegando. */
  get corto(): boolean {
    return !!this.estudio && this.estudio.status === "done" && !!this.estudio.input.idea;
  }

  get puedeCrear(): boolean {
    const r = this.estudio && this.estudio.market && this.estudio.market.resultado.recomendacion;
    return !!r && !!r.nombreTienda && this.features.isEnabled("singleStepStore");
  }

  /** Los nombres que propone Opttia. Los estudios viejos traen uno solo. */
  get nombres(): string[] {
    const r = this.estudio && this.estudio.market && this.estudio.market.resultado.recomendacion;
    return r && r.nombreTienda ? [r.nombreTienda, ...(r.otrosNombres || [])] : [];
  }

  get hayCatalogo(): boolean {
    return this.mejores.some((v) => !!v.catalogo);
  }

  /** Primero los que tienen catálogo para traer; luego los que dicen que despachan y los que piden menos compra mínima. */
  private elegirMejores(estudio: Estudio): ProveedorCorto[] {
    const catalogos = new Map((estudio.catalogs || []).map((c) => [c.index, c] as [number, Catalogo]));
    const puntos = (p: ProveedorCorto) => (p.catalogo ? 10 : 0) + (p.datos.despachoDirecto === "si" ? 2 : p.datos.despachoDirecto === "no" ? -1 : 0);
    const lista = ((estudio.suppliers && estudio.suppliers.resultado.proveedores) || [])
      .map((datos, indice) => ({ indice, datos, catalogo: catalogos.get(indice) || null, minimo: this.montoMinimo(datos.pedidoMinimo) }));
    return lista.sort((a, b) => puntos(b) - puntos(a) || a.minimo - b.minimo || a.indice - b.indice).slice(0, MEJORES);
  }

  /** «Compra mínima $150.000 (…)» → 150000. */
  private montoMinimo(texto: string): number {
    const m = /\$\s?(\d{1,3}(?:\.\d{3})+)/.exec(texto || "");
    return m ? Number(m[1].replace(/\./g, "")) : 0;
  }

  private revisarCatalogos(id: string): void {
    this.revisando = true;
    this.consulta = this.service.revisarCatalogos(id).subscribe({
      next: (r) => {
        this.revisando = false;
        this.recibir({ ...r.data, catalogs: r.data.catalogs || [] });
      },
      error: () => {
        // Sin esta revisión el estudio se ve igual; solo no se ofrece traer los productos.
        this.revisando = false;
      },
    });
  }

  private consultar(id: string): void {
    this.consulta = this.service.ver(id).subscribe({
      next: (r) => {
        this.fallos = 0;
        this.recibir(r.data);
      },
      error: () => {
        if (++this.fallos < MAX_FALLOS) {
          this.reloj = setTimeout(() => this.consultar(id), CADA_MS);
        } else {
          this.error = "Perdimos la conexión. El estudio sigue en curso: recarga la página para ver cómo va.";
        }
      },
    });
  }

  private soltar(): void {
    if (this.reloj) clearTimeout(this.reloj);
    this.reloj = null;
    if (this.consulta) this.consulta.unsubscribe();
    this.consulta = null;
    this.revisando = false;
  }

  // ── Textos y enlaces ──

  titulo(e: ResumenEstudio): string {
    return e.input.idea || `Ideas para: ${e.input.gustos}`;
  }

  /** Solo la primera frase: lo demás está en el detalle. */
  frase(texto: string): string {
    const m = /^.{15,}?[.!?](?=\s|$)/.exec(texto || "");
    return m ? m[0] : texto || "";
  }

  pesos(valor: number): string {
    return `$${Math.round(valor).toLocaleString("es-CO")}`;
  }

  numero(url: string): number {
    return this.fuentes.findIndex((f) => f.url === url) + 1;
  }

  dominio(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  }

  enlace(c: Contacto): string | null {
    if (c.tipo === "instagram") return `https://www.instagram.com/${c.valor}/`;
    if (!c.verificado) return null;
    if (c.tipo === "correo") return `mailto:${c.valor}`;
    return c.tipo === "telefono" ? `tel:${c.valor.replace(/[^\d+]/g, "")}` : null;
  }

  /**
   * La tienda con IA ya existe en Mis sitios: se abre con el nombre y la frase que propuso el estudio. Con un
   * proveedor, nace con los productos de su catálogo.
   */
  crearTienda(proveedor?: ProveedorCorto): void {
    const r = this.estudio && this.estudio.market && this.estudio.market.resultado.recomendacion;
    if (!r) return;
    this.router.navigate(["/sitios"], {
      queryParams: { tiendaEnUnPaso: 1, nombre: this.nombre || r.nombreTienda, descripcion: r.descripcionTienda || r.queVender,
        ...(proveedor ? { estudio: this.estudio!.id, proveedor: proveedor.indice } : {}),
      },
    });
  }

  private enDireccion(id: string | null): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: id ? { estudio: id } : {}, replaceUrl: true });
  }

  private mensaje(e: any): string {
    return (e && e.error && e.error.message) || "No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.";
  }

  private nuevoId(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
}
