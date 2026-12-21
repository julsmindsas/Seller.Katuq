import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { SharedModule } from '../../shared/shared.module';
import { ResultadoPagoComponent } from './resultado-pago.component';
import { MarcoComercioModule } from './marco-comercio.module';

/** Resultado de un pago en línea: `/pago/:id` (ticket 1648). */
@NgModule({
  imports: [CommonModule, FormsModule, TranslateModule, SharedModule, MarcoComercioModule, RouterModule.forChild([{ path: ':id', component: ResultadoPagoComponent }])],
  declarations: [ResultadoPagoComponent],
})
export class ResultadoPagoModule {}
