import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, Subscription, interval, of } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { TranslateService } from '@ngx-translate/core';
import { traducirCatalogo } from '../model/catalog-i18n';
import { CorteConsulta, leerCorteConsulta, segundosDesde } from '../model/consulta-corte';
import { ExtensionDeExporte, nombreDeArchivo } from '../model/nombre-archivo';
import { agregarHojaDeDatos, ARGB_ACENTO, ARGB_ACENTO_SUAVE, camposSumables } from '../model/excel-reporte';
import { SecurityService } from '../../../shared/services/security/security.service';
import { OpcionTop, TOP_BARRAS_POR_OMISION } from '../../../shared/report-viz/top-con-otros';
import { aplicarFechas, BaseDeFecha, baseDeSpec, quitarFiltrosDeFecha } from '../model/spec-periodo';
import { calcularKpis, textoDeVariacion } from '../../../shared/report-viz/kpi-calculo';
import { avisoFilasGrandes, cargarLogo, componerImagenDeMarca, ajustarLogo, LogoParaExporte, pieDeExporte, resumenEnPalabras, textoDePeriodoParaExporte } from '../model/exporte-marca';
import { CacheResultados, claveDeConsulta } from '../model/cache-resultado';
import { HoraDatosMemo, PartesHoraDatos } from '../model/hora-datos';

import { lecturaEnPalabras } from '../model/lectura';
import { laCifraCambio } from '../model/regla-version';
import { PasoDrill, apilar, especificacionDeDrill, migas, pasoDeClic, sePuedeAbrir, volverUno } from '../model/drill';
import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { findDimension, findMeasure, findSource } from '../model/source-catalog';
import { applyCalculatedMeasures } from '../model/calc-engine';
import {
  MetricaDefinicion,
  DimensionRef,
  MeasureRef,
  ReportColumn,
  ReportResult,
  ReportSpec,
  SavedReport,
  SourceDef,
  VizType,
} from '../model/report-spec.interfaces';

@Component({
  selector: 'app-report-view',
  templateUrl: './report-view.component.html',
  styleUrls: ['./report-view.component.scss'],
})
export class ReportViewComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  reportId: string | null = null;
  reportName = '';
  source: SourceDef | null = null;
  activeVizTypes: Set<VizType> = new Set(['table']);

  /** Ronda 2 de 1345 (drill-down): los valores abiertos, del más general al más fino. Vacía = el reporte de siempre. */
  drillPila: PasoDrill[] = [];
  readonly soloTabla: Set<VizType> = new Set<VizType>(['table']);

  /** Lo que se dibuja: el reporte, o solo la tabla del detalle mientras se está dentro de un valor. */
  get vizVisibles(): Set<VizType> { return this.drillPila.length ? this.soloTabla : this.activeVizTypes; }
  get migasDrill(): string[] { return migas(this.reportName, this.drillPila); }

  /** Un clic en una barra, porción o fila: abre el detalle de ese valor con el filtro aplicado. */
  abrirDetalle(e: { campo: string; valor: unknown }): void {
    if (!this.savedReport || !this.source || this.running || !sePuedeAbrir(e.valor, this.traducirOtros())) return;
    const filasSpec = this.savedReport.spec.rows || [];
    const dimsResultado = (this.result?.columns || []).filter((c) => c.type === 'dimension' && c.axis !== 'col');
    const i = dimsResultado.findIndex((c) => c.field === e.campo);
    const ref = i >= 0 ? filasSpec[i] : undefined;
    if (!ref || ref.granularity) return; // una fecha agrupada (mes, semana) no se puede filtrar por su etiqueta
    if (this.drillPila.some((p) => p.filtro.field === ref.id) && this.drillPila.length) {
      // el detalle ya está filtrado por este campo: un clic en la misma columna lo reemplaza
    }
    this.drillPila = apilar(this.drillPila, pasoDeClic(ref.id, dimsResultado[i].label, e.valor));
    this.runQuery(this.savedReport);
  }

  /** Vuelve un paso (o al reporte original si ya era el primero). */
  volverDelDetalle(): void {
    if (!this.savedReport || !this.drillPila.length) return;
    this.drillPila = volverUno(this.drillPila);
    this.runQuery(this.savedReport);
  }

  /** Hay algo que abrir: la primera dimensión del reporte no es una fecha agrupada. */
  get puedeAbrirDetalle(): boolean {
    const primera = this.savedReport?.spec.rows?.[0];
    return !!this.source && !!primera && !primera.granularity && !this.running;
  }

  private traducirOtros(): string { return this.translate.instant('dashboard.chart.others'); }
  /** D-551 7.2: barras de mayor a menor con las 10 mayores y «Otros» (cambiable a 20 o a todas). */
  topBarras: OpcionTop = TOP_BARRAS_POR_OMISION;
  dateFrom = '';
  dateTo = '';

  result: ReportResult | null = null;
  running = false;
  exporting = false;
  errorMsg: string | null = null;
  notFound = false;
  /** D-551 6.8 (ticket 1348): la consulta pasó el tope de 30 s y el backend respondió 408. */
  corte: CorteConsulta | null = null;
  /** La persona canceló la consulta: se ofrece calcular de nuevo. */
  cancelada = false;
  /** Segundos que lleva la consulta en curso. */
  segundosCorriendo = 0;
  private cancelar$ = new Subject<void>();
  private reloj: Subscription | null = null;

  savedReport: SavedReport | null = null;

  private readonly horaMemo = new HoraDatosMemo();
  /** Ticket 1348: memoria del navegador (sessionStorage, unos minutos). */
  private readonly cache = new CacheResultados(typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  /** Hora (ms) del resultado mostrado desde la memoria del navegador; null si se acaba de calcular. */
  resultadoGuardadoMs: number | null = null;

  /** D-551 D8 (ticket 1346): «Datos de las…» en hora de Colombia; null si el backend no mandó `calculadoAt`. */
  get horaDatos(): PartesHoraDatos | null {
    return this.horaMemo.de(this.result?.meta?.calculadoAt, this.translate.currentLang);
  }

  @ViewChild('vizContainer', { read: ElementRef }) vizContainer?: ElementRef<HTMLElement>;

  constructor(
    private reportsService: ReportsService,
    private route: ActivatedRoute,
    private router: Router,
    private translate: TranslateService,
    private security: SecurityService,
  ) {}

  cat(texto: string | undefined | null): string {
    return traducirCatalogo(this.translate, texto);
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.reportId = id;
      this.loadAndRun(id);
    } else {
      this.notFound = true;
    }
  }

  ngOnDestroy(): void {
    this.detenerReloj();
    this.destroy$.next();
    this.destroy$.complete();
  }

  goHome(): void {
    this.router.navigate(['/dashboards']);
  }

  goEdit(): void {
    if (this.reportId) {
      this.router.navigate(['/dashboards/builder', this.reportId]);
    }
  }

  private loadAndRun(id: string): void {
    this.running = true;
    this.reportsService
      .getById(id)
      .pipe(takeUntil(this.destroy$), catchError(() => of(null)))
      .subscribe((r) => {
        if (!r) { this.notFound = true; this.running = false; return; }
        const src = findSource(r.source);
        if (!src) { this.notFound = true; this.running = false; return; }

        this.savedReport = r;
        this.reportName = r.name;
        this.source = src;
        this.dateFrom = r.dateFrom || '';
        this.dateTo = r.dateTo || '';

        const activeTypes = r.viz?.activeTypes?.length ? r.viz.activeTypes : [r.viz?.type || 'table'];
        this.activeVizTypes = new Set<VizType>(activeTypes);

        this.runQuery(r);
      });
  }

  /**
   * D-551 6.8 (ticket 1348): «Cancelar» mientras calcula. Suelta la petición (el navegador cierra la
   * conexión y el backend deja de leer); el resultado anterior, si lo hay, queda como estaba.
   */
  cancelarConsulta(): void {
    this.cancelar$.next();
  }

  /** Vuelve a correr el reporte después de cancelar o de un corte por tiempo. */
  private lecturaDe: ReportResult | null = null;
  private lecturaFrases: string[] = [];

  /** La lectura en palabras del resultado en pantalla (ticket 1344); se recalcula solo cuando cambia el resultado. */
  get lectura(): string[] {
    if (this.result !== this.lecturaDe) {
      this.lecturaDe = this.result;
      this.lecturaFrases = this.result ? lecturaEnPalabras(this.result, { sumables: camposSumables(this.result.columns, this.savedReport?.spec?.values) }) : [];
    }
    return this.lecturaFrases;
  }

  /** ¿La definición de venta cambió desde que se guardó este reporte? (ticket 1346) */
  get cifraCambio(): boolean {
    return !this.avisoReglaOculto && laCifraCambio(this.savedReport?.reglaVersion, this.result?.meta?.reglaVersion);
  }

  avisoReglaOculto = false;
  verDiferencia = false;
  definicionVenta: MetricaDefinicion | null = null;

  /** «Ver la diferencia»: muestra la definición de venta de hoy (qué cuenta y qué no) y a dónde ir a revisar. */
  alternarDiferencia(): void {
    this.verDiferencia = !this.verDiferencia;
    if (this.verDiferencia && !this.definicionVenta) {
      this.reportsService.getMetricas().pipe(takeUntil(this.destroy$)).subscribe((d) => {
        this.definicionVenta = d?.metricas.find((m) => m.id === 'ventas') || null;
      });
    }
  }

  /** «Entendido»: el dueño vuelve a guardar el reporte (el servidor anota la definición de hoy); los demás solo lo ocultan. */
  entenderCambio(): void {
    this.avisoReglaOculto = true;
    const r = this.savedReport;
    if (!r?.id || !r.spec) return;
    let yo = '';
    try { yo = String(JSON.parse(localStorage.getItem('user') || '{}')?.email || '').toLowerCase(); } catch { /* sin sesión */ }
    if (yo && String(r.ownerEmail || '').toLowerCase() === yo) {
      this.reportsService.save(r).pipe(takeUntil(this.destroy$), catchError(() => of(null))).subscribe();
    }
  }

  irA(ruta: string): void {
    this.router.navigate([ruta]);
  }

  calcularDeNuevo(): void {
    if (this.savedReport && !this.running) this.runQuery(this.savedReport, true);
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

  private runQuery(r: SavedReport, forzar = false): void {
    const spec = this.buildSpec(r);
    if (!spec) { this.running = false; return; }
    const info = this.security.getCompanyInformationLogged?.();
    const clave = claveDeConsulta({ spec, calc: r.spec.calculated || null }, `${localStorage.getItem('user') ? this.userEmail() : ''}|${info?.nombreComercio || ''}`);
    if (!forzar) {
      const guardado = this.cache.leer<ReportResult>(clave);
      if (guardado) {
        this.cancelar$.next();
        this.errorMsg = null; this.corte = null; this.cancelada = false; this.running = false;
        this.resultadoGuardadoMs = guardado.guardadoMs;
        this.result = guardado.resultado;
        return;
      }
    }
    this.resultadoGuardadoMs = null;

    this.cancelar$.next();
    this.errorMsg = null;
    this.corte = null;
    this.cancelada = false;
    this.running = true;
    this.iniciarReloj();
    let respondio = false;
    this.reportsService
      .runQuery(spec)
      .pipe(
        takeUntil(this.cancelar$),
        takeUntil(this.destroy$),
        catchError((err) => {
          // D-551 6.8: el tope de 30 s llega como 408 con un mensaje y sugerencias; se muestran tal cual.
          this.corte = leerCorteConsulta(err);
          if (!this.corte) {
            this.errorMsg = err?.error?.error || err?.message || 'dashboard.common.queryError';
          }
          return of(null);
        }),
        finalize(() => {
          this.running = false;
          this.detenerReloj();
          // Sin respuesta ni error: la persona canceló (o salió de la pantalla).
          if (!respondio && !this.corte && !this.errorMsg) this.cancelada = true;
        }),
      )
      .subscribe((res) => {
        respondio = true;
        // Aplicar medidas calculadas del SavedReport (definidas en el builder, persisted en spec).
        if (res && r.spec.calculated && r.spec.calculated.length > 0) {
          applyCalculatedMeasures(res, r.spec.calculated);
          this.result = { ...res, columns: [...res.columns], rows: [...res.rows] };
        } else {
          this.result = res;
        }
        if (this.result) this.cache.guardar(clave, this.result);
      });
  }

  private userEmail(): string {
    try { return JSON.parse(localStorage.getItem('user') || '{}')?.email || ''; } catch { return ''; }
  }

  private buildSpec(r: SavedReport): ReportSpec | null {
    if (!this.source) return null;
    // Pedidos: el período viaja en días de Colombia (ticket 1348). Reportes viejos traen las fechas como filtros UTC.
    const base: BaseDeFecha = baseDeSpec(r.spec.periodo?.base);
    const sinFechas = quitarFiltrosDeFecha(r.spec.filters || [], this.dateFrom, this.dateTo);
    const fechas = aplicarFechas(sinFechas, this.source, this.dateFrom, this.dateTo, base);
    const { periodo: _anterior, ...resto } = r.spec;
    const completa: ReportSpec = { ...resto, etiquetasNegocio: true, filters: fechas.filters, periodo: fechas.periodo ?? (this.dateFrom || this.dateTo ? undefined : r.spec.periodo) };
    // Ronda 2 de 1345: dentro de un valor, el mismo reporte con un filtro más y el detalle por filas.
    return this.drillPila.length ? especificacionDeDrill(completa, this.drillPila, this.source.dimensions.map((d) => d.id)) : completa;
  }

  // ─── Exports ──────────────────────────────────────────────────

  /** Clave del texto que explica por qué no se puede exportar (ticket 1345); null si se puede. */
  get motivoSinExportar(): string | null {
    // Sin resultado (falló, se cortó por tiempo o se canceló) no hay fechas ni filtros que cambiar aquí.
    if (!this.result) return 'dashboard.common.exportNoResult';
    return this.result.rows?.length ? null : 'dashboard.common.exportNoData';
  }

  /** «Ventas-por-producto_may-2026.xlsx»: el mismo nombre base para los tres exportes (D-551 7.10). */
  private nombreArchivo(extension: ExtensionDeExporte): string {
    return nombreDeArchivo(this.reportName, { desde: this.dateFrom, hasta: this.dateTo }, extension);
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
        subtitulo: textoDePeriodoParaExporte(this.dateFrom, this.dateTo),
        empresa: this.security.getCompanyInformationLogged()?.nombreComercio,
        logo: await this.logoDeLaEmpresa(),
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = this.nombreArchivo('png'); a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    } catch (err) {
      Swal.fire(this.translate.instant('dashboard.common.errorTitle'), this.translate.instant('dashboard.common.exportImageError'), 'error');
    } finally { Swal.close(); this.exporting = false; }
  }

  async exportPdf(): Promise<void> {
    if (!this.result || this.exporting) return;
    if (!(await this.confirmarExporteGrande('pdf', this.result?.rows?.length ?? 0))) return;
    this.exporting = true;
    Swal.fire({ title: this.translate.instant('dashboard.common.generatingPdf'), html: this.translate.instant('dashboard.common.capturing'), allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
    try {
      const { default: jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');

      const logo = await this.logoDeLaEmpresa();
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const W = pdf.internal.pageSize.getWidth();
      const H = pdf.internal.pageSize.getHeight();
      const M = 24;
      const HEADER_H = 90;
      const FOOTER_H = 22;

      const drawPageHeader = () => {
        pdf.setFillColor(95, 63, 224); pdf.rect(0, 0, W, 52, 'F');
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16); pdf.setTextColor(255, 255, 255);
        const titleLines = pdf.splitTextToSize(this.reportName, W - M * 2 - 60);
        pdf.text(titleLines[0], M, 33);
        if (logo) {
          // Sobre un recuadro blanco para que cualquier logo se lea sobre el morado de marca.
          const t = ajustarLogo(logo, 84, 32);
          pdf.setFillColor(255, 255, 255); pdf.roundedRect(W - M - 92, 8, 92, 36, 4, 4, 'F');
          pdf.addImage(logo.dataUrl, logo.extension === 'png' ? 'PNG' : 'JPEG', W - M - 92 + (92 - t.ancho) / 2, 8 + (36 - t.alto) / 2, t.ancho, t.alto);
        } else { pdf.setFontSize(10); pdf.setTextColor(239, 233, 255); pdf.text('KATUQ', W - M - 36, 33); }

        pdf.setFillColor(250, 249, 254); pdf.rect(0, 52, W, 28, 'F');
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.setTextColor(91, 88, 120);
        const metaParts: string[] = [`Fuente: ${this.source?.label || '-'}`];
        if (this.dateFrom || this.dateTo) metaParts.push(`Periodo: ${this.dateFrom || '-'} al ${this.dateTo || '-'}`);
        if (this.result?.meta) {
          const { totalRows, totalDocsScanned, totalDocsAfterFilter } = this.result.meta as any;
          const filtered = totalDocsAfterFilter != null && totalDocsAfterFilter !== totalDocsScanned
            ? `${totalRows} filas (de ${totalDocsAfterFilter} filtrados / ${totalDocsScanned} total)`
            : `${totalRows} filas`;
          metaParts.push(filtered);
        }
        metaParts.push(`Generado: ${new Date().toLocaleString('es-CO')}`);
        const metaStr = metaParts.join('   |   ');
        const metaMaxW = W - M * 2;
        let metaDisplay = metaStr;
        while (pdf.getTextWidth(metaDisplay) > metaMaxW && metaDisplay.length > 10) metaDisplay = metaDisplay.slice(0, -4) + '...';
        pdf.text(metaDisplay, M, 70);
        pdf.setDrawColor(236, 236, 244); pdf.line(M, 82, W - M, 82);
      };

      const drawPageFooter = () => {
        pdf.setFillColor(248, 250, 252); pdf.rect(0, H - FOOTER_H, W, FOOTER_H, 'F');
        pdf.setDrawColor(226, 232, 240); pdf.line(0, H - FOOTER_H, W, H - FOOTER_H);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(148, 163, 184);
        pdf.text(`${pieDeExporte()} · ${this.security.getCompanyInformationLogged()?.nombreComercio || 'Reportes'}`, M, H - 7);
      };

      drawPageHeader();
      let curY = HEADER_H;
      // Ticket 1345: el resumen en palabras (solo cifras del resultado) antes del gráfico y la tabla.
      const resumen = resumenEnPalabras(this.result, camposSumables(this.result.columns, this.savedReport?.spec?.values));
      if (resumen) {
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(33, 31, 58);
        const lineas = pdf.splitTextToSize(resumen, W - M * 2).slice(0, 3);
        pdf.text(lineas, M, curY + 2);
        curY += lineas.length * 11 + 8;
      }
      const hasKpi   = this.activeVizTypes.has('kpi');
      const hasChart = this.activeVizTypes.has('bar') || this.activeVizTypes.has('line') || this.activeVizTypes.has('pie');
      const hasTable = this.activeVizTypes.has('table') || this.activeVizTypes.has('pivot');

      if (hasChart && this.vizContainer) {
        const { default: html2canvas } = await import('html2canvas');
        await new Promise(r => setTimeout(r, 600));
        const chartHosts = Array.from(
          (this.vizContainer.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.chart-host')
        );
        const maxContentH = H - HEADER_H - FOOTER_H - 10;
        for (const chartEl of chartHosts) {
          const chartCanvas = await html2canvas(chartEl, { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false });
          const cW = chartCanvas.width; const cH = chartCanvas.height;
          const pdfImgW = W - M * 2;
          let imgW = pdfImgW; let imgH = imgW * (cH / cW);
          if (imgH > maxContentH) { imgH = maxContentH; imgW = imgH * (cW / cH); }
          const availNow = H - curY - FOOTER_H - 10;
          if (imgH > availNow) { drawPageFooter(); pdf.addPage(); drawPageHeader(); curY = HEADER_H; }
          const xOffset = M + (pdfImgW - imgW) / 2;
          pdf.addImage(chartCanvas.toDataURL('image/png'), 'PNG', xOffset, curY, imgW, imgH);
          curY += imgH + 12;
        }
      }

      if (hasTable && this.result.rows.length > 0) {
        if (hasChart && (H - curY - FOOTER_H) < 80) { drawPageFooter(); pdf.addPage(); drawPageHeader(); curY = HEADER_H; }
        const cols = this.result.columns;
        const tableW = W - M * 2;
        autoTable(pdf, {
          head: [cols.map(c => c.label)],
          body: this.result.rows.map(row => cols.map(col => this.pdfFormatValue(row[col.field], col))),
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
          didDrawPage: (data: any) => { if (data.pageNumber > 1) drawPageHeader(); drawPageFooter(); },
        });
      } else {
        drawPageFooter();
      }

      if (hasKpi && this.result.rows.length > 0) {
        const measCols = this.result.columns.filter(c => c.type === 'measure');
        const kpiItems = calcularKpis(this.result).map(k => ({ label: k.label, value: this.pdfFormatValue(k.valor, k.col), variacion: k.variacion }));
        const count = Math.min(kpiItems.length, 4);
        const kpiW = (W - M * 2 - (count - 1) * 10) / count;
        if (H - curY - FOOTER_H - 10 < 66) { drawPageFooter(); pdf.addPage(); drawPageHeader(); curY = HEADER_H; }
        kpiItems.slice(0, count).forEach((kpi, i) => {
          const x = M + i * (kpiW + 10);
          pdf.setFillColor(255, 255, 255); pdf.setDrawColor(229, 231, 235); pdf.rect(x, curY, kpiW, 54, 'FD');
          
          pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(107, 114, 128);
          pdf.text(pdf.splitTextToSize(kpi.label.toUpperCase(), kpiW - 20)[0], x + 12, curY + 16);
          pdf.setTextColor(17, 24, 39); pdf.setFont('helvetica', 'bold');
          let valueFontSize = 15; pdf.setFontSize(valueFontSize);
          while (pdf.getTextWidth(kpi.value) > kpiW - 20 && valueFontSize > 8) { valueFontSize--; pdf.setFontSize(valueFontSize); }
          pdf.text(kpi.value, x + 12, curY + 40);
          if (kpi.variacion) {
            const v = kpi.variacion;
            pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7);
            if (v.direccion === 'sube') pdf.setTextColor(27, 107, 58); else if (v.direccion === 'baja') pdf.setTextColor(179, 38, 30); else pdf.setTextColor(107, 114, 128);
            pdf.text(pdf.splitTextToSize(textoDeVariacion(v).replace('−', '-') /* la fuente del PDF no trae el signo menos ni flechas */, kpiW - 20)[0], x + 12, curY + 50);
          }
        });
        curY += 66;
        drawPageFooter();
      }

      const totalPages = pdf.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(148, 163, 184);
        pdf.text(`${p} / ${totalPages}`, W - M, H - 7, { align: 'right' });
      }
      pdf.save(this.nombreArchivo('pdf'));
    } catch (err) {
      Swal.fire(this.translate.instant('dashboard.common.errorTitle'), this.translate.instant('dashboard.common.exportPdfError'), 'error');
    } finally { Swal.close(); this.exporting = false; }
  }

  async exportExcel(): Promise<void> {
    if (!this.result || this.exporting) return;
    if (!(await this.confirmarExporteGrande('xlsx', this.result?.rows?.length ?? 0))) return;
    this.exporting = true;
    Swal.fire({ title: this.translate.instant('dashboard.common.generatingExcel'), allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
    try {
      const ExcelJS = await import('exceljs');
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Katuq';
      // D-551 7.7: encabezado, acento de marca, filtros y fila de totales (helper compartido con el constructor).
      const logo = await this.logoDeLaEmpresa();
      agregarHojaDeDatos(wb, {
        logo,
        columnas: this.result.columns,
        filas: this.result.rows,
        encabezado: {
          empresa: this.security.getCompanyInformationLogged()?.nombreComercio,
          titulo: this.reportName,
          periodo: { desde: this.dateFrom, hasta: this.dateTo },
        },
        sumables: camposSumables(this.result.columns, this.savedReport?.spec?.values),
      });

      const hasCharts = this.activeVizTypes.has('bar') || this.activeVizTypes.has('line') || this.activeVizTypes.has('pie');
      if (hasCharts && this.vizContainer) {
        const { default: html2canvas } = await import('html2canvas');
        await new Promise(r => setTimeout(r, 600));
        const chartHosts = Array.from(
          (this.vizContainer.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.chart-host')
        );
        const activeChartTypes = (['bar', 'line', 'pie'] as VizType[]).filter(t => this.activeVizTypes.has(t));
        const chartLabels: Record<string, string> = { bar: 'Barras', line: 'Linea', pie: 'Pastel' };
        const grafSheet = wb.addWorksheet('Graficas');
        const COLS = 14; const COL_W = 10; const COL_W_PX = 70;
        const ROW_H_PT = 18; const ROW_H_PX = Math.round(ROW_H_PT * 96 / 72);
        for (let c = 1; c <= COLS; c++) grafSheet.getColumn(c).width = COL_W;
        const IMG_W_PX = COLS * COL_W_PX;
        let rowCursor = 0;
        for (let ci = 0; ci < Math.min(activeChartTypes.length, chartHosts.length); ci++) {
          const label = chartLabels[activeChartTypes[ci]] ?? `Grafica ${ci + 1}`;
          const titleRow = grafSheet.getRow(rowCursor + 1);
          titleRow.height = ROW_H_PT + 4;
          const cell = titleRow.getCell(1);
          cell.value = label;
          cell.font  = { bold: true, size: 12, color: { argb: ARGB_ACENTO } };
          cell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_ACENTO_SUAVE } };
          grafSheet.mergeCells(rowCursor + 1, 1, rowCursor + 1, COLS);
          rowCursor++;
          const canvas  = await html2canvas(chartHosts[ci], { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false });
          const b64     = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
          const imgBuf  = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
          const imgH    = Math.round(IMG_W_PX * (canvas.height / canvas.width));
          const imgId   = wb.addImage({ buffer: imgBuf, extension: 'png' });
          grafSheet.addImage(imgId, { tl: { col: 0, row: rowCursor } as any, ext: { width: IMG_W_PX, height: imgH } });
          const imgRowSpan = Math.ceil(imgH / ROW_H_PX);
          for (let r = rowCursor + 1; r <= rowCursor + imgRowSpan; r++) grafSheet.getRow(r).height = ROW_H_PT;
          rowCursor += imgRowSpan;
          if (ci < activeChartTypes.length - 1) { grafSheet.getRow(rowCursor + 1).height = ROW_H_PT; rowCursor += 2; }
        }
      }

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = this.nombreArchivo('xlsx'); a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire(this.translate.instant('dashboard.common.errorTitle'), this.translate.instant('dashboard.common.exportExcelError'), 'error');
    } finally { Swal.close(); this.exporting = false; }
  }

  // ─── Helpers ──────────────────────────────────────────────────

  private async captureVizCanvas(): Promise<HTMLCanvasElement | null> {
    if (!this.result || !this.vizContainer) return null;
    const { default: html2canvas } = await import('html2canvas');
    await new Promise(r => setTimeout(r, 300));
    return this.captureExpanded(this.vizContainer.nativeElement, html2canvas);
  }

  private async captureExpanded(
    el: HTMLElement,
    html2canvas: (el: HTMLElement, opts: object) => Promise<HTMLCanvasElement>,
  ): Promise<HTMLCanvasElement> {
    type S = { t: HTMLElement; ov: string; h: string; mh: string };
    const saved: S[] = [];
    const expand = (t: HTMLElement) => {
      saved.push({ t, ov: t.style.overflow, h: t.style.height, mh: t.style.maxHeight });
      t.style.overflow = 'visible'; t.style.height = t.scrollHeight + 'px'; t.style.maxHeight = 'none';
    };
    expand(el);
    let node: HTMLElement | null = el.parentElement;
    while (node && node !== document.body) {
      const cs = window.getComputedStyle(node);
      if (['hidden', 'auto', 'scroll'].includes(cs.overflow) || ['hidden', 'auto', 'scroll'].includes(cs.overflowY)) expand(node);
      node = node.parentElement;
    }
    await new Promise(r => setTimeout(r, 80));
    try {
      return await html2canvas(el, { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false });
    } finally {
      saved.forEach(s => { s.t.style.overflow = s.ov; s.t.style.height = s.h; s.t.style.maxHeight = s.mh; });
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
    if (value === null || value === undefined || value === '') return '-';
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
    const MEAS_W = 85;
    const measCount = cols.filter(c => c.type === 'measure').length;
    const dimCount  = cols.filter(c => c.type === 'dimension').length;
    const totalMeasW = measCount * MEAS_W;
    const dimW = dimCount > 0 ? Math.max(60, (tableW - totalMeasW) / dimCount) : tableW / cols.length;
    const styles: Record<number, object> = {};
    cols.forEach((col, i) => {
      styles[i] = col.type === 'measure' ? { halign: 'right' as const, cellWidth: MEAS_W } : { halign: 'left' as const, cellWidth: dimW };
    });
    return styles;
  }
}
