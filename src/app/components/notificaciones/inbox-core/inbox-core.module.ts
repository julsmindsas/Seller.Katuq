import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { RouterModule } from '@angular/router';
import { CopMonedaPipe } from '../../../shared/pipes/cop-moneda.pipe';

import { SelectorEquipoModule } from '../../../shared/components/selector-equipo/selector-equipo.module';
import { ChatDuenoComponent } from './chat-dueno/chat-dueno.component';
import { ChatCierreComponent } from './chat-cierre/chat-cierre.component';
import { ChatEtiquetasComponent } from './chat-etiquetas/chat-etiquetas.component';
import { ChatAyudaComponent } from './chat-ayuda/chat-ayuda.component';
import { ChatRapidosComponent } from './chat-rapidos/chat-rapidos.component';
import { ChatNotasComponent } from './chat-notas/chat-notas.component';
import { ChipLineaComponent } from './chip-linea/chip-linea.component';
import { ChatPedidoComponent } from './chat-pedido/chat-pedido.component';
import { ChatEtapaComponent } from './chat-etapa/chat-etapa.component';
import { ChatSupervisionComponent } from './chat-supervision/chat-supervision.component';
import { ChatCamposComponent } from './chat-campos/chat-campos.component';
import { ChatSeguimientosComponent } from './chat-seguimientos/chat-seguimientos.component';
import { ChatGestionComponent } from './chat-gestion/chat-gestion.component';
import { ChatEtiquetasClienteComponent } from './chat-etiquetas-cliente/chat-etiquetas-cliente.component';
import { ChatCasoAyudaComponent } from './chat-caso-ayuda/chat-caso-ayuda.component';

/**
 * Piezas de presentación compartidas por los buzones (D-437), sin depender del
 * canal: la franja de dueño del chat, las notas internas (D-725), la etiqueta de la línea y, en la fase E
 * (D-728), cerrar con motivo, etiquetas del chat y respuestas rápidas con comando. WhatsApp las
 * usa ya; Meta las adopta en el cambio de unificación de buzones.
 */
@NgModule({
  imports: [CommonModule, FormsModule, RouterModule, SelectorEquipoModule, TranslateModule, CopMonedaPipe, ChatCasoAyudaComponent],
  declarations: [
    ChatDuenoComponent,
    ChatNotasComponent,
    ChipLineaComponent,
    ChatCierreComponent,
    ChatEtiquetasComponent,
    ChatRapidosComponent,
    ChatAyudaComponent,
    ChatPedidoComponent,
    ChatEtiquetasClienteComponent,
    ChatGestionComponent,
    ChatEtapaComponent,
    ChatSupervisionComponent,
    ChatCamposComponent,
    ChatSeguimientosComponent,
  ],
  exports: [
    ChatDuenoComponent,
    ChatNotasComponent,
    ChipLineaComponent,
    ChatCierreComponent,
    ChatEtiquetasComponent,
    ChatRapidosComponent,
    ChatAyudaComponent,
    ChatPedidoComponent,
    ChatEtiquetasClienteComponent,
    ChatGestionComponent,
    ChatEtapaComponent,
    ChatSupervisionComponent,
    ChatCamposComponent,
    ChatSeguimientosComponent,
    ChatCasoAyudaComponent,
  ],
})
export class InboxCoreModule {}
