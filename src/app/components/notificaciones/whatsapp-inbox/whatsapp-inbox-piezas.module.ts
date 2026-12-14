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
import { PickerModule } from "@ctrl/ngx-emoji-mart";
import { WaPdfMiniaturaComponent } from "./adjuntos/wa-pdf-miniatura/wa-pdf-miniatura.component";
import { WaGaleriaComponent } from "./adjuntos/wa-galeria/wa-galeria.component";
import { WaCamaraComponent } from "./adjuntos/wa-camara/wa-camara.component";
import { WaUbicacionContactoComponent } from "./adjuntos/wa-ubicacion-contacto/wa-ubicacion-contacto.component";
import { WaEmojisComponent } from "./adjuntos/wa-emojis/wa-emojis.component";
import { WaCatalogosComponent } from "./adjuntos/wa-catalogos/wa-catalogos.component";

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
    // Ticket 1677: menú del clip, cámara, ubicación, contacto, emojis, galería y miniatura de PDF.
    WaPdfMiniaturaComponent,
    WaGaleriaComponent,
    WaCamaraComponent,
    WaUbicacionContactoComponent,
    WaEmojisComponent,
    // Compartir un catálogo de Katuq desde el cuadro de escribir.
    WaCatalogosComponent,
  ],
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, SharedModule, InboxCoreModule, TextoChatPipe, PickerModule],
  exports: [WhatsappThreadDetailComponent, WhatsappContactPanelComponent, PhoneMaskPipe],
})
export class WhatsappInboxPiezasModule {}
