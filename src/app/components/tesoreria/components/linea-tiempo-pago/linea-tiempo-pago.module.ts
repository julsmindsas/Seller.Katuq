import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

import { LineaTiempoPagoComponent, HistorialPagoModalComponent } from './linea-tiempo-pago.component';

/**
 * Ticket 1455: la línea de tiempo de los pagos en un módulo pequeño, para usarla en Tesorería y en el detalle
 * del pedido de Ventas sin duplicarla ni cargar todo Tesorería. Solo lee; el servidor exige los roles de Tesorería.
 */
@NgModule({
  declarations: [LineaTiempoPagoComponent, HistorialPagoModalComponent],
  imports: [CommonModule, TranslateModule],
  exports: [LineaTiempoPagoComponent, HistorialPagoModalComponent],
})
export class LineaTiempoPagoModule {}
