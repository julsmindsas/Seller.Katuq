import { NgModule } from "@angular/core";
import { Routes, RouterModule } from "@angular/router";
import { CrearVentasComponent } from "./crear-ventas/crear-ventas.component";
import { VentaAsistidaUnicaComponent } from "./venta-asistida-unica/venta-asistida-unica.component";
import { VistaVentaGuard } from "./selector-vista-venta/selector-vista-venta.component";
import { ClientesComponent } from "./clientes/clientes.component";
import { ListOrdersComponent } from "./list/list.component";
import { ClientesListaComponent } from "./clientes/lista/clientes-lista.component";
import { ClientesCorporativosComponent } from "./clientes/corporativos/clientes-corporativos.component";
import { CargaVentasComponent } from "./carga-ventas/carga-ventas.component";
import { PosComponent } from "./pos2/pos.component";
import { SuscripcionesListaComponent } from "./suscripciones/suscripciones-lista.component";

const routes: Routes = [
  {
    path: "crear-ventas",
    component: CrearVentasComponent,
  },
  {
    path: "venta-asistida",
    component: VentaAsistidaUnicaComponent,
    // Ticket 1168: desde el menú abre la vista que el vendedor eligió (rápida o por pasos).
    canActivate: [VistaVentaGuard],
  },
  {
    path: "clientes",
    component: ClientesComponent,
  },
  {
    path: "pedidos",
    component: ListOrdersComponent,
  },
  {
    // Tickets 1230 y 1235: suscripciones de los pedidos (botón en Todos los pedidos; sin entrada nueva en el menú).
    path: "suscripciones",
    component: SuscripcionesListaComponent,
  },
  {
    path: "clienteslista",
    component: ClientesListaComponent,
  },
  {
    path: "clientes-corporativos",
    component: ClientesCorporativosComponent,
  },
  {
    path: "carga-ventas",
    component: CargaVentasComponent,
  },
  {
    path: "ventas-pos",
    component: PosComponent,
  },
  {
    // Ventas TAT (tienda a tienda): módulo propio, cargado bajo demanda. Detrás de la bandera `routeSales`.
    path: "ruta-tat",
    loadChildren: () => import("../ventas-tat/ventas-tat.module").then((m) => m.VentasTatModule),
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class VentasRoutingModule {}
