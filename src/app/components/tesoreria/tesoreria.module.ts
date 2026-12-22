import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AngularFireStorageModule } from '@angular/fire/compat/storage';

// PrimeNG
import { TableModule } from 'primeng/table';
import { TabViewModule } from 'primeng/tabview';
import { TooltipModule } from 'primeng/tooltip';

import { SharedModule } from '../../shared/shared.module';
import { TesoreriaRoutingModule } from './tesoreria-routing.module';

// Página
import { GestionPagosComponent } from './gestion-pagos/gestion-pagos.component';

// Sub-componentes
import { TablaPagosPedidosComponent } from './components/tabla-pagos-pedidos/tabla-pagos-pedidos.component';
import { HistorialPagosComponent } from './components/historial-pagos/historial-pagos.component';
import { AlertasTesoreriaComponent } from './components/alertas-tesoreria/alertas-tesoreria.component';
import { DevolucionesPagoComponent } from './components/devoluciones-pago/devoluciones-pago.component';

// Modales
import { RevisarPagoComponent } from './components/revisar-pago/revisar-pago.component';
import { CorregirPagoComponent } from './components/corregir-pago/corregir-pago.component';
import { RegistrarPagoComponent } from './components/registrar-pago/registrar-pago.component';
import { AjustesComprobanteComponent } from './components/ajustes-comprobante/ajustes-comprobante.component';
import { AjusteAlPesoComponent } from './components/ajuste-al-peso/ajuste-al-peso.component';
import { RecibosSiigoComponent } from './components/recibos-siigo/recibos-siigo.component';
import { CambiarEstadoPagoComponent } from './components/cambiar-estado-pago/cambiar-estado-pago.component';
// Ticket 1455: la línea de tiempo vive en su módulo pequeño (también la usa el detalle del pedido de Ventas).
import { LineaTiempoPagoModule } from './components/linea-tiempo-pago/linea-tiempo-pago.module';

/**
 * Spec 013 — Tesorería MVP. Módulo lazy del área de tesorería.
 * Se registra con AuthGuard en shared/routes/routes.ts bajo el path "tesoreria".
 */
@NgModule({
  declarations: [
    GestionPagosComponent,
    TablaPagosPedidosComponent,
    HistorialPagosComponent,
    AlertasTesoreriaComponent,
    DevolucionesPagoComponent,
    RevisarPagoComponent,
    CorregirPagoComponent,
    RegistrarPagoComponent,
    AjustesComprobanteComponent,
    AjusteAlPesoComponent,
    RecibosSiigoComponent,
    CambiarEstadoPagoComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SharedModule,
    TesoreriaRoutingModule,
    TableModule,
    TabViewModule,
    TooltipModule,
    AngularFireStorageModule,
    LineaTiempoPagoModule,
  ],
})
export class TesoreriaModule {}
