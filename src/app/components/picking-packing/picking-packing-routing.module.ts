import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PickingAlistamientoGuard } from './picking-alistamiento.guard';
import { AlistamientoListaComponent } from './alistamiento-lista/alistamiento-lista.component';
import { PickingHojaComponent } from './picking-hoja/picking-hoja.component';
import { PackingPaginaComponent } from './packing-pagina/packing-pagina.component';

const routes: Routes = [
  {
    // El alistamiento nace apagado: todas las rutas del módulo (picking y packing) piden la
    // bandera `pickingAlistamiento` de la empresa. Ver picking-alistamiento.guard.ts.
    path: '',
    canActivate: [PickingAlistamientoGuard],
    children: [
      {
        path: 'picking',
        children: [
          { path: '', component: AlistamientoListaComponent, data: { modo: 'picking' } },
          { path: ':ordenId', component: PickingHojaComponent },
        ],
      },
      {
        path: 'packing',
        children: [
          { path: '', component: AlistamientoListaComponent, data: { modo: 'packing' } },
          { path: ':ordenId', component: PackingPaginaComponent },
        ],
      },
      { path: '', pathMatch: 'full', redirectTo: 'picking' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PickingPackingRoutingModule {}
