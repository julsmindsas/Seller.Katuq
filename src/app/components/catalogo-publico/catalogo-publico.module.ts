import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { CatalogoPublicoRoutingModule } from "./catalogo-publico-routing.module";
import { CatalogoPublicoComponent } from "./catalogo-publico.component";
import { CatalogoPedidoComponent } from "./pedido/catalogo-pedido.component";
import { CatalogoKaiComponent } from "./asistente/catalogo-kai.component";
import { CopMonedaPipe } from "../../shared/pipes/cop-moneda.pipe";

@NgModule({
  imports: [CommonModule, FormsModule, CatalogoPublicoRoutingModule, CopMonedaPipe],
  declarations: [CatalogoPublicoComponent, CatalogoPedidoComponent, CatalogoKaiComponent],
})
export class CatalogoPublicoModule {}
