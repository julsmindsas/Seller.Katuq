import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  MetricaDefinicion,
  ReportColumn,
  ReportResult,
} from '../../components/dashboard/model/report-spec.interfaces';
import { ReportsService } from '../services/dashboard/reports.service';
import { metricaOficialDeColumna } from './metrica-oficial';

/**
 * Ícono (i) con la definición de una cifra (D-551 design D8, ticket 1346).
 *
 * No pinta nada si la columna no es una métrica del diccionario, si la cifra no se
 * calculó con la definición oficial (bandera `reportsOfficialMetrics` apagada) o si la
 * versión del diccionario no es la misma con la que se calculó. El texto sale tal cual
 * del backend (`GET /v1/reports/metricas`).
 */
@Component({
  selector: 'app-info-metrica',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="definicion$ | async as def">
      <button
        type="button"
        class="info-metrica"
        data-html2canvas-ignore
        [ngbPopover]="contenido"
        [popoverTitle]="def.nombre"
        container="body"
        placement="bottom-start bottom-end top-start top-end"
        autoClose="outside"
        [attr.aria-label]="'Qué incluye ' + def.nombre"
        (click)="$event.stopPropagation()"
      >
        <i class="fa fa-info-circle" aria-hidden="true"></i>
      </button>
      <ng-template #contenido>
        <div class="im-frase">{{ def.frase }}</div>
        <ng-container *ngIf="def.incluye && def.incluye.length">
          <div class="im-titulo">Incluye</div>
          <ul class="im-lista">
            <li *ngFor="let linea of def.incluye">{{ linea }}</li>
          </ul>
        </ng-container>
        <ng-container *ngIf="def.excluye && def.excluye.length">
          <div class="im-titulo">No incluye</div>
          <ul class="im-lista">
            <li *ngFor="let linea of def.excluye">{{ linea }}</li>
          </ul>
        </ng-container>
      </ng-template>
    </ng-container>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        vertical-align: middle;
      }
      .info-metrica {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        margin-left: 4px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: #8f8bab;
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
        transition: color 0.15s ease, background-color 0.15s ease;
      }
      .info-metrica:hover {
        color: #5f3fe0;
        background: #efe9ff;
      }
      .info-metrica:focus-visible {
        outline: 3px solid #7c5cff !important;
        outline-offset: 1px;
      }
      .im-frase {
        color: #211f3a;
        font-size: 13px;
        line-height: 1.45;
        letter-spacing: normal;
        text-transform: none;
        font-weight: 400;
        white-space: normal;
      }
      .im-titulo {
        margin-top: 10px;
        color: #8f8bab;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.5px;
        text-transform: uppercase;
      }
      .im-lista {
        margin: 4px 0 0;
        padding-left: 18px;
        color: #211f3a;
        font-size: 12.5px;
        line-height: 1.4;
        letter-spacing: normal;
        text-transform: none;
        font-weight: 400;
        white-space: normal;
      }
    `,
  ],
})
export class InfoMetricaComponent implements OnChanges {
  /** El resultado del reporte (de su `meta` sale la fuente y la versión de la regla). */
  @Input() result: ReportResult | null = null;
  /** La columna de medida junto a la que va el (i). */
  @Input() columna: ReportColumn | null = null;

  definicion$: Observable<MetricaDefinicion | null> = of(null);

  constructor(private readonly reports: ReportsService) {}

  ngOnChanges(): void {
    const id = metricaOficialDeColumna(this.result, this.columna);
    const version = this.result?.meta?.reglaVersion;
    if (!id || !version) {
      // Sin métrica oficial no se pide nada al backend.
      this.definicion$ = of(null);
      return;
    }
    this.definicion$ = this.reports.getMetricas().pipe(
      map((dicc) => {
        if (!dicc || dicc.reglaVersion !== version || !Array.isArray(dicc.metricas)) return null;
        return dicc.metricas.find((m) => m.id === id) || null;
      }),
    );
  }
}
