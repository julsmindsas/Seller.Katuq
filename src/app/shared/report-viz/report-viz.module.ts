import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { NgxEchartsModule } from 'ngx-echarts';
import { TranslateModule } from '@ngx-translate/core';
import { VizKpiComponent } from './viz-kpi.component';
import { VizTableComponent } from './viz-table.component';
import { VizChartComponent } from './viz-chart.component';
import { InfoMetricaComponent } from './info-metrica.component';
import { CantidadBarrasComponent } from './cantidad-barras.component';

/**
 * Widgets que dibujan un `ReportResult` del motor de reportes (KPI, tabla/pivote y
 * gráfica). Nacieron en el constructor de reportes; viven aquí para que otras
 * pantallas (Satisfacción de clientes, D-483) los usen sin copiarlos.
 */
@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    NgbPopoverModule,
    TranslateModule,
    NgxEchartsModule.forRoot({
      echarts: () => import('echarts'),
    }),
  ],
  declarations: [VizKpiComponent, VizTableComponent, VizChartComponent, InfoMetricaComponent, CantidadBarrasComponent],
  exports: [VizKpiComponent, VizTableComponent, VizChartComponent, InfoMetricaComponent, CantidadBarrasComponent],
})
export class ReportVizModule {}
