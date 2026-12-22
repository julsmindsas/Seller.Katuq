import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslateModule } from "@ngx-translate/core";
import { PickerModule } from "@ctrl/ngx-emoji-mart";

import { WaEmojisComponent } from "./wa-emojis/wa-emojis.component";
import { WaCatalogosComponent } from "./wa-catalogos/wa-catalogos.component";
import { WaGaleriaComponent } from "./wa-galeria/wa-galeria.component";
import { WaCamaraComponent } from "./wa-camara/wa-camara.component";
import { ChatVentaComponent } from "./chat-venta/chat-venta.component";
import { OpttiaVotoComponent } from "./opttia-voto/opttia-voto.component";
import { WaFormularioComponent } from "./wa-formulario/wa-formulario.component";
import { OpttiaTranscripcionComponent } from "./opttia-transcripcion/opttia-transcripcion.component";

/**
 * Piezas del cuadro de escribir que no dependen del canal: emojis, compartir catálogo, galería de fotos del chat y
 * cámara del computador. Las usan el chat de WhatsApp y el de Instagram y Facebook, para que los dos tengan lo mismo
 * (antes solo estaban en WhatsApp). Nacieron en el buzón de WhatsApp (ticket 1677) y conservan su prefijo `wa-`.
 */
@NgModule({
  declarations: [WaEmojisComponent, WaCatalogosComponent, WaGaleriaComponent, WaCamaraComponent, ChatVentaComponent, OpttiaVotoComponent, WaFormularioComponent, OpttiaTranscripcionComponent],
  imports: [CommonModule, FormsModule, TranslateModule, PickerModule],
  exports: [WaEmojisComponent, WaCatalogosComponent, WaGaleriaComponent, WaCamaraComponent, ChatVentaComponent, OpttiaVotoComponent, WaFormularioComponent, OpttiaTranscripcionComponent],
})
export class ChatComunesModule {}
