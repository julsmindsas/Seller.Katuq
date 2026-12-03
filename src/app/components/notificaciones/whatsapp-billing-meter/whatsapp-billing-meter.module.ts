import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';

import { SharedModule } from '../../../shared/shared.module';
import { WhatsappBillingMeterComponent } from './whatsapp-billing-meter.component';

/**
 * Medidor de saldo de WhatsApp y SMS. Ticket 1660: en su propio módulo para mostrarlo también en
 * Integraciones › Canales de atención («Consumo y costos») sin moverlo de Configuración › Notificaciones.
 */
@NgModule({
  declarations: [WhatsappBillingMeterComponent],
  imports: [CommonModule, SharedModule],
  exports: [WhatsappBillingMeterComponent],
})
export class WhatsappBillingMeterModule {}
