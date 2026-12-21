import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { LegacyDashboardComponent } from './legacy-dashboard.component';
import { DashboardHomeComponent } from './home/dashboard-home.component';
import { ReportBuilderComponent } from './builder/report-builder.component';
import { ReportViewComponent } from './view/report-view.component';
import { CuadreComponent } from './cuadre/cuadre.component';
import { PorRevisarComponent } from './por-revisar/por-revisar.component';

const routes: Routes = [
  { path: '', component: DashboardHomeComponent },
  { path: 'classic', component: LegacyDashboardComponent },
  { path: 'builder', component: ReportBuilderComponent },
  { path: 'builder/:id', component: ReportBuilderComponent },
  { path: 'view/:id', component: ReportViewComponent },
  // D-551 D8 (ticket 1346): solo con reportsOfficialMetrics; la pantalla revisa la bandera antes de llamar.
  { path: 'por-revisar', component: PorRevisarComponent },
  // Ticket 1346: la venta del mes contra la facturación, con la diferencia por causa.
  { path: 'cuadre', component: CuadreComponent },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class DashboardRoutingModule {}
