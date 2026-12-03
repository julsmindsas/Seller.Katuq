import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { WhatsappBillingMeterModule } from '../../notificaciones/whatsapp-billing-meter/whatsapp-billing-meter.module';
import { CanalesAtencionComponent } from './canales-atencion.component';

/**
 * Integraciones › Canales de atención (ticket 1660): la configuración de los chats en un solo lugar. Es una
 * pantalla de tarjetas que abre las pantallas de configuración que ya existían, sin reescribirlas.
 * El permiso es el de «Conexiones» (`inheritsPermissionFrom` en nav.service.ts); la ruta la registra
 * `shared/routes/routes.ts` con su AuthGuard.
 */
@NgModule({
  declarations: [CanalesAtencionComponent],
  imports: [
    CommonModule,
    TranslateModule,
    WhatsappBillingMeterModule,
    RouterModule.forChild([{ path: '', component: CanalesAtencionComponent }]),
  ],
})
export class CanalesAtencionModule {}
