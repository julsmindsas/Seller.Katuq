import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '../../shared/shared.module';
import { DashboardRoutingModule } from './dashboard-routing.module';

import { LegacyDashboardComponent } from './legacy-dashboard.component';
import { DashboardHomeComponent } from './home/dashboard-home.component';
import { ReportBuilderComponent } from './builder/report-builder.component';
import { ReportVizModule } from '../../shared/report-viz/report-viz.module';
import { ReportViewComponent } from './view/report-view.component';
import { PorRevisarComponent } from './por-revisar/por-revisar.component';
import { AsistenteComponent } from './asistente/asistente.component';
import { CuadreComponent } from './cuadre/cuadre.component';
import { TableroComponent } from './tablero/tablero.component';
import { RentabilidadComponent } from './rentabilidad/rentabilidad.component';
import { PreguntarOpttiaComponent } from './preguntar/preguntar-opttia.component';
import { ReportesFijadosComponent } from './fijados/reportes-fijados.component';
import { EnviosComponent } from './envios/envios.component';
import { AvisoFrescuraComponent } from './guia/aviso-frescura.component';
import { AyudaCampoComponent } from './guia/ayuda-campo.component';
import { RecorridoReportesComponent } from './guia/recorrido-reportes.component';

import { NgSelectModule } from '@ng-select/ng-select';
import { NgxHotkeysModule } from '@balticcode/ngx-hotkeys';
import { GalleryModule } from '@ks89/angular-modal-gallery';
import { NgxDatatableModule } from '@swimlane/ngx-datatable';
import { ArchwizardModule } from 'angular-archwizard';
import { NgxStarRatingModule } from 'ngx-star-rating';
import { CalendarModule } from 'primeng/calendar';
import { MultiSelectModule } from 'primeng/multiselect';
import { SliderModule } from 'primeng/slider';
import { TableModule } from 'primeng/table';
import { TabViewModule } from 'primeng/tabview';
import { ToastModule } from 'primeng/toast';
import { TreeSelectModule } from 'primeng/treeselect';
import { NgxEchartsModule } from 'ngx-echarts';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { AnaliticaService } from '../../shared/services/dashboard/analiticas.services';
import { AnalyticsService } from '../../shared/services/dashboard/analytics.service';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SharedModule,
    DashboardRoutingModule,
    NgSelectModule,
    NgxDatatableModule,
    TabViewModule,
    ArchwizardModule,
    TreeSelectModule,
    SliderModule,
    GalleryModule,
    CalendarModule,
    NgxHotkeysModule.forRoot(),
    NgxStarRatingModule,
    TableModule,
    MultiSelectModule,
    ToastModule,
    DragDropModule,
    ReportVizModule,
    NgxEchartsModule.forRoot({
      echarts: () => import('echarts'),
    }),
  ],
  declarations: [
    LegacyDashboardComponent,
    DashboardHomeComponent,
    ReportBuilderComponent,
    ReportViewComponent,
    PorRevisarComponent,
    AyudaCampoComponent,
    RecorridoReportesComponent,
    CuadreComponent,
    TableroComponent,
    RentabilidadComponent,
    AvisoFrescuraComponent,
    AsistenteComponent,
    PreguntarOpttiaComponent,
    ReportesFijadosComponent,
    EnviosComponent,
  ],
})
export class DashboardModule {}
