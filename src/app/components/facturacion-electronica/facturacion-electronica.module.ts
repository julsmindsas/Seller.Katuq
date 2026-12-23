import { EnablementComponent } from './habilitacion/enablement.component';
import { DianResolutionsComponent } from './resoluciones/dian-resolutions.component';
import { SupportDocumentsComponent } from './soporte/support-documents.component';
import { ReceivedInvoicesComponent } from './recibidas/received-invoices.component';
import { RadianEventsComponent, RadianSummaryComponent } from './radian/radian-events.component';
import { AlBodyModule } from '../../shared/directives/al-body.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '../../shared/shared.module';
import { FacturacionElectronicaRoutingModule } from './facturacion-electronica-routing.module';
import { FacturacionElectronicaComponent } from './facturacion-electronica.component';
import { InvoiceComposerComponent } from './composer/invoice-composer.component';
import { ManualInvoiceFormComponent } from './composer/manual-invoice-form.component';
import { InvoiceOrderPickerComponent } from './composer/invoice-order-picker.component';
import { InvoiceCustomerPickerComponent } from './composer/invoice-customer-picker.component';
import { ClientesSharedModule } from '../ventas/clientes/clientes-shared.module';
import { InvoiceConceptPickerComponent } from './composer/invoice-concept-picker.component';
import { InvoiceDraftsComponent } from './composer/invoice-drafts.component';
import { InvoiceMembresiasComponent } from './composer/invoice-membresias.component';
import { InvoicingTrayComponent } from './invoicing-tray/invoicing-tray.component';

import { GroupedInvoicesComponent } from './agrupadas/grouped-invoices.component';
import { GroupedInvoiceModalComponent } from './agrupadas/grouped-invoice-modal.component';
import { RecurringInvoicesComponent } from './recurrentes/recurring-invoices.component';

@NgModule({
  declarations: [FacturacionElectronicaComponent, InvoiceComposerComponent, ManualInvoiceFormComponent, InvoiceOrderPickerComponent, InvoiceCustomerPickerComponent, InvoiceConceptPickerComponent, InvoiceDraftsComponent, InvoiceMembresiasComponent, InvoicingTrayComponent, RadianEventsComponent, RadianSummaryComponent, ReceivedInvoicesComponent, SupportDocumentsComponent, EnablementComponent, DianResolutionsComponent, RecurringInvoicesComponent, GroupedInvoicesComponent, GroupedInvoiceModalComponent],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SharedModule,
    ClientesSharedModule,
    FacturacionElectronicaRoutingModule,
    // Ticket 1262: el detalle del documento cuelga del <body> (si no, la barra superior lo tapa).
    AlBodyModule,
  ],
})
export class FacturacionElectronicaModule {}
