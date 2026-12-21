import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { CatalogosLinkListaComponent } from "./lista/catalogos-link-lista.component";
import { CatalogoLinkDetalleComponent } from "./detalle/catalogo-link-detalle.component";
import { CatalogoLinkPedidosComponent } from "./pedidos/catalogo-link-pedidos.component";

const routes: Routes = [
  { path: "", component: CatalogosLinkListaComponent },
  // KCAT-E7.1: bandeja de pedidos recibidos (antes de `:id` o se tomaría como un catálogo).
  { path: "pedidos", component: CatalogoLinkPedidosComponent },
  // `nuevo` lo atiende el mismo detalle en modo creación.
  { path: ":id", component: CatalogoLinkDetalleComponent },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CatalogosLinkRoutingModule {}
