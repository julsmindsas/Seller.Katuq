import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { SharedModule } from '../../shared/shared.module';
import { CuentaClienteComponent } from './cuenta-cliente.component';
import { MarcoComercioModule } from './marco-comercio.module';

/** Cuenta del cliente del comercio: `/mi-cuenta/:token` (ticket 1282). */
@NgModule({
  imports: [CommonModule, FormsModule, TranslateModule, SharedModule, MarcoComercioModule, RouterModule.forChild([{ path: ':token', component: CuentaClienteComponent }])],
  declarations: [CuentaClienteComponent],
})
export class CuentaClienteModule {}
