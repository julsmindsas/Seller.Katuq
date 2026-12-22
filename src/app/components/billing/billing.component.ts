import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { CobroService } from './cobro.service';
import { SubscriptionService } from '../../shared/services/subscription.service';

@Component({
  selector: 'app-billing',
  templateUrl: './billing.component.html',
  styleUrls: ['./billing.component.scss']
})
export class BillingComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  billingInfo: any = null;
  invoices: any[] = [];
  loading = true;
  currentPlan = 'freemium';

  constructor(
    private cobro: CobroService,
    private subscriptionService: SubscriptionService
  ) {}

  ngOnInit(): void {
    this.subscriptionService.subscription$
      .pipe(takeUntil(this.destroy$))
      .subscribe(sub => {
        if (sub) this.currentPlan = sub.plan;
      });

    this.loadData();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadData(): void {
    this.loading = true;

    // Por el servicio y no con HttpClient directo: en este módulo salía sin credenciales (401) y todos veían «Aún no tienes facturas».
    this.cobro.informacion()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data: any) => {
          this.billingInfo = data;
          this.loading = false;
        },
        error: () => { this.loading = false; }
      });

    // Cargar historial de facturas
    this.cobro.facturas()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data: any) => {
          this.invoices = data.invoices || [];
        },
        error: () => {}
      });
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'paid': return 'badge-success';
      case 'pending': case 'pending_manual': case 'awaiting_confirmation': case 'processing': return 'badge-warning';
      case 'failed': case 'overdue': case 'technical_failure': return 'badge-danger';
      default: return 'badge-secondary';
    }
  }

  getStatusLabel(status: string): string {
    switch (status) {
      case 'paid': return 'Pagado';
      case 'pending': return 'Pendiente';
      case 'pending_manual': return 'Por pagar';
      case 'awaiting_confirmation': case 'processing': return 'En confirmación';
      case 'overdue': return 'Vencido';
      case 'failed': case 'technical_failure': return 'Fallido';
      case 'cancelled': return 'Cancelado';
      default: return 'En proceso';
    }
  }

  getConsumptionPercentage(): number {
    if (!this.billingInfo) return 0;
    const max = this.getCurrentTierMax();
    if (max <= 0) return 0;
    return Math.min(Math.round((this.billingInfo.currentMonthSales / max) * 100), 100);
  }

  getCurrentTierMax(): number {
    if (!this.billingInfo?.tiers || !this.billingInfo?.currentTier) return 30000000;
    const tier = this.billingInfo.tiers.find((t: any) => t.id === this.billingInfo.currentTier);
    return tier?.maxSalesCOP || 30000000;
  }

  formatDate(timestamp: any): string {
    if (!timestamp) return '-';
    const date = timestamp._seconds ? new Date(timestamp._seconds * 1000) : new Date(timestamp);
    return date.toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' });
  }
}
