import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { MiRutaComponent } from './mi-ruta.component';
import { VisitaComponent } from './visita.component';
import { LiquidacionComponent } from './liquidacion.component';
import { RepartoComponent } from './reparto.component';
import { TableroComponent } from './tablero.component';
import { ConfiguracionComponent } from './configuracion.component';
import { AyudaComponent } from './ayuda.component';

/**
 * Ventas TAT (tienda a tienda). Módulo propio y cargado bajo demanda: solo se baja cuando alguien entra a estas pantallas.
 * La bandera `routeSales` y el rol del menú deciden quién lo ve; el servidor es quien manda (403 si la función está apagada).
 */
const routes: Routes = [
  { path: '', component: MiRutaComponent },
  { path: 'visita/:id', component: VisitaComponent },
  { path: 'liquidacion/:id', component: LiquidacionComponent },
  { path: 'reparto', component: RepartoComponent },
  { path: 'tablero', component: TableroComponent },
  { path: 'configuracion', component: ConfiguracionComponent },
  { path: 'ayuda', component: AyudaComponent },
];

@NgModule({
  declarations: [MiRutaComponent, VisitaComponent, LiquidacionComponent, RepartoComponent, TableroComponent, ConfiguracionComponent, AyudaComponent],
  imports: [CommonModule, FormsModule, RouterModule.forChild(routes)],
})
export class VentasTatModule {}
