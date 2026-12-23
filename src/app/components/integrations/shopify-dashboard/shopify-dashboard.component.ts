import { Component, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Subject } from 'rxjs';
import { takeUntil, finalize } from 'rxjs/operators';
import { IntegrationsService } from '../integrations.service';
import { describirEvento } from './evento-shopify';

import { TranslateService } from '@ngx-translate/core';
@Component({
  selector: 'app-shopify-dashboard',
  templateUrl: './shopify-dashboard.component.html',
  styleUrls: ['./shopify-dashboard.component.scss'],
  providers: [MessageService]
})
export class ShopifyDashboardComponent implements OnInit, OnDestroy {
  connectionStatus: 'connected' | 'disconnected' | 'checking' = 'checking';
  lastChecked: Date | null = null;
  syncMetrics = {
    products: 0,
    orders: 0,
    lastSync: null as Date | null
  };
  tienda = '';
  bodegas: { proveedor: string; bodegas: string[] }[] = [];
  /** El servidor no respondió: no se sabe si la tienda está conectada. */
  sinRespuesta = false;
  recentEvents: any[] = [];
  loading = true;

  private destroy$ = new Subject<void>();

  constructor(
    private integrationsService: IntegrationsService,
    private messageService: MessageService,
    private router: Router,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.loadDashboardData();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadDashboardData(): void {
    this.loading = true;
    this.sinRespuesta = false;
    this.connectionStatus = 'checking';

    this.integrationsService.getShopifySyncStatus()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => { this.loading = false; })
      )
      .subscribe({
        next: (response) => {
          if (response?.success) {
            const data = response.data || response;
            this.connectionStatus = data.connected ? 'connected' : 'disconnected';
            this.lastChecked = new Date();
            this.syncMetrics = {
              products: data.metrics?.products || 0,
              orders: data.metrics?.orders || 0,
              lastSync: data.metrics?.lastSync ? new Date(data.metrics.lastSync) : null
            };
            this.tienda = data.shop || '';
            this.bodegas = data.bodegas || [];
            this.recentEvents = (data.recentEvents || []).slice(0, 5);
          } else {
            this.connectionStatus = 'disconnected';
          }
        },
        error: () => {
          // Un fallo de la consulta no es una tienda desconectada (ticket 1768).
          this.sinRespuesta = true;
          this.messageService.add({
            severity: 'error',
            summary: this.translate.instant('comun.error'),
            detail: this.translate.instant('integrations.shopifyDashboard.noSePudoCargarEl')
          });
        }
      });
  }

  navigateTo(path: string): void {
    this.router.navigate(['/integrations/shopify/' + path]);
  }

  getStatusSeverity(): string {
    if (this.sinRespuesta) return 'warning';
    return this.connectionStatus === 'connected' ? 'success' : this.connectionStatus === 'disconnected' ? 'danger' : 'info';
  }

  getStatusLabel(): string {
    const estado = this.sinRespuesta ? 'sinRespuesta' : this.connectionStatus === 'connected' ? 'conectado' : this.connectionStatus === 'disconnected' ? 'desconectado' : 'verificando';
    return this.translate.instant('integrations.shopifyDashboard.' + estado);
  }

  describir(evento: any): string { return describirEvento(evento, this.translate); }

  nombreProveedor(p: string): string {
    return this.translate.instant('integrations.diferencias.proveedores.' + p);
  }

  getEventIcon(event: any): string {
    switch (event.type) {
      case 'product': return 'pi pi-box';
      case 'order': return 'pi pi-shopping-cart';
      case 'inventory': return 'pi pi-database';
      default: return 'pi pi-sync';
    }
  }
}
