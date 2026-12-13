import { CopMonedaPipe } from '../../shared/pipes/cop-moneda.pipe';
import { inject, NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { NgxEchartsModule } from 'ngx-echarts';

import { MarketingDashboardComponent } from './components/marketing-dashboard/marketing-dashboard.component';
import { CampanaWhatsappComponent } from './components/campana-whatsapp/campana-whatsapp.component';
import { CampanasHistorialComponent } from './components/campanas-historial/campanas-historial.component';
import { CampanaCorreoComponent } from './components/campana-correo/campana-correo.component';
import { EditorBloquesCorreoComponent } from './components/editor-bloques-correo/editor-bloques-correo.component';
import { VistaPreviaCorreoComponent } from './components/vista-previa-correo/vista-previa-correo.component';
import { SuscriptoresCorreoComponent } from './components/suscriptores-correo/suscriptores-correo.component';
import { PautaEmbudoComponent } from './components/pauta-embudo/pauta-embudo.component';
import { SelectorProductosModule } from '../../components/sitios/selector-productos/selector-productos.module';
import { MarketingService } from './services/marketing.service';
import { MarketingCorreoService } from './services/marketing-correo.service';
import { PautaService } from './services/pauta.service';
import { MarketingGuard } from './guards/marketing.guard';
import { mobileCampaignAccess, PlataformaGuard } from './guards/plataforma.guard';
import { PlataformaUiGuard } from '../../components/plataforma/servicios/plataforma-ui.guard';
import { PlataformaService } from '../../components/plataforma/servicios/plataforma.service';
import { TableModule } from 'primeng/table';
import { CampaignChannelsComponent, CampaignListComponent, CampaignScheduleComponent, CampaignStepsComponent } from './components/campaign-controls';

const mobileEditor = () => import('./components/mobile-campaigns/mobile-campaign.component').then(m => m.MobileCampaignComponent);

const routes: Routes = [
  {
    path: '',
    component: MarketingDashboardComponent,
    canActivate: [MarketingGuard],
  },
  {
    path: 'campanas/app',
    canActivate: [PlataformaUiGuard],
    resolve: { access: () => mobileCampaignAccess(inject(PlataformaService)) },
    children: [
      {
        path: '', pathMatch: 'full',
        loadComponent: () => import('./components/mobile-campaigns/mobile-campaigns.component').then(m => m.MobileCampaignsComponent),
      },
      { path: 'nueva', loadComponent: mobileEditor },
      { path: ':id', loadComponent: mobileEditor },
    ],
  },
  {
    path: 'campanas',
    component: CampanasHistorialComponent,
    canActivate: [MarketingGuard],
  },
  {
    path: 'campanas/whatsapp',
    component: CampanaWhatsappComponent,
    canActivate: [MarketingGuard],
  },
  // Campañas de correo de las tiendas (D-318).
  {
    path: 'campanas/correo',
    component: CampanaCorreoComponent,
    canActivate: [MarketingGuard],
  },
  {
    path: 'campanas/correo/:id',
    component: CampanaCorreoComponent,
    canActivate: [MarketingGuard],
  },
  {
    path: 'suscriptores',
    component: SuscriptoresCorreoComponent,
    canActivate: [MarketingGuard],
  },
  // Embudo de la pauta hasta el pago (D-485): solo el Super Administrador de Julsmind.
  {
    path: 'pauta',
    component: PautaEmbudoComponent,
    canActivate: [MarketingGuard, PlataformaGuard],
  },
];

/**
 * Módulo de Marketing — MVP (spec 022): dashboard read-only.
 *
 * El scaffold previo declaraba 8 componentes y 6 servicios inexistentes
 * (campañas, segmentos, automatización…) — esas features son fases 2+ de la
 * spec y sus componentes se agregarán cuando existan. Charts con ngx-echarts,
 * la misma librería del dashboard gerencial (chart.js NO está instalado).
 */
@NgModule({
  declarations: [
    MarketingDashboardComponent,
    CampanaWhatsappComponent,
    CampanasHistorialComponent,
    CampanaCorreoComponent,
    EditorBloquesCorreoComponent,
    VistaPreviaCorreoComponent,
    SuscriptoresCorreoComponent,
    PautaEmbudoComponent,
  ],
  imports: [CopMonedaPipe, 
    CommonModule,
    FormsModule,
    TableModule,
    CampaignChannelsComponent,
    CampaignListComponent,
    CampaignScheduleComponent,
    CampaignStepsComponent,
    SelectorProductosModule,
    RouterModule.forChild(routes),
    NgxEchartsModule.forRoot({
      echarts: () => import('echarts'),
    }),
  ],
  providers: [MarketingService, MarketingCorreoService, PautaService, MarketingGuard, PlataformaGuard],
})
export class MarketingModule {}
