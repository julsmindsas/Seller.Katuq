import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { SharedModule } from '../../shared/shared.module';
import { BillingComponent } from './billing.component';
import { ContactoCobroComponent } from './contacto-cobro.component';
import { ConsumoPlanComponent } from './consumo-plan/consumo-plan.component';
import { OperadorKatuqGuard, ParametrosCobroComponent } from './parametros-cobro.component';

const routes: Routes = [
  { path: '', component: BillingComponent },
  // Ticket 1619: precios, paquetes, canales y días de gracia; solo el equipo de Katuq (el servidor lo exige de nuevo).
  { path: 'parametros', component: ParametrosCobroComponent, canActivate: [OperadorKatuqGuard], data: { title: 'Parámetros del cobro' } }
];

@NgModule({
  declarations: [BillingComponent],
  imports: [
    CommonModule,
    RouterModule.forChild(routes),
    ButtonModule,
    TooltipModule,
    SharedModule,
    ContactoCobroComponent,
    ConsumoPlanComponent,
    ParametrosCobroComponent
  ]
})
export class BillingModule {}
