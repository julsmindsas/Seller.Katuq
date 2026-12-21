import { Component, Input } from '@angular/core';
import { ReportColumn, ReportResult } from '../../components/dashboard/model/report-spec.interfaces';
import { calcularKpis, KpiCalculado, puntosDeTendencia, textoDeVariacion } from './kpi-calculo';
import { etiquetaDeFecha } from './formato-grafico';

interface KpiEnPantalla {
  label: string;
  value: string;
  col: ReportColumn;
  periodo: string | null;
  variacion: { clase: 'sube' | 'baja' | 'igual' | 'sinBase'; texto: string; flecha: string } | null;
  tendencia: string;
}

/**
 * Indicadores (ticket 1345, D-551 7.1): valor grande, variación contra el período anterior (↑ verde / ↓ rojo)
 * y mini tendencia cuando el resultado viene por fecha. Todo sale de `kpi-calculo.ts` (sin inventar cifras).
 */
@Component({
  selector: 'app-viz-kpi',
  template: `
    <div class="kpi-grid">
      <div *ngFor="let kpi of kpis" class="kpi-card">
        <div class="kpi-cabeza">
          <span class="kpi-label">{{ kpi.label }}</span>
          <app-info-metrica [result]="result" [columna]="kpi.col"></app-info-metrica>
        </div>
        <span class="kpi-value">{{ kpi.value }}</span>
        <span *ngIf="kpi.periodo" class="kpi-periodo">{{ kpi.periodo }}</span>
        <span *ngIf="kpi.variacion as v" class="kpi-variacion" [ngClass]="'kpi-' + v.clase">
          <i class="fa" [ngClass]="v.flecha" aria-hidden="true"></i>{{ v.texto }}
        </span>
        <svg *ngIf="kpi.tendencia" class="kpi-tendencia" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
          <polyline [attr.points]="kpi.tendencia" fill="none" stroke="#5F3FE0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
      <div *ngIf="kpis.length === 0" class="kpi-empty">
        <i class="fa fa-bar-chart" aria-hidden="true"></i>
        <strong>No hay datos para mostrar</strong> <!-- i18n-ignorar: texto nuevo, sin traducir -->
        <span>Cambia el período o los filtros y vuelve a ejecutar.</span> <!-- i18n-ignorar: texto nuevo, sin traducir -->
      </div>
    </div>
  `,
  styles: [
    `
      .kpi-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
        gap: 16px;
      }
      .kpi-card {
        background: #fff;
        border: 1px solid #ececf4;
        border-radius: 16px;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }
      .kpi-cabeza { display: flex; align-items: center; gap: 2px; min-width: 0; }
      .kpi-label {
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: #6b7280;
        font-weight: 600;
      }
      .kpi-value { font-size: 28px; font-weight: 600; color: #211f3a; overflow-wrap: anywhere; }
      .kpi-periodo { font-size: 12px; color: #6b7280; letter-spacing: normal; }
      .kpi-variacion { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; font-weight: 700; letter-spacing: normal; }
      .kpi-variacion i { color: inherit; font-size: 12px; }
      .kpi-sube { color: #1b6b3a; }
      .kpi-baja { color: #b3261e; }
      .kpi-igual, .kpi-sinBase { color: #6b7280; }
      .kpi-tendencia { width: 100%; height: 28px; margin-top: 4px; }
      .kpi-empty {
        grid-column: 1 / -1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding: 24px 12px;
        text-align: center;
        color: #6b7280;
        font-size: 13px;
        letter-spacing: normal;
      }
      .kpi-empty i { color: #5F3FE0; font-size: 24px; }
      .kpi-empty strong { color: #211f3a; font-size: 14px; }
    `,
  ],
})
export class VizKpiComponent {
  private _result: ReportResult | null = null;
  kpis: KpiEnPantalla[] = [];

  @Input() set result(r: ReportResult | null) {
    this._result = r;
    this.compute();
  }
  get result(): ReportResult | null {
    return this._result;
  }

  private compute(): void {
    this.kpis = calcularKpis(this._result).map((k) => this.enPantalla(k));
  }

  private enPantalla(k: KpiCalculado): KpiEnPantalla {
    const v = k.variacion;
    return {
      label: k.label,
      value: this.format(k.valor, k.col),
      col: k.col,
      periodo: k.periodo ? etiquetaDeFecha(k.periodo) : null,
      variacion: v
        ? {
            clase: v.direccion,
            texto: textoDeVariacion(v),
            flecha: v.direccion === 'sube' ? 'fa-arrow-up' : v.direccion === 'baja' ? 'fa-arrow-down' : 'fa-minus',
          }
        : null,
      tendencia: puntosDeTendencia(k.serie),
    };
  }

  private format(value: number | null, col: ReportColumn): string {
    if (value === null || value === undefined) {
      return '—';
    }
    if (col.format === 'currency') {
      return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value);
    }
    if (col.format === 'percent') {
      return `${(value * 100).toFixed(2)}%`;
    }
    return new Intl.NumberFormat('es-CO').format(value);
  }
}
