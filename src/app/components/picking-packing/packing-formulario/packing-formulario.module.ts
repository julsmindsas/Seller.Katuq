import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { PackingFormularioComponent } from './packing-formulario.component';

/**
 * El formulario de empaque, aparte para que Despachos lo use sin cargar todo el alistamiento
 * (openspec/changes/alistamiento-flujo-completo, D7).
 */
@NgModule({
  imports: [CommonModule, FormsModule, DialogModule],
  declarations: [PackingFormularioComponent],
  exports: [PackingFormularioComponent],
})
export class PackingFormularioModule {}
