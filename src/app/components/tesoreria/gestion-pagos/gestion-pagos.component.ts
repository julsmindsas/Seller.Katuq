import { Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChild, ViewChildren } from '@angular/core';
import { Tooltip } from 'primeng/tooltip';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { ActivatedRoute } from '@angular/router';
import { AjustesComprobanteComponent } from '../components/ajustes-comprobante/ajustes-comprobante.component';
import { AjusteAlPesoComponent } from '../components/ajuste-al-peso/ajuste-al-peso.component';
import { RecibosSiigoComponent } from '../components/recibos-siigo/recibos-siigo.component';
import { Subject } from 'rxjs';
import { takeUntil, timeout } from 'rxjs/operators';
import { TreasuryService } from '../../../shared/services/treasury/treasury.service';
import { TreasuryMetrics } from '../../../shared/services/treasury/treasury.models';
import { VentasService } from '../../../shared/services/ventas/ventas.service';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { DevolucionPagoService } from '../../../shared/services/ventas/devolucion-pago.service';
import { puedeMarcarDevolucion } from '../../../shared/utils/devolucion-pago';
import {
  filtroPedidosTesoreria,
  PRESET_POR_REVISAR,
  PRESET_SIN_PAGO,
  PRESET_RECHAZADOS,
  rangoPorDefecto,
} from '../tesoreria.constants';

/**
 * Spec 013 — Tesorería MVP. Pantalla "Gestión de Pagos" (CA-14).
 * Orquesta: 6 KPI cards server-side + p-tabView con 5 pestañas.
 * Solo renderiza la pestaña activa (*ngIf) para no lanzar 5 cargas al server.
 */
@Component({
  selector: 'app-gestion-pagos',
  templateUrl: './gestion-pagos.component.html',
  styleUrls: ['./gestion-pagos.component.scss'],
})
export class GestionPagosComponent implements OnInit, OnDestroy {
  loadingMetrics = false;
  metricsError = false;
  metrics: TreasuryMetrics | null = null;

  /** Pedidos de la lista "Sin pago" con su rango por defecto (null = cargando). */
  sinPagoCantidad: number | null = null;
  sinPagoError = false;

  activeIndex = 0;

  readonly presetPorRevisar = PRESET_POR_REVISAR;
  readonly presetSinPago = PRESET_SIN_PAGO;
  readonly presetRechazados = PRESET_RECHAZADOS;

  private destroy$ = new Subject<void>();

  constructor(
    private treasury: TreasuryService,
    private ventas: VentasService,
    private features: CompanyFeaturesService,
    private modal: NgbModal,
    private route: ActivatedRoute,
    private devolucionPago: DevolucionPagoService,
  ) {}

  /**
   * Ticket 1449 (bandera `comprobantePrimero`): los ajustes del comprobante y las cuentas receptoras los cambia un
   * Administrador. Esto solo decide si se muestra el botón; el servidor vuelve a exigir el rol.
   */
  get puedeAjustarComprobante(): boolean {
    if (!this.features.isEnabled('comprobantePrimero')) return false;
    try {
      const rol = JSON.parse(localStorage.getItem('user') || '{}')?.rol;
      return rol === 'Administrador' || rol === 'Super Administrador';
    } catch {
      return false;
    }
  }

  /** D-803: pestaña «Devoluciones» (pagos de pasarela de pedidos cancelados). */
  get devolucionesActivas(): boolean {
    return this.features.isEnabled('paymentRefundTracking');
  }

  abrirAjustesComprobante(): void {
    this.modal.open(AjustesComprobanteComponent, { size: 'lg', backdrop: 'static', scrollable: true });
  }

  /**
   * Ticket 1452 (bandera `ajusteAlPeso`): la tolerancia del ajuste al peso la cambia un Administrador. Esto solo decide
   * si se muestra el botón; el servidor vuelve a exigir el rol.
   */
  get puedeConfigurarAjusteAlPeso(): boolean {
    if (!this.features.isEnabled('ajusteAlPeso')) return false;
    try {
      const rol = JSON.parse(localStorage.getItem('user') || '{}')?.rol;
      return rol === 'Administrador' || rol === 'Super Administrador';
    } catch {
      return false;
    }
  }

  /** Ticket 1458: recibos de caja hacia Siigo (solo Administrador; no hace nada hasta que se configura el modo). */
  get puedeConfigurarRecibosSiigo(): boolean {
    try {
      const rol = JSON.parse(localStorage.getItem('user') || '{}')?.rol;
      return rol === 'Administrador' || rol === 'Super Administrador';
    } catch {
      return false;
    }
  }

  abrirRecibosSiigo(): void {
    this.modal.open(RecibosSiigoComponent, { size: 'lg', backdrop: 'static', scrollable: true });
  }

  abrirAjusteAlPeso(): void {
    this.modal.open(AjusteAlPesoComponent, { size: 'lg', backdrop: 'static', scrollable: true });
  }

  ngOnInit(): void {
    this.loadMetrics();
    // D-810: el aviso de la campana abre directo «Devoluciones» (?pestana=devoluciones), también si ya estabas aquí.
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((p) => {
      if (p.get('pestana') === 'devoluciones' && this.devolucionesActivas) {
        this.irAPestana(5);
      }
    });
  }

  /**
   * Los textos de ayuda de las tarjetas. PrimeNG 14 no tiene `tooltipEvent="both"`: con "hover" el
   * tooltip solo sale con el ratón, así que el foco del teclado lo abre y lo cierra a mano
   * (el texto también va en un `aria-describedby` para lectores de pantalla).
   */
  @ViewChildren(Tooltip) private ayudas!: QueryList<Tooltip>;
  @ViewChild('pestanas', { read: ElementRef }) private pestanas?: ElementRef<HTMLElement>;

  ayudaFoco(evento: Event, abrir: boolean): void {
    const ayuda = this.ayudas?.find((t) => t.el.nativeElement === evento.target);
    if (!ayuda) return;
    if (abrir) ayuda.activate();
    else ayuda.deactivate();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadMetrics(): void {
    this.loadingMetrics = true;
    this.metricsError = false;
    this.treasury
      .getMetrics()
      .pipe(timeout(12000), takeUntil(this.destroy$))
      .subscribe({
        next: (m) => {
          this.metrics = m;
          this.loadingMetrics = false;
        },
        error: () => {
          this.metricsError = true;
          this.loadingMetrics = false;
        },
      });
    this.loadSinPago();
    this.loadDevoluciones();
  }

  /**
   * Ticket 1127: la tarjeta "Sin pago" decía 414 y la lista 170, porque la
   * tarjeta contaba solo "Pendiente" de toda la historia. Ahora cuenta con la
   * misma consulta y el mismo filtro que la lista con su rango por defecto.
   */
  private loadSinPago(): void {
    const company = JSON.parse(localStorage.getItem('currentCompany') || '{}').nomComercial;
    const rango = rangoPorDefecto();
    const filtro: any = filtroPedidosTesoreria(company, PRESET_SIN_PAGO, rango.desde, rango.hasta);
    // Ticket 1461 (tarea 3.1): la lista «Sin pago» abre con «Incluir internos» apagado, así que la tarjeta cuenta
    // lo mismo: sin los clientes internos. El servidor vuelve a comprobar la bandera y sin ella ignora el campo.
    if (this.features.isEnabled('carteraInterna')) {
      filtro.excluirClientesInternos = true;
    }
    this.sinPagoCantidad = null;
    this.sinPagoError = false;
    this.ventas
      // Solo hace falta el total: sin las métricas de la lista, que son pesadas.
      .getOrdersByFilterOptimized(filtro, 1, 1, false)
      .pipe(timeout(15000), takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.sinPagoCantidad = Number(res?.pagination?.totalItems) || 0;
        },
        error: () => {
          this.sinPagoError = true;
        },
      });
  }

  /**
   * Las tarjetas de arriba llevan a su pestaña (pedido de Monika, 25-nov): Por revisar → «Por revisar»,
   * Sin pago y Cartera pendiente → «Sin pago», Rechazados → «Rechazados», Recaudado hoy → «Historial»,
   * Alertas → «Alertas». El botón de ayuda (i) de cada tarjeta no navega.
   */
  irAPestana(indice: number, evento?: Event, filtro: { status?: string; desde?: string; hasta?: string } | null = null): void {
    const origen = evento?.target as HTMLElement | null;
    if (origen?.closest && origen.closest('.tk-info-btn')) return;
    evento?.preventDefault();
    this.filtroHistorial = filtro;
    this.activeIndex = indice;
    setTimeout(() => this.pestanas?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  /** Filtro con el que abre «Historial» desde una tarjeta (null al entrar por la pestaña). */
  filtroHistorial: { status?: string; desde?: string; hasta?: string } | null = null;

  /** «Recaudado hoy» abre el Historial con lo mismo que cuenta la tarjeta: pagos aprobados de hoy (Colombia). */
  verRecaudadoHoy(evento?: Event): void {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    this.irAPestana(3, evento, { status: 'Aprobado', desde: hoy, hasta: hoy });
  }

  onTabChange(event: { index: number }): void {
    this.filtroHistorial = null;
    this.activeIndex = event.index;
    // Al salir de «Devoluciones» (donde se marca «Devuelto») el número se pone al día.
    this.loadDevoluciones();
  }

  /** Un modal/acción cambió el estado de un pago → refrescar los KPIs. */
  onDataChanged(): void {
    this.loadMetrics();
  }

  /** D-810: cuántos pagos de pasarela siguen por devolver (número de la pestaña «Devoluciones»). */
  devolucionesPorDevolver = 0;

  private loadDevoluciones(): void {
    let rol: any = null;
    try {
      rol = JSON.parse(localStorage.getItem('user') || '{}')?.rol;
    } catch {
      rol = null;
    }
    // Otro rol recibiría 403 del servidor (y un 403 cierra la sesión): no se pregunta.
    if (!this.devolucionesActivas || !puedeMarcarDevolucion(rol)) {
      this.devolucionesPorDevolver = 0;
      return;
    }
    this.devolucionPago
      .listar({ estado: 'por_devolver' })
      .pipe(timeout(20000), takeUntil(this.destroy$))
      .subscribe({
        next: (t) => (this.devolucionesPorDevolver = Number(t?.resumen?.porDevolver?.cantidad) || 0),
        error: () => {},
      });
  }

  /** Desde una alerta: saltar a la cola "Por revisar". */
  goToReview(): void {
    this.activeIndex = 0;
  }
}
