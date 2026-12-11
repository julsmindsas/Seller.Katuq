import { Component, ElementRef, HostListener, OnInit, OnDestroy, ViewChild } from "@angular/core";
import Swal from "sweetalert2";
import { Router } from "@angular/router";
import { Subject, Subscription } from "rxjs";
import { debounceTime, filter } from "rxjs/operators";
import { ToastrService } from "ngx-toastr";
import * as XLSX from "xlsx";
import { CotizacionesService } from "../cotizaciones.service";
import { CotizacionConvertService } from "../cotizacion-convert.service";
import { nombreClienteCotizacion } from "../modelo/nombre-cliente";
import { nombreVendedorCotizacion } from "../modelo/nombre-vendedor";
import {
  Cotizacion,
  CotizacionMetrics,
  EstadoCotizacion,
  ESTADOS_COTIZACION,
} from "../modelo/cotizacion";

interface ChipEstado {
  value: EstadoCotizacion | "";
  label: string;
}

/**
 * Listado de cotizaciones (T-14): tabla server-side con paginación, filtro por
 * estado, buscador (server-side por número/cliente) y orden de la página actual.
 */
@Component({
  selector: "app-cotizaciones-lista",
  templateUrl: "./cotizaciones-lista.component.html",
  styleUrls: ["./cotizaciones-lista.component.scss"],
})
export class CotizacionesListaComponent implements OnInit, OnDestroy {
  cotizaciones: Cotizacion[] = [];
  loading = false;
  exporting = false;
  error = "";

  // KPIs / métricas: respetan búsqueda, pedido y comercial (tickets 1200/1211/1212).
  // El estado no las filtra: los chips cuentan cada estado con los demás filtros.
  metrics: CotizacionMetrics | null = null;

  // Filtros
  chips: ChipEstado[] = [
    { value: "", label: "Todas" },
    ...ESTADOS_COTIZACION,
  ];
  filtroEstado: EstadoCotizacion | "" = "";
  q = "";
  filtroPedido = "";
  /** Tickets 1104/1204: comerciales elegidos (vacío = todos). */
  vendedoresSel: string[] = [];
  /** Ticket 1204: menú de comerciales abierto. */
  menuComerciales = false;
  /** Ticket 1204: con "Todos" también se puede pedir la comparativa del equipo. */
  compararTodos = false;
  /** Ticket 1205: período ("" = todo, mes, mesAnterior, trimestre, personalizado). */
  periodo: "" | "mes" | "mesAnterior" | "trimestre" | "personalizado" = "";
  fechaDesde = "";
  fechaHasta = "";
  /** Ticket 1206: alerta "Requieren atención" aplicada a la tabla. */
  filtroAtencion = "";
  /** Ticket 1203: filtros que pone un clic en las gráficas. */
  filtroProducto = "";
  filtroProductoNombre = "";
  filtroClienteTipo = "";
  /** Ticket 1203: sección de análisis (contraída por defecto, recordada por usuario). */
  analisisAbierto = false;
  /** Ticket 1202: margen mínimo de la empresa (lo fija el administrador). */
  margenMinimo = 0;
  /** Ticket 1204: orden de la tabla comparativa. */
  ordenComparativa: { campo: string; dir: 1 | -1 } = { campo: "cotizadoValor", dir: -1 };
  /** Tickets 1204/1205: metas mensuales por comercial (configuración de la empresa). */
  metas: { [email: string]: number } = {};

  /** Ticket 1204: correos separados por coma, como los espera el servidor. */
  get filtroVendedor(): string {
    return this.vendedoresSel.join(",");
  }
  /** Ticket 1211: la tabla muestra solo las aceptadas sin pedido (clic en la tarjeta). */
  filtroSinConvertir = false;
  /** Ticket 1207: rechazadas por este motivo. */
  filtroMotivo = "";
  /** Ticket 1201: métricas y filtros contraídos (preferencia guardada en el navegador). */
  panelContraido = false;
  /** Comerciales de toda la empresa: el filtro no se encoge al usarlo. */
  vendedores: { email: string; nombre: string; total: number }[] = [];

  // Paginación (server-side)
  page = 1;
  limit = 10;
  total = 0;
  totalPages = 1;

  // Orden (de la página cargada)
  sortKey = "fechaCreacion";
  sortDir: 1 | -1 = -1;

  /** Ticket 1338: cajas de texto que "Limpiar filtros" deja vacías (pueden tener texto aún sin aplicar). */
  @ViewChild("buscarInput") private buscarInput?: ElementRef<HTMLInputElement>;
  @ViewChild("numeroInput") private numeroInput?: ElementRef<HTMLInputElement>;
  @ViewChild("buscarCompacto") private buscarCompacto?: ElementRef<HTMLInputElement>;

  private metricsSeq = 0;
  private searchSubject = new Subject<string>();
  private pedidoSubject = new Subject<string>();
  private subs: Subscription[] = [];

  private readonly COP = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });

  constructor(
    private service: CotizacionesService,
    private router: Router,
    private toastr: ToastrService,
    private convertService: CotizacionConvertService
  ) {}

  ngOnInit(): void {
    this.panelContraido = this.leerPreferenciaPanel();
    try { this.analisisAbierto = localStorage.getItem(this.clavePreferencia.replace("panelContraido", "analisisAbierto")) === "1"; } catch { this.analisisAbierto = false; }
    this.cargarMetas();
    this.subs.push(
      this.searchSubject
        .pipe(debounceTime(350), filter((value) => value !== this.q))
        .subscribe((value) => {
          this.q = value;
          this.page = 1;
          this.cargar();
          this.cargarMetrics();
        })
    );
    this.subs.push(
      this.pedidoSubject
        .pipe(debounceTime(350), filter((value) => value !== this.filtroPedido))
        .subscribe((value) => {
          this.filtroPedido = value;
          this.page = 1;
          this.cargar();
          this.cargarMetrics();
        })
    );
    this.cargar();
    this.cargarMetrics();
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  cargarMetrics(): void {
    const seq = ++this.metricsSeq;
    const sub = this.service
      .metrics({
        q: this.q || undefined,
        pedido: this.filtroPedido || undefined,
        vendedor: this.filtroVendedor || undefined,
        desde: this.fechaDesde || undefined,
        hasta: this.fechaHasta || undefined,
        producto: this.filtroProducto || undefined,
        clienteTipo: this.filtroClienteTipo || undefined,
        comparativa: this.mostrarComparativa,
        analisis: this.analisisAbierto,
      })
      .subscribe({
        next: (res) => {
          if (seq !== this.metricsSeq) return; // llegó tarde: ya hay un filtro más nuevo
          this.metrics = (res && res.data) || null;
          // Ticket 1402: el asesor `kai` se muestra como Opttia (solo el nombre; el correo sigue igual).
          if (this.metrics && this.metrics.porVendedor) {
            this.metrics.porVendedor = this.metrics.porVendedor.map((f) => ({ ...f, nombre: nombreVendedorCotizacion(f.email, f.nombre) }));
          }
          if (this.metrics && this.metrics.vendedores) {
            this.vendedores = this.metrics.vendedores.map((v) => ({ ...v, nombre: nombreVendedorCotizacion(v.email, v.nombre) }));
          }
          this.armarGraficas();
        },
        error: () => {
          if (seq === this.metricsSeq) this.metrics = null;
        },
      });
    this.subs.push(sub);
  }

  /** Conteo para los chips: 'Todas' = total; por estado = porEstado[estado]. */
  chipCount(value: EstadoCotizacion | ""): number | null {
    if (!this.metrics) return null;
    if (value === "") return this.metrics.total ?? null;
    return (this.metrics.porEstado && this.metrics.porEstado[value]) || 0;
  }

  cargar(): void {
    this.loading = true;
    this.error = "";
    const sub = this.service
      .list({
        estado: this.filtroEstado || undefined,
        q: this.q || undefined,
        pedido: this.filtroPedido || undefined,
        vendedor: this.filtroVendedor || undefined,
        sinConvertir: this.filtroSinConvertir || undefined,
        motivo: this.filtroMotivo || undefined,
        desde: this.fechaDesde || undefined,
        hasta: this.fechaHasta || undefined,
        atencion: this.filtroAtencion || undefined,
        producto: this.filtroProducto || undefined,
        clienteTipo: this.filtroClienteTipo || undefined,
        page: this.page,
        limit: this.limit,
      })
      .subscribe({
        next: (res) => {
          this.cotizaciones = (res && res.data) || [];
          if (res && res.pagination) {
            this.total = res.pagination.total;
            this.totalPages = res.pagination.totalPages || 1;
          } else {
            this.total = this.cotizaciones.length;
            this.totalPages = 1;
          }
          this.ordenarLocal();
          this.loading = false;
        },
        error: () => {
          this.error = "No se pudieron cargar las cotizaciones.";
          this.cotizaciones = [];
          this.loading = false;
        },
      });
    this.subs.push(sub);
  }

  // ---- Filtros ----
  /** Ticket 1204: uno solo (desde la comparativa o al quitar el chip) o "" = todos. */
  setVendedor(value: string): void {
    this.vendedoresSel = value ? [value] : [];
    this.compararTodos = false;
    this.aplicarFiltrosComerciales();
  }

  alternarVendedor(email: string): void {
    this.vendedoresSel = this.vendedoresSel.includes(email)
      ? this.vendedoresSel.filter((e) => e !== email)
      : [...this.vendedoresSel, email];
    this.aplicarFiltrosComerciales();
  }

  elegirTodos(): void {
    this.vendedoresSel = [];
    this.aplicarFiltrosComerciales();
  }

  get textoComerciales(): string {
    if (!this.vendedoresSel.length) return "Todos";
    if (this.vendedoresSel.length === 1) {
      const v = this.vendedores.find((x) => x.email === this.vendedoresSel[0]);
      return (v && v.nombre) || this.vendedoresSel[0];
    }
    return `${this.vendedoresSel.length} comerciales`;
  }

  /** Ticket 1204: la comparativa sale con 2 o más comerciales, o con "Comparar todos". */
  get mostrarComparativa(): boolean {
    return this.vendedoresSel.length >= 2 || (this.compararTodos && this.vendedores.length > 1);
  }

  alternarComparativa(): void {
    this.compararTodos = !this.compararTodos;
    this.cargarMetrics();
  }

  private aplicarFiltrosComerciales(): void {
    this.page = 1;
    this.cargar();
    this.cargarMetrics();
  }

  @HostListener("document:click", ["$event"])
  cerrarMenuComerciales(ev: Event): void {
    if (!this.menuComerciales) return;
    const t = ev.target as HTMLElement;
    if (t && t.closest && t.closest(".comerciales-menu")) return;
    this.menuComerciales = false;
  }

  // ---- Ticket 1205: período ----

  setPeriodo(valor: string): void {
    this.periodo = valor as any;
    const hoy = new Date();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (valor === "mes") {
      this.fechaDesde = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
      this.fechaHasta = iso(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0));
    } else if (valor === "mesAnterior") {
      this.fechaDesde = iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1));
      this.fechaHasta = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0));
    } else if (valor === "trimestre") {
      const ini = Math.floor(hoy.getMonth() / 3) * 3;
      this.fechaDesde = iso(new Date(hoy.getFullYear(), ini, 1));
      this.fechaHasta = iso(new Date(hoy.getFullYear(), ini + 3, 0));
    } else if (valor === "") {
      this.fechaDesde = "";
      this.fechaHasta = "";
    }
    if (valor !== "personalizado" || (this.fechaDesde && this.fechaHasta)) this.aplicarFiltrosComerciales();
  }

  setFecha(campo: "fechaDesde" | "fechaHasta", valor: string): void {
    this[campo] = valor || "";
    this.periodo = "personalizado";
    this.aplicarFiltrosComerciales();
  }

  // ---- Ticket 1206: requieren atención ----

  readonly ALERTAS_BASE: { clave: string; texto: string; ayuda: string }[] = [
    { clave: "sinConvertir", texto: "Aceptadas sin convertir", ayuda: "Negocio ganado que todavía no es pedido." },
    { clave: "porVencer", texto: "Por vencer", ayuda: "Enviadas que vencen en los próximos 3 días." },
    { clave: "sinSeguimiento", texto: "Sin seguimiento", ayuda: "Enviadas hace más de 5 días sin cambios." },
    { clave: "borradoresViejos", texto: "Borradores viejos", ayuda: "Borradores de hace más de 2 días sin enviar." },
    // Ticket 1202: enviadas por enlace que el cliente no ha abierto.
    { clave: "noAbiertas", texto: "No abiertas en 48 h", ayuda: "Enviadas por enlace hace más de 48 horas que el cliente no ha abierto." },
  ];

  /** Ticket 1202: la alerta de margen bajo solo para quien ve márgenes y con un mínimo configurado. */
  get ALERTAS(): { clave: string; texto: string; ayuda: string }[] {
    const m = this.metrics;
    if (!m || !m.veMargen || !(m.margenMinimo! > 0)) return this.ALERTAS_BASE;
    return [...this.ALERTAS_BASE, { clave: "bajoMargen", texto: `Margen bajo (< ${m.margenMinimo}%)`, ayuda: "Borradores y enviadas con margen por debajo del mínimo de la empresa." }];
  }

  conteoAlerta(clave: string): number {
    const a: any = this.metrics && this.metrics.atencion;
    return (a && a[clave]) || 0;
  }

  alertaActiva(clave: string): boolean {
    return clave === "sinConvertir" ? this.filtroSinConvertir : this.filtroAtencion === clave;
  }

  aplicarAlerta(clave: string): void {
    const activa = this.alertaActiva(clave);
    this.filtroAtencion = "";
    this.filtroSinConvertir = false;
    this.filtroEstado = "";
    this.filtroMotivo = "";
    if (!activa) {
      if (clave === "sinConvertir") { this.filtroSinConvertir = true; this.filtroEstado = "aceptada"; }
      else this.filtroAtencion = clave;
    }
    this.page = 1;
    this.cargar();
  }

  // ---- Ticket 1202: vistas del cliente ----

  /** "Vista · 14 oct" / "No vista" para las enviadas por enlace. */
  textoVista(c: Cotizacion): string {
    if (!(c as any).publicToken) return "";
    if (!c.vistaCliente) return c.estadoCotizacion === "enviada" ? "No vista" : "";
    const f = c.fechaUltimaVista || c.fechaPrimeraVista;
    const d = f ? new Date(f) : null;
    const fecha = d && !isNaN(d.getTime()) ? d.toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) : "";
    return "Vista" + (c.vistasCount && c.vistasCount > 1 ? ` ${c.vistasCount} veces` : "") + (fecha ? " · " + fecha : "");
  }

  // ---- Ticket 1203: análisis ----

  alternarAnalisis(): void {
    this.analisisAbierto = !this.analisisAbierto;
    try { localStorage.setItem(this.clavePreferencia.replace("panelContraido", "analisisAbierto"), this.analisisAbierto ? "1" : "0"); } catch { /* sin almacenamiento */ }
    if (this.analisisAbierto) this.cargarMetrics();
  }

  private readonly ETAPAS: { [k: string]: string } = { borrador: "Creadas", enviada: "Enviadas", aceptada: "Aceptadas", convertida: "Convertidas" };

  private armarEmbudo(): any {
    const a = this.metrics && this.metrics.analisis;
    if (!a) return null;
    return {
      tooltip: { trigger: "item", formatter: (p: any) => `${escHtml(p.name)}: ${p.data.cantidad} · ${this.money(p.data.valor)}<br>Paso: ${p.data.paso}%` },
      color: ["#C9BDF7", "#9E8BF0", "#7B62E8", "#5F3FE0"],
      series: [{ type: "funnel", sort: "none", left: "4%", width: "58%", minSize: "20%", gap: 3,
        label: { formatter: (p: any) => `${p.name} · ${p.data.cantidad} (${p.data.paso}%)`, color: "#211F3A", fontSize: 12 },
        data: a.embudo.map((e) => ({ name: this.ETAPAS[e.etapa] || e.etapa, value: Math.max(e.cantidad, 0.0001), cantidad: e.cantidad, valor: e.valor, paso: e.paso, etapa: e.etapa })) }],
    };
  }

  private armarTendencia(): any {
    const a = this.metrics && this.metrics.analisis;
    if (!a || !a.tendencia.length) return null;
    return {
      tooltip: { trigger: "axis", valueFormatter: (v: number) => this.money(v) },
      legend: { data: ["Cotizado", "Convertido"], bottom: 0 },
      grid: { left: 70, right: 16, top: 16, bottom: 48 },
      xAxis: { type: "category", data: a.tendencia.map((t) => t.mes) },
      yAxis: { type: "value", axisLabel: { formatter: (v: number) => (v >= 1e6 ? Math.round(v / 1e6) + " M" : v.toLocaleString("es-CO")) } },
      color: ["#C9BDF7", "#5F3FE0"],
      series: [{ name: "Cotizado", type: "bar", data: a.tendencia.map((t) => t.cotizado) }, { name: "Convertido", type: "bar", data: a.tendencia.map((t) => t.convertido) }],
    };
  }

  private armarMotivos(): any {
    const a = this.metrics && this.metrics.analisis;
    if (!a || !a.motivos.length) return null;
    const lista = [...a.motivos].reverse();
    return {
      tooltip: { trigger: "item", formatter: (p: any) => `${escHtml(p.name)}: ${p.data.cantidad} · ${this.money(p.data.valor)}` },
      grid: { left: 150, right: 30, top: 8, bottom: 8 },
      xAxis: { type: "value", minInterval: 1 },
      yAxis: { type: "category", data: lista.map((m) => m.motivo), axisLabel: { width: 140, overflow: "truncate" } },
      color: ["#B42318"],
      series: [{ type: "bar", data: lista.map((m) => ({ value: m.cantidad, cantidad: m.cantidad, valor: m.valor, motivo: m.motivo })) }],
    };
  }

  private armarProductos(): any {
    const a = this.metrics && this.metrics.analisis;
    if (!a || !a.productos.length) return null;
    const lista = [...a.productos].reverse();
    return {
      tooltip: { trigger: "item", formatter: (p: any) => `${escHtml(p.data.nombre)}<br>${this.money(p.data.valor)} cotizado · ${p.data.cotizaciones} cotizaciones · ${p.data.conversion}% convertidas` },
      grid: { left: 180, right: 30, top: 8, bottom: 8 },
      xAxis: { type: "value", axisLabel: { formatter: (v: number) => (v >= 1e6 ? Math.round(v / 1e6) + " M" : v.toLocaleString("es-CO")) } },
      yAxis: { type: "category", data: lista.map((p) => p.nombre), axisLabel: { width: 170, overflow: "truncate" } },
      series: [{ type: "bar", data: lista.map((p) => ({ value: p.valor, ...p, itemStyle: { color: p.conversion >= 50 ? "#137A3A" : p.conversion > 0 ? "#7B62E8" : "#C9BDF7" } })) }],
    };
  }

  private armarClientes(): any {
    const a = this.metrics && this.metrics.analisis;
    if (!a) return null;
    return {
      tooltip: { trigger: "item", formatter: (p: any) => `${escHtml(p.name)}: win rate ${p.data.value}% · ${p.data.cotizaciones} cotizaciones` },
      grid: { left: 40, right: 16, top: 16, bottom: 30 },
      xAxis: { type: "category", data: a.clientes.map((c) => (c.grupo === "nuevos" ? "Nuevos" : "Recurrentes")) },
      yAxis: { type: "value", max: 100, axisLabel: { formatter: "{value}%" } },
      color: ["#5F3FE0"],
      series: [{ type: "bar", barWidth: "40%", data: a.clientes.map((c) => ({ value: c.winRate, cotizaciones: c.cotizaciones, grupo: c.grupo })) }],
    };
  }

  /** Ticket 1203: opciones de las gráficas, armadas una vez por respuesta (no en cada ciclo). */
  graficas: { embudo: any; tendencia: any; motivos: any; productos: any; clientes: any } = { embudo: null, tendencia: null, motivos: null, productos: null, clientes: null };

  private armarGraficas(): void {
    this.graficas = this.metrics && this.metrics.analisis
      ? { embudo: this.armarEmbudo(), tendencia: this.armarTendencia(), motivos: this.armarMotivos(), productos: this.armarProductos(), clientes: this.armarClientes() }
      : { embudo: null, tendencia: null, motivos: null, productos: null, clientes: null };
  }

  /** Ticket 1203: un clic en una barra o etapa filtra la tabla. */
  clicGrafica(tipo: string, ev: any): void {
    const d = (ev && ev.data) || {};
    if (tipo === "embudo" && d.etapa) { this.setEstado(d.etapa === "borrador" ? "" : d.etapa); return; }
    if (tipo === "motivos" && d.motivo) { this.filtroEstado = "rechazada"; this.filtroSinConvertir = false; this.filtroAtencion = ""; this.setMotivo(d.motivo === "Sin motivo" ? "" : d.motivo); return; }
    if (tipo === "tendencia" && ev && ev.name) {
      const [y, m] = String(ev.name).split("-").map(Number);
      const fin = new Date(y, m, 0).getDate();
      this.periodo = "personalizado";
      this.fechaDesde = `${ev.name}-01`;
      this.fechaHasta = `${ev.name}-${String(fin).padStart(2, "0")}`;
      this.aplicarFiltrosComerciales();
      return;
    }
    if (tipo === "productos" && d.cd) { this.filtroProducto = d.cd; this.filtroProductoNombre = d.nombre || d.cd; this.aplicarFiltrosComerciales(); return; }
    if (tipo === "clientes" && d.grupo) { this.filtroClienteTipo = d.grupo === "nuevos" ? "nuevo" : "recurrente"; this.aplicarFiltrosComerciales(); }
  }

  // ---- Ticket 1205: indicadores comerciales ----

  variacion(campo: string): number | null {
    const v = this.metrics && this.metrics.variacion;
    return v && v[campo] !== undefined ? v[campo] : null;
  }

  /** "+12,5 %" / "−3 %". En ciclo y respuesta, bajar es bueno. */
  textoVariacion(campo: string): string {
    const v = this.variacion(campo);
    if (v === null) return "";
    return (v > 0 ? "▲ " : v < 0 ? "▼ " : "") + Math.abs(v).toLocaleString("es-CO", { maximumFractionDigits: 1 }) + "%";
  }

  claseVariacion(campo: string): string {
    const v = this.variacion(campo);
    if (v === null || v === 0) return "";
    const bajarEsBueno = campo === "cicloCierreDias" || campo === "primeraRespuestaHoras" || campo === "descuentoPromedio";
    return (v > 0) !== bajarEsBueno ? "var-buena" : "var-mala";
  }

  numero(n: number | null | undefined, sufijo = ""): string {
    if (n === null || n === undefined) return "—";
    return n.toLocaleString("es-CO", { maximumFractionDigits: 1 }) + sufijo;
  }

  get esAdmin(): boolean {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return /admin/i.test(String(u.rol || ""));
    } catch {
      return false;
    }
  }

  /** Tickets 1204/1205: el administrador fija la meta mensual de cada comercial. */
  async editarMetas(): Promise<void> {
    const esc = (v: string) => String(v || "").replace(/[&<>"']/g, (ch) => (({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[ch]));
    const filas = this.vendedores
      .map((v, i) => `<label style="display:flex;align-items:center;gap:10px;margin:0 0 8px;text-align:left"><span style="flex:1;font-size:13px">${esc(v.nombre)}</span><input id="meta-${i}" type="number" min="0" step="100000" value="${Math.round(Number(this.metas[v.email])) || ""}" placeholder="Sin meta" style="width:150px;padding:8px 10px;border:1px solid #dedbea;border-radius:11px"></label>`)
      .join("");
    const margenCampo = `<label style="display:flex;align-items:center;gap:10px;margin:14px 0 0;padding-top:12px;border-top:1px solid #ecebf3;text-align:left"><span style="flex:1;font-size:13px"><strong>Margen mínimo (%)</strong><br><small style="color:#6b6880">Alerta de cotizaciones con poco margen. 0 = sin alerta.</small></span><input id="meta-margen" type="number" min="0" max="99" step="1" value="${Math.round(Number(this.margenMinimo)) || ""}" placeholder="0" style="width:150px;padding:8px 10px;border:1px solid #dedbea;border-radius:11px"></label>`;
    const r = await Swal.fire({
      title: "Meta mensual por comercial",
      html: `<p style="font-size:13px;color:#6b6880;margin:0 0 12px">Pesos convertidos a pedido en el mes. Vacío = sin meta.</p>${filas}${margenCampo}`,
      showCancelButton: true,
      confirmButtonText: "Guardar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
      preConfirm: () => {
        const metas: { [email: string]: number } = {};
        this.vendedores.forEach((v, i) => {
          const n = Math.round(Number((document.getElementById("meta-" + i) as HTMLInputElement | null)?.value || 0));
          if (n > 0) metas[v.email] = n;
        });
        const margen = Number((document.getElementById("meta-margen") as HTMLInputElement | null)?.value || 0);
        if (!(margen >= 0 && margen < 100)) { Swal.showValidationMessage("El margen mínimo va de 0 a 99 %."); return false; }
        return { metas, margen };
      },
    });
    if (!r.isConfirmed) return;
    const { metas, margen } = r.value as { metas: { [email: string]: number }; margen: number };
    this.subs.push(this.service.updateConfig({ metas, margenMinimo: margen }).subscribe({
      next: (res) => {
        if (res && res.success) {
          this.metas = metas;
          this.margenMinimo = margen;
          this.toastr.success("Metas guardadas.");
          this.cargarMetrics();
        } else {
          this.toastr.error((res && res.message) || "No se pudieron guardar las metas.");
        }
      },
      error: (e) => this.toastr.error(e?.error?.message || "No se pudieron guardar las metas."),
    }));
  }

  private cargarMetas(): void {
    this.subs.push(this.service.getConfig().subscribe({
      next: (res) => {
        this.metas = (res && res.data && (res.data as any).metas) || {};
        this.margenMinimo = Number(res && res.data && (res.data as any).margenMinimo) || 0;
      },
      error: () => { this.metas = {}; },
    }));
  }

  // ---- Ticket 1204: tabla comparativa ----

  get filasComparativa(): any[] {
    const filas = [...((this.metrics && this.metrics.porVendedor) || [])];
    const { campo, dir } = this.ordenComparativa;
    return filas.sort((a, b) => {
      const x = a[campo] ?? -Infinity;
      const y = b[campo] ?? -Infinity;
      return (typeof x === "string" ? x.localeCompare(y, "es") : x - y) * dir;
    });
  }

  ordenarComparativa(campo: string): void {
    this.ordenComparativa = this.ordenComparativa.campo === campo
      ? { campo, dir: this.ordenComparativa.dir === 1 ? -1 : 1 }
      : { campo, dir: campo === "nombre" ? 1 : -1 };
  }

  exportarComparativa(): void {
    const ind: any = (this.metrics && this.metrics.indicadores) || {};
    const fila = (f: any) => ({
      "Asesor": f.nombre,
      "Cotizaciones": f.cotizaciones,
      "$ cotizado": Math.round(f.cotizadoValor),
      "Win rate (cantidad) %": f.winRate,
      "Win rate (valor) %": f.winRateValor,
      "Ticket promedio": f.ticketPromedio,
      "Ciclo de cierre (días)": f.cicloCierreDias ?? "",
      "Descuento promedio %": f.descuentoPromedio,
      "Pipeline abierto": Math.round(f.pipelineAbierto),
      "$ convertido": Math.round(f.convertidoValor),
      "Avance vs. meta %": f.avanceMeta ?? "",
      "Participación %": f.participacion ?? 100,
    });
    const ws = XLSX.utils.json_to_sheet([...this.filasComparativa.map(fila), fila({ ...ind, nombre: "Equipo", participacion: 100 })]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Comparativa");
    XLSX.writeFile(wb, `comparativa-asesores-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  setEstado(value: EstadoCotizacion | ""): void {
    this.filtroEstado = value;
    this.filtroSinConvertir = false;
    this.filtroAtencion = "";
    if (value !== "rechazada") this.filtroMotivo = "";
    this.page = 1;
    this.cargar();
  }

  /** Ticket 1211: clic en "Aceptadas sin convertir" filtra la tabla con esas cotizaciones. */
  verAceptadasSinConvertir(): void {
    const activo = this.filtroSinConvertir;
    this.filtroEstado = activo ? "" : "aceptada";
    this.filtroSinConvertir = !activo;
    this.page = 1;
    this.cargar();
  }

  /** Ticket 1207: filtrar las rechazadas por motivo. */
  setMotivo(value: string): void {
    this.filtroMotivo = value || "";
    this.page = 1;
    this.cargar();
  }

  /** Motivos que aparecen en las rechazadas (con los filtros actuales), de más a menos. */
  get motivosDisponibles(): { motivo: string; total: number }[] {
    const m = (this.metrics && this.metrics.motivosRechazo) || {};
    return Object.keys(m).map((motivo) => ({ motivo, total: m[motivo] })).sort((a, b) => b.total - a.total);
  }

  motivoRechazo(c: Cotizacion): string {
    if (c.estadoCotizacion !== "rechazada") return "";
    return (c.rechazo && c.rechazo.motivo) || ((c as any).motivoRechazo ? "Rechazada por el cliente desde el enlace" : "");
  }

  // ---- Ticket 1201: panel contraíble ----

  private get clavePreferencia(): string {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return "cotizaciones.panelContraido." + (u.email || "anon");
    } catch {
      return "cotizaciones.panelContraido.anon";
    }
  }

  private leerPreferenciaPanel(): boolean {
    try {
      return localStorage.getItem(this.clavePreferencia) === "1";
    } catch {
      return false;
    }
  }

  alternarPanel(): void {
    this.panelContraido = !this.panelContraido;
    try {
      localStorage.setItem(this.clavePreferencia, this.panelContraido ? "1" : "0");
    } catch {
      /* sin almacenamiento, la preferencia dura hasta recargar */
    }
  }

  /** Filtros puestos, como chips que se pueden quitar desde la barra compacta. */
  get filtrosActivos(): { clave: string; texto: string }[] {
    const lista: { clave: string; texto: string }[] = [];
    if (this.vendedoresSel.length) {
      lista.push({ clave: "vendedor", texto: "Comercial: " + this.textoComerciales });
    }
    if (this.fechaDesde || this.fechaHasta) lista.push({ clave: "periodo", texto: `Período: ${this.fechaDesde || "…"} a ${this.fechaHasta || "…"}` });
    const alerta = this.ALERTAS.find((a) => a.clave === this.filtroAtencion);
    if (alerta) lista.push({ clave: "atencion", texto: alerta.texto });
    if (this.filtroProducto) lista.push({ clave: "producto", texto: "Producto: " + this.filtroProductoNombre });
    if (this.filtroClienteTipo) lista.push({ clave: "clienteTipo", texto: this.filtroClienteTipo === "nuevo" ? "Clientes nuevos" : "Clientes recurrentes" });
    if (this.filtroSinConvertir) lista.push({ clave: "sinConvertir", texto: "Aceptadas sin convertir" });
    else if (this.filtroEstado) lista.push({ clave: "estado", texto: "Estado: " + this.estadoLabel(this.filtroEstado) });
    if (this.filtroMotivo) lista.push({ clave: "motivo", texto: "Motivo: " + this.filtroMotivo });
    if (this.filtroPedido) lista.push({ clave: "pedido", texto: "Nº cotización: " + this.filtroPedido });
    return lista;
  }

  /** Ticket 1338: cuántos filtros hay puestos (los de la barra compacta más la búsqueda). */
  get cantidadFiltros(): number {
    return this.filtrosActivos.length + (this.q ? 1 : 0);
  }

  /** Ticket 1338: quita todos los filtros y recarga una sola vez. */
  limpiarFiltros(): void {
    this.q = "";
    this.filtroPedido = "";
    // Reemplaza lo que estuviera esperando el debounce; al llegar vacío no recarga.
    this.searchSubject.next("");
    this.pedidoSubject.next("");
    [this.buscarInput, this.numeroInput, this.buscarCompacto].forEach((ref) => {
      if (ref) ref.nativeElement.value = "";
    });
    this.vendedoresSel = [];
    this.menuComerciales = false;
    this.periodo = "";
    this.fechaDesde = "";
    this.fechaHasta = "";
    this.filtroEstado = "";
    this.filtroSinConvertir = false;
    this.filtroMotivo = "";
    this.filtroAtencion = "";
    this.filtroProducto = "";
    this.filtroProductoNombre = "";
    this.filtroClienteTipo = "";
    this.page = 1;
    this.cargar();
    this.cargarMetrics();
  }

  quitarFiltro(clave: string): void {
    if (clave === "vendedor") { this.setVendedor(""); return; }
    if (clave === "sinConvertir" || clave === "estado") { this.setEstado(""); return; }
    if (clave === "motivo") { this.setMotivo(""); return; }
    if (clave === "pedido") { this.filtroPedido = ""; this.page = 1; this.cargar(); this.cargarMetrics(); }
    if (clave === "periodo") { this.setPeriodo(""); }
    if (clave === "atencion") { this.filtroAtencion = ""; this.page = 1; this.cargar(); }
    if (clave === "producto") { this.filtroProducto = ""; this.filtroProductoNombre = ""; this.aplicarFiltrosComerciales(); }
    if (clave === "clienteTipo") { this.filtroClienteTipo = ""; this.aplicarFiltrosComerciales(); }
  }

  /** Porcentaje con coma decimal (34,07 %). */
  pct(n: number | undefined | null): string {
    if (n === undefined || n === null) return "—";
    return n.toLocaleString("es-CO", { maximumFractionDigits: 2 }) + "%";
  }

  onSearch(value: string): void {
    this.searchSubject.next(value || "");
  }

  onPedidoSearch(value: string): void {
    this.pedidoSubject.next(value || "");
  }

  // ---- Orden (página actual) ----
  sortBy(key: string): void {
    if (this.sortKey === key) {
      this.sortDir = this.sortDir === 1 ? -1 : 1;
    } else {
      this.sortKey = key;
      this.sortDir = 1;
    }
    this.ordenarLocal();
  }

  private ordenarLocal(): void {
    const key = this.sortKey;
    const dir = this.sortDir;
    this.cotizaciones = [...this.cotizaciones].sort((a, b) => {
      let x: any;
      let y: any;
      if (key === "cliente") {
        x = this.clienteNombre(a).toLowerCase();
        y = this.clienteNombre(b).toLowerCase();
      } else if (key === "vendedor") {
        x = this.vendedorNombre(a).toLowerCase();
        y = this.vendedorNombre(b).toLowerCase();
      } else if (key === "total") {
        x = a.total || 0;
        y = b.total || 0;
      } else if (key === "fechaEmision") {
        // Fallback a fechaCreacion para cotizaciones antiguas sin fechaEmision.
        x = (a as any).fechaEmision || (a as any).fechaCreacion || "";
        y = (b as any).fechaEmision || (b as any).fechaCreacion || "";
      } else {
        x = (a as any)[key];
        y = (b as any)[key];
      }
      return (x > y ? 1 : x < y ? -1 : 0) * dir;
    });
  }

  // ---- Paginación ----
  irPagina(p: number): void {
    if (p < 1 || p > this.totalPages || p === this.page) return;
    this.page = p;
    this.cargar();
  }

  // ---- Navegación ----
  nuevaCotizacion(): void {
    this.router.navigate(["/cotizaciones/editor"]);
  }

  abrir(c: Cotizacion): void {
    if (c.id) this.router.navigate(["/cotizaciones/editor", c.id]);
  }

  /**
   * Abre la cotización directamente en su vista previa (el documento que ve el
   * cliente, idéntico al PDF).
   *
   * Va al editor con `?preview=1` en vez de dibujar el documento acá: el
   * documento es un solo marcado en el editor, compartido por la vista previa y
   * el PDF. Una segunda copia en el listado se desincronizaría al primer cambio
   * — y ya pasó con los banners y con la tabla de columnas.
   */
  vistaPrevia(c: Cotizacion, ev: Event): void {
    ev.stopPropagation();
    if (!c.id) return;
    this.router.navigate(["/cotizaciones/editor", c.id], {
      queryParams: { preview: 1 },
    });
  }

  /** Navega al pedido generado a partir de la cotización (deep-link a la lista de pedidos). */
  verPedido(c: Cotizacion, ev: Event): void {
    ev.stopPropagation();
    if (!c.pedidoGenerado) return;
    this.router.navigate(["/ventas/pedidos"], { queryParams: { nroPedido: c.pedidoGenerado } });
  }

  /** Exporta TODAS las cotizaciones del filtro vigente a Excel (no solo la página). */
  exportar(): void {
    this.exporting = true;
    const sub = this.service
      .list({
        estado: this.filtroEstado || undefined,
        q: this.q || undefined,
        pedido: this.filtroPedido || undefined,
        vendedor: this.filtroVendedor || undefined,
        sinConvertir: this.filtroSinConvertir || undefined,
        motivo: this.filtroMotivo || undefined,
        desde: this.fechaDesde || undefined,
        hasta: this.fechaHasta || undefined,
        atencion: this.filtroAtencion || undefined,
        page: 1,
        limit: 5000,
      })
      .subscribe({
        next: (res) => {
          const rows = ((res && res.data) || []).map((c) => ({
            "Número": c.nroCotizacion || "",
            "Cliente": this.clienteNombre(c),
            "Documento": (c.cliente as any)?.documento || "",
            "Vendedor": (c.vendedor && nombreVendedorCotizacion(c.vendedor.email, c.vendedor.nombre)) || "",
            "Emisión": this.fecha(c.fechaEmision || c.fechaCreacion),
            "Válida hasta": this.fecha(c.fechaVencimiento),
            "Total": c.total || 0,
            "Estado": this.estadoLabel(c.estadoCotizacion),
            // Ticket 1207: el motivo del rechazo también sale en el Excel.
            "Motivo de rechazo": this.motivoRechazo(c),
            "Pedido": c.pedidoGenerado || "",
          }));
          const ws = XLSX.utils.json_to_sheet(rows);
          const wb = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb, ws, "Cotizaciones");
          const ts = new Date().toISOString().slice(0, 10);
          XLSX.writeFile(wb, `cotizaciones-${ts}.xlsx`);
          this.exporting = false;
        },
        error: () => {
          this.exporting = false;
          this.toastr.error("No se pudo exportar el listado.");
        },
      });
    this.subs.push(sub);
  }

  /** Duplica una cotización como nuevo borrador (consecutivo nuevo en el backend). */
  duplicar(c: Cotizacion, ev: Event): void {
    ev.stopPropagation();
    const copia: Cotizacion = {
      ...c,
      estadoCotizacion: "borrador",
      items: c.items || [],
    };
    delete copia.id;
    delete copia.nroCotizacion;
    delete copia.fechaCreacion;
    delete copia.convertidaAPedido;
    delete copia.pedidoGenerado;
    // Revisión 1081: la copia es una cotización nueva. Sin estos campos, el servidor le pone
    // el anexo vigente de la empresa y no le hereda el enlace público de la original.
    delete copia.anexoCondiciones;
    delete (copia as any).publicToken;
    delete (copia as any).publicTokenCreatedAt;
    delete copia.vistaCliente;
    delete copia.fechaPrimeraVista;
    const sub = this.service.create(copia).subscribe({
      next: (res) => {
        const num = res && res.data ? res.data.nroCotizacion : "";
        this.toastr.success("Copia creada: " + (num || ""));
        this.page = 1;
        this.cargar();
        this.cargarMetrics();
      },
      error: () => this.toastr.error("No se pudo duplicar la cotización."),
    });
    this.subs.push(sub);
  }

  /** True si la cotización puede convertirse a pedido (aceptada, no convertida). */
  puedeConvertir(c: Cotizacion): boolean {
    return this.convertService.puedeConvertir(c);
  }

  /** Convierte la cotización a pedido (hidrata la venta asistida — spec 008.2). */
  convertir(c: Cotizacion, ev: Event): void {
    ev.stopPropagation();
    this.convertService.iniciar(c);
  }

  // ---- Helpers de presentación ----
  clienteNombre(c: Cotizacion): string {
    return nombreClienteCotizacion(c.cliente) || "—";
  }

  /** Ticket 1176: nombre del comercial (o su correo si no tiene nombre). */
  vendedorNombre(c: Cotizacion): string {
    const v = c.vendedor;
    if (!v) return "—";
    return nombreVendedorCotizacion(v.email, v.nombre) || "—";
  }

  clienteSub(c: Cotizacion): string {
    const cli: any = c.cliente || {};
    const doc = cli.documento || "";
    const ciudad = cli.ciudad || cli.municipio || "";
    return [doc, ciudad].filter(Boolean).join(" · ");
  }

  money(n: number | undefined): string {
    return this.COP.format(Math.round(n || 0));
  }

  fecha(iso: string | undefined): string {
    if (!iso) return "—";
    const d = new Date(iso);
    return isNaN(d.getTime())
      ? "—"
      : d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
  }

  estadoLabel(e: string | undefined): string {
    const found = ESTADOS_COTIZACION.find((x) => x.value === e);
    return found ? found.label : (e || "—");
  }

  /** Clase de badge Bootstrap por estado canónico (tolerante a legacy). */
  getEstadoClass(e: string | undefined): string {
    switch (e) {
      case "aceptada":
        return "bg-success";
      case "enviada":
        return "bg-info text-dark";
      case "rechazada":
        return "bg-danger";
      case "vencida":
        return "bg-warning text-dark";
      case "convertida":
        return "bg-primary";
      case "borrador":
      default:
        return "bg-secondary";
    }
  }

  /** Días hasta la validez; negativo = vencida. */
  diasValidez(c: Cotizacion): number | null {
    if (!c.fechaVencimiento) return null;
    const d = new Date(c.fechaVencimiento).getTime();
    if (isNaN(d)) return null;
    return Math.ceil((d - Date.now()) / 86400000);
  }

  validezClase(c: Cotizacion): string {
    if (c.estadoCotizacion === "convertida" || c.estadoCotizacion === "rechazada") return "";
    const dias = this.diasValidez(c);
    if (dias === null) return "";
    if (dias < 0) return "vence-old";
    if (dias <= 3) return "vence-soon";
    return "";
  }

  trackById(_i: number, c: Cotizacion): string {
    return c.id || c.nroCotizacion || String(_i);
  }
}

/** Ticket 1203: los tooltips de echarts se pintan como HTML; nombres y motivos los escriben los usuarios. */
function escHtml(v: any): string {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => (({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" } as any)[c]));
}
