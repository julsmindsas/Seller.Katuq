import { puedeVerRentabilidad } from '../model/rentabilidad';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { findSource } from '../model/source-catalog';
import { TranslateService } from '@ngx-translate/core';
import { traducirCatalogo } from '../model/catalog-i18n';
import { ReportResult, SavedReport, SourceDef, VizType } from '../model/report-spec.interfaces';
import { plantillaDisponible, plantillasPorTema, REPORT_PRESETS, ReportPreset } from './preset-reports';
import { PAQUETES, TEMAS, TemaPregunta, TipoNegocio, Pregunta, esDestacada, preguntasOrdenadas } from '../model/preguntas';
import { claveRecorrido } from '../guia/pasos-recorrido';
import { sourceLabel, vizLabel } from '../model/report-labels';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';

@Component({
  selector: 'app-dashboard-home',
  templateUrl: './dashboard-home.component.html',
  styleUrls: ['./dashboard-home.component.scss'],
})
export class DashboardHomeComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  reports: SavedReport[] = [];
  loading = true;
  loadError: string | null = null;

  // Inline preview state
  selected: SavedReport | null = null;
  selectedSource: SourceDef | null = null;
  activeVizTypes: Set<VizType> = new Set();
  result: ReportResult | null = null;
  previewRunning = false;
  previewError: string | null = null;

  @ViewChild('previewPanel') previewPanel?: ElementRef<HTMLElement>;

  presets: ReportPreset[] = REPORT_PRESETS;
  /** Las plantillas agrupadas por tema, cada una con su ícono (ticket 1347). */
  readonly temas = plantillasPorTema();
  /** Fuentes que el servidor le ofrece a la empresa; null mientras no se sabe. */
  private fuentesDisponibles: Set<string> | null = null;
  /** «¿Qué quieres saber hoy?» (ticket 1344): el tipo de negocio de la empresa y el tema elegido. */
  paquete: TipoNegocio | null = null;
  temaElegido: TemaPregunta | null = null;
  readonly opcionesPaquete = (Object.keys(PAQUETES) as TipoNegocio[]).map((id) => ({ id, titulo: PAQUETES[id].titulo }));
  puedeCambiarPaquete = /administrador|super|gerente|gerencia|direcci[oó]n/i.test(this.rolActual());
  /** Solo los reportes que marqué con la estrella. */
  soloFavoritos = false;
  /** Recorrido guiado: se abre solo la primera vez y con «¿Cómo funciona?». */
  recorridoAbierto = false;

  // Solo para mostrar "Pedidos · Barras" en vez de "orders · bar".
  readonly sourceLabel = sourceLabel;
  readonly vizLabel = vizLabel;

  /** D-551 D8 (ticket 1346): «Datos por revisar» solo se ofrece con `reportsOfficialMetrics` encendida. */
  readonly porRevisarDisponible: boolean;

  constructor(
    private reportsService: ReportsService,
    private router: Router,
    private translate: TranslateService,
    features: CompanyFeaturesService,
  ) {
    this.porRevisarDisponible = features.isEnabled('reportsOfficialMetrics');
  }

  cat(texto: string | undefined | null): string {
    return traducirCatalogo(this.translate, texto);
  }

  /**
   * Navega al builder con la spec del preset pre-cargada via query params.
   * El builder lee el preset y arma su estado interno (sin guardar nada).
   * Request Harmony Lens punto 6: "Métricas para análisis de productos".
   */
  openPreset(preset: ReportPreset): void {
    if (!this.disponible(preset)) return;
    this.router.navigate(['/dashboards/builder'], {
      queryParams: { preset: preset.id },
    });
  }

  private rolActual(): string {
    try { const u = JSON.parse(localStorage.getItem('user') || '{}'); return String(u?.rol || u?.role || ''); } catch { return ''; }
  }

  get temasConPreguntas() {
    return TEMAS.filter((t) => preguntasOrdenadas(this.paquete).some((p) => p.tema === t.id));
  }

  get preguntasVisibles(): Pregunta[] {
    const todas = preguntasOrdenadas(this.paquete);
    return this.temaElegido ? todas.filter((p) => p.tema === this.temaElegido) : todas;
  }

  destacada(p: Pregunta): boolean { return esDestacada(p, this.paquete); }

  abrirPregunta(p: Pregunta): void { this.router.navigate(['/dashboards/pregunta', p.id]); }

  openAsistente(): void { this.router.navigate(['/dashboards/asistente']); }

  /** El tipo de negocio solo cambia el orden de las preguntas; si no se puede guardar, vuelve al anterior. */
  cambiarPaquete(valor: TipoNegocio | null): void {
    const anterior = this.paquete;
    this.paquete = valor;
    this.reportsService.setPaquete(valor).pipe(takeUntil(this.destroy$), catchError(() => of(null))).subscribe((r) => {
      if (!r) this.paquete = anterior;
    });
  }

  /** ¿La plantilla se puede usar con lo que la empresa tiene conectado? Las que no, salen opacas con su motivo. */
  disponible(p: ReportPreset): boolean {
    return plantillaDisponible(p, this.fuentesDisponibles);
  }

  /** Los reportes en pantalla: favoritos primero (o solo ellos), el resto en el orden que trae el servidor. */
  get reportesVisibles(): SavedReport[] {
    const lista = this.soloFavoritos ? this.reports.filter((r) => r.esFavorito) : this.reports;
    return [...lista].sort((a, b) => Number(!!b.esFavorito) - Number(!!a.esFavorito));
  }

  textoFavorito(r: SavedReport): string {
    return r.esFavorito ? 'Quitar de mis favoritos' : 'Agregar a mis favoritos'; // i18n-ignorar: texto nuevo, sin traducir
  }

  get hayFavoritos(): boolean {
    return this.reports.some((r) => r.esFavorito);
  }

  /** La estrella: marca o quita mi favorito. Cambia en pantalla al instante y se deshace si el servidor falla. */
  alternarFavorito(r: SavedReport, ev: Event): void {
    ev.stopPropagation();
    if (!r.id) return;
    const nuevo = !r.esFavorito;
    r.esFavorito = nuevo;
    this.reportsService
      .setFavorito(r.id, nuevo)
      .pipe(takeUntil(this.destroy$), catchError(() => of(null)))
      .subscribe((res) => {
        if (!res) r.esFavorito = !nuevo;
      });
  }

  private usuarioCorreo(): string {
    try { return JSON.parse(localStorage.getItem('user') || '{}')?.email || ''; } catch { return ''; }
  }

  abrirRecorrido(): void {
    this.recorridoAbierto = true;
  }

  cerrarRecorrido(): void {
    this.recorridoAbierto = false;
    try { localStorage.setItem(claveRecorrido(this.usuarioCorreo()), '1'); } catch { /* sin almacenamiento: se vuelve a ofrecer */ }
  }

  ngOnInit(): void {
    try {
      if (!localStorage.getItem(claveRecorrido(this.usuarioCorreo()))) this.recorridoAbierto = true;
    } catch { /* nada */ }
    // Ronda 2 de 1343: la persona que lo pidió entra directo al tablero (una vez por sesión, para poder volver aquí).
    try {
      if (!sessionStorage.getItem('rep-tablero-abierto')) {
        this.reportsService.getPreferencias().pipe(takeUntil(this.destroy$), catchError(() => of(null))).subscribe((pref) => {
          if (pref && pref.abrirTablero) { sessionStorage.setItem('rep-tablero-abierto', '1'); this.router.navigate(['/dashboards/tablero']); }
        });
      }
    } catch { /* sin sessionStorage: no se abre solo */ }
    this.reportsService.getPaquete().pipe(takeUntil(this.destroy$)).subscribe((r) => {
      this.paquete = r && r.paquete && PAQUETES[r.paquete as TipoNegocio] ? (r.paquete as TipoNegocio) : null;
    });
    this.reportsService
      .getSources()
      .pipe(takeUntil(this.destroy$), catchError(() => of(null)))
      .subscribe((fuentes) => {
        this.fuentesDisponibles = fuentes ? new Set(fuentes.map((f) => f.id)) : null;
      });
    this.reportsService
      .list()
      .pipe(
        takeUntil(this.destroy$),
        catchError((err) => {
          this.loadError = err?.error?.message || 'dashboard.home.loadError';
          return of([] as SavedReport[]);
        }),
      )
      .subscribe((reports) => {
        this.reports = reports || [];
        this.loading = false;
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  selectReport(r: SavedReport): void {
    // Toggle off if same card clicked again
    if (this.selected?.id === r.id) {
      this.closePreview();
      return;
    }

    this.selected = r;
    this.result = null;
    this.previewError = null;
    const src = findSource(r.source);
    this.selectedSource = src || null;
    const activeTypes = r.viz?.activeTypes?.length ? r.viz.activeTypes : [r.viz?.type || 'table'];
    this.activeVizTypes = new Set<VizType>(activeTypes);

    this.previewRunning = true;
    this.reportsService
      .runQuery({ ...r.spec, etiquetasNegocio: true })
      .pipe(
        takeUntil(this.destroy$),
        catchError((err) => {
          this.previewError = err?.error?.error || err?.message || 'dashboard.home.runError';
          return of(null);
        }),
        finalize(() => (this.previewRunning = false)),
      )
      .subscribe((res) => {
        this.result = res;
        // Scroll preview into view after render
        setTimeout(() => this.previewPanel?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      });
  }

  closePreview(): void {
    this.selected = null;
    this.result = null;
    this.previewError = null;
    this.activeVizTypes = new Set();
  }

  editSelected(): void {
    if (this.selected?.id) {
      this.router.navigate(['/dashboards/builder', this.selected.id]);
    }
  }

  newReport(): void {
    this.router.navigate(['/dashboards/builder']);
  }

  openPorRevisar(): void {
    this.router.navigate(['/dashboards/por-revisar']);
  }

  /** Solo quien ya ve costos y márgenes (ticket 1342). */
  puedeVerRentabilidad = puedeVerRentabilidad(this.rolActual());
  /** Solo administración configura los envíos y las alertas (el servidor lo vuelve a exigir). */
  puedeConfigurarEnvios = /administrador|super|gerente|gerencia|direcci[oó]n/i.test(this.rolActual());

  openRentabilidad(): void {
    this.router.navigate(['/dashboards/rentabilidad']);
  }

  openEnvios(): void {
    this.router.navigate(['/dashboards/envios']);
  }

  openTablero(): void {
    this.router.navigate(['/dashboards/tablero']);
  }

  openCuadre(): void {
    this.router.navigate(['/dashboards/cuadre']);
  }

  openClassic(): void {
    this.router.navigate(['/dashboards/classic']);
  }

  trackById(_: number, r: SavedReport): string {
    return r.id || r.name;
  }
}
