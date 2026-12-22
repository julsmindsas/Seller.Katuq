import { ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { defer, of, Subject, Subscription } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { IntegrationsService } from '../integrations/integrations.service';
import { CompanyFeaturesService } from '../../shared/services/company-features.service';
import { FacturacionIntegracionService, ResumenFacturacion } from '../../shared/services/facturacion/facturacion-integracion.service';
import { VentasService } from '../../shared/services/ventas/ventas.service';
import { LoaderService } from '../../shared/services/loader.service';
import { splitDianDocumentList } from './dian-document-list';
import { InvoiceComposerComponent } from './composer/invoice-composer.component';
import {
  AlertaTablero, TableroDian, calcularTablero, claveDiasTablero, claveNivelTablero, diasEntre,
  hoyColombia, iconoNivelTablero, mostrarTablero,
} from '../integrations/dian-tablero-estado';

import { TranslateService } from '@ngx-translate/core';
type DianDocumentType = 'invoice' | 'creditNote' | 'debitNote' | 'supportDocument' | 'supportAdjustment' | 'posTicket';
type DianStatus = 'accepted' | 'rejected' | 'failed' | string;
type DianStatusGroup = 'accepted' | 'rejected' | 'pending';
type DashboardTab = 'tray' | 'documents' | 'invoice' | 'compose' | 'guide' | 'received' | 'support' | 'pos' | 'enablement' | 'recurring' | 'grouped';

interface DianDocument {
  id?: string;
  type: DianDocumentType;
  status: DianStatus;
  number?: string;
  cufe?: string;
  cude?: string;
  issueDate?: string;
  /** Ticket 1485: HH:MM:SS-05:00, la misma del XML. */
  issueTime?: string;
  amount?: number;
  orderId?: string;
  environment?: string;
  createdAt?: any;
  reference?: { number?: string; cufe?: string; issueDate?: string };
  correction?: { code?: string; description?: string };
  /** Ticket 1242: lo que ajustaba una nota (para reenviarla igual si la DIAN la rechazó). */
  adjustment?: { description?: string; baseAmount?: number; taxRate?: number } | null;
  artifacts?: any;
  error?: { code?: string; message?: string };
  emailDelivery?: { requested?: boolean; sent?: boolean; recipient?: string };
  dianResponse?: any;
  /** Ticket 1276: cliente resuelto por el servidor (nombre o razón social y documento). */
  cliente?: { nombre?: string; documento?: string; tipoDocumento?: string } | null;
  /** Ticket 1276: pedido del que salió la factura, con su número. */
  pedido?: { id?: string; numero?: string } | null;
  /** Ticket 1262: enlace de consulta en la DIAN (es lo que codifica el QR del PDF). */
  qrUrl?: string;
  /** Ticket 1262: reenvíos por correo. */
  emailResends?: { fecha: string; recipient: string; sent: boolean; error?: string }[];
  /** Ticket 1269: el rechazo se cerró como reemplazado por esta factura aceptada. */
  reemplazadaPor?: string;
  reemplazadaEn?: string;
  /** Ticket 1279: saldo de la factura después de sus notas aceptadas (calculado en el servidor). */
  saldo?: { total: number; notasCredito: number; notasDebito: number; notas: number; saldo: number };
  /** Totales guardados al emitir (D-621, ticket 1489): base, IVA, descuento, envío y total. */
  totals?: { lineExtension?: number; taxExclusive?: number; taxTotal?: number; allowanceTotal?: number; chargeTotal?: number; payable?: number } | null;
}

/** D-621 (ticket 1489): lo que `GET /dian/documents/:n/lineas` suma para el panel de detalle. */
interface DetalleAmpliado {
  numero: string;
  estado: 'cargando' | 'ok' | 'error';
  lineas: LineaFactura[];
  /** false: no se muestran conceptos (el pedido cambió o la factura no se puede reconstruir). */
  cuadra: boolean;
  /** Por qué no hay conceptos: el pedido cambió después de facturar, o no se puede reconstruir (no se arregla reintentando). */
  motivo: 'pedido-cambio' | 'no-reconstruible' | null;
  impuestos: { tarifa: number; base: number; iva: number }[];
  pago: { disponible: boolean; forma: 'contado' | 'credito' | null; medioCodigo: string | null; vencimiento: string | null } | null;
  /** Ticket 1513: abonos y mora leídos de Cartera. Ausente sin datos o sin permiso de Cartera: el bloque se oculta. */
  cartera?: { disponible: boolean; abonado: number; saldo: number; diasVencido: number | null; rango: string | null; vencimiento: string | null } | null;
}

/** Ticket 1279: línea de la factura para la nota por línea. */
interface LineaFactura { linea: number; descripcion: string; cantidad: number; valorUnitario: number; valorLinea: number; tarifaIva: number }

interface OrderReadiness { ok: boolean; blocked: boolean; label: string; tone: 'success' | 'warning' | 'error'; completarCorreo?: boolean }

const AVATAR_PALETTE = ['#6C4CE0', '#14B8A6', '#E0891B', '#2F6FE0', '#C43E74', '#17994F', '#7A6BC0', '#D6455B'];

@Component({
  selector: 'app-facturacion-electronica',
  templateUrl: './facturacion-electronica.component.html',
  styleUrls: ['./facturacion-electronica.component.scss'],
})
export class FacturacionElectronicaComponent implements OnInit, OnDestroy {
  activeTab: DashboardTab = 'documents';
  /** FE-02 (ticket 1277): sube cada vez que algo pide recargar la bandeja. */
  trayRefresh = 0;
  composerOpened = false;
  @ViewChild('composerPanel', { static: true }) composerPanel: ElementRef<HTMLElement>;
  @ViewChild('tabsNav', { static: true }) tabsNav: ElementRef<HTMLElement>;
  @ViewChild(InvoiceComposerComponent) composer?: InvoiceComposerComponent;
  documents: DianDocument[] = [];
  technicalHistory: any[] = [];
  historyOpen = false;
  configurationError = '';
  pendingOrders: any[] = [];
  queuedOrders = new Set<string>();
  selectedOrders = new Set<string>();
  integration: any = null;
  /**
   * Ticket 1507: cada sección de la pantalla tiene su propio indicador de carga y
   * se muestra en cuanto responde su consulta, sin esperar a la más lenta.
   * `loading` queda como "alguna sección sigue cargando" (botón de actualizar y emisión).
   */
  cargandoConfig = false;
  cargandoDocumentos = false;
  cargandoPedidos = false;
  private subConfig?: Subscription;
  private subDocumentos?: Subscription;
  private subPedidos?: Subscription;
  lastSync: Date | null = null;
  documentsError = '';
  ordersError = '';
  search = '';
  statusFilter: 'all' | DianStatusGroup = 'all';
  typeFilter: 'all' | 'notes' | DianDocumentType = 'all';
  /** Ticket 1475: la franja de arriba abre solo los documentos con el correo sin enviar. */
  soloCorreoFallido = false;
  // Ticket 1276: más filtros de la bandeja (fecha, valor y tipo), además del estado y la búsqueda.
  masFiltros = false;
  fechaDesde = '';
  fechaHasta = '';
  valorMinimo: number | null = null;
  valorMaximo: number | null = null;
  private readonly COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  // Ticket 1266 (FE-13): indicadores en dinero del período.
  periodoFe: 'hoy' | 'mes' | 'mesAnterior' | 'personalizado' = 'mes';
  feDesde = '';
  feHasta = '';
  indicadoresFe: any = null;
  cargandoIndicadores = false;
  // Ticket 1262 (FE-05): documento abierto en el detalle.
  detalle: DianDocument | null = null;
  reenviando = false;
  openMenu = '';

  private destroy$ = new Subject<void>();

  constructor(
    private integrationsService: IntegrationsService,
    private ventasService: VentasService,
    private router: Router,
    private route: ActivatedRoute,
    private changeDetector: ChangeDetectorRef,
    private features: CompanyFeaturesService,
    private facturacionIntegracion: FacturacionIntegracionService,
    private translate: TranslateService,
    private loaderService: LoaderService,
  ) {}

  /** D-500 (FE-01, tarea 4.7): estado del proveedor de facturación, solo con `invoicingHub`. */
  resumenFacturacion: ResumenFacturacion | null = null;
  readonly estadosFacturacion: Record<string, string> = {
    connected: 'Conectado', testing: 'En pruebas', error: 'Con error', unconfigured: 'Sin configurar',
  };

  private cargarResumenFacturacion(): void {
    if (!this.features.isEnabled('invoicingHub')) return;
    this.facturacionIntegracion
      .resumen()
      .pipe(catchError(() => of(null)), takeUntil(this.destroy$))
      .subscribe((r) => {
        this.resumenFacturacion = r;
        this.changeDetector.markForCheck();
      });
  }

  verEnIntegraciones(): void {
    this.router.navigateByUrl('/integrations/facturacion');
  }

  ngOnDestroy(): void {
    this.loaderService.releaseGlobalLoader();
    this.destroy$.next();
    this.destroy$.complete();
  }

  ngOnInit(): void {
    // Ticket 1507: la pantalla tiene sus propios indicadores de carga por sección
    // (lista, indicadores, nueva factura); el velo global la dejaba bloqueada
    // hasta que respondía la consulta más lenta, también las de otros módulos.
    this.loaderService.suppressGlobalLoader();
    // FE-02: con la bandeja única, es lo primero que se ve.
    if (this.trayEnabled) this.activeTab = 'tray';
    this.loadDashboard();
    this.cargarResumenFacturacion();

    // `?documento=<número o CUFE>` abre directamente la lista buscando ese
    // documento. Lo usa la consola de plataforma para saltar desde el cobro de
    // una membresía a su factura electrónica; sin esto el operador aterrizaba
    // en el tablero y tenía que buscarla a mano.
    //
    // Va como búsqueda y no como ruta propia a propósito: la pantalla no tiene
    // vista de detalle por documento, y fabricarle una para esto sería un
    // módulo nuevo. La lista filtrada muestra lo mismo que se necesita ver.
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      if (params.get('vista') === 'agrupadas') this.selectTab('grouped');
      const documento = (params.get('documento') || '').trim();
      if (!documento) return;
      this.statusFilter = 'all';
      this.typeFilter = 'all';
      this.search = documento;
      this.selectTab('documents');
    });
  }

  @HostListener('document:click', ['$event'])
  closeMenus(event: Event): void {
    if (!this.openMenu) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('[data-menu-cell]')) return;
    this.openMenu = '';
  }

  get loading(): boolean {
    return this.cargandoConfig || this.cargandoDocumentos || this.cargandoPedidos;
  }

  get isConfigured(): boolean {
    return this.integration?.enabled === true;
  }

  get isProduction(): boolean {
    return this.integration?.config?.environment === 'produccion';
  }

  get hasAcceptedInvoice(): boolean {
    return this.documents.some((document) => document.type === 'invoice' && document.status === 'accepted');
  }

  get commerceName(): string {
    try {
      const company = JSON.parse(localStorage.getItem('currentCompany') || '{}');
      return company.nomComercial || company.nombreComercial || company.razonSocial || 'este comercio';
    } catch (_) {
      return 'este comercio';
    }
  }

  get environmentLabel(): string {
    const environment = this.integration?.config?.environment;
    if (environment === 'produccion') return 'Producción';
    if (environment === 'habilitacion') return 'Pruebas';
    return 'Sin configurar';
  }

  get environmentTone(): 'success' | 'warning' | 'muted' {
    if (this.isConfigured && this.isProduction) return 'success';
    if (this.isConfigured) return 'warning';
    return 'muted';
  }

  get nextNumber(): string {
    const numbering = this.integration?.config?.numbering;
    return numbering?.prefix && numbering?.current ? numbering.prefix + numbering.current : '';
  }

  get nextTask(): { tone: 'warning' | 'danger' | 'success' | 'info'; icon: string; title: string; description: string; button: string; cargando?: boolean } {
    if (this.cargandoConfig || this.cargandoDocumentos) return this.tareaCargando;
    if (this.configurationError) {
      return { tone: 'warning', icon: 'pi-refresh', title: 'No pudimos cargar tu configuración',
        description: 'No significa que tus datos se hayan borrado. Vuelve a consultar antes de facturar o configurar.',
        button: 'Volver a consultar' };
    }
    if (!this.isConfigured) {
      return {
        tone: 'warning', icon: 'pi-cog', title: 'Primero conecta este comercio con la DIAN',
        description: 'El asistente pide los datos del comercio, el certificado y la numeración. Puedes hacerlo con tu contador.',
        button: 'Comenzar configuración',
      };
    }
    if (!this.isProduction) {
      return {
        tone: 'info', icon: 'pi-verified', title: 'Termina las pruebas de habilitación',
        description: 'La conexión está guardada, pero sigue en pruebas. Completa el set de habilitación y pasa a Producción.',
        button: 'Continuar habilitación',
      };
    }
    if (this.rejectedCount > 0) {
      const n = this.rejectedCount;
      return {
        tone: 'danger', icon: 'pi-exclamation-triangle', title: `${n} documento${n === 1 ? '' : 's'} necesita${n === 1 ? '' : 'n'} revisión`,
        description: n === 1
          ? 'Ábrelo, lee el mensaje de la DIAN y corrige el pedido antes de intentar de nuevo.'
          : 'Ábrelos, lee el mensaje de la DIAN y corrige los pedidos antes de intentar de nuevo.',
        button: 'Revisar inconvenientes',
      };
    }
    // Ticket 1475: aceptados por la DIAN cuyo correo no le llegó al comprador.
    if (this.correosFallidosCount > 0) {
      const n = this.correosFallidosCount;
      return {
        tone: 'warning', icon: 'pi-envelope', title: `${n} documento${n === 1 ? '' : 's'} sin correo al comprador`,
        description: 'La DIAN los aceptó, pero el correo no le llegó al comprador. Ábrelos y reenvíalo desde el detalle.',
        button: n === 1 ? 'Ver cuál' : 'Ver cuáles',
      };
    }
    // Ticket 1507: los pedidos llegan aparte; hasta entonces no se dice que todo está al día.
    if (this.cargandoPedidos) return this.tareaCargando;
    if (this.pendingOrders.length > 0) {
      const n = this.pendingOrders.length;
      return {
        tone: 'warning', icon: 'pi-send', title: `${n} pedido${n === 1 ? '' : 's'} sin factura`,
        description: 'Revisa el cliente, los productos y los impuestos. Después emítelos y Katuq hace el envío a la DIAN.',
        button: 'Ver pedidos',
      };
    }
    return {
      tone: 'success', icon: 'pi-check-circle', title: 'Todo está al día',
      description: 'No hay pedidos recientes pendientes ni documentos con inconvenientes. Puedes consultar o descargar lo emitido.',
      button: 'Ver documentos',
    };
  }

  /** Ticket 1507: la franja de estado mientras llegan la configuración, los documentos o los pedidos. */
  private get tareaCargando(): { tone: 'warning' | 'danger' | 'success' | 'info'; icon: string; title: string; description: string; button: string; cargando: boolean } {
    return {
      tone: 'info', icon: 'pi-spinner pi-spin',
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.franjaCargandoTitulo'),
      description: this.translate.instant('facturacionElectronica.facturacionElectronica.franjaCargandoDescripcion'),
      button: this.translate.instant('facturacionElectronica.facturacionElectronica.franjaCargandoBoton'),
      cargando: true,
    };
  }

  get acceptedCount(): number {
    return this.documents.filter((document) => document.status === 'accepted').length;
  }

  /** Ticket 1476: rechazados que aún piden acción; los ya reemplazados o rehechos no cuentan. */
  get rejectedCount(): number {
    return this.documents.filter((document) => this.necesitaRevision(document)).length;
  }

  /** Ticket 1475: documentos aceptados con el correo al comprador sin enviar. */
  get correosFallidosCount(): number {
    return this.documents.filter((document) => this.correoFallido(document)).length;
  }

  /**
   * Ticket 1475: el error del servidor de correo en palabras del comercio; el texto
   * técnico queda solo en el historial técnico.
   */
  mensajeCorreo(error: any): string {
    const t = String(error || '');
    if (/AUTH|credential|EAUTH|Invalid login|535/i.test(t)) return 'El servidor de correo de Katuq no aceptó el envío. Reenvíalo desde aquí; si vuelve a fallar, avísale a soporte.';
    if (/recipient|mailbox|550|553|no existe|does not exist/i.test(t)) return 'La dirección del comprador rechazó el correo. Revísala y reenvíalo.';
    if (/ETIMEDOUT|ECONN|timeout|ESOCKET|network/i.test(t)) return 'No hubo conexión con el servidor de correo. Reenvíalo en unos minutos.';
    return 'El correo no salió. Reenvíalo desde aquí; si vuelve a fallar, avísale a soporte.';
  }

  necesitaRevision(document: DianDocument): boolean {
    return this.statusGroup(document) === 'rejected' && !document.reemplazadaPor && !this.notaRechazadaYaRehecha(document);
  }

  /** Ticket 1477: pedidos sin factura que quedan fuera del período de las cifras. */
  get pendientesFueraDelPeriodo(): number {
    if (!this.feDesde || !this.feHasta) return 0;
    return this.pendingOrders.filter((order) => {
      const fecha = this.orderDate(order);
      const dia = fecha ? fecha.toISOString().slice(0, 10) : '';
      return !dia || dia < this.feDesde || dia > this.feHasta;
    }).length;
  }

  get valorPorFacturar(): number {
    return this.pendingOrders.reduce((suma, order) => suma + this.orderTotal(order), 0);
  }

  get pendingCount(): number {
    return this.documents.filter((document) => this.statusGroup(document) === 'pending').length;
  }

  get notesCount(): number {
    return this.documents.filter((document) => document.type === 'creditNote' || document.type === 'debitNote').length;
  }

  get filteredDocuments(): DianDocument[] {
    const term = this.search.trim().toLowerCase();
    const desde = this.fechaDesde ? new Date(this.fechaDesde + 'T00:00:00') : null;
    const hasta = this.fechaHasta ? new Date(this.fechaHasta + 'T23:59:59') : null;
    return this.documents.filter((document) => {
      const matchesStatus = this.statusFilter === 'all'
        || (this.statusFilter === 'rejected' ? this.necesitaRevision(document) : this.statusGroup(document) === this.statusFilter);
      const matchesType = this.typeFilter === 'all'
        || (this.typeFilter === 'notes' ? (document.type === 'creditNote' || document.type === 'debitNote' || document.type === 'supportAdjustment') : document.type === this.typeFilter);
      const fecha = this.documentDate(document);
      const matchesDate = (!desde || (!!fecha && fecha >= desde)) && (!hasta || (!!fecha && fecha <= hasta));
      const valor = Number(document.amount);
      const matchesAmount = (this.valorMinimo == null || valor >= this.valorMinimo) && (this.valorMaximo == null || valor <= this.valorMaximo);
      const haystack = [
        document.number,
        document.orderId,
        document.pedido?.numero,
        document.reference?.number,
        document.cufe,
        document.cude,
        document.correction?.description,
        document.emailDelivery?.recipient,
        document.cliente?.nombre,
        document.cliente?.documento,
      ].filter(Boolean).join(' ').toLowerCase();
      const matchesCorreo = !this.soloCorreoFallido || this.correoFallido(document);
      return matchesStatus && matchesType && matchesDate && matchesAmount && matchesCorreo && (!term || haystack.includes(term));
    });
  }

  /** Ticket 1276: cuántos filtros extra hay puestos (para el botón "Más filtros"). */
  get filtrosExtraActivos(): number {
    return [this.fechaDesde, this.fechaHasta, this.valorMinimo != null, this.valorMaximo != null, this.typeFilter !== 'all'].filter(Boolean).length;
  }

  limpiarFiltros(): void {
    this.fechaDesde = '';
    this.fechaHasta = '';
    this.valorMinimo = null;
    this.valorMaximo = null;
    this.typeFilter = 'all';
    this.statusFilter = 'all';
    this.search = '';
  }

  /** Ticket 1276: pesos con punto de miles, como en Colombia ($ 12.738.346). */
  /** 1,5 (y no 1.5): número con coma decimal, como se escribe en Colombia. */
  diasTexto(v: number | null | undefined): string { return v == null ? '' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: 1 }); }

  money(value: number | null | undefined): string {
    return value == null || isNaN(Number(value)) ? '—' : this.COP.format(Math.round(Number(value)));
  }

  /** Ticket 1276: abre el pedido de la factura en la lista de pedidos. */
  verPedido(document: DianDocument): void {
    this.abrirPedido(document.pedido?.numero);
  }

  /**
   * Ticket 1277: «Desde pedidos» también abre el pedido antes de facturarlo.
   * Ticket 1728: va con `buscar`, que abre la lista en el día del pedido y con su número buscado.
   * Con `nroPedido` la lista quedaba en la fecha de hoy y un pedido de otro día salía en 0 resultados.
   */
  abrirPedido(numero?: string | null): void {
    if (numero) this.router.navigate(['/ventas/pedidos'], { queryParams: { buscar: numero } });
  }

  get selectableOrders(): any[] {
    return this.pendingOrders.filter((order) => !this.orderReadiness(order).blocked && !this.isQueued(order));
  }

  get allSelected(): boolean {
    const selectable = this.selectableOrders;
    return selectable.length > 0 && selectable.every((order) => this.selectedOrders.has(this.orderId(order)));
  }

  // ---- Ticket 1266 (FE-13): indicadores en dinero por período ----

  setPeriodoFe(valor: string): void {
    this.periodoFe = valor as any;
    const hoy = new Date();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (valor === 'hoy') { this.feDesde = iso(hoy); this.feHasta = iso(hoy); }
    if (valor === 'mes') { this.feDesde = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)); this.feHasta = iso(hoy); }
    if (valor === 'mesAnterior') { this.feDesde = iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)); this.feHasta = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)); }
    if (valor !== 'personalizado' || (this.feDesde && this.feHasta)) this.cargarIndicadores();
  }

  setFechaFe(campo: 'feDesde' | 'feHasta', valor: string): void {
    this[campo] = valor || '';
    this.periodoFe = 'personalizado';
    if (this.feDesde && this.feHasta) this.cargarIndicadores();
  }

  cargarIndicadores(): void {
    if (!this.feDesde || !this.feHasta) this.setPeriodoFe(this.periodoFe === 'personalizado' ? 'mes' : this.periodoFe);
    this.cargandoIndicadores = true;
    this.integrationsService.getDianIndicadores(this.feDesde, this.feHasta).subscribe({
      next: (res) => { this.cargandoIndicadores = false; this.indicadoresFe = (res && res.data) || null; },
      error: () => { this.cargandoIndicadores = false; this.indicadoresFe = null; },
    });
  }

  variacionFe(campo: string): string {
    const v = this.indicadoresFe && this.indicadoresFe.variacion && this.indicadoresFe.variacion[campo];
    if (v === null || v === undefined) return '';
    return (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + '%';
  }

  /** Ticket 1501: la diferencia en pesos frente al período anterior, con signo. */
  diferenciaFe(campo: string): string {
    const i: any = this.indicadoresFe;
    const actual = Number(i?.[campo]); const previo = Number(i?.anterior?.[campo]);
    if (!i?.anterior || !Number.isFinite(actual) || !Number.isFinite(previo) || actual === previo) return '';
    return (actual > previo ? '+' : '−') + this.money(Math.abs(actual - previo));
  }

  /** Ticket 1494: 'AAAA-MM-DD' → 'DD/MM/AAAA' sin pasar por zona horaria. */
  fechaCorta(fecha: string | null | undefined): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (fecha || '');
  }

  claseVariacionFe(campo: string, bajarEsBueno = false): string {
    const v = this.indicadoresFe && this.indicadoresFe.variacion && this.indicadoresFe.variacion[campo];
    if (!v) return '';
    return (v > 0) !== bajarEsBueno ? 'fe-var-buena' : 'fe-var-mala';
  }

  // ---- Ticket 1262 (FE-05): detalle del documento ----

  abrirDetalle(document: DianDocument): void {
    this.openMenu = '';
    this.detalle = document;
    this.detalleExtra = null;
    this.cargarDetalleAmpliado(document);
  }

  cerrarDetalle(): void {
    this.detalle = null;
    this.detalleExtra = null;
  }

  @HostListener('document:keydown.escape')
  cerrarDetalleConEscape(): void {
    if (this.detalle) this.cerrarDetalle();
  }

  // ---- D-621 (ticket 1489): detalle ampliado, solo con la bandera `dianDetalleAmpliado` ----

  /** Estado de la lectura de conceptos, pago y vencimiento del documento abierto. */
  detalleExtra: DetalleAmpliado | null = null;

  /** ¿Está encendida la bandera? Apagada, el panel queda exactamente como antes. */
  get detalleAmpliadoActivo(): boolean {
    return this.features.isEnabled('dianDetalleAmpliado');
  }

  /** Solo las facturas aceptadas tienen conceptos; las demás muestran únicamente sus totales. */
  private tieneConceptos(document: DianDocument): boolean {
    return document.type === 'invoice' && document.status === 'accepted' && !!document.number;
  }

  cargarDetalleAmpliado(document: DianDocument): void {
    if (!this.detalleAmpliadoActivo || !this.tieneConceptos(document)) return;
    const numero = document.number as string;
    this.detalleExtra = { numero, estado: 'cargando', lineas: [], cuadra: true, motivo: null, impuestos: [], pago: null };
    this.integrationsService.getDianInvoiceLines(numero, true).pipe(takeUntil(this.destroy$)).subscribe({
      next: (response: any) => {
        // Si ya se abrió otro documento, esta respuesta no le corresponde.
        if (this.detalle?.number !== numero || this.detalleExtra?.numero !== numero) return;
        const d = response?.data || {};
        this.detalleExtra = {
          numero, estado: 'ok',
          lineas: Array.isArray(d.lineas) ? d.lineas : [],
          // Un servidor sin los campos nuevos (aún no desplegado) se trata como «no cuadra»: solo totales.
          cuadra: d.cuadra === true,
          motivo: d.cuadra === true ? null : (d.motivo === 'no-reconstruible' ? 'no-reconstruible' : 'pedido-cambio'),
          impuestos: Array.isArray(d.impuestos) ? d.impuestos : [],
          pago: d.pago || null,
          cartera: d.cartera?.disponible === true ? d.cartera : null,
        };
        this.changeDetector.markForCheck();
      },
      error: (err: any) => {
        if (this.detalle?.number !== numero || this.detalleExtra?.numero !== numero) return;
        // 400/404/409: la factura no se puede reconstruir y reintentar no lo cambia. Se muestran los totales con el
        // aviso; «Reintentar» queda solo para fallas pasajeras (red, servidor).
        const permanente = [400, 404, 409].includes(Number(err?.status));
        this.detalleExtra = permanente
          ? { numero, estado: 'ok', lineas: [], cuadra: false, motivo: 'no-reconstruible', impuestos: [], pago: null }
          : { numero, estado: 'error', lineas: [], cuadra: true, motivo: null, impuestos: [], pago: null };
        this.changeDetector.markForCheck();
      },
    });
  }

  /** Total del IVA y filas por tarifa para la tabla de totales. */
  filasIva(d: DianDocument): { etiqueta: string; valor: number }[] {
    const t = d.totals;
    const porTarifa = (this.detalleExtra?.estado === 'ok' && this.detalleExtra.cuadra) ? this.detalleExtra.impuestos : [];
    const filas = porTarifa.map((i) => ({
      etiqueta: this.translate.instant('facturacionElectronica.facturacionElectronica.detalleIvaTarifa', { tarifa: i.tarifa }),
      valor: i.iva,
    }));
    if (filas.length > 1 && t && t.taxTotal != null) {
      filas.push({ etiqueta: this.translate.instant('facturacionElectronica.facturacionElectronica.detalleIvaTotal'), valor: t.taxTotal });
    }
    if (!filas.length && t && t.taxTotal != null) {
      filas.push({ etiqueta: this.translate.instant('facturacionElectronica.facturacionElectronica.detalleIva'), valor: t.taxTotal });
    }
    return filas;
  }

  porIndice(i: number): number { return i; }

  /** Medio de pago en palabras (códigos DIAN 10, 42, 47, 48 y 49). */
  medioPagoTexto(codigo: string | null | undefined): string {
    const claves: Record<string, string> = { '10': 'detalleMedio10', '42': 'detalleMedio42', '47': 'detalleMedio47', '48': 'detalleMedio48', '49': 'detalleMedio49' };
    const k = codigo ? claves[codigo] : '';
    return k ? this.translate.instant('facturacionElectronica.facturacionElectronica.' + k)
             : this.translate.instant('facturacionElectronica.facturacionElectronica.detalleNoDisponible');
  }

  /** Mora en palabras: «Al día» o «N días de mora»; «No disponible» si Cartera no la pudo calcular. */
  textoMora(dias: number | null | undefined): string {
    const k = 'facturacionElectronica.facturacionElectronica.';
    if (dias === null || dias === undefined || !Number.isFinite(Number(dias))) return this.translate.instant(k + 'detalleNoDisponible');
    if (dias <= 0) return this.translate.instant(k + 'detalleAlDia');
    return this.translate.instant(dias === 1 ? k + 'detalleMora1' : k + 'detalleMoraN', { dias });
  }

  /** ¿Hay algún total emitido para mostrar? Sin él no se pinta el bloque (no se inventa). */
  tieneTotales(d: DianDocument): boolean {
    return !!d.totals && d.totals.payable != null;
  }

  /** «vence en 12 días» / «venció hace 3 días» / «vence hoy», solo con la fecha de vencimiento. */
  textoVencimiento(fecha: string | null | undefined): string {
    const dias = fecha ? diasEntre(hoyColombia(), fecha) : null;
    const k = 'facturacionElectronica.facturacionElectronica.';
    if (dias === null) return '';
    if (dias < 0) return this.translate.instant(dias === -1 ? k + 'detalleVencioHace1' : k + 'detalleVencioHaceN', { dias: -dias });
    if (dias === 0) return this.translate.instant(k + 'detalleVenceHoy');
    return this.translate.instant(dias === 1 ? k + 'detalleVenceEn1' : k + 'detalleVenceEnN', { dias });
  }

  copiarCufe(document: DianDocument): void {
    const cufe = document.cufe || document.cude || '';
    if (!cufe) return;
    navigator.clipboard?.writeText(cufe).then(
      () => Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: this.translate.instant('facturacionElectronica.facturacionElectronica.cufeCopiado'), showConfirmButton: false, timer: 1800 }),
      () => undefined,
    );
  }

  /** Enlace de consulta en la DIAN: el del documento o el estándar con el CUFE. */
  enlaceDian(document: DianDocument): string {
    const cufe = document.cufe || document.cude || '';
    return document.qrUrl || (cufe ? `https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${encodeURIComponent(cufe)}` : '');
  }

  /** WhatsApp con el número, el valor y el enlace de consulta (el comprador lo abre con su teléfono). */
  enlaceWhatsApp(document: DianDocument): string {
    const texto = `${this.documentTypeLabel(document.type)} ${document.number || ''} por ${this.money(document.amount)}. Consúltala en la DIAN: ${this.enlaceDian(document)}`;
    return 'https://wa.me/?text=' + encodeURIComponent(texto);
  }

  async reenviarCorreo(document: DianDocument): Promise<void> {
    if (!document.number || document.status !== 'accepted') return;
    const r = await Swal.fire({
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.reenviarPorCorreo'),
      input: 'email',
      inputLabel: this.translate.instant('facturacionElectronica.facturacionElectronica.correoDelComprador'),
      inputValue: document.emailDelivery?.recipient || '',
      showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.reenviar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#5F3FE0',
      validationMessage: this.translate.instant('facturacionElectronica.facturacionElectronica.escribeUnCorreoValido'),
    });
    if (!r.isConfirmed || !r.value) return;
    this.reenviando = true;
    this.integrationsService.resendDianDocument(document.number, String(r.value)).subscribe({
      next: (res) => {
        this.reenviando = false;
        const envio = res && res.data;
        if (envio) document.emailResends = [...(document.emailResends || []), envio];
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: this.translate.instant('facturacionElectronica.facturacionElectronica.documentoReenviadoA', { correo: r.value }), showConfirmButton: false, timer: 2500 });
      },
      error: (e) => {
        this.reenviando = false;
        const envio = e?.error?.data;
        if (envio) document.emailResends = [...(document.emailResends || []), envio];
        Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.noSePudoReenviar'), text: e?.error?.message || this.translate.instant('facturacionElectronica.facturacionElectronica.intentaDeNuevo') });
      },
    });
  }

  /** Ticket 1262: línea de tiempo del documento con lo que guarda la auditoría. */
  lineaDocumento(document: DianDocument): { texto: string; fecha: Date | null; tono: string; detalle?: string; soloFecha?: boolean }[] {
    const lista: { texto: string; fecha: Date | null; tono: string; detalle?: string; soloFecha?: boolean }[] = [];
    // Ticket 1485: la emisión va primero y con su hora real; sin hora conocida, solo la fecha.
    if (document.issueDate) lista.push({ texto: 'Fecha de emisión', fecha: this.documentDate(document), tono: 'neutro', soloFecha: !this.horaDeEmisionConocida(document) });
    lista.push({ texto: 'Registrado en Katuq', fecha: this.asDate(document.createdAt), tono: 'neutro' });
    const g = this.statusGroup(document);
    lista.push({
      texto: g === 'accepted' ? 'Aceptado por la DIAN' : g === 'rejected' ? 'Rechazado por la DIAN' : 'En proceso en la DIAN',
      fecha: this.asDate(document.createdAt), tono: g === 'accepted' ? 'ok' : g === 'rejected' ? 'error' : 'neutro',
      detalle: g === 'rejected' ? this.rejectionMessage(document) : undefined,
    });
    const e = document.emailDelivery;
    if (e && e.requested) {
      lista.push({ texto: e.sent ? `Correo enviado a ${e.recipient || 'el comprador'}` : 'El correo al comprador no salió', fecha: this.asDate(document.createdAt), tono: e.sent ? 'ok' : 'error', detalle: e.sent ? undefined : this.mensajeCorreo((e as any).error) });
    }
    for (const r of document.emailResends || []) {
      lista.push({ texto: r.sent ? `Reenviado a ${r.recipient}` : `No se pudo reenviar a ${r.recipient}`, fecha: r.fecha ? new Date(r.fecha) : null, tono: r.sent ? 'ok' : 'error', detalle: r.error });
    }
    // Ticket 1481: las notas que citan la factura también son parte de su historia.
    for (const n of this.notasDeFactura(document)) {
      const gn = this.statusGroup(n);
      lista.push({
        texto: `${this.documentTypeLabel(n.type)} ${n.number || ''} · ${this.etiquetaEstado(n)} · ${this.money(n.amount)}`,
        fecha: this.asDate(n.createdAt), tono: gn === 'accepted' ? 'ok' : gn === 'rejected' ? 'error' : 'neutro',
      });
    }
    // Ticket 1485: en orden de fecha y hora real (orden estable; sin fecha, al final).
    const t = (f: Date | null) => (f ? f.getTime() : Number.POSITIVE_INFINITY);
    return lista.map((e, i) => ({ e, i })).sort((a, b) => (t(a.e.fecha) - t(b.e.fecha)) || (a.i - b.i)).map(x => x.e);
  }

  /** Ticket 1481: factura aceptada que sus notas crédito dejaron en $0. */
  facturaSaldada(document: DianDocument | any): boolean {
    const s = document?.saldo;
    return document?.type === 'invoice' && document?.status === 'accepted'
      && !!s && Number(s.notasCredito) > 0 && Number(s.saldo) <= 0;
  }

  /** Ticket 1262: el correo al comprador falló y no se ha reenviado con éxito. */
  correoFallido(document: DianDocument): boolean {
    const e = document.emailDelivery;
    if (!e || !e.requested || e.sent) return false;
    return !(document.emailResends || []).some((r) => r.sent);
  }

  /**
   * Recarga las tres secciones. Si alguna ya está cargando, se cancela esa consulta
   * y se vuelve a pedir: así un refresco tras emitir una factura o una nota nunca
   * se descarta en silencio ni deja datos anteriores a la emisión.
   */
  loadDashboard(): void {
    this.cargarConfiguracion();
    this.cargarDocumentos();
    this.cargarPedidos();
    // Ticket 1266: los indicadores del período se cargan aparte (no frenan la bandeja).
    this.cargarIndicadores();
  }

  // Ticket 1507: tres consultas independientes. Cada sección se pinta cuando
  // responde la suya (antes un forkJoin esperaba a la más lenta) y cada una se
  // puede reintentar sola. `defer` también convierte en error observable los
  // fallos sincrónicos de contexto (por ejemplo, mientras cambia el comercio
  // activo), así la vista conserva su estado amigable en lugar de dejar el
  // router-outlet en blanco.
  cargarConfiguracion(): void {
    this.subConfig?.unsubscribe();
    this.cargandoConfig = true;
    this.configurationError = '';
    this.subConfig = defer(() => this.integrationsService.getIntegration('dian')).pipe(
      catchError((error) => {
        if (error?.status !== 404) this.configurationError = 'No pudimos consultar la configuración guardada.';
        return of(null);
      }),
      takeUntil(this.destroy$),
      finalize(() => { this.cargandoConfig = false; this.changeDetector.markForCheck(); }),
    ).subscribe((integration) => {
      this.integration = integration;
      this.recalcularTableroDian();
    });
  }

  // ---- D-622 (ticket 1491): línea de alerta DIAN en la franja, solo con la bandera `dianTableroEstado` ----

  /**
   * Estado de la resolución, el rango y el certificado, calculado con el MISMO cálculo del tablero de
   * «Configuración DIAN» (`calcularTablero`). Solo se llena con la configuración ya leída, activa y en
   * producción; sin ella es null y la franja no cambia.
   */
  private tableroDian: TableroDian | null = null;
  /** El día (Colombia) con el que se calculó `tableroDian`: si cambia, los días que faltan se recalculan. */
  private tableroDianHoy = '';

  private recalcularTableroDian(): void {
    this.tableroDianHoy = hoyColombia();
    this.tableroDian = mostrarTablero(true, this.integration) ? calcularTablero(this.integration.config, this.tableroDianHoy) : null;
  }

  private readonly sinAlertas: AlertaTablero[] = [];

  /**
   * Alertas vigentes de la más grave a la menos grave. Vacío con la bandera apagada, mientras carga la
   * configuración, si falló la lectura o si todo está en orden: así la franja queda como antes.
   */
  get alertasDian(): AlertaTablero[] {
    if (this.cargandoConfig || this.configurationError || !this.tableroDian) return this.sinAlertas;
    if (!this.features.isEnabled('dianTableroEstado')) return this.sinAlertas;
    // Pantalla abierta pasada la medianoche de Colombia: se recalcula con la fecha nueva (sin releer la configuración).
    if (this.tableroDianHoy !== hoyColombia()) this.recalcularTableroDian();
    return this.tableroDian ? this.tableroDian.alertas : this.sinAlertas;
  }

  iconoAlertaDian(a: AlertaTablero): string {
    return iconoNivelTablero(a.nivel);
  }

  nivelAlertaDian(a: AlertaTablero): string {
    return this.translate.instant(claveNivelTablero(a.nivel));
  }

  /** Una línea: «Resolución: Vence en 14 días», «Consecutivos: 91 % usado, quedan 90». */
  textoAlertaDian(a: AlertaTablero): string {
    // Las claves van como literales para que `npm run i18n:check` las verifique contra es.json.
    if (a.tipo === 'rango') {
      return a.nivel === 'bloqueante'
        ? this.translate.instant('facturacionElectronica.facturacionElectronica.franjaDianRangoAgotado')
        : this.translate.instant('facturacionElectronica.facturacionElectronica.franjaDianRango', { pct: a.pct, restantes: a.restantes });
    }
    const d = claveDiasTablero(a.dias ?? null);
    const cuando = this.translate.instant(d.clave, d.params);
    return a.tipo === 'resolucion'
      ? this.translate.instant('facturacionElectronica.facturacionElectronica.franjaDianResolucion', { cuando })
      : this.translate.instant('facturacionElectronica.facturacionElectronica.franjaDianCertificado', { cuando });
  }

  cargarDocumentos(): void {
    this.subDocumentos?.unsubscribe();
    this.cargandoDocumentos = true;
    this.documentsError = '';
    this.subDocumentos = defer(() => this.integrationsService.listDianDocuments(undefined, 200)).pipe(
      catchError((error) => {
        this.documentsError = this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.noFuePosibleCargarLosDocumentos'));
        return of(null);
      }),
      takeUntil(this.destroy$),
      finalize(() => { this.cargandoDocumentos = false; this.changeDetector.markForCheck(); }),
    ).subscribe((documents: any) => {
      const documentData = documents?.data || documents;
      const list = splitDianDocumentList(documentData?.invoices);
      this.documents = list.documents;
      this.technicalHistory = this.armarHistorial(list.history, list.documents);
      this.lastSync = new Date();
    });
  }

  cargarPedidos(): void {
    this.subPedidos?.unsubscribe();
    this.cargandoPedidos = true;
    this.ordersError = '';
    this.subPedidos = defer(() => this.ventasService.getOrdersByFilterOptimized(
      { sortField: 'fechaCreacion', sortOrder: -1 },
      1,
      100,
      false,
    )).pipe(
      catchError((error) => {
        this.ordersError = this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.noFuePosibleCargarLosPedidos'));
        return of({ orders: [], pagination: null } as any);
      }),
      takeUntil(this.destroy$),
      finalize(() => { this.cargandoPedidos = false; this.changeDetector.markForCheck(); }),
    ).subscribe((orders: any) => {
      const orderList = Array.isArray(orders?.orders) ? orders.orders : [];
      this.pendingOrders = orderList.filter((order: any) => this.isPendingInvoice(order));
      const ids = new Set(this.pendingOrders.map((order) => this.orderId(order)));
      this.selectedOrders.forEach((id) => { if (!ids.has(id)) this.selectedOrders.delete(id); });
    });
  }

  /** FE-02 (ticket 1277): la bandeja única, solo con la bandera `invoicingTray`. */
  /** Mismos roles que el servidor deja cargar, responder y anotar facturas recibidas, y liberar o anular facturas. */
  get puedeResponderRecibidas(): boolean {
    try { return ['Administrador', 'Super Administrador', 'Tesorero', 'Tesoreria'].includes(JSON.parse(localStorage.getItem('user') || '{}').rol); } catch (_) { return false; }
  }
  get trayEnabled(): boolean { return this.features.isEnabled('invoicingTray'); }

  /** Desde la bandeja: abre la factura en «Facturas y notas», buscada por su número. */
  abrirFacturaDesdeBandeja(numero: string): void {
    this.search = numero;
    this.selectTab('documents', true);
  }

  /** FE-06: lleva a «Nueva factura» con la revisión que dejó «Anular y refacturar», lista para confirmar. */
  abrirRevision(requestId: string): void {
    this.activeTab = 'compose'; this.openMenu = ''; this.composerOpened = true;
    this.changeDetector.detectChanges();
    this.composer?.openDraft(requestId);
  }

  /** `desplazar`: llamado desde arriba de la página (aviso, ayuda, tarjetas), lleva la vista a las pestañas (ticket 1484). */
  selectTab(tab: DashboardTab, desplazar = false): void {
    this.activeTab = tab;
    this.openMenu = '';
    if (tab === 'compose') {
      this.composerOpened = true;
      // Render before focusing: the panel can still be hidden on the first click.
      this.changeDetector.detectChanges();
      this.composer?.requestNewInvoice();
      const panel = this.composerPanel.nativeElement;
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ behavior: 'auto', block: 'start' });
    } else if (desplazar) {
      this.changeDetector.detectChanges();
      this.tabsNav.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  showDocuments(status: 'all' | DianStatusGroup, type: 'all' | 'notes' = 'all'): void {
    this.statusFilter = status;
    this.typeFilter = type;
    this.search = '';
    this.soloCorreoFallido = false;
    this.selectTab('documents', true);
  }

  doNextTask(): void {
    if (this.configurationError) { this.cargarConfiguracion(); return; }
    if (!this.isConfigured || !this.isProduction) {
      this.goToConfiguration();
      return;
    }
    if (this.rejectedCount > 0) {
      this.showDocuments('rejected');
      return;
    }
    if (this.correosFallidosCount > 0) {
      this.showDocuments('all');
      this.soloCorreoFallido = true;
      return;
    }
    if (this.pendingOrders.length > 0) this.selectTab('invoice', true);
    else this.showDocuments('all');
  }

  toggleHistory(event?: Event): void {
    event?.preventDefault();
    this.historyOpen = !this.historyOpen;
  }

  toggleMenu(document: DianDocument, event: Event): void {
    event.stopPropagation();
    const key = this.trackByDocument(0, document);
    this.openMenu = this.openMenu === key ? '' : key;
  }

  isMenuOpen(document: DianDocument): boolean {
    return this.openMenu === this.trackByDocument(0, document);
  }

  goToConfiguration(): void {
    this.router.navigate(['/integrations/configure'], { queryParams: { provider: 'dian' } });
  }

  // ===== Pedidos sin factura =====

  toggleOrder(order: any): void {
    const readiness = this.orderReadiness(order);
    if (readiness.blocked || this.isQueued(order)) return;
    const id = this.orderId(order);
    if (this.selectedOrders.has(id)) this.selectedOrders.delete(id);
    else this.selectedOrders.add(id);
  }

  toggleAllOrders(): void {
    if (this.allSelected) { this.selectedOrders.clear(); return; }
    this.selectableOrders.forEach((order) => this.selectedOrders.add(this.orderId(order)));
  }

  isSelected(order: any): boolean {
    return this.selectedOrders.has(this.orderId(order));
  }

  orderReadiness(order: any): OrderReadiness {
    if (['Cancelado', 'Precancelado'].includes(order?.estadoPago)) return { ok: false, blocked: true, label: 'Cancelado', tone: 'error' };
    // Ticket 1488: consumidor final se factura sin correo (la DIAN lo acepta; se entrega impresa o por WhatsApp).
    if (!this.orderEmail(order) && this.ordenConsumidorFinal(order)) {
      return { ok: true, blocked: false, label: this.translate.instant('facturacionElectronica.facturacionElectronica.consumidorFinalSinCorreo'), tone: 'warning' };
    }
    if (!this.orderEmail(order)) return { ok: false, blocked: true, label: 'Falta correo', tone: 'warning', completarCorreo: true };
    if (order?.estadoPago && order.estadoPago !== 'Aprobado') return { ok: true, blocked: false, label: 'Pago pendiente', tone: 'warning' };
    return { ok: true, blocked: false, label: 'Sí', tone: 'success' };
  }

  /** Ticket 1488: sin documento o con 222222222222 el backend factura a consumidor final. */
  ordenConsumidorFinal(order: any): boolean {
    const digitos = String(order?.facturacion?.documento || order?.cliente?.documento || '').replace(/\D/g, '');
    return !digitos || /^2{10,}$/.test(digitos);
  }

  /** Ticket 1488: «Falta correo» explica qué hacer y lleva a la ficha del cliente. */
  completarCorreo(order: any): void {
    const documento = String(order?.facturacion?.documento || order?.cliente?.documento || '').split('-')[0].replace(/\D/g, '');
    const buscar = documento || this.orderCustomer(order);
    Swal.fire({
      icon: 'info',
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.faltaCorreoTitulo'),
      text: this.translate.instant('facturacionElectronica.facturacionElectronica.faltaCorreoTexto', { pedido: order?.nroPedido || this.orderId(order), cliente: this.orderCustomer(order) || '' }),
      showCancelButton: !!buscar,
      confirmButtonText: buscar ? this.translate.instant('facturacionElectronica.facturacionElectronica.abrirElCliente') : this.translate.instant('comun.entendido'),
      cancelButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.ahoraNo'),
      confirmButtonColor: '#6c4ce0',
    }).then((r) => { if (r.isConfirmed && buscar) this.router.navigate(['/ventas/clienteslista'], { queryParams: { buscar } }); });
  }

  emitSelected(): void {
    const orders = this.pendingOrders.filter((order) => this.selectedOrders.has(this.orderId(order)) && !this.isQueued(order));
    if (!orders.length) return;
    if (!this.isConfigured) { this.askForConfiguration(); return; }
    const total = orders.reduce((sum, order) => sum + this.orderTotal(order), 0);
    Swal.fire({
      icon: 'question',
      title: orders.length === 1 ? this.translate.instant('facturacionElectronica.facturacionElectronica.enviarEstaFacturaALa') : this.translate.instant('facturacionElectronica.facturacionElectronica.enviarVariasFacturasALa', { cantidad: orders.length }),
      html: `<p>${this.translate.instant(orders.length === 1 ? 'facturacionElectronica.facturacionElectronica.pedido' : 'facturacionElectronica.facturacionElectronica.pedidosTitulo')} <strong>${orders.map((order) => this.escapeHtml(order.nroPedido || this.orderId(order))).join(', ')}</strong></p>`
        + `<p>${this.translate.instant('facturacionElectronica.facturacionElectronica.totalCadaPedidoConsumeUn', { total: this.escapeHtml(this.formatCop(total)) })}</p>`,
      showCancelButton: true,
      confirmButtonText: orders.length === 1 ? this.translate.instant('facturacionElectronica.facturacionElectronica.siFacturar') : this.translate.instant('facturacionElectronica.facturacionElectronica.siEmitirTodos'),
      cancelButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.todaviaNo'),
      confirmButtonColor: '#6c4ce0',
    }).then((confirmation) => {
      if (!confirmation.isConfirmed) return;
      orders.forEach((order) => this.queueInvoice(order));
      this.selectedOrders.clear();
      Swal.fire({
        icon: 'success',
        title: orders.length === 1 ? this.translate.instant('facturacionElectronica.facturacionElectronica.facturaEnviadaAProcesar') : this.translate.instant('facturacionElectronica.facturacionElectronica.variasFacturasEnviadasAProcesar', { cantidad: orders.length }),
        text: this.translate.instant('facturacionElectronica.facturacionElectronica.katuqLasFirmaraLasEnviara'),
        confirmButtonText: this.translate.instant('comun.entendido'),
      });
    });
  }

  invoiceOrder(order: any): void {
    if (!this.isConfigured) { this.askForConfiguration(); return; }
    const orderId = this.orderId(order);
    if (!orderId) {
      Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.pedidoSinIdentificacion'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.noFuePosibleIdentificarEste') });
      return;
    }
    Swal.fire({
      icon: 'question',
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.enviarEstaFacturaALa'),
      html: this.translate.instant('facturacionElectronica.facturacionElectronica.pedidoRevisaAntesQueElCliente', { pedido: this.escapeHtml(order.nroPedido || orderId) }),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.siFacturar'),
      cancelButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.todaviaNo'),
      confirmButtonColor: '#6c4ce0',
    }).then((confirmation) => {
      if (!confirmation.isConfirmed) return;
      this.queueInvoice(order, true);
    });
  }

  /**
   * Ticket 1269 (FE-18): KAI explica el rechazo en lenguaje simple. Si ya hay
   * una factura aceptada del mismo cliente y valor, ofrece cerrarlo como
   * reemplazado (con confirmación; no reenvía ni anula nada).
   */
  explicarRechazo(document: DianDocument): void {
    if (!document.number) return;
    Swal.fire({ title: this.translate.instant('facturacionElectronica.facturacionElectronica.kaiEstaRevisandoElRechazo'), allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    this.integrationsService.explicarRechazoDian(document.number).subscribe({
      next: (response: any) => {
        const r = response?.data || {};
        const reemplazo = r.reemplazo?.numero ? String(r.reemplazo.numero) : '';
        Swal.fire({
          title: this.translate.instant('facturacionElectronica.facturacionElectronica.porQueLaDianRechazo', { numero: this.escapeHtml(document.number || '') }),
          html: `<div class="kai-rechazo"><p>${this.escapeHtml(r.explicacion || '')}</p>`
            + `<p><strong>${this.translate.instant('facturacionElectronica.facturacionElectronica.queHacer')}</strong> ${this.escapeHtml(r.correccion || '')}</p>`
            + (r.mensajes?.length ? `<p class="kai-rechazo__dian">DIAN: ${this.escapeHtml(r.mensajes.join(' · '))}</p>` : '')
            + '</div>',
          showCancelButton: !!reemplazo,
          confirmButtonText: reemplazo ? this.translate.instant('facturacionElectronica.facturacionElectronica.marcarComoReemplazadaPor', { numero: this.escapeHtml(reemplazo) }) : this.translate.instant('comun.entendido'),
          cancelButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.ahoraNo'),
        }).then((res) => {
          if (res.isConfirmed && reemplazo) this.marcarReemplazada(document, reemplazo);
        });
      },
      error: (error) => Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.kaiNoPudoRevisarlo'), text: this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.intentaDeNuevoEnUn')) }),
    });
  }

  private marcarReemplazada(document: DianDocument, por: string): void {
    this.integrationsService.marcarRechazoReemplazado(document.number || '', por).subscribe({
      next: () => {
        Swal.fire({ icon: 'success', title: this.translate.instant('facturacionElectronica.facturacionElectronica.listo'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.quedoCerradaComoReemplazadaPor', { numero: document.number, por }) });
        this.loadDashboard();
      },
      error: (error) => Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.noSePudoMarcar'), text: this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.revisaQueTengasPermisoDeFacturacion')) }),
    });
  }

  /** Ticket 1269: la factura aceptada que reemplazó a este rechazo, si está en la bandeja. */
  facturaQueReemplaza(document: DianDocument): DianDocument | null {
    if (!document.reemplazadaPor) return null;
    return this.documents.find((d) => d.type === 'invoice' && d.number === document.reemplazadaPor) || null;
  }

  retryDocument(document: DianDocument): void {
    if (document.type === 'creditNote' || document.type === 'debitNote') {
      this.reenviarNota(document);
      return;
    }
    if (document.orderId) {
      this.invoiceOrder({ _id: document.orderId, nroPedido: document.orderId });
      return;
    }
    this.selectTab('compose');
  }

  private queueInvoice(order: any, notify = false): void {
    const orderId = this.orderId(order);
    this.queuedOrders.add(orderId);
    this.integrationsService.createAccountingInvoiceAsync('dian', orderId).subscribe({
      next: () => {
        if (notify) {
          Swal.fire({
            icon: 'success',
            title: this.translate.instant('facturacionElectronica.facturacionElectronica.facturaEnviadaAProcesar'),
            text: this.translate.instant('facturacionElectronica.facturacionElectronica.katuqLaFirmaraLaEnviara'),
            confirmButtonText: this.translate.instant('comun.entendido'),
          });
        }
      },
      error: (error) => {
        this.queuedOrders.delete(orderId);
        Swal.fire({
          icon: 'error',
          title: this.translate.instant('facturacionElectronica.facturacionElectronica.noSePudoIniciarLaFactura', { pedido: order.nroPedido || orderId }),
          text: this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.revisaLosDatosDelPedidoE')),
        });
      },
    });
  }

  private askForConfiguration(): void {
    Swal.fire({
      icon: 'info',
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.primeroActivaLaConexionCon'),
      text: this.translate.instant('facturacionElectronica.facturacionElectronica.abreConfiguracionDianYCompleta'),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.irAConfiguracion'),
      cancelButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.ahoraNo'),
    }).then((result) => {
      if (result.isConfirmed) this.goToConfiguration();
    });
  }

  // ===== Documentos =====

  checkStatus(document: DianDocument): void {
    this.openMenu = '';
    const trackId = document.cufe || document.cude;
    if (!trackId) {
      Swal.fire({ icon: 'info', title: this.translate.instant('facturacionElectronica.facturacionElectronica.sinCodigoDeSeguimiento'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.esteIntentoNoAlcanzoA') });
      return;
    }
    Swal.fire({ title: this.translate.instant('facturacionElectronica.facturacionElectronica.consultandoALaDian'), allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    this.integrationsService.getDianDocumentStatus(trackId).subscribe({
      next: (response: any) => {
        const data = response?.data || response;
        const accepted = data?.isValid === true;
        const messages = data?.errorMessages || data?.statusMessages || [];
        Swal.fire({
          icon: accepted ? 'success' : 'info',
          title: accepted ? this.translate.instant('facturacionElectronica.facturacionElectronica.documentoAceptadoPorLaDian') : this.translate.instant('facturacionElectronica.facturacionElectronica.respuestaDeLaDian'),
          html: `<p><strong>${this.escapeHtml(document.number || '')}</strong></p><p>${this.escapeHtml(messages.length ? messages.join(' · ') : (data?.statusDescription || 'Consulta completada.'))}</p>`,
        });
      },
      error: (error) => Swal.fire({
        icon: 'error',
        title: this.translate.instant('facturacionElectronica.facturacionElectronica.noSePudoConsultarLa'),
        text: this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.intentaloNuevamente')),
      }),
    });
  }

  download(document: DianDocument, kind: 'xml' | 'pdf' | 'applicationResponse' | 'attachedDocument'): void {
    this.openMenu = '';
    if (!document.number) return;
    if (document.status !== 'accepted') {
      Swal.fire({ icon: 'info', title: this.translate.instant('facturacionElectronica.facturacionElectronica.archivoNoDisponible'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.soloLosDocumentosAceptadosPor') });
      return;
    }
    this.integrationsService.downloadDianArtifact(document.number, kind).subscribe({
      next: (blob: Blob) => {
        const extension = kind === 'pdf' ? 'pdf' : 'xml';
        const url = URL.createObjectURL(blob);
        const link = window.document.createElement('a');
        link.href = url;
        link.download = `${document.number}-${kind}.${extension}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (error) => Swal.fire({
        icon: 'error',
        title: this.translate.instant('facturacionElectronica.facturacionElectronica.archivoNoDisponible'),
        text: this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.elDocumentoNoTieneTodaviaEste')),
      }),
    });
  }

  /** Ticket 1267 (FE-15): descarga lo que pide el contador del período elegido. */
  descargandoContador: 'excel' | 'zip' | null = null;

  descargarParaContador(formato: 'excel' | 'zip'): void {
    if (!this.feDesde || !this.feHasta || this.descargandoContador) return;
    this.descargandoContador = formato;
    this.integrationsService.descargarLibroVentas(this.feDesde, this.feHasta, formato).subscribe({
      next: (blob: Blob) => {
        this.descargandoContador = null;
        const url = URL.createObjectURL(blob);
        const link = window.document.createElement('a');
        link.href = url;
        link.download = formato === 'excel'
          ? `libro-ventas-${this.feDesde}-a-${this.feHasta}.xlsx`
          : `facturacion-${this.feDesde}-a-${this.feHasta}.zip`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.descargandoContador = null;
        Swal.fire({
          icon: 'error',
          title: this.translate.instant('facturacionElectronica.facturacionElectronica.noPudimosDescargarlo'),
          text: formato === 'zip'
            ? this.translate.instant('facturacionElectronica.facturacionElectronica.siElPeriodoTieneMuchos')
            : this.translate.instant('facturacionElectronica.facturacionElectronica.intentaDeNuevoEnUn'),
        });
      },
    });
  }

  /**
   * Ticket 1279: nota "desde afuera". Busca la factura aceptada a citar por
   * número, cliente o CUFE entre las de la bandeja y sigue con la misma nota.
   */
  notaDesdeAfuera(tipo: 'credit' | 'debit'): void {
    const facturas = this.documents.filter((d) => d.type === 'invoice' && d.status === 'accepted' && d.number && d.cufe);
    Swal.fire({
      title: tipo === 'credit' ? this.translate.instant('facturacionElectronica.facturacionElectronica.notaCreditoQueFacturaCorriges') : this.translate.instant('facturacionElectronica.facturacionElectronica.notaDebitoQueFacturaCorriges'),
      input: 'text',
      inputLabel: this.translate.instant('facturacionElectronica.facturacionElectronica.numeroDeLaFacturaNombre'),
      inputPlaceholder: this.translate.instant('facturacionElectronica.facturacionElectronica.ejemploJuls41'),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('comun.buscar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      inputValidator: (value) => (value || '').trim() ? null : 'Escribe qué factura buscas',
    }).then((result) => {
      if (!result.isConfirmed) return;
      const texto = String(result.value || '').trim().toLowerCase();
      const exacta = facturas.find((d) => (d.number || '').toLowerCase() === texto || (d.cufe || '').toLowerCase() === texto);
      const encontradas = exacta ? [exacta] : facturas.filter((d) =>
        (d.number || '').toLowerCase().includes(texto)
        || (d.cliente?.nombre || '').toLowerCase().includes(texto)
        || (d.cliente?.documento || '').toLowerCase().includes(texto));
      if (!encontradas.length) {
        Swal.fire({ icon: 'info', title: this.translate.instant('facturacionElectronica.facturacionElectronica.noLaEncontramos'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.soloSeCitanFacturasAceptadas') });
        return;
      }
      if (encontradas.length === 1) {
        this.iniciarNota(encontradas[0], tipo);
        return;
      }
      const opciones: Record<string, string> = {};
      // SweetAlert pinta las opciones como HTML: todo dato del comercio va escapado.
      encontradas.slice(0, 30).forEach((d) => {
        opciones[d.number || ''] = this.escapeHtml(`${d.number} · ${d.cliente?.nombre || 'sin cliente'} · ${this.money(d.saldo ? d.saldo.saldo : d.amount)}`);
      });
      Swal.fire({
        title: this.translate.instant('facturacionElectronica.facturacionElectronica.eligeLaFactura'),
        input: 'select',
        inputOptions: opciones,
        showCancelButton: true,
        confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.continuar'),
        cancelButtonText: this.translate.instant('comun.cancelar'),
      }).then((r) => {
        const elegida = r.isConfirmed ? encontradas.find((d) => d.number === r.value) : null;
        if (elegida) this.iniciarNota(elegida, tipo);
      });
    });
  }

  /** Ticket 1279: nota crédito o débito directa sobre una factura (fila y detalle). */
  iniciarNota(document: DianDocument, tipo: 'credit' | 'debit'): void {
    this.openMenu = '';
    if (!this.facturaCitable(document)) return;
    if (tipo === 'debit') {
      this.openAdjustmentForm(document, 'debit');
      return;
    }
    // Ticket 1481: con saldo $0 no hay nada que acreditar.
    if (this.facturaSaldada(document)) {
      Swal.fire({ icon: 'info', title: 'La factura ya está en $0', text: `${document.number} quedó anulada con sus notas crédito: no admite otra nota crédito.` });
      return;
    }
    Swal.fire({
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.laNotaCreditoEsPor'),
      input: 'select',
      inputOptions: { credit_adjust: 'No: una parte (por línea o por valor)', credit_full: 'Sí: anular toda la factura' },
      showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.continuar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
    }).then((result) => {
      if (!result.isConfirmed) return;
      if (result.value === 'credit_full') this.confirmFullCreditNote(document);
      else this.openAdjustmentForm(document, 'credit');
    });
  }

  /**
   * Ticket 1242: una nota rechazada se corrige volviendo a hacerla sobre su factura.
   * Si guardó lo que corregía, se puede reenviar igual; si no, se abre la nota de cero.
   * La rechazada no tiene efecto fiscal: el número de la nueva es otro.
   */
  private reenviarNota(nota: DianDocument): void {
    const ref = nota.reference || {};
    const factura = this.documents.find((d) => d.type === 'invoice' && d.status === 'accepted' && d.number === ref.number)
      || (ref.number && ref.cufe
        ? { type: 'invoice', status: 'accepted', number: ref.number, cufe: ref.cufe, issueDate: ref.issueDate, orderId: nota.orderId } as DianDocument
        : null);
    if (!factura) {
      Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.noEncontramosLaFactura'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.estaNotaNoTieneGuardada') });
      return;
    }
    const tipo: 'credit' | 'debit' = nota.type === 'creditNote' ? 'credit' : 'debit';
    const correccion = nota.correction?.code && nota.correction?.description ? nota.correction : null;
    if (!correccion) {
      this.iniciarNota(factura, tipo);
      return;
    }
    const ajuste = nota.adjustment && Number(nota.adjustment.baseAmount) > 0 ? nota.adjustment : null;
    const que = ajuste
      ? this.translate.instant('facturacionElectronica.facturacionElectronica.ajustePorValorMasIva', { descripcion: this.escapeHtml(ajuste.description || correccion.description), valor: this.formatCop(Number(ajuste.baseAmount)), iva: Number(ajuste.taxRate || 0) })
      : (tipo === 'credit' && correccion.code === '2' ? this.translate.instant('facturacionElectronica.facturacionElectronica.anularTodaLaFacturaMinuscula') : this.escapeHtml(correccion.description));
    Swal.fire({
      icon: 'question',
      title: this.translate.instant(tipo === 'credit' ? 'facturacionElectronica.facturacionElectronica.reenviarLaNotaCredito' : 'facturacionElectronica.facturacionElectronica.reenviarLaNotaDebito'),
      html: this.translate.instant('facturacionElectronica.facturacionElectronica.sobreLaFacturaSaleConUn', { factura: this.escapeHtml(factura.number || ''), que }),
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.reenviarIgual'),
      denyButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.cambiarla'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
    }).then((r) => {
      if (r.isDenied) { this.iniciarNota(factura, tipo); return; }
      if (!r.isConfirmed) return;
      if (tipo === 'credit' && !ajuste && this.hasAcceptedCreditNote(factura)) {
        Swal.fire({ icon: 'info', title: this.translate.instant('facturacionElectronica.facturacionElectronica.estaFacturaYaTieneNota'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.revisaLaNotaEnLa') });
        return;
      }
      this.sendNote(factura, tipo, { code: String(correccion.code), description: String(correccion.description) },
        ajuste ? { description: String(ajuste.description || correccion.description), baseAmount: Number(ajuste.baseAmount), taxRate: Number(ajuste.taxRate || 0) } : undefined);
    });
  }

  /** Ticket 1242: una nota rechazada que ya se rehízo y la DIAN aceptó no se vuelve a ofrecer. */
  notaRechazadaYaRehecha(document: DianDocument): boolean {
    if (document.type !== 'creditNote' && document.type !== 'debitNote') return false;
    const cuando = this.documentDate(document)?.getTime() || 0;
    return this.documents.some((d) => d !== document
      && d.type === document.type
      && d.status === 'accepted'
      && d.reference?.number === document.reference?.number
      && (this.documentDate(d)?.getTime() || 0) >= cuando);
  }

  /** Ticket 1279: notas de la bandeja que citan esta factura. */
  notasDeFactura(document: DianDocument): DianDocument[] {
    if (document.type !== 'invoice' || !document.number) return [];
    return this.documents.filter((n) => n.type !== 'invoice' && n.reference?.number === document.number);
  }

  /** Ticket 1279: la factura que cita una nota, si está en la bandeja. */
  facturaDeNota(document: DianDocument): DianDocument | null {
    if (document.type === 'invoice' || !document.reference?.number) return null;
    return this.documents.find((f) => f.type === 'invoice' && f.number === document.reference?.number) || null;
  }

  private facturaCitable(document: DianDocument): boolean {
    if (document.type !== 'invoice' || document.status !== 'accepted') return false;
    if (!document.number || !document.cufe) {
      Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.facturaIncompleta'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.noSeEncontroElNumero') });
      return false;
    }
    return true;
  }

  /** Factura y notas tienen PDF, XML y correo; el documento soporte y el tiquete POS se ven en su pantalla (sin descargas desde aquí). */
  tienePdf(d: { type: string }): boolean { return d.type === 'invoice' || d.type === 'creditNote' || d.type === 'debitNote'; }

  documentTypeLabel(type: DianDocumentType): string {
    if (type === 'creditNote') return 'Nota crédito';
    if (type === 'debitNote') return 'Nota débito';
    if (type === 'supportDocument') return this.translate.instant('facturacionElectronica.soporte.pestana');
    if (type === 'supportAdjustment') return this.translate.instant('facturacionElectronica.soporte.ajustar');
    if (type === 'posTicket') return this.translate.instant('facturacionElectronica.pos.pestana');
    return 'Factura';
  }

  statusGroup(document: DianDocument): DianStatusGroup {
    if (document.status === 'accepted') return 'accepted';
    if (document.status === 'rejected' || document.status === 'failed') return 'rejected';
    return 'pending';
  }

  /** Ticket 1476: un rechazo ya reemplazado o rehecho se rotula aparte. */
  etiquetaEstado(document: DianDocument): string {
    if (this.statusGroup(document) === 'rejected' && !this.necesitaRevision(document)) return 'Reemplazada';
    if (this.rechazadaPorDian(document)) return 'Rechazada por DIAN';
    if (this.facturaSaldada(document)) return 'Anulada con nota crédito';
    return this.statusLabel(document.status);
  }

  /**
   * Ticket 1479: una nota que la DIAN rechazó podía quedar guardada como "failed"
   * (NC5). Sí llegó a la DIAN: no es "No enviada".
   */
  rechazadaPorDian(document: DianDocument | any): boolean {
    if (document?.status === 'rejected') return true;
    if (document?.status !== 'failed') return false;
    const error = document.error || {};
    return error.code === 'DIAN_REJECTED' || /^DIAN_REJECTED\b/.test(String(error.message || ''));
  }

  statusLabel(status: DianStatus): string {
    if (status === 'accepted') return 'Aceptada';
    if (status === 'rejected') return 'Rechazada';
    if (status === 'failed') return 'No enviada';
    if (status === 'processing' || status === 'pending') return 'En proceso';
    return status || 'En proceso';
  }

  statusIcon(document: DianDocument): string {
    const group = this.statusGroup(document);
    return group === 'accepted' ? 'pi-check' : group === 'rejected' ? 'pi-times' : 'pi-clock';
  }

  rejectionCode(document: DianDocument): string {
    // Solo códigos que la DIAN entiende (números); los internos (DIAN_REJECTED…) no se le muestran al comercio.
    const code = String(document.error?.code || document.dianResponse?.statusCode || '');
    return /^\d{1,4}$/.test(code) ? code : '';
  }

  /** Ticket 1480: la DIAN ya tenía ese documento (regla 90); reenviar puede duplicarlo. */
  esDocumentoYaProcesado(document: DianDocument): boolean {
    return /Regla:\s*90\b|procesado anteriormente/i.test(this.rejectionMessage(document));
  }

  rejectionMessage(document: DianDocument): string {
    const response = document.dianResponse || {};
    const messages = Array.isArray(response.errorMessages) ? response.errorMessages : [];
    const sinCodigo = (t: string) => t.replace(/^[A-Z][A-Z0-9_]{3,}:\s*/, '');
    return sinCodigo(String(document.error?.message || ''))
      || (messages.length ? messages.join(' · ') : '')
      || response.statusDescription
      || 'La DIAN no aceptó el documento. Consulta el detalle y corrige los datos antes de reintentar.';
  }

  /** Ticket 1276: razón social o nombre del cliente; el correo solo si no se pudo resolver. */
  documentCustomer(document: DianDocument): string {
    return document.cliente?.nombre || document.emailDelivery?.recipient || '';
  }

  /** Ticket 1276: "NIT 901072822-4" o "CC 1039449871". */
  documentCustomerId(document: DianDocument): string {
    const c = document.cliente;
    if (!c || !c.documento) return '';
    return [c.tipoDocumento || '', c.documento].filter(Boolean).join(' ');
  }

  /**
   * Ticket 1490: el historial técnico también muestra cada envío a la DIAN y cada
   * correo (enviado, fallido o reenviado) de facturas y notas, no solo el set de
   * pruebas. Del más reciente al más antiguo; los 60 últimos.
   */
  private armarHistorial(registros: any[], documentos: DianDocument[]): any[] {
    const eventos: any[] = [...(registros || [])];
    for (const d of documentos || []) {
      const nombre = `${this.documentTypeLabel(d.type)} ${d.number || '(sin número)'}`;
      const rechazo = this.statusGroup(d) === 'rejected' ? ` · ${this.rejectionMessage(d)}` : '';
      eventos.push({ type: 'envioDocumento', status: d.status, createdAt: d.createdAt, message: `${nombre} · ${this.etiquetaEstado(d)}${rechazo}` });
      const e = d.emailDelivery;
      if (e && e.requested) {
        eventos.push({ type: 'correo', status: e.sent ? 'success' : 'failed', createdAt: d.createdAt,
          message: e.sent ? `${nombre}: correo enviado a ${e.recipient || 'el comprador'}` : `${nombre}: el correo no salió. ${this.mensajeCorreo((e as any).error)}` });
      }
      for (const r of d.emailResends || []) {
        eventos.push({ type: 'correo', status: r.sent ? 'success' : 'failed', createdAt: r.fecha,
          message: r.sent ? `${nombre}: reenviado a ${r.recipient}` : `${nombre}: no se pudo reenviar a ${r.recipient}` });
      }
    }
    const t = (x: any) => this.entryDate(x)?.getTime() || 0;
    return eventos.sort((a, b) => t(b) - t(a)).slice(0, 60);
  }

  historyLabel(entry: any): string {
    if (entry?.type === 'envioDocumento') return 'Envío DIAN';
    if (entry?.type === 'correo') return 'Correo';
    if (entry?.type === 'habilitationSet') return 'Set de pruebas';
    if (entry?.type === 'habilitationStatus') return 'Consulta';
    return 'Registro';
  }

  historyMessage(entry: any): string {
    if (entry?.type === 'habilitationSet') return 'Envío del set de pruebas de habilitación a la DIAN.';
    if (entry?.type === 'habilitationStatus') return 'Consulta del estado del set de pruebas.';
    return entry?.message || entry?.error?.message || 'Registro técnico de la integración.';
  }

  historyTone(entry: any): 'success' | 'error' | 'info' {
    if (entry?.status === 'accepted' || entry?.status === 'success') return 'success';
    if (entry?.status === 'rejected' || entry?.status === 'failed' || entry?.error) return 'error';
    return 'info';
  }

  /**
   * Ticket 1485: la hora real de emisión. El XML siempre la lleva; la auditoría la
   * guarda desde este ticket (issueTime). En documentos anteriores se usa la hora
   * de registro si es del mismo día en Colombia; si no, queda solo la fecha.
   */
  documentDate(document: DianDocument): Date | null {
    if (!document.issueDate) return this.asDate(document.createdAt);
    if (document.issueTime) {
      const exacta = new Date(`${document.issueDate}T${document.issueTime}`);
      if (!Number.isNaN(exacta.getTime())) return exacta;
    }
    const registro = this.asDate(document.createdAt);
    if (registro && this.fechaColombia(registro) === document.issueDate) return registro;
    return new Date(`${document.issueDate}T12:00:00`);
  }

  /** Ticket 1485: true si se conoce la hora de emisión; si no, se muestra solo la fecha. */
  horaDeEmisionConocida(document: DianDocument): boolean {
    if (!document.issueDate) return !!this.asDate(document.createdAt);
    if (document.issueTime) return true;
    const registro = this.asDate(document.createdAt);
    return !!registro && this.fechaColombia(registro) === document.issueDate;
  }

  private fechaColombia(fecha: Date): string {
    return new Date(fecha.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  }

  entryDate(entry: any): Date | null {
    return this.asDate(entry?.createdAt);
  }

  orderDate(order: any): Date | null {
    return this.asDate(order?.fechaCreacion || order?.createdAt || order?.fecha);
  }

  orderCustomer(order: any): string {
    return order?.facturacion?.nombres
      || order?.cliente?.nombres_completos
      || order?.cliente?.nombre
      || order?.datosFacturacion?.nombres_completos
      || 'Cliente sin nombre';
  }

  orderEmail(order: any): string {
    return order?.facturacion?.correoElectronico
      || order?.cliente?.correo_electronico_comprador
      || order?.cliente?.correoElectronico
      || order?.cliente?.email
      || '';
  }

  orderTotal(order: any): number {
    return Number(order?.totalPedididoConDescuento ?? order?.totalPedido ?? order?.total ?? 0);
  }

  orderId(order: any): string {
    return String(order?._id || order?.id || order?.cd || '');
  }

  isQueued(order: any): boolean {
    return this.queuedOrders.has(this.orderId(order));
  }

  initial(value: string): string {
    return (value || '?').trim().charAt(0).toUpperCase() || '?';
  }

  avatarColor(value: string): string {
    const text = value || '';
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  }

  hasAcceptedCreditNote(document: DianDocument): boolean {
    return this.documents.some((item) =>
      item.type === 'creditNote'
      && item.status === 'accepted'
      && item.reference?.number === document.number,
    );
  }

  trackByDocument(index: number, document: DianDocument): string {
    return document.id || document.number || String(index);
  }

  trackByOrder(index: number, order: any): string {
    // Angular invokes trackBy as a standalone callback, so it must not depend
    // on the component's `this` context.
    return String(order?._id || order?.id || order?.cd || order?.nroPedido || index);
  }

  private confirmFullCreditNote(document: DianDocument): void {
    if (this.hasAcceptedCreditNote(document)) {
      Swal.fire({ icon: 'info', title: this.translate.instant('facturacionElectronica.facturacionElectronica.estaFacturaYaTieneNota'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.revisaLaNotaEnLa') });
      return;
    }
    Swal.fire({
      icon: 'warning',
      title: this.translate.instant('facturacionElectronica.facturacionElectronica.anularTodaLaFactura'),
      html: this.translate.instant('facturacionElectronica.facturacionElectronica.seEnviaraUnaNotaCredito', { numero: this.escapeHtml(document.number || '') }),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.siAnularFactura'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#c23934',
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.sendNote(document, 'credit', {
        code: '2',
        description: 'Anulación de factura electrónica',
      });
    });
  }

  /** Ticket 1279: carga las líneas de la factura (si se puede) y abre la nota. */
  private openAdjustmentForm(document: DianDocument, noteType: 'credit' | 'debit'): void {
    Swal.fire({ title: this.translate.instant('facturacionElectronica.facturacionElectronica.cargandoLaFactura'), allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    this.integrationsService.getDianInvoiceLines(document.number || '').subscribe({
      next: (response: any) => this.mostrarFormularioNota(document, noteType, response?.data?.lineas || []),
      // Sin líneas la nota sigue disponible por valor.
      error: () => this.mostrarFormularioNota(document, noteType, []),
    });
  }

  private mostrarFormularioNota(document: DianDocument, noteType: 'credit' | 'debit', lineas: LineaFactura[]): void {
    const causes = noteType === 'credit'
      ? [['1', this.translate.instant('facturacionElectronica.facturacionElectronica.causaDevolucionParcial')], ['3', this.translate.instant('facturacionElectronica.facturacionElectronica.causaRebajaODescuento')], ['4', this.translate.instant('facturacionElectronica.facturacionElectronica.causaAjusteDePrecio')], ['5', this.translate.instant('facturacionElectronica.facturacionElectronica.causaOtroMotivo')]]
      : [['1', this.translate.instant('facturacionElectronica.facturacionElectronica.causaIntereses')], ['2', this.translate.instant('facturacionElectronica.facturacionElectronica.causaGastosPorCobrar')], ['3', this.translate.instant('facturacionElectronica.facturacionElectronica.causaCambioDelValor')], ['4', this.translate.instant('facturacionElectronica.facturacionElectronica.causaOtroMotivo')]];
    const options = causes.map(([code, label]) => `<option value="${code}">${code} — ${label}</option>`).join('');
    const saldo = document.saldo ? document.saldo.saldo : Number(document.amount || 0);
    const opcionesLinea = lineas.map((l) =>
      `<option value="${Number(l.linea)}">${Number(l.linea)} — ${this.escapeHtml(String(l.descripcion || ''))} · ${Number(l.cantidad)} × ${this.escapeHtml(this.money(l.valorUnitario))} + IVA ${Number(l.tarifaIva)}%</option>`).join('');
    const bloqueLinea = lineas.length ? `
          <label for="dian-note-line">${this.translate.instant('facturacionElectronica.facturacionElectronica.sobreQueLineaDeLa')}</label>
          <select id="dian-note-line" class="swal2-select"><option value="">${this.translate.instant('facturacionElectronica.facturacionElectronica.ningunaEscriboElValor')}</option>${opcionesLinea}</select>
          <div id="dian-note-qty-box" style="display:none">
            <label for="dian-note-qty">${this.translate.instant('facturacionElectronica.facturacionElectronica.cantidad')}</label>
            <input id="dian-note-qty" type="number" min="0.001" step="any" class="swal2-input">
          </div>` : '';
    const textoSaldo = noteType === 'credit'
      ? `<p class="dian-note-saldo">${this.translate.instant('facturacionElectronica.facturacionElectronica.saldoDisponibleDe', { factura: this.escapeHtml(document.number || this.translate.instant('facturacionElectronica.facturacionElectronica.laFactura')) })} <strong>${this.escapeHtml(this.money(saldo))}</strong></p>`
      : '';

    Swal.fire({
      title: noteType === 'credit' ? this.translate.instant('facturacionElectronica.facturacionElectronica.nuevaNotaCredito') : this.translate.instant('facturacionElectronica.facturacionElectronica.nuevaNotaDebito'),
      html: `
        <div class="dian-note-form">
          ${textoSaldo}
          ${bloqueLinea}
          <label for="dian-note-cause">${this.translate.instant('facturacionElectronica.facturacionElectronica.motivo')}</label>
          <select id="dian-note-cause" class="swal2-select">${options}</select>
          <label for="dian-note-description">${this.translate.instant('facturacionElectronica.facturacionElectronica.explicaElAjuste')}</label>
          <input id="dian-note-description" class="swal2-input" placeholder="${this.translate.instant('facturacionElectronica.facturacionElectronica.ejemploDescuentoAcordadoConEl')}">
          <label for="dian-note-base">${this.translate.instant('facturacionElectronica.facturacionElectronica.valorAntesDeIva')}</label>
          <input id="dian-note-base" type="number" min="0.01" step="0.01" class="swal2-input" placeholder="0">
          <label for="dian-note-tax">${this.translate.instant('facturacionElectronica.facturacionElectronica.iva')}</label>
          <select id="dian-note-tax" class="swal2-select"><option value="0">0%</option><option value="5">5%</option><option value="19">19%</option></select>
        </div>`,
      showCancelButton: true,
      confirmButtonText: this.translate.instant('facturacionElectronica.facturacionElectronica.revisarYEnviar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      didOpen: (popup) => this.conectarLineaDeNota(popup, lineas, noteType),
      preConfirm: () => {
        const popup = Swal.getPopup();
        const code = (popup?.querySelector('#dian-note-cause') as HTMLSelectElement)?.value;
        const description = (popup?.querySelector('#dian-note-description') as HTMLInputElement)?.value.trim();
        const baseAmount = Number((popup?.querySelector('#dian-note-base') as HTMLInputElement)?.value);
        const taxRate = Number((popup?.querySelector('#dian-note-tax') as HTMLSelectElement)?.value);
        const linea = lineas.find((l) => String(l.linea) === (popup?.querySelector('#dian-note-line') as HTMLSelectElement)?.value);
        const cantidad = Number((popup?.querySelector('#dian-note-qty') as HTMLInputElement)?.value);
        if (linea && (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > linea.cantidad)) {
          return Swal.showValidationMessage(this.translate.instant('facturacionElectronica.facturacionElectronica.laCantidadDebeEstarEntre', { maximo: linea.cantidad }));
        }
        if (!description) return Swal.showValidationMessage(this.translate.instant('facturacionElectronica.facturacionElectronica.escribePorQueNecesitasEl'));
        if (!Number.isFinite(baseAmount) || baseAmount <= 0) return Swal.showValidationMessage(this.translate.instant('facturacionElectronica.facturacionElectronica.ingresaUnValorMayorQue'));
        const total = Math.round(baseAmount * (1 + taxRate / 100) * 100) / 100;
        if (noteType === 'credit' && total > saldo + 1) {
          return Swal.showValidationMessage(this.translate.instant('facturacionElectronica.facturacionElectronica.conIvaSonYElSaldo', { total: this.money(total), saldo: this.money(saldo) }));
        }
        return { code, description, baseAmount, taxRate };
      },
    }).then((result) => {
      if (!result.isConfirmed || !result.value) return;
      const value = result.value as { code: string; description: string; baseAmount: number; taxRate: number };
      this.sendNote(document, noteType, { code: value.code, description: value.description }, {
        description: value.description,
        baseAmount: value.baseAmount,
        taxRate: value.taxRate,
      });
    });
  }

  /**
   * Ticket 1279: al elegir una línea y su cantidad se llenan el valor sin IVA,
   * la tarifa y la descripción; siguen editables.
   */
  private conectarLineaDeNota(popup: HTMLElement, lineas: LineaFactura[], noteType: 'credit' | 'debit'): void {
    const linea = popup.querySelector('#dian-note-line') as HTMLSelectElement | null;
    if (!linea) return;
    const caja = popup.querySelector('#dian-note-qty-box') as HTMLElement;
    const cantidad = popup.querySelector('#dian-note-qty') as HTMLInputElement;
    const base = popup.querySelector('#dian-note-base') as HTMLInputElement;
    const iva = popup.querySelector('#dian-note-tax') as HTMLSelectElement;
    const descripcion = popup.querySelector('#dian-note-description') as HTMLInputElement;
    let descripcionAutomatica = '';
    const llenar = () => {
      const l = lineas.find((x) => String(x.linea) === linea.value);
      caja.style.display = l ? '' : 'none';
      if (!l) return;
      const n = Number(cantidad.value);
      if (!Number.isFinite(n) || n <= 0) return;
      // La línea completa usa su valor exacto; una parte, el unitario neto por la cantidad.
      base.value = String(n === l.cantidad ? l.valorLinea : Math.round(l.valorUnitario * n * 100) / 100);
      iva.value = String(l.tarifaIva);
      if (!descripcion.value.trim() || descripcion.value === descripcionAutomatica) {
        descripcionAutomatica = `${noteType === 'credit' ? 'Devolución' : 'Ajuste'} de ${n} × ${l.descripcion}`.slice(0, 200);
        descripcion.value = descripcionAutomatica;
      }
    };
    linea.addEventListener('change', () => {
      const l = lineas.find((x) => String(x.linea) === linea.value);
      if (l) cantidad.value = String(l.cantidad);
      llenar();
    });
    cantidad.addEventListener('input', llenar);
  }

  private sendNote(
    document: DianDocument,
    noteType: 'credit' | 'debit',
    correction: { code: string; description: string },
    adjustment?: { description: string; baseAmount: number; taxRate: number },
  ): void {
    const issueDate = document.issueDate || this.dateOnly(document.createdAt);
    if (!document.number || !document.cufe || !issueDate) {
      Swal.fire({ icon: 'error', title: this.translate.instant('facturacionElectronica.facturacionElectronica.faltanDatosFiscales'), text: this.translate.instant('facturacionElectronica.facturacionElectronica.noSePudoIdentificarCompletamente') });
      return;
    }
    Swal.fire({ title: this.translate.instant('facturacionElectronica.facturacionElectronica.transmitiendoALaDian'), allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    this.integrationsService.createDianNote(noteType, {
      // Ticket 1279: una factura libre no tiene pedido; el servidor la ubica por número y CUFE.
      ...(document.orderId ? { orderId: document.orderId } : {}),
      reference: { number: document.number, cufe: document.cufe, issueDate },
      correction,
      adjustment,
    }).subscribe({
      next: (response: any) => {
        const note = response?.data || response;
        Swal.fire({
          icon: 'success',
          title: noteType === 'credit' ? this.translate.instant('facturacionElectronica.facturacionElectronica.notaCreditoAceptada') : this.translate.instant('facturacionElectronica.facturacionElectronica.notaDebitoAceptada'),
          text: this.translate.instant('facturacionElectronica.facturacionElectronica.fueRecibidaPorLaDian', { numero: note?.number || this.translate.instant('facturacionElectronica.facturacionElectronica.laNota') }),
        }).then(() => this.loadDashboard());
      },
      error: (error) => Swal.fire({
        icon: 'error',
        title: this.translate.instant('facturacionElectronica.facturacionElectronica.laNotaNoPudoCompletarse'),
        text: this.errorMessage(error, this.translate.instant('facturacionElectronica.facturacionElectronica.revisaLosDatosEIntentalo')),
      }),
    });
  }

  private isPendingInvoice(order: any): boolean {
    if (!order || order.nroFactura || order.facturacionElectronica?.invoiceId) return false;
    // Ticket 1478: los pedidos del set de habilitación DIAN no son ventas por facturar.
    if (order.dianTestData === true || order.typeOrder === 'Prueba DIAN') return false;
    // Ticket 1729: un pedido anulado no está por facturar; no se lista ni suma en «Desde pedidos».
    if (['Cancelado', 'Precancelado'].includes(order.estadoPago)) return false;
    if (!Array.isArray(order.carrito) || order.carrito.length === 0) return false;
    return true;
  }

  private asDate(value: any): Date | null {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value?.toDate === 'function') return value.toDate();
    if (typeof value?._seconds === 'number') return new Date(value._seconds * 1000);
    if (typeof value?.seconds === 'number') return new Date(value.seconds * 1000);
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private dateOnly(value: any): string {
    const date = this.asDate(value);
    return date ? date.toISOString().slice(0, 10) : '';
  }

  private formatCop(value: number): string {
    return '$' + Math.round(value || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  private errorMessage(error: any, fallback: string): string {
    return error?.error?.message || error?.message || fallback;
  }

  private escapeHtml(value: any): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
