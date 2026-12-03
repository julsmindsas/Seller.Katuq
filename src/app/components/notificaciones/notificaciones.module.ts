import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

import { NotificacionesRoutingModule } from './notificaciones-routing.module';
import { NotificacionesComponent } from './notificaciones.component';
import { WhatsappBillingMeterModule } from './whatsapp-billing-meter/whatsapp-billing-meter.module';
import { SharedModule } from '../../shared/shared.module';


@NgModule({
    declarations: [
        NotificacionesComponent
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
