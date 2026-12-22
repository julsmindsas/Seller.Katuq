import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '../../shared/shared.module';
import { NgxDatatableModule } from '@swimlane/ngx-datatable';
import { ProductosRoutingModule } from './prductos-rounting.module';
import { ProductosComponent } from './productos.component';
import { AngularFireModule } from '@angular/fire/compat';
import { environment } from 'src/environments/environment';
import { AngularFireStorageModule } from '@angular/fire/compat/storage';
import { NgbActiveModal, NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { ProductDetailsComponent } from './product-details/product-details.component'
import { GalleryModule, ModalGalleryService } from '@ks89/angular-modal-gallery';
import { TableModule } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { ImportModalModule } from '../../shared/components/import-modal/import-modal.module';

import 'hammerjs';
import 'mousetrap';
import { ImagenProductoPipe } from '../../shared/pipes/imagen-producto.pipe';
import { FotosUniformesComponent } from './fotos-uniformes/fotos-uniformes.component';
import { ProveedoresDelProductoComponent } from '../compras/proveedores-del-producto/proveedores-del-producto.component';
import { ImportarFotosReferenciaComponent } from './importar-fotos-referencia/importar-fotos-referencia.component';
@NgModule({
  imports: [
    ImagenProductoPipe,
    // D-501: diálogo standalone «Uniformar fotos».
    FotosUniformesComponent,
    // Ticket 1425: importar fotos por la referencia del nombre del archivo.
    ImportarFotosReferenciaComponent,
    // D-875: quién vende el producto, en su ficha.
    ProveedoresDelProductoComponent,
    CommonModule,
    SharedModule,
    ProductosRoutingModule,
    NgbModule,
    NgxDatatableModule,
    AngularFireModule.initializeApp(environment.firebase),
    AngularFireStorageModule,
    NgbModule,
    GalleryModule,
    TableModule,
    DialogModule,
    ImportModalModule
  ],
  declarations: [ProductosComponent, ProductDetailsComponent],
  providers: [NgbActiveModal, ModalGalleryService]
})
export class ProductosModule { }

