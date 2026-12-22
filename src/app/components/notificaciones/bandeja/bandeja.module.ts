import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslateModule } from "@ngx-translate/core";

import { SelectorEquipoModule } from "../../../shared/components/selector-equipo/selector-equipo.module";
import { InboxCoreModule } from "../inbox-core/inbox-core.module";
import { MetaInboxPiezasModule } from "../meta-inbox/meta-inbox-piezas.module";
import { WhatsappInboxPiezasModule } from "../whatsapp-inbox/whatsapp-inbox-piezas.module";
import { BandejaRoutingModule } from "./bandeja-routing.module";
import { BandejaShellComponent } from "./components/bandeja-shell/bandeja-shell.component";
import { BandejaListaComponent } from "./components/bandeja-lista/bandeja-lista.component";
import { BandejaInformesAjustesComponent } from "./components/bandeja-informes-ajustes/bandeja-informes-ajustes.component";
import { BandejaSupervisorAjustesComponent } from "./components/bandeja-supervisor-ajustes/bandeja-supervisor-ajustes.component";
import { BandejaMisAvisosComponent } from "./components/bandeja-mis-avisos/bandeja-mis-avisos.component";
import { BandejaAutomaticosAjustesComponent } from "./components/bandeja-automaticos-ajustes/bandeja-automaticos-ajustes.component";
import { BandejaSeguimientosAjustesComponent } from "./components/bandeja-seguimientos-ajustes/bandeja-seguimientos-ajustes.component";
import { BandejaConsentimientoAjustesComponent } from "./components/bandeja-consentimiento-ajustes/bandeja-consentimiento-ajustes.component";
import { BandejaEstadosAjustesComponent } from "./components/bandeja-estados-ajustes/bandeja-estados-ajustes.component";
import { BandejaCamposAjustesComponent } from "./components/bandeja-campos-ajustes/bandeja-campos-ajustes.component";
import { BandejaEntradasComponent } from "./components/bandeja-entradas/bandeja-entradas.component";
import { BandejaEnrutadoComponent } from "./components/bandeja-enrutado/bandeja-enrutado.component";
import { BandejaAjustesGestionComponent } from "./components/bandeja-ajustes-gestion/bandeja-ajustes-gestion.component";
import { BandejaMasivasComponent } from "./components/bandeja-masivas/bandeja-masivas.component";
import { BandejaEquipoComponent } from "./components/bandeja-equipo/bandeja-equipo.component";
import { BandejaColaEditorComponent } from "./components/bandeja-cola-editor/bandeja-cola-editor.component";
import { BandejaOpttiaAjustesComponent } from "./components/bandeja-opttia-ajustes/bandeja-opttia-ajustes.component";
import { BandejaWhatsappNegocioComponent } from "./components/bandeja-whatsapp-negocio/bandeja-whatsapp-negocio.component";
import { BandejaMotivosComponent } from "./components/bandeja-motivos/bandeja-motivos.component";
import { BandejaEtiquetasComponent } from "./components/bandeja-etiquetas/bandeja-etiquetas.component";
import { BandejaInformesComponent } from "./components/bandeja-informes/bandeja-informes.component";
import { BandejaRelacionadosComponent } from "./components/bandeja-relacionados/bandeja-relacionados.component";
import { BandejaRapidosComponent } from "./components/bandeja-rapidos/bandeja-rapidos.component";
import { BandejaAsesoresComponent } from "./components/bandeja-asesores/bandeja-asesores.component";
import { BandejaPuestaMarchaComponent } from "./components/bandeja-puesta-marcha/bandeja-puesta-marcha.component";

/**
 * Bandeja única (conv-bandeja-unica): todos los canales en una sola lista. Módulo lazy y pequeño: reutiliza
 * el detalle y la ficha de cada buzón (sus módulos de piezas) y no declara ninguno propio.
 *
 * Los servicios que usa (`BandejaService` y los de cada buzón) van en `providedIn: "root"`, no aquí: así
 * pasan por el interceptor de la sesión.
 */
@NgModule({
  declarations: [
    BandejaShellComponent,
    BandejaListaComponent,
    BandejaMasivasComponent,
    BandejaAjustesGestionComponent,
    BandejaEnrutadoComponent,
    BandejaCamposAjustesComponent,
    BandejaEstadosAjustesComponent,
    BandejaAutomaticosAjustesComponent,
    BandejaSeguimientosAjustesComponent,
    BandejaConsentimientoAjustesComponent,
    BandejaEntradasComponent,
    BandejaMisAvisosComponent,
    BandejaSupervisorAjustesComponent,
    BandejaInformesAjustesComponent,
    BandejaEquipoComponent,
    BandejaColaEditorComponent,
    BandejaMotivosComponent,
    BandejaWhatsappNegocioComponent,
    BandejaOpttiaAjustesComponent,
    BandejaEtiquetasComponent,
    BandejaRapidosComponent,
    BandejaAsesoresComponent,
    BandejaPuestaMarchaComponent,
    BandejaInformesComponent,
    BandejaRelacionadosComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    InboxCoreModule,
    SelectorEquipoModule,
    WhatsappInboxPiezasModule,
    MetaInboxPiezasModule,
    BandejaRoutingModule,
  ],
})
export class BandejaModule {}
