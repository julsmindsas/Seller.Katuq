import { Component, OnInit, OnDestroy } from '@angular/core';
import { SecurityService } from '../shared/services/security/security.service';
import { LoaderService } from '../shared/services/loader.service';
import { CompanyInformation } from '../shared/models/User/CompanyInformation';
import { AnalyticsService } from '../shared/services/dashboard/analytics.service';
import { LogisticaServiceV2 } from '../shared/services/despachos/logistica.service.v2';
import { InventarioService } from '../shared/services/inventarios/inventario.service';
import { CrmService } from '../components/crm/services/crm.service';
import { VentasService } from '../shared/services/ventas/ventas.service';
import { SubscriptionService } from '../shared/services/subscription.service';
import { OnboardingReadiness, OnboardingService } from '../components/onboarding/services/onboarding.service';

/** Un requisito mínimo para vender, tal como lo calcula el servidor (GET /v1/onboarding/readiness). */
interface PasoParaVender {
  etiqueta: string;
  listo: boolean;
  ruta: string;
}

@Component({
  selector: 'app-welcome',
  templateUrl: './welcome.component.html',
  styleUrls: ['./welcome.component.scss']
})
export class WelcomeComponent implements OnInit, OnDestroy {
  public userActive: any;
  public currentCompany: CompanyInformation | null = null;

  // Paths del menú por sección — única fuente para el *ngIf de cada bloque del
  // template (título + grid comparten contenedor, sin listas duplicadas).
  readonly accionesRapidasPaths: string[] = [
    'ventas/venta-asistida', 'ventas/crear-ventas', 'ventas/ventas-pos', 'productos', 'ventas/pedidos',
    'inventario/inventario-catalogo', 'ventas/clienteslista', 'crm/list',
  ];
  readonly herramientasPaths: string[] = [
    'despachos', 'dashboards', 'dashboards/builder', 'empresas', 'integrations',
  ];

  // "Tu negocio hoy" — métricas del comercio calculadas server-side (regla del
  // proyecto: el frontend solo muestra). Cada widget se pide únicamente si el
  // rol tiene acceso a la pantalla destino; valor null = endpoint falló ("—").
  ventasHoy: { cargando: boolean; total: number | null; pedidos: number | null } =
    { cargando: false, total: null, pedidos: null };
  despachosHoy: { cargando: boolean; paraDespacho: number | null; urgentes: number | null } =
    { cargando: false, paraDespacho: null, urgentes: null };
  stockCritico: { cargando: boolean; sinStock: number | null; bajoStock: number | null; sinDatos: number | null } =
    { cargando: false, sinStock: null, bajoStock: null, sinDatos: null };
  crmTareas: { cargando: boolean; vencidas: number | null; paraHoy: number | null } =
    { cargando: false, vencidas: null, paraHoy: null };
  clientesResumen: { cargando: boolean; nuevosMes: number | null; enAlerta: number | null; total: number | null } =
    { cargando: false, nuevosMes: null, enAlerta: null, total: null };

  // Set de paths del menú asignados al rol del usuario (sin barra inicial).
  // Se llena en ngOnInit leyendo user.menu del localStorage. Los admins lo dejan
  // vacío y `canAccess()` retorna true siempre para ellos (escape hatch).
  private userMenuPaths: Set<string> = new Set();
  private isAdminRole = false;
  // Si el JWT no tiene menu (sesión legacy / token viejo), mostrar TODO en lugar
  // de ocultar — no romper operación de users con tokens previos al cambio.
  private hasMenuMetadata = false;

  // Onboarding banner
  showOnboardingBanner = false;
  showFreeStartCenter = false;
  freeOrdersUsed = 0;
  freeOrdersLimit = 15;
  private isFreemiumPlan = false;
  private freeUsageLoaded = false;

  // Ticket 1620: lo mínimo para vender dentro del aviso de configuración.
  // Vacío mientras carga o si el servidor falla: el aviso queda como antes.
  pasosParaVender: PasoParaVender[] = [];

  constructor(
    private securityService: SecurityService,
    private analyticsService: AnalyticsService,
    private logisticaService: LogisticaServiceV2,
    private inventarioService: InventarioService,
    private crmService: CrmService,
    private ventasService: VentasService,
    private loaderService: LoaderService,
    private subscriptionService: SubscriptionService,
    private onboardingService: OnboardingService
  ) {}

  ngOnInit() {
    // La landing renderiza de una: sin overlay global bloqueante. Cada card
    // de "Tu negocio hoy" tiene su propio skeleton mientras carga.
    this.loaderService.suppressGlobalLoader();

    // SecurityService encapsula los fallbacks (localStorage → user.company);
    // sessionStorage solo se escribe en la rama Administrador del login, así que
    // leerlo directo dejaba el hero sin nombre de comercio para los demás roles.
    this.currentCompany = this.securityService.getCompanyInformationLogged();
    this.userActive = JSON.parse(localStorage.getItem('user') ?? '{}');

    // Construir set de paths del menú del rol — usado por canAccess() para
    // ocultar cards del welcome que el rol no puede usar.
    const rol = (this.userActive?.rol || this.userActive?.role || '').toLowerCase();
    this.isAdminRole = rol === 'administrador' || rol === 'super administrador';
    const menus = Array.isArray(this.userActive?.menu) ? this.userActive.menu : [];
    this.hasMenuMetadata = menus.length > 0;
    for (const m of menus) {
      if (m && typeof m.path === 'string') {
        // Normalizar: sin barra inicial (los routerLinks del HTML sí la llevan)
        this.userMenuPaths.add(m.path.replace(/^\/+/, ''));
      }
    }

    this.showOnboardingBanner =
      this.isAdminRole &&
      localStorage.getItem('showOnboardingBanner') === 'true' &&
      sessionStorage.getItem('onboarding_banner_dismissed') !== 'true';

    if (this.showOnboardingBanner) {
      this.cargarPasosParaVender();
    }

    if (this.isAdminRole) {
      this.subscriptionService.loadSubscriptionStatus().subscribe({
        next: (subscription) => {
          this.isFreemiumPlan = subscription.plan === 'freemium';
          this.updateFreeStartCenter();
        },
        error: () => { this.isFreemiumPlan = false; }
      });
      this.subscriptionService.getUsageStats().subscribe({
        next: (usage) => {
          this.freeOrdersUsed = usage.orders.current || 0;
          this.freeOrdersLimit = usage.orders.limit > 0 ? usage.orders.limit : 15;
          this.freeUsageLoaded = true;
          this.updateFreeStartCenter();
        },
        error: () => { this.freeUsageLoaded = false; }
      });
    }

    this.cargarMetricasNegocio();
  }

  ngOnDestroy(): void {
    // Reactivar el overlay global para las demás pantallas.
    this.loaderService.releaseGlobalLoader();
  }

  get showAccionesRapidas(): boolean {
    return this.canAccessAny(this.accionesRapidasPaths);
  }

  get showHerramientas(): boolean {
    return this.canAccessAny(this.herramientasPaths);
  }

  /**
   * Revisión 2026-10-18 (ticket 1168): la venta asistida es una sola entrada
   * (`ventas/venta-asistida`); los roles guardados antes conservan el permiso
   * viejo del asistente (`ventas/crear-ventas`). Cualquiera de los dos habilita vender.
   */
  get puedeVender(): boolean {
    return this.canAccess('ventas/venta-asistida') || this.canAccess('ventas/crear-ventas');
  }

  // Visibilidad por widget: la misma regla que la pantalla a la que navega la
  // card. "Ventas de hoy" son cifras globales del comercio — solo roles con
  // analíticas (un vendedor sin dashboards no debe ver ventas de otros).
  get showVentasHoy(): boolean {
    return this.canAccess('dashboards') || this.canAccess('dashboards/builder') || this.soloMisMetricas;
  }

  /**
   * D-349: el administrador le marcó "Ver solo sus propias métricas" en Usuarios → Editar.
   * El backend ya filtra ventas, despachos y tareas por el token; acá solo se rotulan
   * las cards como suyas y se ocultan las de clientes (cálculo de toda la empresa).
   * Viene del login: el backend lo manda en false para administradores y gerentes.
   */
  get soloMisMetricas(): boolean {
    return this.userActive?.soloMisMetricas === true;
  }

  /** "Ventas de hoy" lleva a Dashboards solo si el rol tiene acceso; si no, la card no navega. */
  get ventasHoyLink(): string | null {
    // D-890: el vendedor con solo sus métricas va a su panel, no al Dashboard gerencial.
    if (this.soloMisMetricas) return '/mi-panel';
    return (this.canAccess('dashboards') || this.canAccess('dashboards/builder')) ? '/dashboards' : null;
  }

  get showDespachosHoy(): boolean {
    return this.canAccess('despachos');
  }

  get showStockCritico(): boolean {
    return this.canAccess('inventario/inventario-catalogo');
  }

  get showCrmTareas(): boolean {
    return this.canAccess('crm/list');
  }

  get showClientesResumen(): boolean {
    // Con solo sus métricas (D-349) se ocultan: son de toda la empresa y vienen cacheadas.
    return this.canAccess('ventas/clienteslista') && !this.soloMisMetricas;
  }

  get showNegocioHoy(): boolean {
    return this.showVentasHoy || this.showDespachosHoy || this.showStockCritico
      || this.showCrmTareas || this.showClientesResumen;
  }

  /**
   * Verifica si el rol del usuario tiene acceso a un path específico del welcome.
   * - Admin/Super Admin: siempre true.
   * - Otros: chequea contra el set de menús asignados al rol.
   *
   * @param path Ruta del routerLink (con o sin barra inicial).
   * @returns true si el usuario puede ver la card.
   */
  canAccess(path: string): boolean {
    if (this.isAdminRole) return true;
    // Fallback defensivo: si el JWT no trae menu (sesión legacy / token viejo
    // anterior al cambio), mostrar TODO. Evita romper operación de users con
    // sesiones previas. Cuando re-loguean, el JWT nuevo trae menu y el filtro
    // empieza a aplicar.
    if (!this.hasMenuMetadata) return true;
    if (!path) return false;
    const normalized = path.replace(/^\/+/, '');
    return this.userMenuPaths.has(normalized);
  }

  /**
   * Verifica si el usuario tiene acceso a AL MENOS uno de los paths.
   * Útil para mostrar una sección entera del welcome que tiene varias cards
   * de la misma categoría.
   */
  canAccessAny(paths: string[]): boolean {
    if (this.isAdminRole) return true;
    if (!this.hasMenuMetadata) return true;
    return paths.some((p) => this.canAccess(p));
  }

  dismissOnboarding(): void {
    this.showOnboardingBanner = false;
    // Ocultarlo es una decisión de esta sesión, no equivale a completar el
    // onboarding. El acceso reaparece al volver a ingresar hasta finalizarlo.
    sessionStorage.setItem('onboarding_banner_dismissed', 'true');
  }

  get pasosListos(): number {
    return this.pasosParaVender.filter((paso) => paso.listo).length;
  }

  get porcentajeListo(): number {
    const total = this.pasosParaVender.length;
    return total ? Math.round((this.pasosListos / total) * 100) : 0;
  }

  /**
   * Lo mínimo para vender, según el servidor (el mismo cálculo que cierra el
   * asistente de configuración). Solo informa: no bloquea ninguna pantalla.
   * Existencias y entrega cuentan solo si el servidor dice que este negocio
   * las necesita. Cada pendiente lleva a la pantalla que el asistente ya usa;
   * la numeración no tiene pantalla propia, la deja lista el asistente.
   */
  private async cargarPasosParaVender(): Promise<void> {
    let readiness: OnboardingReadiness;
    try {
      readiness = await this.onboardingService.getReadiness();
    } catch {
      return;
    }
    const checks = readiness.checks || {};
    const pasos: PasoParaVender[] = [
      { etiqueta: 'onboarding.onboardingWizard.readyNegocio', listo: readiness.company_ready, ruta: '/empresas' },
      { etiqueta: 'onboarding.onboardingWizard.readyProducto', listo: readiness.product_ready, ruta: '/productos' },
    ];
    if (checks['requires_inventory'] === true) {
      pasos.push({ etiqueta: 'onboarding.onboardingWizard.readyExistencias', listo: readiness.inventory_ready === true, ruta: '/inventario/inventario-catalogo' });
    }
    pasos.push({ etiqueta: 'onboarding.onboardingWizard.readyCobro', listo: readiness.payment_ready, ruta: '/extras/formasPago' });
    if (checks['requires_delivery'] === true) {
      pasos.push({ etiqueta: 'onboarding.onboardingWizard.readyEntrega', listo: readiness.delivery_ready === true, ruta: '/formasEntrega' });
    }
    pasos.push({ etiqueta: 'onboarding.onboardingWizard.readyNumeracion', listo: readiness.sequences_ready, ruta: '/onboarding' });
    this.pasosParaVender = pasos;
  }

  private updateFreeStartCenter(): void {
    this.showFreeStartCenter = !this.showOnboardingBanner &&
      this.isFreemiumPlan && this.freeUsageLoaded && this.freeOrdersUsed === 0;
  }

  /**
   * Dispara la carga de los widgets de negocio visibles para el rol. Cada
   * endpoint es independiente: si uno falla, su card muestra "—" sin bloquear
   * a los demás. Los observables HTTP completan solos (sin leak).
   */
  private cargarMetricasNegocio(): void {
    const hoy = this.formatearFechaLocal(new Date());

    if (this.showVentasHoy) {
      this.ventasHoy.cargando = true;
      this.analyticsService.getDashboardCore(hoy, hoy).subscribe({
        next: (r) => {
          this.ventasHoy = {
            cargando: false,
            total: r?.kpis?.ventasTotales ?? null,
            pedidos: r?.kpis?.totalPedidos ?? null,
          };
        },
        error: () => { this.ventasHoy = { ...this.ventasHoy, cargando: false }; },
      });
    }

    if (this.showDespachosHoy) {
      this.despachosHoy.cargando = true;
      // Sin filtro de fechas: la cola operativa activa completa.
      this.logisticaService.getShippingMetrics({ scope: 'operationalQueue' }).subscribe({
        next: (r) => {
          this.despachosHoy = {
            cargando: false,
            paraDespacho: r?.pedidosParaDespacho ?? null,
            urgentes: r?.pedidosUrgentes ?? null,
          };
        },
        error: () => { this.despachosHoy = { ...this.despachosHoy, cargando: false }; },
      });
    }

    if (this.showStockCritico) {
      this.stockCritico.cargando = true;
      // limit: 1 + includeMetrics: solo los agregados, sin pagar el listado.
      // OJO: `estadisticas` es de la página actual (con limit=1 siempre da 0/1)
      // — los globales correctos salen de totalesGlobales y bodegas[].metricas.
      this.inventarioService.obtenerInventarioConsolidado({ limit: 1, includeMetrics: true }).subscribe({
        next: (r) => {
          const alerts = r?.totalesGlobales?.stockAlerts;
          // Agregado por producto, no suma por bodega. Ausencia de datos no es cero.
          const valid = alerts?.productosEvaluados > 0;
          const sinStock = valid ? alerts.productosSinStock : null;
          const bajoStock = valid ? alerts.productosBajoStock : null;
          this.stockCritico = { cargando: false, sinStock, bajoStock,
            sinDatos: alerts?.productosSinDatos ?? null };
        },
        error: () => { this.stockCritico = { ...this.stockCritico, cargando: false }; },
      });
    }

    if (this.showCrmTareas) {
      this.crmTareas.cargando = true;
      // /v1/crm/stats es el CRM real multi-tenant (el viejo /v1/prospectos/stats
      // no existe en el backend — 404 silencioso). getStats() ya desenvuelve
      // `data` y en error emite null (catchError interno) → la card queda "—".
      this.crmService.getStats().subscribe({
        next: (r) => {
          this.crmTareas = {
            cargando: false,
            vencidas: r ? (r.tasksOverdue ?? 0) : null,
            paraHoy: r ? (r.tasksDueToday ?? 0) : null,
          };
        },
        error: () => { this.crmTareas = { ...this.crmTareas, cargando: false }; },
      });
    }

    if (this.showClientesResumen) {
      this.clientesResumen.cargando = true;
      // Cacheado ~30 min server-side (metricas_globales/{company}) — 1 read por
      // login. Solo se renderizan conteos; las cifras de dinero del payload
      // (totalFacturado) no se muestran acá.
      this.ventasService.getGlobalCustomerMetrics().subscribe({
        next: (r) => {
          this.clientesResumen = {
            cargando: false,
            nuevosMes: r?.clientesNuevos30dias ?? null,
            enAlerta: r?.clientesEnAlerta ?? null,
            total: r?.totalClientes ?? null,
          };
        },
        error: () => { this.clientesResumen = { ...this.clientesResumen, cargando: false }; },
      });
    }
  }

  private formatearFechaLocal(d: Date): string {
    return new Date(d.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}
