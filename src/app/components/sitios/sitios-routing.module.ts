import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { SitiosListaComponent } from "./lista/sitios-lista.component";
import { SitioEditorComponent } from "./editor/sitio-editor.component";
import { LeadsLandingComponent } from "./leads/leads-landing.component";
import { LeadsLandingGuard } from "./leads/leads-landing.guard";
import { RastreoSeoComponent } from "./rastreo/rastreo-seo.component";
import { EstudioNegocioComponent } from "./estudio-negocio/estudio-negocio.component";
import { EstudioNegocioGuard } from "./estudio-negocio/estudio-negocio.guard";

const routes: Routes = [
  { path: "", component: SitiosListaComponent },
  // Ticket 1175: misma lista, solo catálogos (entrada "Catálogos" del menú).
  { path: "catalogos", component: SitiosListaComponent, data: { tipo: "catalogo" } },
  // D-546: misma lista, solo landings (entrada "Landings" de Sitio web). La ve quien ve "Mis sitios".
  { path: "landings", component: SitiosListaComponent, data: { tipo: "landing" } },
  // D-633 (fase 1): bandeja de leads de las landings. Solo con la bandera landingsV2 (LeadsLandingGuard).
  { path: "leads", component: LeadsLandingComponent, canActivate: [LeadsLandingGuard], data: { title: "Leads de landing" } },
  // Tickets 1399 y 1397: rastreo por comercio, resultados de campañas y SEO/IA. Va ANTES de editor/:id.
  { path: "rastreo", component: RastreoSeoComponent, data: { title: "Rastreo y SEO" } },
  // «Qué vender»: Opttia estudia el mercado y busca proveedores (bandera estudioNegocio).
  { path: "estudio-negocio", component: EstudioNegocioComponent, canActivate: [EstudioNegocioGuard], data: { title: "Qué vender" } },
  // Ticket 1220: sin el botón flotante de Opttia, que tapaba la vista previa (el editor tiene "Con IA").
  { path: "editor/:id", component: SitioEditorComponent, data: { hideFloatingAssistant: true } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SitiosRoutingModule {}
