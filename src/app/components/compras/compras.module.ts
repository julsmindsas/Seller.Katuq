import { CopMonedaPipe } from '../../shared/pipes/cop-moneda.pipe';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';

import { ProveedoresComponent } from './proveedores/proveedores.component';
import { ReposicionComponent } from './reposicion/reposicion.component';
import { ProductosProveedoresComponent } from './productos-proveedores/productos-proveedores.component';
import { ProveedoresDelProductoComponent } from './proveedores-del-producto/proveedores-del-producto.component';
import { ImagenProductoPipe } from '../../shared/pipes/imagen-producto.pipe';

/**
 * Compras — dominio propio, separado de Inventarios.
 *
 * Vive aparte por la misma razón que en el backend: al recibir mercancía,
 * compras escribe el costo del producto, y mezclarlo con inventario borronea la
 * frontera que el contrato protege.
 */
const routes: Routes = [
  { path: 'proveedores', component: ProveedoresComponent },
  { path: 'reposicion', component: ReposicionComponent },
  // D-826 (ticket 1707): quién surte cada producto. Detrás de `comprasV2`.
  { path: 'productos-proveedores', component: ProductosProveedoresComponent },
];

@NgModule({
  declarations: [ProveedoresComponent, ReposicionComponent, ProductosProveedoresComponent],
  imports: [ProveedoresDelProductoComponent, CopMonedaPipe, CommonModule, FormsModule, RouterModule.forChild(routes), ImagenProductoPipe],
})
export class ComprasModule {}
