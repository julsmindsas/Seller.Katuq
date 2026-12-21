import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { ReportResult, SavedReport, VizType } from '../model/report-spec.interfaces';
import { aplicarFechas } from '../model/spec-periodo';

interface Fijado { reporte: SavedReport; result: ReportResult | null; viz: VizType; error: boolean }

/**
 * Reportes fijados en el tablero (ticket 1341): los que cada persona dejó con «Fijar en el tablero». Cada uno se calcula
 * con el motor de siempre y el período con el que se guardó; con un clic se abre completo o se quita del tablero.
 */
@Component({
  selector: 'app-reportes-fijados',
  templateUrl: './reportes-fijados.component.html',
  styleUrls: ['./reportes-fijados.component.scss'],
})
export class ReportesFijadosComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  fijados: Fijado[] = [];
  cargando = false;

  constructor(private readonly reports: ReportsService, private readonly router: Router) {}

  ngOnInit(): void { this.cargar(); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  /** Se llama de nuevo cuando la persona fija algo desde la caja de preguntas. */
  cargar(): void {
    this.cargando = true;
    this.reports.list().pipe(takeUntil(this.destroy$), catchError(() => of([] as SavedReport[]))).subscribe((lista) => {
      const fijos = (lista || []).filter((r) => r.esFijado && r.id).slice(0, 6);
      if (!fijos.length) { this.fijados = []; this.cargando = false; return; }
      forkJoin(fijos.map((r) => this.reports.runQuery(this.specDe(r)).pipe(catchError(() => of(null))))).pipe(takeUntil(this.destroy$)).subscribe((resultados) => {
        this.fijados = fijos.map((reporte, i) => {
          const result = resultados[i];
          const tipo = (reporte.viz?.type || 'table') as VizType;
          const viz: VizType = !result ? 'table' : tipo === 'kpi' && result.rows.length > 1 ? 'bar' : (['table', 'bar', 'line', 'kpi'].includes(tipo) ? tipo : 'table');
          return { reporte, result, viz, error: !result };
        });
        this.cargando = false;
      });
    });
  }

  private specDe(r: SavedReport) {
    const base = r.spec.periodo?.base === 'creacion' ? 'creacion' : 'entrega';
    const f = aplicarFechas(r.spec.filters || [], { id: r.source, dimensions: [] }, r.dateFrom || '', r.dateTo || '', base);
    const { periodo: _anterior, ...resto } = r.spec;
    return { ...resto, etiquetasNegocio: true, filters: f.filters, periodo: f.periodo ?? r.spec.periodo };
  }

  abrir(f: Fijado): void { if (f.reporte.id) this.router.navigate(['/dashboards/view', f.reporte.id]); }

  quitar(f: Fijado): void {
    if (!f.reporte.id) return;
    this.reports.setFijado(f.reporte.id, false).pipe(takeUntil(this.destroy$)).subscribe(() => (this.fijados = this.fijados.filter((x) => x !== f)));
  }
}
