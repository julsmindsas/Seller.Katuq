import { Component, OnInit } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AnalyticsService } from '../../shared/services/dashboard/analytics.service';
import { LogisticaServiceV2 } from '../../shared/services/despachos/logistica.service.v2';
import { CrmService } from '../crm/services/crm.service';
import { NavService } from '../../shared/services/nav.service';
import { MiCliente, MiPanelService, MiPedido, MiProducto } from './mi-panel.service';
import {
  BarraDia, DIAS_PARA_RECONTACTAR, GrupoPedido, RangosPanel, TendenciaMes, barrasPorDia, filtrarClientes, filtrarPedidos, grupoPedido,
  hoyColombia, rangosDelPanel,
  tendencia, variacionPorcentual,
} from './mi-panel.logica';

interface Acceso {
  ruta: string;
  icono: string;
  clave: string;
  principal?: boolean;
}

/**
 * Mi panel de ventas (D-890): una sola pantalla para el vendedor con lo suyo.
 *
 * No hay endpoints nuevos. Usa `GET /v1/analytics/dashboard-core` (tres rangos: hoy, este mes
 * y el mismo tramo del mes pasado), la cola de despachos y las estadísticas del CRM, los mismos
 * que la bienvenida. El backend ya filtra por el vendedor del token cuando la empresa tiene
 * «Vendedores: solo sus métricas» (D-349); aquí solo se muestran las cifras.
 */
@Component({
  selector: 'app-mi-panel',
  templateUrl: './mi-panel.component.html',
  styleUrls: ['./mi-panel.component.scss'],
})
export class MiPanelComponent implements OnInit {
  rangos: RangosPanel = rangosDelPanel(hoyColombia());
  nombre = '';

  cargandoVentas = true;
  errorVentas = false;
  soloPropias: boolean | null = null;

  ventasHoy = 0;
  pedidosHoy = 0;
  ventasMes = 0;
  pedidosMes = 0;
  ticketMes = 0;
  ventasMesPasado = 0;
  pedidosMesPasado = 0;
  variacion: number | null = null;
  tendenciaMes: TendenciaMes = 'sinBase';
  barras: BarraDia[] = [];

  verDespachos = false;
  despachos: { cargando: boolean; paraDespacho: number | null; urgentes: number | null } =
    { cargando: false, paraDespacho: null, urgentes: null };
  verTareas = false;
  tareas: { cargando: boolean; vencidas: number | null; paraHoy: number | null } =
    { cargando: false, vencidas: null, paraHoy: null };

  accesos: Acceso[] = [];

  // Mis pedidos: los de los últimos 30 días donde el vendedor es el asesor, con su estado.
  readonly diasPedidos = 30;
  pedidos: MiPedido[] = [];
  totalMisPedidos = 0;
  pedidosRecortado = false;
  cargandoPedidos = true;
  errorPedidos = false;
  grupoPedidos: GrupoPedido | 'todos' = 'todos';
  buscarPedido = '';
  mostrarPedidos = 10;
  readonly gruposPedido: Array<GrupoPedido | 'todos'> = ['todos', 'enCurso', 'entregado', 'cancelado'];
  readonly etiquetasGrupo: Record<GrupoPedido | 'todos', string> = {
    todos: 'miPanel.pedidos.grupoTodos',
    enCurso: 'miPanel.pedidos.grupoEnCurso',
    entregado: 'miPanel.pedidos.grupoEntregados',
    cancelado: 'miPanel.pedidos.grupoCancelados',
  };

  // Lo que más vendes este mes: unidades por producto en sus pedidos sin cancelar.
  productos: MiProducto[] = [];
  totalUnidades = 0;
  totalProductosDistintos = 0;
  cargandoProductos = true;
  errorProductos = false;

  // Mis clientes: los de los pedidos donde el vendedor es el asesor (últimos 180 días).
  readonly diasRecontactar = DIAS_PARA_RECONTACTAR;
  readonly porPagina = 10;
  clientes: MiCliente[] = [];
  totalClientes = 0;
  clientesRecortado = false;
  diasClientes = 180;
  cargandoClientes = true;
  errorClientes = false;
  buscarCliente = '';
  soloRecontactar = false;
  mostrarClientes = this.porPagina;

  constructor(
    private analyticsService: AnalyticsService,
    private logisticaService: LogisticaServiceV2,
    private crmService: CrmService,
    private navService: NavService,
    private miPanelService: MiPanelService,
  ) {}

  ngOnInit(): void {
    this.nombre = this.nombreDeLaSesion();
    this.verDespachos = this.puede('despachos');
    this.verTareas = this.puede('crm/list');
    const posibles: Acceso[] = [
      { ruta: '/ventas/venta-asistida', icono: 'fa-plus', clave: 'miPanel.nuevaVenta', principal: true },
      { ruta: '/ventas/pedidos', icono: 'fa-list', clave: 'miPanel.misPedidos' },
      { ruta: '/ventas/clientes', icono: 'fa-user-plus', clave: 'miPanel.nuevoCliente' },
      { ruta: '/cotizaciones/catalogos', icono: 'fa-share-alt', clave: 'miPanel.catalogo' },
    ];
    this.accesos = posibles.filter((a) => this.puede(a.ruta));
    this.cargar();
  }

  /** Vuelve a leer todo, con el día de hoy recalculado (por si la pantalla quedó abierta de un día a otro). */
  cargar(): void {
    this.rangos = rangosDelPanel(hoyColombia());
    this.cargarVentas();
    this.cargarPendientes();
    this.cargarClientes();
    this.cargarProductos();
    this.cargarPedidos();
  }

  private cargarPedidos(): void {
    this.cargandoPedidos = true;
    this.errorPedidos = false;
    this.miPanelService.misPedidos(this.diasPedidos).subscribe({
      next: (r) => {
        this.pedidos = r?.pedidos || [];
        this.totalMisPedidos = r?.totalPedidos ?? this.pedidos.length;
        this.pedidosRecortado = r?.recortado === true;
        this.mostrarPedidos = 10;
        this.cargandoPedidos = false;
      },
      error: () => {
        this.pedidos = [];
        this.cargandoPedidos = false;
        this.errorPedidos = true;
      },
    });
  }

  get pedidosFiltrados(): MiPedido[] {
    return filtrarPedidos(this.pedidos, this.grupoPedidos, this.buscarPedido);
  }

  cuantosPedidos(grupo: GrupoPedido | 'todos'): number {
    return grupo === 'todos' ? this.pedidos.length : this.pedidos.filter((p) => grupoPedido(p) === grupo).length;
  }

  grupoDe(p: MiPedido): GrupoPedido {
    return grupoPedido(p);
  }

  elegirGrupoPedidos(g: GrupoPedido | 'todos'): void {
    this.grupoPedidos = g;
    this.mostrarPedidos = 10;
  }

  pagoAprobado(p: MiPedido): boolean {
    return ['aprobado', 'pagado'].includes(String(p.estadoPago || '').toLowerCase());
  }

  private cargarProductos(): void {
    this.cargandoProductos = true;
    this.errorProductos = false;
    this.miPanelService.misProductos(this.rangos.mesActual.desde, this.rangos.mesActual.hasta).subscribe({
      next: (r) => {
        this.productos = r?.productos || [];
        this.totalUnidades = r?.totalUnidades || 0;
        this.totalProductosDistintos = r?.totalProductos || 0;
        this.cargandoProductos = false;
      },
      error: () => {
        this.productos = [];
        this.cargandoProductos = false;
        this.errorProductos = true;
      },
    });
  }

  /** Parte de todas mis unidades del mes que es de este producto, en % entero. */
  porcentajeUnidades(p: MiProducto): number {
    return this.totalUnidades > 0 ? Math.round((p.unidades / this.totalUnidades) * 100) : 0;
  }

  private cargarClientes(): void {
    this.cargandoClientes = true;
    this.errorClientes = false;
    this.miPanelService.misClientes(this.diasClientes).subscribe({
      next: (r) => {
        this.clientes = r?.clientes || [];
        this.totalClientes = r?.totalClientes ?? this.clientes.length;
        this.clientesRecortado = r?.recortado === true;
        this.mostrarClientes = this.porPagina;
        this.cargandoClientes = false;
      },
      error: () => {
        this.clientes = [];
        this.cargandoClientes = false;
        this.errorClientes = true;
      },
    });
  }

  get clientesFiltrados(): MiCliente[] {
    return filtrarClientes(this.clientes, this.buscarCliente, this.soloRecontactar);
  }

  get clientesParaRecontactar(): number {
    return this.clientes.filter((c) => (c.diasSinComprar ?? 0) >= DIAS_PARA_RECONTACTAR).length;
  }

  verMasClientes(): void {
    this.mostrarClientes += this.porPagina;
  }

  alFiltrarClientes(): void {
    this.mostrarClientes = this.porPagina;
  }

  enlaceWhatsapp(c: MiCliente): string | null {
    return c.whatsapp ? `https://wa.me/${c.whatsapp}` : null;
  }

  trackCliente(i: number, c: MiCliente): string {
    return c.id || `${c.nombre}-${i}`;
  }

  private cargarVentas(): void {
    const r = this.rangos;
    this.cargandoVentas = true;
    this.errorVentas = false;
    forkJoin({
      hoy: this.analyticsService.getDashboardCore(r.hoy, r.hoy),
      mes: this.analyticsService.getDashboardCore(r.mesActual.desde, r.mesActual.hasta),
      pasado: this.analyticsService.getDashboardCore(r.mesPasado.desde, r.mesPasado.hasta),
    }).subscribe({
      next: ({ hoy, mes, pasado }: any) => {
        this.ventasHoy = Number(hoy?.kpis?.ventasTotales) || 0;
        this.pedidosHoy = Number(hoy?.kpis?.totalPedidos) || 0;
        this.ventasMes = Number(mes?.kpis?.ventasTotales) || 0;
        this.pedidosMes = Number(mes?.kpis?.totalPedidos) || 0;
        this.ticketMes = Number(mes?.kpis?.ticketPromedio) || 0;
        this.ventasMesPasado = Number(pasado?.kpis?.ventasTotales) || 0;
        this.pedidosMesPasado = Number(pasado?.kpis?.totalPedidos) || 0;
        this.variacion = variacionPorcentual(this.ventasMes, this.ventasMesPasado);
        this.tendenciaMes = tendencia(this.variacion);
        this.barras = barrasPorDia(r.dia, mes?.ventasPorPeriodo, pasado?.ventasPorPeriodo);
        this.soloPropias = mes?.soloMisMetricas === true;
        this.cargandoVentas = false;
      },
      error: () => {
        this.cargandoVentas = false;
        this.errorVentas = true;
      },
    });
  }

  private cargarPendientes(): void {
    if (this.verDespachos) {
      this.despachos = { ...this.despachos, cargando: true };
      this.logisticaService.getShippingMetrics({ scope: 'operationalQueue' })
        .pipe(catchError(() => of(null)))
        .subscribe((m: any) => {
          this.despachos = {
            cargando: false,
            paraDespacho: m ? (m.pedidosParaDespacho ?? 0) : null,
            urgentes: m ? (m.pedidosUrgentes ?? 0) : null,
          };
        });
    }
    if (this.verTareas) {
      this.tareas = { ...this.tareas, cargando: true };
      this.crmService.getStats().subscribe((s: any) => {
        this.tareas = {
          cargando: false,
          vencidas: s ? (s.tasksOverdue ?? 0) : null,
          paraHoy: s ? (s.tasksDueToday ?? 0) : null,
        };
      });
    }
  }

  get variacionAbs(): number {
    return Math.abs(this.variacion || 0);
  }

  get sinVentasMes(): boolean {
    return !this.cargandoVentas && !this.errorVentas && this.ventasMes === 0 && this.ventasMesPasado === 0;
  }

  /** Misma regla de pantallas que el menú y el guard (ticket 1637). */
  private puede(ruta: string): boolean {
    try {
      return this.navService.pantallaPermitida(ruta);
    } catch {
      return false;
    }
  }

  private nombreDeLaSesion(): string {
    try {
      const u = JSON.parse(localStorage.getItem('user') || '{}');
      const completo = String(u?.name || u?.nombres || u?.nombre || '').trim();
      return completo.split(/\s+/)[0] || '';
    } catch {
      return '';
    }
  }

  trackDia(_: number, b: BarraDia): number {
    return b.dia;
  }
}
