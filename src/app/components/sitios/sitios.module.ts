import { CatalogoEmbudoComponent } from "./embudo/catalogo-embudo.component";
import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslateModule } from "@ngx-translate/core";
import { DragDropModule } from "@angular/cdk/drag-drop";
import { SitiosRoutingModule } from "./sitios-routing.module";
import { SitiosListaComponent } from "./lista/sitios-lista.component";
import { SitioEditorComponent } from "./editor/sitio-editor.component";
import { SelectorProductosModule } from "./selector-productos/selector-productos.module";
import { MarcaComponent } from "./marca/marca.component";
import { MetricasComponent } from "./metricas/metricas.component";
import { LeadsLandingComponent } from "./leads/leads-landing.component";
import { EstudioNegocioComponent } from "./estudio-negocio/estudio-negocio.component";
import { TiendaEnUnPasoComponent } from "./tienda-en-un-paso/tienda-en-un-paso.component";
import { SitioRenderModule } from "../sitio-render/sitio-render.module";
import { AlBodyModule } from "../../shared/directives/al-body.module";
import { FotosUniformesComponent } from "../productos/fotos-uniformes/fotos-uniformes.component";
import { PresentacionSitioComponent } from "./editor/presentacion/presentacion-sitio.component";
import { RastreoSeoComponent } from "./rastreo/rastreo-seo.component";
import { PanelesSitioModule } from "./editor/paneles/paneles-sitio.module";
import { ComentariosSitioComponent } from "./editor/comentarios/comentarios-sitio.component";
import { EditorFotosComponent } from "./editor/editor-fotos/editor-fotos.component";
import { AgenciaBannerComponent } from "../agencia/agencia-banner.component";

/**
 * Editor de landings y tiendas. La vista previa reusa `SitioRenderModule`, el
 * mismo render de la página pública.
 *
 * `appAlBody` y el selector de productos viven en módulos pequeños propios
 * (no en SharedModule, para no arrastrar todo el chrome): las campañas de
 * correo de Marketing también los usan (D-318).
 */
@NgModule({
  // FotosUniformesComponent (standalone): «Uniformar fotos» desde el editor (TX-37 · 7.12).
  // PanelesSitioModule: los paneles del diseño nuevo que monta `<app-panel-sitio>` (PLAN-V2 T03, paneles/registro.ts).
  imports: [CommonModule, FormsModule, TranslateModule, DragDropModule, SitiosRoutingModule, SitioRenderModule, SelectorProductosModule, AlBodyModule, FotosUniformesComponent, PanelesSitioModule, AgenciaBannerComponent, CatalogoEmbudoComponent, EditorFotosComponent],
  declarations: [
    SitiosListaComponent,
    SitioEditorComponent,
    MarcaComponent,
    MetricasComponent,
    // Bandeja «Leads de landing» (D-633, fase 1; bandera landingsV2).
    LeadsLandingComponent,
    RastreoSeoComponent,
    // «Qué vender»: estudio de mercado y proveedores con Opttia (bandera estudioNegocio).
    EstudioNegocioComponent,
    // Tienda en minutos con IA, en un solo paso (bandera singleStepStore). Solo se dibuja
    // cuando SitiosListaComponent lo pide con la bandera prendida.
    TiendaEnUnPasoComponent,
    // KCAT-E5 (ticket 1392): «Tema y modo» del editor.
    PresentacionSitioComponent,
    // Ticket 1253: comentarios internos y «Pedir aprobación» del editor.
    ComentariosSitioComponent,
  ],
})
export class SitiosModule {}
