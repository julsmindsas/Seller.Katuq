import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { NgbModalModule, NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { InputTextModule } from 'primeng/inputtext';
import { DropdownModule } from 'primeng/dropdown';
import { PasswordModule } from 'primeng/password';
import { InputSwitchModule } from 'primeng/inputswitch';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { CheckboxModule } from 'primeng/checkbox';
import { ProgressBarModule } from 'primeng/progressbar';
import { ToastModule } from 'primeng/toast';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TimelineModule } from 'primeng/timeline';
import { DialogModule } from 'primeng/dialog';
import { TabViewModule } from 'primeng/tabview';
import { TreeModule } from 'primeng/tree';
import { CalendarModule } from 'primeng/calendar';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { SharedModule } from '../../shared/shared.module';

import { IntegrationsComponent } from './integrations.component';
import { IntegrationsListComponent } from './integrations-list.component';
import { McpGuideComponent } from './mcp-guide/mcp-guide.component';
import { IntegrationNotificationsComponent } from './integration-notifications.component';
import { CredentialStrengthIndicatorComponent } from './credential-strength-indicator.component';
import { IntegrationStateService } from './integration-state.service';
import { IntegrationCacheService } from './integration-cache.service';
import { IntegrationManualControlService } from './integration-manual-control.service';

// Siigo Components
import { SiigoConfigComponent } from './siigo-config/siigo-config.component';
import { SiigoMappingComponent } from './siigo-config/siigo-mapping/siigo-mapping.component';

// Shopify Dashboard Components
import { ShopifyDashboardComponent } from './shopify-dashboard/shopify-dashboard.component';
import { DiferenciasShopifyComponent } from './shopify-dashboard/diferencias-shopify.component';
import { SyncLogsComponent } from './shopify-dashboard/sync-logs.component';
import { FieldMappingComponent } from './shopify-dashboard/field-mapping.component';
import { WebhookConfigComponent } from './shopify-dashboard/webhook-config.component';

// WhatsApp (Kapso) Components
import { WhatsappKapsoConfigComponent } from './whatsapp-kapso-config/whatsapp-kapso-config.component';
import { WhatsappBotConfigComponent } from './whatsapp-kapso-config/whatsapp-bot-config/whatsapp-bot-config.component';

import { MetaChannelsComponent } from './meta-channels/meta-channels.component';
import { CanalesExtraComponent } from './meta-channels/canales-extra.component';
import { SeguridadCanalesComponent } from './meta-channels/seguridad-canales.component';
import { FlujosChatComponent } from './flujos-chat/flujos-chat.component';
import { ConsumoCostosComponent } from './consumo-costos/consumo-costos.component';
import { MigracionChatsComponent } from './migracion-chats/migracion-chats.component';
import { CopMonedaPipe } from '../../shared/pipes/cop-moneda.pipe';
import { MetaOauthReturnComponent } from './meta-channels/meta-oauth-return.component';

// Mensajería (D-437): números del comercio y regreso genérico de conexiones por ventana emergente
import { MessagingLinesComponent } from './messaging-lines/messaging-lines.component';
import { IntegrationConnectReturnComponent } from './connectors/integration-connect-return.component';
import { SelectorEquipoModule } from '../../shared/components/selector-equipo/selector-equipo.module';
import { AsistenteConectarModule } from '../../shared/components/asistente-conectar/asistente-conectar.module';

const routes: Routes = [
  // Vista principal de listado
  { path: '', component: IntegrationsListComponent, pathMatch: 'full' },
  // Alias opcional: /integrations/list
  { path: 'list', redirectTo: '', pathMatch: 'full' },
  // Formulario de configuración / edición
  { path: 'configure', component: IntegrationsComponent },
  // Siigo configuration
  { path: 'siigo', component: SiigoConfigComponent },
  // D-500 (ticket 1260, FE-01): facturación electrónica en Integraciones (lazy, detrás de invoicingHub).
  {
    path: 'facturacion',
    loadChildren: () => import('./facturacion/facturacion.module').then((m) => m.FacturacionModule),
    data: { title: 'Facturación electrónica' },
  },
  // Llaves de la API pública de Katuq (lazy, detrás de la bandera publicApi).
  {
    path: 'api-katuq',
    loadComponent: () => import('./api-katuq/api-katuq.component').then((m) => m.ApiKatuqComponent),
    data: { title: 'API de Katuq' },
  },
  // Shopify Dashboard (UI concreta de Shopify)
  { path: 'shopify', component: ShopifyDashboardComponent },
  { path: 'shopify/logs', component: SyncLogsComponent },
  { path: 'shopify/mapping', component: FieldMappingComponent },
  { path: 'shopify/webhooks', component: WebhookConfigComponent },
  // Dashboard genérico por proveedor (lazy). DEBE ir antes del catch-all '**'.
  // Ej: /integrations/osmosis/dashboard. El componente lee :provider y resuelve
  // config con provider-registry. Mantiene Osmosis/Woo (Artículo VI / D-360).
  {
    path: ':provider/dashboard',
    loadChildren: () =>
      import('../provider-dashboard/provider-dashboard.module').then(
        (m) => m.ProviderDashboardModule,
      ),
    data: { title: 'Dashboard de integración' },
  },
  // Fallback: redirigir rutas desconocidas de este módulo al listado
  // Canales de mensajería de Meta (buzones de Instagram y Messenger)
  { path: 'meta', component: MetaChannelsComponent },
  { path: 'flujos', component: FlujosChatComponent },
  { path: 'consumo', component: ConsumoCostosComponent },
  { path: 'migracion', component: MigracionChatsComponent },
  { path: 'meta/retorno', component: MetaOauthReturnComponent },
  // Regreso genérico de las conexiones por ventana emergente (connectors/connector-registry.ts).
  // DEBE ir antes del catch-all '**'.
  { path: ':provider/retorno', component: IntegrationConnectReturnComponent },
  { path: '**', redirectTo: '' }
];

@NgModule({
  declarations: [
    MetaChannelsComponent,
    CanalesExtraComponent,
    SeguridadCanalesComponent,
    FlujosChatComponent,
    ConsumoCostosComponent,
    MigracionChatsComponent,
    MetaOauthReturnComponent,
    MessagingLinesComponent,
    IntegrationConnectReturnComponent,
    IntegrationsComponent,
    IntegrationsListComponent,
    IntegrationNotificationsComponent,
    CredentialStrengthIndicatorComponent,
    SiigoConfigComponent,
    SiigoMappingComponent,
    ShopifyDashboardComponent,
    DiferenciasShopifyComponent,
    SyncLogsComponent,
    FieldMappingComponent,
    WebhookConfigComponent,
    WhatsappKapsoConfigComponent,
    WhatsappBotConfigComponent
  ],
  imports: [
    McpGuideComponent,
    CopMonedaPipe,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    HttpClientModule,
    NgbModalModule,
    NgbDropdownModule,
    InputTextModule,
    DropdownModule,
    PasswordModule,
    InputSwitchModule,
    ButtonModule,
    CardModule,
    CheckboxModule,
    ProgressBarModule,
    ToastModule,
    TableModule,
    TagModule,
    TimelineModule,
    DialogModule,
    TabViewModule,
    TreeModule,
    CalendarModule,
    TooltipModule,
    ConfirmDialogModule,
    RouterModule.forChild(routes),
    NgbModule,
    SharedModule,
    SelectorEquipoModule,
    AsistenteConectarModule
  ],
  providers: [
    IntegrationStateService,
    IntegrationCacheService,
    IntegrationManualControlService
  ],
  exports: [
    IntegrationsComponent,
    IntegrationsListComponent,
    WhatsappKapsoConfigComponent,
    WhatsappBotConfigComponent
  ]
})
export class IntegrationsModule {}
