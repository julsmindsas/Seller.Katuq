import { Component, OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subscription } from "rxjs";
import { CompanyFeaturesService } from "../../../shared/services/company-features.service";
import { Contacto, EntradaEstudio, Estudio, EstudioNegocioService, Fuente, Oportunidad, ResumenEstudio } from "./estudio-negocio.service";

const CADA_MS = 5000;
const MAX_FALLOS = 5;
const VACIA: EntradaEstudio = { idea: "", gustos: "", ciudad: "", presupuesto: "" };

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

  private requestId = "";
  private huella = "";
  private reloj: ReturnType<typeof setTimeout> | null = null;
  private consulta: Subscription | null = null;
  private fallos = 0;

  constructor(
    readonly features: CompanyFeaturesService,
    private readonly service: EstudioNegocioService,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    // El chat de Opttia trae la idea escrita: solo se precarga, la persona decide si empieza.
    this.entrada.idea = (q.get("idea") || "").replace(/[<>\u0000-\u001f\u007f]/g, " ").trim().slice(0, 600);
    this.cargarLista(true);
    const id = q.get("estudio");
    if (id) this.abrir(id);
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
    if (estudio.status === "running") this.reloj = setTimeout(() => this.consultar(estudio.id), CADA_MS);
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
  }

  // ── Textos y enlaces ──

  titulo(e: ResumenEstudio): string {
    return e.input.idea || `Ideas para: ${e.input.gustos}`;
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

  /** La tienda con IA ya existe en Mis sitios: se abre con el nombre y la frase que propuso el estudio. */
  crearTienda(): void {
    const r = this.estudio && this.estudio.market && this.estudio.market.resultado.recomendacion;
    if (!r) return;
    this.router.navigate(["/sitios"], {
      queryParams: { tiendaEnUnPaso: 1, nombre: r.nombreTienda, descripcion: r.descripcionTienda || r.queVender },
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
