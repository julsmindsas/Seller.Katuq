import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ConsolaPlataformaComponent } from './consola-plataforma.component';
import { PautaCampanasComponent } from './pauta-campanas/pauta-campanas.component';
import { ConstructorMetricasComponent } from './constructor-metricas/constructor-metricas.component';
import { RondasUsabilidadComponent } from './rondas-usabilidad/rondas-usabilidad.component';

/**
 * D-856 — Las herramientas que solo tenía la consola anterior (cuentas con plan, estado y bloqueo; cobros del
 * mes; registros por campaña de pauta; constructor web) viven ahora dentro de `/plataforma`. Este módulo solo
 * las declara para que la consola de plataforma las monte en sus rutas; no cambia su lógica.
 */
@NgModule({
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, RondasUsabilidadComponent],
  declarations: [ConsolaPlataformaComponent, PautaCampanasComponent, ConstructorMetricasComponent],
  exports: [ConsolaPlataformaComponent, PautaCampanasComponent, ConstructorMetricasComponent],
})
export class ConsolaCuentasModule {}
