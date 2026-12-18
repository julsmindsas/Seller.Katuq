import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PickingPackingRoutingModule } from './picking-packing-routing.module';
import { PackingFormularioModule } from './packing-formulario/packing-formulario.module';
import { AlistamientoListaComponent } from './alistamiento-lista/alistamiento-lista.component';
import { PickingHojaComponent } from './picking-hoja/picking-hoja.component';
import { PackingPaginaComponent } from './packing-pagina/packing-pagina.component';

/** Alistamiento: lista para alistar, hoja de picking y empaque (openspec/changes/alistamiento-flujo-completo). */
@NgModule({
  imports: [CommonModule, FormsModule, PickingPackingRoutingModule, PackingFormularioModule],
  declarations: [AlistamientoListaComponent, PickingHojaComponent, PackingPaginaComponent],
})
export class PickingPackingModule {}
