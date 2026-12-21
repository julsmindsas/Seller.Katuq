import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { MisComerciosComponent } from './mis-comercios.component';
import { AccesosAgenciaComponent } from './accesos.component';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'comercios' },
  { path: 'comercios', component: MisComerciosComponent, data: { title: 'Mis comercios' } },
  { path: 'accesos', component: AccesosAgenciaComponent, data: { title: 'Accesos de agencia' } },
];

/** Modo agencia (ticket 1253): «Mis comercios» (la agencia) y «Accesos de agencia» (el comercio). */
@NgModule({
  imports: [CommonModule, FormsModule, RouterModule.forChild(routes)],
  declarations: [MisComerciosComponent, AccesosAgenciaComponent],
})
export class AgenciaModule {}
