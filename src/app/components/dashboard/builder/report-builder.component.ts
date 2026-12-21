import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { VizTableComponent } from '../../../shared/report-viz/viz-table.component';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { Subject, Subscription, interval, of } from 'rxjs';
import { catchError, finalize, map, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { TranslateService } from '@ngx-translate/core';
import { traducirCatalogo } from '../model/catalog-i18n';
import { CorteConsulta, leerCorteConsulta, segundosDesde } from '../model/consulta-corte';
import { ExtensionDeExporte, nombreDeArchivo } from '../model/nombre-archivo';
import { agregarHojaDeDatos, ARGB_ACENTO, ARGB_ACENTO_SUAVE, camposSumables } from '../model/excel-reporte';
import { SecurityService } from '../../../shared/services/security/security.service';
import { OpcionTop, TOP_BARRAS_POR_OMISION } from '../../../shared/report-viz/top-con-otros';
import { HoraDatosMemo, PartesHoraDatos } from '../model/hora-datos';
import { aplicarFechas, BaseDeFecha, quitarFiltrosDeFecha } from '../model/spec-periodo';
import { AvisoPesada, avisoDeConsultaPesada, necesitaEstimar } from '../model/consulta-pesada';
import { CacheResultados, claveDeConsulta } from '../model/cache-resultado';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { SOURCE_CATALOG, findDimension, findMeasure, findSource } from '../model/source-catalog';
import {
  applyCalculatedMeasures,
  availableCalcRefs,
  validateCalcExpression,
} from '../model/calc-engine';
import {
  CalculatedMeasureDef,
  DimensionDef,
  DimensionRef,
  FilterClause,
  MeasureAgg,
  MeasureDef,
  MeasureRef,
  ReportColumn,
  ReportResult,
  ReportSpec,
  SavedReport,
  SourceDef,
  VizType,
  DateGranularity,
} from '../model/report-spec.interfaces';
import { aggLabel, granularityLabel, vizLabel } from '../model/report-labels';
import { calcularKpis, textoDeVariacion } from '../../../shared/report-viz/kpi-calculo';
import { avisoFilasGrandes, cargarLogo, componerImagenDeMarca, ajustarLogo, LogoParaExporte, pieDeExporte, resumenEnPalabras, textoDePeriodoParaExporte } from '../model/exporte-marca';
import { NOMBRE_POR_OMISION, faltaNombre, nombreAutomatico } from '../model/nombre-automatico';
import {
  MODOS_COMPARACION,
  ModoComparacion,
  PRESETS_PERIODO,
  PresetPeriodo,
  esDia,
  periodoDeComparacion,
  periodoDePreset,
} from '../model/periodos';

/** Claves de traducción de las fechas rápidas y de la comparación (ticket 1347, D-551 6.3). */
const CLAVE_PERIODO: Record<PresetPeriodo, string> = {
  hoy: 'dashboard.builder.periodToday',
  ayer: 'dashboard.builder.periodYesterday',
  semana: 'dashboard.builder.periodWeek',
  mes: 'dashboard.builder.periodMonth',
  mes_anterior: 'dashboard.builder.periodLastMonth',
  ultimos_30: 'dashboard.builder.periodLast30',
  anio: 'dashboard.builder.periodYear',
  personalizado: 'dashboard.builder.periodCustom',
};
const CLAVE_COMPARACION: Record<ModoComparacion, string> = {
  ninguna: 'dashboard.builder.compareNone',
  periodo_anterior: 'dashboard.builder.comparePrevPeriod',
  anio_pasado: 'dashboard.builder.comparePrevYear',
};

interface FieldRef {
  id: string;
  label: string;
  type: 'dimension' | 'measure';
  dataType: string;
  agg?: MeasureAgg;
  granularity?: DateGranularity;
  group?: string;
}


@Component({
  selector: 'app-report-builder',
  templateUrl: './report-builder.component.html',
  styleUrls: ['./report-builder.component.scss'],
})
export class ReportBuilderComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  catalog: SourceDef[] = SOURCE_CATALOG;
  source: SourceDef | null = null;
  reportName = NOMBRE_POR_OMISION;
  reportId: string | null = null;

  rows: FieldRef[] = [];
  cols: FieldRef[] = [];
  values: FieldRef[] = [];
  filters: FilterClause[] = [];
  calculated: CalculatedMeasureDef[] = [];

  vizType: VizType = 'table';
  vizOptions: VizType[] = ['table', 'pivot', 'bar', 'line', 'pie', 'kpi'];
  activeVizTypes: Set<VizType> = new Set(['table']);
  /** D-551 7.2: barras de mayor a menor con las 10 mayores y «Otros» (cambiable a 20 o a todas). */
  topBarras: OpcionTop = TOP_BARRAS_POR_OMISION;

  // Solo para mostrar en español; los valores guardados siguen en inglés.
  readonly vizLabel = vizLabel;
  readonly aggLabel = aggLabel;
  readonly granularityLabel = granularityLabel;

  // Filtro global de fecha
  dateFrom: string = '';
  dateTo: string = '';
  /** Fecha que manda en pedidos (ticket 1346): la de entrega (por omisión) o la de creación. */
  baseFecha: BaseDeFecha = 'entrega';
  /**
   * Fecha rápida elegida (ticket 1347). Solo llena `dateFrom`/`dateTo` con `periodoDePreset`; no se
   * guarda en el reporte ni cambia la consulta. Si la persona toca las fechas a mano vuelve a «Personalizado».
   */
  periodoRapido: PresetPeriodo = 'personalizado';
  readonly periodosRapidos = PRESETS_PERIODO.map((p) => ({ id: p.id, clave: CLAVE_PERIODO[p.id] }));
  readonly modosComparacion = MODOS_COMPARACION.map((m) => ({ id: m.id, clave: CLAVE_COMPARACION[m.id] }));

  // Permisos del reporte
  isPublic: boolean = false;
  visibleToUsers: string[] = [];
  visibleToRoles: string[] = [];

  // Límite de filas configurable (HARD_LIMIT backend = 10000)
  rowsLimit: number = 1000;

  // Comparativo de periodos (Harmony Lens punto 5; desde el ticket 1347, período anterior o año pasado)
  compareMode: ModoComparacion = 'ninguna';

  // Rol y email del usuario logueado — usado para mostrar banner de
  // "solo verás tus ventas" cuando rol es Vendedor (Harmony Lens punto 5).
  // El filtro real se aplica server-side en firestore.engine.runQuery().
  userRole: string = '';
  userEmail: string = '';
  get isSeller(): boolean {
    return /vendedor|asesor|seller|ventas/i.test(this.userRole || '');
  }
  get sourceHasSellerField(): boolean {
    return !!(this.source && (this.source as any).sellerField);
  }

  result: ReportResult | null = null;
  running = false;
  saving = false;
  exporting = false;
  /** Período con el que se ejecutó el resultado en pantalla (nombre de los exportes, ticket 1345). */
  private periodoDelResultado: { desde: string; hasta: string } | null = null;
  /** Medidas (id y agregación) con las que se ejecutó el resultado: deciden qué columnas se suman en el Excel. */
  private medidasDelResultado: MeasureRef[] = [];
  publishing = false;
  errorMsg: string | null = null;
  /** D-551 6.8 (ticket 1348): la consulta pasó el tope de 30 s y el backend respondió 408. */
  corte: CorteConsulta | null = null;
  /** Segundos que lleva la consulta en curso (se muestran mientras calcula). */
  segundosCorriendo = 0;
  /** Corta la consulta en curso: al cancelar, el navegador cierra la conexión y el backend deja de leer. */
  private cancelar$ = new Subject<void>();
  private reloj: Subscription | null = null;

  private readonly horaMemo = new HoraDatosMemo();

  /** Ticket 1348: el servidor dice que la consulta es pesada; se pregunta antes de correrla. */
  avisoPesada: AvisoPesada | null = null;
  estimando = false;
  /** Hora (ms) del resultado que se muestra desde la memoria del navegador; null si se acaba de calcular. */
  resultadoGuardadoMs: number | null = null;
  private readonly cache = new CacheResultados(typeof sessionStorage !== 'undefined' ? sessionStorage : null);

  /**
   * D-551 D8 (ticket 1346): «Datos de las…» del resultado en pantalla, en hora de Colombia; null si el
   * backend no mandó `calculadoAt`. Aquí no lleva «Actualizar»: el botón «Ejecutar» ya vuelve a calcular.
   */
  get horaDatos(): PartesHoraDatos | null {
    return this.horaMemo.de(this.result?.meta?.calculadoAt, this.translate.currentLang);
  }

  /** Contenedor de la visualización (table + chart + kpi). Capturable a imagen/PDF. */
  @ViewChild('vizContainer', { read: ElementRef }) vizContainer?: ElementRef<HTMLElement>;
  @ViewChild(VizTableComponent) vizTableRef?: VizTableComponent;

  /**
   * Filas a exportar (PDF/Excel/PNG): si la tabla tiene filtros aplicados,
   * devuelve `filteredRows` para que el export respete el subset visible.
   * Si no hay tabla activa o sin filtros, devuelve `result.rows` (todas).
   * Request Harmony Lens: "Cuando filtro por vendedor el PDF debe sacar solo ese vendedor".
   */
  private getRowsForExport(): Record<string, unknown>[] {
    const allRows = this.result?.rows || [];
    const hasTable = this.activeVizTypes.has('table');
    if (!hasTable || !this.vizTableRef?.hasActiveFilters()) return allRows;
    return this.vizTableRef.filteredRows;
  }

  /**
   * Descripción legible de filtros activos para el header del PDF.
   * Ej: "vendedor=Juan, estado=Pagado".
   */
  private getActiveFiltersLabel(): string {
    if (!this.vizTableRef?.hasActiveFilters()) return '';
    const parts: string[] = [];
    const state = this.vizTableRef.filterState || {};
    const cols = this.result?.columns || [];
    for (const col of cols) {
      const f = state[col.field];
      if (!f) continue;
      if (f.text) parts.push(`${col.label}~"${f.text}"`);
      else if (f.selected) parts.push(`${col.label}=${f.selected}`);
      else if (f.min != null || f.max != null) parts.push(`${col.label} ${f.min ?? ''}..${f.max ?? ''}`);
      else if (f.from || f.to) parts.push(`${col.label} ${f.from ?? ''}→${f.to ?? ''}`);
    }
    return parts.join(' · ');
  }

  readonly fieldDropIds = ['rows-zone', 'cols-zone', 'values-zone', 'palette', 'palette-m'];

  // Listas computadas para el CDK drag — se recalculan al cambiar de source
  dimFields: FieldRef[] = [];
  measFields: FieldRef[] = [];

  constructor(
    private reportsService: ReportsService,
    private route: ActivatedRoute,
    private router: Router,
    private translate: TranslateService,
    private security: SecurityService,
  ) {}

  ngOnInit(): void {
    // Leer rol y email del user logueado para mostrar banner cuando es Vendedor
    // (filtro real se aplica server-side, esto es solo informativo).
    try {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const u = JSON.parse(userStr);
        this.userRole = u?.rol || u?.role || '';
        this.userEmail = u?.email || '';
      }
    } catch { /* ignore */ }

    // Cargar lista de sources visibles desde el backend (filtra por integraciones
    // activas de la empresa). El backend retorna IDs que aplica como whitelist
    // sobre el catálogo hardcoded. Si la llamada falla, dejamos el catálogo completo.
    this.reportsService.getSources()
      .pipe(catchError(() => of(null)), takeUntil(this.destroy$))
      .subscribe((backendSources) => {
        if (backendSources && Array.isArray(backendSources) && backendSources.length > 0) {
          const allowedIds = new Set(backendSources.map((s) => s.id));
          this.catalog = SOURCE_CATALOG.filter((s) => allowedIds.has(s.id));
        }
        if (this.catalog.length === 0) this.catalog = SOURCE_CATALOG;
        if (!this.source) this.selectSource(this.catalog[0]);
      });

    this.selectSource(this.catalog[0]);
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadReport(id);
    } else {
      // Cargar preset desde query param ?preset=top20-productos-unidades
      const presetId = this.route.snapshot.queryParamMap.get('preset');
      if (presetId) this.loadPreset(presetId);
    }
  }

  /**
   * Carga un preset (plantilla pre-armada) en el builder. No guarda — solo
   * llena el estado para que el usuario lo edite y opcionalmente guarde.
   * Request Harmony Lens punto 6.
   */
  async loadPreset(presetId: string, ejecutar = true): Promise<void> {
    const mod = await import('../home/preset-reports');
    const preset = mod.findPreset(presetId);
    if (!preset) return;
    const src = this.catalog.find((s) => s.id === preset.spec.source);
    if (!src) return;
    this.selectSource(src);
    // Resolver dimensions, measures y filters del spec del preset
    this.rows = (preset.spec.rows || [])
      .map((r) => {
        const dim = src.dimensions.find((d) => d.id === r.id);
        return dim ? { ...this.asFieldFromDim(dim), granularity: r.granularity } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    this.cols = (preset.spec.cols || [])
      .map((c) => {
        const dim = src.dimensions.find((d) => d.id === c.id);
        return dim ? { ...this.asFieldFromDim(dim), granularity: c.granularity } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    this.values = (preset.spec.values || [])
      .map((v) => {
        const meas = src.measures.find((m) => m.id === v.id);
        return meas ? { ...this.asFieldFromMeasure(meas), agg: v.agg } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    this.filters = [...(preset.spec.filters || [])];
    this.calculated = Array.isArray(preset.spec.calculated) ? [...preset.spec.calculated] : [];
    this.rowsLimit = preset.spec.limit || 1000;
    this.activeVizTypes = new Set(preset.viz.activeTypes || [preset.viz.type]);
    this.vizType = preset.viz.type;
    // Ticket 1347: la plantilla responde sola. Con su período y ejecutada, la persona ve el resultado sin armar nada.
    if (preset.periodo) this.alElegirPeriodo(preset.periodo);
    if (ejecutar) this.run();
  }

  /** «Probar un ejemplo» del estado vacío: carga y ejecuta una plantilla de ventas. */
  probarEjemplo(): void {
    this.loadPreset('ventas-por-mes');
  }

  ngOnDestroy(): void {
    this.detenerReloj();
    this.destroy$.next();
    this.destroy$.complete();
  }

  selectSource(s: SourceDef): void {
    if (this.source?.id === s.id) {
      return;
    }
    this.source = s;
    this.rows = [];
    this.cols = [];
    this.values = [];
    this.filters = [];
    this.calculated = [];
    this.result = null;
    this.dimFields = s.dimensions.map(d => this.asFieldFromDim(d));
    this.measFields = s.measures.map(m => this.asFieldFromMeasure(m));
  }

  selectSourceById(id: string): void {
    const found = this.catalog.find((s) => s.id === id);
    if (found) {
      this.selectSource(found);
    }
  }

  asFieldFromDim(d: DimensionDef): FieldRef {
    return {
      id: d.id,
      label: d.label,
      type: 'dimension',
      dataType: d.type,
      granularity: d.type === 'date' ? d.granularities?.[0] || 'day' : undefined,
      group: d.group,
    };
  }

  asFieldFromMeasure(m: MeasureDef): FieldRef {
    return {
      id: m.id,
      label: m.label,
      type: 'measure',
      dataType: 'number',
      agg: m.aggs[0],
      group: m.group,
    };
  }

  addToZone(zone: 'rows' | 'cols' | 'values', field: FieldRef): void {
    const target = this[zone];
    if (target.find((f) => f.id === field.id && f.agg === field.agg)) {
      return;
    }
    target.push({ ...field });
  }

  removeFromZone(zone: 'rows' | 'cols' | 'values', idx: number): void {
    this[zone].splice(idx, 1);
  }

  drop(event: CdkDragDrop<FieldRef[]>, zone: 'rows' | 'cols' | 'values' | 'palette'): void {
    if (zone === 'palette') {
      return;
    }
    const arr = this[zone];
    if (event.previousContainer === event.container) {
      moveItemInArray(arr, event.previousIndex, event.currentIndex);
      return;
    }
    const item = event.previousContainer.data?.[event.previousIndex] as FieldRef;
    if (!item) {
      return;
    }
    if (zone === 'values' && item.type !== 'measure') {
      return;
    }
    if ((zone === 'rows' || zone === 'cols') && item.type !== 'dimension') {
      return;
    }
    this.addToZone(zone, item);
  }

  toggleViz(v: VizType): void {
    if (this.activeVizTypes.has(v)) {
      if (this.activeVizTypes.size > 1) {
        this.activeVizTypes.delete(v);
        if (this.vizType === v) {
          this.vizType = this.activeVizTypes.values().next().value;
        }
      }
    } else {
      this.activeVizTypes.add(v);
    }
    this.vizType = v;
  }

  changeAgg(field: FieldRef, agg: MeasureAgg): void {
    field.agg = agg;
  }

  changeGranularity(field: FieldRef, granularity: DateGranularity): void {
    field.granularity = granularity;
  }

  availableAggs(field: FieldRef): MeasureAgg[] {
    if (!this.source) {
      return [];
    }
    return findMeasure(this.source.id, field.id)?.aggs || ['sum'];
  }

  availableGranularities(field: FieldRef): DateGranularity[] {
    if (!this.source) {
      return [];
    }
    return findDimension(this.source.id, field.id)?.granularities || ['day'];
  }

  /** Duración del cálculo en segundos, con coma decimal (ej: "1,3"). */
  secondsText(durationMs: number): string {
    const seconds = (Number(durationMs) || 0) / 1000;
    return seconds.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  cat(texto: string | undefined | null): string {
    return traducirCatalogo(this.translate, texto);
  }

  buildSpec(): ReportSpec | null {
    if (!this.source) {
      return null;
    }
    if (this.values.length === 0 && !this.activeVizTypes.has('table')) {
      this.errorMsg = 'dashboard.builder.needValue';
      return null;
    }

    // Fechas: pedidos manda `periodo` en días de Colombia (ticket 1348); las demás fuentes, el filtro de siempre.
    const fechas = aplicarFechas(this.filters, this.source, this.dateFrom, this.dateTo, this.baseFecha);
    const allFilters: FilterClause[] = fechas.filters;

    const hasKpi = this.activeVizTypes.has('kpi');
    return {
      source: this.source.id,
      rows: this.rows.map<DimensionRef>((r) => ({ id: r.id, granularity: r.granularity })),
      cols: this.cols.map<DimensionRef>((c) => ({ id: c.id, granularity: c.granularity })),
      values: this.values.map<MeasureRef>((v) => ({ id: v.id, agg: v.agg || 'sum' })),
      filters: allFilters,
      periodo: fechas.periodo,
      etiquetasNegocio: true,
      limit: hasKpi && this.activeVizTypes.size === 1 ? 1 : this.rowsLimit,
      calculated: this.calculated.length > 0 ? [...this.calculated] : undefined,
    };
  }

  /**
   * Ajusta el límite de filas (entre 100 y 10.000). Clampa para evitar
   * sobrepasar el HARD_LIMIT del backend (firestore.engine.spec-validator).
   */
  onLimitChange(value: number | string): void {
    const n = Math.max(100, Math.min(10000, Number(value) || 1000));
    this.rowsLimit = n;
  }

  /**
   * Fechas rápidas (ticket 1347): llena «Desde» y «Hasta» con el período del preset en hora de Colombia.
   * «Personalizado» deja las fechas como están. La consulta sigue saliendo de `dateFrom`/`dateTo`.
   */
  alElegirPeriodo(preset: PresetPeriodo): void {
    this.periodoRapido = preset;
    if (preset === 'personalizado') return;
    const periodo = periodoDePreset(preset);
    if (!periodo) return;
    this.dateFrom = periodo.desde;
    this.dateTo = periodo.hasta;
  }

  /** La persona cambió una fecha a mano: ya no es una fecha rápida. */
  alCambiarFechaAMano(): void {
    this.periodoRapido = 'personalizado';
  }

  /**
   * «Ejecutar». `forzar` salta la memoria del navegador («Actualizar»); `sinAviso` salta la pregunta de
   * consulta pesada («Seguir sin filtro»). Sin ninguno: si el mismo reporte se calculó hace poco, se muestra
   * al instante con su hora; si es pesado (pedidos sin período o de más de 90 días), se avisa antes.
   */
  run(forzar = false, sinAviso = false): void {
    this.errorMsg = null;
    this.corte = null;
    this.avisoPesada = null;
    const spec = this.buildSpec();
    if (!spec) {
      return;
    }
    const clave = claveDeConsulta({ spec, comparar: this.compareMode, base: this.baseFecha }, this.quienConsulta());
    if (!forzar) {
      const guardado = this.cache.leer<ReportResult>(clave);
      if (guardado) {
        this.cancelar$.next();
        this.periodoDelResultado = { desde: this.dateFrom, hasta: this.dateTo };
        this.medidasDelResultado = spec.values || [];
        this.resultadoGuardadoMs = guardado.guardadoMs;
        this.result = guardado.resultado;
        return;
      }
    }
    if (!sinAviso && necesitaEstimar(spec)) {
      this.estimando = true;
      this.cancelar$.next();
      this.reportsService
        .estimar(spec)
        .pipe(takeUntil(this.cancelar$), takeUntil(this.destroy$), catchError(() => of(null)), finalize(() => (this.estimando = false)))
        .subscribe((est) => {
          this.avisoPesada = avisoDeConsultaPesada(est);
          if (!this.avisoPesada) this.ejecutar(spec, clave);
        });
      return;
    }
    this.ejecutar(spec, clave);
  }

  /** «Filtrar por este mes»: aplica el período que sugirió el servidor y corre el reporte. */
  filtrarPorSugerencia(): void {
    const a = this.avisoPesada;
    if (!a) return;
    this.dateFrom = a.desde;
    this.dateTo = a.hasta;
    this.baseFecha = a.base;
    this.periodoRapido = 'mes';
    this.run(false, true);
  }

  /** «Seguir sin filtro»: corre el reporte tal como está. */
  seguirSinFiltro(): void {
    this.run(true, true);
  }

  /** «Actualizar»: vuelve a calcular aunque haya un resultado guardado en el navegador. */
  actualizar(): void {
    this.run(true);
  }

  private quienConsulta(): string {
    return `${this.userEmail}|${this.security?.getCompanyInformationLogged?.()?.nombreComercio || ''}`;
  }

  private ejecutar(spec: ReportSpec, clave: string): void {
    // Una consulta nueva corta la anterior (y su comparativo), para que no llegue tarde y pise esta.
    this.cancelar$.next();
    this.running = true;
    this.resultadoGuardadoMs = null;
    this.iniciarReloj();
    this.periodoDelResultado = { desde: this.dateFrom, hasta: this.dateTo };
    this.medidasDelResultado = spec.values || [];
    this.reportsService
      .runQuery(spec)
      .pipe(
        takeUntil(this.cancelar$),
        takeUntil(this.destroy$),
        catchError((err) => {
          // D-551 6.8: el tope de 30 s llega como 408 con un mensaje y sugerencias; se muestran tal cual.
          this.corte = leerCorteConsulta(err);
          if (!this.corte) {
            this.errorMsg = err?.error?.error || err?.error?.message || err?.message || 'dashboard.common.queryError';
          }
          return of(null);
        }),
        finalize(() => {
          this.running = false;
          this.detenerReloj();
        })
      )
      .subscribe((res) => {
        this.result = res;
        // Aplicar medidas calculadas sobre las filas agregadas que vienen del backend.
        // Mutamos result.rows/columns in-place; el pivot y los charts las consumen
        // automáticamente porque van marcadas con axis='measure'.
        if (res && this.calculated.length > 0) {
          this.applyCalculatedMeasures();
        }
        // Si el usuario activó comparativo, ejecutar run adicional con periodo anterior
        // y mergear columnas. Request Harmony Lens punto 5.
        if (res && this.compareMode !== 'ninguna') {
          this.runComparePeriod(spec, clave);
        } else if (res) {
          this.cache.guardar(clave, this.result);
        }
      });
  }

  /**
   * D-551 6.8 (ticket 1348): «Cancelar» mientras calcula. Suelta la petición (el navegador cierra la
   * conexión y el backend deja de leer) y deja en pantalla el resultado anterior, sin tocarlo.
   */
  cancelarConsulta(): void {
    this.cancelar$.next();
  }

  private iniciarReloj(): void {
    this.detenerReloj();
    const inicio = Date.now();
    this.segundosCorriendo = 0;
    this.reloj = interval(1000).subscribe(() => (this.segundosCorriendo = segundosDesde(inicio, Date.now())));
  }

  private detenerReloj(): void {
    this.reloj?.unsubscribe();
    this.reloj = null;
  }

  // ─── Medidas calculadas ─────────────────────────────────────────────
  // Aritmética (+ - * /) sobre refs `[Label (agg)]`. El backend no las conoce;
  // el FE las computa sobre los resultados ya agregados. Ver calc-engine.ts.

  private applyCalculatedMeasures(): void {
    if (!this.result) return;
    applyCalculatedMeasures(this.result, this.calculated);
    // Forzar redibujo (Angular detecta nueva referencia)
    this.result = { ...this.result, columns: [...this.result.columns], rows: [...this.result.rows] };
  }

  /**
   * Abre el modal para crear o editar una calc. Si `existing` está presente,
   * edita; si no, crea una nueva.
   */
  openCalcModal(existing?: CalculatedMeasureDef): void {
    if (this.values.length === 0 && !existing) {
      Swal.fire(this.translate.instant('dashboard.common.attention'), 'Agrega al menos un dato en «Qué medir» antes de crear una fórmula.', 'warning'); // i18n-ignorar: texto nuevo de la rama principal, sin traducir (pendiente en el ticket de Traducción)
      return;
    }
    const isEdit = !!existing;
    const refs = availableCalcRefs(this.values, this.calculated, existing?.id);
    const refButtons = refs.length === 0
      ? `<p style="font-size:12px;color:#9ca3af;font-style:italic;">${this.translate.instant('dashboard.builder.calc.noMeasures')}</p>`
      : refs.map((r) => `
          <button type="button" class="calc-ref-btn" data-label="${this.escapeHtml(r.label)}"
            style="margin:3px;padding:4px 10px;background:${r.kind === 'calc' ? '#fef3c7' : '#dbeafe'};
                   color:${r.kind === 'calc' ? '#92400e' : '#1e40af'};border:1px solid ${r.kind === 'calc' ? '#fbbf24' : '#93c5fd'};
                   border-radius:4px;font-size:11px;cursor:pointer;">
            ${r.kind === 'calc' ? '<i class="fa fa-calculator" style="margin-right:4px;"></i>' : ''}[${this.escapeHtml(r.label)}]
          </button>
        `).join('');

    const html = `
      <div style="text-align:left;font-size:13px;">
        <label style="display:block;font-weight:600;margin-bottom:4px;">Nombre de la fórmula</label>
        <input id="calc-label" type="text" value="${this.escapeHtml(existing?.label || '')}"
          placeholder="${this.translate.instant('dashboard.builder.calc.namePlaceholder')}"
          style="width:100%;padding:7px 9px;border:1px solid #d1d5db;border-radius:4px;margin-bottom:12px;font-size:13px;" />

        <label style="display:block;font-weight:600;margin-bottom:4px;">${this.translate.instant('dashboard.builder.calc.expression')}</label>
        <textarea id="calc-expr" rows="3"
          placeholder="${this.translate.instant('dashboard.builder.calc.expressionPlaceholder')}"
          style="width:100%;padding:7px 9px;border:1px solid #d1d5db;border-radius:4px;font-family:monospace;font-size:12px;margin-bottom:6px;">${this.escapeHtml(existing?.expression || '')}</textarea>

        <p style="font-size:11px;color:#6b7280;margin:0 0 6px;">
          ${this.translate.instant('dashboard.builder.calc.operatorsHelp')}
        </p>
        <div id="calc-refs" style="margin-bottom:10px;max-height:120px;overflow-y:auto;">${refButtons}</div>

        <p style="font-size:11px;color:#6b7280;margin:0 0 6px;">
          ${this.translate.instant('dashboard.builder.calc.functionsHelp')}
        </p>
        <div id="calc-fns" style="margin-bottom:12px;">
          <button type="button" class="calc-fn-btn" data-template="total([])"
            style="margin:3px;padding:4px 10px;background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:4px;font-size:11px;cursor:pointer;font-family:monospace;"
            title="${this.translate.instant('dashboard.builder.calc.fnTotal')}">total([])</button>
          <button type="button" class="calc-fn-btn" data-template="pct_of_total([])"
            style="margin:3px;padding:4px 10px;background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:4px;font-size:11px;cursor:pointer;font-family:monospace;"
            title="${this.translate.instant('dashboard.builder.calc.fnPct')}">pct_of_total([])</button>
          <button type="button" class="calc-fn-btn" data-template="running_total([])"
            style="margin:3px;padding:4px 10px;background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:4px;font-size:11px;cursor:pointer;font-family:monospace;"
            title="${this.translate.instant('dashboard.builder.calc.fnRunning')}">running_total([])</button>
          <button type="button" class="calc-fn-btn" data-template="rank([])"
            style="margin:3px;padding:4px 10px;background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:4px;font-size:11px;cursor:pointer;font-family:monospace;"
            title="${this.translate.instant('dashboard.builder.calc.fnRank')}">rank([])</button>
        </div>

        <label style="display:block;font-weight:600;margin-bottom:4px;">${this.translate.instant('dashboard.builder.calc.format')}</label>
        <select id="calc-format" style="width:100%;padding:7px 9px;border:1px solid #d1d5db;border-radius:4px;font-size:13px;">
          <option value="number" ${existing?.format === 'number' || !existing?.format ? 'selected' : ''}>${this.translate.instant('dashboard.builder.calc.formatNumber')}</option>
          <option value="currency" ${existing?.format === 'currency' ? 'selected' : ''}>${this.translate.instant('dashboard.builder.calc.formatCurrency')}</option>
          <option value="percent" ${existing?.format === 'percent' ? 'selected' : ''}>${this.translate.instant('dashboard.builder.calc.formatPercent')}</option>
        </select>
      </div>
    `;
    Swal.fire({
      title: isEdit ? 'Editar fórmula' : 'Nueva fórmula', // i18n-ignorar: texto nuevo de la rama principal, sin traducir (pendiente en el ticket de Traducción)
      html,
      width: 560,
      showCancelButton: true,
      confirmButtonText: isEdit ? this.translate.instant('comun.guardar') : this.translate.instant('dashboard.builder.calc.create'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      focusConfirm: false,
      didOpen: () => {
        // Click en una ref → insertarla en el textarea en la posición del cursor
        const expr = document.getElementById('calc-expr') as HTMLTextAreaElement;
        const refsEl = document.getElementById('calc-refs');
        refsEl?.querySelectorAll<HTMLButtonElement>('.calc-ref-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const label = btn.getAttribute('data-label') || '';
            const insertion = `[${label}]`;
            const start = expr.selectionStart ?? expr.value.length;
            const end = expr.selectionEnd ?? expr.value.length;
            expr.value = expr.value.slice(0, start) + insertion + expr.value.slice(end);
            const newCursor = start + insertion.length;
            expr.focus();
            expr.setSelectionRange(newCursor, newCursor);
          });
        });
        // Botones de funciones agregadas: insertan plantilla y dejan el cursor dentro de `[]`
        document.querySelectorAll<HTMLButtonElement>('.calc-fn-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tmpl = btn.getAttribute('data-template') || '';
            const start = expr.selectionStart ?? expr.value.length;
            const end = expr.selectionEnd ?? expr.value.length;
            expr.value = expr.value.slice(0, start) + tmpl + expr.value.slice(end);
            // Posicionar cursor entre los corchetes `[]` de la plantilla
            const bracketPos = tmpl.indexOf('[');
            const cursorPos = start + bracketPos + 1;
            expr.focus();
            expr.setSelectionRange(cursorPos, cursorPos);
          });
        });
      },
      preConfirm: () => {
        const labelEl = document.getElementById('calc-label') as HTMLInputElement;
        const exprEl = document.getElementById('calc-expr') as HTMLTextAreaElement;
        const fmtEl = document.getElementById('calc-format') as HTMLSelectElement;
        const label = (labelEl?.value || '').trim();
        const expression = (exprEl?.value || '').trim();
        const format = (fmtEl?.value || 'number') as 'number' | 'currency' | 'percent';
        if (!label) { Swal.showValidationMessage(this.translate.instant('dashboard.builder.calc.missingName')); return false; }
        if (!expression) { Swal.showValidationMessage(this.translate.instant('dashboard.builder.calc.missingExpression')); return false; }
        const err = validateCalcExpression(expression);
        if (err) {
          Swal.showValidationMessage(this.translate.instant('dashboard.builder.calc.invalidExpression', { error: err }));
          return false;
        }
        return { label, expression, format };
      },
    }).then((result) => {
      if (!result.isConfirmed || !result.value) return;
      const { label, expression, format } = result.value as { label: string; expression: string; format: 'number' | 'currency' | 'percent' };
      if (isEdit && existing) {
        existing.label = label;
        existing.expression = expression;
        existing.format = format;
      } else {
        this.calculated.push({
          id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          label,
          expression,
          format,
        });
      }
      // Re-evaluar sobre el result actual si ya hay datos
      if (this.result) this.applyCalculatedMeasures();
    });
  }

  /** Quita una calc del array y re-evalúa los cálculos restantes. */
  removeCalc(id: string): void {
    const idx = this.calculated.findIndex((c) => c.id === id);
    if (idx === -1) return;
    this.calculated.splice(idx, 1);
    // applyCalculatedMeasures limpia calc_* previas antes de re-evaluar, así que
    // re-aplicar sobre el result actual basta — no hace falta volver a pegar al backend.
    if (this.result) this.applyCalculatedMeasures();
  }

  /** Helper para escape de HTML en el modal Swal. */
  private escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
  }

  /**
   * Ejecuta una query adicional con el rango de fechas del periodo anterior y
   * agrega las medidas como columnas paralelas al `result` actual.
   * El período sale de `periodoDeComparacion` (periodos.ts, la misma regla del backend):
   * - periodo_anterior: mes completo o mes en curso hasta hoy contra los mismos días del mes anterior;
   *   cualquier otro rango, contra los mismos días de largo justo antes.
   * - anio_pasado: los mismos días un año antes.
   * Sin date range definido, no hace nada.
   */
  private runComparePeriod(currentSpec: ReportSpec, clave?: string): void {
    if (!esDia(this.dateFrom) || !esDia(this.dateTo) || !this.source || !this.result) return;
    const dateField = this.source.dimensions.find((d) => d.type === 'date');
    if (!dateField) return;

    const periodo = periodoDeComparacion(this.compareMode, { desde: this.dateFrom, hasta: this.dateTo });
    if (!periodo) return;
    const prev = { from: periodo.desde, to: periodo.hasta, label: this.compareMode === 'anio_pasado' ? 'año_anterior' : 'período_anterior' };

    // Pedidos: el período anterior viaja como `periodo` con la misma fecha base; las demás fuentes, con filtros de fecha.
    const compareSpec: ReportSpec = currentSpec.periodo
      ? { ...currentSpec, periodo: { desde: prev.from, hasta: prev.to, base: currentSpec.periodo.base } }
      : {
          ...currentSpec,
          filters: (currentSpec.filters || []).filter((f) => f.field !== dateField.id).concat([
            { field: dateField.id, op: 'gte', value: prev.from + 'T00:00:00.000Z' },
            { field: dateField.id, op: 'lte', value: prev.to + 'T23:59:59.999Z' },
          ]),
        };

    this.reportsService
      .runQuery(compareSpec)
      .pipe(takeUntil(this.cancelar$), takeUntil(this.destroy$), catchError(() => of(null)))
      .subscribe((compareRes) => {
        if (!compareRes || !this.result) return;
        this.mergeCompareResult(compareRes, prev.label);
        if (clave) this.cache.guardar(clave, this.result);
      });
  }

  private mergeCompareResult(compareRes: ReportResult, label: string): void {
    if (!this.result) return;
    // Construir índice por clave de dimensiones (filas)
    const dimCols = this.result.columns.filter((c) => c.type === 'dimension');
    const measCols = this.result.columns.filter((c) => c.type === 'measure');
    const keyOf = (row: Record<string, unknown>) => dimCols.map((c) => String(row[c.field] ?? '')).join('|');
    const compareIndex = new Map<string, Record<string, unknown>>();
    for (const row of compareRes.rows) compareIndex.set(keyOf(row), row);

    // Agregar columnas paralelas <measure>_<label>
    const newCols = measCols.map((c) => ({
      ...c,
      field: c.field + '_' + label,
      // Solo el texto visible: la clave `field` conserva el guion bajo.
      label: c.label + ' (' + label.replace(/_/g, ' ') + ')',
    }));
    this.result.columns = [...this.result.columns, ...newCols];

    for (const row of this.result.rows) {
      const prevRow = compareIndex.get(keyOf(row));
      for (const c of measCols) {
        row[c.field + '_' + label] = prevRow ? prevRow[c.field] : null;
      }
    }
    // Forzar redibujo (Angular detecta nuevo objeto)
    this.result = { ...this.result, columns: [...this.result.columns], rows: [...this.result.rows] };
  }

  save(): void {
    if (!this.source) {
      return;
    }
    const spec = this.buildSpec();
    if (!spec) {
      return;
    }
    this.saving = true;
    this.conNombre(() => this.guardar(spec));
  }

  /**
   * Si la persona no le escribió nombre (vacío, o un reporte nuevo que sigue en «Nuevo reporte»), le pone
   * uno que lo describe («Total pedido por mes · 2026») sin repetir los de su lista; luego sigue. Solo
   * cambia el valor de `name`: lo que se manda al guardar tiene la misma forma de siempre.
   */
  private conNombre(siguiente: () => void): void {
    if (!faltaNombre(this.reportName, !this.reportId)) {
      siguiente();
      return;
    }
    this.reportsService
      .list()
      .pipe(takeUntil(this.destroy$), catchError(() => of([] as SavedReport[])))
      .subscribe((lista) => {
        const existentes = (lista || []).filter((r) => r.id !== this.reportId).map((r) => r.name);
        this.reportName = nombreAutomatico(
          {
            fuente: this.source?.label,
            medidas: this.values.map((v) => ({ label: v.label, agg: v.agg })),
            agrupacion: [...this.rows, ...this.cols].map((f) => ({
              label: f.label,
              granularity: f.dataType === 'date' ? f.granularity : undefined,
            })),
            desde: this.dateFrom,
            hasta: this.dateTo,
          },
          existentes
        );
        siguiente();
      });
  }

  private guardar(spec: ReportSpec): void {
    if (!this.source) {
      this.saving = false;
      return;
    }
    const userStr = localStorage.getItem('user');
    let ownerEmail = '';
    let ownerCompany = '';
    try {
      const u = userStr ? JSON.parse(userStr) : null;
      ownerEmail = u?.email || '';
      ownerCompany = u?.company || '';
    } catch {
      /* noop */
    }

    const report: SavedReport = {
      id: this.reportId || undefined,
      name: this.reportName,
      source: this.source.id,
      spec,
      viz: {
        type: this.vizType,
        activeTypes: [...this.activeVizTypes],
      },
      // Persistir el rango de fecha del filtro global para que al reabrir el
      // reporte los inputs se restauren con los mismos valores.
      dateFrom: this.dateFrom || undefined,
      dateTo: this.dateTo || undefined,
      ownerEmail,
      ownerCompany,
      isPublic: this.isPublic,
      visibleToUsers: this.visibleToUsers.length ? this.visibleToUsers : undefined,
      visibleToRoles: this.visibleToRoles.length ? this.visibleToRoles : undefined,
    };

    this.reportsService
      .save(report)
      .pipe(
        takeUntil(this.destroy$),
        catchError((err) => {
          Swal.fire(this.translate.instant('dashboard.common.errorTitle'), err?.error?.message || this.translate.instant('dashboard.builder.saveError'), 'error');
          return of(null);
        }),
        finalize(() => (this.saving = false))
      )
      .subscribe((saved) => {
        if (!saved) {
          return;
        }
        this.reportId = saved.id || this.reportId;
        Swal.fire({ icon: 'success', title: this.translate.instant('dashboard.builder.saved'), timer: 1500, showConfirmButton: false });
      });
  }

  /** Clave del texto que explica por qué no se puede exportar (ticket 1345); null si se puede. */
  get motivoSinExportar(): string | null {
    if (!this.result) return 'dashboard.common.exportNeedsRun';
    return this.result.rows?.length ? null : 'dashboard.common.exportNoData';
  }

  /**
   * «Ventas-por-producto_may-2026.xlsx»: el mismo nombre base para los tres exportes (D-551 7.10). Usa el
   * período con el que se ejecutó el resultado, no el que quedó en las fechas después de ejecutar.
   */
  private nombreArchivo(extension: ExtensionDeExporte): string {
    return nombreDeArchivo(this.reportName, this.periodoDelResultado, extension);
  }

  async exportExcel(): Promise<void> {
    if (!this.result || this.exporting) return;
    if (!(await this.confirmarExporteGrande('xlsx', this.getRowsForExport().length))) return;
    this.exporting = true;
    Swal.fire({ title: this.translate.instant('dashboard.common.generatingExcel'), allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
    try {
      const ExcelJS = await import('exceljs');
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Katuq';
      const cols = this.result.columns;

      // ── Hoja de datos ──────────────────────────────────────────
      // D-551 7.7: encabezado, acento de marca, filtros y fila de totales (helper compartido con la vista).
      // Respeta los filtros activos de la tabla (Harmony Lens: "PDF/Excel debe filtrar igual que pantalla").
      const logo = await this.logoDeLaEmpresa();
      agregarHojaDeDatos(wb, {
        logo,
        columnas: cols,
        filas: this.getRowsForExport(),
        encabezado: {
          empresa: this.security.getCompanyInformationLogged()?.nombreComercio,
          titulo: this.reportName,
          periodo: this.periodoDelResultado,
          filtros: this.getActiveFiltersLabel(),
        },
        sumables: camposSumables(cols, this.medidasDelResultado),
      });

      // ── Hoja única de gráficas ─────────────────────────────────
      const hasCharts = this.activeVizTypes.has('bar') || this.activeVizTypes.has('line') || this.activeVizTypes.has('pie');
      if (hasCharts && this.vizContainer) {
        const { default: html2canvas } = await import('html2canvas');
        await new Promise(r => setTimeout(r, 600));
        const el = this.vizContainer.nativeElement as HTMLElement;
        const chartHosts = Array.from(el.querySelectorAll<HTMLElement>('.chart-host'));

        const activeChartTypes = (['bar', 'line', 'pie'] as VizType[])
          .filter(t => this.activeVizTypes.has(t));
        const chartLabels: Record<string, string> = { bar: 'Barras', line: 'Linea', pie: 'Pastel' };

        const grafSheet = wb.addWorksheet('Gráficas');

        // Geometría fija de la hoja
        const COLS      = 14;   // columnas visibles
        const COL_W     = 10;   // ancho de columna (unidades Excel ≈ 70 px)
        const COL_W_PX  = 70;   // píxeles por columna (aproximado)
        const ROW_H_PT  = 18;   // altura de fila en puntos
        const ROW_H_PX  = Math.round(ROW_H_PT * 96 / 72); // ≈ 24 px por fila

        for (let c = 1; c <= COLS; c++) grafSheet.getColumn(c).width = COL_W;

        const IMG_W_PX = COLS * COL_W_PX; // ancho total de la imagen ≈ 980 px
        let rowCursor = 0; // fila actual en índice 0-based (para tl.row)

        for (let ci = 0; ci < Math.min(activeChartTypes.length, chartHosts.length); ci++) {
          const label   = chartLabels[activeChartTypes[ci]] ?? `Grafica ${ci + 1}`;
          const chartEl = chartHosts[ci];

          // — Fila de título
          const titleRow = grafSheet.getRow(rowCursor + 1); // exceljs es 1-indexed
          titleRow.height = ROW_H_PT + 4;
          const cell = titleRow.getCell(1);
          cell.value = label;
          cell.font  = { bold: true, size: 12, color: { argb: ARGB_ACENTO } };
          cell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_ACENTO_SUAVE } };
          // Merge el título en todo el ancho
          grafSheet.mergeCells(rowCursor + 1, 1, rowCursor + 1, COLS);
          rowCursor++;

          // — Capturar gráfica
          const canvas = await html2canvas(chartEl, {
            backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false,
          });
          const b64    = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
          const imgBuf = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
          const imgH   = Math.round(IMG_W_PX * (canvas.height / canvas.width));

          // — Insertar imagen en la hoja
          const imgId = wb.addImage({ buffer: imgBuf, extension: 'png' });
          grafSheet.addImage(imgId, {
            tl: { col: 0, row: rowCursor } as any,
            ext: { width: IMG_W_PX, height: imgH },
          });

          // — Definir alturas de las filas que cubre la imagen
          const imgRowSpan = Math.ceil(imgH / ROW_H_PX);
          for (let r = rowCursor + 1; r <= rowCursor + imgRowSpan; r++) {
            grafSheet.getRow(r).height = ROW_H_PT;
          }
          rowCursor += imgRowSpan;

          // — Fila de separación entre gráficas (excepto la última)
          if (ci < activeChartTypes.length - 1) {
            grafSheet.getRow(rowCursor + 1).height = ROW_H_PT;
            rowCursor += 2;
          }
        }
      }

      // ── Hoja pivot si está activa ──────────────────────────────
      if (this.activeVizTypes.has('pivot')) {
        const pvSheet = wb.addWorksheet('Tabla dinámica');
        pvSheet.addRow(cols.map(c => c.label));
        const pvHeader = pvSheet.getRow(1);
        pvHeader.eachCell(cell => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_ACENTO } };
          cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        });
        this.result.rows.forEach(row => {
          pvSheet.addRow(cols.map(col => {
            const val = row[col.field];
            if (val === null || val === undefined || val === '') return '';
            const n = Number(val);
            return !Number.isNaN(n) && col.type === 'measure' ? n : String(val ?? '');
          }));
        });
      }

      // ── Descargar ──────────────────────────────────────────────
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.nombreArchivo('xlsx');
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[ReportBuilder] Error exportExcel:', err);
      Swal.fire(this.translate.instant('dashboard.common.errorTitle'), this.translate.instant('dashboard.common.exportExcelError'), 'error');
    } finally {
      Swal.close();
      this.exporting = false;
    }
  }

  private async captureVizCanvas(): Promise<HTMLCanvasElement | null> {
    if (!this.result || !this.vizContainer) return null;
    const { default: html2canvas } = await import('html2canvas');
    await new Promise(r => setTimeout(r, 300));
    return this.captureExpanded(this.vizContainer.nativeElement, html2canvas);
  }

  private async captureExpanded(
    el: HTMLElement,
    html2canvas: (el: HTMLElement, opts: object) => Promise<HTMLCanvasElement>
  ): Promise<HTMLCanvasElement> {
    type S = { t: HTMLElement; ov: string; h: string; mh: string };
    const saved: S[] = [];
    const expand = (t: HTMLElement) => {
      saved.push({ t, ov: t.style.overflow, h: t.style.height, mh: t.style.maxHeight });
      t.style.overflow  = 'visible';
      t.style.height    = t.scrollHeight + 'px';
      t.style.maxHeight = 'none';
    };
    // Expand el target y todos los ancestros que recorten overflow
    expand(el);
    let node: HTMLElement | null = el.parentElement;
    while (node && node !== document.body) {
      const cs = window.getComputedStyle(node);
      if (['hidden', 'auto', 'scroll'].includes(cs.overflow) ||
          ['hidden', 'auto', 'scroll'].includes(cs.overflowY)) {
        expand(node);
      }
      node = node.parentElement;
    }
    await new Promise(r => setTimeout(r, 80));
    try {
      return await html2canvas(el, { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false });
    } finally {
      saved.forEach(s => { s.t.style.overflow = s.ov; s.t.style.height = s.h; s.t.style.maxHeight = s.mh; });
    }
  }

  /** Más de 10.000 filas: se avisa antes de armar el archivo (ticket 1345, D-551 7.9). */
  private async confirmarExporteGrande(extension: 'xlsx' | 'pdf' | 'png', filas: number): Promise<boolean> {
    const aviso = avisoFilasGrandes(filas, extension);
    if (!aviso) return true;
    const r = await Swal.fire({ title: aviso.titulo, text: aviso.texto, icon: 'warning', showCancelButton: true, confirmButtonText: 'Exportar igual', cancelButtonText: 'Cancelar', confirmButtonColor: '#5F3FE0' }); // i18n-ignorar: texto nuevo, sin traducir
    return r.isConfirmed === true;
  }

  private logoDeLaEmpresa(): Promise<LogoParaExporte | null> {
    return cargarLogo(this.security.getCompanyInformationLogged()?.imgUrlLogo);
  }

  async exportPng(): Promise<void> {
    if (!this.result || this.exporting) return;
    this.exporting = true;
    Swal.fire({ title: this.translate.instant('dashboard.common.generatingImage'), allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
    try {
      const captura = await this.captureVizCanvas();
      if (!captura) return;
      // Ticket 1345: a 2x, con título, período y logo, lista para WhatsApp o una presentación.
      const canvas = await componerImagenDeMarca(captura, {
        titulo: this.reportName,
        subtitulo: textoDePeriodoParaExporte(this.periodoDelResultado?.desde, this.periodoDelResultado?.hasta),
        empresa: this.security.getCompanyInformationLogged()?.nombreComercio,
        logo: await this.logoDeLaEmpresa(),
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = this.nombreArchivo('png');
        a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    } catch (err) {
      console.error('[ReportBuilder] Error exportPng:', err);
      Swal.fire(this.translate.instant('dashboard.common.errorTitle'), this.translate.instant('dashboard.common.exportImageError'), 'error');
    } finally {
      Swal.close();
      this.exporting = false;
    }
  }

  async exportPdf(): Promise<void> {
    if (!this.result || this.exporting) return;
    if (!(await this.confirmarExporteGrande('pdf', this.getRowsForExport().length))) return;
    this.exporting = true;
    Swal.fire({ title: this.translate.instant('dashboard.common.generatingPdf'), html: this.translate.instant('dashboard.common.capturing'), allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
    try {
      const { default: jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');

      const logo = await this.logoDeLaEmpresa();
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const W = pdf.internal.pageSize.getWidth();   // 841.89
      const H = pdf.internal.pageSize.getHeight();  // 595.28
      const M = 24;
      const HEADER_H = 90;
      const FOOTER_H = 22;

      const drawPageHeader = () => {
        pdf.setFillColor(95, 63, 224);
        pdf.rect(0, 0, W, 52, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(16);
        pdf.setTextColor(255, 255, 255);
        // Truncar título si es muy largo para que no solape con "KATUQ"
        const titleMax = W - M * 2 - 60;
        const titleLines = pdf.splitTextToSize(this.reportName, titleMax);
        pdf.text(titleLines[0], M, 33);
        if (logo) {
          const t = ajustarLogo(logo, 84, 32);
          pdf.setFillColor(255, 255, 255); pdf.roundedRect(W - M - 92, 8, 92, 36, 4, 4, 'F');
          pdf.addImage(logo.dataUrl, logo.extension === 'png' ? 'PNG' : 'JPEG', W - M - 92 + (92 - t.ancho) / 2, 8 + (36 - t.alto) / 2, t.ancho, t.alto);
        } else {
          pdf.setFontSize(10);
          pdf.setTextColor(239, 233, 255);
          pdf.text('KATUQ', W - M - 36, 33);
        }

        pdf.setFillColor(250, 249, 254);
        pdf.rect(0, 52, W, 28, 'F');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(91, 88, 120);
        const metaParts: string[] = [`Fuente: ${this.source?.label || '-'}`];
        if (this.dateFrom || this.dateTo) metaParts.push(`Período: ${this.dateFrom || '-'} al ${this.dateTo || '-'}`);
        if (this.result?.meta) {
          const { totalRows, totalDocsScanned, totalDocsAfterFilter } = this.result.meta as any;
          const filtered = totalDocsAfterFilter != null && totalDocsAfterFilter !== totalDocsScanned
            ? `${totalRows} filas (de ${totalDocsAfterFilter} filtrados / ${totalDocsScanned} total)`
            : `${totalRows} filas`;
          metaParts.push(filtered);
        }
        metaParts.push(`Generado: ${new Date().toLocaleString('es-CO')}`);
        // Usar solo ASCII: ni flechas ni rayas que Helvetica no soporta
        const metaStr = metaParts.join('   |   ');
        const metaMaxW = W - M * 2;
        // Medir manualmente para truncar sin splitTextToSize (que falla con ciertos chars)
        let metaDisplay = metaStr;
        while (pdf.getTextWidth(metaDisplay) > metaMaxW && metaDisplay.length > 10) {
          metaDisplay = metaDisplay.slice(0, -4) + '...';
        }
        pdf.text(metaDisplay, M, 70);
        pdf.setDrawColor(236, 236, 244);
        pdf.line(M, 82, W - M, 82);
      };

      const drawPageFooter = () => {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(0, H - FOOTER_H, W, FOOTER_H, 'F');
        pdf.setDrawColor(226, 232, 240);
        pdf.line(0, H - FOOTER_H, W, H - FOOTER_H);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor(148, 163, 184);
        pdf.text(`${pieDeExporte()} · ${this.security.getCompanyInformationLogged()?.nombreComercio || 'Reportes'}`, M, H - 7);
        // El número de página se añade al final cuando se conoce el total
      };

      drawPageHeader();
      let curY = HEADER_H;
      // Ticket 1345: el resumen en palabras (solo cifras del resultado) antes del gráfico y la tabla.
      const resumen = resumenEnPalabras(this.result, camposSumables(this.result.columns, this.medidasDelResultado));
      if (resumen) {
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(33, 31, 58);
        const lineas = pdf.splitTextToSize(resumen, W - M * 2).slice(0, 3);
        pdf.text(lineas, M, curY + 2);
        curY += lineas.length * 11 + 8;
      }

      const hasKpi = this.activeVizTypes.has('kpi');

      // Gráficas: capturar cada .chart-host individualmente para evitar recortes por overflow
      const hasChart = this.activeVizTypes.has('bar') || this.activeVizTypes.has('line') || this.activeVizTypes.has('pie');
      const hasTable = this.activeVizTypes.has('table') || this.activeVizTypes.has('pivot');
      if (hasChart && this.vizContainer) {
        const { default: html2canvas } = await import('html2canvas');
        // Dar tiempo a ECharts para pintar todas las gráficas activas
        await new Promise(r => setTimeout(r, 600));
        const el = this.vizContainer.nativeElement as HTMLElement;
        const chartHosts = Array.from(el.querySelectorAll<HTMLElement>('.chart-host'));

        // Máximo alto de contenido en una página limpia
        const maxContentH = H - HEADER_H - FOOTER_H - 10;

        for (const chartEl of chartHosts) {
          const chartCanvas = await html2canvas(chartEl, {
            backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false,
          });

          const cW = chartCanvas.width;
          const cH = chartCanvas.height;
          const pdfImgW = W - M * 2;

          // Altura en PDF manteniendo la proporción original
          let imgW = pdfImgW;
          let imgH = imgW * (cH / cW);

          // Si la imagen es más alta que toda una página de contenido, escalarla para que entre
          if (imgH > maxContentH) {
            imgH = maxContentH;
            imgW = imgH * (cW / cH);
          }

          // Si no cabe en el espacio restante de esta página, pasar a una nueva
          const availNow = H - curY - FOOTER_H - 10;
          if (imgH > availNow) {
            drawPageFooter(); pdf.addPage(); drawPageHeader(); curY = HEADER_H;
          }

          // Centrar horizontalmente cuando el ancho se redujo por la escala
          const xOffset = M + (pdfImgW - imgW) / 2;
          pdf.addImage(chartCanvas.toDataURL('image/png'), 'PNG', xOffset, curY, imgW, imgH);
          curY += imgH + 12;
        }
      }

      // Tabla de datos real con autoTable. Respeta filtros activos del viz-table.
      const pdfRows = this.getRowsForExport();
      if (hasTable && pdfRows.length > 0) {
        if (hasChart && (H - curY - FOOTER_H) < 80) {
          drawPageFooter(); pdf.addPage(); drawPageHeader(); curY = HEADER_H;
        }
        const cols = this.result.columns;
        const tableW = W - M * 2;
        // Notice de filtros activos (header de la sección de tabla)
        const filtersLabel = this.getActiveFiltersLabel();
        if (filtersLabel) {
          pdf.setFont('helvetica', 'italic'); pdf.setFontSize(8); pdf.setTextColor(75, 85, 99);
          pdf.text('Filtros aplicados: ' + filtersLabel, M, curY); curY += 12;
          pdf.setTextColor(31, 41, 55);
        }
        autoTable(pdf, {
          head: [cols.map(c => c.label)],
          body: pdfRows.map(row => cols.map(col => this.pdfFormatValue(row[col.field], col))),
          startY: curY,
          margin: { top: HEADER_H, bottom: FOOTER_H + 6, left: M, right: M },
          tableWidth: tableW,
          styles: { fontSize: 8, cellPadding: { top: 4, bottom: 4, left: 6, right: 6 }, overflow: 'linebreak', textColor: [31, 41, 55] as any, lineColor: [226, 232, 240] as any, lineWidth: 0.3 },
          headStyles: { fillColor: [95, 63, 224] as any, textColor: [255, 255, 255] as any, fontStyle: 'bold', fontSize: 8.5, cellPadding: { top: 6, bottom: 6, left: 6, right: 6 } },
          alternateRowStyles: { fillColor: [248, 250, 252] as any },
          columnStyles: this.buildPdfColumnStyles(cols, tableW),
          didDrawCell: (data: any) => {
            if (data.column.index < cols.length - 1) {
              const x = data.cell.x + data.cell.width;
              const isHead = data.section === 'head';
              pdf.setDrawColor(isHead ? 124 : 209, isHead ? 92 : 213, isHead ? 255 : 219);
              pdf.setLineWidth(0.3);
              pdf.line(x, data.cell.y, x, data.cell.y + data.cell.height);
            }
          },
          didDrawPage: (data: any) => {
            if (data.pageNumber > 1) drawPageHeader();
            drawPageFooter();
          },
        });
      } else {
        drawPageFooter();
      }

      // KPI cards al final del PDF
      if (hasKpi && this.result.rows.length > 0) {
        const measCols = this.result.columns.filter(c => c.type === 'measure');
        const kpiItems = calcularKpis(this.result).map(k => ({ label: k.label, value: this.pdfFormatValue(k.valor, k.col), variacion: k.variacion }));
        const count = Math.min(kpiItems.length, 4);
        const kpiW = (W - M * 2 - (count - 1) * 10) / count;

        // Si no caben en el espacio restante, agregar nueva página
        if (H - curY - FOOTER_H - 10 < 66) {
          drawPageFooter(); pdf.addPage(); drawPageHeader(); curY = HEADER_H;
        }

        kpiItems.slice(0, count).forEach((kpi, i) => {
          const x = M + i * (kpiW + 10);
          pdf.setFillColor(255, 255, 255); pdf.setDrawColor(229, 231, 235);
          pdf.rect(x, curY, kpiW, 54, 'FD');
          

          // Label: uppercase, truncado al ancho de la tarjeta
          pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(107, 114, 128);
          const labelFit = pdf.splitTextToSize(kpi.label.toUpperCase(), kpiW - 20);
          pdf.text(labelFit[0], x + 12, curY + 16);

          // Valor: font size reducido automáticamente si el texto es largo
          pdf.setTextColor(17, 24, 39);
          const valueMaxW = kpiW - 20;
          let valueFontSize = 15;
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(valueFontSize);
          while (pdf.getTextWidth(kpi.value) > valueMaxW && valueFontSize > 8) {
            valueFontSize -= 1;
            pdf.setFontSize(valueFontSize);
          }
          pdf.text(kpi.value, x + 12, curY + 40);
          if (kpi.variacion) {
            const v = kpi.variacion;
            pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7);
            if (v.direccion === 'sube') pdf.setTextColor(27, 107, 58); else if (v.direccion === 'baja') pdf.setTextColor(179, 38, 30); else pdf.setTextColor(107, 114, 128);
            pdf.text(pdf.splitTextToSize(textoDeVariacion(v).replace('−', '-') /* la fuente del PDF no trae el signo menos ni flechas */, kpiW - 20)[0], x + 12, curY + 50);
          }
        });
        curY += 66;

        // Si quedó espacio sin footer en esta última página, dibujarlo
        drawPageFooter();
      }

      // Añadir número de página a todas las páginas ahora que se conoce el total
      const totalPages = pdf.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor(148, 163, 184);
        pdf.text(`${p} / ${totalPages}`, W - M, H - 7, { align: 'right' });
      }

      pdf.save(this.nombreArchivo('pdf'));
    } catch (err) {
      console.error('[ReportBuilder] Error exportPdf:', err);
      Swal.fire(this.translate.instant('dashboard.common.errorTitle'), this.translate.instant('dashboard.common.exportPdfError'), 'error');
    } finally {
      Swal.close();
      this.exporting = false;
    }
  }

  private formatDateStr(s: string): string {
    const dayM = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dayM) return `${dayM[3]}/${dayM[2]}/${dayM[1]}`;
    const monM = s.match(/^(\d{4})-(\d{2})$/);
    if (monM) return `${monM[2]}/${monM[1]}`;
    return s;
  }

  private pdfFormatValue(value: unknown, col: ReportColumn): string {
    if (value === null || value === undefined || value === '') return '—';
    // Boolean en español (Harmony Lens: Sí/No en lugar de true/false)
    if (col.dataType === 'boolean' || value === true || value === false) {
      if (value === true || value === 'true' || value === 1 || value === '1') return 'Sí';
      if (value === false || value === 'false' || value === 0 || value === '0') return 'No';
    }
    if (col.dataType === 'date') return this.formatDateStr(String(value));
    const n = Number(value);
    if (Number.isNaN(n)) return String(value);
    if (col.format === 'currency') return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
    if (col.format === 'percent') return `${(n * 100).toFixed(2)}%`;
    if (col.type === 'measure') return new Intl.NumberFormat('es-CO').format(n);
    return String(value);
  }

  private buildPdfColumnStyles(cols: ReportColumn[], tableW: number): Record<number, object> {
    const styles: Record<number, object> = {};
    const MEAS_W = 85; // ancho fijo por columna de medida
    const measCount = cols.filter(c => c.type === 'measure').length;
    const dimCount  = cols.filter(c => c.type === 'dimension').length;
    const totalMeasW = measCount * MEAS_W;
    const dimW = dimCount > 0 ? Math.max(60, (tableW - totalMeasW) / dimCount) : tableW / cols.length;

    cols.forEach((col, i) => {
      styles[i] = col.type === 'measure'
        ? { halign: 'right' as const,  cellWidth: MEAS_W }
        : { halign: 'left'  as const,  cellWidth: dimW   };
    });
    return styles;
  }

  publish(): void {
    if (this.isPublic && this.reportId) {
      this.showPublishUrl();
      return;
    }
    if (!this.source) {
      Swal.fire(this.translate.instant('dashboard.common.attention'), this.translate.instant('dashboard.builder.saveBeforePublish'), 'warning');
      return;
    }
    this.publishing = true;
    this.isPublic = true;
    const spec = this.buildSpec();
    if (!spec) { this.publishing = false; return; }
    this.conNombre(() => this.publicar(spec));
  }

  private publicar(spec: ReportSpec): void {
    if (!this.source) { this.publishing = false; return; }
    const userStr = localStorage.getItem('user');
    let ownerEmail = '';
    let ownerCompany = '';
    try {
      const u = userStr ? JSON.parse(userStr) : null;
      ownerEmail = u?.email || '';
      ownerCompany = u?.company || '';
    } catch { /* noop */ }

    const report: SavedReport = {
      id: this.reportId || undefined,
      name: this.reportName,
      source: this.source.id,
      spec,
      viz: { type: this.vizType, activeTypes: [...this.activeVizTypes] },
      dateFrom: this.dateFrom || undefined,
      dateTo: this.dateTo || undefined,
      ownerEmail,
      ownerCompany,
      isPublic: true,
      visibleToUsers: this.visibleToUsers.length ? this.visibleToUsers : undefined,
      visibleToRoles: this.visibleToRoles.length ? this.visibleToRoles : undefined,
    };

    this.reportsService
      .save(report)
      .pipe(
        takeUntil(this.destroy$),
        catchError((err) => {
          this.isPublic = false;
          Swal.fire(this.translate.instant('dashboard.common.errorTitle'), err?.error?.message || this.translate.instant('dashboard.builder.publishError'), 'error');
          return of(null);
        }),
        finalize(() => (this.publishing = false)),
      )
      .subscribe((saved) => {
        if (!saved) return;
        this.reportId = saved.id || this.reportId;
        // Ticket 1343: el enlace sin sesión es un paso aparte, con vencimiento (7 días) y revocable.
        this.reportsService.crearEnlace(this.reportId, 7).pipe(takeUntil(this.destroy$), catchError((err) => {
          this.isPublic = false;
          Swal.fire(this.translate.instant('dashboard.common.errorTitle'), err?.error?.error || this.translate.instant('dashboard.builder.publishError'), 'error');
          return of(null);
        })).subscribe((e) => { if (e) this.showPublishUrl(e.expiraEn); });
      });
  }

  private showPublishUrl(expiraEn?: string): void {
    const url = `${window.location.origin}/r/${this.reportId}`;
    Swal.fire({
      title: this.translate.instant('dashboard.builder.publishedTitle'),
      html: `
        <p style="font-size:13px;color:#6b7280;margin-bottom:12px;">
          ${this.translate.instant('dashboard.builder.publishedText')}
        </p>
        ${expiraEn ? `<p style="font-size:12px;color:#6b7280;margin:-4px 0 10px;">El enlace vence el ${new Date(expiraEn).toLocaleDateString('es-CO')}; puedes quitarlo antes. Quien lo abra ve solo este reporte, sin entrar a Katuq.</p>` : ''}
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="pub-url" readonly value="${url}"
            style="flex:1;padding:8px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:12px;background:#f9fafb;color:#111827;" />
          <button id="copy-btn" type="button"
            style="padding:8px 14px;background:#5F3FE0;color:#fff;border:none;border-radius:11px;font-size:13px;cursor:pointer;white-space:nowrap;">
            ${this.translate.instant('dashboard.builder.copy')}
          </button>
        </div>
        <div style="margin-top:14px;display:flex;gap:8px;justify-content:center;">
          <a href="${url}" target="_blank"
            style="font-size:12px;color:#5F3FE0;text-decoration:none;">
            <i class="fa fa-external-link"></i> ${this.translate.instant('dashboard.builder.openLink')}
          </a>
          <span style="color:#d1d5db;">·</span>
          <button id="unpublish-btn" type="button"
            style="font-size:12px;color:#6b7280;background:none;border:none;cursor:pointer;padding:0;">
            ${this.translate.instant('dashboard.builder.unpublish')}
          </button>
        </div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: () => {
        document.getElementById('copy-btn')?.addEventListener('click', () => {
          navigator.clipboard.writeText(url).then(() => {
            const btn = document.getElementById('copy-btn') as HTMLButtonElement;
            if (btn) { btn.textContent = this.translate.instant('dashboard.builder.copied'); btn.style.background = '#16a34a'; }
          });
        });
        document.getElementById('unpublish-btn')?.addEventListener('click', () => {
          Swal.close();
          this.unpublish();
        });
      },
    });
  }

  private unpublish(): void {
    if (!this.reportId) return;
    this.isPublic = false;
    const report = { id: this.reportId } as any;
    this.reportsService
      .revocarEnlace(this.reportId)
      .pipe(takeUntil(this.destroy$), catchError(() => of(false as const)), map((r) => (r === false ? null : { id: this.reportId })))
      .subscribe((saved) => {
        if (saved) Swal.fire({ icon: 'success', title: this.translate.instant('dashboard.builder.unpublished'), timer: 1500, showConfirmButton: false });
        else this.isPublic = true;
      });
  }

  goHome(): void {
    this.router.navigate(['/dashboards']);
  }

  /**
   * Abre un modal de SweetAlert para configurar quién puede ver el reporte.
   * El usuario edita 3 cosas: público sí/no, lista de emails, lista de roles.
   * Los valores se guardan en el state del componente y se persisten al hacer Guardar.
   */
  openShareModal(): void {
    const usersStr = this.visibleToUsers.join(', ');
    const rolesStr = this.visibleToRoles.join(', ');
    const checkedAttr = this.isPublic ? 'checked' : '';
    const html = `
      <div style="text-align:left; font-size:13px;">
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:14px; cursor:pointer;">
          <input id="share-public" type="checkbox" ${checkedAttr} style="transform:scale(1.2);" />
          <span><strong>${this.translate.instant('dashboard.builder.shareModal.public')}</strong> — ${this.translate.instant('dashboard.builder.shareModal.publicHelp')}</span>
        </label>
        <div style="margin-bottom:12px;">
          <label style="display:block; font-weight:600; margin-bottom:4px;">${this.translate.instant('dashboard.builder.shareModal.users')}</label>
          <textarea id="share-users" rows="2" style="width:100%; padding:6px; border:1px solid #ccc; border-radius:4px;" placeholder="${this.translate.instant('dashboard.builder.shareModal.usersPlaceholder')}">${usersStr}</textarea>
        </div>
        <div>
          <label style="display:block; font-weight:600; margin-bottom:4px;">${this.translate.instant('dashboard.builder.shareModal.roles')}</label>
          <textarea id="share-roles" rows="2" style="width:100%; padding:6px; border:1px solid #ccc; border-radius:4px;" placeholder="Vendedor, Administrador">${rolesStr}</textarea>
        </div>
        <p style="margin-top:12px; color:#666; font-size:12px;">${this.translate.instant('dashboard.builder.shareModal.ownerNote')}</p>
      </div>
    `;
    Swal.fire({
      title: this.translate.instant('dashboard.builder.shareModal.title'),
      html,
      showCancelButton: true,
      confirmButtonText: this.translate.instant('dashboard.builder.shareModal.apply'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      focusConfirm: false,
      preConfirm: () => {
        const isPub = (document.getElementById('share-public') as HTMLInputElement)?.checked || false;
        const usersRaw = (document.getElementById('share-users') as HTMLTextAreaElement)?.value || '';
        const rolesRaw = (document.getElementById('share-roles') as HTMLTextAreaElement)?.value || '';
        return {
          isPublic: isPub,
          users: usersRaw.split(',').map((s) => s.trim()).filter(Boolean),
          roles: rolesRaw.split(',').map((s) => s.trim()).filter(Boolean),
        };
      },
    }).then((result) => {
      if (result.isConfirmed && result.value) {
        this.isPublic = result.value.isPublic;
        this.visibleToUsers = result.value.users;
        this.visibleToRoles = result.value.roles;
      }
    });
  }

  private loadReport(id: string): void {
    this.reportsService
      .getById(id)
      .pipe(
        takeUntil(this.destroy$),
        catchError(() => of(null))
      )
      .subscribe((r) => {
        if (!r) {
          return;
        }
        const src = findSource(r.source);
        if (!src) {
          return;
        }
        this.source = src;
        this.reportName = r.name;
        this.reportId = r.id || null;
        this.vizType = r.viz?.type || 'table';
        // Restaurar multi-selección de visualizaciones. Fallback al viz.type
        // como único elemento si el reporte fue guardado antes del fix.
        const activeTypes = r.viz?.activeTypes && r.viz.activeTypes.length > 0
          ? r.viz.activeTypes
          : [this.vizType];
        this.activeVizTypes = new Set<VizType>(activeTypes);
        // Restaurar rango de fechas global
        this.dateFrom = r.dateFrom || '';
        this.dateTo = r.dateTo || '';
        // El reporte guarda fechas fijas, no la fecha rápida: se abre en «Personalizado» con sus fechas.
        this.periodoRapido = 'personalizado';
        // Restaurar permisos
        this.isPublic = !!r.isPublic;
        this.visibleToUsers = Array.isArray(r.visibleToUsers) ? r.visibleToUsers : [];
        this.visibleToRoles = Array.isArray(r.visibleToRoles) ? r.visibleToRoles : [];
        this.rows = (r.spec.rows || []).map((d) => this.dimRefToField(d));
        this.cols = (r.spec.cols || []).map((d) => this.dimRefToField(d));
        this.values = (r.spec.values || []).map((m) => this.measureRefToField(m));
        this.baseFecha = r.spec.periodo?.base === 'creacion' ? 'creacion' : 'entrega';
        this.filters = quitarFiltrosDeFecha(r.spec.filters || [], this.dateFrom, this.dateTo);
        this.calculated = Array.isArray(r.spec.calculated) ? [...r.spec.calculated] : [];
        this.run();
      });
  }

  private dimRefToField(ref: DimensionRef): FieldRef {
    const d = findDimension(this.source!.id, ref.id);
    return {
      id: ref.id,
      label: d?.label || ref.id,
      type: 'dimension',
      dataType: d?.type || 'string',
      granularity: ref.granularity,
      group: d?.group,
    };
  }

  private measureRefToField(ref: MeasureRef): FieldRef {
    const m = findMeasure(this.source!.id, ref.id);
    return {
      id: ref.id,
      label: m?.label || ref.id,
      type: 'measure',
      dataType: 'number',
      agg: ref.agg,
      group: m?.group,
    };
  }
}
