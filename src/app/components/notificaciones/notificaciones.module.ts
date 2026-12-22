import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

import { NotificacionesRoutingModule } from './notificaciones-routing.module';
import { NotificacionesComponent } from './notificaciones.component';
import { WhatsappBillingMeterModule } from './whatsapp-billing-meter/whatsapp-billing-meter.module';
import { AvisosWhatsappLineaComponent } from './avisos-whatsapp-linea/avisos-whatsapp-linea.component';
import { SharedModule } from '../../shared/shared.module';


@NgModule({
    declarations: [
        NotificacionesComponent,
        AvisosWhatsappLineaComponent
    ],
    imports: [
        CommonModule,
        RouterModule,
        NotificacionesRoutingModule,
        SharedModule,
        WhatsappBillingMeterModule
    ]
})
export class NotificacionesModule { }
