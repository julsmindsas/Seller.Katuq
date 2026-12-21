import { Component, OnInit } from "@angular/core";
import { ToastrService } from "ngx-toastr";
import {
  AlertaRastreo, PanelRastreo, RastreoComercio, RegistroRastreo, RendimientoBuscador, ResumenVisibilidadIA, Sitio, SitiosService,
} from "../sitios.service";

type Pestana = "rastreo" | "resultados" | "buscadores";

/**
 * «Rastreo y SEO» (tickets 1399 KLAN-E2 y 1397 KLAN-E3). Una sola pantalla para lo que el comercio configura una vez
 * para todos sus sitios: los píxeles y la medición desde el servidor, qué tal van las campañas y cómo lo ven Google y los
 * asistentes de IA. Los tokens se escriben pero nunca vuelven: solo se ve que están puestos.
 */
@Component({
  selector: "app-rastreo-seo",
  templateUrl: "./rastreo-seo.component.html",
  styleUrls: ["./rastreo-seo.component.scss"],
})
export class RastreoSeoComponent implements OnInit {
  pestana: Pestana = "rastreo";
  cargando = true;
  error = "";

  // ── Rastreo ──
  r: RastreoComercio | null = null;
  form: Record<string, string> = {};
  tokenMeta = ""; secretoGa4 = ""; tokenTiktok = "";
  guardando = false;
  codigoPrueba = "";
  probando = false;
  resultadoPrueba = "";
  registro: RegistroRastreo[] = [];
  alertas: AlertaRastreo[] = [];
  readonly CANALES: { clave: "landing" | "catalogoWeb" | "catalogoLink"; nombre: string }[] = [
    { clave: "landing", nombre: "Landings" },
    { clave: "catalogoWeb", nombre: "Catálogo web" },
    { clave: "catalogoLink", nombre: "Catálogo por link" },
  ];
  readonly CAMPOS: { clave: string; nombre: string; ejemplo: string }[] = [
    { clave: "metaPixel", nombre: "Píxel de Meta", ejemplo: "123456789012345" },
    { clave: "ga4", nombre: "Google Analytics 4", ejemplo: "G-XXXXXXXXXX" },
    { clave: "googleAds", nombre: "Google Ads", ejemplo: "AW-123456789" },
    { clave: "googleAdsConversion", nombre: "Etiqueta de conversión de Google Ads", ejemplo: "AW-123456789/AbC-D_efGhi" },
    { clave: "gtm", nombre: "Google Tag Manager", ejemplo: "GTM-XXXXXX" },
    { clave: "tiktokPixel", nombre: "Píxel de TikTok", ejemplo: "CQWERTY123456789" },
    { clave: "clarity", nombre: "Microsoft Clarity (mapas de calor)", ejemplo: "abcd1234xy" },
  ];

  // ── Resultados por sitio ──
  sitios: Sitio[] = [];
  sitioId = "";
  dias = 30;
  desglose = "campana";
  readonly DESGLOSES = [
    { v: "fuente", n: "Fuente" }, { v: "medio", n: "Medio" }, { v: "campana", n: "Campaña" },
    { v: "anuncio", n: "Anuncio" }, { v: "variante", n: "Versión (A/B)" }, { v: "vendedor", n: "Vendedor" },
  ];
  panel: PanelRastreo | null = null;
  cargandoPanel = false;

  // ── Buscadores e IA ──
  buscador: RendimientoBuscador | null = null;
  prompts: { texto: string }[] = [];
  minimo = 20; maximo = 50;
  resumenIA: ResumenVisibilidadIA | null = null;
  motores: string[] = [];
  textoPrompts = "";
  ocupadoIA = false;
  avisoIA = "";

  constructor(private readonly service: SitiosService, private readonly toastr: ToastrService) {}

  ngOnInit(): void {
    this.cargarRastreo();
    this.service.listar().subscribe({
      next: (res) => {
        this.sitios = ((res && res.data) || []).filter((s) => s.estado === "publicado");
        if (!this.sitioId && this.sitios.length) this.sitioId = this.sitios[0].id;
      },
      error: () => undefined,
    });
  }

  cambiarPestana(p: Pestana): void {
    this.pestana = p;
    if (p === "resultados" && !this.panel) this.cargarPanel();
    if (p === "buscadores") this.cargarBuscadores();
  }

  // ── Rastreo ──
  cargarRastreo(): void {
    this.cargando = true;
    this.service.rastreoLeer().subscribe({
      next: (res) => {
        this.cargando = false;
        this.r = res.data;
        this.form = {};
        for (const c of this.CAMPOS) this.form[c.clave] = String((res.data as any)[c.clave] || "");
      },
      error: () => { this.cargando = false; this.error = "No pudimos cargar tu configuración. Intenta de nuevo."; },
    });
    this.service.rastreoRegistro().subscribe({ next: (x) => (this.registro = x.data || []), error: () => undefined });
    this.service.rastreoAlertas().subscribe({ next: (x) => (this.alertas = x.data || []), error: () => undefined });
  }

  guardar(): void {
    if (!this.r || this.guardando) return;
    this.guardando = true;
    const cuerpo: Record<string, unknown> = { ...this.form, consentimiento: this.r.consentimiento, canales: this.r.canales };
    if (this.tokenMeta.trim()) cuerpo["metaConversionsToken"] = this.tokenMeta.trim();
    if (this.secretoGa4.trim()) cuerpo["ga4ApiSecret"] = this.secretoGa4.trim();
    if (this.tokenTiktok.trim()) cuerpo["tiktokEventsToken"] = this.tokenTiktok.trim();
    this.service.rastreoGuardar(cuerpo).subscribe({
      next: (res) => {
        this.guardando = false;
        this.r = res.data;
        this.tokenMeta = this.secretoGa4 = this.tokenTiktok = "";
        this.toastr.success("Guardado. Aplica a tus páginas desde la próxima visita.");
      },
      error: (e) => { this.guardando = false; this.toastr.error((e && e.error && e.error.message) || "No se pudo guardar."); },
    });
  }

  quitarToken(cual: "metaConversionsToken" | "ga4ApiSecret" | "tiktokEventsToken"): void {
    if (!this.r || !confirm("¿Quitar este dato guardado?")) return;
    this.service.rastreoGuardar({ ...this.form, consentimiento: this.r.consentimiento, canales: this.r.canales, [cual]: "" }).subscribe({
      next: (res) => { this.r = res.data; this.toastr.success("Quitado."); },
      error: () => this.toastr.error("No se pudo quitar."),
    });
  }

  canalActivo(c: "landing" | "catalogoWeb" | "catalogoLink"): boolean {
    return !!this.r && this.r.canales[c] !== false;
  }
  alternarCanal(c: "landing" | "catalogoWeb" | "catalogoLink"): void {
    if (!this.r) return;
    this.r.canales = { ...this.r.canales, [c]: !this.canalActivo(c) };
  }

  probar(): void {
    if (this.probando) return;
    this.probando = true;
    this.resultadoPrueba = "";
    this.service.rastreoProbar(this.codigoPrueba.trim()).subscribe({
      next: (res: any) => {
        this.probando = false;
        this.resultadoPrueba = res.message || "";
        this.cargarRastreo();
      },
      error: (e) => { this.probando = false; this.resultadoPrueba = (e && e.error && e.error.message) || "No se pudo enviar la prueba."; },
    });
  }

  nombreAlerta(t: string): string {
    return ({ "pauta-sin-conversiones": "Pauta sin resultados", "pixel-sin-eventos": "Sin visitas registradas", "landing-vencida-con-trafico": "Landing vencida con visitas" } as Record<string, string>)[t] || "Aviso";
  }

  // ── Resultados ──
  cargarPanel(): void {
    if (!this.sitioId) return;
    this.cargandoPanel = true;
    this.service.rastreoPanel(this.sitioId, this.dias, this.desglose).subscribe({
      next: (res) => { this.cargandoPanel = false; this.panel = res.data; },
      error: () => { this.cargandoPanel = false; this.panel = null; this.toastr.error("No se pudo armar el panel."); },
    });
  }

  variacion(k: string): string {
    const v = this.panel && this.panel.comparacion[k];
    if (v === null || v === undefined) return "—";
    return (v > 0 ? "+" : "") + v + " %";
  }
  claseVariacion(k: string): string {
    const v = this.panel && this.panel.comparacion[k];
    return v === null || v === undefined || v === 0 ? "var-neutro" : v > 0 ? "var-sube" : "var-baja";
  }

  /** CSV del desglose, armado aquí con lo que ya se ve en pantalla («;» por si se abre en Excel en español). */
  descargarCsv(): void {
    if (!this.panel) return;
    const seguro = (x: unknown) => { const t = String(x ?? ""); return /^[=+\-@\t\r]/.test(t) ? "'" + t : t; };
    const cab = [this.panel.desglose.etiqueta, "Visitas", "Clics", "Contactos", "Pedidos", "Valor", "Conversión %"];
    const filas = this.panel.desglose.filas.map((f) => [seguro(f.clave), f.visitas, f.clics, f.leads, f.pedidos, f.valor, f.conversion]);
    const csv = [cab, ...filas].map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `resultados-${this.dias}-dias.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  // ── Buscadores e IA ──
  cargarBuscadores(): void {
    if (this.sitioId) this.service.seoBuscador(this.sitioId).subscribe({ next: (x) => (this.buscador = x.data), error: () => (this.buscador = null) });
    this.service.visibilidadLeer().subscribe({
      next: (x) => {
        this.prompts = x.data.prompts; this.minimo = x.data.minimo; this.maximo = x.data.maximo;
        this.resumenIA = x.data.resumen; this.motores = x.data.motoresDisponibles || [];
        this.textoPrompts = this.prompts.map((p) => p.texto).join("\n");
      },
      error: () => undefined,
    });
  }

  sugerirPrompts(): void {
    this.ocupadoIA = true;
    this.service.visibilidadSugerir().subscribe({
      next: (x) => { this.ocupadoIA = false; this.textoPrompts = x.data.prompts.map((p) => p.texto).join("\n"); },
      error: () => { this.ocupadoIA = false; this.toastr.error("No se pudieron sugerir."); },
    });
  }

  guardarPrompts(): void {
    const lista = this.textoPrompts.split("\n").map((t) => ({ texto: t.trim() })).filter((p) => p.texto);
    this.ocupadoIA = true;
    this.service.visibilidadGuardar(lista).subscribe({
      next: (x) => { this.ocupadoIA = false; this.prompts = x.data.prompts; this.avisoIA = x.data.avisoMinimo || ""; this.toastr.success("Guardadas."); },
      error: (e) => { this.ocupadoIA = false; this.toastr.error((e && e.error && e.error.message) || "No se pudieron guardar."); },
    });
  }

  medirIA(): void {
    this.ocupadoIA = true;
    this.service.visibilidadMedir().subscribe({
      next: (x: any) => {
        this.ocupadoIA = false;
        if (x && x.success === false) { this.toastr.info(x.message); return; }
        this.resumenIA = x.data.resumen;
      },
      error: (e) => { this.ocupadoIA = false; this.toastr.error((e && e.error && e.error.message) || "No se pudo medir."); },
    });
  }
}
