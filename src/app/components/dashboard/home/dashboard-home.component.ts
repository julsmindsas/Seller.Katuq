import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { findSource } from '../model/source-catalog';
import { TranslateService } from '@ngx-translate/core';
import { traducirCatalogo } from '../model/catalog-i18n';
import { ReportResult, SavedReport, SourceDef, VizType } from '../model/report-spec.interfaces';
import { REPORT_PRESETS, ReportPreset } from './preset-reports';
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
    this.router.navigate(['/dashboards/builder'], {
      queryParams: { preset: preset.id },
    });
  }

  ngOnInit(): void {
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
      .runQuery(r.spec)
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

  openClassic(): void {
    this.router.navigate(['/dashboards/classic']);
  }

  trackById(_: number, r: SavedReport): string {
    return r.id || r.name;
  }
}
