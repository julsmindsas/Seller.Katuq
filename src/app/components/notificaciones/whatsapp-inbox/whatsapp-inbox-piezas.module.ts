import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
// Sin RouterModule los enlaces de la ficha del chat («Ver ficha del cliente», los pedidos) no navegaban.
import { RouterModule } from "@angular/router";

import { SharedModule } from "../../../shared/shared.module";
import { InboxCoreModule } from "../inbox-core/inbox-core.module";
import { TextoChatPipe } from "../inbox-core/formato/texto-chat.pipe";

import { WhatsappThreadDetailComponent } from "./components/whatsapp-thread-detail/whatsapp-thread-detail.component";
import { WhatsappContactPanelComponent } from "./components/whatsapp-contact-panel/whatsapp-contact-panel.component";
import { PhoneMaskPipe } from "./pipes/phone-mask.pipe";
import { WaAdjuntoVistaComponent } from "./adjuntos/wa-adjunto-vista/wa-adjunto-vista.component";
import { WaAdjuntarComponent } from "./adjuntos/wa-adjuntar/wa-adjuntar.component";
import { WaPdfMiniaturaComponent } from "./adjuntos/wa-pdf-miniatura/wa-pdf-miniatura.component";
import { ChatComunesModule } from "./adjuntos/chat-comunes.module";
import { WaUbicacionContactoComponent } from "./adjuntos/wa-ubicacion-contacto/wa-ubicacion-contacto.component";

/**
 * Piezas del buzón de WhatsApp que otras pantallas pueden reutilizar sin traer
 * el buzón entero (ni sus rutas): el detalle del chat, el panel de contacto y
 * el pipe que enmascara teléfonos. `WhatsappInboxModule` las importa y la
 * bandeja única (conv-bandeja-unica) las importa igual. Los archivos del chat (ver y adjuntar, solo con la
 * bandeja única) van aquí porque los usa el detalle.
 */
@NgModule({
  declarations: [
    WhatsappThreadDetailComponent,
    WhatsappContactPanelComponent,
    PhoneMaskPipe,
    WaAdjuntoVistaComponent,
    WaAdjuntarComponent,
    // Ticket 1677: menú del clip, ubicación, contacto y miniatura de PDF. Emojis, catálogo, galería y cámara están en
    // ChatComunesModule porque también los usa el chat de Instagram y Facebook.
    WaPdfMiniaturaComponent,
    WaUbicacionContactoComponent,
  ],
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, SharedModule, InboxCoreModule, TextoChatPipe, ChatComunesModule],
  exports: [WhatsappThreadDetailComponent, WhatsappContactPanelComponent, PhoneMaskPipe],
})
export class WhatsappInboxPiezasModule {}
