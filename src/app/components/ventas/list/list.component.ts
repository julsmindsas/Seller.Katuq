import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  Renderer2,
  ViewChild,
  AfterViewInit,
  HostListener,
  OnDestroy,
  ChangeDetectorRef,
  inject,
} from "@angular/core";
import {
  trigger,
  state,
  style,
  transition,
  animate,
} from "@angular/animations";
import { VentasService } from "../../../shared/services/ventas/ventas.service";
import { PaginatedOrdersResponse } from "../../despachos/interfaces/paginated-orders.interface";
import {
  Carrito,
  Cliente,
  EstadoPago,
  EstadoProceso,
  EstadoProcesoFiltros,
  Pedido,
} from "../modelo/pedido";
import { Table } from "primeng/table";
import { PaymentService } from "../../../shared/services/ventas/payment.service";
import { calcularTotalesCanonico } from "../../../shared/services/ventas/iva-canonico";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { jsPDF } from "jspdf";
import { ActivatedRoute, Router } from "@angular/router";
// import * as jsPDF from 'jspdf';
import html2canvas from "html2canvas";
import Swal from "sweetalert2";
import { armarInforme, nombreArchivo } from "./informe-ventas/informe-ventas.util";
import { construirLibroInformeVentas, construirLibroPedidos } from "./informe-ventas/informe-ventas-excel";
import { dibujarGraficos } from "./informe-ventas/informe-ventas-graficos";
import { FormBuilder, Validators } from "@angular/forms";
import { PedidoEntregaComponent } from "../entrega/pedido-entrega.component";
import { PedidosUtilService } from "../service/pedidos.util.service";
import { UserLogged } from "../../../shared/models/User/UserLogged";
import { UserLite } from "../../../shared/models/User/UserLite";
import { ClienteFactura, clienteDeFactura, facturaPorErrorAConsumidorFinal } from "../../../shared/utils/cliente-factura";
import { escaparHtml } from "../../../shared/utils/escapar-html";
import { bodegaDeLineaAlEditar } from "../../../shared/utils/bodega-zona";
import { DevolucionPagoService } from "../../../shared/services/ventas/devolucion-pago.service";
import { DevolucionPagoVista, devolucionPagoDe, puedeMarcarDevolucion } from "../../../shared/utils/devolucion-pago";
import { abrirMarcarDevuelto } from "../../../shared/utils/devolucion-pago-dialogo";
import { abrirAvisosPago } from "../../../shared/utils/avisos-pago-dialogo";
import { resumenCampana } from "../../../shared/utils/origen-campana";
import { abrirHistorialPago } from "../../tesoreria/components/linea-tiempo-pago/linea-tiempo-pago.component";
import { esFamiliaAdministrador, normalizarRol } from "../../../shared/utils/roles";
// Ticket 1618 (openspec descuento-linea-edicion-pedido): mismo saneo 0-100 que usa el carrito
// de Venta asistida (`carrito.component.ts::onDescLineaChange`) y el POS.
import { sanearDescuento } from "../../../shared/utils/pos-linea-precio";
import { TranslateService } from "@ngx-translate/core";
import {
  aplicarResultadoCodigo,
  clienteIdParaCodigo,
  lineasParaCodigo,
  ResultadoCodigo,
} from "../../../shared/utils/codigo-descuento";
import { FilterService, LazyLoadEvent, MenuItem } from "primeng/api";
import { FilterService as SharedFilterService } from "../../../shared/services/filters/filter.service";
import { ServiciosService } from "../../../shared/services/servicios.service";
import { MaestroService } from "../../../shared/services/maestros/maestro.service";
import { BodegaService } from "../../../shared/services/bodegas/bodega.service";
import { ToastrService } from "ngx-toastr";
import { LoaderService } from "../../../shared/services/loader.service";

import { ColumnDefinition } from "../interfaces/column-definition.interface";
import { EcomerceProductsComponent } from "../catalogo/ecomerce-products/ecomerce-products.component";
import { PedidoEntrega } from "../../despachos/interfaces/pedido-entrega.interface";
import { LogisticaService } from "../../../shared/services/despachos/logistica.services";
import { normalizeTransportadorName } from "../../../shared/services/despachos/transportador.util";
import { Observable, Subject, Subscription, firstValueFrom, forkJoin, of } from "rxjs";
import { catchError, debounceTime, distinctUntilChanged, finalize, map, switchMap, takeUntil } from "rxjs/operators";
import { OrdenVentaComponent } from "../orden-venta/orden-venta.component";
import { IntegrationsService } from "../../integrations/integrations.service";
import { referenciaDistrisex } from "../../../shared/utils/referencia-distrisex";
import { abrirRecordatoriosPedido } from "../../../shared/components/recordatorios-pedido/recordatorios-pedido-modal.component";
import { CompanyFeaturesService } from "../../../shared/services/company-features.service";
import {
  FacturacionAutomaticaService,
  ProveedorResuelto,
} from "../../../shared/services/facturacion/facturacion-automatica.service";
import { TreasuryService } from "../../../shared/services/treasury/treasury.service";
import { debePreguntarSiVolvio, preguntarSiVolvio } from "../../../shared/utils/pedido-mercancia-devuelta";
import { AccionPedidoId, accionPorId } from "./acciones-pedido/acciones-pedido.catalogo";
import { PlantillaPedido, pasoDe } from "./acciones-pedido/acciones-pedido.plan";
import {
  AccionPrecioEntrada,
  EntradaEstadoAcciones,
  EstadoAcciones,
  estadoAcciones,
} from "./acciones-pedido/acciones-pedido.estado";
import { accionesDelRol } from "./acciones-pedido/acciones-pedido.ocho";
import { decidirPin, reemplazarPin } from "./acciones-pedido/acciones-pedido.pines";
import { cuentaComoUso, idFijaPorTitulo } from "./acciones-pedido/acciones-pedido.uso";
import { AccionResaltada, resaltada, resaltadaSoloEnModal } from "./acciones-pedido/acciones-pedido.resaltada";
import { diaColombia } from "./acciones-pedido/acciones-pedido.dia";
import { sugerencia } from "./acciones-pedido/acciones-pedido.sugerencia";
import { OrderActionsService } from "../../../shared/services/ventas/order-actions.service";
import { AjustePrecioPedidoComponent, ModoAjustePrecio } from "./ajuste-precio/ajuste-precio-pedido.component";
import { AjustePrecioPedidoService } from "./ajuste-precio/ajuste-precio-pedido.service";
import { CambiarClientePedidoComponent } from "./cambiar-cliente/cambiar-cliente-pedido.component";
import { SuscripcionPedidoComponent } from "../suscripciones/suscripcion-pedido.component";
import { CambiarClientePedidoService } from "./cambiar-cliente/cambiar-cliente-pedido.service";
import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407

/** Estados en los que el pedido ya salió de la bodega (ticket 1318). */
const ESTADOS_DE_SALIDA = ['Despachado', 'Entregado', 'Cerrado'];
const ORDEN_PROCESO = ['SinProducir', 'EnProduccion', 'ProducidoParcialmente', 'ProducidoTotalmente', 'ParaDespachar',
  'EnDespacho', 'Empacado', 'Despachado', 'Entregado', 'Cerrado'];

/** ¿El cambio devuelve a un estado anterior un pedido que ya salió? */
export function esRetrocesoDeSalida(actual: string, nuevo: string): boolean {
  if (!ESTADOS_DE_SALIDA.includes(actual)) return false;
  const a = ORDEN_PROCESO.indexOf(actual);
  const n = ORDEN_PROCESO.indexOf(nuevo);
  return n >= 0 && n < a;
}

@Component({
  selector: "app-list-orders",
  templateUrl: "./list.component.html",
  styleUrls: ["./list.component.scss"],
  animations: [
    trigger("slideInOut", [
      transition(":enter", [
        style({ transform: "translateY(-100%)", opacity: 0 }),
        animate(
          "200ms ease-in",
          style({ transform: "translateY(0)", opacity: 1 }),
        ),
      ]),
      transition(":leave", [
        animate(
          "200ms ease-out",
          style({ transform: "translateY(-100%)", opacity: 0 }),
        ),
      ]),
    ]),
  ],
})
export class ListOrdersComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild("entrega", { static: false }) entrega: PedidoEntregaComponent;
  @ViewChild("htmlPdf", { static: true }) htmlPdf: ElementRef;
  @ViewChild("sharedFilters", { static: false }) sharedFilters: any;

  // Referencias a modales para menú de opciones rápidas
  @ViewChild("modalContent", { static: false }) modalContentRef: any;
  @ViewChild("clientesModal", { static: false }) clientesModalRef: any;
  @ViewChild("notasModal", { static: false }) notasModalRef: any;

  // D-547 (F1): el resto de plantillas que piden los métodos de las acciones del pedido. Las lee
  // `ejecutarAccionPedido` según `acciones-pedido.plan.ts`. Son referencias, no cambian ninguna acción.
  @ViewChild("datosEnregaModal", { static: false }) datosEnregaModalRef: any;
  @ViewChild("datosFacturacionModal", { static: false }) datosFacturacionModalRef: any;
  @ViewChild("cambioEstadoPagoModal", { static: false }) cambioEstadoPagoModalRef: any;
  @ViewChild("recompraModal", { static: false }) recompraModalRef: any;
  @ViewChild("pagosModal", { static: false }) pagosModalRef: any;
  @ViewChild("descuentoModal", { static: false }) descuentoModalRef: any;
  @ViewChild("editarDescuentoModal", { static: false }) editarDescuentoModalRef: any;

  @ViewChild("fechaInicialCtrl", { static: false })
  fechaInicialCtrl: ElementRef;
  @ViewChild("fechaFinalCtrl", { static: false }) fechaFinalCtrl: ElementRef;

  @Output() producirPedido = new EventEmitter<Pedido>();
  @ViewChild("dt1") table: Table;
  @Input() isFromProduction: boolean = false;
  orders: Pedido[] = [];
  loading: boolean = false; // ✅ CAMBIO: No mostrar loading inicialmente
  totalValorProductoBruto: number;
  totalDescuento: number;
  htmlModal: any;
  clienteSeleccionado: Cliente;
  formulario: any;
  pedidoSeleccionado: Pedido;

  // Menú de opciones dropdown (3 puntos)
  rowMenuItems: MenuItem[] = [];
  selectedMenuPedido: any;
  datosEntregaDelCliente: any[] = [];
  estadosPago = Object.values(EstadoPago);
  ciudadSeleccionada: any;

  // Integración de facturación electrónica
  hasInvoicingIntegration: boolean = false;
  activeAccountingProvider: string = null;
  /**
   * D-500 (decisión 12): con la bandera invoicingHub, el proveedor que resuelve el servidor para
   * cada tipo, una vez por carga. null sin la bandera: se usa el código de antes.
   */
  private proveedorPorTipo: { orderInvoice: ProveedorResuelto; posInvoice: ProveedorResuelto } | null = null;
  // Con inject() para no cambiar el constructor.
  private companyFeatures = inject(CompanyFeaturesService);
  // D-802: «Pago por devolver» / «Devuelto» de pagos de pasarela (bandera paymentRefundTracking).
  private devolucionPago = inject(DevolucionPagoService);
  // D-624 (ticket 1473): solo para «Despacho rápido», que abre Envíos con el pedido cargado.
  private routerDespacho = inject(Router);
  private facturacionAutomatica = inject(FacturacionAutomaticaService);
  // D-547 (F2): acciones fijadas por rol y por usuario. Solo se usa con la bandera orderPinnedActions encendida.
  private orderActions = inject(OrderActionsService);
  // D-670 (ticket 1505): solo se consulta con la bandera `cambiarClientePedido` encendida.
  private cambiarClienteServicio = inject(CambiarClientePedidoService);
  private ajustePrecioServicio = inject(AjustePrecioPedidoService);
  private consultaPrecio?: Subscription;
  // Ticket 1618 (openspec descuento-linea-edicion-pedido): textos nuevos del Swal de «Desc. %».
  private translate = inject(TranslateService);

  // ===== Modal de facturación SIIGO: forma de pago + vencimiento de crédito (D-042) =====
  @ViewChild("facturaSiigoModal") facturaSiigoModal: any;
  facturaPedido: Pedido | null = null;
  facturaDocumentTypes: any[] = [];
  facturaPaymentTypes: any[] = [];
  facturaDocumentTypeId: string | number | null = null;
  facturaPaymentTypeId: string | number | null = null;
  facturaPlazo: string = ""; // '8' | '15' | '30' | ... | '120' | 'exacta'
  facturaDueDate: string = ""; // yyyy-MM-dd
  facturaGenerando: boolean = false;
  /** Ticket 1054: observaciones de la factura (orden de compra, notas). */
  facturaObservaciones: string = "";
  /** Ticket 1054: retenciones del SIIGO de la empresa, agrupadas por tipo, y la elegida en cada una. */
  facturaRetencionesPorTipo: { tipo: string; etiqueta: string; opciones: { id: number; name: string }[] }[] = [];
  facturaRetencionSel: { [tipo: string]: number | null } = {};
  /** Ticket 1241: cuando el SIIGO tiene varios IVA del mismo %, el que se escoge al facturar. */
  facturaIvasPorPct: { pct: string; opciones: { id: number; name: string }[] }[] = [];
  facturaIvaSel: { [pct: string]: number | null } = {};
  /**
   * Ticket 1417: retefuente e IVA de renglones puntuales (el servicio al 4 % con «IVA SERVICIOS»,
   * los productos al 2,5 %). Clave = renglón de la vista previa. Sin clave, el renglón va con lo
   * de la factura. retefuente null = ese renglón sin retención. Solo con invoiceItemWithholding.
   */
  facturaPorLinea: { [renglon: string]: { retefuente?: number | null; iva?: number } } = {};
  /** Ticket 1683 (D-743): sucursal de SIIGO escogida a mano; null = la del pedido, la escoge el servidor. */
  facturaSucursalSiigo: number | null = null;
  /**
   * Ticket 1052: vendedor y centro de costo de la factura, de los del SIIGO de la empresa.
   * Vienen ya marcados (quien factura si es vendedor en SIIGO, o lo último usado en ese tipo
   * de factura) y se pueden cambiar en cada factura.
   */
  facturaVendedores: { id: number; nombre: string; email: string | null }[] = [];
  facturaCentrosCosto: { id: number; nombre: string }[] = [];
  facturaVendedorId: number | null = null;
  facturaCentroCostoId: number | null = null;
  private facturaAjustesPorTipo: { [tipo: string]: { costCenterId?: number; sellerId?: number } } = {};
  /** Ticket 1074: vista previa de la factura (lo que saldría en SIIGO) y con qué opciones se pidió. */
  facturaVistaPrevia: any = null;
  facturaVistaPreviaCargando: boolean = false;
  facturaVistaPreviaError: string = "";
  private facturaVistaPreviaFirma: string = "";
  /** Ticket 1145: quien factura confirmó que el pedido sí es para Consumidor Final. */
  facturaConfirmaConsumidorFinal: boolean = false;
  /** REFACTURAR: la factura que la nueva va a reemplazar (null = facturar normal). */
  facturaReemplazo: { pedidoId: string; invoiceId: string; numero: string; url: string | null } | null = null;
  // SIIGO no define plazos: los define Katuq y se calcula la fecha. 'exacta' abre date-picker.
  readonly facturaPlazosCredito: { value: string; label: string }[] = [
    { value: "8", label: "8 días" },
    { value: "15", label: "15 días" },
    { value: "30", label: "30 días" },
    { value: "45", label: "45 días" },
    { value: "60", label: "60 días" },
    { value: "90", label: "90 días" },
    { value: "120", label: "120 días" },
    { value: "exacta", label: "Fecha exacta" },
  ];

  // Variables temporales para el modal de cambio de estado
  tempEstadoPago: EstadoPago;
  tempEstadoProceso: EstadoProceso;
  originalEstadoPago: EstadoPago;
  originalEstadoProceso: EstadoProceso;

  // ------ NUEVAS PROPIEDADES PARA FILTRAR POR BODEGA Y CIUDAD EN RECOMPRA ------
  public bodegas: any[] = [];
  public selectedWarehouse: any = null; // objeto de bodega seleccionado

  /**
   * true cuando la bodega activa se heredó del pedido que se está recomprando;
   * false cuando fue un default de la lista. Lo usa el modal para decir con
   * honestidad de dónde salió la elección, en vez de elegir en silencio.
   */
  public bodegaHeredadaDelPedido = false;
  @ViewChild("recompra", { static: false })
  recompraCmp: EcomerceProductsComponent;

  // --- Ciudades de entrega para el selector en el modal de recompra ---
  public ciudadesEntrega: any[] = [];

  // 1. Agregar propiedad para guardar el scroll
  private lastScrollTop = 0;
  // Reemplazar la propiedad de scroll simple por una pila
  private scrollStack: number[] = [];
  private tableScrollStack: number[] = [];

  productoSeleccionado: any;

  // Propiedades para búsqueda mejorada
  private searchSubject = new Subject<string>();
  private searchRequestSub: any = null;
  private destroy$ = new Subject<void>();
  private editOrderSubject = new Subject<Pedido>();
  isSearching: boolean = false;
  searchError: string | null = null;
  searchMinLength: number = 2;
  searchDebounceTime: number = 300;

  // Propiedades para búsqueda local adicional
  localSearchQuery: string = "";
  filteredOrders: Pedido[] = [];
  isLocalSearchActive: boolean = false;
  originalOrders: Pedido[] = [];
  hasLoadedOrdersOnce: boolean = false;

  // Propiedades para paginación del servidor
  usePagination: boolean = true;
  currentPage: number = 1;
  pageSize: number = 50;
  totalRecords: number = 0;
  /**
   * Pedidos de punto de venta (POS) del filtro. Se cargan aparte y SOLO en la
   * página 1, y no entran en las métricas del backend: por eso "resultados"
   * (normales + POS) y la tarjeta TOTAL (solo normales) no coinciden. Se guarda
   * para decirlo en pantalla (D-346).
   */
  totalPOS: number = 0;
  /** Por qué fecha filtró la última búsqueda: entrega, o creación si se buscó un número. */
  tipoFechaFiltroActual: "fechaEntrega" | "fechaCreacion" = "fechaEntrega";
  first: number = 0;
  
  // Métricas del backend (calculadas sobre todos los pedidos, no solo los paginados)
  backendMetrics: any = null;

  // Skeleton loading - array para generar filas de placeholder
  skeletonRows = Array(10).fill(0);

  // Filtros de columna para server-side filtering
  private columnFilters: any = {};

  // Debouncing para filtros de columna (copiado de tabla-pedidos)
  private filterSubject = new Subject<{ value: string, filterCallback: Function }>();
  private filterSubscription: any;

  ngAfterViewInit() {
    // Con lazy loading, mostrar skeleton inmediatamente y forzar carga
    if (this.usePagination) {
      // Mostrar loading/skeleton inmediatamente
      this.loading = true;

      // Usar requestAnimationFrame en lugar de setTimeout para carga más rápida
      requestAnimationFrame(() => {
        if (this.orders.length === 0 && this.totalRecords === 0 && (this.table || this.modoVista === "split")) {
          this.loadLazy({
            first: 0,
            rows: this.pageSize
          } as LazyLoadEvent);
        }
      });
    }
  }

  /**
   * Maneja el evento de carga diferida (Lazy Load) de la tabla PrimeNG para paginación del servidor
   */
  loadLazy(event: LazyLoadEvent) {
    if (!this.usePagination) {
      return;
    }

    // Si no hay evento, crear uno por defecto para la primera carga
    if (!event) {
      event = {
        first: 0,
        rows: this.pageSize
      } as LazyLoadEvent;
    }

    const previousPage = this.currentPage;
    const previousFirst = this.first;

    // Actualizar tamaño de página si cambió
    if (event.rows) {
      this.pageSize = event.rows;
    }
    
    // Calcular página actual basada en first y rows
    if (event.first !== undefined && event.rows && event.rows > 0) {
      this.currentPage = Math.floor(event.first / event.rows) + 1;
      this.first = event.first;
      // Asegurar que currentPage sea al menos 1
      if (this.currentPage < 1) {
        this.currentPage = 1;
        this.first = 0;
      }
    } else {
      // Valores por defecto si no están definidos
      this.currentPage = 1;
      this.first = 0;
      if (event.rows && event.rows > 0) {
        this.pageSize = event.rows;
      }
    }
    
    // Detectar si realmente cambió la página
    const pageChanged = previousPage !== this.currentPage || previousFirst !== this.first;
    
    // Capturar ordenamiento si existe
    if (event.sortField) {
      // El ordenamiento se puede manejar aquí si es necesario
      // Por ahora se maneja en el backend
    }

    // ==================== FASE 4: Captura de filtros de columna ====================
    // Capturar filtros de columna para las 4 columnas principales
    // Mapeo de campos del HTML a campos del backend:
    // - nroPedido → nroPedido
    // - cliente.nombres_completos → cliente
    // - envio.ciudad → ciudad
    // - transportador → transportador
    if (event.filters) {
      this.columnFilters = {};

      // Mapeo de campos HTML → campos backend
      const fieldMapping: { [key: string]: string } = {
        'nroPedido': 'nroPedido',
        'cliente.nombres_completos': 'cliente',
        'envio.ciudad': 'ciudad',
        'transportador': 'transportador',
        'asesorAsignado.name': 'vendedor',
        'estadoPago': 'estadoPago',
        'estadoProceso': 'estadoProceso',
        'horarioEntrega': 'horarioEntrega'
      };

      for (const [htmlField, backendField] of Object.entries(fieldMapping)) {
        const filterData = event.filters[htmlField];
        if (filterData) {
          // PrimeNG 14+ usa arrays de filtros: [{value: 'x', matchMode: 'contains'}]
          // También puede ser un objeto simple: {value: 'x', matchMode: 'contains'}
          let filterValue: any = null;

          if (Array.isArray(filterData)) {
            // Es un array de filtros - tomar el primer filtro con valor
            const activeFilter = filterData.find((f: any) => {
              if (f.value === null || f.value === undefined || f.value === '') return false;
              // Validar arrays vacíos (multiselect sin selección)
              if (Array.isArray(f.value) && f.value.length === 0) return false;
              return true;
            });
            if (activeFilter) {
              filterValue = activeFilter.value;
            }
          } else if (filterData.value !== null && filterData.value !== undefined && filterData.value !== '') {
            // Es un objeto simple - también validar arrays vacíos
            if (Array.isArray(filterData.value) && filterData.value.length === 0) {
              filterValue = null;
            } else {
              filterValue = filterData.value;
            }
          }

          // Solo agregar el filtro si tiene un valor válido (no null, no array vacío)
          if (filterValue && (!Array.isArray(filterValue) || filterValue.length > 0)) {
            this.columnFilters[backendField] = filterValue;
          }
        }
      }
    }
    // ==============================================================================

    // Llamar a refrescar datos con la nueva página
    // Marcar como cambio de página para evitar bloqueos de protección
    this.refrescarDatos(false, true);
  }

  /**
   * Handler para filtros de columna con debouncing (copiado de tabla-pedidos)
   * @param event - Input event del campo de filtro
   * @param filterCallback - Función callback de PrimeNG para aplicar el filtro
   */
  onColumnFilterInput(event: Event, filterCallback: Function): void {
    const value = (event.target as HTMLInputElement).value;
    this.filterSubject.next({ value, filterCallback });
  }

  /**
   * Handler para cuando PrimeNG aplica un filtro en la tabla
   * Fuerza recarga desde backend para obtener métricas actualizadas
   * @param event - Evento de filtro de PrimeNG
   */
  onTableFilter(event: any): void {
    // Capturar filtros del evento
    if (event.filters) {
      this.captureColumnFilters(event.filters);
    }

    // Si estamos en modo lazy y hay filtros activos, recargar datos del backend
    // para obtener métricas recalculadas sobre los datos filtrados
    if (this.usePagination) {

      // Siempre recargar cuando hay cambio de filtros para actualizar métricas
      this.currentPage = 1; // Reset a primera página
      this.first = 0;
      this.refrescarDatos(false, true);
    }
  }

  /**
   * Extrae filtros del evento de PrimeNG y los mapea al formato del backend
   * @param filters - Objeto de filtros de PrimeNG
   */
  private captureColumnFilters(filters: any): void {
    this.columnFilters = {};

    // Mapeo de campos HTML a campos del backend
    const fieldMapping: { [key: string]: string } = {
      'nroPedido': 'nroPedido',
      'cliente.nombres_completos': 'cliente',
      'envio.ciudad': 'ciudad',
      'transportador': 'transportador',
      'asesorAsignado.name': 'vendedor',
      'estadoPago': 'estadoPagoFilter',
      'estadoProceso': 'estadoProcesoFilter',
      'horarioEntrega': 'horarioEntrega'
    };

    for (const [htmlField, backendField] of Object.entries(fieldMapping)) {
      const filterData = filters[htmlField];
      if (filterData) {
        let filterValue = null;

        // PrimeNG puede enviar filtros como array o como objeto único
        if (Array.isArray(filterData)) {
          const activeFilter = filterData.find((f: any) => f.value != null && f.value !== '');
          if (activeFilter) filterValue = activeFilter.value;
        } else if (filterData.value != null && filterData.value !== '') {
          filterValue = filterData.value;
        }

        if (filterValue) {
          this.columnFilters[backendField] = filterValue;
        }
      }
    }
  }

  @HostListener("window:scroll", ["$event"])
  onWindowScroll() {
    // No action needed for modal-based options
  }

  @HostListener("window:resize", ["$event"])
  onWindowResize() {
    // No action needed for modal-based options
  }

  @HostListener("document:click", ["$event"])
  onDocumentClick(event: Event) {
    // Modal handles its own click-outside behavior
  }

  /**
   * Maneja el clic en el menú de 3 puntos para mostrar opciones del pedido
   */
  onRowMenuClick(event: Event, menu: any, pedido: any): void {
    this.selectedMenuPedido = pedido;

    // Construir menú dinámicamente según el pedido - Opciones más usadas
    const items: MenuItem[] = [
      {
        label: 'PDF del pedido',
        icon: 'pi pi-file-pdf',
        command: () => this.pdfOrder(this.modalContentRef, this.selectedMenuPedido)
      },
      {
        label: 'Duplicar',
        icon: 'pi pi-copy',
        command: () => this.duplicarPedido(this.selectedMenuPedido)
      }
    ];

    if (!this.isFromProduction) {
      items.push({
        label: 'Reenviar confirmación',
        icon: 'pi pi-envelope',
        command: () => this.reenviarConfirmacionPedido(this.selectedMenuPedido)
      });
    }

    // Agregar opciones de edición solo si no es desde producción
    if (!this.isFromProduction) {
      items.push(
        {
          label: 'Editar cliente',
          icon: 'pi pi-user-edit',
          command: () => this.editDatosClientes(this.clientesModalRef, this.selectedMenuPedido)
        }
      );
      
      // Solo mostrar "Editar Notas" si NO es un pedido del POS
      if (!this.isPedidoPOS(this.selectedMenuPedido)) {
        items.push({
          label: 'Notas',
          icon: 'pi pi-pencil',
          command: () => this.editNotas(this.notasModalRef, this.selectedMenuPedido)
        });
      }
    }

    // Agregar opción de producción si aplica
    if (this.isFromProduction) {
      items.push({
        label: 'Producción',
        icon: 'pi pi-sitemap',
        command: () => this.produceOrder(this.selectedMenuPedido)
      });
    }

    // Agregar opción de facturación electrónica si el pedido está pagado y no tiene factura
    if (!this.isFromProduction && this.puedeFacturarSiigo(pedido)) {
      items.push({
        label: 'Facturar',
        icon: 'pi pi-file-export',
        command: () => this.facturarPedidoSiigo(this.selectedMenuPedido)
      });
    }

    // D-804: avisos que mandó la pasarela sobre este pedido.
    if (this.puedeVerAvisosPago()) {
      items.push({
        label: 'Avisos de pago',
        icon: 'pi pi-bell',
        command: () => this.verAvisosPago(this.selectedMenuPedido)
      });
    }

    // Ticket 1455: línea de tiempo de los pagos del pedido (Tesorería; bandera motivoRechazoPago).
    if (this.puedeVerHistorialPagos()) {
      items.push({
        label: 'Historial de pagos',
        icon: 'pi pi-history',
        command: () => this.verHistorialPagos(this.selectedMenuPedido)
      });
    }

    // Ticket 1385: recordatorios de cobro enviados por este pedido (bandera recordatoriosCobro).
    if (this.puedeVerRecordatoriosCobro(pedido)) {
      items.push({
        label: 'Recordatorios de cobro',
        icon: 'pi pi-send',
        command: () => this.verRecordatoriosCobro(this.selectedMenuPedido)
      });
    }

    // D-807: copiar el link de Bold del pedido, o uno nuevo si el anterior venció.
    if (this.puedeNuevoLinkBold(pedido)) {
      items.push({
        label: 'Link de Bold',
        icon: 'pi pi-link',
        command: () => this.linkBold(this.selectedMenuPedido)
      });
    }

    // D-802: el pago de pasarela de un pedido cancelado ya se devolvió desde el panel de la pasarela.
    if (this.puedeMarcarDevuelto(pedido)) {
      items.push({
        label: 'Marcar pago como devuelto',
        icon: 'pi pi-replay',
        command: () => this.marcarPagoDevuelto(this.selectedMenuPedido)
      });
    }

    // REFACTURAR: solo si el pedido ya tiene factura de SIIGO / World Office
    if (this.puedeRefacturar(pedido)) {
      items.push({
        label: 'Refacturar',
        icon: 'pi pi-refresh',
        command: () => this.refacturarPedido(this.selectedMenuPedido)
      });
    }

    if (!this.isFromProduction && this.esFacturaDian(pedido)) {
      items.push(
        {
          label: 'Estado DIAN',
          icon: 'pi pi-search',
          command: () => this.consultarEstadoDian(this.selectedMenuPedido)
        },
        {
          label: 'PDF DIAN',
          icon: 'pi pi-file-pdf',
          command: () => this.descargarArtefactoDian(this.selectedMenuPedido, 'pdf')
        },
        {
          label: 'Nota crédito',
          icon: 'pi pi-replay',
          command: () => this.crearNotaCreditoDian(this.selectedMenuPedido)
        },
        {
          label: 'Ajuste NC/ND',
          icon: 'pi pi-pencil',
          command: () => this.crearAjusteDian(this.selectedMenuPedido)
        }
      );
    }

    // Reenviar a Cereza/Osmosis: visible en pedidos no-produccion no-cancelados.
    // Útil para retry manual cuando el push automatico fallo o el pedido no tiene
    // osmosisOrderId todavia. El backend (POST /v1/osmosis/orders/:id/push) es
    // idempotente: si ya existe en Cereza, hace lookup por nroPedido y no duplica.
    // D-641: si Cereza avisó que no lo pudo pasar a ICG, la opción lo reenvía de verdad
    // (cancela la orden vieja en Cereza y crea otra), en vez del envío normal.
    if (!this.isFromProduction && this.tieneAvisoIcg(pedido)) {
      items.push({
        label: 'Reenviar a Cereza (no llegó a ICG)',
        icon: 'pi pi-refresh',
        command: () => this.reenviarPorFallaIcg(this.selectedMenuPedido)
      });
    } else if (!this.isFromProduction && this.puedeReenviarACereza(pedido)) {
      const yaTieneOsmosis = !!(pedido as any)?.integraciones?.osmosis?.id;
      items.push({
        label: yaTieneOsmosis ? 'Resincronizar con Cereza' : 'Enviar a Cereza',
        icon: 'pi pi-send',
        command: () => this.reenviarACereza(this.selectedMenuPedido)
      });
    }

    // Separador y más opciones al final
    items.push(
      { separator: true },
      {
        label: 'Más opciones...',
        icon: 'pi pi-cog',
        command: () => this.openOptionsModal(this.selectedMenuPedido)
      }
    );

    this.rowMenuItems = this.conConteoDeUso(items);
    menu.toggle(event);
  }

  /**
   * Determina si el pedido puede reenviarse a Cereza/Osmosis.
   * Criterios:
   *   - No esta cancelado.
   *   - Tiene cd Firestore (necesario para el endpoint).
   * Si la empresa no tiene Osmosis configurado, el backend respondera 400/500
   * con mensaje claro y se mostrara en el Swal de error.
   */
  puedeReenviarACereza(pedido: Pedido): boolean {
    if (!pedido) return false;
    const cd = (pedido as any)?.cd || (pedido as any)?.id;
    if (!cd) return false;
    const estado = String(pedido?.estadoProceso || '').toLowerCase();
    if (estado === 'cancelado') return false;
    return true;
  }

  /**
   * D-641: Cereza avisó que recibió el pedido pero no lo pudo pasar a ICG, y el pedido sigue con
   * su envío en Cereza (si no, lo que sirve es despacharlo otra vez). Un cancelado no se reenvía.
   */
  tieneAvisoIcg(pedido: any): boolean {
    if (!pedido?.requiereAtencionLogistica || pedido?.motivoAtencion !== 'icg_sync_failed') return false;
    if (String(pedido?.estadoProceso || '').toLowerCase() === 'cancelado') return false;
    const osm = pedido?.integrations?.osmosis || pedido?.integraciones?.osmosis || {};
    return !!(osm.osmosisOrderId || osm.orderId || osm.id);
  }

  /**
   * D-641: «Reenviar a Cereza» para un pedido que no llegó a ICG. El servidor revisa que la orden
   * siga sin entrar a ICG, la cancela en Cereza y crea otra con la misma transportadora. El estado
   * del pedido no cambia.
   */
  reenviarPorFallaIcg(pedido: Pedido): void {
    const katuqOrderId = (pedido as any)?._id || (pedido as any)?.cd || (pedido as any)?.id;
    if (!katuqOrderId || !this.tieneAvisoIcg(pedido)) return;

    Swal.fire({
      title: `Reenviar ${pedido.nroPedido} a Guía Cereza`,
      html: `<div style="text-align:left">
               <p>Cereza recibió este pedido pero no lo pudo pasar a ICG.</p>
               <p style="margin-top:10px">Se cancelará esa orden en Cereza y se creará otra con la misma
                  transportadora, para que lo vuelva a intentar. El estado del pedido no cambia.</p>
             </div>`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#5F3FE0',
      confirmButtonText: 'Sí, reenviar',
      cancelButtonText: 'No',
    }).then((res) => {
      if (!res.isConfirmed) return;
      Swal.fire({ title: 'Reenviando a Cereza...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

      this.integrationsService.reenviarPorFallaIcg(katuqOrderId).subscribe({
        next: (r: any) => {
          Swal.fire({
            icon: 'success',
            title: r?.action === 'already_in_icg' ? 'Ya estaba en ICG' : 'Reenviado a Cereza',
            text: r?.message || 'Listo.',
            confirmButtonColor: '#5F3FE0',
          });
          setTimeout(() => {
            try { this.refrescarDespuesDeCambio(); } catch (_) { /* best effort */ }
          }, 800);
        },
        error: (err: any) => {
          Swal.fire({
            icon: err?.status === 422 ? 'warning' : 'error',
            title: err?.status === 422 ? 'Reenvío incompleto' : 'No se reenvió',
            text: err?.error?.message || err?.message || 'No se pudo contactar a Cereza. Intenta de nuevo en unos minutos.',
            confirmButtonColor: '#5F3FE0',
          });
          if (err?.status === 422) {
            setTimeout(() => {
              try { this.refrescarDespuesDeCambio(); } catch (_) { /* best effort */ }
            }, 800);
          }
        },
      });
    });
  }

  /**
   * Reenvia un pedido a Cereza/Osmosis. Muestra confirmacion + feedback.
   * Idempotente: si ya existe en Cereza, hace lookup y solo refresca cache.
   */
  reenviarACereza(pedido: Pedido): void {
    if (!pedido) return;
    const katuqOrderId = (pedido as any)?.cd || (pedido as any)?.id;
    if (!katuqOrderId) {
      Swal.fire({ icon: 'error', title: 'Pedido sin ID', text: 'No se pudo identificar el pedido.' });
      return;
    }

    // [Spec 002.1 Fase 3] Canónica = inglés (`integrations`); fallback temporal a español.
    const _osmosis = (pedido as any)?.integrations?.osmosis || (pedido as any)?.integraciones?.osmosis || {};
    const yaTiene = !!_osmosis.id;
    const titulo = yaTiene ? 'Resincronizar con Cereza' : 'Enviar pedido a Cereza';
    const detalle = yaTiene
      ? `Se forzara una sincronizacion con Cereza para el pedido <strong>${pedido.nroPedido}</strong> (OSM-${_osmosis.id}).`
      : `El pedido <strong>${pedido.nroPedido}</strong> sera enviado a Cereza/Guia Cereza para fulfillment.`;

    Swal.fire({
      title: titulo,
      html: `${detalle}<br><br><span class="text-muted">Cliente: ${pedido.cliente?.nombres_completos || 'N/A'}</span>`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#4A44C2',
      cancelButtonColor: '#6c757d',
      confirmButtonText: yaTiene ? 'Resincronizar' : 'Enviar',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (!result.isConfirmed) return;

      Swal.fire({
        title: 'Enviando a Cereza...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading(),
      });

      this.integrationsService.pushOrderToOsmosis(katuqOrderId).subscribe({
        next: (resp: any) => {
          Swal.close();
          const osmId = resp?.osmosisOrderId || resp?.osmosisId || (pedido as any)?.integraciones?.osmosis?.id;
          if (resp?.success !== false) {
            Swal.fire({
              icon: 'success',
              title: 'Pedido enviado a Cereza',
              html: `<p>Pedido <strong>${pedido.nroPedido}</strong> sincronizado.</p>${osmId ? `<p>Identificador Cereza: <strong>OSM-${osmId}</strong></p>` : ''}`,
              confirmButtonColor: '#10B981',
            });
            // Refrescar la lista para mostrar el nuevo OSM-XX en la fila
            setTimeout(() => {
              try { this.refrescarDespuesDeCambio(); } catch (_) { /* best effort */ }
            }, 800);
          } else {
            Swal.fire({
              icon: 'warning',
              title: 'Cereza respondio con error',
              text: resp?.message || 'No se pudo enviar el pedido. Revisa la configuracion de Osmosis.',
            });
          }
        },
        error: (err: any) => {
          Swal.close();
          const msg = err?.error?.message || err?.message || 'Error desconocido al contactar Cereza.';
          Swal.fire({
            icon: 'error',
            title: 'Error al enviar a Cereza',
            text: msg,
            footer: 'Verifica que la integracion Osmosis este configurada en /integrations.',
          });
        },
      });
    });
  }

  openOptionsModal(order: any, producto?: any) {
    this.scrollStack.push(window.scrollY);

    // Capturar scroll de la tabla si existe
    const tableElement = document.querySelector(".p-datatable-scrollable-body");
    if (tableElement) {
      this.tableScrollStack.push(tableElement.scrollTop);
    }

    this.selectedOrder = order;
    this.cargarAccionesPrecio(order);
    if (producto) {
      this.productoSeleccionado = producto;
    }
    this.modalVisible = true;
    document.body.classList.add("modal-open");
  }

  closeOptionsModal() {
    this.modalVisible = false;
    this.selectedOrder = null;
    // Remover la clase CSS para restaurar el scroll
    document.body.classList.remove("modal-open");
    const lastWindowScroll = this.scrollStack.pop();
    const lastTableScroll = this.tableScrollStack.pop();

    if (lastWindowScroll !== undefined) {
      setTimeout(() => {
        window.scrollTo({ top: lastWindowScroll });

        // Restaurar scroll de la tabla si existe
        if (lastTableScroll !== undefined) {
          const tableElement = document.querySelector(
            ".p-datatable-scrollable-body",
          );
          if (tableElement) {
            tableElement.scrollTop = lastTableScroll;
          }
        }
      }, 0);
    }
  }

  onBackdropClick(event: Event) {
    if (event.target === event.currentTarget) {
      this.closeOptionsModal();
    }
  }

  @HostListener("keydown", ["$event"])
  onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && this.modalVisible) {
      this.closeOptionsModal();
    }
  }

  canDeleteOrder(): boolean {
    const authorizedEmails = [
      "jarango@almara.com",
      "danielmauriciogarcia@hotmail.com",
      "dgarciar@gmail.com",
      "gerencia@almara.com.co",
      "danielmauriciog2@hotmail.com",
    ];
    return !!(
      this.UserLogged?.email && authorizedEmails.includes(this.UserLogged.email)
    );
  }

  // ── D-547 (F1): acciones del pedido ──────────────────────────────────────────────────────────
  // Piezas que usa el modal «Opciones del pedido». Solo SE AGREGAN: ningún método de arriba cambia.

  /**
   * D-543 y D-544 (Corregir precio, Cambiar tipo de precio): su consulta de permisos llena esta lista. Vacía,
   * el modal no muestra ninguna de las dos. Quien la llene no cambia las reglas del otro (ver tasks.md 4.3).
   */
  accionesPrecioPedido: AccionPrecioEntrada[] = [];

  /** D-547 6.1: título y reseña de cada acción salen del catálogo, el mismo del modal y del «⋯». */
  readonly accionCat = accionPorId;

  private entradaEstadosAnterior: EntradaEstadoAcciones | null = null;
  private estadosAccionesAnterior: EstadoAcciones | null = null;

  /** Los datos que `estadoAcciones` necesita, calculados con los mismos métodos que usaba la plantilla de hoy. */
  entradaEstadoAcciones(pedido: Pedido): EntradaEstadoAcciones {
    const p: any = pedido;
    const ofreceCambiarCliente = this.puedeOfrecerCambiarCliente(pedido);
    // Ticket 1631: «Despacho rápido» es de todos los comercios; ya no depende de una bandera.
    const ofreceDespachoRapido = !this.isFromProduction;
    return {
      produccion: !!this.isFromProduction,
      puedeDireccion: this.canEditDeliveryAddressByDeliveryType(pedido),
      puedeFacturacion: this.canEditBilling(pedido),
      puedeProductos: this.canAddProducts(pedido),
      puedeDescuentoEImpuestos: this.canModifyProducts(pedido) || this.isAdminUser(),
      puedeAsesor: this.canAssignSeller(pedido),
      esPOS: this.isPedidoPOS(pedido),
      tieneDescuento: !!((p?.porceDescuento && p.porceDescuento > 0) || p?.descuentoAplicado),
      puedeEliminar: this.canDeleteOrder(),
      esBrenda: this.checkIfUserIsBrenda(),
      estadoProceso: String(p?.estadoProceso ?? ""),
      puedeFacturarSiigo: this.puedeFacturarSiigo(pedido),
      puedeRefacturar: this.puedeRefacturar(pedido),
      puedeLiberar: this.puedeLiberarFactura(pedido),
      esDian: this.esFacturaDian(pedido),
      despachadoOEntregado: p?.estadoProceso === "Despachado" || p?.estadoProceso === "Entregado",
      revisado: !!p?.revisadoParaProduccion,
      accionesPrecio: this.accionesPrecioPedido,
      // D-670 (ticket 1505): sin la bandera `cambiarClientePedido` estos dos valen `false` y `""`, y el modal no cambia.
      cambiarCliente: ofreceCambiarCliente,
      cambiarClienteMotivo: ofreceCambiarCliente && !this.canModifyBasicData(pedido)
        ? `Congelado · ${String(p?.estadoProceso ?? "")}`.trim()
        : "",
      // D-624 (ticket 1473): en la vista de Producción valen `false` y `""`, y el modal no cambia.
      despachoRapido: ofreceDespachoRapido,
      despachoRapidoMotivo: ofreceDespachoRapido ? this.motivoSinDespachoRapido(pedido) : "",
      // Tickets 1230 y 1235: Suscripción, para quien gestiona pedidos; el servidor vuelve a exigir el rol.
      suscripcion: this.rolPuedeSuscribir(),
    };
  }

  /**
   * D-624 (ticket 1473): por qué este pedido no entra a «Generar orden de envío». Son las mismas reglas con las que esa
   * ventana lista los pedidos (`generar-orden.component.ts`): ni en producción, ni recogida en tienda, ni ya en una orden.
   */
  private motivoSinDespachoRapido(pedido: Pedido): string {
    const p = pedido as any;
    if (p?.shippingOrder || p?.nroShippingOrder) return `Ya está en la orden de envío ${p.shippingOrder || p.nroShippingOrder}`;
    if (p?.estadoProceso === "EnProduccion" || p?.estadoProceso === "SinProducir") return "Aún está en producción";
    const forma = String(p?.carrito?.[0]?.configuracion?.datosEntrega?.formaEntrega || "").toLocaleUpperCase();
    const esRecogida = forma.includes("RECOG") || forma.includes("PICKUP") || forma.includes("RETIR");
    if (forma ? esRecogida : !p?.envio?.direccionEntrega) return "Solo domicilios";
    return "";
  }

  /** D-624 (ticket 1473): abre Envíos con la ventana «Generar orden de envío» y este pedido ya cargado. */
  /** Tickets 1230 y 1235: Administrador, Vendedor o Tesorero (los mismos roles que el servidor deja crear suscripciones). */
  rolPuedeSuscribir(): boolean {
    const rol = String(this.UserLogged?.rol || "").toLowerCase();
    return rol.includes("admin") || rol.includes("vendedor") || rol.includes("tesorero");
  }

  /** Tickets 1230 y 1235: abre «Suscripción» con este pedido; al crearla, avisa y ofrece ir a la pantalla de suscripciones. */
  abrirSuscripcion(pedido: Pedido): void {
    if (!pedido) return;
    const ref = this.modalService.open(SuscripcionPedidoComponent, { size: "lg", centered: true, scrollable: false, backdrop: "static", keyboard: false });
    ref.componentInstance.pedido = pedido;
    ref.result.then(
      (r: any) => {
        if (!r?.creada) return;
        this.toastrService.success(`Programamos ${r.suscripcion?.fechas?.length || ""} entregas del pedido ${(pedido as any).nroPedido || ""}`.replace("  ", " "), "Suscripción creada");
        this.routerDespacho.navigate(["/ventas/suscripciones"]);
      },
      () => { /* se cerró sin crear nada */ },
    );
  }

  abrirDespachoRapido(pedido: Pedido): void {
    if (!pedido) return;
    this.modalService.dismissAll();
    this.routerDespacho.navigate(["/despachos"], { state: { despachoRapido: pedido } });
  }

  // ── D-670 (ticket 1505): Cambiar cliente de un pedido creado ───────────────────────────────────
  // Solo se AGREGA: «Editar cliente» y sus métodos siguen igual. La bandera por empresa es `cambiarClientePedido`; el permiso
  // por rol (`ventas.cambiar_cliente`) y todas las reglas (factura, pagos, estados) las decide y revalida el servidor.

  /** El rol de la persona tiene la acción `cambiar_cliente`: `null` mientras no se sabe (no se ofrece), solo se pide con la bandera. */
  private rolPuedeCambiarCliente: boolean | null = null;

  /**
   * Se ofrece solo si: la bandera por empresa está encendida, el rol tiene `cambiar_cliente` y (si se pasa el pedido) es de un tipo
   * que el servidor admite. El servidor decide de verdad y lo vuelve a exigir; esto solo evita ofrecer lo que de seguro se rechaza.
   */
  puedeOfrecerCambiarCliente(pedido?: Pedido): boolean {
    if (this.isFromProduction || !this.companyFeatures.isEnabled("cambiarClientePedido")) return false;
    if (this.rolPuedeCambiarCliente !== true) return false;
    return pedido ? this.pedidoAdmiteCambiarCliente(pedido) : true;
  }

  /**
   * Espejo de `noElegible` del servidor, por marcas de la fila: POS, domicilios, bot de WhatsApp, tienda en línea y pedidos que
   * nacen en Shopify o WooCommerce no cambian de cliente (el cliente es quien compró). Cereza y MultiOP NO cuentan: son destinos.
   */
  pedidoAdmiteCambiarCliente(pedido: Pedido): boolean {
    const p: any = pedido || {};
    if (p.typeOrder === "POS") return false;
    const origen = p.origen;
    if (origen === "domicilio" || /^(whatsapp|instagram|facebook)-bot$/.test(origen) || /^chat-(whatsapp|instagram|facebook)$/.test(origen) || p.whatsappBot || p.whatsappPhoneHash) return false;
    if (p.siteId || p.siteSlug || p.pagoTienda || (origen && typeof origen === "object" && origen.canal === "sitio-web")) return false;
    for (const campo of ["integrations", "integraciones"]) {
      const integ = p[campo];
      if (integ && typeof integ === "object" && ["shopify", "woocommerce"].some((k) => integ[k] && typeof integ[k] === "object")) return false;
    }
    return true;
  }

  /** Una vez por carga de la lista, y solo con la bandera: ¿el rol tiene la acción? Si falla, no se ofrece. */
  private cargarAccesoCambiarCliente(): void {
    if (this.isFromProduction || !this.companyFeatures.isEnabled("cambiarClientePedido")) return;
    this.cambiarClienteServicio.acceso().pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.rolPuedeCambiarCliente = r?.data?.puede === true;
        this.changeDetectorRef.markForCheck();
      },
      error: () => {
        this.rolPuedeCambiarCliente = false;
      },
    });
  }

  /**
   * Abre la ventana «Cambiar cliente». Al terminar, actualiza la fila EN SITIO (cliente, versión y facturación): si no, un
   * guardado posterior de este mismo pedido reenviaría el cliente viejo y deshacería el cambio.
   */
  abrirCambiarCliente(order: Pedido): void {
    if (!order || !this.puedeOfrecerCambiarCliente(order)) return;
    if (!this.canModifyBasicData(order)) {
      this.toastrService.warning(
        "No se puede cambiar el cliente de un pedido entregado o cerrado",
        "Pedido No Modificable",
      );
      return;
    }
    const ref = this.modalService.open(CambiarClientePedidoComponent, {
      size: "lg",
      centered: true,
      scrollable: false,
      backdrop: "static",
      keyboard: false,
    });
    ref.componentInstance.pedido = order;
    ref.result.then(
      (resultado: any) => {
        if (!resultado?.cambio || !resultado.datos) return;
        const datos = resultado.datos;
        const fila: any = order;
        if (datos.cliente) fila.cliente = datos.cliente;
        // La marca completa: sin ella, un guardado posterior de esta fila reenviaría el arreglo viejo y pisaría la entrada nueva.
        if (Array.isArray(datos.cambiosDeCliente)) fila.cambiosDeCliente = datos.cambiosDeCliente;
        if (datos.date_upd) {
          fila.date_upd = datos.date_upd;
          fila.date_edit = datos.date_upd;
        }
        if (Object.prototype.hasOwnProperty.call(datos, "facturacion")) {
          if (datos.facturacion === null) delete fila.facturacion;
          else fila.facturacion = datos.facturacion;
        }
        const nombre = datos.cliente?.nombres_completos || datos.cliente?.nombre || "el cliente nuevo";
        this.toastrService.success(`El pedido ${fila.nroPedido || ""} ahora es de ${nombre}`.replace("  ", " "), "Cliente cambiado");
        this.changeDetectorRef.markForCheck();
      },
      () => { /* se cerró sin cambiar nada */ },
    );
  }

  /** Desde «Editar cliente»: cierra esa ventana sin guardar y abre «Cambiar cliente» del mismo pedido. */
  cambiarClienteDesdeEditar(modal: any): void {
    const pedido = this.pedidoSeleccionado;
    modal.dismiss("Cross click");
    if (pedido) this.abrirCambiarCliente(pedido);
  }

  /**
   * Estados de las acciones del pedido para el modal. Devuelve el MISMO objeto mientras nada cambie, para que
   * el binding `[estados]` del modal (OnPush) no vea un objeto nuevo en cada ciclo de detección.
   */
  estadosAccionesDe(pedido: Pedido): EstadoAcciones | null {
    if (!pedido) return null;
    const entrada = this.entradaEstadoAcciones(pedido);
    const previa: any = this.entradaEstadosAnterior;
    // `accionesPrecio` se compara por referencia: D-543 y D-544 deben REEMPLAZAR la lista, no mutarla.
    const igual = !!previa && !!this.estadosAccionesAnterior &&
      (Object.keys(entrada) as (keyof EntradaEstadoAcciones)[]).every((k) => previa[k] === entrada[k]);
    if (igual) return this.estadosAccionesAnterior;
    this.entradaEstadosAnterior = entrada;
    this.estadosAccionesAnterior = estadoAcciones(entrada);
    return this.estadosAccionesAnterior;
  }

  /**
   * Tickets 1355 y 1356: pregunta al servidor qué puede hacer ESTA persona con ESTE pedido (permiso del rol, factura, pagos, anulado…).
   * Sin permiso o sin respuesta la lista queda vacía y las dos acciones no se ven. Reemplaza la lista (no la muta), como pide el modal.
   */
  private cargarAccionesPrecio(order: any): void {
    this.consultaPrecio?.unsubscribe();
    if (this.accionesPrecioPedido.length) this.accionesPrecioPedido = [];
    const id = String(order?._id || order?.id || "");
    if (!id || this.isFromProduction || this.isPedidoPOS(order)) return;
    this.consultaPrecio = this.ajustePrecioServicio.opciones(id).subscribe({
      next: (o) => {
        if (this.selectedOrder !== order) return;
        const c = o?.capabilities;
        const razon = o?.availability?.reason?.message || "No disponible para este pedido";
        const hayLinea = (o?.lines || []).some((l) => l.eligible);
        const lista: AccionPrecioEntrada[] = [];
        if (c?.correctLinePrice) lista.push({ id: "correctPrice", habilitada: hayLinea, motivo: hayLinea ? undefined : "Ninguna línea tiene precio editable" });
        if (c?.changePriceList) lista.push({ id: "changePriceList", habilitada: (o?.lists || []).length > 0, motivo: (o?.lists || []).length ? undefined : razon });
        this.accionesPrecioPedido = lista;
        this.changeDetectorRef.markForCheck();
      },
      error: () => { /* sin respuesta: las dos acciones no se ven */ },
    });
  }

  abrirCorregirPrecio(order: Pedido): void {
    this.abrirAjustePrecio(order, "linePrice");
  }

  abrirCambiarTipoPrecio(order: Pedido): void {
    this.abrirAjustePrecio(order, "priceList");
  }

  private abrirAjustePrecio(order: Pedido, modo: ModoAjustePrecio): void {
    if (!order) return;
    const ref = this.modalService.open(AjustePrecioPedidoComponent, { size: "xl", centered: true, scrollable: false, backdrop: "static", keyboard: false });
    ref.componentInstance.pedido = order;
    ref.componentInstance.modo = modo;
    ref.result.then(
      (resultado: any) => {
        const nuevo = resultado?.resultado?.order;
        if (!resultado?.cambio || !nuevo) return;
        // La fila toma el pedido tal como quedó guardado (totales, carrito, pagos, acuerdo de precios).
        Object.assign(order as any, nuevo);
        this.toastrService.success(modo === "linePrice" ? "El precio quedó corregido" : "El tipo de precio quedó cambiado", `Pedido ${(order as any).nroPedido || ""}`.trim());
        this.changeDetectorRef.markForCheck();
      },
      () => { /* se cerró sin cambiar nada */ },
    );
  }

  /** Marcar revisión o Quitar revisión: el ternario que traía la plantilla de «Más opciones», sin cambiarlo. */
  marcarOQuitarRevision(order: Pedido): void {
    if ((order as any)?.revisadoParaProduccion) {
      this.quitarRevision(order);
    } else {
      this.marcarComoRevisado(order);
    }
  }

  /**
   * Ejecuta una acción del pedido tal como lo hacía cada botón del modal: llama al método de hoy con su
   * plantilla (si la pide) y cierra el modal DESPUÉS solo si el plan lo dice (las que cierran por dentro,
   * como Editar cliente, no lo cierran dos veces). La prueba de contrato
   * `tests/ventas/acciones-pedido-plan.contract.test.js` compara el plan con la plantilla de antes.
   */
  ejecutarAccionPedido(id: AccionPedidoId, pedido: Pedido): void {
    const paso = pasoDe(id);
    if (!paso || !pedido) return;
    const metodo = (this as any)[paso.metodo];
    if (typeof metodo !== "function") return;
    this.contarUso(id);
    const argumentos: any[] = [];
    if (paso.plantilla) argumentos.push(this.plantillaDeAccion(paso.plantilla));
    argumentos.push(pedido);
    if (paso.argumentoExtra) argumentos.push(paso.argumentoExtra);
    metodo.apply(this, argumentos);
    if (paso.cerrar) this.closeOptionsModal();
  }

  /** Referencia de plantilla (`<ng-template #…>`) por el nombre que usa el plan. */
  private plantillaDeAccion(nombre: PlantillaPedido): any {
    const plantillas: Record<PlantillaPedido, any> = {
      modalContent: this.modalContentRef,
      clientesModal: this.clientesModalRef,
      notasModal: this.notasModalRef,
      datosEnregaModal: this.datosEnregaModalRef,
      datosFacturacionModal: this.datosFacturacionModalRef,
      cambioEstadoPagoModal: this.cambioEstadoPagoModalRef,
      recompraModal: this.recompraModalRef,
      pagosModal: this.pagosModalRef,
      descuentoModal: this.descuentoModalRef,
      editarDescuentoModal: this.editarDescuentoModalRef,
    };
    return plantillas[nombre];
  }

  // ── D-547 (F2, 11.4): conteo de uso ─────────────────────────────────────────────────────────
  // Desde `ejecutarAccionPedido` (el modal y el bloque de 8) y desde el «⋯» de cada fila se cuenta, una vez por acción
  // y por día, el uso de las 16 fijas. Sin la bandera no hay estado cargado y `registrarUso` no hace nada. Falla en
  // silencio, guarda solo el id de la acción (nada del pedido ni del cliente) y no escribe en consola.

  /** Cuenta el uso de una acción fija (las demás no se cuentan). */
  contarUso(id: string): void {
    if (cuentaComoUso(id)) this.orderActions.registrarUso(id);
  }

  /** Las entradas del «⋯» que llevan el título de una acción fija cuentan su uso antes de ejecutarse; el resto queda igual. */
  private conConteoDeUso(items: MenuItem[]): MenuItem[] {
    return items.map((item) => {
      const id = idFijaPorTitulo(item.label);
      const comando = item.command;
      if (!id || !comando) return item;
      return { ...item, command: (e: any) => { this.contarUso(id); comando(e); } };
    });
  }

  // ── D-547 (F2, 11.4): sugerencia de fijar ──────────────────────────────────────────────────
  // Katuq SOLO sugiere: el aviso va dentro del detalle, sin ventana, y nada cambia sin que el usuario acepte.

  /** La acción que se le sugiere fijar al usuario (se calcula al abrir el primer pedido de la sesión con estado cargado). */
  sugerenciaPedido: AccionPedidoId | null = null;
  private sugerenciaEvaluada = false;

  /** La sugerencia a mostrar: desaparece si el usuario ya la fijó por su cuenta. */
  get sugerenciaVisible(): AccionPedidoId | null {
    const id = this.sugerenciaPedido;
    return id && this.bloquePersonalizado && !this.accionesDelBloque.includes(id) ? id : null;
  }

  /**
   * Una sola evaluación por sesión, al abrir el primer pedido con las acciones ya cargadas (si el estado aún no llegó,
   * se intenta en el siguiente pedido). Al mostrarla se avisa al servidor (`shown`) para respetar la semana entre
   * sugerencias; si ese aviso falla, el aviso se ve igual y no se interrumpe al usuario.
   */
  private evaluarSugerenciaDeLaSesion(): void {
    if (this.sugerenciaEvaluada || !this.bloquePersonalizado) return;
    this.sugerenciaEvaluada = true;
    const me = this.orderActions.estado;
    if (!me) return;
    const id = sugerencia(this.orderActions.usoSemanal, this.accionesDelBloque, me.dismissed, me.lastSuggestionAt, diaColombia());
    if (!id) return;
    this.sugerenciaPedido = id;
    this.orderActions.registrarSugerencia(id, "shown").pipe(takeUntil(this.destroy$)).subscribe({ error: () => { /* en silencio */ } });
  }

  /** «Fijar»: hace lo mismo que el pin del modal (con los 4 espacios llenos pregunta cuál reemplazar). */
  fijarSugerencia(id: AccionPedidoId): void {
    this.fijarAccionDelModal({ id, fijar: true });
  }

  /** «Ahora no»: esa acción no vuelve a sugerirse en 30 días. Si no se pudo guardar, el aviso sigue y se avisa. */
  rechazarSugerencia(id: AccionPedidoId): void {
    this.orderActions.registrarSugerencia(id, "dismissed").pipe(takeUntil(this.destroy$)).subscribe({
      next: () => { if (this.sugerenciaPedido === id) this.sugerenciaPedido = null; },
      error: () => this.toastrService.error("No pudimos guardar tus acciones. Intenta de nuevo.", "Acciones del pedido"),
    });
  }

  // ── D-547 (F2): bloque ACCIONES de 8, detrás de la bandera `orderPinnedActions` ───────────────
  // Solo se AGREGA: el bloque de F1 sigue como estaba y se ve siempre que esto no aplique.

  /**
   * `true`: el detalle muestra el bloque de 8 (4 del rol y 4 del usuario). Exige la bandera encendida y que el
   * servidor haya respondido; Desde Producción y cualquier falla dejan el bloque de F1.
   */
  get bloquePersonalizado(): boolean {
    return !this.isFromProduction
      && this.companyFeatures.isEnabled("orderPinnedActions")
      && !!this.orderActions.estado;
  }

  /**
   * Las acciones del bloque: las 4 del rol (o General) y las personales (4; con `panelAccionesV2`, 5). Mismo arreglo
   * mientras el estado no cambie. Lo calcula `OrderActionsService.panel` con el uso que llegó al iniciar la sesión.
   */
  get accionesDelBloque(): AccionPedidoId[] {
    return this.orderActions.panel.acciones;
  }

  /** D-635: panel de nueve con la bandera `panelAccionesV2`. */
  get panelV2(): boolean {
    return this.orderActions.panelV2;
  }

  /** D-635: las personales que entraron por uso («Frecuente»). */
  get accionesFrecuentes(): AccionPedidoId[] {
    return this.orderActions.panel.frecuentes;
  }

  private resaltadaMemo: AccionResaltada | null = null;

  /** Acción a resaltar según el estado del pedido (D17). Devuelve el mismo objeto mientras no cambie. */
  resaltadaDe(pedido: Pedido): AccionResaltada | null {
    const r = resaltada(pedido);
    const previa = this.resaltadaMemo;
    if ((r?.id ?? null) === (previa?.id ?? null) && (r?.etiqueta ?? null) === (previa?.etiqueta ?? null)) return previa;
    this.resaltadaMemo = r;
    return r;
  }

  private resaltadaModalMemo: AccionResaltada | null = null;

  /**
   * Resaltado dentro de «Opciones del pedido» (D17): solo si la acción NO está entre las 8 del bloque (si lo está, se
   * resalta allí). Devuelve el mismo objeto mientras no cambie, para el binding OnPush del modal. Sin la bandera, null.
   */
  get resaltadaDelModal(): AccionResaltada | null {
    const r = this.bloquePersonalizado && this.selectedOrder
      ? resaltadaSoloEnModal(resaltada(this.selectedOrder), this.accionesDelBloque)
      : null;
    const previa = this.resaltadaModalMemo;
    if ((r?.id ?? null) === (previa?.id ?? null) && (r?.etiqueta ?? null) === (previa?.etiqueta ?? null)) return previa;
    this.resaltadaModalMemo = r;
    return r;
  }

  private estadosPorPedido = new WeakMap<object, { entrada: EntradaEstadoAcciones; estados: EstadoAcciones }>();

  /**
   * Igual que `estadosAccionesDe`, pero con una entrada por pedido: el modal puede estar abierto para otro pedido
   * (desde el «⋯» de una fila) sin que las dos plantillas se pisen el memo y cambien el objeto en cada ciclo.
   */
  estadosDelBloque(pedido: Pedido): EstadoAcciones | null {
    if (!pedido) return null;
    const entrada = this.entradaEstadoAcciones(pedido);
    const previo = this.estadosPorPedido.get(pedido as object);
    if (previo && (Object.keys(entrada) as (keyof EntradaEstadoAcciones)[]).every((k) => previo.entrada[k] === entrada[k])) {
      return previo.estados;
    }
    const estados = estadoAcciones(entrada);
    this.estadosPorPedido.set(pedido as object, { entrada, estados });
    return estados;
  }

  /**
   * «Restablecer acciones»: pide confirmar y guarda `pinned: []`. Las 4 del rol no cambian. El bloque cambia solo
   * cuando el servidor confirma; si falla, todo queda como estaba y se avisa dentro de la misma ventana.
   */
  restablecerAccionesBloque(): void {
    Swal.fire({
      title: "Restablecer acciones",
      text: this.panelV2
        ? "Tus 5 acciones personales vuelven al orden de siempre. Las de tu administrador no cambian."
        : "Tus 4 acciones personales vuelven al orden de siempre. Las de tu rol no cambian.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#5F3FE0",
      confirmButtonText: "Restablecer",
      cancelButtonText: "Cancelar",
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      preConfirm: () =>
        firstValueFrom(this.orderActions.guardarPines([])).catch(() => {
          Swal.showValidationMessage("No pudimos guardar tus acciones. Intenta de nuevo.");
          return null;
        }),
    });
  }

  // ── D-547 (F2, 11.3): pines en «Opciones del pedido» ─────────────────────────────────────────
  // Solo se AGREGA. Con la bandera apagada `bloquePersonalizado` es falso y el modal no muestra pines.

  private delRolMemo: { de: unknown; valor: AccionPedidoId[] } = { de: undefined, valor: [] };

  /** Las 4 acciones del rol (o General): llevan candado en el modal y no se sueltan. Mismo arreglo mientras el rol no cambie. */
  get accionesDelRolPedido(): AccionPedidoId[] {
    const rol = this.orderActions.estado?.role;
    if (rol !== this.delRolMemo.de) this.delRolMemo = { de: rol, valor: rol ? accionesDelRol(rol) : [] };
    return this.delRolMemo.valor;
  }

  private static readonly SIN_PINES: AccionPedidoId[] = [];

  /** Lo que el usuario fijó, tal como lo confirmó el servidor. Mismo arreglo hasta que el servidor confirme un cambio. */
  get pinesDelUsuario(): AccionPedidoId[] {
    return (this.orderActions.estado?.pinned as AccionPedidoId[]) || ListOrdersComponent.SIN_PINES;
  }

  /** Mientras se guarda un pin no se acepta otro toque: evita dos `PUT /me/pins` cruzados. */
  private guardandoPines = false;

  /**
   * D-547 (F2, D15): el usuario tocó un pin en el modal. Fijar con espacio libre y soltar guardan directo; con los 4
   * espacios llenos se pregunta cuál reemplazar. El bloque cambia SOLO cuando el servidor confirma; si falla, todo
   * queda como estaba y se avisa. La acción que se estaba usando sigue disponible en el modal.
   */
  fijarAccionDelModal(ev: { id: AccionPedidoId; fijar: boolean }): void {
    if (!this.bloquePersonalizado || this.guardandoPines) return;
    const decision = decidirPin(ev.id, ev.fijar, this.accionesDelRolPedido, this.pinesDelUsuario, this.orderActions.panel.maxPines);
    if (decision.tipo === "guardar") {
      this.guardarPinesDelModal(decision.lista);
    } else if (decision.tipo === "elegir") {
      this.preguntarCualReemplazar(decision.entra, decision.actuales);
    }
  }

  private guardarPinesDelModal(lista: AccionPedidoId[]): void {
    this.guardandoPines = true;
    this.orderActions
      .guardarPines(lista)
      .pipe(takeUntil(this.destroy$), finalize(() => { this.guardandoPines = false; }))
      .subscribe({
        error: (e) => this.toastrService.error(motivoAccionesNoGuardadas(e), "Acciones del pedido"),
      });
  }

  /** Con las 4 fijadas: un Swal con las 4 como opciones. Cancelar no cambia nada. */
  private preguntarCualReemplazar(entra: AccionPedidoId, actuales: AccionPedidoId[]): void {
    const opciones: Record<string, string> = {};
    for (const id of actuales) opciones[id] = accionPorId(id).titulo;
    this.guardandoPines = true;
    Swal.fire({
      title: this.panelV2 ? "Puedes fijar hasta 5 acciones" : "Ya fijaste 4 acciones",
      text: `¿Cuál reemplazamos por «${accionPorId(entra).titulo}»?`,
      input: "radio",
      inputOptions: opciones,
      inputValidator: (valor) => (valor ? null : "Escoge la acción que sale."),
      showCancelButton: true,
      confirmButtonColor: "#5F3FE0",
      confirmButtonText: "Reemplazar",
      cancelButtonText: "Cancelar",
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      preConfirm: (sale: string) =>
        firstValueFrom(this.orderActions.guardarPines(reemplazarPin(actuales, sale, entra))).catch((e) => {
          Swal.showValidationMessage(motivoAccionesNoGuardadas(e));
          return null;
        }),
    }).then(() => { this.guardandoPines = false; });
  }

  /**
   * Verifica si el pedido está congelado según los grupos de estados
   * GRUPO 1: EnProduccion, ProducidoParcialmente, ProducidoTotalmente, Empacado, Despachado
   * GRUPO 2: Entregado, Cerrado
   * @param order Pedido a verificar
   * @returns true si está congelado, false si permite modificaciones
   */
  private static readonly ESTADOS_CONGELADOS = new Set([
    EstadoProcesoFiltros.EnProduccion,
    EstadoProcesoFiltros.ProducidoParcialmente,
    EstadoProcesoFiltros.ProducidoTotalmente,
    EstadoProcesoFiltros.Empacado,
    EstadoProcesoFiltros.Despachado,
    EstadoProcesoFiltros.Entregado,
    EstadoProcesoFiltros.Cerrado,
  ]);

  isPedidoCongelado(order: Pedido): boolean {
    if (!order || !order.estadoProceso) {
      return false;
    }
    return ListOrdersComponent.ESTADOS_CONGELADOS.has(
      order.estadoProceso as unknown as EstadoProcesoFiltros,
    );
  }

  /**
   * Verifica si el pedido está en GRUPO 1 (congelamiento parcial)
   * Estados: EnProduccion, ProducidoParcialmente, ProducidoTotalmente, Empacado, Despachado
   * @param order Pedido a verificar
   * @returns true si está en grupo 1
   */
  isPedidoGrupo1(order: Pedido): boolean {
    if (!order || !order.estadoProceso) {
      return false;
    }

    const estadosGrupo1 = [
      EstadoProcesoFiltros.EnProduccion,
      EstadoProcesoFiltros.ProducidoParcialmente,
      EstadoProcesoFiltros.ProducidoTotalmente,
      EstadoProcesoFiltros.Empacado,
      EstadoProcesoFiltros.Despachado,
    ];

    return estadosGrupo1.includes(
      order.estadoProceso as unknown as EstadoProcesoFiltros,
    );
  }

  /**
   * Verifica si el pedido está en GRUPO 2 (congelamiento total)
   * Estados: Entregado, Cerrado
   * @param order Pedido a verificar
   * @returns true si está en grupo 2
   */
  isPedidoGrupo2(order: Pedido): boolean {
    if (!order || !order.estadoProceso) {
      return false;
    }

    const estadosGrupo2 = [
      EstadoProcesoFiltros.Entregado,
      EstadoProcesoFiltros.Cerrado,
    ];

    return estadosGrupo2.includes(
      order.estadoProceso as unknown as EstadoProcesoFiltros,
    );
  }

  /**
   * Verifica si se pueden modificar productos del pedido
   * Los productos se pueden modificar solo si NO está congelado
   * @param order Pedido a verificar
   * @returns true si se pueden modificar productos, false si no
   */
  canModifyProducts(order: Pedido): boolean {
    return !this.isPedidoCongelado(order);
  }

  /**
   * Ticket 1618 (openspec descuento-linea-edicion-pedido): ¿se puede poner o cambiar el
   * «Desc. %» de línea de este pedido desde el engranaje o «Editar productos»? Bandera de
   * empresa `descuentoLineaEdicion` + mismos estados que ya bloquean editar productos
   * (congelado) + sin factura electrónica emitida (mismo criterio que el backend:
   * `nroFactura || pdfUrlInvoice`, el mismo de `editLineaIva`).
   */
  puedeDescuentoLinea(order: Pedido): boolean {
    return (
      this.companyFeatures.isEnabled("descuentoLineaEdicion") &&
      this.canModifyProducts(order) &&
      !(order?.nroFactura || order?.pdfUrlInvoice)
    );
  }

  /**
   * Ticket 1618: Swal «Desc. %» (0-100, admite decimales) para una línea del carrito — mismo
   * patrón que el precio/IVA manual de `addProductToCart`. Normaliza con `sanearDescuento`
   * (mismo saneo que `carrito.component.ts::onDescLineaChange`). Vacío o 0 = sin descuento.
   * Resuelve siempre, incluso si se cancela (no deja el guardado a medias).
   */
  private pedirDescuentoLinea(linea: Carrito): Promise<void> {
    const actual = sanearDescuento(linea?.descuentoLinea);
    const tituloProducto = escaparHtml(
      linea?.producto?.crearProducto?.titulo ||
        linea?.producto?.identificacion?.referencia ||
        "",
    );
    return Swal.fire({
      title: this.translate.instant("Descuento del producto"),
      html: `<p style="margin-bottom:0.75rem;">${this.translate.instant("Desc. % del producto")} <b>${tituloProducto}</b>. ${this.translate.instant("De 0 a 100, admite decimales.")}</p>
             <input id="swal-desc-linea" type="number" class="swal2-input" placeholder="Ej: 10" min="0" max="100" step="0.01" value="${actual || ""}" style="margin:0;width:100%;">`,
      showCancelButton: true,
      confirmButtonText: this.translate.instant("Aplicar"),
      cancelButtonText: this.translate.instant("Sin descuento"),
      confirmButtonColor: "#5F3FE0",
      focusConfirm: false,
      preConfirm: () => {
        const input = (document.getElementById("swal-desc-linea") as HTMLInputElement)?.value;
        if (input && (isNaN(Number(input)) || Number(input) < 0 || Number(input) > 100)) {
          Swal.showValidationMessage(this.translate.instant("El descuento debe estar entre 0 y 100"));
          return false;
        }
        return input;
      },
    }).then((result) => {
      if (result.isConfirmed) {
        linea.descuentoLinea = sanearDescuento(result.value);
      }
    });
  }

  /**
   * Verifica si se pueden ELIMINAR productos del pedido
   * SOLO se pueden eliminar productos si el pedido está en estado "Pendiente" o "SinProducir"
   * @param order Pedido a verificar
   * @returns true si se pueden eliminar productos, false si no
   */
  canDeleteProducts(order: Pedido): boolean {
    if (!order) {
      return false;
    }

    // Permitir eliminación si el pago está pendiente O si el proceso no ha iniciado
    const pagoPermitido = order.estadoPago === "Pendiente";
    const procesoPermitido = order.estadoProceso === "SinProducir";

    return pagoPermitido || procesoPermitido;
  }

  /**
   * Verifica si un producto es "fantasma" (tiene valores null que causan problemas)
   * @param item Producto del carrito a verificar
   * @returns true si el producto es fantasma y debe permitirse su eliminación
   */
  isGhostProduct(item: Carrito): boolean {
    if (!item || !item.producto) {
      return true;
    }

    // Verificar si el producto tiene propiedades críticas como null
    const producto = item.producto;

    // Si el título del producto es null, es un producto fantasma
    if (
      !producto.crearProducto?.titulo ||
      producto.crearProducto.titulo === "null"
    ) {
      return true;
    }

    // Si la referencia es null, es un producto fantasma
    if (
      !producto.identificacion?.referencia ||
      producto.identificacion.referencia === "null"
    ) {
      return true;
    }

    // Si el precio es null o 0, podría ser un producto fantasma
    if (
      !producto.precio?.precioUnitarioConIva ||
      producto.precio.precioUnitarioConIva === 0
    ) {
      return true;
    }

    return false;
  }

  /**
   * Genera el título del tooltip para el botón de eliminación
   * @param item Producto del carrito
   * @param pedido Pedido al que pertenece
   * @returns Mensaje del tooltip
   */
  getDeleteButtonTitle(item: Carrito, pedido: Pedido): string {
    if (this.isGhostProduct(item)) {
      return "Eliminar producto fantasma (producto con datos corruptos)";
    }

    if (this.canDeleteProducts(pedido)) {
      return "Eliminar producto";
    }

    return `No se puede eliminar - Solo permitido en estados Pendiente o SinProducir. Estado actual: ${pedido.estadoProceso}`;
  }

  /**
   * Verifica si se pueden editar notas de producción
   * Solo se pueden editar si NO está en GRUPO 1
   * @param order Pedido a verificar
   * @returns true si se pueden editar notas de producción
   */
  canEditProductionNotes(order: Pedido): boolean {
    return !this.isPedidoGrupo1(order);
  }

  /**
   * Verifica si un pedido es del POS (Punto de Venta)
   * Los pedidos del POS tienen typeOrder = 'POS'
   * @param pedido Pedido a verificar
   * @returns true si el pedido es del POS
   */
  isPedidoPOS(pedido: Pedido): boolean {
    return pedido?.typeOrder === 'POS';
  }

  /**
   * Verifica si hay una integración de facturación electrónica configurada
   */
  private checkInvoicingIntegration(): void {
    // D-500: con la bandera, el servidor decide el proveedor de cada tipo (sin `|| 'siigo'`).
    if (this.companyFeatures.isEnabled("invoicingHub")) {
      forkJoin({
        orderInvoice: this.facturacionAutomatica.resolverProveedorPara("orderInvoice"),
        posInvoice: this.facturacionAutomatica.resolverProveedorPara("posInvoice"),
      }).subscribe((r) => {
        this.proveedorPorTipo = r;
        this.hasInvoicingIntegration = !!(r.orderInvoice.proveedor || r.posInvoice.proveedor);
        this.activeAccountingProvider = r.orderInvoice.proveedor?.provider || r.posInvoice.proveedor?.provider || null;
        this.changeDetectorRef.markForCheck();
      });
      return;
    }
    // Verificar proveedores contables: SIIGO y World Office
    const accountingProviders = ['dian', 'siigo', 'world_office'];
    let found = false;

    const checkProvider = (index: number) => {
      if (index >= accountingProviders.length) {
        if (!found) {
          this.hasInvoicingIntegration = false;
          this.activeAccountingProvider = null;
        }
        return;
      }

      const provider = accountingProviders[index];
      this.integrationsService.getIntegration(provider).subscribe({
        next: (response: any) => {
          const providerConfig = response?.config || response?.credentials;
          const isActive = response?.enabled || response?.config?.status === 'active';

          // Verificar que tenga credenciales válidas según el proveedor
          let isConfigured = false;
          if (provider === 'siigo') {
            isConfigured = isActive && providerConfig?.username;
          } else if (provider === 'world_office') {
            isConfigured = isActive && (providerConfig?.apiToken || providerConfig?.idEmpresa);
          } else if (provider === 'dian') {
            isConfigured = isActive && !!providerConfig?.issuer?.nit && !!providerConfig?.environment;
          }

          console.log(`🔍 [Facturación] ${provider}: active=${isActive}, configured=${isConfigured}, config keys=${Object.keys(providerConfig || {}).join(',')}`);

          if (isConfigured && !found) {
            found = true;
            this.hasInvoicingIntegration = true;
            this.activeAccountingProvider = provider;
            console.log(`✅ [Facturación] Provider activo: ${provider}`);
          } else {
            checkProvider(index + 1);
          }
        },
        error: (err) => {
          console.log(`⚠️ [Facturación] ${provider}: no encontrado (${err?.status || 'error'})`);
          checkProvider(index + 1);
        }
      });
    };

    checkProvider(0);
  }

  /**
   * Retorna el nombre legible del proveedor contable activo
   * (D-500: con la bandera, el del tipo de ese pedido).
   */
  getAccountingProviderDisplayName(pedido?: Pedido): string {
    const names: { [key: string]: string } = {
      'siigo': 'Siigo',
      'world_office': 'World Office',
      'dian': 'DIAN directo',
      'alegra': 'Alegra'
    };
    const provider = this.proveedorPorTipo && pedido ? this.proveedorDe(pedido) : this.activeAccountingProvider;
    return names[provider] || 'Sistema Contable';
  }

  /**
   * D-500: proveedor con el que se factura ESTE pedido. Sin la bandera, exactamente lo de antes
   * (`activeAccountingProvider || 'siigo'`). Con ella, el que el servidor resolvió para su tipo
   * (venta POS o pedido), o null: entonces no se ofrece otro.
   */
  proveedorDe(pedido: Pedido | null | undefined): string | null {
    if (!this.proveedorPorTipo) return this.activeAccountingProvider || 'siigo';
    const tipo = (pedido as any)?.typeOrder === 'POS' ? 'posInvoice' : 'orderInvoice';
    return this.proveedorPorTipo[tipo].proveedor?.provider || null;
  }

  /** D-500: por qué este pedido no tiene proveedor (solo con la bandera). */
  private motivoSinProveedor(pedido: Pedido): string {
    const tipo = (pedido as any)?.typeOrder === 'POS' ? 'posInvoice' : 'orderInvoice';
    return this.proveedorPorTipo?.[tipo]?.motivo || 'No hay un proveedor de facturación disponible para este pedido.';
  }

  /**
   * Verifica si un pedido puede ser facturado electrónicamente
   * Condiciones:
   * - Debe haber una integración de facturación configurada
   * - El pago debe estar aprobado o pre-aprobado
   * - No debe tener ya una factura generada
   * @param pedido Pedido a verificar
   * @returns true si se puede facturar
   */
  puedeFacturarSiigo(pedido: Pedido): boolean {
    // Verificar si hay integración de facturación configurada
    if (!this.hasInvoicingIntegration) {
      return false;
    }
    // Solo pedidos con pago aprobado o pre-aprobado. Con la bandera `facturarDesdePendiente` (ticket 1474, D-625)
    // también Pendiente: la factura sale sin mover el estado de pago, igual que desde Facturación electrónica.
    const estadosPermitidos = [EstadoPago.Aprobado, EstadoPago.PreAprobado];
    if (this.companyFeatures.isEnabled("facturarDesdePendiente")) estadosPermitidos.push(EstadoPago.Pendiente);
    if (!estadosPermitidos.includes(pedido?.estadoPago as EstadoPago)) {
      return false;
    }
    // No mostrar si ya tiene factura o está en proceso
    if (pedido?.nroFactura || pedido?.pdfUrlInvoice || (pedido as any)?._facturando) {
      return false;
    }
    return true;
  }

  /**
   * Genera una factura electrónica para un pedido
   * @param pedido Pedido a facturar
   */
  facturarPedidoSiigo(pedido: Pedido): void {
    this.facturaReemplazo = null;
    this.abrirVentanaFactura(pedido);
  }

  /**
   * REFACTURAR: el pedido ya tiene factura de SIIGO / World Office y salió mal. Misma
   * ventana de "Facturar", avisando qué factura se reemplaza. Katuq no anula la anterior:
   * se anula a mano en el sistema contable. Mismos roles que "Liberar factura"; el servidor
   * vuelve a validar el rol y que la factura siga siendo la misma.
   */
  puedeRefacturar(pedido: Pedido): boolean {
    if (!this.hasInvoicingIntegration || !this.puedeLiberarFactura(pedido) || (pedido as any)?._facturando) return false;
    const provider = this.proveedorDe(pedido);
    if (provider !== 'siigo' && provider !== 'world_office') return false;
    const fiscal = (pedido as any)?.facturacionElectronica || {};
    return !fiscal.provider || fiscal.provider === provider;
  }

  refacturarPedido(pedido: Pedido): void {
    if (!this.puedeRefacturar(pedido)) return;
    const fiscal = (pedido as any)?.facturacionElectronica || {};
    this.facturaReemplazo = {
      pedidoId: pedido._id,
      invoiceId: String(fiscal.invoiceId),
      numero: String(fiscal.invoiceNumber ?? pedido.nroFactura ?? fiscal.invoiceId),
      url: pedido.pdfUrlInvoice || fiscal.pdfUrl || null,
    };
    this.abrirVentanaFactura(pedido);
  }

  /** Aviso de REFACTURAR para las confirmaciones con SweetAlert (World Office). */
  private avisoReemplazoHtml(pedido: Pedido): string {
    const r = this.facturaReemplazo;
    if (!r || r.pedidoId !== pedido?._id) return '';
    const numero = escaparHtml(r.numero);
    const enlace = r.url && /^https:\/\//i.test(r.url)
      ? `<a href="${escaparHtml(r.url)}" target="_blank" rel="noopener noreferrer">${numero}</a>`
      : `<strong>${numero}</strong>`;
    return `<p style="text-align:left;color:#B45309;background:#FEF3C7;border-radius:11px;padding:10px 12px">
      <strong>Este pedido ya está facturado</strong> con la factura ${enlace}. Esta nueva la reemplazará.
      Recuerda anular la anterior en ${escaparHtml(this.getAccountingProviderDisplayName())} para no duplicar.</p>`;
  }

  private abrirVentanaFactura(pedido: Pedido): void {
    const providerDisplayName = this.getAccountingProviderDisplayName(pedido);
    const provider = this.proveedorDe(pedido);

    // D-500: con la bandera, si el proveedor de este pedido no se puede usar, se explica y no se
    // ofrece otro.
    if (!provider) {
      Swal.fire({ icon: 'warning', title: 'No se puede facturar este pedido', text: this.motivoSinProveedor(pedido), confirmButtonColor: '#5F3FE0' });
      return;
    }

    if (provider === 'dian') {
      this.mostrarConfirmacionFactura(pedido, providerDisplayName);
      return;
    }

    // World Office: resolver prefijo según rol del usuario antes de facturar
    if (provider === 'world_office') {
      this.facturarConPrefijoRol(pedido, provider, providerDisplayName);
      return;
    }

    // Siigo: modal con tipo de documento + forma de pago + vencimiento de crédito (D-042)
    Swal.fire({
      title: 'Cargando datos de facturación...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    const esSiigo = provider === 'siigo';
    forkJoin({
      docs: this.integrationsService.getAccountingDocumentTypes(provider),
      pays: this.integrationsService.getAccountingPaymentTypes(provider),
      // Ticket 1054: si no cargan los impuestos, se factura igual (sin retenciones).
      taxes: this.integrationsService.getAccountingTaxes(provider).pipe(catchError(() => of(null))),
      // Ticket 1052: si no cargan, se factura igual y el servidor escoge el vendedor.
      sellers: esSiigo ? this.integrationsService.getSiigoSellers().pipe(catchError(() => of(null))) : of(null),
      centers: esSiigo ? this.integrationsService.getSiigoCostCenters().pipe(catchError(() => of(null))) : of(null),
      config: esSiigo ? this.integrationsService.loadSiigoConfig().pipe(catchError(() => of(null))) : of(null)
    }).subscribe({
      next: ({ docs, pays, taxes, sellers, centers, config }) => {
        Swal.close();

        const documentTypes = this.extraerListaFactura(docs, 'documentTypes');
        const paymentTypes = this.extraerListaFactura(pays, 'paymentTypes');

        // Ticket 1421: si el proveedor no respondió, el backend devuelve la lista vacía con
        // success:false; decirle al comercio que es momentáneo, no que revise su configuración.
        if (!documentTypes.length && (docs?.data?.success === false || docs?.success === false)) {
          Swal.fire({
            title: `${providerDisplayName} no respondió`,
            text: `No pudimos conectarnos con ${providerDisplayName} en este momento. Intenta de nuevo en unos minutos.`,
            icon: 'warning',
            confirmButtonColor: '#5F3FE0'
          });
          return;
        }

        if (!documentTypes.length) {
          Swal.fire({
            title: 'Error',
            text: `No se encontraron tipos de documento en ${providerDisplayName}. Verifique la configuración.`,
            icon: 'error'
          });
          return;
        }

        // Inicializar estado del modal
        this.facturaPedido = pedido;
        this.facturaDocumentTypes = documentTypes.map((dt: any) => ({ ...dt, etiqueta: this.etiquetaTipoDocumento(dt) }));
        this.facturaPaymentTypes = paymentTypes;
        this.facturaDocumentTypeId = null;
        this.facturaPaymentTypeId = null;
        this.facturaPlazo = '';
        this.facturaDueDate = '';
        this.facturaGenerando = false;
        this.facturaObservaciones = '';
        this.facturaRetencionesPorTipo = this.agruparRetencionesFactura(this.extraerListaFactura(taxes, 'taxes'));
        this.facturaRetencionSel = {};
        this.facturaPorLinea = {}; // ticket 1417
        this.facturaSucursalSiigo = null; // ticket 1683
        this.facturaRetencionesPorTipo.forEach((g) => (this.facturaRetencionSel[g.tipo] = null));
        this.prepararIvasFactura(this.extraerListaFactura(taxes, 'taxes'), config?.config?.config ?? config?.config ?? {});
        this.facturaVendedores = this.extraerListaFactura(sellers, 'sellers')
          .filter((v: any) => v && v.id != null)
          .map((v: any) => ({ id: Number(v.id), nombre: String(v.nombre || v.first_name || `Vendedor ${v.id}`), email: v.email || null }));
        this.facturaCentrosCosto = this.extraerListaFactura(centers, 'costCenters')
          .filter((c: any) => c && c.id != null && c.active !== false)
          .map((c: any) => ({ id: Number(c.id), nombre: [c.code, c.name].filter(Boolean).join(' · ') || `Centro ${c.id}` }));
        const cfgSiigo = config?.config?.config ?? config?.config ?? {};
        this.facturaAjustesPorTipo = cfgSiigo.documentTypeSettings || {};
        this.facturaVendedorId = null;
        this.facturaCentroCostoId = null;
        this.facturaVistaPrevia = null;
        this.facturaVistaPreviaCargando = false;
        this.facturaVistaPreviaError = '';
        this.facturaVistaPreviaFirma = '';
        this.facturaConfirmaConsumidorFinal = false;

        this.modalService.open(this.facturaSiigoModal, {
          size: 'md',
          centered: true,
          backdrop: 'static',
          ariaLabelledBy: 'factura-siigo-title'
        });
      },
      error: (error) => {
        Swal.close();
        console.error('Error cargando datos de facturación:', error);
        Swal.fire({
          title: 'Error',
          text: `No se pudieron cargar los datos de facturación de ${providerDisplayName}`,
          icon: 'error'
        });
      }
    });
  }

  /**
   * Ticket 1241: si el SIIGO tiene más de un IVA activo del 19% o del 5% (venta, servicios,
   * mayor valor del gasto…), la ventana deja escoger cuál usar. Viene marcado el configurado o,
   * si no hay, el mismo que escogería el servidor: el de venta con id menor.
   */
  private prepararIvasFactura(impuestos: any[], cfg: any): void {
    const noEsDeVenta = /servic|\bserv\b|mayor valor|gasto|descontable|compra|importaci/i;
    const lista = Array.isArray(impuestos) ? impuestos : [];
    this.facturaIvasPorPct = [];
    this.facturaIvaSel = {};
    for (const pct of ['19', '5']) {
      const opciones = lista
        .filter((i: any) => i && i.type === 'IVA' && i.active !== false && Number(i.percentage) === Number(pct) && i.id != null)
        .map((i: any) => ({ id: Number(i.id), name: String(i.name || `IVA ${pct}%`) }))
        .sort((a, b) => a.id - b.id);
      if (opciones.length < 2) continue;
      const configurado = Number(cfg?.[`tax${pct}Id`]);
      const porDefecto = opciones.find((o) => o.id === configurado)
        || opciones.find((o) => !noEsDeVenta.test(o.name)) || opciones[0];
      this.facturaIvasPorPct.push({ pct, opciones });
      this.facturaIvaSel[pct] = porDefecto.id;
    }
  }

  /** Ticket 1241: el IVA escogido, solo de los porcentajes con más de una opción. */
  private facturaIvaElegido(): { [pct: string]: number } | undefined {
    const iva: { [pct: string]: number } = {};
    for (const g of this.facturaIvasPorPct) {
      const id = this.facturaIvaSel[g.pct];
      if (id) iva[g.pct] = Number(id);
    }
    return Object.keys(iva).length ? iva : undefined;
  }

  /**
   * Ticket 1054: de los impuestos del SIIGO de la empresa, solo las retenciones activas,
   * agrupadas por tipo (una por tipo, como exige SIIGO). El backend vuelve a validar.
   */
  private agruparRetencionesFactura(impuestos: any[]): { tipo: string; etiqueta: string; opciones: { id: number; name: string }[] }[] {
    const tipos: { tipo: string; etiqueta: string }[] = [
      { tipo: 'Retefuente', etiqueta: 'Retención en la fuente' },
      { tipo: 'ReteICA', etiqueta: 'ReteICA' },
      { tipo: 'ReteIVA', etiqueta: 'ReteIVA' },
      { tipo: 'Autorretencion', etiqueta: 'Autorretención' },
    ];
    const lista = Array.isArray(impuestos) ? impuestos : [];
    return tipos
      .map((t) => ({
        ...t,
        opciones: lista
          .filter((i: any) => i && i.type === t.tipo && i.active !== false && i.id != null)
          .map((i: any) => ({ id: Number(i.id), name: String(i.name || `${t.etiqueta} ${i.percentage ?? ''}`) })),
      }))
      .filter((g) => g.opciones.length > 0);
  }

  /**
   * Ticket 1072: un comercio puede tener en SIIGO varios tipos de factura con el mismo nombre
   * (ALMACEN BOMBAS: uno por sede). Se muestran como en SIIGO: "FV - 2 - Factura Electrónica de Venta".
   */
  private etiquetaTipoDocumento(dt: any): string {
    const nombre = dt?.name || dt?.nombre || `Documento ${dt?.id}`;
    return dt?.type && dt?.code != null && dt.code !== '' ? `${dt.type} - ${dt.code} - ${nombre}` : nombre;
  }

  /** Normaliza la lista (documentTypes/paymentTypes) sin importar cómo venga envuelta la respuesta. */
  private extraerListaFactura(response: any, key: string): any[] {
    if (Array.isArray(response?.data?.[key])) return response.data[key];
    if (Array.isArray(response?.data?.data?.[key])) return response.data.data[key];
    if (Array.isArray(response?.data)) return response.data;
    if (Array.isArray(response?.[key])) return response[key];
    if (Array.isArray(response)) return response;
    return [];
  }

  /** Tipo de factura elegido, con su configuración en SIIGO (vendedor por ítem, centro de costo). */
  get facturaTipoSeleccionado(): any {
    return this.facturaDocumentTypes.find((d) => String(d.id) === String(this.facturaDocumentTypeId)) || null;
  }

  /** Ticket 1052: el tipo de factura maneja centro de costo en SIIGO. */
  get facturaUsaCentroCosto(): boolean {
    const t = this.facturaTipoSeleccionado;
    return !!t && (t.cost_center === true || t.cost_center_mandatory === true) && this.facturaCentrosCosto.length > 0;
  }

  /** Ticket 1052: SIIGO rechaza la factura de este tipo sin centro de costo. */
  get facturaExigeCentroCosto(): boolean {
    return this.facturaUsaCentroCosto && this.facturaTipoSeleccionado?.cost_center_mandatory === true;
  }

  /**
   * Ticket 1052: al escoger el tipo de factura se marcan vendedor y centro de costo:
   * quien factura si es vendedor en SIIGO, si no lo último usado en ese tipo, si no lo configurado.
   */
  onFacturaDocumentTypeChange(): void {
    const tipo = String(this.facturaDocumentTypeId ?? '');
    const recordado = this.leerFacturaRecordada(tipo);
    const configurado = this.facturaAjustesPorTipo[tipo] || {};
    const correo = String(this.UserLogged?.email || '').trim().toLowerCase();
    const propio = correo ? this.facturaVendedores.find((v) => (v.email || '').trim().toLowerCase() === correo) : undefined;
    const valido = (lista: { id: number }[], id: any): number | null =>
      lista.some((x) => x.id === Number(id)) ? Number(id) : null;
    this.facturaVendedorId = propio?.id
      ?? valido(this.facturaVendedores, recordado.sellerId)
      ?? valido(this.facturaVendedores, configurado.sellerId);
    this.facturaCentroCostoId = valido(this.facturaCentrosCosto, recordado.costCenterId)
      ?? valido(this.facturaCentrosCosto, configurado.costCenterId);
  }

  /** Lo último usado en este tipo de factura, en este navegador (comodidad; puede no existir). */
  private leerFacturaRecordada(tipo: string): { sellerId?: number; costCenterId?: number } {
    try {
      return JSON.parse(localStorage.getItem(this.claveFacturaRecordada(tipo)) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  private recordarFactura(tipo: string, valores: { sellerId?: number; costCenterId?: number }): void {
    try {
      localStorage.setItem(this.claveFacturaRecordada(tipo), JSON.stringify(valores));
    } catch (_) { /* sin almacenamiento: la próxima vez se vuelve a escoger */ }
  }

  private claveFacturaRecordada(tipo: string): string {
    let empresa = '';
    try { empresa = this.integrationsService.getActiveCompanyId(); } catch (_) { empresa = ''; }
    return `katuq.siigo.factura.${empresa}.${tipo}`;
  }

  /** Forma de pago seleccionada en el modal (objeto completo de SIIGO). */
  get facturaPaymentTypeSeleccionado(): any {
    return this.facturaPaymentTypes.find(
      (p) => String(p.id) === String(this.facturaPaymentTypeId)
    ) || null;
  }

  /** Crédito = el medio de pago "maneja vencimiento" (flag due_date de SIIGO). */
  get facturaEsCredito(): boolean {
    return this.facturaPaymentTypeSeleccionado?.due_date === true;
  }

  /** El form del modal es válido para generar la factura. */
  get facturaFormValido(): boolean {
    if (!this.facturaDocumentTypeId || !this.facturaPaymentTypeId) return false;
    if (this.facturaEsCredito && !this.facturaDueDate) return false;
    if (this.facturaExigeCentroCosto && !this.facturaCentroCostoId) return false; // ticket 1052
    return true;
  }

  /**
   * Ticket 1145: a quién sale la factura. Es la sección "Facturación" del pedido, no el
   * cliente: BAS-000026 mostraba a Geronimo y la factura salió a Consumidor Final.
   */
  get facturaDestino(): ClienteFactura | null {
    return this.facturaPedido ? clienteDeFactura(this.facturaPedido) : null;
  }

  /** Ticket 1145: saldría a Consumidor Final aunque el cliente tiene documento propio. */
  get facturaAConsumidorFinalPorError(): boolean {
    return !!this.facturaPedido && facturaPorErrorAConsumidorFinal(this.facturaPedido);
  }

  /** Ticket 1145: no se emite a Consumidor Final por error sin que alguien lo confirme. */
  get facturaDestinoConfirmado(): boolean {
    return !this.facturaAConsumidorFinalPorError || this.facturaConfirmaConsumidorFinal;
  }

  /** Fecha de hoy (yyyy-MM-dd) — usada como mínimo del date-picker de vencimiento. */
  get facturaHoy(): string {
    return this.calcularVencimiento(0);
  }

  /** Al cambiar la forma de pago: si deja de ser crédito, limpiar el vencimiento. */
  onFacturaPaymentTypeChange(): void {
    if (!this.facturaEsCredito) {
      this.facturaPlazo = '';
      this.facturaDueDate = '';
    }
  }

  /** Al elegir un plazo: calcular la fecha de vencimiento (o limpiar si es "fecha exacta"). */
  onFacturaPlazoChange(): void {
    if (this.facturaPlazo && this.facturaPlazo !== 'exacta') {
      this.facturaDueDate = this.calcularVencimiento(parseInt(this.facturaPlazo, 10));
    } else {
      this.facturaDueDate = ''; // 'exacta' → lo elige el usuario en el date-picker
    }
  }

  /** Calcula una fecha (yyyy-MM-dd) sumando N días a hoy. */
  private calcularVencimiento(dias: number): string {
    const d = new Date();
    d.setDate(d.getDate() + dias);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  /** Ticket 1074: opciones de la ventana tal como se mandarían al facturar. */
  private facturaOpcionesActuales(): any {
    return {
      documentTypeId: this.facturaDocumentTypeId ? parseInt(String(this.facturaDocumentTypeId), 10) : undefined,
      paymentTypeId: this.facturaPaymentTypeId ? parseInt(String(this.facturaPaymentTypeId), 10) : undefined,
      dueDate: this.facturaEsCredito ? (this.facturaDueDate || undefined) : undefined,
      observaciones: (this.facturaObservaciones || '').trim() || undefined,
      retenciones: Object.values(this.facturaRetencionSel || {})
        .filter((v) => v !== null && v !== undefined)
        .map((v) => Number(v)),
      sellerId: this.facturaVendedorId || undefined,
      costCenterId: this.facturaUsaCentroCosto ? (this.facturaCentroCostoId || undefined) : undefined,
      iva: this.facturaIvaElegido(),
      porLinea: this.facturaPorLineaElegido(), // ticket 1417
      sucursalSiigo: this.facturaSucursalSiigo ?? undefined, // ticket 1683
      reemplazarFactura: this.facturaReemplazo?.pedidoId === this.facturaPedido?._id ? this.facturaReemplazo?.invoiceId : undefined,
    };
  }

  /**
   * Ticket 1683 (D-743): el cliente tiene varias sucursales en SIIGO (mismo NIT). La factura sale a la que diga la
   * vista previa; si la persona escoge otra, la vista previa queda desactualizada hasta pedirla de nuevo.
   */
  get facturaSucursalesSiigo(): { elegida: number; motivo: string; opciones: { sucursal: number; nombre: string; direccion: string; ciudad: string }[] } | null {
    return this.facturaVistaPrevia?.sucursalesSiigo || null;
  }

  cambiarSucursalSiigo(valor: any): void {
    const n = Number(valor);
    this.facturaSucursalSiigo = Number.isInteger(n) && n >= 0 ? n : null;
  }

  /** Ticket 1417: la ventana deja escoger retefuente e IVA por renglón (solo ALMACEN BOMBAS). */
  get facturaImpuestosPorLinea(): boolean {
    return this.companyFeatures.isEnabled('invoiceItemWithholding');
  }

  /** Ticket 1417: las retefuentes activas del SIIGO de la empresa. */
  get facturaRetefuentes(): { id: number; name: string }[] {
    return this.facturaRetencionesPorTipo.find((g) => g.tipo === 'Retefuente')?.opciones || [];
  }

  /** Ticket 1417: los IVA del mismo porcentaje del renglón (solo si hay más de uno). */
  facturaIvasDeLinea(tarifa: number): { id: number; name: string }[] {
    return this.facturaIvasPorPct.find((g) => Number(g.pct) === Number(tarifa))?.opciones || [];
  }

  /** Ticket 1417: 'factura' = la de la factura; null = sin retención; o el id escogido. */
  facturaRetefuenteDeLinea(renglon: number): number | null | 'factura' {
    const c = this.facturaPorLinea[String(renglon)];
    return c && Object.prototype.hasOwnProperty.call(c, 'retefuente') ? (c.retefuente ?? null) : 'factura';
  }

  cambiarRetefuenteDeLinea(renglon: number, valor: number | null | 'factura'): void {
    const clave = String(renglon);
    const c = { ...(this.facturaPorLinea[clave] || {}) };
    if (valor === 'factura') delete c.retefuente;
    else c.retefuente = valor === null ? null : Number(valor);
    this.guardarLinea(clave, c);
  }

  /** Ticket 1417: el IVA del renglón; sin escoger, el de la factura para ese porcentaje. */
  facturaIvaDeLinea(renglon: number, tarifa: number): number | null {
    return this.facturaPorLinea[String(renglon)]?.iva ?? this.facturaIvaSel[String(tarifa)] ?? null;
  }

  cambiarIvaDeLinea(renglon: number, tarifa: number, valor: number): void {
    const clave = String(renglon);
    const c = { ...(this.facturaPorLinea[clave] || {}) };
    if (Number(valor) === Number(this.facturaIvaSel[String(tarifa)])) delete c.iva;
    else c.iva = Number(valor);
    this.guardarLinea(clave, c);
  }

  private guardarLinea(clave: string, c: { retefuente?: number | null; iva?: number }): void {
    const resto = { ...this.facturaPorLinea };
    if (Object.keys(c).length) resto[clave] = c;
    else delete resto[clave];
    this.facturaPorLinea = resto;
  }

  /** Ticket 1417: lo escogido por renglón, o undefined si no hay nada o la bandera está apagada. */
  private facturaPorLineaElegido(): { [renglon: string]: { retefuente?: number | null; iva?: number } } | undefined {
    if (!this.facturaImpuestosPorLinea || !Object.keys(this.facturaPorLinea).length) return undefined;
    return this.facturaPorLinea;
  }

  /** Ticket 1074: la vista previa ya no corresponde a lo elegido en la ventana. */
  get facturaVistaPreviaDesactualizada(): boolean {
    return !!this.facturaVistaPrevia
      && this.facturaVistaPreviaFirma !== JSON.stringify({ pedidoId: this.facturaPedido?._id, ...this.facturaOpcionesActuales() });
  }

  /** Ticket 1074: pide al backend el desglose de la factura sin emitirla. */
  verVistaPreviaFactura(): void {
    if (!this.facturaFormValido || !this.facturaPedido || this.facturaVistaPreviaCargando) return;
    const opciones = this.facturaOpcionesActuales();
    const pedidoId = this.facturaPedido._id;
    const firma = JSON.stringify({ pedidoId, ...opciones });
    const provider = this.proveedorDe(this.facturaPedido);
    this.facturaVistaPreviaCargando = true;
    this.facturaVistaPreviaError = '';
    // Revisión 1074: si mientras llega la respuesta se abrió la ventana de otro pedido,
    // esa respuesta se descarta.
    const vigente = () => this.facturaPedido?._id === pedidoId;
    this.integrationsService.previewAccountingInvoice(provider, pedidoId, opciones).subscribe({
      next: (response: any) => {
        if (!vigente()) return;
        this.facturaVistaPreviaCargando = false;
        if (response?.success && response.data) {
          this.facturaVistaPrevia = response.data;
          this.facturaVistaPreviaFirma = firma;
        } else {
          this.facturaVistaPrevia = null;
          this.facturaVistaPreviaError = response?.message || 'No se pudo armar la vista previa.';
        }
      },
      error: (error) => {
        if (!vigente()) return;
        this.facturaVistaPreviaCargando = false;
        this.facturaVistaPrevia = null;
        this.facturaVistaPreviaError = error?.error?.message || 'No se pudo armar la vista previa.';
      },
    });
  }

  /** Confirma el modal y dispara la facturación con forma de pago + vencimiento. */
  confirmarFacturaSiigo(modal: any): void {
    if (!this.facturaFormValido || !this.facturaPedido || !this.facturaDestinoConfirmado) return;
    const pedido = this.facturaPedido;
    const documentTypeId = this.facturaDocumentTypeId
      ? parseInt(String(this.facturaDocumentTypeId), 10)
      : undefined;
    const paymentTypeId = this.facturaPaymentTypeId
      ? parseInt(String(this.facturaPaymentTypeId), 10)
      : undefined;
    const dueDate = this.facturaEsCredito ? (this.facturaDueDate || undefined) : undefined;

    // Ticket 1054: observaciones y retenciones elegidas. Ticket 1052: vendedor y centro de costo.
    const extras = {
      observaciones: (this.facturaObservaciones || '').trim(),
      retenciones: Object.values(this.facturaRetencionSel || {})
        .filter((v) => v !== null && v !== undefined)
        .map((v) => Number(v)),
      sellerId: this.facturaVendedorId || undefined,
      costCenterId: this.facturaUsaCentroCosto ? (this.facturaCentroCostoId || undefined) : undefined,
      iva: this.facturaIvaElegido(), // ticket 1241
      porLinea: this.facturaPorLineaElegido(), // ticket 1417
      sucursalSiigo: this.facturaSucursalSiigo ?? undefined, // ticket 1683
    };
    if (documentTypeId && (extras.sellerId || extras.costCenterId)) {
      this.recordarFactura(String(documentTypeId), { sellerId: extras.sellerId, costCenterId: extras.costCenterId });
    }

    modal.close();
    this.ejecutarFacturacionSiigo(pedido, documentTypeId, undefined, paymentTypeId, dueDate, extras);
  }

  /**
   * Facturación con resolución de prefijo por rol.
   * 1. Busca el rol del usuario → lee prefijoFacturacion (texto separado por coma)
   * 2. Si tiene prefijos → llama al backend resolve-prefixes → muestra selector
   * 3. Si no tiene prefijos → confirmación directa (usa default empresa)
   */
  private facturarConPrefijoRol(pedido: Pedido, provider: string, providerDisplayName: string): void {
    const rolUsuario = this.UserLogged?.rol;

    (this.maestroService.getRol() as any).subscribe({
      next: (roles: any[]) => {
        const rolEncontrado = roles.find((r: any) => r.rol === rolUsuario);
        const prefijosTexto = (rolEncontrado?.prefijoFacturacion || '').trim();

        if (!prefijosTexto) {
          this.mostrarConfirmacionFactura(pedido, providerDisplayName);
          return;
        }

        // Parsear textos del rol y enviar al backend para resolución
        const prefixFilters = prefijosTexto.split(',').map((p: string) => p.trim()).filter((p: string) => p);

        Swal.fire({ title: 'Cargando prefijos...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

        this.integrationsService.resolvePrefixes(provider, prefixFilters).subscribe({
          next: (response: any) => {
            Swal.close();
            const prefijos: any[] = response?.prefixes || [];

            if (prefijos.length === 0) {
              this.toastrService.warning(
                `Los prefijos del rol (${prefijosTexto}) no coinciden con los del proveedor. Se usará el prefijo por defecto.`,
                'Prefijo no encontrado', { timeOut: 8000 }
              );
              this.mostrarConfirmacionFactura(pedido, providerDisplayName);
              return;
            }

            if (prefijos.length === 1) {
              this.mostrarConfirmacionFactura(pedido, providerDisplayName, prefijos[0]);
              return;
            }

            // Múltiples prefijos → selector
            const inputOptions: { [key: string]: string } = {};
            prefijos.forEach((p: any) => {
              inputOptions[p.id] = p.nombre || p.codigo || `Prefijo ${p.id}`;
            });

            Swal.fire({
              title: this.facturaReemplazo ? 'Refacturar pedido' : '¿Generar Factura Electrónica?',
              html: `
                ${this.avisoReemplazoHtml(pedido)}
                <p>Se generará una factura en <strong>${providerDisplayName}</strong> para:</p>
                <p><strong>${pedido.nroPedido}</strong></p>
                <p class="text-muted">Cliente: ${pedido.cliente?.nombres_completos || 'N/A'}</p>
                <p class="text-muted">Total: $${(pedido.subtotal || 0).toLocaleString()}</p>
                <hr>
                <p><strong>Seleccione el prefijo de facturación:</strong></p>
              `,
              input: 'select',
              inputOptions,
              inputPlaceholder: 'Seleccione un prefijo',
              icon: 'question',
              showCancelButton: true,
              confirmButtonColor: '#3085d6',
              cancelButtonColor: '#d33',
              confirmButtonText: 'Generar factura',
              cancelButtonText: 'Cancelar',
              inputValidator: (value) => !value ? 'Debe seleccionar un prefijo' : null
            }).then((result) => {
              if (result.isConfirmed && result.value) {
                this.ejecutarFacturacionSiigo(pedido, undefined, parseInt(result.value, 10));
              }
            });
          },
          error: () => {
            Swal.close();
            this.toastrService.warning('No se pudieron cargar los prefijos. Se usará el prefijo por defecto.', 'Aviso');
            this.mostrarConfirmacionFactura(pedido, providerDisplayName);
          }
        });
      },
      error: () => {
        this.mostrarConfirmacionFactura(pedido, providerDisplayName);
      }
    });
  }

  /** Confirmación de facturación. Si prefijoUnico viene, lo muestra y lo envía como prefijoId. */
  private mostrarConfirmacionFactura(pedido: Pedido, providerDisplayName: string, prefijoUnico?: any): void {
    // Ticket 1145: se muestra a quién sale la factura, no el cliente del pedido.
    const destino = clienteDeFactura(pedido);
    const porError = facturaPorErrorAConsumidorFinal(pedido);
    Swal.fire({
      title: this.facturaReemplazo ? 'Refacturar pedido' : '¿Generar Factura Electrónica?',
      html: `
        ${this.avisoReemplazoHtml(pedido)}
        <p>Se generará una factura en <strong>${escaparHtml(providerDisplayName)}</strong> para:</p>
        <p><strong>${escaparHtml(pedido.nroPedido)}</strong></p>
        <p>Se factura a: <strong>${escaparHtml(destino.nombre || 'N/A')}</strong> · ${escaparHtml(destino.tipoDocumento)} ${escaparHtml(destino.documento)}</p>
        ${porError ? `<p style="color:#B45309"><strong>Ojo:</strong> la factura saldrá a CONSUMIDOR FINAL, no a ${escaparHtml(pedido.cliente?.nombres_completos || 'el cliente')} (${escaparHtml(pedido.cliente?.documento)}). Si es para el cliente, cancela y corrige primero "Facturación" en el pedido.</p>` : ''}
        <p class="text-muted">Total: $${(pedido.subtotal || 0).toLocaleString()}</p>
        ${prefijoUnico ? `<p class="text-muted">Prefijo: ${escaparHtml(prefijoUnico.nombre || prefijoUnico.codigo)}</p>` : ''}
      `,
      icon: porError ? 'warning' : 'question',
      ...(porError ? {
        input: 'checkbox' as const,
        inputValue: 0,
        inputPlaceholder: 'Sí, es una venta a Consumidor Final',
        inputValidator: (marcado: any) => (marcado ? null : 'Marca la casilla o corrige los datos de facturación del pedido.'),
      } : {}),
      showCancelButton: true,
      confirmButtonColor: '#5F3FE0',
      cancelButtonColor: '#d33',
      confirmButtonText: this.facturaReemplazo ? 'Refacturar' : 'Generar factura',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        this.ejecutarFacturacionSiigo(pedido, undefined, prefijoUnico?.id);
      }
    });
  }

  /**
   * Ejecuta la facturación electrónica
   * Utiliza el endpoint genérico que maneja automáticamente:
   * 1. Obtención del pedido completo
   * 2. Verificación/creación del cliente en el proveedor contable
   * 3. Transformación del pedido a factura
   * 4. Actualización del pedido con datos de facturación
   *
   * @param pedido Pedido a facturar
   * @param prefijoId ID numérico del prefijo a usar (override del rol)
   * @param paymentTypeId ID de la forma de pago en SIIGO (D-042)
   * @param dueDate Fecha de vencimiento de crédito en formato yyyy-MM-dd (D-042)
   */
  private ejecutarFacturacionSiigo(pedido: Pedido, documentTypeId?: number, prefijoId?: number, paymentTypeId?: number, dueDate?: string, extras?: { observaciones?: string; retenciones?: number[]; sellerId?: number; costCenterId?: number; iva?: { [pct: string]: number }; porLinea?: { [renglon: string]: { retefuente?: number | null; iva?: number } }; sucursalSiigo?: number }): void {
    const providerDisplayName = this.getAccountingProviderDisplayName();
    const nroPedido = pedido.nroPedido || pedido.referencia || pedido._id;

    // Marcar inmediatamente para evitar doble facturación
    (pedido as any)._facturando = true;

    // Toast inmediato — no bloquea la UI
    this.toastrService.info(
      `Generando factura para ${nroPedido}. Te avisaremos cuando termine.`,
      `${providerDisplayName}`,
      { timeOut: 5000 }
    );

    // Preparar opciones con el tipo de documento, prefijo, forma de pago y vencimiento
    const options: any = {};
    if (documentTypeId) options.documentTypeId = documentTypeId;
    if (prefijoId) options.prefijoId = prefijoId;
    if (paymentTypeId) options.paymentTypeId = paymentTypeId; // D-042: forma de pago SIIGO
    if (dueDate) options.dueDate = dueDate; // D-042: vencimiento de crédito (yyyy-MM-dd)
    if (extras?.observaciones) options.observaciones = extras.observaciones; // ticket 1054
    if (extras?.retenciones?.length) options.retenciones = extras.retenciones; // ticket 1054
    if (extras?.sellerId) options.sellerId = extras.sellerId; // ticket 1052
    if (extras?.costCenterId) options.costCenterId = extras.costCenterId; // ticket 1052
    if (extras?.iva) options.iva = extras.iva; // ticket 1241
    if (extras?.porLinea) options.porLinea = extras.porLinea; // ticket 1417
    if (extras?.sucursalSiigo !== undefined) options.sucursalSiigo = extras.sucursalSiigo; // ticket 1683
    // REFACTURAR: el servidor solo reemplaza si el pedido sigue con esta factura.
    const reemplazo = this.facturaReemplazo?.pedidoId === pedido._id ? this.facturaReemplazo : null;
    if (reemplazo) options.reemplazarFactura = reemplazo.invoiceId;
    this.facturaReemplazo = null;

    // Usar endpoint async para no bloquear (responde 202 inmediato)
    const provider = this.proveedorDe(pedido);
    const invoiceCall = this.integrationsService.createAccountingInvoiceAsync(provider, pedido._id, options);

    invoiceCall.subscribe({
      next: (response: any) => {
        if (response.success) {
          // El 202 solo confirma que se recibio — la factura se procesa en background
          // NO marcar como completada todavia
          this.toastrService.info(
            `Facturando pedido ${nroPedido} en segundo plano. Refresca en unos minutos.`,
            `${providerDisplayName}`,
            { timeOut: 8000 }
          );
        } else {
          this.toastrService.error(
            response.message || 'No se pudo generar la factura',
            `Error - ${providerDisplayName}`,
            { timeOut: 10000 }
          );
        }
      },
      error: (error) => {
        console.error('Error al facturar pedido:', error);
        const errorMessage = error.error?.message || error.message || 'Error desconocido';

        // Limpiar flag para permitir reintento
        (pedido as any)._facturando = false;

        this.toastrService.error(
          `${nroPedido}: ${errorMessage}`,
          `Error - ${providerDisplayName}`,
          { timeOut: 15000 }
        );
      }
    });
  }

  /**
   * Ticket 1145: el pedido tiene una factura electrónica que se puede liberar (ya anulada
   * con nota crédito). Mismos roles que el backend (INVOICE_RELEASE_ROLES); allá se vuelve a validar.
   */
  puedeLiberarFactura(pedido: Pedido): boolean {
    if (this.isFromProduction || !(pedido as any)?.facturacionElectronica?.invoiceId) return false;
    const rol = String(this.UserLogged?.rol || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    return /(^|[^a-z0-9])administrador([^a-z0-9]|$)/.test(rol) || rol === 'tesorero' || rol === 'tesoreria';
  }

  /**
   * Ticket 1145: quita del pedido una factura que ya se anuló con nota crédito, para
   * corregir los datos de facturación y volver a facturar. Katuq no anula nada en el
   * sistema contable; la factura queda en el historial del pedido.
   */
  /**
   * D-802: «Pago por devolver» (pedido pagado por pasarela y cancelado) o «Devuelto». null si no
   * aplica o la bandera `paymentRefundTracking` está apagada. Regla espejo del servidor.
   */
  devolucionDe(pedido: any): DevolucionPagoVista | null {
    if (!pedido || !this.devolucionPago.activa) return null;
    return devolucionPagoDe(pedido, this.devolucionPago.desdeActual);
  }

  /** Texto de ayuda de la etiqueta de devolución. */
  tituloDevolucion(dev: DevolucionPagoVista | null): string {
    if (!dev) return '';
    const valor = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(dev.valor) || 0);
    if (dev.estado === 'devuelto') {
      return `Devuelto ${valor} por ${dev.pasarela || 'la pasarela'} · referencia ${dev.referencia || ''} · ${dev.fechaDevolucion || ''} · marcado por ${dev.marcadoPor || ''}`;
    }
    return `El cliente pagó ${valor} con ${dev.pasarela || 'una pasarela'} (transacción ${dev.transaccion || 'sin número'}) y el pedido se canceló. Devuélvelo desde el panel de ${dev.pasarela || 'la pasarela'} y márcalo aquí.`;
  }

  /** Administrador y Tesorería, con el pedido por devolver (el servidor vuelve a validar). */
  puedeMarcarDevuelto(pedido: any): boolean {
    if (this.isFromProduction) return false;
    const dev = this.devolucionDe(pedido);
    return !!dev && dev.estado === 'por_devolver' && puedeMarcarDevolucion(this.UserLogged?.rol);
  }

  /** D-804: «Avisos de pago» del pedido (Administración, Tesorería y soporte; bandera paymentRefundTracking). */
  puedeVerAvisosPago(): boolean {
    return !this.isFromProduction && this.devolucionPago.activa && puedeMarcarDevolucion(this.UserLogged?.rol);
  }

  verAvisosPago(pedido: any): void {
    if (!pedido?._id || !this.puedeVerAvisosPago()) return;
    abrirAvisosPago(this.devolucionPago, pedido);
  }

  /**
   * Ticket 1455: «Historial de pagos» del pedido (quién subió cada pago, quién lo aprobó o rechazó y por qué, y qué
   * cambió después). Con la bandera `motivoRechazoPago` y solo para los roles de Tesorería, espejo de `TREASURY_ROLES`
   * del servidor, que vuelve a exigirlos (`GET /v1/treasury/orders/:orderId/payments-audit`).
   */
  puedeVerHistorialPagos(): boolean {
    if (this.isFromProduction || !this.companyFeatures.isEnabled("motivoRechazoPago")) return false;
    const rol = this.UserLogged?.rol;
    return ["tesorero", "tesoreria"].includes(normalizarRol(rol)) || esFamiliaAdministrador(rol);
  }

  verHistorialPagos(pedido: any): void {
    if (!pedido?._id || !this.puedeVerHistorialPagos()) return;
    abrirHistorialPago(this.modalService, { orderId: String(pedido._id) });
  }

  /**
   * Ticket 1385: «Recordatorios de cobro» del pedido (cuándo y por qué canal se le recordó el pago al cliente). Con la bandera
   * `recordatoriosCobro` y los roles de Tesorería; el servidor vuelve a exigir ambas cosas.
   */
  puedeVerRecordatoriosCobro(pedido: any): boolean {
    if (this.isFromProduction || !pedido?._id || !this.companyFeatures.isEnabled("recordatoriosCobro")) return false;
    const rol = this.UserLogged?.rol;
    return ["tesorero", "tesoreria"].includes(normalizarRol(rol)) || esFamiliaAdministrador(rol);
  }

  verRecordatoriosCobro(pedido: any): void {
    if (!this.puedeVerRecordatoriosCobro(pedido)) return;
    abrirRecordatoriosPedido(this.modalService, String(pedido._id), String(pedido.nroPedido || ""));
  }

  /** D-807: pedido cobrado con Bold y todavía sin pagar (ni cancelado). */
  puedeNuevoLinkBold(pedido: any): boolean {
    if (this.isFromProduction || !pedido?._id) return false;
    if (pedido.pagoInformation?.provider !== "bold") return false;
    return !["Aprobado", "Pagado", "Cancelado", "Precancelado"].includes(pedido.estadoPago);
  }

  /**
   * D-807: link de Bold para reenviar. El servidor solo crea uno nuevo si el anterior ya no sirve
   * (Bold no deja anular un link: dos vivos = riesgo de doble pago). Si el actual sigue vigente,
   * se ofrece copiarlo para reenviarlo tal cual.
   */
  async linkBold(pedido: any): Promise<void> {
    if (!this.puedeNuevoLinkBold(pedido)) return;
    Swal.fire({ title: "Link de Bold", text: "Revisando con Bold…", didOpen: () => Swal.showLoading(), allowOutsideClick: false });
    try {
      const r = await firstValueFrom(this.devolucionPago.nuevoLinkBold(pedido._id));
      pedido.pagoInformation = { ...(pedido.pagoInformation || {}), linkPago: r.linkPago, linkId: r.linkId, venceEn: r.venceEn, monto: r.monto };
      this.mostrarLinkParaCopiar("Link nuevo de Bold", `El link anterior ya no se podía pagar (venció o su pago se anuló). Este es por ${new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(r.monto)}:`, r.linkPago, r.venceEn);
    } catch (e: any) {
      const codigo = e?.error?.code;
      const mensaje = e?.error?.message || "No pudimos crear el link nuevo.";
      const actual = pedido.pagoInformation?.linkPago;
      if (codigo === "LINK_VIGENTE" && actual) {
        this.mostrarLinkParaCopiar("El link actual sigue sirviendo", mensaje, actual, pedido.pagoInformation?.venceEn);
      } else {
        Swal.fire({ icon: "warning", title: "Link de Bold", text: mensaje, confirmButtonColor: "#5F3FE0" });
      }
    }
  }

  private mostrarLinkParaCopiar(titulo: string, texto: string, link: string, venceEn?: string): void {
    const esc = (t: string) => String(t || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
    const vence = venceEn ? new Date(venceEn).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }) : "";
    Swal.fire({
      title: titulo,
      icon: "info",
      html: `<p>${esc(texto)}</p><input class="swal2-input" readonly value="${esc(link)}" style="font-size:14px">` +
        (vence ? `<p style="font-size:13px;color:#6b6880">Vence el ${esc(vence)}</p>` : ""),
      showCancelButton: true,
      confirmButtonText: "Copiar link",
      cancelButtonText: "Cerrar",
      confirmButtonColor: "#5F3FE0",
      preConfirm: () => navigator.clipboard?.writeText(link).then(() => true, () => false) ?? false,
    }).then((r) => {
      if (!r.isConfirmed) return;
      if (r.value) this.toastrService.success("Link de Bold copiado. Ya lo puedes pegar en WhatsApp o en un correo.");
      else this.toastrService.info("No se pudo copiar solo: selecciona el link y cópialo a mano.");
    });
  }

  /** D-802: registra que el pago de pasarela ya se devolvió, con la referencia de la pasarela. */
  async marcarPagoDevuelto(pedido: any): Promise<void> {
    const dev = this.devolucionDe(pedido);
    if (!pedido || !dev || dev.estado !== 'por_devolver') return;
    const registro = await abrirMarcarDevuelto(this.devolucionPago, {
      id: pedido._id, nroPedido: pedido.nroPedido, valor: dev.valor, pasarela: dev.pasarela, transaccion: dev.transaccion,
    });
    if (!registro) return;
    pedido.devolucionPago = registro;
    // D-814: baja el número del botón y, con el filtro puesto, el pedido sale de la lista.
    this.cargarPagosPorDevolver();
    if (this.soloPagoPorDevolver) this.refrescarDatos(true);
    this.changeDetectorRef.detectChanges();
  }

  liberarFactura(pedido: Pedido): void {
    const fiscal = (pedido as any)?.facturacionElectronica || {};
    const numero = escaparHtml(fiscal.invoiceNumber || pedido.nroFactura || '');
    const esDian = fiscal.provider === 'dian';
    const notaTotalDian = esDian
      ? (Array.isArray(fiscal.notes) ? fiscal.notes : []).find((n: any) => n && n.type === 'credit' && !n.adjustment)
      : null;
    if (esDian && !notaTotalDian) {
      Swal.fire({
        title: 'Primero la nota crédito',
        html: `Para liberar la factura <strong>${numero}</strong> primero anúlala con <strong>Nota crédito</strong> (anulación total DIAN) desde este pedido.`,
        icon: 'info',
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    const sistema = escaparHtml(esDian ? 'la DIAN' : this.getAccountingProviderDisplayName());

    Swal.fire({
      title: `Liberar la factura ${numero}`,
      html: `
        <p style="text-align:left">Úsalo solo si la factura <strong>${numero}</strong> ya está anulada con una nota crédito en ${sistema}.
        Katuq no anula nada en ${sistema}: solo quita la factura de este pedido para que puedas corregir
        "Facturación" y volver a facturar.</p>
        <p style="text-align:left" class="text-muted mb-0">La factura anulada queda en el historial del pedido.</p>
        ${esDian ? `<p style="text-align:left" class="mt-2">Nota crédito DIAN: <strong>${escaparHtml(notaTotalDian.number || notaTotalDian.cude)}</strong></p>` : ''}
      `,
      icon: 'warning',
      ...(esDian ? {} : {
        input: 'text' as const,
        inputLabel: 'Número de la nota crédito',
        inputPlaceholder: 'Ej.: NC-1234',
        inputAttributes: { maxlength: '60', autocomplete: 'off' },
        inputValidator: (valor: string) => ((valor || '').trim() ? null : 'Escribe el número de la nota crédito.'),
      }),
      showCancelButton: true,
      confirmButtonColor: '#5F3FE0',
      confirmButtonText: 'Liberar factura',
      cancelButtonText: 'Cancelar',
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      preConfirm: (valor: string) =>
        firstValueFrom(this.integrationsService.releaseOrderInvoice(pedido._id, esDian ? null : (valor || '').trim()))
          .catch((error) => {
            Swal.showValidationMessage(error?.error?.message || 'No se pudo liberar la factura.');
            return null;
          }),
    }).then((result) => {
      const data = result.isConfirmed ? (result.value as any)?.data : null;
      if (!data) return;
      // Mismo cambio que hizo el servidor, para que se habiliten "Facturación" y "Facturar".
      const p: any = pedido;
      delete p.nroFactura;
      delete p.pdfUrlInvoice;
      delete p.facturacionElectronica;
      delete p.facturacionEnProceso;
      delete p._facturando;
      p.facturasAnuladas = [...(Array.isArray(p.facturasAnuladas) ? p.facturasAnuladas : []), data.registro];
      if (data.date_upd) p.date_upd = data.date_upd;
      this.changeDetectorRef.detectChanges();
      Swal.fire({
        title: 'Factura liberada',
        html: `La factura <strong>${numero}</strong> ya no está en el pedido.<br>
          Ahora corrige <strong>Facturación</strong> con los datos del cliente y usa <strong>Facturar</strong>.`,
        icon: 'success',
        confirmButtonColor: '#5F3FE0',
      });
    });
  }

  /**
   * "Envía de nuevo la confirmación del pedido": vuelve a mandar al cliente el correo
   * "Tu pedido #… – Confirmado" con los datos actuales (productos, totales, entrega).
   * Solo correo; el servidor no deja reenviar el mismo pedido dos veces en 2 minutos.
   */
  reenviarConfirmacionPedido(pedido: Pedido): void {
    const correo = String(pedido?.cliente?.correo_electronico_comprador || '').trim();
    const nro = escaparHtml(pedido?.nroPedido || '');
    if (!correo) {
      Swal.fire({
        title: 'El cliente no tiene correo',
        html: `El pedido <strong>${nro}</strong> no tiene correo del cliente. Agrégalo en <strong>Editar cliente</strong> y vuelve a intentar.`,
        icon: 'info',
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    Swal.fire({
      title: 'Enviar de nuevo la confirmación',
      html: `
        <p style="text-align:left">Se enviará al cliente el correo de confirmación del pedido <strong>${nro}</strong>
        con los datos actuales: productos, totales, dirección y fecha de entrega.</p>
        <p style="text-align:left" class="mb-0">Llegará a: <strong>${escaparHtml(correo)}</strong></p>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#5F3FE0',
      confirmButtonText: 'Enviar',
      cancelButtonText: 'Cancelar',
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      preConfirm: () =>
        firstValueFrom(this.ventasService.reenviarConfirmacionPedido(pedido._id))
          .catch((error) => {
            Swal.showValidationMessage(error?.error?.message || 'No se pudo enviar la confirmación.');
            return null;
          }),
    }).then((result) => {
      const data = result.isConfirmed ? (result.value as any)?.data : null;
      if (!data) return;
      (pedido as any).confirmacionReenviada = { en: data.en, a: data.correo };
      this.toastrService.success(`Confirmación enviada a ${data.correo}`, `Pedido ${pedido.nroPedido || ''}`);
    });
  }

  esFacturaDian(pedido: Pedido): boolean {
    const fiscal = (pedido as any)?.facturacionElectronica;
    return !!pedido?.nroFactura && fiscal?.provider === 'dian' && !!(fiscal?.cufe || fiscal?.invoiceId);
  }

  consultarEstadoDian(pedido: Pedido): void {
    const fiscal = (pedido as any)?.facturacionElectronica || {};
    const trackId = fiscal.cufe || fiscal.invoiceId;
    if (!trackId) return;

    Swal.fire({ title: 'Consultando DIAN...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    this.integrationsService.getDianDocumentStatus(trackId).subscribe({
      next: (response: any) => {
        const data = response?.data || response;
        const accepted = data?.isValid === true;
        const messages = data?.errorMessages || data?.statusMessages || [];
        Swal.fire({
          icon: accepted ? 'success' : 'info',
          title: accepted ? 'Documento aceptado por la DIAN' : 'Estado recibido de la DIAN',
          html: `<p><strong>${pedido.nroFactura}</strong></p><p>${messages.length ? messages.join('<br>') : (data?.statusDescription || 'Consulta completada.')}</p>`,
        });
      },
      error: (error) => Swal.fire({
        icon: 'error', title: 'No se pudo consultar la DIAN',
        text: error?.error?.message || error?.message || 'Error desconocido'
      })
    });
  }

  descargarArtefactoDian(pedido: Pedido, kind: 'xml' | 'pdf' | 'applicationResponse' | 'attachedDocument'): void {
    const number = pedido?.nroFactura || (pedido as any)?.facturacionElectronica?.invoiceNumber;
    if (!number) return;
    this.integrationsService.downloadDianArtifact(number, kind).subscribe({
      next: (blob: Blob) => {
        const extension = kind === 'pdf' ? 'pdf' : 'xml';
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${number}-${kind}.${extension}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (error) => Swal.fire({
        icon: 'error', title: 'No se pudo descargar el documento',
        text: error?.error?.message || error?.message || 'El artefacto no está disponible.'
      })
    });
  }

  crearNotaCreditoDian(pedido: Pedido): void {
    const fiscal = (pedido as any)?.facturacionElectronica || {};
    const existingCredit = Array.isArray(fiscal.notes) && fiscal.notes.some((note: any) => note?.type === 'credit');
    if (existingCredit) {
      Swal.fire({ icon: 'warning', title: 'Ya existe una nota crédito', text: 'Revise las notas del documento antes de emitir otra corrección.' });
      return;
    }
    const orderId = (pedido as any)?._id || (pedido as any)?.cd || (pedido as any)?.id;
    const issueDate = fiscal.issueDate || (fiscal.createdAt ? String(fiscal.createdAt).slice(0, 10) : '');
    const reference = { number: pedido.nroFactura, cufe: fiscal.cufe || fiscal.invoiceId, issueDate };
    if (!orderId || !reference.number || !reference.cufe || !reference.issueDate) {
      Swal.fire({ icon: 'error', title: 'Faltan datos fiscales', text: 'El pedido no tiene ID, CUFE, número o fecha de la factura de origen.' });
      return;
    }

    Swal.fire({
      icon: 'warning',
      title: '¿Anular totalmente la factura?',
      html: `Se emitirá una <strong>nota crédito electrónica por el total</strong> de ${reference.number}. Esta operación fiscal no se puede deshacer.`,
      showCancelButton: true,
      confirmButtonText: 'Emitir nota crédito',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d33'
    }).then((confirmation) => {
      if (!confirmation.isConfirmed) return;
      Swal.fire({ title: 'Enviando nota a la DIAN...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      this.integrationsService.createDianNote('credit', {
        orderId,
        reference,
        correction: { code: '2', description: 'Anulación de factura electrónica' }
      }).subscribe({
        next: (response: any) => {
          const note = response?.data || response;
          fiscal.notes = [...(fiscal.notes || []), { type: 'credit', number: note.number, cude: note.cude, artifactsAvailable: !!note.artifacts }];
          Swal.fire({ icon: 'success', title: 'Nota crédito aceptada', text: `${note.number} fue transmitida y aceptada por la DIAN.` });
        },
        error: (error) => Swal.fire({
          icon: 'error', title: 'La nota no pudo completarse',
          text: error?.error?.message || error?.message || 'Error desconocido'
        })
      });
    });
  }

  crearAjusteDian(pedido: Pedido): void {
    if (!this.esFacturaDian(pedido)) return;
    Swal.fire({
      title: 'Tipo de ajuste DIAN',
      input: 'select',
      inputOptions: {
        credit: 'Nota crédito — disminuye el valor de la factura',
        debit: 'Nota débito — aumenta el valor de la factura'
      },
      inputPlaceholder: 'Seleccione el tipo de nota',
      showCancelButton: true,
      confirmButtonText: 'Continuar',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => value ? null : 'Seleccione el tipo de nota'
    }).then((typeResult) => {
      if (!typeResult.isConfirmed || !typeResult.value) return;
      this.abrirFormularioAjusteDian(pedido, typeResult.value as 'credit' | 'debit');
    });
  }

  private abrirFormularioAjusteDian(pedido: Pedido, noteType: 'credit' | 'debit'): void {
    const fiscal = (pedido as any)?.facturacionElectronica || {};
    const orderId = (pedido as any)?._id || (pedido as any)?.cd || (pedido as any)?.id;
    const issueDate = fiscal.issueDate || (fiscal.createdAt ? String(fiscal.createdAt).slice(0, 10) : '');
    const reference = { number: pedido.nroFactura, cufe: fiscal.cufe || fiscal.invoiceId, issueDate };
    if (!orderId || !reference.number || !reference.cufe || !reference.issueDate) {
      Swal.fire({ icon: 'error', title: 'Faltan datos fiscales', text: 'No se puede identificar completamente la factura de origen.' });
      return;
    }

    const causes = noteType === 'credit'
      ? [
          ['1', 'Devolución parcial de bienes o servicios'],
          ['2', 'Anulación de factura electrónica'],
          ['3', 'Rebaja o descuento parcial o total'],
          ['4', 'Ajuste de precio'],
          ['5', 'Otros']
        ]
      : [
          ['1', 'Intereses'],
          ['2', 'Gastos por cobrar'],
          ['3', 'Cambio del valor'],
          ['4', 'Otros']
        ];
    const options = causes.map(([code, label]) => `<option value="${code}">${code} — ${label}</option>`).join('');

    Swal.fire({
      title: noteType === 'credit' ? 'Nueva nota crédito' : 'Nueva nota débito',
      html: `
        <div class="text-start">
          <label for="dian-note-cause"><strong>Causal DIAN</strong></label>
          <select id="dian-note-cause" class="swal2-select" style="width:100%;margin:8px 0 14px">${options}</select>
          <label for="dian-note-description"><strong>Detalle del ajuste</strong></label>
          <input id="dian-note-description" class="swal2-input" style="width:100%;margin:8px 0 14px" placeholder="Explique el motivo fiscal">
          <label for="dian-note-base"><strong>Valor antes de IVA</strong></label>
          <input id="dian-note-base" type="number" min="0.01" step="0.01" class="swal2-input" style="width:100%;margin:8px 0 14px" placeholder="0.00">
          <label for="dian-note-tax"><strong>Tarifa IVA</strong></label>
          <select id="dian-note-tax" class="swal2-select" style="width:100%;margin:8px 0"><option value="0">0%</option><option value="5">5%</option><option value="19">19%</option></select>
        </div>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Transmitir a la DIAN',
      cancelButtonText: 'Cancelar',
      preConfirm: () => {
        const popup = Swal.getPopup();
        const code = (popup?.querySelector('#dian-note-cause') as HTMLSelectElement)?.value;
        const description = (popup?.querySelector('#dian-note-description') as HTMLInputElement)?.value.trim();
        const baseAmount = Number((popup?.querySelector('#dian-note-base') as HTMLInputElement)?.value);
        const taxRate = Number((popup?.querySelector('#dian-note-tax') as HTMLSelectElement)?.value);
        if (!description) return Swal.showValidationMessage('Escriba el motivo fiscal del ajuste');
        if (!Number.isFinite(baseAmount) || baseAmount <= 0) return Swal.showValidationMessage('Ingrese un valor mayor que cero');
        return { code, description, baseAmount, taxRate };
      }
    }).then((formResult) => {
      if (!formResult.isConfirmed || !formResult.value) return;
      const value = formResult.value as { code: string; description: string; baseAmount: number; taxRate: number };
      Swal.fire({ title: 'Transmitiendo a la DIAN...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      this.integrationsService.createDianNote(noteType, {
        orderId,
        reference,
        correction: { code: value.code, description: value.description },
        adjustment: { description: value.description, baseAmount: value.baseAmount, taxRate: value.taxRate }
      }).subscribe({
        next: (response: any) => {
          const note = response?.data || response;
          fiscal.notes = [...(fiscal.notes || []), {
            type: noteType, number: note.number, cude: note.cude,
            amount: note.amount, correction: { code: value.code, description: value.description },
            adjustment: { baseAmount: value.baseAmount, taxRate: value.taxRate }, artifactsAvailable: !!note.artifacts
          }];
          Swal.fire({ icon: 'success', title: 'Nota aceptada por la DIAN', text: `${note.number} fue emitida correctamente.` });
        },
        error: (error) => Swal.fire({
          icon: 'error', title: 'La DIAN no aceptó el ajuste',
          text: error?.error?.message || error?.message || 'Error desconocido'
        })
      });
    });
  }

  /**
   * Verifica si se pueden agregar productos al pedido
   * Solo se pueden agregar si NO está congelado
   * @param order Pedido a verificar
   * @returns true si se pueden agregar productos
   */
  canAddProducts(order: Pedido): boolean {
    return !this.isPedidoCongelado(order);
  }

  /**
   * Verifica si se pueden editar observaciones de personalización
   * Solo se pueden editar si NO está en GRUPO 1
   * @param order Pedido a verificar
   * @returns true si se pueden editar observaciones
   */
  canEditCustomizationObservations(order: Pedido): boolean {
    return !this.isPedidoGrupo1(order);
  }

  /**
   * Verifica si se pueden editar preferencias de producto
   * Solo se pueden editar si NO está en GRUPO 1
   * @param order Pedido a verificar
   * @returns true si se pueden editar preferencias
   */
  canEditProductPreferences(order: Pedido): boolean {
    return !this.isPedidoGrupo1(order);
  }

  /**
   * Verifica si se pueden editar adiciones del producto
   * Solo se pueden editar si NO está en GRUPO 1
   * @param order Pedido a verificar
   * @returns true si se pueden editar adiciones
   */
  canEditProductAdditions(order: Pedido): boolean {
    return !this.isPedidoGrupo1(order);
  }

  /**
   * Verifica si se pueden editar cantidades del producto
   * Solo se pueden editar si NO está en GRUPO 1
   * @param order Pedido a verificar
   * @returns true si se pueden editar cantidades
   */
  canEditProductQuantities(order: Pedido): boolean {
    return !this.isPedidoGrupo1(order);
  }

  /**
   * Verifica si se puede editar la dirección de entrega
   * Solo se puede editar si NO está en GRUPO 2
   * @param order Pedido a verificar
   * @returns true si se puede editar dirección de entrega
   */
  canEditDeliveryAddress(order: Pedido): boolean {
    return !this.isPedidoGrupo2(order);
  }

  /**
   * Verifica si se puede editar la dirección de entrega basado en la forma de entrega
   * @param order Pedido a verificar
   * @returns true si se puede editar (solo si forma de entrega contiene "domicilio")
   */
  canEditDeliveryAddressByDeliveryType(order: Pedido): boolean {
    // Si no hay forma de entrega definida, permitir edición por defecto
    if (!order?.formaEntrega) return true;

    const formaEntregaLower = order.formaEntrega.toLowerCase();

    // Bloquear SOLO si contiene "recoge" (recoge en tienda no necesita dirección)
    if (formaEntregaLower.includes("recoge")) {
      return false;
    }

    // Permitir edición para domicilio y cualquier otra forma de entrega
    return true;
  }

  /**
   * Verifica si se pueden editar datos básicos del pedido (cliente, entrega, facturación)
   * Los datos básicos pueden modificarse incluso en pedidos congelados, excepto dirección en GRUPO 2
   * @param order Pedido a verificar
   * @returns true si se pueden modificar datos básicos
   */
  canModifyBasicData(order: Pedido): boolean {
    // Solo se prohíbe modificar datos básicos si el pedido está en GRUPO 2
    return !this.isPedidoGrupo2(order);
  }

  /**
   * Verifica si se puede editar la facturación
   * Siempre disponible, excepto cuando se haya generado la factura
   * @param order Pedido a verificar
   * @returns true si se puede editar facturación
   */
  canEditBilling(order: Pedido): boolean {
    if (order?.nroFactura || order?.pdfUrlInvoice || (order as any)?._facturando) {
      return false;
    }
    return true;
  }

  /**
   * Verifica si se puede ver el historial de pagos
   * Siempre disponible para ver, pero no para editar cuando se administre desde tesorería
   * @param order Pedido a verificar
   * @returns true si se puede ver historial de pagos
   */
  canViewPaymentHistory(order: Pedido): boolean {
    // TODO: Implementar lógica cuando se tenga el módulo de tesorería
    // Por ahora siempre permite ver
    return true;
  }

  /**
   * Verifica si el usuario tiene rol de administrador
   */
  isAdminUser(): boolean {
    if (!this.UserLogged || !this.UserLogged.rol) {
      return false;
    }
    const rol = this.UserLogged.rol.toLowerCase();
    return rol.includes("admin") || rol.includes("administrador");
  }

  /**
   * Verifica si el usuario puede cambiar el estado del pedido
   * Permitido para: Super Admins (lista hardcodeada) O Administradores (rol)
   */
  canChangeStatus(): boolean {
    return this.canDeleteOrder() || this.isAdminUser();
  }

  /**
   * Verifica si se puede editar el estado de pago
   * Solo administradores pueden modificar estados de pago
   * @param order Pedido a verificar
   * @returns true si se puede editar estado de pago
   */
  canEditPaymentStatus(order: Pedido): boolean {
    return this.canChangeStatus();
  }

  /**
   * Verifica si se puede editar el estado de proceso
   * Solo administradores pueden modificar estados de proceso
   * @param order Pedido a verificar
   * @returns true si se puede editar estado de proceso
   */
  canEditProcessStatus(order: Pedido): boolean {
    if (this.isFromProduction) {
      return this.canProductionChangeProcess(order);
    }
    return this.canChangeStatus();
  }

  /** Permite cambio de proceso en módulo de producción entre 4 estados básicos si no está bloqueado */
  canProductionChangeProcess(order: Pedido): boolean {
    if (!order || !order.estadoProceso) return false;
    const bloqueados = [
      EstadoProcesoFiltros.Empacado,
      EstadoProcesoFiltros.Despachado,
      EstadoProcesoFiltros.Entregado,
      EstadoProcesoFiltros.Cerrado,
    ];
    return !bloqueados.includes(
      order.estadoProceso as unknown as EstadoProcesoFiltros,
    );
  }

  /**
   * Devuelve estados de pago disponibles según permisos
   * - Super Admin/Admin: TODOS los estados
   * - Vendedores: Pendiente, Pospendiente, PreAprobado, Aprobado
   */
  getAvailablePaymentStates(): EstadoPago[] {
    // Ticket 1448: «Crédito» solo se ofrece con la bandera `estadoCredito` encendida (o si el pedido ya está en Crédito).
    return this.estadosDePagoSegunBandera(this.estadosDePagoPorRol());
  }

  private estadosDePagoSegunBandera(estados: EstadoPago[]): EstadoPago[] {
    const credito = this.companyFeatures.isEnabled("estadoCredito");
    const sinCredito = estados.filter((e) => e !== EstadoPago.Credito);
    if (!credito) return this.originalEstadoPago === EstadoPago.Credito ? estados : sinCredito;
    return sinCredito.concat([EstadoPago.Credito]);
  }

  private estadosDePagoPorRol(): EstadoPago[] {
    // Super admins y administradores ven todos los estados.
    // Spec 013 — con tesorería activa, el camino recomendado para cambios manuales
    // de estado es el módulo de Tesorería (/tesoreria → Cambiar estado), que exige
    // motivo y valida la matriz de transiciones EN EL SERVIDOR. Este selector se
    // mantiene para admins por compatibilidad, pero el enforcement real es server-side.
    if (this.canDeleteOrder() || this.isAdminUser()) {
      return this.estadosPago as EstadoPago[];
    }
    // Spec 013 (ajuste D-074, incidente Almara 2026-07-02) — con tesorería
    // activa el vendedor NO puede APROBAR (decisión exclusiva del tesorero,
    // validado también en el servidor), pero conserva PreAprobado: las
    // comerciales lo usan a diario para autorizar entregas (contraentrega /
    // cliente de confianza). El servidor bloquea además cualquier cambio de
    // estado cuando el pedido tiene pagos en verificación.
    if (this.treasuryService.treasuryEnabledCached === true) {
      return [
        EstadoPago.Pendiente,
        EstadoPago.Pospendiente,
        EstadoPago.PreAprobado,
      ];
    }
    // Vendedores ven estados básicos (sin Rechazado, Precancelado, Cancelado)
    return [
      EstadoPago.Pendiente,
      EstadoPago.Pospendiente,
      EstadoPago.PreAprobado,
      EstadoPago.Aprobado
    ];
  }

  /**
   * Verifica si se puede asignar un asesor diferente
   * Solo administradores pueden asignar asesores
   * @param order Pedido a verificar
   * @returns true si se puede asignar asesor
   */
  canAssignSeller(order: Pedido): boolean {
    // Solo administradores pueden asignar asesores
    // Usa includes() para soportar variantes como "ADMINISTRADOR FULL OH"
    if (!this.UserLogged?.rol) return false;
    const rol = this.UserLogged.rol.toLowerCase();
    return rol.includes("admin") || rol.includes("administrador");
  }

  /**
   * Obtiene el número de orden externa de WooCommerce o Shopify
   * @param pedido Pedido a verificar
   * @returns Número de orden con prefijo (ej: "WC-1001") o null
   */
  /**
   * Devuelve TODAS las referencias externas del pedido (Shopify, Osmosis,
   * WooCommerce, etc). Un mismo pedido puede tener varias (ej. Shopify->Cereza
   * tiene SH-XXX y OSM-YYY simultaneamente).
   *
   * Para Osmosis incluye un `tooltip` HTML con estado actual + tracking + ultimo
   * sync (capturado por el flow cereza-orders-status-pull cada 30 min).
   * Para DistriSex, su estado allá o el motivo por el que no recibió el pedido.
   */
  /**
   * Tooltip para el ícono de "pedido requiere atención" que aparece junto
   * al nroPedido cuando el backend setea `requiereAtencionLogistica=true`.
   * El motivo concreto viene en `motivoAtencion`; mapeamos a un mensaje
   * accionable. La nota completa vive en notasPedido.notasFacturacionPagos.
   */
  getAtencionTooltip(pedido: any): string {
    const motivos: Record<string, string> = {
      falta_cedula: '⚠️ Push a Guía Cereza bloqueado: falta cédula del cliente. Capturar el documento y reintentar push manual desde logística.',
      missing_nroPedido: '⚠️ Push externo bloqueado: pedido sin número. Revisar integración.',
      push_cereza_failed: '⚠️ Cereza rechazó el push automático. Ver notas de facturación/pagos para el detalle del error. Reintentar push manual desde logística.',
      woo_productos_no_encontrados: '⚠️ Llegó de WooCommerce con productos que no existen en Katuq. Ver notas de facturación/pagos.',
    };
    const m = pedido?.motivoAtencion;
    // D-641: el motivo de Cereza llega en inglés técnico («Error Fetching http headers»); al
    // usuario se le dice en palabras sencillas y sin el texto crudo.
    if (m === 'icg_sync_failed') {
      return `⚠️ Este pedido no llegó a ICG: ${this.motivoIcgEnPalabras(pedido?.ultimoErrorPush)}\n\n`
        + 'Para que Cereza lo intente otra vez: menú del pedido › «Reenviar a Cereza». '
        + 'El aviso se quita solo cuando el pedido llegue a ICG.';
    }
    const base = motivos[m] || '⚠️ Pedido requiere atención del operador. Ver notas del pedido.';
    // Si hay ultimoErrorPush, anexarlo (acotado para tooltip legible)
    if (pedido?.ultimoErrorPush) {
      const err = String(pedido.ultimoErrorPush).substring(0, 150);
      return `${base}\n\nError: ${err}`;
    }
    return base;
  }

  /** D-641: el motivo que da Cereza cuando no pudo pasar un pedido a ICG, en palabras sencillas. */
  private motivoIcgEnPalabras(error: any): string {
    const e = String(error || '').toLowerCase();
    if (/fetching http headers|could not connect|connect to host|timed? ?out|connection/.test(e)) {
      return 'Guía Cereza no logró comunicarse con ICG.';
    }
    if (/consecutive/.test(e)) {
      return 'ICG no le asignó a Guía Cereza el número del pedido.';
    }
    return 'Guía Cereza no pudo pasarlo.';
  }

  getExternalOrderNumbers(pedido: Pedido): { label: string; platform: string; tooltip?: string; hasNote?: boolean; alerta?: boolean }[] {
    const integ: any = (pedido as any).integrations || (pedido as any).integraciones || {};
    const out: { label: string; platform: string; tooltip?: string; hasNote?: boolean; alerta?: boolean }[] = [];
    if (integ.shopify?.orderNumber) {
      out.push({ label: `SH-${integ.shopify.orderNumber}`, platform: 'Shopify' });
    } else if (integ.shopify?.orderName) {
      out.push({ label: `SH-${integ.shopify.orderName}`, platform: 'Shopify' });
    }
    if (integ.woocommerce?.orderNumber) {
      out.push({ label: `WC-${integ.woocommerce.orderNumber}`, platform: 'WooCommerce' });
    }
    const osmosisId = integ.osmosis?.orderId || integ.osmosis?.osmosisOrderId || integ.osmosis?.id;
    if (osmosisId) {
      const tooltip = this.buildOsmosisTooltip(integ.osmosis);
      out.push({
        label: `OSM-${osmosisId}`,
        platform: 'Osmosis (Cereza)',
        tooltip,
        hasNote: !!(integ.osmosis?.lastNote),
      });
    }
    // DistriSex (D-718): el número del pedido allá con su estado, o el motivo
    // por el que DistriSex no lo recibió.
    const dsx = referenciaDistrisex({ integrations: integ });
    if (dsx) {
      out.push({ label: dsx.label, platform: 'DistriSex', tooltip: dsx.tooltip, alerta: dsx.alerta });
    }
    return out;
  }

  /**
   * Construye tooltip HTML para una referencia OSM-XX que incluye:
   *   - Estado actual en Cereza (mapeado a Katuq)
   *   - Tracking / guia (lastNote) si existe
   *   - Timestamp del ultimo sync
   * Capturado por el flow cereza-orders-status-pull cada 30 min en producción.
   */
  private buildOsmosisTooltip(osmosis: any): string {
    if (!osmosis) return '';
    const parts: string[] = [];
    parts.push(`<strong>Cereza / Guía Cereza</strong>`);
    if (osmosis.status) {
      const labelMap: Record<string, string> = {
        pending: 'Pendiente',
        confirmed: 'Confirmado',
        processing: 'En producción',
        shipped: 'Despachado',
        delivered: 'Entregado',
        cancelled: 'Cancelado',
      };
      const label = labelMap[String(osmosis.status).toLowerCase()] || osmosis.status;
      parts.push(`Estado: <b>${this.escaparHtml(label)}</b>`);
    }
    if (osmosis.lastNote) {
      parts.push(`Tracking: ${this.escaparHtml(osmosis.lastNote)}`);
    }
    if (osmosis.lastStatusSync) {
      try {
        const d = new Date(osmosis.lastStatusSync);
        parts.push(`Último sync: ${d.toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}`);
      } catch (_) { /* skip */ }
    }
    return parts.join('<br>');
  }

  // El tooltip va con [escape]="false": todo dato que venga de Cereza se escapa.
  private escaparHtml(valor: any): string {
    return String(valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Compatibilidad con código que aún espera string|null (un solo numero).
   * Devuelve la primera referencia o null. Para mostrar todas usar
   * getExternalOrderNumbers().
   */
  getExternalOrderNumber(pedido: Pedido): string | null {
    const all = this.getExternalOrderNumbers(pedido);
    return all.length > 0 ? all[0].label : null;
  }

  /**
   * Verifica si el pedido tiene integración externa
   * @param pedido Pedido a verificar
   * @returns true si tiene integración con WooCommerce o Shopify
   */
  hasExternalIntegration(pedido: Pedido): boolean {
    return this.getExternalOrderNumber(pedido) !== null;
  }

  /**
   * Obtiene el nombre de la plataforma de integración
   * @param pedido Pedido a verificar
   * @returns Nombre de la plataforma ("WooCommerce" o "Shopify") o null
   */
  getIntegrationPlatform(pedido: Pedido): string | null {
    const integ: any = (pedido as any).integrations || (pedido as any).integraciones;
    if (!integ) {
      return null;
    }
    if (integ.woocommerce?.orderNumber) {
      return 'WooCommerce';
    }
    if (integ.shopify?.orderNumber) {
      return 'Shopify';
    }
    if (integ.osmosis?.orderId || integ.osmosis?.osmosisOrderId || integ.osmosis?.id) {
      return 'Osmosis (Cereza)';
    }
    return null;
  }

  confirmDeleteOrder(order: any) {
    // D-547 5.1: Swal con el número del pedido en lugar de confirm(). El botón de eliminar
    // queda deshabilitado hasta que el texto recortado sea igual a nroPedido, e
    // inputValidator rechaza cualquier otro texto (Enter sin coincidencia no elimina).
    const esperado = String(order?.nroPedido ?? '').trim();
    Swal.fire({
      title: 'Eliminar pedido',
      text: `Para confirmar, escribe el número del pedido (${esperado}). Se borra para siempre.`,
      icon: 'warning',
      input: 'text',
      inputPlaceholder: esperado,
      inputAttributes: { autocomplete: 'off', 'aria-label': 'Número del pedido' },
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#D64545',
      focusCancel: false,
      didOpen: () => {
        const confirmar = Swal.getConfirmButton();
        const campo = Swal.getInput();
        if (confirmar) { confirmar.disabled = true; }
        campo?.addEventListener('input', () => {
          if (confirmar) { confirmar.disabled = !esperado || campo.value.trim() !== esperado; }
        });
      },
      inputValidator: (valor: string) =>
        esperado && (valor || '').trim() === esperado
          ? null
          : 'El número no coincide con el del pedido',
    }).then((resultado) => {
      if (resultado.isConfirmed) {
        this.deleteOrder(order);
      }
    });
  }
  ESTADOPAGO: any[];
  cargando = true;

  ESTADOPEDIDO = [
    { id: 1, nombre: "Pendiente" },
    { id: 3, nombre: "Anulado" },
    { id: 4, nombre: "Devuelto" },
  ];
  representatives: { name: string; image: string }[];
  configuracionCarritoSeleccionado: Carrito;
  indiceProductoSeleccionado: number;
  fechaInicial: string;
  fechaFinal: string;

  // Propiedades para el código de descuento
  codigoDescuentoIngresado: string = "";
  validandoDescuento: boolean = false;
  errorCodigoDescuento: string = "";
  descuentoAplicado: any = null;
  pedidoSeleccionadoDescuento: Pedido;

  // Propiedades para editar/eliminar descuento
  pedidoDescuentoEditando: Pedido | null = null;
  nuevoPorcentajeDescuento: number = 0;
  previewTotales: any = null;
  guardandoDescuento: boolean = false;
  // Date objects for p-calendar components
  fechaInicialDate: Date | null;
  fechaFinalDate: Date | null;
  estadosProcesos: EstadoProcesoFiltros[];
  validaciones: { value: boolean; nombre: string }[];
  numberProduct: string;
  filteredOrderNumbers: any;
  ordenes: any;
  ordersByName: any;
  searchQuery: string = "";
  /**
   * Ticket 1075: mientras se ubica la fecha del pedido pedido por enlace
   * (?buscar=DAD-013699 sin fecha), no se carga la lista: la búsqueda en 2 años
   * no alcanzaba a responder y la pantalla quedaba en 0.
   */
  private ubicandoPedidoBuscado = false;
  showSuggestions: boolean = false;
  UserLogged: UserLogged;
  allBillingZone: any;
  selectedOrder: any;
  modalVisible = false;

  // ====== Rediseño 1b: vista split (lista + panel de detalle) ======
  // Solo presentación. 'split' = lista + panel (diseño nuevo); 'tabla' = tabla original (fallback).
  modoVista: "split" | "tabla" = "split";
  /** Ticket 1531: en celular los filtros nacen plegados detrás del botón «Filtros». */
  filtrosMovilAbiertos = false;
  pedidoDetalle: any = null;
  private readonly avatarPalette = [
    "#7C5CFF", "#1E6FD9", "#1E874B", "#E8820C",
    "#9C27B0", "#0EA5A0", "#D64545", "#5A6B78",
  ];

  // Propiedades para modal de detalle entrega
  detalleEntregaVisible = false;
  pedidoEntregaData: PedidoEntrega | null = null;

  // Configuración de columnas - IMPORTANTE: 'detalles' debe estar siempre primero
  displayedColumns: ColumnDefinition[] = [
    { field: "detalles", header: "Detalles", visible: true, type: "actions" },
    {
      field: "nroPedido",
      header: "# Pedido",
      visible: true,
      type: "text",
      filterable: true,
    },
    // Columna para mostrar número de factura electrónica con enlace
    {
      field: "nroFactura",
      header: "Factura",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "fechaEntrega",
      header: "Fecha entrega",
      visible: true,
      type: "date",
      filterable: true,
    },
    { field: "opciones", header: "Opciones", visible: true, type: "actions" },
    {
      field: "estadoPago",
      header: "Estado de Pago",
      visible: true,
      type: "status",
      filterable: true,
    },
    {
      field: "estadoProceso",
      header: "Estado de Proceso",
      visible: true,
      type: "status",
      filterable: true,
    },
    {
      field: "validacion",
      header: "Validación",
      visible: true,
      type: "boolean",
      filterable: true,
    },
    {
      field: "cliente",
      header: "Cliente",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "valorBruto",
      header: "Valor Bruto",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "descuento",
      header: "Descuento",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "domicilio",
      header: "Domicilio",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "subtotal",
      header: "Subtotal",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "iva",
      header: "IVA",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "total",
      header: "Total",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "anticipo",
      header: "Anticipo",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "faltaPorPagar",
      header: "Falta por Pagar",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "fechaCreacion",
      header: "Fecha de compra",
      visible: true,
      type: "date",
      filterable: true,
    },
    {
      field: "ciudad",
      header: "Ciudad",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "referencia",
      header: "Referencia",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "zonaCobro",
      header: "Zona de Entrega",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "formaEntrega",
      header: "Forma de Entrega",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "horarioEntrega",
      header: "Horario de Entrega",
      visible: true,
      type: "text",
      filterable: true,
    },
    // Nueva columna para mostrar el canal de procedencia del pedido
    {
      field: "channel",
      header: "Canal",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "vendedor",
      header: "Vendedor",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "ultimaImpresion",
      header: "Última impresión",
      visible: true,
      type: "date",
      filterable: false,
    },
    {
      field: "despachador",
      header: "Despachador",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "transportador",
      header: "Transportador",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "fechaYHorarioDespachado",
      header: "Fecha y Horario de Despachado",
      visible: false,
      type: "date",
      filterable: true,
    },
  ];

  selectedColumns: ColumnDefinition[] = [];
  /** Set de campos visibles para O(1) en isColumnVisible() */
  private visibleColumnsSet: Set<string> = new Set();

  // Configuración de columnas específica para producción
  displayedColumnsProduccion: ColumnDefinition[] = [
    {
      field: "producto",
      header: "Producto",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "referencia",
      header: "Referencia",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "ultimaImpresion",
      header: "Última impresión",
      visible: true,
      type: "date",
      filterable: false,
    },
    {
      field: "revisadoParaProduccion",
      header: "Revisado",
      visible: true,
      type: "date",
      filterable: true,
    },
    {
      field: "nroPedido",
      header: "# Pedido",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "cantidad",
      header: "Cantidad",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "cliente",
      header: "Cliente",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "estadoPago",
      header: "Estado de Pago",
      visible: true,
      type: "status",
      filterable: true,
    },
    {
      field: "estadoProceso",
      header: "Estado de Proceso",
      visible: true,
      type: "status",
      filterable: true,
    },
    {
      field: "validacion",
      header: "Validación",
      visible: true,
      type: "status",
      filterable: true,
    },
    {
      field: "totalPedidoSinDescuento",
      header: "Valor Bruto",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "totalDescuento",
      header: "Descuento",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "totalEnvio",
      header: "Domicilio",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "subtotal",
      header: "Subtotal",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "totalImpuesto",
      header: "IVA",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "totalPedididoConDescuento",
      header: "Total",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "anticipo",
      header: "Anticipo",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "faltaPorPagar",
      header: "Falta por Pagar",
      visible: true,
      type: "currency",
      filterable: true,
    },
    {
      field: "fechaEntrega",
      header: "Fecha Entrega",
      visible: true,
      type: "date",
      filterable: true,
    },
    {
      field: "fechaCreacion",
      header: "Fecha de compra",
      visible: true,
      type: "date",
      filterable: true,
    },
    {
      field: "ciudad",
      header: "Ciudad",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "zonaCobro",
      header: "Zona de Entrega",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "formaEntrega",
      header: "Forma de Entrega",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "horarioEntrega",
      header: "Horario de Entrega",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "channel",
      header: "Canal",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "vendedor",
      header: "Vendedor",
      visible: true,
      type: "text",
      filterable: true,
    },
    {
      field: "despachador",
      header: "Despachador",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "transportador",
      header: "Transportador",
      visible: false,
      type: "text",
      filterable: true,
    },
    {
      field: "fechaYHorarioDespachado",
      header: "Fecha y Horario de Despachado",
      visible: false,
      type: "date",
      filterable: true,
    },
  ];
  selectedColumnsProduccion: ColumnDefinition[] = [];

  showColumnConfig: boolean = false;
  showFilters: boolean = false;
  showAdvancedFilters: boolean = false;
  nroPedido: any;

  // Filtros rápidos
  quickFilters = {
    estadoPago: "all",
    estadoProceso: "all",
  };

  /**
   * D-814: filtro «Pago por devolver». Muestra solo los pedidos cancelados con un pago de pasarela
   * por devolver (la misma regla del tablero de Tesorería), sin importar fechas ni otros filtros.
   * Solo con la bandera y para quien puede marcar «Devuelto»: para otro rol el servidor devolvería
   * la lista vacía.
   */
  soloPagoPorDevolver = false;
  pagosPorDevolverCantidad = 0;

  get puedeFiltrarDevoluciones(): boolean {
    return !this.isFromProduction && this.devolucionPago.activa && puedeMarcarDevolucion(this.UserLogged?.rol);
  }

  alternarPagoPorDevolver(): void {
    this.soloPagoPorDevolver = !this.soloPagoPorDevolver;
    this.currentPage = 1;
    this.refrescarDatos(true);
    this.cargarPagosPorDevolver();
  }

  private cargarPagosPorDevolver(): void {
    if (!this.puedeFiltrarDevoluciones) {
      this.pagosPorDevolverCantidad = 0;
      return;
    }
    this.devolucionPago.listar({ estado: 'por_devolver' }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (t) => {
        this.pagosPorDevolverCantidad = Number(t?.resumen?.porDevolver?.cantidad) || 0;
        this.changeDetectorRef.markForCheck();
      },
      error: () => {},
    });
  }

  // Nuevas propiedades para el diseño minimalista
  selectedDatePreset: string = "";
  datePresets = [
    { label: "Hoy", value: "today" },
    { label: "Esta semana", value: "week" },
    { label: "Este mes", value: "month" },
    { label: "Semana pasada", value: "lastWeek" },
    { label: "Mes pasado", value: "lastMonth" },
  ];

  // Spanish locale configuration for p-calendar
  es: any = {
    firstDayOfWeek: 1,
    dayNames: [
      "domingo",
      "lunes",
      "martes",
      "miércoles",
      "jueves",
      "viernes",
      "sábado",
    ],
    dayNamesShort: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"],
    dayNamesMin: ["D", "L", "M", "X", "J", "V", "S"],
    monthNames: [
      "enero",
      "febrero",
      "marzo",
      "abril",
      "mayo",
      "junio",
      "julio",
      "agosto",
      "septiembre",
      "octubre",
      "noviembre",
      "diciembre",
    ],
    monthNamesShort: [
      "ene",
      "feb",
      "mar",
      "abr",
      "may",
      "jun",
      "jul",
      "ago",
      "sep",
      "oct",
      "nov",
      "dic",
    ],
    today: "Hoy",
    clear: "Limpiar",
    dateFormat: "dd/mm/yy",
    weekHeader: "Sm",
  };

  // Opciones para los dropdowns de estado
  estadosPagoOptions = [
    { label: "Todos", value: "all" },
    { label: "Aprobado", value: "Aprobado" },
    { label: "Pendiente", value: "Pendiente" },
    { label: "PreAprobado", value: "PreAprobado" },
    { label: "Pago en revisión", value: "Pospendiente" },
    { label: "Rechazado", value: "Rechazado" },
    { label: "Precancelado", value: "Precancelado" },
    { label: "Cancelado", value: "Cancelado" },
  ];

  estadosProcesoOptions = [
    { label: "Todos", value: "all" },
    { label: "Sin Producir", value: "SinProducir" },
    { label: "En Producción", value: "EnProduccion" },
    { label: "Producido", value: "Producido" },
    { label: "Producido Parcialmente", value: "ProducidoParcialmente" },
    { label: "Producido Totalmente", value: "ProducidoTotalmente" },
    { label: "Empacado", value: "Empacado" },
    { label: "Para Despachar", value: "ParaDespachar" },
    { label: "Despachado", value: "Despachado" },
    { label: "Entregado", value: "Entregado" },
    { label: "Rechazado", value: "Rechazado" },
    { label: "Cerrado", value: "Cerrado" },
  ];

  constructor(
    private renderer: Renderer2,
    private elementRef: ElementRef,
    private service: ServiciosService,
    private route: ActivatedRoute,
    private filterService: FilterService,
    private sharedFilterService: SharedFilterService,
    private ventasService: VentasService,
    private paymentService: PaymentService,
    private modalService: NgbModal,
    private formBuilder: FormBuilder,
    private pedidoUtilService: PedidosUtilService,
    private maestroService: MaestroService,
    private bodegaService: BodegaService,
    private toastrService: ToastrService,
    private loaderService: LoaderService,
    private changeDetectorRef: ChangeDetectorRef,
    private integrationsService: IntegrationsService,
    private treasuryService: TreasuryService,
    private logisticaService: LogisticaService,
  ) {
    this.registerCustomFilters();
    this.setupSearchDebounce();

    const unaSemana = 7 * 24 * 60 * 60 * 1000;
    this.numberProduct =
      this.route.snapshot.queryParamMap?.get("nroPedido") || "";

    if (this.numberProduct) {
      this.ventasService
        .getOrdersByNroPedido(this.numberProduct)
        .subscribe((x: any) => {
          this.orders = x;
        });
    }

    this.UserLogged = JSON.parse(localStorage.getItem("user")!) as UserLogged;

    this.cargando = false;

    // Cargar listado de bodegas disponibles para el modal de recompra
    this.cargarBodegas();
  }

  /**
   * Configura el debounce para la búsqueda
   */
  private setupSearchDebounce(): void {
    this.searchSubject
      .pipe(
        debounceTime(this.searchDebounceTime),
        distinctUntilChanged(),
        takeUntil(this.destroy$),
      )
      .subscribe((query) => {
        this.performSearch(query);
      });
  }

  /**
   * Valida el formato del número de pedido
   */
  private validateOrderNumber(query: string): boolean {
    if (!query || query.trim().length === 0) {
      return false;
    }

    // Validar longitud mínima de 3 caracteres
    if (query.trim().length < 3) {
      return false;
    }

    // Permitir caracteres más flexibles (letras, números, guiones, espacios, puntos)
    const orderNumberPattern = /^[A-Za-z0-9\-_.\s]+$/;
    return orderNumberPattern.test(query.trim());
  }

  /**
   * Realiza la búsqueda con el servicio correcto
   */
  private performSearch(query: string): void {
    const trimmedQuery = query?.trim();

    if (!this.validateOrderNumber(trimmedQuery)) {
      this.filteredOrderNumbers = [];
      this.ordersByName = [];
      this.isSearching = false;
      this.searchError = null;
      return;
    }

    this.isSearching = true;
    this.searchError = null;

    // Cancelar la búsqueda en vuelo: si el usuario siguió tecleando, la
    // respuesta vieja no debe pisar los resultados de la query más nueva
    if (this.searchRequestSub) {
      this.searchRequestSub.unsubscribe();
    }
    // Usar el servicio principal para búsqueda
    this.searchRequestSub = this.ventasService.searchOrders(trimmedQuery).subscribe({
      next: (res: any) => {
        // Asegurar que la respuesta sea un array
        const results = Array.isArray(res) ? res : res ? [res] : [];
        this.filteredOrderNumbers = results;
        this.ordersByName = results;
        this.isSearching = false;
        this.searchError = null;

        // Si no hay resultados, mostrar array vacío (el template 'empty' se mostrará automáticamente)

        // Mostrar el panel del autocomplete después de cargar los datos
        if (this.sharedFilters && this.sharedFilters.showAutocompletePanel) {
          this.sharedFilters.showAutocompletePanel();
        }
      },
      error: (err) => {
        console.error("Error en búsqueda principal:", err);

        // Verificar si el error es por "no encontrado"
        const isNotFoundError =
          err?.error?.message?.includes("No se encontraron pedidos") ||
          err?.status === 404;

        if (isNotFoundError) {
          // No es un error real, simplemente no hay resultados
          this.filteredOrderNumbers = [];
          this.ordersByName = [];
          this.isSearching = false;
          this.searchError = null;
        } else {
          // Fallback al servicio original si es un error real
          this.service
            .getOrderByName(trimmedQuery)
            .then((res: any) => {
              const results = Array.isArray(res) ? res : res ? [res] : [];
              this.filteredOrderNumbers = results;
              this.ordersByName = results;
              this.isSearching = false;
              this.searchError = null;

              // Mostrar el panel del autocomplete después de cargar los datos
              if (
                this.sharedFilters &&
                this.sharedFilters.showAutocompletePanel
              ) {
                this.sharedFilters.showAutocompletePanel();
              }
            })
            .catch((fallbackErr: any) => {
              this.searchError = "Error al buscar pedido. Intente nuevamente.";
              this.filteredOrderNumbers = [];
              this.ordersByName = [];
              this.isSearching = false;
              this.toastrService.error(this.searchError, "Error de Búsqueda");
            });
        }
      },
    });
  }

  /**
   * Maneja la entrada de texto en el campo de búsqueda
   */
  onSearchInput(event: any): void {
    const query = event.target.value;
    this.searchQuery = query;

    // Validar entrada
    if (!query || typeof query !== "string") {
      this.filteredOrderNumbers = [];
      this.showSuggestions = false;
      return;
    }

    this.showSuggestions = true;
    // Emitir al subject para aplicar debounce
    this.searchSubject.next(query);
  }

  /**
   * Maneja la pérdida de foco del input
   */
  onInputBlur(): void {
    // Usar setTimeout para permitir que el click en las sugerencias funcione
    setTimeout(() => {
      this.showSuggestions = false;
    }, 200);
  }

  /**
   * Selecciona un pedido de las sugerencias
   */
  selectOrder(item: any): void {
    if (!item || !item.nroPedido) {
      this.toastrService.warning("Pedido inválido seleccionado", "Advertencia");
      return;
    }

    // Establecer el valor del campo de búsqueda
    this.searchQuery = item.nroPedido;
    this.nroPedido = item;

    // Ocultar sugerencias
    this.showSuggestions = false;
    this.filteredOrderNumbers = [];

    // Recalcular totales si tiene precios por volumen o manuales
    if (this.necesitaRecalculoFrontend(item)) {
      const subtotalProductos = Number(this.checkPriceScale(item) || 0);
      const envio = Number(item.totalEnvio || 0);
      item.totalPedidoSinDescuento = subtotalProductos;
      // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
      const descuento = this.descuentoDelPedido(item, subtotalProductos);
      if (item.porceDescuento || this.tieneDescuentoLinea(item)) item.totalDescuento = descuento;
      item.subtotal = subtotalProductos - descuento + envio;
      const ivaResult = this.checkIVAPrice(item);
      item.totalImpuesto = this.ivaCalculadoOGuardado(ivaResult, item);
      item.totalPedididoConDescuento = item.subtotal + item.totalImpuesto;

      // Recalcular anticipo desde PagosAsentados (igual que en procesarRespuestaPaginada)
      if (item.PagosAsentados && item.PagosAsentados.length > 0) {
        item.anticipo = item.PagosAsentados.reduce((acc, pago) => {
          const estadoValido = pago.estadoVerificacion !== 'Rechazado' && pago.estadoVerificacion !== 'Cancelado';
          return estadoValido ? acc + Number(pago.valor || pago.valorRegistrado || 0) : acc;
        }, 0);
      } else if (item.anticipo == null || item.anticipo === undefined) {
        item.anticipo = 0;
      }

      // Recalcular falta por pagar con el nuevo total
      item.faltaPorPagar = Math.max(0, item.totalPedididoConDescuento - Number(item.anticipo || 0));
    }

    // Mostrar solo el pedido seleccionado
    this.orders = [item];

    // Mostrar notificación de éxito
    this.toastrService.success(
      `Pedido #${item.nroPedido} cargado correctamente`,
      "Pedido Encontrado",
    );

    // Limpiar errores de búsqueda
    this.searchError = null;
  }

  /**
   * Limpia el filtro de búsqueda
   */
  clearSearchFilter(): void {
    this.nroPedido = null;
    this.searchQuery = "";
    this.filteredOrderNumbers = [];
    this.ordersByName = [];
    this.searchError = null;
    this.isSearching = false;
    this.showSuggestions = false;
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();

    // Mostrar notificación
    this.toastrService.info("Filtro de búsqueda limpiado", "Filtro Limpiado");
  }

  /**
   * Obtiene el estado de búsqueda para mostrar en la UI
   */
  getSearchStatus(): {
    isSearching: boolean;
    hasError: boolean;
    errorMessage: string | null;
  } {
    return {
      isSearching: this.isSearching,
      hasError: !!this.searchError,
      errorMessage: this.searchError,
    };
  }

  /**
   * Verifica si hay una búsqueda activa
   */
  hasActiveSearch(): boolean {
    return (
      this.isSearching ||
      !!this.searchError ||
      (this.filteredOrderNumbers && this.filteredOrderNumbers.length > 0)
    );
  }

  // ===== MÉTODOS PARA BÚSQUEDA LOCAL ADICIONAL =====

  /**
   * Inicializa la búsqueda local
   */
  initializeLocalSearch(): void {
    this.localSearchQuery = "";
    this.filteredOrders = [];
    this.isLocalSearchActive = false;
    this.originalOrders = [];
    // No resetear hasLoadedOrdersOnce aquí para mantener la barra visible
  }

  /**
   * Maneja el input de búsqueda local
   */
  onLocalSearchInput(event: any): void {
    const query = event.target.value;
    this.localSearchQuery = query;

    if (query.trim().length === 0) {
      this.clearLocalSearch();
    } else {
      this.performLocalSearch(query);
    }
  }

  /**
   * Realiza la búsqueda local en los pedidos filtrados por fecha
   */
  performLocalSearch(query: string): void {
    if (!this.orders || this.orders.length === 0) {
      this.filteredOrders = [];
      this.isLocalSearchActive = false;
      return;
    }

    const searchTerm = query.toLowerCase().trim();

    // Guardar los pedidos originales si es la primera búsqueda
    if (!this.isLocalSearchActive) {
      this.originalOrders = [...this.orders];
    }

    // Si no hay pedidos originales, no hay nada que buscar
    if (!this.originalOrders || this.originalOrders.length === 0) {
      this.filteredOrders = [];
      this.isLocalSearchActive = true;
      this.updateTableWithLocalResults();
      return;
    }

    this.filteredOrders = this.originalOrders.filter((order) => {
      // Buscar por número de pedido
      if (
        order.nroPedido &&
        order.nroPedido.toLowerCase().includes(searchTerm)
      ) {
        return true;
      }

      // Buscar por nombre del cliente
      if (
        order.cliente?.nombres_completos &&
        order.cliente.nombres_completos.toLowerCase().includes(searchTerm)
      ) {
        return true;
      }

      // Buscar por documento del cliente
      if (
        order.cliente?.documento &&
        order.cliente.documento.toLowerCase().includes(searchTerm)
      ) {
        return true;
      }

      // Buscar por referencia
      if (
        order.referencia &&
        order.referencia.toLowerCase().includes(searchTerm)
      ) {
        return true;
      }

      return false;
    });

    this.isLocalSearchActive = true;
    this.updateTableWithLocalResults();
  }

  /**
   * Actualiza la tabla con los resultados de la búsqueda local
   */
  updateTableWithLocalResults(): void {
    // Si hay búsqueda local activa, usar los pedidos filtrados
    if (this.isLocalSearchActive && this.localSearchQuery.trim().length > 0) {
      this.orders = [...this.filteredOrders];
    } else {
      // Si no hay búsqueda local, restaurar los pedidos originales
      this.orders = [...this.originalOrders];
    }
  }

  /**
   * Limpia la búsqueda local
   */
  clearLocalSearch(): void {
    this.localSearchQuery = "";
    this.isLocalSearchActive = false;

    // Restaurar los pedidos originales
    if (this.originalOrders.length > 0) {
      this.orders = [...this.originalOrders];
    }

    this.filteredOrders = [];
    // No resetear hasLoadedOrdersOnce para mantener la barra visible
  }

  /**
   * Verifica si hay una búsqueda local activa
   */
  hasActiveLocalSearch(): boolean {
    return this.isLocalSearchActive && this.localSearchQuery.trim().length > 0;
  }

  /**
   * Obtiene el número de resultados de la búsqueda local
   */
  getLocalSearchResultsCount(): number {
    return this.filteredOrders.length;
  }

  /**
   * Determina si debe mostrar la barra de búsqueda local
   * La barra debe mostrarse si hay pedidos originales o si hay una búsqueda activa
   */
  shouldShowLocalSearch(): boolean {
    // Mostrar si hay pedidos originales (sin filtrar) o si hay una búsqueda activa
    // También mostrar si se ha cargado al menos una vez (para mantener la barra visible)
    return (
      this.originalOrders.length > 0 ||
      this.isLocalSearchActive ||
      this.localSearchQuery.trim().length > 0 ||
      this.hasLoadedOrdersOnce
    );
  }

  // ===== MÉTODOS PARA INTEGRACIÓN CON SHARED FILTERS =====

  /**
   * Maneja el cambio de búsqueda desde el componente compartido
   */
  onSharedSearchQueryChange(query: string): void {
    this.searchQuery = query;
    this.sharedFilterService.updateFilterState({ searchQuery: query });
    this.onSearchQueryChange(query);
  }

  /**
   * Maneja el evento completeMethod del autocompletado
   */
  onSearchComplete(event: any): void {
    const query = event.query || "";

    // Ejecutar búsqueda inmediatamente sin debounce cuando viene del Enter
    // Esto permite que el dropdown se muestre con los resultados
    if (query.trim().length >= 3) {
      this.performSearch(query);
    } else {
      this.filteredOrderNumbers = [];
      this.isSearching = false;
    }
  }

  /**
   * Maneja la selección de un pedido desde el autocompletado
   */
  onSearchSelect(event: any): void {
    // Llamar al método existente de selección
    this.selectOrder(event);
  }

  /**
   * Maneja el cambio de fecha inicial desde el componente compartido
   */
  onSharedDateFromChange(date: Date | null): void {
    this.fechaInicialDate = date;
    this.fechaInicial = date ? date.toISOString().split("T")[0] : "";
    this.sharedFilterService.updateFilterState({ fechaInicial: date });
    this.onDateFromChange(date);
  }

  /**
   * Maneja el cambio de fecha final desde el componente compartido
   */
  onSharedDateToChange(date: Date | null): void {
    this.fechaFinalDate = date;
    this.fechaFinal = date ? date.toISOString().split("T")[0] : "";
    this.sharedFilterService.updateFilterState({ fechaFinal: date });
    this.onDateToChange(date);
  }

  /**
   * Maneja el cambio de estado de pago desde el componente compartido
   */
  onSharedEstadoPagoChange(estado: string): void {
    this.quickFilters.estadoPago = estado;
    this.sharedFilterService.updateFilterState({ estadoPago: estado });
    this.onEstadoPagoChange();
  }

  /**
   * Maneja el cambio de estado de proceso desde el componente compartido
   */
  onSharedEstadoProcesoChange(estado: string): void {
    this.quickFilters.estadoProceso = estado;
    this.sharedFilterService.updateFilterState({ estadoProceso: estado });
    this.onEstadoProcesoChange();
  }

  /**
   * Maneja el cambio de preset de fecha desde el componente compartido
   */
  onSharedDatePresetChange(preset: string): void {
    this.selectedDatePreset = preset;
    this.onDatePresetChange(preset);
  }

  /**
   * Maneja el cambio de selección de columnas desde el componente compartido
   */
  onSharedColumnSelectionChange(columns: any[]): void {
    this.selectedColumns = columns;
    this.updateVisibleColumnsSet();
    this.onColumnSelectionChange();
  }

  /**
   * Maneja la limpieza de todos los filtros desde el componente compartido
   */
  onSharedClearAllFilters(): void {
    this.sharedFilterService.clearAllFilters();
    this.clearAllFilters();
  }

  /**
   * Maneja la limpieza de un filtro específico desde el componente compartido
   */
  onSharedClearSpecificFilter(event: { type: string; value?: string }): void {
    switch (event.type) {
      case "search":
        this.clearSearchFilter();
        break;
      case "date":
        this.clearDateFilter(event.value as "inicial" | "final");
        break;
      case "estadoPago":
        this.clearQuickFilter("estadoPago");
        break;
      case "estadoProceso":
        this.clearQuickFilter("estadoProceso");
        break;
    }
  }

  ngOnInit(): void {
    this.cargarAccesoCambiarCliente();
    // D-802: fecha desde la que el comercio marca devoluciones (solo con la bandera encendida).
    this.devolucionPago.desde().subscribe(() => this.changeDetectorRef.markForCheck());
    // D-814: cuántos pagos siguen por devolver (número del botón «Pago por devolver»).
    this.cargarPagosPorDevolver();
    // Ticket 1448: «Crédito» solo se ofrece como filtro con la bandera `estadoCredito` encendida.
    if (this.companyFeatures.isEnabled("estadoCredito")) {
      this.estadosPagoOptions.push({ label: "Crédito", value: "Credito" });
    }
    // D-547 (F2): con la bandera encendida se piden las acciones del rol y del usuario UNA vez por sesión
    // (abrir un pedido no consulta nada). Apagada, no se hace ninguna petición.
    if (!this.isFromProduction && this.companyFeatures.isEnabled("orderPinnedActions")) {
      this.orderActions.cargar().pipe(takeUntil(this.destroy$)).subscribe();
    }

    // Spec 013 — precarga el flag de tesorería (cacheado en el servicio) para que
    // el recálculo de estadoPago pueda leerlo de forma sincrónica al cargar pedidos.
    this.treasuryService
      .getConfig()
      .pipe(takeUntil(this.destroy$))
      .subscribe({ next: () => {}, error: () => {} });

    // Serializar saves del carrito: evita carrera cuando el usuario elimina/agrega
    // productos en ráfaga rápida (múltiples editOrder en vuelo simultáneos)
    this.editOrderSubject.pipe(
      debounceTime(400),
      // Ticket 1094: el error se atrapa en cada guardado. Antes el primero terminaba el
      // flujo y los guardados siguientes de la sesión ya no salían, sin ningún aviso.
      switchMap(order => this.ventasService.editOrder(order, { exigirVersion: true }).pipe(
        catchError((e) => {
          // Ticket 1618 (openspec descuento-linea-edicion-pedido): 400 LINE_OVERRIDES_INVALID
          // (mismo que `create`, body `{msg}`) no pasa por el catchError de 409 del servicio, así
          // que llega aquí intacto. 409 DESCUENTO_LINEA_BLOQUEADO ya llega con `isStaleWrite` y su
          // mensaje real (el servicio reescribe TODO 409 con `err.error.error`); solo se le pone un
          // título más claro que el genérico de conflicto de versión.
          let titulo = "Error al actualizar el pedido";
          let texto = e?.isStaleWrite ? e.message : "No se pudieron guardar los cambios. Intenta nuevamente.";
          if (e?.status === 400 && e?.error?.msg) {
            // El 400 de la edición no trae código: se muestra el mensaje del servidor con el título genérico.
            texto = e.error.msg;
          } else if (e?.error?.code === "DESCUENTO_LINEA_BLOQUEADO") {
            titulo = this.translate.instant("Pedido bloqueado para el descuento");
          }
          Swal.fire({ icon: 'error', title: titulo, text: texto });
          return of(null);
        })
      )),
      takeUntil(this.destroy$)
    ).subscribe({
      next: (res) => {
        if (!res) return;
        this.refrescarDatos(true);
        const bloqueo = res?.details?.estadoPagoBloqueado;
        const pagosSinCambio = this.pagosNoCambiados(res);
        if (bloqueo) {
          this.avisarBloqueoEstadoPago(bloqueo, ['Los demás cambios del pedido sí se guardaron.', pagosSinCambio].filter(Boolean).join(' '));
          return;
        }
        if (pagosSinCambio) {
          this.avisarPagosNoCambiados(pagosSinCambio);
          return;
        }
        Swal.fire({ icon: 'success', title: 'Pedido actualizado correctamente',
                    showConfirmButton: false, timer: 1500 });
      },
      error: () => {
        Swal.fire({ icon: 'error', title: 'Error al actualizar el pedido',
                    text: 'No se pudieron guardar los cambios. Intenta nuevamente.' });
      }
    });

    // Setup debouncing para filtros de columna (copiado de tabla-pedidos)
    this.filterSubscription = this.filterSubject.pipe(
      debounceTime(300), // Esperar 300ms después del último evento
      distinctUntilChanged((prev, curr) => prev.value === curr.value)
    ).subscribe(({ value, filterCallback }) => {
      filterCallback(value);
    });

    // Verificar si hay integración de facturación configurada
    this.checkInvoicingIntegration();

    // Leer query params: "buscar" (texto) + "fecha" (fecha exacta del pedido)
    // + "fechaInicial"/"fechaFinal" (rango YYYY-MM-DD, usados por el panel de
    // WhatsApp y customer-metrics para navegar a pedidos viejos sin perderlos
    // por el default de hoy).
    const qp = this.route.snapshot.queryParams;
    if (qp['buscar']) {
      this.searchQuery = qp['buscar'];
    }
    this.route.queryParams.subscribe(params => {
      if (params['buscar']) {
        this.searchQuery = params['buscar'];

        // Ticket 1075: un número de pedido sin fecha (enlaces de notificaciones)
        // se abre en el día en que se creó el pedido, no en 2 años.
        if (!params['fecha'] && !params['fechaInicial'] && this.esNumeroDePedido(params['buscar'])) {
          this.abrirEnElDiaDelPedido(params['buscar']);
          return;
        }

        // Prioridad: 1) fechaInicial/fechaFinal explícitos (panel WhatsApp),
        // 2) fecha exacta del pedido (customer-metrics), 3) últimos 2 años.
        const isoRegex2 = /^\d{4}-\d{2}-\d{2}$/;
        let desde: Date;
        let hasta: Date;
        if (
          typeof params['fechaInicial'] === 'string' && isoRegex2.test(params['fechaInicial']) &&
          typeof params['fechaFinal'] === 'string' && isoRegex2.test(params['fechaFinal'])
        ) {
          desde = this.stringToDate(params['fechaInicial']);
          hasta = this.stringToDate(params['fechaFinal']);
        } else if (params['fecha']) {
          const fechaPedido = new Date(params['fecha']);
          if (!isNaN(fechaPedido.getTime())) {
            desde = new Date(fechaPedido);
            desde.setHours(0, 0, 0, 0);
            hasta = new Date(fechaPedido);
            hasta.setHours(23, 59, 59, 999);
          } else {
            desde = new Date(); desde.setFullYear(desde.getFullYear() - 2);
            hasta = new Date();
          }
        } else {
          desde = new Date(); desde.setFullYear(desde.getFullYear() - 2);
          hasta = new Date();
        }

        this.fechaInicial = desde.toISOString().split('T')[0];
        this.fechaFinal = hasta.toISOString().split('T')[0];
        this.fechaInicialDate = desde;
        this.fechaFinalDate = hasta;

        this.sharedFilterService.updateFilterState({
          searchQuery: params['buscar'],
          fechaInicial: desde,
          fechaFinal: hasta,
        });
        setTimeout(() => this.refrescarDatos(true), 500);
      }
    });

    // Initialize dates - prioridad:
    //   1) fechaInicial/fechaFinal explícitos en queryParam (panel WhatsApp)
    //   2) buscar + fecha exacta del pedido (customer-metrics)
    //   3) buscar sin fecha → rango 2 años
    //   4) sin nada → hoy
    const snapParams = this.route.snapshot.queryParams;
    const today = new Date();
    const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
    const hasQpFechas =
      typeof snapParams['fechaInicial'] === 'string' && isoRegex.test(snapParams['fechaInicial']) &&
      typeof snapParams['fechaFinal'] === 'string' && isoRegex.test(snapParams['fechaFinal']);
    if (hasQpFechas) {
      this.fechaInicialDate = this.stringToDate(snapParams['fechaInicial']);
      this.fechaFinalDate   = this.stringToDate(snapParams['fechaFinal']);
    } else if (snapParams['buscar'] && snapParams['fecha']) {
      const fp = new Date(snapParams['fecha']);
      if (!isNaN(fp.getTime())) {
        this.fechaInicialDate = new Date(fp); this.fechaInicialDate.setHours(0, 0, 0, 0);
        this.fechaFinalDate   = new Date(fp); this.fechaFinalDate.setHours(23, 59, 59, 999);
      } else {
        this.fechaInicialDate = new Date(today); this.fechaInicialDate.setFullYear(today.getFullYear() - 2);
        this.fechaFinalDate   = new Date(today);
      }
    } else if (snapParams['buscar']) {
      // Buscar sin fecha específica → rango 2 años para no perder pedidos históricos
      this.fechaInicialDate = new Date(today); this.fechaInicialDate.setFullYear(today.getFullYear() - 2);
      this.fechaFinalDate   = new Date(today);
    } else {
      this.fechaInicialDate = new Date(today);
      this.fechaFinalDate   = new Date(today);
    }
    this.fechaInicial = this.fechaInicialDate.toISOString().split('T')[0];
    this.fechaFinal   = this.fechaFinalDate.toISOString().split('T')[0];

    // Update the shared filter service with initial dates
    this.sharedFilterService.updateFilterState({
      fechaInicial: this.fechaInicialDate,
      fechaFinal: this.fechaFinalDate,
      searchQuery: this.searchQuery || '',
    });

    // Si vinimos con rango/buscar desde otro módulo, forzar el refresco una vez
    // armada toda la inicialización (suscripciones, presets, etc.).
    if (hasQpFechas || qp['buscar']) {
      setTimeout(() => this.refrescarDatos(true), 0);
    }

    // Suscribirse a los cambios del servicio de filtros compartido
    this.sharedFilterService.filterState$.subscribe((state) => {
      this.searchQuery = state.searchQuery;
      // Only update dates if they are provided by the service
      if (state.fechaInicial !== undefined && state.fechaInicial !== null) {
        this.fechaInicialDate = state.fechaInicial;
        this.fechaInicial = state.fechaInicial.toISOString().split("T")[0];
      }
      if (state.fechaFinal !== undefined && state.fechaFinal !== null) {
        this.fechaFinalDate = state.fechaFinal;
        this.fechaFinal = state.fechaFinal.toISOString().split("T")[0];
      }
      this.quickFilters.estadoPago = state.estadoPago;
      this.quickFilters.estadoProceso = state.estadoProceso;
      this.selectedDatePreset = state.selectedDatePreset || "";
    });

    // Sync Date objects with string dates (dates should already be initialized)
    // This ensures calendar components always have the correct Date objects
    if (this.fechaInicial && !this.fechaInicialDate) {
      this.fechaInicialDate = this.stringToDate(this.fechaInicial);
    }
    if (this.fechaFinal && !this.fechaFinalDate) {
      this.fechaFinalDate = this.stringToDate(this.fechaFinal);
    }

    this.estadosPago = Object.values(EstadoPago);
    // this.estadosProcesos = Object.values(EstadoProceso)
    this.estadosProcesos = Object.values(EstadoProcesoFiltros);
    if (this.isFromProduction) {
      this.estadosProcesos = this.estadosProcesos.filter(
        (estado) =>
          estado === EstadoProcesoFiltros.SinProducir ||
          estado === EstadoProcesoFiltros.EnProduccion ||
          estado === EstadoProcesoFiltros.ProducidoParcialmente ||
          estado === EstadoProcesoFiltros.ProducidoTotalmente,
      );
    }
    this.validaciones = [
      { value: false, nombre: "No" },
      { value: true, nombre: "Si" },
    ];

    // Cargar configuración de columnas guardada
    this.loadColumnConfiguration();
    // Cargar configuración de columnas de producción
    this.loadColumnConfigurationProduccion();

    // Asegurar que las columnas estén en el orden correcto
    this.initializeColumns();

    // Cargar estado de filtros guardado
    this.loadFiltersState();

    // Inicializar búsqueda local
    this.initializeLocalSearch();

    // Cargar datos iniciales si se usa paginación
    // Nota: Con lazy loading, PrimeNG disparará onLazyLoad automáticamente
    // pero necesitamos asegurar que los datos se carguen si no se dispara
    if (this.usePagination) {
      this.currentPage = 1;
      this.first = 0;
      this.pageSize = 50;
    }
    const context = this;
    this.ventasService.getZonasCobroUnaVez().subscribe({
      next(value: any) {
        context.allBillingZone = value;
        sessionStorage.setItem(
          "allBillingZone",
          JSON.stringify(context.allBillingZone),
        );
      },
      error(err) {
        console.error(err);
      },
    });

    this.cargando = false;
  }

  /**
   * Verifica si un pedido tiene algún ítem con precio manual activo.
   * Cuando es true, los totales deben recalcularse en frontend aunque el backend ya los haya calculado.
   */
  private tienePreciosManualActivos(order: any): boolean {
    return (order?.carrito || []).some((item: any) =>
      item._precioManualOverride !== undefined && item._precioManualOverride !== null
      && item.producto?.procesoComercial?.permitePrecioManual === true
    );
  }

  /**
   * Verifica si un pedido tiene algún ítem con precios por volumen configurados.
   * Cuando es true, los totales deben recalcularse en frontend para aplicar correctamente las escalas.
   */
  private tienePreciosPorVolumen(order: any): boolean {
    return (order?.carrito || []).some((item: any) => {
      const preciosVolumen = escalasVivas(item?.producto?.precio);
      return Array.isArray(preciosVolumen) && preciosVolumen.length > 0;
    });
  }

  private tieneIvaManualActivo(order: any): boolean {
    return (order?.carrito || []).some((item: any) =>
      item._ivaManualOverride !== undefined && item._ivaManualOverride !== null
    );
  }

  /**
   * Determina si un pedido necesita recálculo de totales en frontend.
   */
  /**
   * Ticket 1055 (ALMACEN BOMBAS): el IVA recalculado puede ser 0 de verdad (línea
   * pasada a 0% para una universidad). `x || guardado` lo tomaba como "sin dato" y
   * dejaba el IVA viejo del 19% en pantalla y en el PDF. Solo se conserva el guardado
   * cuando el pedido no tiene líneas con qué calcular.
   */
  private ivaCalculadoOGuardado(ivaResult: any, pedido: any): number {
    const tieneLineas = Array.isArray(pedido?.carrito) && pedido.carrito.length > 0;
    const calculado = Number(ivaResult?.totalPrecioIVADef);
    if (tieneLineas && Number.isFinite(calculado)) return calculado;
    return Number(pedido?.totalImpuesto || 0);
  }

  private necesitaRecalculoFrontend(order: any): boolean {
    return !order._calculadoEnBackend
      || this.tienePreciosManualActivos(order)
      || this.tieneIvaManualActivo(order)
      || this.tienePreciosPorVolumen(order);
  }

  /**
   * Calcula el subtotal de productos SIN IVA
   * Incluye: productos, adiciones y preferencias
   * Consistente con PaymentService
   */
  /** ¿Alguna línea trae descuento propio (item.descuentoLinea)? */
  private tieneDescuentoLinea(pedido: any): boolean {
    return Array.isArray(pedido?.carrito) && pedido.carrito.some((i: any) => Number(i?.descuentoLinea) > 0);
  }

  /**
   * Ticket 1654 (ALMACEN BOMBAS, BAS-000125): el descuento del pedido como lo calcula el backend
   * (orderCalculationService): cada línea con su descuento compuesto con el global. Antes el global se
   * aplicaba sobre el valor bruto y el de línea no contaba, así que el PDF, la orden de venta y la vista
   * mostraban otro total que el del pedido. Sin descuentos de línea, el cálculo es el de siempre.
   */
  private descuentoDelPedido(pedido: any, subtotalProductos: number): number {
    if (this.tieneDescuentoLinea(pedido)) {
      return Math.min(subtotalProductos, calcularTotalesCanonico(pedido).totalDescuento);
    }
    if (pedido?.porceDescuento) return subtotalProductos * (Number(pedido.porceDescuento) / 100);
    return Number(pedido?.totalDescuento || 0);
  }

  checkPriceScale(pedido) {
    // spec 010 (T-14): delega al punto único de cálculo (PaymentService).
    // Con el flag `ivaCalcUnificado` ON usa el motor canónico (iva-canonico.ts),
    // eliminando la copia propia de la lógica de precios/volumen del listado.
    return this.paymentService.checkPriceScale(pedido);
  }

  /**
   * Calcula el IVA total extrayéndolo del precio CON IVA
   * Aplica el descuento antes de calcular el IVA
   * Fórmula: IVA = (valorConDescuento / (1 + %IVA)) * %IVA
   * Consistente con PaymentService - Incluye IVA del envío
   */
  checkIVAPrice(pedido): {
    totalPrecioIVADef: number;
    totalExcluidos: number;
    totalIva5: number;
    totalImpo: number;
    totalIva19: number;
  } {
    // spec 010 (T-14): delega al punto único de cálculo (PaymentService).
    // Con el flag `ivaCalcUnificado` ON usa el motor canónico (iva-canonico.ts),
    // que resuelve correctamente volumen + IVA override, descuento global y el
    // desglose por tarifa {0,5,8,19} (incluye IVA de envío vía tarifaEnvio, D-058).
    // Reemplaza la copia legacy que aplicaba el IVA override sobre el precio base
    // ignorando la escala de volumen (bug D-046 en el listado).
    return this.paymentService.checkIVAPrice(pedido);
  }
  private registerCustomFilters() {
    this.filterService.register(
      "horarioEntregaCustom",
      (value, filter): boolean => {
        if (!filter) {
          return true;
        }
        if (value === undefined || value === null) {
          return false;
        }

        const result = filter.some((item) => {
          const filterString =
            "Pedido: " + item.nroPedido + " - " + item.horarioEntrega;
          return value.includes(item.horarioEntrega.toString());
        });
        return result;
      },
    );

    this.filterService.register("customDate", (value, filter): boolean => {
      if (filter === undefined || filter === null) {
        return true;
      }

      if (value === undefined || value === null) {
        return false;
      }

      // Convertir el valor de la tabla (que puede ser string o Date) a Date
      let valueDate: Date;
      if (typeof value === "string") {
        // Si es string, convertir desde formato dd/MM/yyyy
        const parts = value.split("/");
        if (parts.length === 3) {
          valueDate = new Date(
            parseInt(parts[2]),
            parseInt(parts[1]) - 1,
            parseInt(parts[0]),
          );
        } else {
          valueDate = new Date(value);
        }
      } else {
        valueDate = new Date(value);
      }

      // Convertir el filtro (que viene del calendario) a Date
      const filterDate = new Date(filter);

      // Verificar si las fechas son válidas
      if (isNaN(valueDate.getTime()) || isNaN(filterDate.getTime())) {
        return false;
      }

      // Comparar solo la fecha (sin hora)
      const valueDateOnly = new Date(
        valueDate.getFullYear(),
        valueDate.getMonth(),
        valueDate.getDate(),
      );
      const filterDateOnly = new Date(
        filterDate.getFullYear(),
        filterDate.getMonth(),
        filterDate.getDate(),
      );

      const result = valueDateOnly.getTime() === filterDateOnly.getTime();

      return result;
    });
  }

  // ✅ NUEVO: Flag para controlar refrescos automáticos
  private ultimoRefresco = 0;
  private refrescoEnProgreso = false;
  // Secuencia de refrescos: un refresco forzado supersede al que esté en vuelo,
  // y la respuesta del viejo se descarta para que no pise la del nuevo.
  private refrescoSeq = 0;
  // Ticket 1621: los totales del listado se piden aparte, cuando la lista ya está pintada.
  totalesCargando = false;
  private totalesSub?: Subscription;

  // Método para aplicar el filtro de fecha desde el calendario
  onDateFilterSelect(event: any, filterCallback: Function) {
    try {
      filterCallback(event);
    } catch (error) {
      console.error("Error al ejecutar filterCallback:", error);
    }
  }

  // Método alternativo para probar el filtro
  testDateFilter(event: any) {
    // No-op: método de debug eliminado
  }

  // Método para probar el filtro manualmente
  testFilter(filterCallback: Function) {
    try {
      const testDate = new Date();
      filterCallback(testDate);
    } catch (error) {
      console.error("Error al ejecutar filtro:", error);
    }
  }

  refrescarDatos(forceRefresh: boolean = false, isPageChange: boolean = false) {
    // Ticket 1075: la carga sale cuando se sepa la fecha del pedido buscado.
    if (this.ubicandoPedidoBuscado) {
      return;
    }

    // Log del stack trace para identificar de dónde viene la llamada
    const stackTrace = new Error().stack;
    const caller = stackTrace?.split('\n')[2]?.trim() || 'unknown';
    
    // ✅ PROTECCIÓN MEJORADA: Evitar refrescos automáticos muy frecuentes
    // PERO: Los cambios de página SIEMPRE deben procesarse inmediatamente
    const ahora = Date.now();
    const tiempoDesdeUltimoRefresco = ahora - this.ultimoRefresco;
    
    // Tiempo mínimo diferenciado:
    // - Cambios de página: 500ms (para evitar doble-click)
    // - Refrescos normales: 5 segundos (reducido de 30s para mejor UX)
    // - Refrescos forzados: sin límite
    const tiempoMinimoEntreRefrescos = isPageChange ? 500 : (forceRefresh ? 0 : 5000);

    // NO aplicar protección de tiempo si:
    // 1. Es un refresco forzado (filtros nuevos)
    // 2. Es un cambio de página legítimo con paginación habilitada
    const skipTimeProtection = forceRefresh || (this.usePagination && isPageChange);

    if (
      !skipTimeProtection &&
      tiempoDesdeUltimoRefresco < tiempoMinimoEntreRefrescos
    ) {
      return;
    }

    // PROTECCIÓN CONTRA LLAMADAS SIMULTÁNEAS
    // Un refresco forzado (filtro aplicado por el usuario) supersede al que esté
    // en vuelo — la respuesta vieja se descarta vía refrescoSeq. Para cambios de
    // página: permitir si el anterior ya terminó o si pasaron más de 3s.
    if (this.refrescoEnProgreso) {
      const tiempoMaximoEspera = 3000; // 3 segundos máximo de espera
      if (forceRefresh || (isPageChange && tiempoDesdeUltimoRefresco > tiempoMaximoEspera)) {
        // Resetear el flag para permitir el nuevo refresco
        this.refrescoEnProgreso = false;
      } else {
        return;
      }
    }

    this.refrescoEnProgreso = true;
    this.ultimoRefresco = ahora;
    const seqRefresco = ++this.refrescoSeq;

    // Si es un refresco forzado (filtros nuevos), resetear a página 1
    if (forceRefresh && this.usePagination) {
      this.currentPage = 1;
      this.first = 0;
    }

    // Ensure dates are set with fallback to today
    if (!this.fechaInicial || !this.fechaFinal) {
      const today = new Date().toISOString().split("T")[0];
      this.fechaInicial = this.fechaInicial || today;
      this.fechaFinal = this.fechaFinal || today;
    }

    // Create proper date range for filtering
    // Using local timezone to avoid issues with UTC conversion
    const startDate = new Date(this.fechaInicial + "T00:00:00");
    const endDate = new Date(this.fechaFinal + "T23:59:59.999");

    // Cuando hay búsqueda por número de pedido, usar fechaCreacion para que el rango
    // coincida con la fecha del pedido seleccionado (no la fecha de entrega).
    const tipoFechaFiltro = (this.searchQuery && this.searchQuery.trim()) ? "fechaCreacion" : "fechaEntrega";
    this.tipoFechaFiltroActual = tipoFechaFiltro;

    const filter: any = {
      fechaInicial: startDate.toISOString(),
      fechaFinal: endDate.toISOString(),
      company: (() => { const c = JSON.parse(localStorage.getItem("currentCompany") || '{}'); return c.nomComercial || c.nombreComercio; })(),
      tipoFecha: tipoFechaFiltro,
      estadoProceso: ["Todos"],
      //se comenta mientras salimos del dia de amor y amistad PARA ALMARA - 17/09/2025
      /*this.isFromProduction
        ? [EstadoProceso.SinProducir, EstadoProceso.EnProduccion, EstadoProceso.ProducidoParcialmente, EstadoProceso.ProducidoTotalmente, EstadoProceso.ParaDespachar]
        : ["Todos"],*/
    };

    // Agregar búsqueda global si existe y se usa paginación
    if (this.usePagination && this.searchQuery && this.searchQuery.trim() !== '') {
      filter.globalFilter = this.searchQuery.trim();
    }

    // ==================== FASE 5: Agregar filtros de columna al payload ====================
    // Mapear filtros de columna capturados en loadLazy al objeto filter
    // Solo para las 4 columnas principales: nroPedido, cliente, ciudad, transportador
    if (this.usePagination && Object.keys(this.columnFilters).length > 0) {
      filter.columnFilters = this.columnFilters;
    }
    // ======================================================================================

    // Apply quick filters for payment status
    if (this.quickFilters.estadoPago !== "all") {
      filter.estadosPago = [this.quickFilters.estadoPago];
    }

    // D-814: el servidor responde por un camino aparte con los pedidos por devolver.
    if (this.soloPagoPorDevolver && this.puedeFiltrarDevoluciones) {
      filter.pagoPorDevolver = true;
    }

    // Apply quick filters for process status (fixed logic)
    if (this.quickFilters.estadoProceso !== "all") {
      if (this.isFromProduction) {
        // For production view, still allow process filtering but maintain production states
        const productionStates = [
          EstadoProceso.SinProducir,
          EstadoProceso.EnProduccion,
          EstadoProceso.ProducidoParcialmente,
          EstadoProceso.ParaDespachar,
        ];
        if (
          productionStates.includes(
            this.quickFilters.estadoProceso as EstadoProceso,
          )
        ) {
          filter.estadoProceso = [this.quickFilters.estadoProceso];
        }
      } else {
        filter.estadoProceso = [this.quickFilters.estadoProceso];
      }
    }

    // --- AJUSTE: Solo sobreescribir estadosPago por defecto si el filtro rápido está en 'all' ---
    if (this.quickFilters.estadoPago === "all") {
      if (this.isFromProduction) {
        filter["estadosPago"] = [
          "Pospendiente",
          "PreAprobado",
          "Aprobado",
          "Pendiente",
          "Pospendiente",
          "Credito", // Ticket 1448
        ];
      } else {
        // Para modo no producción, incluir todos los estados de pago posibles
        filter["estadosPago"] = [
          "Pospendiente",
          "PreAprobado",
          "Aprobado",
          "Pendiente",
          "Pospendiente",
          "Rechazado",
          "Precancelado",
          "Cancelado",
          "Credito", // Ticket 1448
        ];
      }
    }

    // Crear payload específico para POS (incluye filtros de columna)
    const posFilter: any = {
      fechaInicial: filter.fechaInicial,
      fechaFinal: filter.fechaFinal,
      company: filter.company,
    };

    // Agregar filtros de columna al payload POS si existen
    if (filter.columnFilters && Object.keys(filter.columnFilters).length > 0) {
      posFilter.columnFilters = filter.columnFilters;
    }

    // Agregar filtro global al payload POS si existe
    if (filter.globalFilter) {
      posFilter.globalFilter = filter.globalFilter;
    }

    // Usar paginación del servidor si está habilitada
    if (this.usePagination) {
      // Establecer loading antes de hacer la petición
      this.loading = true;

      // Obtener pedidos normales paginados y pedidos del POS en paralelo
      // Usar takeUntil para limpiar suscriptores cuando el componente se destruya
      // NOTA: Los pedidos POS solo se cargan en la primera página para no afectar la paginación
      // D-814: con «Pago por devolver» no se mezclan los pedidos del POS.
      const shouldLoadPOS = this.currentPage === 1 && !filter.pagoPorDevolver;
      
      // Usar forkJoin con tipos explícitos para evitar errores de TypeScript
      // Métricas solo en página 1: no cambian al paginar y en páginas siguientes
      // se conservan las de la página 1 (backendMetrics solo se pisa si vienen).
      // En produccion la tabla de productos no tiene paginacion de servidor:
      // pinta lo que reciba. Si solo llega la pagina 1, los pedidos que sobran
      // desaparecen sin aviso (ticket 1038: 248 pedidos para hoy, solo 50 visibles).
      // Por eso en produccion se traen TODAS las paginas y se unen.
      const paginatedRequest = this.isFromProduction
        ? this.cargarTodasLasPaginasProduccion(filter)
        : this.ventasService.getOrdersByFilterOptimized(filter, this.currentPage, this.pageSize, false);
      const esPrimeraPagina = this.currentPage === 1;
      
      // Cargar pedidos paginados primero
      paginatedRequest.pipe(
        takeUntil(this.destroy$)
      ).subscribe({
        next: (paginatedResponse) => {
          // Respuesta obsoleta: un refresco forzado más nuevo la supersedió
          if (seqRefresco !== this.refrescoSeq) return;
          // Los totales no cambian al paginar: solo se piden con la página 1. Con búsqueda
          // o filtros de columna el servidor ya los manda junto con la lista.
          // D-814: el filtro «Pago por devolver» no trae totales; las tarjetas se quedan con las del rango.
          if (!this.isFromProduction && esPrimeraPagina && !filter.pagoPorDevolver) {
            this.cargarTotalesDelListado(filter, !!paginatedResponse?.metrics);
          }
          // Si debemos cargar POS, hacerlo en paralelo
          if (shouldLoadPOS) {
            this.ventasService.getOrdersPOSByFilter(posFilter).pipe(
              takeUntil(this.destroy$)
            ).subscribe({
              next: (posOrdersResponse) => {
                if (seqRefresco !== this.refrescoSeq) return;
                this.procesarRespuestaPaginada(paginatedResponse, posOrdersResponse || [], shouldLoadPOS);
              },
              error: (error) => {
                if (seqRefresco !== this.refrescoSeq) return;
                console.error('Error cargando pedidos POS:', error);
                // Continuar sin pedidos POS
                this.procesarRespuestaPaginada(paginatedResponse, [], shouldLoadPOS);
              }
            });
          } else {
            this.procesarRespuestaPaginada(paginatedResponse, [], shouldLoadPOS);
          }
        },
        error: (error) => {
          if (seqRefresco !== this.refrescoSeq) return;
          console.error('Error cargando pedidos:', error);
          this.loading = false;
          this.refrescoEnProgreso = false;
        }
      });
    } else {
      // Usar método sin paginación
      this.refrescarDatosSinPaginacion();
    }
  }

  /**
   * Pide los totales del rango filtrado (la misma consulta de la lista, con una sola fila)
   * y los deja en backendMetrics. Mientras llegan, las tarjetas se ven atenuadas.
   * Una petición anterior que siga en curso se cancela para que no pise la nueva.
   */
  private cargarTotalesDelListado(filter: any, yaLlegaron: boolean): void {
    this.totalesSub?.unsubscribe();
    this.totalesCargando = !yaLlegaron;
    if (yaLlegaron) return;
    this.totalesSub = this.ventasService.getOrdersByFilterOptimized(filter, 1, 1, true).pipe(
      takeUntil(this.destroy$),
      finalize(() => {
        this.totalesCargando = false;
        this.changeDetectorRef.markForCheck();
      }),
    ).subscribe({
      next: (respuesta) => {
        if (respuesta?.metrics) this.backendMetrics = respuesta.metrics;
      },
      error: (error) => console.error('Error cargando los totales del listado:', error),
    });
  }

  /**
   * Trae todas las paginas del endpoint paginado (de a 100, el maximo que
   * acepta el servidor) y devuelve una sola respuesta con los pedidos unidos.
   * Solo se usa en produccion, donde la vista necesita el rango completo.
   */
  private cargarTodasLasPaginasProduccion(filter: any): Observable<PaginatedOrdersResponse> {
    const TAMANO_PAGINA = 100;
    const TOPE_PAGINAS = 50; // 5.000 pedidos: freno de seguridad, no un limite esperado
    const acumulado: any[] = [];
    const pedirPagina = (pagina: number): Observable<PaginatedOrdersResponse> =>
      this.ventasService.getOrdersByFilterOptimized(filter, pagina, TAMANO_PAGINA, pagina === 1).pipe(
        switchMap((resp: PaginatedOrdersResponse) => {
          acumulado.push(...(resp?.orders || []));
          const hayMas = !!resp?.pagination?.hasNextPage && pagina < TOPE_PAGINAS;
          if (hayMas) {
            return pedirPagina(pagina + 1).pipe(
              map((ultima) => ({ ...resp, ...ultima, orders: acumulado, metrics: resp.metrics || ultima.metrics }))
            );
          }
          return of({
            ...resp,
            orders: acumulado,
            pagination: resp?.pagination
              ? { ...resp.pagination, currentPage: 1, itemsPerPage: acumulado.length, hasNextPage: false, hasPreviousPage: false }
              : resp?.pagination,
          } as PaginatedOrdersResponse);
        })
      );
    return pedirPagina(1);
  }

  /**
   * Procesa la respuesta paginada y los pedidos POS
   */
  private procesarRespuestaPaginada(paginatedResponse: any, posOrders: any[], shouldLoadPOS: boolean): void {
    try {
      const posOrdersArray = Array.isArray(posOrders) ? posOrders : [];
      
      console.log("✅ Respuesta paginada recibida:", {
        orders: paginatedResponse?.orders?.length || 0,
        totalItems: paginatedResponse?.pagination?.totalItems || 0,
        currentPage: paginatedResponse?.pagination?.currentPage || 0,
        totalPages: paginatedResponse?.pagination?.totalPages || 0
      });
      
      if (shouldLoadPOS) {
        console.log("✅ Pedidos POS recibidos:", posOrdersArray?.length || 0);
      } else {
        console.log("⏭️ Pedidos POS omitidos (no es primera página)");
      }

      // Extraer pedidos de la respuesta paginada
      const normalOrders = paginatedResponse?.orders || [];
      
      // Actualizar información de paginación
      // IMPORTANTE: El totalRecords incluye SOLO los pedidos normales del backend
      // Los pedidos POS se suman al total solo si estamos en la primera página
      if (paginatedResponse?.pagination) {
        const totalNormales = paginatedResponse.pagination.totalItems;
        const totalPOS = posOrdersArray?.length || 0;
        // En las páginas 2+ no se piden los POS: se conserva el conteo de la 1.
        if (shouldLoadPOS) this.totalPOS = totalPOS;
        
        // El total de registros es la suma de normales + POS
        this.totalRecords = totalNormales + totalPOS;
        
        console.log('📊 Total records actualizado:', {
          totalNormales: totalNormales,
          totalPOS: totalPOS,
          totalCombinado: this.totalRecords,
          currentPage: paginatedResponse.pagination.currentPage,
          totalPages: Math.ceil(this.totalRecords / this.pageSize),
          itemsPerPage: paginatedResponse.pagination.itemsPerPage
        });
      } else {
        // Si no hay paginación en la respuesta, usar el total de pedidos cargados como fallback
        this.totalRecords = normalOrders.length + (posOrdersArray?.length || 0);
        console.warn('⚠️ No se recibió información de paginación del backend, usando total de pedidos cargados como fallback:', this.totalRecords);
      }
      
      // Guardar métricas del backend (calculadas sobre todos los pedidos, no solo los paginados)
      if (paginatedResponse?.metrics) {
        this.backendMetrics = paginatedResponse.metrics;
        console.log('📊 Métricas recibidas del backend:', this.backendMetrics);
      } else {
        console.log('⚠️ No se recibieron métricas del backend');
      }

      // Combinar ambos tipos de pedidos
      // Los pedidos POS van al inicio para que aparezcan primero en la primera página
      const allOrders = [...posOrdersArray, ...(normalOrders || [])];

      // Limpiar orders antes de asignar nuevos datos para forzar detección de cambios
      this.orders = [];
      this.changeDetectorRef.detectChanges();

        allOrders.forEach((order: any) => {
          // Verificar si el backend ya calculó los totales (optimización de rendimiento)
          // Excepción: si hay precios manuales activos, siempre recalcular en frontend
          if (this.necesitaRecalculoFrontend(order)) {
            // Recalcular montos base con consistencia (solo si backend no lo hizo, o hay precios manuales/volumen)
            // Consistente con PaymentService
            const subtotalProductos = Number(this.checkPriceScale(order) || 0);
            const envio = Number(order.totalEnvio || 0);

            // 1. Valor Bruto (totalPedidoSinDescuento) = SOLO productos (sin envío)
            order.totalPedidoSinDescuento = subtotalProductos;

            // 2. Calcular descuento SOLO sobre productos (NO sobre envío)
            // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
            const descuento = this.descuentoDelPedido(order, subtotalProductos);
            if (order.porceDescuento || this.tieneDescuentoLinea(order)) order.totalDescuento = descuento;

            // 3. Subtotal = valorBruto - descuento + envío (INCLUYE domicilio)
            order.subtotal = subtotalProductos - descuento + envio;

            // 4. Calcular IVA (incluye IVA de productos + envío, con descuento aplicado internamente)
            const ivaResult = this.checkIVAPrice(order);
            order.totalImpuesto = this.ivaCalculadoOGuardado(ivaResult, order);

            // 5. Total = subtotal + IVA (envío ya está incluido en subtotal)
            order.totalPedididoConDescuento = order.subtotal + order.totalImpuesto;
          }

          // Spec 013 fix M-1 — con tesorería activa (flag cacheado true) los
          // valores del SERVIDOR (anticipo, faltaPorPagar, estadoPago) son la
          // verdad: no recalcular display client-side para no pisar lo que
          // decidió tesorería (submit/review). Conservador: solo se salta
          // cuando el flag ya cargó y es true; si aún no cargó (null) → legacy.
          const treasuryOn = this.treasuryService.treasuryEnabledCached === true;

          // Calcular anticipo basado en PagosAsentados si existen
          if (!treasuryOn && order.PagosAsentados && order.PagosAsentados.length > 0) {
            order.anticipo = order.PagosAsentados.reduce((acc, pago) => {
              // ✅ CORREGIDO: Incluir TODOS los pagos, incluso los pendientes
              // Los pagos pendientes también representan dinero que el cliente ya pagó
              // Solo excluir pagos rechazados o cancelados

              // Verificar si el pago está en un estado válido para sumar
              const estadoValido =
                pago.estadoVerificacion !== "Rechazado" &&
                pago.estadoVerificacion !== "Cancelado";

              if (estadoValido) {
                // Considerar tanto valor como valorRegistrado
                const valorPago = Number(
                  pago.valor || pago.valorRegistrado || 0,
                );
                return acc + valorPago;
              } else {
                return acc;
              }
            }, 0);

          } else if (order.anticipo == null || order.anticipo == undefined) {
            order.anticipo = 0;
          }

          // 🚚 RECALCULAR ENVÍO Y TOTALIZAR
          if (this.necesitaRecalculoFrontend(order)) {
            this.recalcularEnvioYTotalizarPedido(order);
          }

          // Calcular falta por pagar basado en el total y anticipo real (ya recalculado)
          // Spec 013 fix M-1 — con tesorería activa se respeta el faltaPorPagar del server
          if (!treasuryOn) {
            order.faltaPorPagar = Math.max(
              0,
              Number(order.totalPedididoConDescuento || 0) -
              Number(order.anticipo || 0),
            );
          }

          // 🔍 VERIFICACIÓN SIMPLIFICADA: Solo recalcular si NO fue calculado en frontend
          // ✅ CORREGIDO: Eliminar la lógica de expiración temporal para evitar recálculos automáticos
          // ✅ CORREGIDO: No recalcular estados finales (Aprobado, Rechazado, Cancelado, Precancelado)
          // Spec 013: "Pospendiente" también es intocable para el recálculo —
          // lo administra SOLO el servidor (pago en revisión de tesorería),
          // incluso si el flag de tesorería aún no cargó (null) en esta sesión.
          const estadosFinales = ["Aprobado", "Rechazado", "Cancelado", "Precancelado", "Pospendiente", "Credito"];
          const esEstadoFinal = estadosFinales.includes(order.estadoPago);

          // Spec 013 — con tesorería activa el estadoPago lo decide el SERVIDOR
          // (submit/review de tesorería): no recalcular client-side para no pisar
          // estados como Pospendiente (guard `treasuryOn` declarado arriba, fix M-1).

          const debeRecalcular =
            !treasuryOn &&
            !order._estadoCalculadoEnFrontend &&
            !esEstadoFinal;


          // Actualizar estado de pago basado en los cálculos reales
          // SOLO recalcular estado si no viene ya calculado del frontend
          // ✅ NUNCA recalcular estados finales (Rechazado, Cancelado, Precancelado)
          if (debeRecalcular && !esEstadoFinal) {
            // Regla: si la forma de entrega es "Recoge", el estado de pago debe ser siempre "Pendiente"
            const formaEntregaActual =
              (order.formaEntrega as string) ||
              (order?.carrito?.[0]?.configuracion?.datosEntrega
                ?.formaEntrega as string) ||
              "";
            const esRecoge =
              typeof formaEntregaActual === "string" &&
              formaEntregaActual.toLowerCase().includes("recoge");

            // "Recoge en tienda" sin ningún pago registrado → Pendiente
            // Si ya hay pagos (anticipo > 0), calcular según pagos reales
            if (esRecoge && Number(order.anticipo || 0) <= 0) {
              order.estadoPago = "Pendiente";
            } else {
              // Evitar marcar como Aprobado pedidos con total 0
              const totalPedido = Number(order.totalPedididoConDescuento || 0);
              if (totalPedido <= 0) {
                order.estadoPago = "Pendiente";
              } else if (order.faltaPorPagar <= 0) {
                order.estadoPago = "Aprobado";
              } else if (
                order.faltaPorPagar > 0 &&
                order.faltaPorPagar < totalPedido
              ) {
                order.estadoPago = "PreAprobado";
              } else if (order.preAprobadoManual) {
                order.estadoPago = "PreAprobado";
              } else {
                order.estadoPago = "Pendiente";
              }

              console.log(
                `🔄 ESTADO RECALCULADO - Pedido ${order.nroPedido}:`,
                {
                  estadoAnterior: order.estadoPago,
                  estadoNuevo: order.estadoPago,
                  razon: "Recalculado en refrescarDatos",
                  anticipo: order.anticipo,
                  faltaPorPagar: order.faltaPorPagar,
                  totalPedido: order.totalPedididoConDescuento,
                },
              );
            }
          } else if (
            !treasuryOn &&
            order._estadoCalculadoEnFrontend &&
            !esEstadoFinal
          ) {
            // 🔒 PROTECCIÓN MEJORADA: Si el estado ya fue calculado en el frontend,
            // verificar que sea consistente con los pagos actuales para evitar inconsistencias
            // ✅ NUNCA modificar estados finales (Rechazado, Cancelado, Precancelado)

            // Verificar si hay inconsistencias entre el estado y los pagos
            const totalPedido = Number(order.totalPedididoConDescuento || 0);
            const anticipoReal = Number(order.anticipo || 0);
            const faltaPorPagarReal = Math.max(0, totalPedido - anticipoReal);

            // ✅ CORREGIDO: Solo corregir inconsistencias CRÍTICAS y OBVIAS
            // Evitar cambios automáticos que puedan causar confusión
            // 🔒 PROTECCIÓN: NUNCA cambiar de "Aprobado" a otro estado automáticamente
            // Si el usuario o el sistema marcó un pedido como "Aprobado", esa decisión debe respetarse
            let estadoCorregido = false;

            // 🔒 ELIMINADO: Lógica que cambiaba de "Aprobado" a "Pendiente" o "PreAprobado"
            // Esta lógica causaba el problema reportado donde pedidos aprobados cambiaban automáticamente
            // a pendiente al refrescar la página, debido a discrepancias en el cálculo de faltaPorPagar
            // Si el estado es "Aprobado", SIEMPRE respetarlo (es un estado final establecido manualmente)
            if (order.estadoPago === "Aprobado" && faltaPorPagarReal <= 0) {
              console.log(`🔒 ESTADO APROBADO PROTEGIDO - Pedido ${order.nroPedido}:`, {
                estadoPreservado: order.estadoPago,
                razon: "Estado Aprobado es inmutable - No se recalcula automáticamente",
                anticipoReal: anticipoReal,
                faltaPorPagarReal: faltaPorPagarReal,
                totalPedido: totalPedido,
                tienePagosAsentados: (order.PagosAsentados?.length || 0) > 0
              });
              // NO HACER NADA - Preservar el estado "Aprobado"
            } else if (order.estadoPago === "Aprobado" && faltaPorPagarReal > 0) {
              // El pedido fue aprobado pero se añadieron productos y quedó saldo pendiente
              order.estadoPago = EstadoPago.PreAprobado;
              console.log(`🔄 APROBADO → PREAPROBADO - Pedido ${order.nroPedido}: se añadieron productos, faltaPorPagar=${faltaPorPagarReal}`);
            } else if (
              order.estadoPago === "PreAprobado" &&
              faltaPorPagarReal <= 0
            ) {
              // Solo corregir si realmente no falta nada por pagar
              if (faltaPorPagarReal <= 0) {
                order.estadoPago = "Aprobado";
                estadoCorregido = true;
                console.log(
                  `⚠️ CORRECCIÓN CRÍTICA - Pedido ${order.nroPedido}: Estado PreAprobado → Aprobado (pago completo)`,
                );
              }
            } else if (order.estadoPago === "Pendiente" && anticipoReal > 0) {
              // Solo corregir si hay pagos significativos (más del 50% del total)
              const porcentajePagado = (anticipoReal / totalPedido) * 100;
              if (porcentajePagado > 50) {
                if (faltaPorPagarReal <= 0) {
                  order.estadoPago = "Aprobado";
                } else if (faltaPorPagarReal < totalPedido) {
                  order.estadoPago = "PreAprobado";
                }
                estadoCorregido = true;
                console.log(
                  `⚠️ CORRECCIÓN CRÍTICA - Pedido ${order.nroPedido}: Estado Pendiente → ${order.estadoPago} (pagado ${porcentajePagado.toFixed(1)}%)`,
                );
              }
            }

            if (!estadoCorregido) {
              // ✅ NO SOBRESCRIBIR el estado si ya fue calculado en frontend y no hay inconsistencias críticas
              console.log(`🔒 ESTADO PRESERVADO - Pedido ${order.nroPedido}:`, {
                estadoPreservado: order.estadoPago,
                razon:
                  "Ya calculado en frontend - Sin inconsistencias críticas",
                _estadoCalculadoEnFrontend: order._estadoCalculadoEnFrontend,
                _timestamp: order._timestamp,
              });
            }
          }
          // if (order.estadoPago != 'Precancelado' && order.estadoPago != 'Cancelado') {
          //   if (order.faltaPorPagar <= 0) {
          //     order.estadoPago = EstadoPago.Aprobado
          //   } else if (order.faltaPorPagar > 0 && order.faltaPorPagar < order.totalPedididoConDescuento) {
          //     order.estadoPago = EstadoPago.PreAprobado
          //   } else if(order.preAprobadoManual){
          //     order.estadoPago = EstadoPago.PreAprobado
          //   }else{
          //     order.estadoPago = EstadoPago.Pendiente
          //   }
          // }

          if (
            !order.validacion ||
            order.validacion == null ||
            order.validacion == undefined
          ) {
            order.validacion = false;
          }
        });

        // Usar requestAnimationFrame para actualización más rápida (en lugar de setTimeout 100ms)
        requestAnimationFrame(() => {
          this.orders = [...allOrders];
          this.changeDetectorRef.detectChanges();
          this.changeDetectorRef.markForCheck();
          // ✅ FINALIZAR REFRESCO
          this.refrescoEnProgreso = false;
          this.loading = false;

          // Actualizar pedidos originales para búsqueda local
          this.originalOrders = [...this.orders];

          // Marcar que se han cargado pedidos al menos una vez
          if (this.orders.length > 0) {
            this.hasLoadedOrdersOnce = true;
          }

          // Si hay búsqueda local activa, aplicar el filtro nuevamente
          if (this.hasActiveLocalSearch()) {
            this.performLocalSearch(this.localSearchQuery);
          }

          console.log(
            `✅ REFRESCO COMPLETADO - ${this.orders.length} pedidos procesados, totalRecords: ${this.totalRecords}`,
          );
          // Si hay una referencia a la tabla, forzar su actualización
          if (this.table) {
            // Actualizar valores de la tabla
            this.table.value = this.orders;
            this.table.totalRecords = this.usePagination ? this.totalRecords : this.orders.length;
            this.table.first = this.first;
            this.table.loading = false;

            // Forzar detección de cambios en la tabla
            this.changeDetectorRef.detectChanges();

            console.log('📊 Tabla PrimeNG actualizada:', {
              totalRecords: this.table.totalRecords,
              first: this.table.first,
              rows: this.table.rows,
              ordersCount: this.orders.length,
              usePagination: this.usePagination
            });
          }
        });
    } catch (error) {
      console.error("❌ Error procesando respuesta paginada:", error);
      this.loading = false;
      this.refrescoEnProgreso = false;
      
      Swal.fire({
        icon: "error",
        title: "Error al procesar pedidos",
        text: "No se pudieron procesar los pedidos. Por favor, intente nuevamente.",
        confirmButtonText: "Reintentar",
      });
    }
  }

  /**
   * Método antiguo de refrescar datos (sin paginación del servidor)
   * @deprecated Usar refrescarDatos con usePagination = true
   */
  private refrescarDatosSinPaginacion(): void {
    // Ensure dates are set with fallback to today
    if (!this.fechaInicial || !this.fechaFinal) {
      const today = new Date().toISOString().split("T")[0];
      this.fechaInicial = this.fechaInicial || today;
      this.fechaFinal = this.fechaFinal || today;
    }

    const startDate = new Date(this.fechaInicial + "T00:00:00");
    const endDate = new Date(this.fechaFinal + "T23:59:59.999");

    const filter: any = {
      fechaInicial: startDate.toISOString(),
      fechaFinal: endDate.toISOString(),
      company: (() => { const c = JSON.parse(localStorage.getItem("currentCompany") || '{}'); return c.nomComercial || c.nombreComercio; })(),
      tipoFecha: "fechaEntrega",
      estadoProceso: ["Todos"],
    };

    const posFilter: any = {
      fechaInicial: filter.fechaInicial,
      fechaFinal: filter.fechaFinal,
      company: filter.company,
    };

    // Agregar filtros de columna al payload POS si existen (para método sin paginación)
    if (this.columnFilters && Object.keys(this.columnFilters).length > 0) {
      posFilter.columnFilters = this.columnFilters;
    }

    // Método antiguo (sin paginación del servidor)
    forkJoin([
        this.ventasService.getOrdersByFilter(filter),
        this.ventasService.getOrdersPOSByFilter(posFilter),
      ]).subscribe({
        next: ([normalOrders, posOrders]) => {
          // Combinar ambos tipos de pedidos
          const allOrders = [...(normalOrders || []), ...(posOrders || [])];

          // Limpiar orders antes de asignar nuevos datos para forzar detección de cambios
          this.orders = [];
          this.changeDetectorRef.detectChanges();

          allOrders.forEach((order: any) => {
            // Verificar si el backend ya calculó los totales (optimización de rendimiento)
            if (this.necesitaRecalculoFrontend(order)) {
              // Recalcular montos base con consistencia
              const subtotalProductos = Number(this.checkPriceScale(order) || 0);
              const envio = Number(order.totalEnvio || 0);

              // 1. Valor Bruto (totalPedidoSinDescuento) = SOLO productos (sin envío)
              order.totalPedidoSinDescuento = subtotalProductos;

              // 2. Calcular descuento SOLO sobre productos (NO sobre envío)
              // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
              const descuento = this.descuentoDelPedido(order, subtotalProductos);
              if (order.porceDescuento || this.tieneDescuentoLinea(order)) order.totalDescuento = descuento;

              // 3. Subtotal = valorBruto - descuento + envío (INCLUYE domicilio)
              order.subtotal = subtotalProductos - descuento + envio;

              // 4. Calcular IVA (incluye IVA de productos + envío, con descuento aplicado internamente)
              const ivaResultSinPag = this.checkIVAPrice(order);
              order.totalImpuesto = this.ivaCalculadoOGuardado(ivaResultSinPag, order);

              // 5. Total = subtotal + IVA (envío ya está incluido en subtotal)
              order.totalPedididoConDescuento = order.subtotal + order.totalImpuesto;
            }

            // Calcular anticipo basado en PagosAsentados si existen
            if (order.PagosAsentados && order.PagosAsentados.length > 0) {
              order.anticipo = order.PagosAsentados.reduce((acc, pago) => {
                const estadoValido =
                  pago.estadoVerificacion !== "Rechazado" &&
                  pago.estadoVerificacion !== "Cancelado";
                if (estadoValido) {
                  const valorPago = Number(
                    pago.valor || pago.valorRegistrado || 0,
                  );
                  return acc + valorPago;
                }
                return acc;
              }, 0);
            } else if (order.anticipo == null || order.anticipo == undefined) {
              order.anticipo = 0;
            }

            // 🚚 RECALCULAR ENVÍO Y TOTALIZAR usando la misma lógica que el PDF
            // Esto asegura consistencia entre la tabla y el PDF
            this.recalcularEnvioYTotalizarPedido(order);

            // Calcular falta por pagar basado en el total y anticipo real (ya recalculado)
            order.faltaPorPagar = Math.max(
              0,
              Number(order.totalPedididoConDescuento || 0) -
              Number(order.anticipo || 0),
            );

            // Validación
            if (
              !order.validacion ||
              order.validacion == null ||
              order.validacion == undefined
            ) {
              order.validacion = false;
            }
          });

          // Forzar actualización de la tabla
          setTimeout(() => {
            this.orders = [...allOrders];
            this.changeDetectorRef.detectChanges();
            this.changeDetectorRef.markForCheck();
            this.refrescoEnProgreso = false;
            this.loading = false;

            // Actualizar pedidos originales para búsqueda local
            this.originalOrders = [...this.orders];

            // Marcar que se han cargado pedidos al menos una vez
            if (this.orders.length > 0) {
              this.hasLoadedOrdersOnce = true;
            }

            // Si hay búsqueda local activa, aplicar el filtro nuevamente
            if (this.hasActiveLocalSearch()) {
              this.performLocalSearch(this.localSearchQuery);
            }

            console.log(
              `✅ REFRESCO COMPLETADO - ${this.orders.length} pedidos procesados`,
            );
            // Si hay una referencia a la tabla, forzar su actualización
            if (this.table) {
              this.table.reset();
              this.table.value = this.orders;
              this.table.totalRecords = this.orders.length;
              this.table.loading = false;
            }
          }, 100);
        },
        error: (error) => {
          console.error("❌ ERROR EN REFRESCO:", error);
          this.refrescoEnProgreso = false;
          this.loading = false;

          Swal.fire({
            icon: "error",
            title: "Error al cargar pedidos",
            text: "No se pudieron cargar los pedidos. Por favor, intente nuevamente.",
            confirmButtonText: "Reintentar",
          });
        },
      });
  }

  clear(table: Table) {
    const unaSemana = 7 * 24 * 60 * 60 * 1000;
    // this.fechaInicial = new Date('01-' + (new Date().getMonth() + 1) + '-' + new Date().getFullYear());
    // this.fechaFinal = new Date(new Date().getTime() + unaSemana);
    // this.fechaFinal.setHours(23, 59, 59, 999);

    this.fechaInicial = new Date(
      "01-" + (new Date().getMonth() + 1) + "-" + new Date().getFullYear(),
    )
      .toISOString()
      .split("T")[0];
    this.fechaFinal = new Date().toISOString().split("T")[0];

    this.refrescar(table);
  }

  refrescar(table?: Table) {
    this.refrescarDatos(true); // Forzar refresco
    // table.clear();
  }

  // ✅ NUEVO: Función para refrescar solo después de cambios importantes
  refrescarDespuesDeCambio() {
    console.log("🔄 REFRESCANDO DESPUÉS DE CAMBIO IMPORTANTE");
    this.refrescarDatos(true); // Forzar refresco
  }

  // ✅ NUEVO: Método público para cargar datos a demanda
  cargarDatos() {
    console.log("📊 CARGANDO DATOS A DEMANDA");
    this.loading = true;
    this.refrescarDatos(true);
  }

  initForms(cliente: Cliente) {
    this.formulario = this.formBuilder.group({
      // Datos del comprador
      nombres_completos: [cliente.nombres_completos || "", Validators.required],
      tipo_documento_comprador: [
        cliente.tipo_documento_comprador || "",
        Validators.required,
      ],
      documento: [cliente.documento || "", Validators.required],
      indicativo_celular_comprador: [
        cliente.indicativo_celular_comprador || "",
        Validators.required,
      ],
      numero_celular_comprador: [
        cliente.numero_celular_comprador || "",
        Validators.required,
      ],
      correo_electronico_comprador: [
        cliente.correo_electronico_comprador || "",
        [Validators.required, Validators.email],
      ],
      indicativo_celular_whatsapp: [
        cliente.indicativo_celular_whatsapp || "",
        Validators.required,
      ],
      numero_celular_whatsapp: [
        cliente.numero_celular_whatsapp || "",
        Validators.required,
      ],
      datosFacturacionElectronica: [
        cliente.datosFacturacionElectronica || [""],
      ],
      datosEntrega: [cliente.datosEntrega || [""]],
      notas: [cliente.notas || [""]],
      estado: [cliente.estado || "Activo"],
    });
  }

  calculateValorBruto() {
    return this.orders.reduce(
      (acc, pedido: any) => acc + pedido.totalPedidoSinDescuento,
      0,
    );
  }

  calculateDescuento() {
    return this.orders.reduce(
      (acc, pedido: any) => acc + pedido.totalDescuento,
      0,
    );
  }

  calculateEnvio() {
    return this.orders.reduce((acc, pedido: any) => acc + pedido.totalEnvio, 0);
  }

  calculateTotal() {
    return this.orders.reduce(
      (acc, pedido: any) => acc + pedido.totalPedididoConDescuento,
      0,
    );
  }

  calculateFaltaPorPagar() {
    return this.orders.reduce((acc, pedido: any) => {
      // Recalcular falta por pagar basado en pagos asentados
      const anticipoReal =
        pedido.PagosAsentados && pedido.PagosAsentados.length > 0
          ? pedido.PagosAsentados.reduce((sum, pago) => {
            // Para Wompi, verificar que no esté pendiente
            if (
              pago.formaPago?.toLowerCase().includes("wompi") &&
              pago.estadoVerificacion === "Pendiente"
            ) {
              return sum; // No sumar pagos de Wompi pendientes
            }
            // Considerar tanto valor como valorRegistrado
            const valorPago = pago.valor || pago.valorRegistrado || 0;
            return sum + valorPago;
          }, 0)
          : pedido.anticipo || 0;
      const faltaPorPagar =
        (pedido.totalPedididoConDescuento || 0) - anticipoReal;
      return acc + Math.max(0, faltaPorPagar); // Evitar valores negativos
    }, 0);
  }

  calculateTotalEnvio() {
    return this.orders.reduce((acc, pedido: any) => acc + pedido.totalEnvio, 0);
  }

  calculateAnticipo() {
    return this.orders.reduce((acc, pedido: any) => {
      // Calcular anticipo basado en PagosAsentados si existen
      const anticipoReal =
        pedido.PagosAsentados && pedido.PagosAsentados.length > 0
          ? pedido.PagosAsentados.reduce((sum, pago) => {
            // Para Wompi, verificar que no esté pendiente
            if (
              pago.formaPago?.toLowerCase().includes("wompi") &&
              pago.estadoVerificacion === "Pendiente"
            ) {
              return sum; // No sumar pagos de Wompi pendientes
            }
            // Considerar tanto valor como valorRegistrado
            const valorPago = pago.valor || pago.valorRegistrado || 0;
            return sum + valorPago;
          }, 0)
          : pedido.anticipo || 0;
      return acc + anticipoReal;
    }, 0);
  }

  calculateSubtotal() {
    return this.orders.reduce((acc, pedido: any) => acc + pedido.subtotal, 0);
  }

  calculateTotalImpuestos() {
    return this.orders.reduce(
      (acc, pedido: any) => acc + pedido.totalImpuesto,
      0,
    );
  }

  // MÉTODOS PARA LA FILA DE RESUMEN (DATOS FILTRADOS)
  /**
   * Obtiene los pedidos actualmente filtrados en la tabla
   */
  private getFilteredOrders(): any[] {
    if (this.table && this.table.filteredValue) {
      return this.table.filteredValue;
    }
    return this.orders || [];
  }

  /**
   * Conteo de pedidos por estado de pago
   */
  getEstadoCount(estado: string): number {
    return this.getFilteredOrders().filter(
      (pedido) => pedido.estadoPago === estado,
    ).length;
  }

  /**
   * Helper para mostrar estados de proceso abreviados con tooltips
   * Utilizado para optimizar el espacio visual en la tabla
   */
  private static readonly PROCESO_STATUS_MAP: { [key: string]: { short: string; full: string } } = {
    ProducidoTotalmente: { short: "Producido total", full: "Producido Totalmente - Producción completada al 100%" },
    ProducidoParcialmente: { short: "Producido parcial", full: "Producido Parcialmente - Producción en progreso parcial" },
    SinProducir: { short: "Sin producir", full: "Sin Producir - Pendiente de iniciar producción" },
    EnProduccion: { short: "En producción", full: "En Producción - Actualmente en fabricación" },
    ParaDespachar: { short: "Para despachar", full: "Para Despachar - Listo para envío" },
    Despachado: { short: "Despachado", full: "Despachado - Enviado al cliente" },
    Entregado: { short: "Entregado", full: "Entregado - Entregado al cliente" },
    Empacado: { short: "Empacado", full: "Empacado - Empacado y listo" },
    Producido: { short: "Producido", full: "Producido - Producción finalizada" },
    Rechazado: { short: "Rechazado", full: "Rechazado - Proceso rechazado" },
    Cerrado: { short: "Cerrado", full: "Cerrado - Pedido finalizado" },
  };

  getStatusDisplay(status: string): { short: string; full: string } {
    return ListOrdersComponent.PROCESO_STATUS_MAP[status] || { short: status, full: status };
  }

  private static readonly PAGO_STATUS_MAP: { [key: string]: { short: string; full: string } } = {
    // Spec 013: el short label decía "Pendiente" y el usuario no podía
    // distinguir un Pospendiente (pago subido, en revisión de tesorería) de
    // un Pendiente real — reportado por Almara: "asenté el pago y sigue
    // Pendiente" cuando el server SÍ estaba en Pospendiente.
    Pospendiente: { short: "Pago en revisión", full: "Pospendiente - Pago subido, en revisión de tesorería" },
    Pendiente: { short: "Pendiente", full: "Pendiente - Pago pendiente de confirmación" },
    PreAprobado: { short: "Preaprobado", full: "Pre-Aprobado - Pago pre-aprobado, verificando" },
    Credito: { short: "Crédito", full: "Crédito - Se cobra después, no en la entrega" },
    Aprobado: { short: "Aprobado", full: "Aprobado - Pago confirmado y exitoso" },
    Rechazado: { short: "Rechazado", full: "Rechazado - Pago rechazado por la entidad" },
    Cancelado: { short: "Cancelado", full: "Cancelado - Pedido cancelado manualmente" },
    Precancelado: { short: "Precancelado", full: "Pre-Cancelado - En proceso de cancelación" },
  };

  /** Ticket 1448: nombre en pantalla del estado de pago (el valor guardado no cambia). */
  etiquetaEstadoPago(estado: string): string {
    if (estado === EstadoPago.Pospendiente) return "Pago en revisión";
    if (estado === EstadoPago.Credito) return "Crédito";
    return estado;
  }

  /**
   * Helper para mostrar estados de pago abreviados con tooltips
   * Utilizado para optimizar el espacio visual en la tabla
   */
  getPaymentStatusDisplay(status: string): { short: string; full: string } {
    return ListOrdersComponent.PAGO_STATUS_MAP[status] || { short: status, full: status };
  }

  /**
   * Confirmación del pedido por WhatsApp (bandera por comercio `whatsappOrderConfirmation`,
   * apagada de fábrica). Solo los pedidos a los que el cliente recibió el mensaje con
   * Confirmar y Cancelar traen `confirmacionWhatsapp`; sin ese campo no se pinta nada, así
   * que con la bandera apagada la lista queda exactamente igual. Es una marca APARTE de los
   * estados del pedido: no los cambia ni los reemplaza.
   */
  etiquetaConfirmacionWhatsapp(pedido: any): { texto: string; clase: string; titulo: string } | null {
    const conf = pedido?.confirmacionWhatsapp;
    if (!conf?.estado) return null;
    const proceso = pedido?.estadoProceso;
    if (conf.estado === 'cancelado') {
      // Solo si el pedido de verdad quedó cancelado: una cancelación a medias (la marca ya dice
      // "cancelado" pero el pedido sigue vivo en la cola de despachos) no es una cancelación.
      return proceso === 'Cancelado'
        ? { texto: 'Canceló por WhatsApp', clase: 'badge-danger', titulo: 'El cliente canceló el pedido desde el mensaje de WhatsApp.' }
        : null;
    }
    // Un pedido que ya se cayó (cancelado, rechazado) no está "por confirmar".
    const caidos = ['Cancelado', 'Anulado', 'Rechazado', 'Precancelado'];
    if (caidos.includes(proceso) || caidos.includes(pedido?.estadoPago)) return null;
    // Las señales no se quedan pegadas: entregado o cerrado ya no hay nada que resolver con el cliente,
    // y "por confirmar" deja de decir algo útil en cuanto el pedido salió.
    const terminado = ['Entregado', 'Cerrado'].includes(proceso);
    const yaSalio = terminado || ['EnDespacho', 'Despachado'].includes(proceso);
    if (conf.cancelacionSolicitadaEn) {
      // Importa justo cuando el pedido ya salió: hay que alcanzar a avisarle al mensajero o a la transportadora.
      return terminado
        ? null
        : { texto: 'Pidió cancelar', clase: 'badge-danger', titulo: 'El cliente pidió cancelar por WhatsApp, pero el pedido ya estaba en proceso: hay que resolverlo con él.' };
    }
    if (conf.estado === 'confirmado') {
      return { texto: 'Confirmado', clase: 'badge-success', titulo: 'El cliente confirmó el pedido desde el mensaje de WhatsApp.' };
    }
    return yaSalio
      ? null
      : { texto: 'Por confirmar', clase: 'badge-warning', titulo: 'Le enviamos el mensaje por WhatsApp y el cliente todavía no responde.' };
  }

  // ============================================================
  // Helpers rediseño 1b (solo presentación — vista lista + panel)
  // ============================================================

  /** Selecciona un pedido para mostrarlo en el panel de detalle (no toca selectedOrder del modal). */
  seleccionarPedidoDetalle(pedido: any): void {
    this.pedidoDetalle = pedido;
    this.evaluarSugerenciaDeLaSesion();
  }

  /**
   * Ticket 1275 (D-407): facturas que REFACTURAR reemplazó en este pedido, para ver la cadena
   * factura anterior → factura actual. «Duplicar pedido» copiaba este historial al pedido nuevo,
   * así que solo se muestran las reemplazadas después de crear el pedido.
   */
  facturasReemplazadasDelPedido(pedido: any): { invoiceNumber?: any; provider?: string; reemplazadaEn?: string }[] {
    const lista = Array.isArray(pedido?.facturasReemplazadas) ? pedido.facturasReemplazadas : [];
    const aMs = (v: any): number => {
      const s = v?._seconds ?? v?.seconds;
      return s != null ? Number(s) * 1000 : (v ? new Date(v).getTime() : NaN);
    };
    const creado = aMs(pedido?.fechaCreacion);
    if (!lista.length || Number.isNaN(creado)) return [];
    return lista.filter((f: any) => {
      const reemplazada = aMs(f?.reemplazadaEn);
      return f?.invoiceNumber != null && f.invoiceNumber !== '' && !Number.isNaN(reemplazada) && reemplazada >= creado;
    });
  }

  /**
   * Ticket 1399 (KLAN-E2.1): «Vino de» del pedido de un sitio, desde el `campana` que el servidor
   * ya guarda al crearlo. Vacío si no lo trae. Solo fuente, campaña y anuncio: nunca los
   * identificadores de clic ni la URL de referencia.
   */
  vinoDe(pedido: any): string {
    const o = resumenCampana(pedido?.campana);
    if (!o) return "";
    return [
      o.fuente,
      o.campana ? `${this.translate.instant("ventas.origenCampana.campana")} ${o.campana}` : "",
      o.anuncio ? `${this.translate.instant("ventas.origenCampana.anuncio")} ${o.anuncio}` : "",
      o.variante ? `${this.translate.instant("ventas.origenCampana.variante")} ${o.variante}` : "",
      o.vendedor ? `${this.translate.instant("ventas.origenCampana.vendedor")} ${o.vendedor}` : "",
    ].filter(Boolean).join(" · ");
  }

  /**
   * D-361: abre otra parte de un pedido de tienda repartido por bodega. En la
   * vista dividida la muestra en el panel; en la tabla la deja como resultado
   * de búsqueda, igual que buscarla por su número.
   */
  abrirPedidoRepartido(nroPedido: string): void {
    if (!nroPedido) return;
    const enLista = (this.orders || []).find((o: any) => o?.nroPedido === nroPedido);
    if (enLista && this.modoVista === 'split') {
      this.seleccionarPedidoDetalle(enLista);
      return;
    }
    this.ventasService.searchOrders(nroPedido).subscribe({
      next: (res: any) => {
        const lista = Array.isArray(res) ? res : res ? [res] : [];
        const pedido = lista.find((p: any) => p?.nroPedido === nroPedido);
        if (!pedido) {
          this.toastrService.warning(`No encontramos el pedido ${nroPedido}. Búscalo por su número.`, 'Pedido repartido');
          return;
        }
        if (this.modoVista === 'split') this.seleccionarPedidoDetalle(pedido);
        else this.selectOrder(pedido);
      },
      error: () => this.toastrService.error(`No se pudo abrir el pedido ${nroPedido}. Intenta de nuevo.`, 'Pedido repartido'),
    });
  }

  /** Nombre completo del cliente para la lista y el panel. */
  getClienteNombre(pedido: any): string {
    if (!pedido?.cliente) return "Sin cliente";
    const nombre = `${pedido.cliente.nombres_completos || ""} ${pedido.cliente.apellidos_completos || ""}`.trim();
    return nombre || "Sin cliente";
  }

  /** Inicial para el avatar. */
  getAvatarInitial(nombre: string): string {
    const s = (nombre || "").trim();
    return s ? s.charAt(0).toUpperCase() : "?";
  }

  /** Color determinístico del avatar según la inicial. */
  getAvatarColor(nombre: string): string {
    const s = (nombre || "?").trim() || "?";
    const idx = s.charCodeAt(0) % this.avatarPalette.length;
    return this.avatarPalette[idx];
  }

  /** Urgencia por pedido (misma lógica que getPedidosUrgentesCount, pero individual). */
  isPedidoUrgente(pedido: any): boolean {
    const estadosNoCompletados = [
      "SinProducir", "EnProduccion", "ProducidoParcialmente",
      "ProducidoTotalmente", "Empacado", "ParaDespachar", "Despachado",
    ];
    if (!pedido || !estadosNoCompletados.includes(pedido.estadoProceso)) return false;
    if (!pedido.fechaEntrega) return false;
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const manana = new Date(hoy); manana.setDate(manana.getDate() + 1);
    const fe = new Date(pedido.fechaEntrega); fe.setHours(0, 0, 0, 0);
    return fe.getTime() <= manana.getTime();
  }

  /**
   * Cuántos hitos del progreso (Producido → Empacado → Despachado → Entregado)
   * están completos (0..4). -1 = rechazado. Alimenta la línea de tiempo del panel.
   */
  getProgresoCompletados(estadoProceso: string): number {
    switch (estadoProceso) {
      case "Entregado":
      case "Cerrado":
        return 4;
      case "Despachado":
        return 3;
      case "Empacado":
      case "ParaDespachar":
        return 2;
      case "ProducidoTotalmente":
        return 1;
      case "Rechazado":
        return -1;
      default:
        return 0; // SinProducir, EnProduccion, ProducidoParcialmente
    }
  }

  /** Cambio de página desde el p-paginator del panel de lista (equivale a onLazyLoad). */
  onSplitPageChange(event: any): void {
    this.loadLazy({ first: event.first, rows: event.rows } as LazyLoadEvent);
  }

  /**
   * Conteo de pedidos por estado de proceso
   * Usa métricas del backend si están disponibles (más preciso, incluye todos los pedidos)
   * Mejorado 2025.11.24 - Usa métricas individuales del backend
   */
  getProcesoCount(proceso: string): number {
    // Si hay métricas del backend, usarlas (más preciso)
    if (this.backendMetrics) {
      // Mapear estados de proceso a las métricas individuales del backend
      const metricMap: { [key: string]: string } = {
        'SinProducir': 'sinProducir',
        'EnProduccion': 'enProduccionIndividual',
        'ProducidoTotalmente': 'producidoTotalmente',
        'ProducidoParcialmente': 'producidoParcialmente',
        'Empacado': 'empacados',
        'Despachado': 'enRuta',
        'ParaDespachar': 'paraDespachar',
        'Entregado': 'entregados',
        'Cerrado': 'cerrados',
        // Estados de proceso faltantes
        'Rechazado': 'rechazadosProceso',
        'EnDespacho': 'enDespacho',
        'Producido': 'producido',
        // Estados de Dropshipping
        'SolicitadoProveedor': 'solicitadoProveedor',
        'AceptadoProveedor': 'aceptadoProveedor',
        'RechazadoProveedor': 'rechazadoProveedor',
        'DespachadoProveedor': 'despachadoProveedor',
        'EnTransitoProveedor': 'enTransitoProveedor'
      };
      
      const metricKey = metricMap[proceso];
      if (metricKey && this.backendMetrics[metricKey] !== undefined) {
        return this.backendMetrics[metricKey];
      }
      
      // Fallback a métricas agrupadas si no hay individuales
      const fallbackMap: { [key: string]: string } = {
        'SinProducir': 'enProduccion',
        'EnProduccion': 'enProduccion',
        'ProducidoTotalmente': 'enProduccion',
        'ProducidoParcialmente': 'enProduccion',
      };
      const fallbackKey = fallbackMap[proceso];
      if (fallbackKey && this.backendMetrics[fallbackKey] !== undefined) {
        return this.backendMetrics[fallbackKey];
      }
    }
    
    // Fallback: calcular localmente (solo sobre pedidos paginados)
    return this.getFilteredOrders().filter(
      (pedido) => pedido.estadoProceso === proceso,
    ).length;
  }

  /**
   * Obtener total de pedidos (usa métricas del backend si están disponibles)
   */
  /** Cancelados + rechazados (por el pago) que la tarjeta TOTAL SÍ incluye. */
  getCaidosCount(): number {
    const m = this.backendMetrics || {};
    return (Number(m.cancelados) || 0) + (Number(m.rechazados) || 0);
  }

  /** "entrega" o "creación", para el subtítulo del encabezado. */
  get nombreFechaFiltro(): string {
    return this.tipoFechaFiltroActual === "fechaCreacion" ? "creación" : "entrega";
  }

  getTotalPedidos(): number {
    // Si hay métricas del backend, usar el total (más preciso, incluye todos los pedidos)
    if (this.backendMetrics && this.backendMetrics.totalPedidos !== undefined) {
      return this.backendMetrics.totalPedidos;
    }
    // Fallback: usar el total de registros paginados o la longitud de orders
    return this.totalRecords || this.orders?.length || 0;
  }

  /**
   * Conteo de pedidos revisados para producción
   */
  getRevisadosCount(): number {
    return this.getFilteredOrders().filter(
      (pedido) =>
        pedido.revisadoParaProduccion && pedido.revisadoParaProduccion !== "",
    ).length;
  }

  /**
   * Conteo de pedidos no revisados para producción
   */
  getNoRevisadosCount(): number {
    return this.getFilteredOrders().filter(
      (pedido) =>
        !pedido.revisadoParaProduccion || pedido.revisadoParaProduccion === "",
    ).length;
  }

  /**
   * ===== MÉTRICAS COMERCIALES/FINANCIERAS =====
   */

  /**
   * Conteo de pedidos pendientes de pago
   * Incluye estados: Pendiente y Pospendiente
   * Usa métricas del backend si están disponibles
   * Mejorado 2025.11.24 - Usa métricas del backend
   */
  getPendientesPagoCount(): number {
    // Si hay métricas del backend, usarlas (más preciso)
    if (this.backendMetrics && this.backendMetrics.pendientesPago !== undefined) {
      return this.backendMetrics.pendientesPago;
    }
    
    // Fallback: Calcular localmente sobre pedidos paginados
    return this.getFilteredOrders().filter(
      (pedido) =>
        pedido.estadoPago === "Pendiente" ||
        pedido.estadoPago === "Pospendiente",
    ).length;
  }

  /**
   * Conteo de pedidos con pago aprobado creados hoy
   * KPI de conversión diaria
   * Usa métricas del backend si están disponibles
   */
  getPagosAprobadosHoyCount(): number {
    // Priorizar métricas del backend
    if (this.backendMetrics?.aprobadosHoy != null) {
      return this.backendMetrics.aprobadosHoy;
    }
    // Fallback: cálculo local (solo página actual)
    const hoyStr = new Date().toISOString().split('T')[0];

    return this.getFilteredOrders().filter((pedido) => {
      if (pedido.estadoPago !== "Aprobado") {
        return false;
      }

      if (!pedido.fechaCreacion) {
        return false;
      }

      let fechaPedidoStr: string;
      if (typeof pedido.fechaCreacion === 'string') {
        fechaPedidoStr = pedido.fechaCreacion.substring(0, 10);
      } else {
        fechaPedidoStr = new Date(pedido.fechaCreacion).toISOString().split('T')[0];
      }
      return fechaPedidoStr === hoyStr;
    }).length;
  }

  /**
   * Suma del valor total de pedidos creados hoy
   * Métrica financiera diaria
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getVentasDelDia(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.ventasDelDia != null) {
      return this.backendMetrics.ventasDelDia;
    }
    // Fallback: cálculo local (solo página actual)
    const hoyStr = new Date().toISOString().split('T')[0]; // "2025-12-02"

    return this.getFilteredOrders()
      .filter((pedido) => {
        if (!pedido.fechaCreacion) {
          return false;
        }
        // Normalizar fecha del pedido a YYYY-MM-DD
        let fechaPedidoStr: string;
        if (typeof pedido.fechaCreacion === 'string') {
          fechaPedidoStr = pedido.fechaCreacion.substring(0, 10);
        } else {
          fechaPedidoStr = new Date(pedido.fechaCreacion).toISOString().split('T')[0];
        }
        return fechaPedidoStr === hoyStr;
      })
      .reduce((acc, pedido) => acc + (pedido.totalPedidoSinDescuento || 0), 0);
  }

  /**
   * Valor promedio por pedido (Ticket Promedio)
   * Indicador de valor por transacción
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getTicketPromedio(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalBruto != null && this.backendMetrics?.totalPedidos > 0) {
      return this.backendMetrics.totalBruto / this.backendMetrics.totalPedidos;
    }
    // Fallback: cálculo local (solo página actual)
    const pedidos = this.getFilteredOrders();

    if (pedidos.length === 0) {
      return 0;
    }

    const total = pedidos.reduce(
      (acc, pedido) => acc + (pedido.totalPedidoSinDescuento || 0),
      0,
    );

    return total / pedidos.length;
  }

  /**
   * Conteo de pedidos urgentes
   * Pedidos con fecha de entrega hoy o mañana que no están completados
   * Usa métricas del backend si están disponibles
   */
  getPedidosUrgentesCount(): number {
    // Priorizar métricas del backend
    if (this.backendMetrics?.pedidosUrgentes != null) {
      return this.backendMetrics.pedidosUrgentes;
    }
    // Fallback: cálculo local (solo página actual)
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const manana = new Date(hoy);
    manana.setDate(manana.getDate() + 1);

    return this.getFilteredOrders().filter((pedido) => {
      const estadosNoCompletados = [
        "SinProducir",
        "EnProduccion",
        "ProducidoParcialmente",
        "ProducidoTotalmente",
        "Empacado",
        "ParaDespachar",
        "Despachado",
      ];

      if (!estadosNoCompletados.includes(pedido.estadoProceso)) {
        return false;
      }

      if (!pedido.fechaEntrega) {
        return false;
      }

      const fechaEntrega = new Date(pedido.fechaEntrega);
      fechaEntrega.setHours(0, 0, 0, 0);

      return fechaEntrega.getTime() <= manana.getTime();
    }).length;
  }

  /**
   * Conteo de pedidos con anticipo pendiente
   * Pedidos con saldo por pagar después de anticipo
   * Usa métricas del backend si están disponibles
   */
  getAnticiposPendientesCount(): number {
    // Priorizar métricas del backend
    if (this.backendMetrics?.anticiposPendientes != null) {
      return this.backendMetrics.anticiposPendientes;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().filter((pedido) => {
      const tieneAnticipo = pedido.anticipo && pedido.anticipo > 0;
      // Ticket 1741: un saldo menor a $1 ya cuenta como pagado (tolerancia de Tesorería).
      const tieneSaldoPendiente =
        pedido.faltaPorPagar && pedido.faltaPorPagar >= 1;
      return tieneAnticipo && tieneSaldoPendiente;
    }).length;
  }

  /**
   * Conteo de pedidos con descuento aplicado
   * Monitoreo de estrategia promocional
   * Usa métricas del backend si están disponibles
   */
  getPedidosConDescuentoCount(): number {
    // Priorizar métricas del backend
    if (this.backendMetrics?.pedidosConDescuento != null) {
      return this.backendMetrics.pedidosConDescuento;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().filter(
      (pedido) => pedido.totalDescuento && pedido.totalDescuento > 0,
    ).length;
  }

  /**
   * Maneja el click en las métricas breadcrumb para aplicar filtros
   */
  onMetricClick(estado: string): void {
    // Limpiar filtros previos en la tabla si existe
    if (this.table) {
      this.table.clear();
    }

    if (estado === "all") {
      // Limpiar todos los filtros de estado
      this.quickFilters.estadoProceso = "all";
    } else if (estado === "revisados") {
      // Filtro de revisados
      this.toastrService.info(
        "Filtro de revisados - Próximamente",
        "Información",
      );
      return;
    } else if (estado === "noRevisados") {
      // Filtro de no revisados
      this.toastrService.info(
        "Filtro de no revisados - Próximamente",
        "Información",
      );
      return;
    } else if (estado === "pendientesPago") {
      // Filtrar pedidos pendientes de pago
      if (this.table) {
        this.table.filter(["Pendiente", "Pospendiente"], "estadoPago", "in");
      }
      this.toastrService.info(
        `Filtrando ${this.getPendientesPagoCount()} pedidos pendientes de pago`,
        "Filtro Aplicado",
      );
      return;
    } else if (estado === "aprobadosHoy") {
      // Filtrar pedidos aprobados hoy
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);

      const pedidosAprobadosHoy = this.orders.filter((pedido) => {
        if (pedido.estadoPago !== "Aprobado") return false;
        if (!pedido.fechaCreacion) return false;

        const fechaPedido = new Date(pedido.fechaCreacion);
        fechaPedido.setHours(0, 0, 0, 0);

        return fechaPedido.getTime() === hoy.getTime();
      });

      // Aplicar filtro combinado: estado de pago y fecha
      if (this.table) {
        this.table.filter("Aprobado", "estadoPago", "equals");
      }

      this.toastrService.success(
        `Mostrando ${pedidosAprobadosHoy.length} pedidos aprobados hoy`,
        "Filtro Aplicado",
      );
      return;
    } else if (estado === "urgentes") {
      // Filtrar pedidos urgentes (entrega hoy o mañana, no completados)
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const manana = new Date(hoy);
      manana.setDate(manana.getDate() + 1);

      // Definir estados no completados fuera del filter para reutilizar
      const estadosNoCompletados = [
        "SinProducir",
        "EnProduccion",
        "ProducidoParcialmente",
        "ProducidoTotalmente",
        "Empacado",
        "ParaDespachar",
        "Despachado",
      ];

      const pedidosUrgentes = this.orders.filter((pedido) => {
        if (!estadosNoCompletados.includes(pedido.estadoProceso)) return false;
        if (!pedido.fechaEntrega) return false;

        const fechaEntrega = new Date(pedido.fechaEntrega);
        fechaEntrega.setHours(0, 0, 0, 0);

        return fechaEntrega.getTime() <= manana.getTime();
      });

      if (this.table) {
        this.table.filter(estadosNoCompletados, "estadoProceso", "in");
      }

      this.toastrService.warning(
        `${pedidosUrgentes.length} pedidos urgentes requieren atención inmediata`,
        "Pedidos Urgentes",
        { timeOut: 5000 },
      );
      return;
    } else if (estado === "anticipoPendiente") {
      // Filtrar pedidos con anticipo pendiente
      const pedidosConAnticipo = this.orders.filter((pedido) => {
        return (
          pedido.anticipo &&
          pedido.anticipo > 0 &&
          pedido.faltaPorPagar &&
          pedido.faltaPorPagar >= 1
        );
      });

      // Mostrar solo estos pedidos usando un filtro custom
      this.toastrService.info(
        `Mostrando ${pedidosConAnticipo.length} pedidos con saldo pendiente`,
        "Filtro Aplicado",
      );

      // No hay un campo directo para filtrar, se debe implementar lógica personalizada
      // Por ahora solo notificar
      return;
    } else if (estado === "conDescuento") {
      // Filtrar pedidos con descuento
      const pedidosConDescuento = this.orders.filter(
        (pedido) => pedido.totalDescuento && pedido.totalDescuento > 0,
      );

      this.toastrService.info(
        `Mostrando ${pedidosConDescuento.length} pedidos con descuento aplicado`,
        "Filtro Aplicado",
      );
      return;
    } else {
      // Aplicar filtro por estado de proceso (estados estándar)
      this.quickFilters.estadoProceso = estado;
      // Actualizar el servicio compartido de filtros
      this.sharedFilterService.updateFilterState({ estadoProceso: estado });
    }

    // Refrescar los datos con el nuevo filtro (forzado: acción de filtro del usuario)
    this.refrescarDatos(true);
  }

  /**
   * Conteo de pedidos validados
   */
  getValidacionCount(): number {
    return this.getFilteredOrders().filter(
      (pedido) => pedido.validacion === true,
    ).length;
  }

  /**
   * Conteo de clientes únicos en los pedidos filtrados
   */
  getClientesUnicos(): number {
    const clientesUnicos = new Set();
    this.getFilteredOrders().forEach((pedido) => {
      if (pedido.cliente && pedido.cliente.documento) {
        clientesUnicos.add(pedido.cliente.documento);
      }
    });
    return clientesUnicos.size;
  }

  /**
   * Conteo de ciudades únicas en los pedidos filtrados
   */
  getCiudadesUnicas(): number {
    const ciudadesUnicas = new Set();
    this.getFilteredOrders().forEach((pedido) => {
      if (pedido.envio && pedido.envio.ciudad) {
        ciudadesUnicas.add(pedido.envio.ciudad);
      }
    });
    return ciudadesUnicas.size;
  }

  /**
   * Conteo de vendedores únicos en los pedidos filtrados
   */
  getVendedoresUnicos(): number {
    const vendedoresUnicos = new Set();
    this.getFilteredOrders().forEach((pedido) => {
      if (pedido.asesorAsignado && pedido.asesorAsignado.name) {
        vendedoresUnicos.add(pedido.asesorAsignado.name);
      }
    });
    return vendedoresUnicos.size;
  }

  /**
   * Total valor bruto de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateValorBruto(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalBruto != null) {
      return this.backendMetrics.totalBruto;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce(
      (acc, pedido: any) => acc + (pedido.totalPedidoSinDescuento || 0),
      0,
    );
  }

  /**
   * Total descuento de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateDescuento(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalDescuentos != null) {
      return this.backendMetrics.totalDescuentos;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce(
      (acc, pedido: any) => acc + (pedido.totalDescuento || 0),
      0,
    );
  }

  /**
   * Total envío de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateEnvio(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalEnvio != null) {
      return this.backendMetrics.totalEnvio;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce(
      (acc, pedido: any) => acc + (pedido.totalEnvio || 0),
      0,
    );
  }

  /**
   * Total subtotal de pedidos filtrados (solo productos, sin envío)
   * Consistente con getSubtotalConDomicilio y el PDF
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateSubtotal(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalSubtotal != null) {
      return this.backendMetrics.totalSubtotal;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce((acc, pedido: any) => {
      // Subtotal = solo productos (sin envío, sin descuento)
      const subtotalProductos = this.getSubtotalConDomicilio(pedido);
      return acc + subtotalProductos;
    }, 0);
  }

  /**
   * Retorna el subtotal del pedido (valorBruto - descuento + envío)
   * @note subtotal ahora incluye el domicilio según la fórmula correcta
   */
  getSubtotalConDomicilio(pedido: any): number {
    // subtotal ya incluye: valorBruto - descuento + envío
    return Number(pedido.subtotal || 0);
  }

  /**
   * Total impuestos (IVA) de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateTotalImpuestos(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalImpuestos != null) {
      return this.backendMetrics.totalImpuestos;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce(
      (acc, pedido: any) => acc + (pedido.totalImpuesto || 0),
      0,
    );
  }

  /**
   * Total general de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateTotal(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalVentas != null) {
      return this.backendMetrics.totalVentas;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce(
      (acc, pedido: any) => acc + (pedido.totalPedididoConDescuento || 0),
      0,
    );
  }

  /**
   * Total anticipo de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateAnticipo(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.totalAnticipo != null) {
      return this.backendMetrics.totalAnticipo;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce((acc, pedido: any) => {
      // Calcular anticipo basado en PagosAsentados si existen
      const anticipoReal =
        pedido.PagosAsentados && pedido.PagosAsentados.length > 0
          ? pedido.PagosAsentados.reduce((sum, pago) => {
            // Para Wompi, verificar que no esté pendiente
            if (
              pago.formaPago?.toLowerCase().includes("wompi") &&
              pago.estadoVerificacion === "Pendiente"
            ) {
              return sum; // No sumar pagos de Wompi pendientes
            }
            // Considerar tanto valor como valorRegistrado
            const valorPago = pago.valor || pago.valorRegistrado || 0;
            return sum + valorPago;
          }, 0)
          : pedido.anticipo || 0;
      return acc + anticipoReal;
    }, 0);
  }

  /**
   * Total falta por pagar de pedidos filtrados
   * Usa métricas del backend si están disponibles (cubre todos los pedidos)
   */
  getFilteredCalculateFaltaPorPagar(): number {
    // Priorizar métricas del backend (más precisas, cubren todos los pedidos filtrados)
    if (this.backendMetrics?.porCobrar != null) {
      return this.backendMetrics.porCobrar;
    }
    // Fallback: cálculo local (solo página actual)
    return this.getFilteredOrders().reduce((acc, pedido: any) => {
      // Recalcular falta por pagar basado en pagos asentados
      const anticipoReal =
        pedido.PagosAsentados && pedido.PagosAsentados.length > 0
          ? pedido.PagosAsentados.reduce((sum, pago) => {
            // Para Wompi, verificar que no esté pendiente
            if (
              pago.formaPago?.toLowerCase().includes("wompi") &&
              pago.estadoVerificacion === "Pendiente"
            ) {
              return sum; // No sumar pagos de Wompi pendientes
            }
            // Considerar tanto valor como valorRegistrado
            const valorPago = pago.valor || pago.valorRegistrado || 0;
            return sum + valorPago;
          }, 0)
          : pedido.anticipo || 0;
      const faltaPorPagar =
        (pedido.totalPedididoConDescuento || 0) - anticipoReal;
      return acc + Math.max(0, faltaPorPagar); // Evitar valores negativos
    }, 0);
  }

  pdfOrder(content, order: Pedido) {
    // ✅ FIX: Capturar scroll y aplicar posición fija con offset para prevenir salto visual
    const scrollY = window.scrollY;
    this.scrollStack.push(scrollY);
    document.body.style.top = `-${scrollY}px`;

    // 🔄 CRÍTICO: Actualizar valores del pedido ANTES de generar PDF
    // Esto asegura que el PDF muestre los valores más recientes
    const pedidoActualizado = this.actualizarPedidoParaPDF(order);
    this.pedidoSeleccionado = pedidoActualizado;

    // ✅ Ahora generar PDF con pedido ACTUALIZADO
    this.htmlModal = this.paymentService.getHtmlContent(
      pedidoActualizado, // ← Pedido con valores actualizados
      this.isFromProduction,
    );
    // Ticket 1053: si los maestros aún no cargaban, reemplazar el aviso cuando lleguen.
    if (this.paymentService.esHtmlDeEspera(this.htmlModal)) {
      this.paymentService.getHtmlContentAsync(pedidoActualizado, this.isFromProduction)
        .then((h) => { if (h) this.htmlModal = h; });
    }

    // Registrar la fecha/hora de impresión solo cuando se usa desde producción
    if (this.isFromProduction) {
      const now = new Date().toISOString();
      order.ultimaImpresion = now;
      this.ventasService.editOrder(order, { exigirVersion: true }).subscribe({
        next: () => {
          // Opcional: mostrar notificación de éxito
          this.toastrService.success(
            "Fecha de impresión registrada",
            "Pedido actualizado",
          );
        },
        error: () => {
          this.toastrService.error(
            "No se pudo actualizar la fecha de impresión",
            "Error",
          );
        },
      });
    }
    this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          // ✅ FIX: Restaurar posición del body antes de hacer scroll
          document.body.style.top = "";
          this.htmlModal = null;
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          // ✅ FIX: Restaurar posición del body antes de hacer scroll
          document.body.style.top = "";
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
      );
  }

  produceOrder(order: Pedido) {
    this.producirPedido.emit(order);

    // No refrescar aquí con timeout arbitrario
    // El componente padre debe llamar a refrescarDatos() cuando termine
  }

  /**
   * Genera una Orden de Venta profesional para el pedido seleccionado
   * MODIFICADO: Ahora genera el PDF directamente del DOM (igual que despachos)
   * @param order - El pedido para el cual generar la orden de venta
   */
  /**
   * Ticket 1194: la orden de venta se abre en un modal (igual que "Generar PDF
   * del pedido"), con vista previa, Imprimir y Descargar. Antes se pintaba en
   * una plantilla oculta al pie de la página, que se veía un instante, y luego
   * abría el PDF en otra pestaña.
   */
  generarOrdenVenta(order: Pedido): void {
    if (!order) {
      this.toastrService.error('No se ha seleccionado un pedido', 'Error');
      return;
    }
    const pedidoActualizado = this.actualizarPedidoParaPDF(order);
    const ref = this.modalService.open(OrdenVentaComponent, {
      size: 'xl',
      scrollable: true,
      centered: true,
      backdrop: 'static',
    });
    (ref.componentInstance as OrdenVentaComponent).pedido = pedidoActualizado;
  }

  /**
   * Obtiene el nombre de la empresa actual
   */
  getNombreEmpresa(): string {
    const userInfo = JSON.parse(localStorage.getItem('userInfo') || '{}');
    return userInfo?.companyInformation?.companyName || 'KATUQ';
  }

  /**
   * 🔄 MÉTODO AUXILIAR: Actualizar pedido antes de generar PDF
   * Asegura que todos los valores estén sincronizados
   */
  private actualizarPedidoParaPDF(order: Pedido): Pedido {
    // Clonar el pedido para no modificar el original
    const pedidoActualizado = { ...order };

    // Sincronizar forma de entrega entre pedido y carrito
    this.sincronizarFormaEntrega(pedidoActualizado);

    // Actualizar valores usando el servicio
    this.actualizarValoresPedido(pedidoActualizado);

    console.log("📊 PDF - Pedido actualizado antes de generar:", {
      nroPedido: pedidoActualizado.nroPedido,
      formaEntrega: pedidoActualizado.formaEntrega,
      totalPedidoSinDescuento: pedidoActualizado.totalPedidoSinDescuento,
      totalEnvio: pedidoActualizado.totalEnvio,
      totalDescuento: pedidoActualizado.totalDescuento,
      totalPedididoConDescuento: pedidoActualizado.totalPedididoConDescuento,
    });

    return pedidoActualizado;
  }

  /**
   * 🔄 SINCRONIZA la forma de entrega entre el pedido y el carrito
   * Asegura que ambos tengan la misma información para el PDF
   * También maneja el costo de envío según la forma de entrega
   */
  private sincronizarFormaEntrega(pedido: Pedido): void {
    if (!pedido.carrito || pedido.carrito.length === 0) {
      return;
    }

    console.log("🔄 SINCRONIZACIÓN - Estado inicial:", {
      nroPedido: pedido.nroPedido,
      formaEntregaPedido: pedido.formaEntrega,
      formaEntregaCarrito:
        pedido.carrito[0]?.configuracion?.datosEntrega?.formaEntrega,
      totalEnvio: pedido.totalEnvio,
    });

    // Obtener la forma de entrega más reciente del carrito
    const formasEntregaCarrito = pedido.carrito
      .map((item) => item.configuracion?.datosEntrega?.formaEntrega)
      .filter((forma) => forma && forma.trim() !== "");

    let formaEntregaFinal = "";

    // Si hay formas de entrega en el carrito, usar la primera no vacía
    if (formasEntregaCarrito.length > 0) {
      formaEntregaFinal = formasEntregaCarrito[0];

      // Actualizar el pedido con la forma de entrega del carrito
      pedido.formaEntrega = formaEntregaFinal;

      // Asegurar que todos los items del carrito tengan la misma forma de entrega
      pedido.carrito.forEach((item) => {
        if (item.configuracion?.datosEntrega) {
          item.configuracion.datosEntrega.formaEntrega = formaEntregaFinal;
        }
      });

      console.log(
        "🔄 SINCRONIZACIÓN - Forma de entrega sincronizada desde carrito:",
        {
          nroPedido: pedido.nroPedido,
          formaEntrega: formaEntregaFinal,
          itemsActualizados: pedido.carrito.length,
        },
      );
    }
    // Si el pedido tiene forma de entrega pero el carrito no, sincronizar hacia el carrito
    else if (pedido.formaEntrega) {
      formaEntregaFinal = pedido.formaEntrega;

      pedido.carrito.forEach((item) => {
        if (item.configuracion?.datosEntrega) {
          item.configuracion.datosEntrega.formaEntrega = pedido.formaEntrega;
        }
      });

      console.log(
        "🔄 SINCRONIZACIÓN - Forma de entrega sincronizada desde pedido:",
        {
          nroPedido: pedido.nroPedido,
          formaEntrega: pedido.formaEntrega,
          itemsActualizados: pedido.carrito.length,
        },
      );
    }

    // 🚚 MANEJO DEL COSTO DE ENVÍO Y DATOS DE ENVÍO según la forma de entrega
    if (
      formaEntregaFinal &&
      formaEntregaFinal.toLowerCase().includes("recoge")
    ) {
      // Si es "recoge en tienda", el costo de envío debe ser 0
      if (pedido.totalEnvio && pedido.totalEnvio > 0) {
        console.log(
          "🚚 SINCRONIZACIÓN - Cambiando costo de envío a 0 para recoge en tienda:",
          {
            nroPedido: pedido.nroPedido,
            formaEntrega: formaEntregaFinal,
            totalEnvioAnterior: pedido.totalEnvio,
            totalEnvioNuevo: 0,
          },
        );

        pedido.totalEnvio = 0;

        // Recalcular totales del pedido
        this.recalcularTotalesPedido(pedido);
      }

      // 📦 ACTUALIZAR DATOS DE ENVÍO para "recoge en tienda"
      // Establecer todos los campos como N/A excepto alias y ciudad
      if (!pedido.envio) {
        pedido.envio = {} as any;
      }

      // Preservar la ciudad actual si existe, de lo contrario usar N/A
      const ciudadActual = pedido.envio.ciudad || "N/A";

      // Establecer datos de envío según el formato requerido para recoge en tienda
      pedido.envio = {
        ...pedido.envio,
        nombres: "N/A",
        apellidos: "N/A",
        alias: "Recoge",
        direccionEntrega: "N/A",
        nombreUnidad: "N/A",
        especificacionesInternas: "N/A",
        departamento: "N/A",
        ciudad: ciudadActual, // Mantener la ciudad actual
        barrio: "N/A",
        codigoPV: "N/A",
        indicativoCel: "N/A",
        celular: "N/A",
        indicativoOtroNumero: "N/A",
        otroNumero: "N/A",
        zonaCobro: "N/A",
        observaciones: "N/A",
        pais: pedido.envio.pais || "N/A",
        valorZonaCobro: 0,
      };

      console.log(
        "📦 SINCRONIZACIÓN - Datos de envío actualizados para recoge en tienda:",
        {
          nroPedido: pedido.nroPedido,
          formaEntrega: formaEntregaFinal,
          datosEnvio: pedido.envio,
        },
      );
    }

    console.log("🔄 SINCRONIZACIÓN - Estado final:", {
      nroPedido: pedido.nroPedido,
      formaEntregaPedido: pedido.formaEntrega,
      formaEntregaCarrito:
        pedido.carrito[0]?.configuracion?.datosEntrega?.formaEntrega,
      totalEnvio: pedido.totalEnvio,
    });
  }

  /**
   * 🧮 RECALCULA los totales del pedido después de cambiar el costo de envío
   * Fórmula consistente con PaymentService y orderCalculationService
   */
  private recalcularTotalesPedido(pedido: Pedido): void {
    if (!pedido) return;

    // 1. Obtener subtotal SOLO de productos (sin IVA, sin envío)
    // Usar checkPriceScale para aplicar correctamente precios por volumen
    const subtotalProductos = this.checkPriceScale(pedido as any);
    const totalEnvio = Number(pedido.totalEnvio) || 0;

    // 2. Valor Bruto (totalPedidoSinDescuento) = SOLO productos (sin envío)
    pedido.totalPedidoSinDescuento = subtotalProductos;

    // 3. Calcular descuento SOLO sobre productos (NO sobre envío)
    // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
    const descuento = this.descuentoDelPedido(pedido, subtotalProductos);
    if (pedido.porceDescuento || this.tieneDescuentoLinea(pedido)) pedido.totalDescuento = descuento;

    // 4. Subtotal = valorBruto - descuento + envío (INCLUYE domicilio)
    pedido.subtotal = subtotalProductos - descuento + totalEnvio;

    // 5. Recalcular IVA (incluye IVA del envío, con descuento aplicado internamente)
    const ivaResultTotales = this.checkIVAPrice(pedido);
    const totalImpuesto = this.ivaCalculadoOGuardado(ivaResultTotales, pedido);
    pedido.totalImpuesto = totalImpuesto;

    // 6. Total = subtotal + IVA (envío ya está incluido en subtotal)
    pedido.totalPedididoConDescuento = pedido.subtotal + totalImpuesto;

    // 7. Calcular falta por pagar
    pedido.faltaPorPagar = Math.max(0, pedido.totalPedididoConDescuento - (Number(pedido.anticipo) || 0));

    console.log("🧮 RECÁLCULO - Totales actualizados:", {
      nroPedido: pedido.nroPedido,
      subtotalProductos,
      totalEnvio,
      descuento,
      subtotal: pedido.subtotal,
      totalImpuesto,
      totalFinal: pedido.totalPedididoConDescuento,
      faltaPorPagar: pedido.faltaPorPagar,
    });
  }

  /**
   * 🚚 RECALCULA el envío y totaliza el pedido usando la misma lógica que el PDF
   * Asegura consistencia entre la tabla y el PDF
   *
   * NOTA: Si el backend ya calculó los totales (_calculadoEnBackend = true),
   * NO se debe llamar este método para evitar sobrescribir la fórmula correcta.
   */
  private recalcularEnvioYTotalizarPedido(order: Pedido): void {
    if (!order) return;

    // Guard: Si el backend ya calculó los totales y no hay precios especiales, no recalcular
    if (!this.necesitaRecalculoFrontend(order)) {
      return;
    }

    // Asignar pedido al servicio de utilidades
    this.pedidoUtilService.pedido = order;

    // Sincronizar forma de entrega antes de recalcular envío
    this.sincronizarFormaEntrega(order);

    // 🔍 DETECTAR CAMBIOS EN FORMA DE ENTREGA
    const tieneDomicilio = (order.carrito ?? []).some((car) => {
      const forma = car?.configuracion?.datosEntrega?.formaEntrega || "";
      return forma.toLowerCase().includes("domicilio");
    });

    // 🔄 SINCRONIZAR ENVÍO CON FORMA DE ENTREGA ACTUAL
    let costoEnvioAnterior = order.totalEnvio || 0;
    let costoEnvioNuevo = 0;

    // Asegurar que allBillingZone esté disponible
    const billingZones = this.allBillingZone ||
      JSON.parse(sessionStorage.getItem("allBillingZone") || "[]");

    if (tieneDomicilio && order.envio?.zonaCobro) {
      try {
        costoEnvioNuevo = Number(
          this.pedidoUtilService.getShippingCost(billingZones),
        );
        // Ticket 1593: si la zona del pedido ya no está en la tabla de zonas (pedidos viejos), el
        // cálculo da 0; se respeta el envío guardado en vez de borrarlo en pantalla y en los totales.
        if (!(costoEnvioNuevo > 0) && Number(costoEnvioAnterior) > 0) {
          costoEnvioNuevo = Number(costoEnvioAnterior);
        }
        order.totalEnvio = costoEnvioNuevo;

        console.log("🚚 RECÁLCULO ENVÍO - Envío domicilio detectado:", {
          nroPedido: order.nroPedido,
          costoAnterior: costoEnvioAnterior,
          costoNuevo: costoEnvioNuevo,
          formaEntrega: "Domicilio",
          zonaCobro: order.envio.zonaCobro,
        });
      } catch (e) {
        console.warn("No se pudo calcular el costo de envío:", e);
        order.totalEnvio = 0;
        costoEnvioNuevo = 0;
      }
    } else {
      // Recoge en tienda o sin zona de cobro
      if (order.totalEnvio !== 0) {
        console.log(
          "🚚 RECÁLCULO ENVÍO - Envío removido (recoge en tienda o sin zona):",
          {
            nroPedido: order.nroPedido,
            costoAnterior: costoEnvioAnterior,
            formaEntrega: order.formaEntrega,
          },
        );
      }
      order.totalEnvio = 0;
      costoEnvioNuevo = 0;
    }

    // 🔄 RECALCULAR TOTALES DEPENDIENTES - Fórmula consistente con PaymentService
    // 1. Obtener subtotal SOLO de productos (sin IVA, sin envío)
    // Usar checkPriceScale para aplicar correctamente precios por volumen
    const subtotalProductos = this.checkPriceScale(order);

    // 2. Valor Bruto (totalPedidoSinDescuento) = SOLO productos (sin envío)
    order.totalPedidoSinDescuento = subtotalProductos;

    // 3. Calcular descuento SOLO sobre productos (NO sobre envío)
    // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
    const descuento = this.descuentoDelPedido(order, subtotalProductos);
    if (order.porceDescuento || this.tieneDescuentoLinea(order)) order.totalDescuento = descuento;

    // 4. Subtotal = valorBruto - descuento + envío (INCLUYE domicilio)
    const envio = Number(order.totalEnvio || 0);
    order.subtotal = subtotalProductos - descuento + envio;

    // 5. Recalcular IVA (incluye IVA del envío, con descuento aplicado internamente)
    const ivaResultRecalc = this.checkIVAPrice(order);
    order.totalImpuesto = this.ivaCalculadoOGuardado(ivaResultRecalc, order);

    // 6. Total = subtotal + IVA (envío ya está incluido en subtotal)
    order.totalPedididoConDescuento = order.subtotal + order.totalImpuesto;

    // 7. Recalcular falta por pagar si hay anticipo
    const anticipo = Number(order.anticipo || 0);
    order.faltaPorPagar = Math.max(
      0,
      order.totalPedididoConDescuento - anticipo,
    );

    console.log("💰 RECÁLCULO ENVÍO - Totales actualizados:", {
      nroPedido: order.nroPedido,
      subtotalProductos,
      totalEnvio: order.totalEnvio,
      totalDescuento: descuento,
      totalImpuesto: order.totalImpuesto,
      subtotalFinal: order.subtotal,
      totalFinal: order.totalPedididoConDescuento,
      cambioEnvio: costoEnvioAnterior !== costoEnvioNuevo,
      formaEntrega: order.carrito?.map(
        (c) => c.configuracion?.datosEntrega?.formaEntrega,
      ),
    });
  }

  async convertirImagenesAbase64YGenerarPDF(DATA: HTMLElement) {
    const imagenes = DATA.querySelectorAll("img");
    const promesasDeConversion = Array.from(imagenes).map(async (img) => {
      const url = img.src;
      const base64 = await this.obtenerBase64DeImagen(url);
      img.src = base64;
    });

    await Promise.all(promesasDeConversion);

    // Ahora que todas las imágenes están convertidas y reemplazadas en DATA,
    // puedes proceder con html2canvas y jsPDF como antes.
    html2canvas(DATA, { useCORS: true, allowTaint: false, logging: true })
      .then((canvas) => {
        // El resto del código para generar el PDF sigue igual...
        const imgData = canvas.toDataURL("image/png");
        const pdf = new jsPDF("p", "mm", "a4");

        const imgWidth = 210; // Ancho de un A4 en mm
        const pageHeight = 295; // Altura de un A4 en mm
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let heightLeft = imgHeight;

        let position = 0;

        pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
          position = heightLeft - imgHeight;
          pdf.addPage();
          pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
          heightLeft -= pageHeight;
        }

        pdf.save(this.pedidoSeleccionado.nroPedido + ".pdf");
      })
      .catch((error) => {
        console.error("Error al generar PDF", error);
      });
  }

  async obtenerBase64DeImagen(url: string): Promise<string> {
    return fetch(url)
      .then((response) => response.blob())
      .then(
        (blob) =>
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          }),
      );
  }

  imprimirToPdf() {
    const htmlPdfEl = document.getElementById("htmlPdf");
    if (!htmlPdfEl) {
      this.toastrService.error("No hay contenido para imprimir", "Error");
      return;
    }
    let printContents = htmlPdfEl.innerHTML;
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = printContents;

    const h2Elements = tempDiv.querySelectorAll("h2");
    h2Elements.forEach((h2) => {
      const h3 = document.createElement("h3");
      h3.innerHTML = h2.innerHTML;
      Array.from(h2.attributes).forEach((attr) => {
        h3.setAttribute(attr.name, attr.value);
      });
      if (h2.parentNode) {
        h2.parentNode.replaceChild(h3, h2);
      }
    });

    const idsToRemove = ["Encabezado", "piepagina", "publicidad"];
    idsToRemove.forEach((id) => {
      const element: any = tempDiv.querySelector(`#${id}`);
      if (element && element.parentNode) {
        element.parentNode.removeChild(element);
      }
    });

    tempDiv.classList.add("texto-pequeno");
    printContents = tempDiv.innerHTML;

    this.closeOptionsModal();
    this.modalService.dismissAll();
    document.body.classList.remove("modal-open");
    this.loaderService.hide();

    const newWindow = window.open(
      "",
      "_blank",
      "width=800,height=600,scrollbars=yes,resizable=yes",
    );
    if (newWindow) {
      newWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>Pedido ${this.pedidoSeleccionado?.nroPedido || "PDF"}</title>
          <style>
            body {
              font-family: Arial, sans-serif;
              font-size: 12px;
              line-height: 1.2;
              margin: 0;
              padding: 20px;
              background: white;
            }
            .texto-pequeno {
              font-size: 10px;
            }
            @media print {
              body {
                padding: 0;
                margin: 0;
              }
            }
          </style>
          <script>
            window.onload = function() {
              // Auto-print después de cargar, pero sin bloquear la ventana padre
              setTimeout(function() {
                window.print();
              }, 100);
            };
          </script>
        </head>
        <body>
          ${printContents}
        </body>
        </html>
      `);
      newWindow.document.close();
      // Liberar la referencia inmediatamente para evitar bloqueos
      newWindow.focus();
    }
  }

  editDatosClientes(content, order: Pedido) {
    // Prevenir ejecución cuando está en modo producción
    if (this.isFromProduction) {
      return;
    }

    if (!this.canModifyBasicData(order)) {
      this.toastrService.warning(
        "No se pueden modificar los datos del cliente en pedidos entregados",
        "Pedido No Modificable",
      );
      return;
    }

    // Cerrar el modal de opciones primero
    this.closeOptionsModal();

    this.scrollStack.push(window.scrollY);
    this.clienteSeleccionado = order.cliente ?? ({} as Cliente);
    this.pedidoSeleccionado = order;
    this.initForms(this.clienteSeleccionado);
    setTimeout(() => {
      const modalRef = this.modalService.open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
        backdrop: "static", // 🔒 NUEVO: Prevenir cierre al hacer clic fuera del modal
        keyboard: false, // 🔒 NUEVO: Prevenir cierre con tecla ESC
      });
      this.refrescarClienteSeleccionado();
      modalRef.result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (reason == "Cross click") {
            return;
          }
          this.clienteSeleccionado = null as any;
          order.cliente = reason ?? order.cliente;
          this.editOrder(order);
        },
      );
    }, 100);
  }

  /**
   * D-406: el cliente embebido en el pedido puede estar desactualizado. Se
   * relee por documento para editar lo que hay en `clients` (el formulario
   * unificado recarga solo al cambiar `clienteData`).
   */
  private refrescarClienteSeleccionado(): void {
    const documento = this.clienteSeleccionado?.documento;
    // Ticket 1718 (OH MY STORE): un pedido de Shopify liga su ficha por `cd` y puede no tener
    // documento (el checkout no lo pide). Sin documento se relee por el cd del pedido.
    const cd = (this.clienteSeleccionado as any)?.cd;
    if (!documento && !cd) return;
    const consulta = documento ? { documento } : { cd };
    this.maestroService.getClientByDocument(consulta).subscribe({
      next: (res: any) => {
        const cliente = Array.isArray(res) ? res[0] : res;
        if (!cliente) return;
        const mismaFicha = documento
          ? cliente.documento && this.clienteSeleccionado?.documento === documento
          : cliente.cd === cd && (this.clienteSeleccionado as any)?.cd === cd;
        if (mismaFicha) {
          this.clienteSeleccionado = { ...this.clienteSeleccionado, ...cliente };
        }
      },
      error: () => { /* se edita con la copia del pedido */ },
    });
  }

  private editOrder(order: Pedido, skipEstadoPagoCheck = false) {
    this.prepararParaGuardar(order, skipEstadoPagoCheck);
    this.editOrderSubject.next(order);
  }

  /** Normaliza el pedido antes de guardarlo (entrega, forma de entrega, saldo). */
  private prepararParaGuardar(order: Pedido, skipEstadoPagoCheck = false) {
    if (order.carrito && order.carrito.length > 0) {
      const fechaEntrega =
        order.carrito?.[0]?.configuracion?.datosEntrega?.fechaEntrega;
      const horarioEntrega =
        order.carrito?.[0]?.configuracion?.datosEntrega?.horarioEntrega;
      const formaEntrega =
        order.carrito?.[0]?.configuracion?.datosEntrega?.formaEntrega;

      if (
        fechaEntrega &&
        (fechaEntrega as any).year &&
        (fechaEntrega as any).month &&
        (fechaEntrega as any).day
      ) {
        order.fechaEntrega = new Date(
          (fechaEntrega as any).year,
          (fechaEntrega as any).month - 1,
          (fechaEntrega as any).day,
        ).toISOString();
      }

      if (horarioEntrega) {
        order.horarioEntrega = horarioEntrega as any;
      }

      // Sincronizar forma de entrega entre pedido y carrito
      if (formaEntrega) {
        order.formaEntrega = formaEntrega;
      } else if (order.formaEntrega) {
        // Si el pedido tiene forma de entrega pero el carrito no, sincronizar hacia el carrito
        order.carrito.forEach((item) => {
          if (item.configuracion?.datosEntrega && order.formaEntrega) {
            item.configuracion.datosEntrega.formaEntrega = order.formaEntrega;
          }
        });
      }
    }

    // 🔄 Sincronizar forma de entrega y actualizar datos de envío si es necesario
    this.sincronizarFormaEntrega(order);

    // 🔄 Si el pedido estaba Aprobado pero el precio aumentó (p.ej. nuevo producto,
    // cambio de zona de envío, modificación de descuento), recalcular faltaPorPagar
    // desde los pagos reales y bajar a PreAprobado si queda saldo pendiente.
    // skipEstadoPagoCheck=true cuando el usuario cambia el estado manualmente.
    if (!skipEstadoPagoCheck && order.estadoPago === EstadoPago.Aprobado && (order.totalPedididoConDescuento || 0) > 0) {
      const anticipoRecalculado = (order.PagosAsentados || []).reduce((sum, pago) => {
        if (pago.formaPago?.toLowerCase().includes('wompi') && pago.estadoVerificacion === 'Pendiente') {
          return sum;
        }
        return sum + (pago.valor || pago.valorRegistrado || 0);
      }, 0);
      const faltaPorPagarRecalculado = Math.max(0, (order.totalPedididoConDescuento || 0) - anticipoRecalculado);
      if (faltaPorPagarRecalculado > 0) {
        // Ticket 1448: un pedido con la marca de crédito vuelve a Crédito, no a PreAprobado.
        order.estadoPago = order.credito?.fecha ? EstadoPago.Credito : EstadoPago.PreAprobado;
        order.anticipo = anticipoRecalculado;
        order.faltaPorPagar = faltaPorPagarRecalculado;
        console.log(`🔄 APROBADO → PREAPROBADO en editOrder - Pedido ${order.nroPedido}: faltaPorPagar=${faltaPorPagarRecalculado}`);
      }
    }

    // Log del payload que se envía al servicio
    console.log("📤 PAYLOAD EDIT ORDER:", {
      nroPedido: order.nroPedido,
      formaEntrega: order.formaEntrega,
      carritoFormaEntrega: order.carrito?.map((item) => ({
        referencia: item.producto?.identificacion?.referencia,
        formaEntrega: item.configuracion?.datosEntrega?.formaEntrega,
      })),
      payloadCompleto: order,
    });
  }

  /**
   * Ticket 1094: con Tesorería activa, el servidor no deja cambiar el estado de pago de
   * un pedido con pagos por verificar (ni a un rol sin permiso). Antes el cambio se
   * descartaba en silencio y la pantalla decía "actualizado".
   */
  private avisarBloqueoEstadoPago(
    bloqueo: { intento?: string; motivo?: string; porVerificar?: number },
    nota = "",
  ) {
    const valor = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 })
      .format(Number(bloqueo.porVerificar) || 0);
    const motivosCredito: { [k: string]: string } = {
      "credito-no-activo": "El estado Crédito todavía no está activo para tu empresa. Escríbenos por soporte y te lo activamos.",
      "credito-transicion-no-permitida": "Un pedido solo pasa a Crédito desde Pendiente, Preaprobado o Rechazado, y sin pagos por revisar.",
      "credito-solo-tesoreria": "Un pedido en Crédito solo lo cambia Tesorería, con un motivo. Los demás cambios del pedido sí se guardaron.",
    };
    const motivo = bloqueo.motivo && motivosCredito[bloqueo.motivo]
      ? motivosCredito[bloqueo.motivo]
      : bloqueo.motivo === "pagos-en-verificacion"
      ? `Este pedido tiene ${valor} en pagos por verificar en Tesorería. Mientras estén pendientes, el estado lo cambia Tesorería: aprueba o rechaza esos pagos en Finanzas → Tesorería y el pedido se actualiza solo.`
      : `Tu rol no puede pasar pedidos a ${bloqueo.intento || "ese estado"}. Pídeselo a Tesorería o a un administrador.`;
    Swal.fire({
      icon: "warning",
      title: "El estado de pago no cambió",
      text: nota ? `${motivo} ${nota}` : motivo,
      confirmButtonText: "Entendido",
      confirmButtonColor: "#5F3FE0",
    });
  }

  /**
   * Ticket 1455: con la bandera `motivoRechazoPago`, el servidor no deja cambiar el valor, la forma de pago ni el
   * comprobante de un pago ya revisado y lo avisa en `details.pagosEditBloqueados`. Devuelve el aviso, o '' si
   * no hubo nada bloqueado. Sin esto la pantalla diría «actualizado» y el pago seguiría igual.
   */
  private pagosNoCambiados(res: any): string {
    const bloqueados = res?.details?.pagosEditBloqueados;
    return Array.isArray(bloqueados) && bloqueados.length
      ? "Ese pago ya fue revisado por Tesorería: no se puede cambiar su valor, su forma de pago ni su comprobante. Anúlalo y registra uno nuevo."
      : "";
  }

  /**
   * Ticket 1448: al marcar Crédito, si el cliente no tiene cupo en su ficha se invita a escribirlo. Devuelve el cupo
   * (número), `null` si se sigue sin cupo (o el cliente ya tiene) o "volver" si la persona se arrepiente.
   */
  private async pedirCupoCredito(order: Pedido): Promise<number | null | "volver"> {
    const documento = order?.cliente?.documento;
    if (documento) {
      try {
        const res: any = await firstValueFrom(this.maestroService.getClientByDocument({ documento }));
        const ficha = Array.isArray(res) ? res[0] : res;
        if (Number(ficha?.creditLimit) > 0) return null;
      } catch {
        /* sin poder leer la ficha, se pregunta igual: el servidor no pisa un cupo que ya exista */
      }
    }
    const r = await Swal.fire({
      icon: "question",
      title: "Este cliente no tiene cupo de crédito",
      text: "Escribe el cupo y lo guardamos en la ficha del cliente. Un cliente con cupo se cuenta como empresarial.",
      input: "number",
      inputAttributes: { min: "1", step: "1" },
      inputPlaceholder: "Ej. 5000000",
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: "Guardar cupo y marcar Crédito",
      denyButtonText: "Marcar sin cupo",
      cancelButtonText: "Volver",
      confirmButtonColor: "#5F3FE0",
      inputValidator: (v) => (!v || Number(v) <= 0 ? "Escribe un valor mayor que cero" : undefined),
    });
    if (r.isConfirmed) return Math.round(Number(r.value));
    if (r.isDenied) return null;
    return "volver";
  }

  private avisarCupoPendiente(estado?: string) {
    const sinFicha = estado === "sin_ficha" || estado === "sin_documento";
    Swal.fire({
      icon: "info",
      title: "El pedido quedó en Crédito",
      text: (sinFicha ? "No encontramos la ficha de este cliente, así que no se guardó el cupo. Crea o completa la ficha del cliente." : "El cliente sigue sin cupo de crédito. Pídele a un administrador que lo escriba en la ficha del cliente."),
      confirmButtonText: "Entendido",
      confirmButtonColor: "#5F3FE0",
    });
  }

  private avisarPagosNoCambiados(texto: string) {
    Swal.fire({
      icon: "warning",
      title: "El pago no se cambió",
      text: texto,
      confirmButtonText: "Entendido",
      confirmButtonColor: "#5F3FE0",
    });
  }

  // NUEVO MÉTODO SEGURO: Solo actualizar notas sin tocar carrito
  private updateNotasOnly(order: Pedido) {
    // VERIFICACIÓN DE INTEGRIDAD ANTES DE ENVIAR
    if (!order.carrito || order.carrito.length === 0) {
      console.error("🚨 ABORT: Carrito vacío, no se actualizará nada");
      Swal.fire({
        icon: "error",
        title: "Error Crítico",
        text: "El pedido no tiene productos. No se puede actualizar.",
        confirmButtonText: "Recargar",
        preConfirm: () => window.location.reload(),
      });
      return;
    }

    console.log(
      "🛡️ VERIFICACIÓN OK: Carrito tiene",
      order.carrito.length,
      "productos",
    );

    // Crear objeto minimalista solo con notas para actualizar
    const notasUpdate = {
      _id: order._id,
      nroPedido: order.nroPedido,
      notasPedido: order.notasPedido,
      // INCLUIR CARRITO COMPLETO PARA ASEGURAR QUE NO SE PIERDA
      carrito: order.carrito,
    };

    this.ventasService.editOrder(notasUpdate as any).subscribe((data) => {
      this.refrescarDatos();
      Swal.fire({
        icon: "success",
        title: "Notas actualizadas correctamente",
        showConfirmButton: false,
        timer: 1500,
      });
    });
  }

  // NUEVO MÉTODO ESPECÍFICO PARA PAGOS: Actualizar solo información de pagos
  private updatePagosOnly(order: Pedido) {
    console.log("💰 ACTUALIZANDO PAGOS EN BACKEND");
    console.log("Pagos a enviar:", order.PagosAsentados?.length || 0);
    console.log("Anticipo calculado:", order.anticipo);
    console.log("Falta por pagar:", order.faltaPorPagar);
    console.log("Estado de pago:", order.estadoPago);

    // Crear objeto con solo los campos relacionados a pagos
    const pagosUpdate = {
      _id: order._id,
      nroPedido: order.nroPedido,
      PagosAsentados: order.PagosAsentados || [],
      anticipo: order.anticipo,
      faltaPorPagar: order.faltaPorPagar,
      estadoPago: order.estadoPago,
      // Incluir campos mínimos para identificación
      totalPedididoConDescuento: order.totalPedididoConDescuento,
    };

    this.ventasService.editOrder(pagosUpdate as any).subscribe({
      next: (data) => {
        console.log("✅ Pagos actualizados en backend exitosamente");

        // Ticket 1455: si el servidor dejó un pago revisado como estaba, la pantalla no puede decir «actualizado».
        const pagosSinCambio = this.pagosNoCambiados(data);
        if (pagosSinCambio) {
          this.refrescarDatos(true);
          this.avisarPagosNoCambiados(pagosSinCambio);
          return;
        }

        // Actualizar el pedido en la lista SIN recargar todo
        const index = this.orders.findIndex(
          (p) => p.nroPedido === order.nroPedido,
        );
        if (index !== -1) {
          this.orders[index] = { ...this.orders[index], ...pagosUpdate };
        }

        Swal.fire({
          icon: "success",
          title: "Pagos actualizados correctamente",
          showConfirmButton: false,
          timer: 1500,
        });

        // ✅ NUEVO: Refrescar solo después de cambios importantes
        setTimeout(() => {
          this.refrescarDespuesDeCambio();
        }, 1000);
      },
      error: (error) => {
        console.error("❌ Error actualizando pagos:", error);
        Swal.fire({
          icon: "error",
          title: "Error al actualizar pagos",
          text: "No se pudieron guardar los cambios en el servidor",
          confirmButtonText: "Reintentar",
        });
      },
    });
  }

  private convertirDatosEntregaAArray(datosEntrega: any): any[] {
    if (!datosEntrega) return [];
    if (Array.isArray(datosEntrega)) return datosEntrega;
    // Si es un objeto único, convertirlo a array
    return [datosEntrega];
  }

  private openEntregaModal(content: any, order: Pedido) {
    return this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (reason == "Cross click") {
            return;
          }
          const costoEnvioAnterior = order.totalEnvio || 0;
          this.pedidoUtilService.pedido = order;
          const costoEnvioNuevo = Number(
            this.pedidoUtilService.getShippingCost(this.allBillingZone),
          );
          order.totalEnvio = costoEnvioNuevo;

          // Propagar delta de envío a los totales para que editOrder detecte correctamente
          // si el pedido quedó con saldo pendiente (Aprobado → PreAprobado)
          const deltaEnvio = costoEnvioNuevo - costoEnvioAnterior;
          if (deltaEnvio !== 0) {
            order.subtotal = (order.subtotal || 0) + deltaEnvio;
            order.totalPedididoConDescuento = (order.totalPedididoConDescuento || 0) + deltaEnvio;
            order.faltaPorPagar = Math.max(0, order.totalPedididoConDescuento - (Number(order.anticipo) || 0));
          }

          this.editOrder(order);
        },
      );
  }

  editDatosEntrega(content, order: Pedido) {
    // Prevenir ejecución cuando está en modo producción
    if (this.isFromProduction) {
      return;
    }

    // Cerrar el modal de opciones primero
    this.closeOptionsModal();

    this.scrollStack.push(window.scrollY);
    this.clienteSeleccionado = order.cliente ?? ({} as Cliente);
    this.pedidoSeleccionado = order;

    // Buscar datos actualizados del cliente usando búsqueda activa
    if (order.cliente?.documento) {
      const data = { documento: order.cliente.documento };
      this.maestroService.getClientByDocument(data).subscribe({
        next: (res: any) => {
          // Usar datos actualizados de la base de datos
          this.datosEntregaDelCliente = this.convertirDatosEntregaAArray(
            res.datosEntrega,
          );
          this.initForms(this.clienteSeleccionado);
          this.openEntregaModal(content, order);
        },
        error: (error) => {
          console.warn(
            "Error al buscar cliente, usando datos del pedido:",
            error,
          );
          // Fallback: usar datos del pedido si hay error en la búsqueda
          this.datosEntregaDelCliente = this.convertirDatosEntregaAArray(
            order.cliente?.datosEntrega,
          );
          this.initForms(this.clienteSeleccionado);
          this.openEntregaModal(content, order);
        },
      });
    } else {
      // Fallback: usar datos del pedido si no hay documento
      this.datosEntregaDelCliente = this.convertirDatosEntregaAArray(
        order.cliente?.datosEntrega,
      );
      this.initForms(this.clienteSeleccionado);
      this.openEntregaModal(content, order);
    }
  }

  /**
   * Muestra el modal con detalles de entrega para pedidos entregados
   * @param order Pedido entregado del cual mostrar los detalles
   */
  /** Ticket 1193: ficha de transportadores, leída una vez por sesión de la pantalla. */
  private transportadoresCache: any[] | null = null;

  /**
   * Ticket 1193: "Ver detalles de despacho y entrega" aparecía desde Despachado
   * pero el método rechazaba todo lo que no fuera Entregado (solo un aviso que
   * pasaba desapercibido). Ahora:
   *  - Despachado → muestra el mensajero que lo lleva (nombre, teléfono, WhatsApp).
   *  - Entregado  → además quién recibió, fotos, firma y notas, como antes.
   */
  mostrarDetalleEntrega(order: Pedido) {
    const estado = String(order?.estadoProceso || '');
    if (estado !== "Entregado" && estado !== "Despachado") {
      this.toastrService.warning(
        "Esta opción está disponible desde que el pedido sale a despacho",
        "Estado inválido",
      );
      return;
    }
    const abrir = (mensajero: any) => {
      this.pedidoEntregaData = {
        ...order,
        quienRecibio: order.quienRecibio || "No especificado",
        parentesco: order.parentesco || "No especificado",
        telefono: order.envio?.celular || order.cliente?.numero_celular_comprador,
        fechaRecepcion: order.fechaEntrega || new Date().toISOString(),
        observacionesEntrega: order.notasPedido?.notasEntregas?.[0]?.descripcion || "",
        fotosEvidencia: order.fotosEvidencia || [],
        fotoEvidencia: order.fotoEvidencia || "",
        signatureImage: order.signatureImage || "",
        calificacion: 0,
        entregaEnCurso: estado === "Despachado",
        mensajeroNombre: mensajero
          ? `${mensajero.nombres || ''} ${mensajero.apellidos || ''}`.trim()
          : (typeof order.transportador === 'string' ? order.transportador : (order.transportador as any)?.nombre || ''),
        mensajeroTelefono: mensajero?.telefono ? String(mensajero.telefono) : '',
        mensajeroWhatsapp: mensajero?.whatsapp ? String(mensajero.whatsapp) : (mensajero?.telefono ? String(mensajero.telefono) : ''),
      };
      this.detalleEntregaVisible = true;
      this.changeDetectorRef.markForCheck();
    };
    this.cargarTransportadores().subscribe({
      next: (lista) => abrir(this.buscarMensajero(lista, order.transportador)),
      error: () => abrir(null),
    });
  }

  private cargarTransportadores(): Observable<any[]> {
    if (this.transportadoresCache) return of(this.transportadoresCache);
    return this.logisticaService.getTransportadores().pipe(
      map((res: any) => {
        const lista = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
        this.transportadoresCache = lista;
        return lista;
      }),
    );
  }

  /** Empareja el nombre guardado en el pedido (D-083, normalizado) con la ficha del transportador. */
  private buscarMensajero(lista: any[], transportador: any): any | null {
    const clave = (t: any) => normalizeTransportadorName(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const nombrePedido = clave(typeof transportador === 'string' ? transportador : transportador?.nombre || transportador?.nombres || '');
    if (!nombrePedido) return null;
    return (lista || []).find((t: any) => {
      const completo = clave(`${t?.nombres || ''} ${t?.apellidos || ''}`);
      const solo = clave(t?.nombres || '');
      return completo === nombrePedido || (solo && solo === nombrePedido);
    }) || null;
  }

  /**
   * Cierra el modal de detalle de entrega
   */
  cerrarDetalleEntrega() {
    this.detalleEntregaVisible = false;
    this.pedidoEntregaData = null;
  }

  /**
   * Maneja el click en una imagen del modal de detalle entrega
   * @param imageUrl URL de la imagen a mostrar en tamaño completo
   */
  onImageClick(imageUrl: string) {
    // TODO: Implementar modal de imagen en tamaño completo si es necesario
    console.log("Imagen clickeada:", imageUrl);
  }

  editDatosFacturacion(content, order: Pedido) {
    // Prevenir ejecución cuando está en modo producción
    if (this.isFromProduction) {
      return;
    }

    // Cerrar el modal de opciones primero
    this.closeOptionsModal();

    this.scrollStack.push(window.scrollY);
    this.clienteSeleccionado = order.cliente ?? ({} as Cliente);
    this.pedidoSeleccionado = order;
    this.initForms(this.clienteSeleccionado);
    this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (reason == "Cross click") {
            return;
          }
          this.editOrder(order);
        },
      );
  }

  // edutar Notas
  editNotas(content, order: Pedido) {
    // Prevenir ejecución cuando está en modo producción
    if (this.isFromProduction) {
      return;
    }

    // Cerrar el modal de opciones primero
    this.closeOptionsModal();

    if (!order.carrito || order.carrito.length === 0) {
      Swal.fire({
        icon: "error",
        title: "No se puede editar",
        text: "Este pedido no tiene productos en el carrito.",
        confirmButtonText: "Entendido",
      });
      return;
    }
    this.scrollStack.push(window.scrollY);
    this.clienteSeleccionado = order.cliente ?? ({} as Cliente);
    this.pedidoSeleccionado = order;
    this.initForms(this.clienteSeleccionado);
    this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (reason == "Cross click") {
            return;
          }
          this.updateNotasOnly(order);
        },
      );
  }

  // Nuevo método para manejar actualizaciones de notas desde el componente
  onNotasActualizadas(event: any) {
    if (event.pedidoCompleto && event.notasPedido) {
      // CRÍTICO: PRESERVAR completamente el carrito original
      const carritoOriginalCompleto = this.pedidoSeleccionado.carrito;
      const productosAntes = carritoOriginalCompleto?.length || 0;

      // VERIFICACIÓN DE INTEGRIDAD ANTES DE ACTUALIZAR
      if (!carritoOriginalCompleto || productosAntes === 0) {
        console.error(
          "🚨 ALERTA CRÍTICA: El carrito original está vacío o corrupto",
        );
        Swal.fire({
          icon: "error",
          title: "Error Crítico",
          text: "Se detectó un problema con los productos del pedido. No se actualizarán las notas por seguridad.",
          confirmButtonText: "Entendido",
        });
        return;
      }

      // Solo actualizar las notas manteniendo TODO lo demás intacto
      this.pedidoSeleccionado = {
        ...this.pedidoSeleccionado,
        notasPedido: event.notasPedido,
        // FORZAR que el carrito se mantenga exactamente igual
        carrito: carritoOriginalCompleto,
      };

      // VERIFICACIÓN POST-ACTUALIZACIÓN
      const productosDespues = this.pedidoSeleccionado.carrito?.length || 0;

      if (productosDespues !== productosAntes) {
        console.error("🚨 PÉRDIDA DE PRODUCTOS DETECTADA");
        Swal.fire({
          icon: "error",
          title: "¡PRODUCTOS PERDIDOS!",
          text: `Se perdieron productos: Antes ${productosAntes}, Después ${productosDespues}`,
          confirmButtonText: "Recargar página",
          preConfirm: () => {
            window.location.reload();
          },
        });
        return;
      }

      console.log("✅ CARRITO PRESERVADO - Productos:", productosAntes);
      console.log("✅ NOTAS ACTUALIZADAS SEGURAMENTE");
    }
  }

  convertFechaEntregaString(fechaEntrega: {
    day: number;
    month: number;
    year: number;
  }) {
    if (!fechaEntrega) {
      return "";
    }
    return `${fechaEntrega.day}/${fechaEntrega.month}/${fechaEntrega.year}`;
  }

  // edutar Notas
  editarEstadoPago(content, order: Pedido) {
    this.scrollStack.push(window.scrollY);
    this.clienteSeleccionado = order.cliente ?? ({} as Cliente);
    this.pedidoSeleccionado = order;

    // Guardar valores originales antes de abrir el modal
    this.originalEstadoPago = order.estadoPago;
    this.originalEstadoProceso = order.estadoProceso;
    this.tempEstadoPago = order.estadoPago;
    this.tempEstadoProceso = order.estadoProceso;

    this.initForms(this.clienteSeleccionado);
    this.modalService
      .open(content, {
        size: "lg",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          // Modal confirmado - no hacer nada aquí, cambiarEstadoPago() ya maneja la actualización
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          // Modal cancelado - restaurar valores originales
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (reason === "confirmed") {
            return;
          }
          // Restaurar valores originales
          order.estadoPago = this.originalEstadoPago;
          order.estadoProceso = this.originalEstadoProceso;
          this.clienteSeleccionado = {} as Cliente;
          // NO llamar a editOrder aquí - el modal fue cancelado
        },
      );
  }

  async cambiarEstadoPago(order: Pedido) {
    // D-493 (ticket 1299): si el pedido ya salió, preguntar si el producto volvió.
    // Cancelar la pregunta deja el modal abierto, sin guardar.
    const procesoTras = this.tempEstadoProceso || this.originalEstadoProceso;
    let mercanciaVolvio = false;
    if (debePreguntarSiVolvio(this.originalEstadoPago, this.tempEstadoPago, procesoTras)) {
      const respuesta = await preguntarSiVolvio(procesoTras);
      if (respuesta === null) return;
      mercanciaVolvio = respuesta;
    }

    // Ticket 1318: devolver un pedido que ya salió (Despachado, Entregado o Cerrado) es un cambio
    // deliberado; se pide el motivo y queda en el historial del pedido.
    const cambiaProceso = !!this.tempEstadoProceso && this.tempEstadoProceso !== this.originalEstadoProceso;
    let motivoRetroceso = '';
    if (cambiaProceso && esRetrocesoDeSalida(this.originalEstadoProceso, this.tempEstadoProceso)) {
      // Se cierra la ventana del pedido antes: su foco atrapado no deja escribir en el motivo.
      this.modalService.dismissAll("confirmed");
      const r = await Swal.fire({
        icon: 'warning',
        title: '¿Por qué se devuelve el pedido?',
        text: `Pasa de ${this.originalEstadoProceso} a ${this.tempEstadoProceso}. El motivo queda en el historial del pedido.`,
        input: 'textarea',
        inputPlaceholder: 'Ej.: el cliente no recibió, se reprograma la entrega',
        showCancelButton: true,
        confirmButtonText: 'Devolver el pedido',
        cancelButtonText: 'Cancelar',
        inputValidator: (v) => (!v || !String(v).trim() ? 'Escribe el motivo' : undefined),
      });
      if (!r.isConfirmed) {
        order.estadoPago = this.originalEstadoPago;
        order.estadoProceso = this.originalEstadoProceso;
        return;
      }
      motivoRetroceso = String(r.value).trim();
    }

    // Ticket 1387 (ALMARA): cancelar un pedido exige el motivo; sin motivo no se cancela.
    // Queda en `motivoCancelacion`, el campo canónico (lo usa también WhatsApp).
    const pasaACancelado = this.tempEstadoPago === 'Cancelado' && this.originalEstadoPago !== 'Cancelado';
    let motivoCancelacion = '';
    if (pasaACancelado) {
      this.modalService.dismissAll("confirmed");
      const r = await Swal.fire({
        icon: 'warning',
        title: '¿Por qué se cancela el pedido?',
        text: `${order.nroPedido || 'El pedido'} quedará cancelado. El motivo queda guardado en el pedido.`,
        input: 'textarea',
        inputPlaceholder: 'Ej.: el cliente desistió de la compra',
        showCancelButton: true,
        confirmButtonText: 'Cancelar el pedido',
        cancelButtonText: 'Volver',
        inputValidator: (v) => (!v || !String(v).trim() ? 'Escribe el motivo de la cancelación' : undefined),
      });
      if (!r.isConfirmed) {
        order.estadoPago = this.originalEstadoPago;
        order.estadoProceso = this.originalEstadoProceso;
        return;
      }
      motivoCancelacion = String(r.value).trim().slice(0, 500);
    }

    // Ticket 1448 (bandera `estadoCredito`): al marcar Crédito, si el cliente no tiene cupo se invita a escribirlo y el
    // servidor lo guarda en la ficha (campo de paso `_cupoCredito`). Sin cupo escrito, el pedido igual queda en Crédito.
    let cupoCredito: number | null = null;
    if (this.tempEstadoPago === EstadoPago.Credito && this.originalEstadoPago !== EstadoPago.Credito) {
      this.modalService.dismissAll("confirmed");
      const respuesta = await this.pedirCupoCredito(order);
      if (respuesta === "volver") {
        order.estadoPago = this.originalEstadoPago;
        order.estadoProceso = this.originalEstadoProceso;
        return;
      }
      cupoCredito = respuesta;
    }

    const orderToUpdate = {
      ...order,
      estadoPago: this.tempEstadoPago,
      estadoProceso: this.tempEstadoProceso
    };
    if (cupoCredito !== null) (orderToUpdate as any)._cupoCredito = cupoCredito;
    if (mercanciaVolvio) (orderToUpdate as any).mercanciaVolvioABodega = true;
    if (motivoCancelacion) {
      (orderToUpdate as any).motivoCancelacion = motivoCancelacion;
      (orderToUpdate as any).fechaCancelacion = new Date().toISOString();
      try {
        (orderToUpdate as any).canceladoPor = JSON.parse(localStorage.getItem('user') || '{}')?.email || '';
      } catch { /* sin usuario en la sesión: se guarda sin autor */ }
    }
    if (cambiaProceso) {
      // El backend solo acepta un retroceso con esta marca (la usa también Despachos).
      (orderToUpdate as any)._estadoProcesoExplicitlyChanged = true;
      if (motivoRetroceso) (orderToUpdate as any)._motivoRetroceso = motivoRetroceso;
    }

    // Marcar como calculado en frontend para evitar recálculo automático
    (orderToUpdate as any)._estadoCalculadoEnFrontend = true;

    // Si se marca como PreAprobado manualmente, establecer la bandera
    if (orderToUpdate.estadoPago === "PreAprobado") {
      (orderToUpdate as any).preAprobadoManual = true;
    }

    // Cerrar el modal como confirmado para no ejecutar la restauración del handler de cancelación.
    this.modalService.dismissAll("confirmed");

    // Ticket 1094: se espera la respuesta del servidor antes de decir que cambió. Con
    // Tesorería activa puede no dejarlo (pagos por verificar o rol sin permiso).
    // skip check: el usuario cambió el estado manualmente.
    this.prepararParaGuardar(orderToUpdate as Pedido, true);
    Swal.fire({ title: "Guardando…", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    this.ventasService.editOrder(orderToUpdate as Pedido, { exigirVersion: true }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res) => {
        this.refrescarDatos(true);
        const bloqueo = res?.details?.estadoPagoBloqueado;
        const pagosSinCambio = this.pagosNoCambiados(res);
        if (bloqueo) {
          this.avisarBloqueoEstadoPago(bloqueo, pagosSinCambio);
          return;
        }
        if (pagosSinCambio) {
          this.avisarPagosNoCambiados(pagosSinCambio);
          return;
        }
        if (res?.details?.cupoPendiente === true) {
          this.avisarCupoPendiente(res.details.cupoCredito?.estado);
          return;
        }
        const devolvio = res?.details?.devolucionInventario === true && mercanciaVolvio;
        Swal.fire({
          icon: "success",
          title: "Estado de pago actualizado",
          text: `El estado se cambió a: ${orderToUpdate.estadoPago}` +
            (devolvio ? ". El inventario se devolvió a la bodega." : ""),
          showConfirmButton: false,
          timer: devolvio ? 2500 : 1500,
        });
      },
      error: (e) => {
        order.estadoPago = this.originalEstadoPago;
        order.estadoProceso = this.originalEstadoProceso;
        // Ticket 1318: el mensaje del servidor dice por qué no se pudo (p. ej. un retroceso no permitido).
        const motivo = typeof e?.error?.error === 'string' && e.error.error.length < 200 ? e.error.error : '';
        Swal.fire({
          icon: "error",
          title: "No se pudo cambiar el estado",
          text: e?.isStaleWrite ? e.message : (motivo || "El cambio no se guardó. Intenta de nuevo."),
        });
      },
    });
  }

  /**
   * Elimina una imagen de una preferencia específica en el detalle del pedido
   * @param pedido - El pedido que contiene la preferencia
   * @param item - El item del carrito que contiene la configuración
   * @param preferencia - La preferencia específica a eliminar
   */
  deleteImageFromOrderPreference(
    pedido: Pedido,
    item: any,
    preferencia: any,
  ): void {
    // Confirmar eliminación
    Swal.fire({
      title: "¿Eliminar imagen?",
      text: `¿Estás seguro de que quieres eliminar la imagen de "${preferencia.titulo}"?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        // Buscar la preferencia en la configuración del item
        const preferencias = item.configuracion?.preferencias || [];
        const index = preferencias.findIndex(
          (p: any) =>
            p.titulo === preferencia.titulo &&
            p.subtitulo === preferencia.subtitulo,
        );

        if (index !== -1) {
          // Eliminar la imagen de la preferencia
          preferencias[index] = {
            ...preferencias[index],
            imagen: "assets/images/other-images/sinimagen.webp",
            subtitulo: "",
            titulo: preferencias[index].titulo, // Mantener el título original
          };

          // Actualizar el pedido
          this.updateOrderConfiguration(pedido, item);

          // Mostrar confirmación
          Swal.fire({
            title: "Imagen eliminada",
            text: "La imagen ha sido eliminada correctamente.",
            icon: "success",
            timer: 2000,
            showConfirmButton: false,
          });

          console.log(
            `🗑️ Imagen eliminada de la preferencia: ${preferencia.titulo}`,
          );
        }
      }
    });
  }

  /**
   * Actualiza la configuración del pedido después de eliminar una imagen
   * @param pedido - El pedido a actualizar
   * @param item - El item del carrito modificado
   */
  private updateOrderConfiguration(pedido: Pedido, item: any): void {
    // Aquí puedes implementar la lógica para actualizar el pedido
    // Por ejemplo, llamar al servicio de ventas para actualizar el pedido
    console.log("🔄 Actualizando configuración del pedido:", {
      pedidoId: pedido._id,
      itemConfiguracion: item.configuracion,
    });

    // Opcional: Actualizar el pedido en el servidor
    // this.ventasService.updateOrder(pedido).subscribe(...)
  }

  confProductToCart(
    content,
    carritoConfiguracion: Carrito,
    order: Pedido,
    indiceProducto?: number,
  ) {
    // Evitar warning de aria-hidden con foco persistente en botones bajo app-root
    try {
      const active = document.activeElement as HTMLElement | null;
      if (active && typeof active.blur === "function") {
        active.blur();
      }
    } catch { }
    if (!this.canModifyProducts(order)) {
      this.toastrService.warning(
        `No se pueden modificar productos. El pedido está en estado: ${order.estadoProceso}`,
        "Pedido Congelado",
      );
      return;
    }
    this.scrollStack.push(window.scrollY);

    // Verificar preferencias antes de establecer la configuración
    this.verifyCartPreferences(carritoConfiguracion);

    this.configuracionCarritoSeleccionado = carritoConfiguracion;
    this.indiceProductoSeleccionado = indiceProducto ?? -1;

    // Establecer el producto seleccionado desde la configuración del carrito
    this.productoSeleccionado = carritoConfiguracion?.producto;

    console.log("🔄 Abriendo modal de configuración:", {
      configuracion: carritoConfiguracion,
      producto: this.productoSeleccionado,
      indiceProducto: this.indiceProductoSeleccionado,
      preferencias:
        carritoConfiguracion?.configuracion?.preferencias?.length || 0,
    });
    // Ticket 1684: la lista de precios sale del cliente del pedido (ver addProductToCart).
    const restaurarCliente = this.usarClienteDelPedido(order);
    this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: true,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          restaurarCliente();
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (configuracionResult) => {
          restaurarCliente();
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (configuracionResult == "Cross click") {
            return;
          }
          // Solo actualizar el carrito si se configuró correctamente el producto
          let lineaEditada: Carrito | null = null;
          if (
            order.carrito &&
            configuracionResult?.producto &&
            configuracionResult?.configuracion // Verificar que tiene configuración válida
          ) {
            // Usar el índice específico del producto que se está editando
            if (
              this.indiceProductoSeleccionado >= 0 &&
              this.indiceProductoSeleccionado < order.carrito.length
            ) {
              console.log(
                "✅ Actualizando producto en índice:",
                this.indiceProductoSeleccionado,
              );
              // Ticket 1597: el modal solo devuelve {producto, configuracion, cantidad}; se conservan los
              // campos de la línea que no edita (descuento de línea, precio/IVA manual, cartItemId, combo).
              order.carrito[this.indiceProductoSeleccionado] = {
                ...order.carrito[this.indiceProductoSeleccionado],
                ...configuracionResult,
              };
              lineaEditada = order.carrito[this.indiceProductoSeleccionado];
            } else {
              console.error(
                "❌ Índice de producto inválido:",
                this.indiceProductoSeleccionado,
              );
            }
          }

          // Ticket 1618 (openspec descuento-linea-edicion-pedido): con la bandera, pedido
          // editable y sin factura electrónica, pedir «Desc. %» para la línea recién configurada.
          if (lineaEditada && this.puedeDescuentoLinea(order)) {
            this.pedirDescuentoLinea(lineaEditada).then(() => {
              this.finalizarConfiguracionProducto(order);
            });
            return;
          }

          this.finalizarConfiguracionProducto(order);
        },
      );
  }

  /**
   * Ticket 1618: cola común de `confProductToCart` tras configurar la línea (y, si aplica, poner
   * su descuento): recalcula envío, sincroniza forma de entrega, recalcula totales y guarda.
   * Antes vivía inline al final de `confProductToCart`.
   */
  private finalizarConfiguracionProducto(order: Pedido): void {
    const tieneDomicilio = (order.carrito ?? []).some((car) => {
      const forma = car?.configuracion?.datosEntrega?.formaEntrega || "";
      return forma.toLowerCase().includes("domicilio");
    });
    // ===== NUEVO: Recalcular valor de envío (domicilio) =====
    // Si alguna línea del carrito tiene una forma de entrega que incluya la palabra "domicilio",
    // se calcula el envío con base en la zona de cobro; de lo contrario se pone en 0 (recoge en tienda).
    if (tieneDomicilio) {
      // Utilizar el servicio utilitario para obtener el costo de envío según la zona
      this.pedidoUtilService.pedido = order;
      try {
        order.totalEnvio = Number(
          this.pedidoUtilService.getShippingCost(this.allBillingZone),
        );
      } catch (e) {
        // Fallback si las zonas no están aún en memoria
        const zonas =
          this.allBillingZone ||
          JSON.parse(sessionStorage.getItem("allBillingZone") || "[]");
        order.totalEnvio = Number(
          this.pedidoUtilService.getShippingCost(zonas),
        );
      }
    } else {
      // Forma de entrega tipo "recoge"  →  sin costos de domicilio
      order.totalEnvio = 0;
    }

    // Sincronizar forma de entrega antes de actualizar valores
    console.log("🔄 CONFIGURACIÓN - Antes de sincronizar:", {
      nroPedido: order.nroPedido,
      formaEntregaPedido: order.formaEntrega,
      formaEntregaCarrito:
        order.carrito?.[0]?.configuracion?.datosEntrega?.formaEntrega,
    });

    this.sincronizarFormaEntrega(order);

    console.log("🔄 CONFIGURACIÓN - Después de sincronizar:", {
      nroPedido: order.nroPedido,
      formaEntregaPedido: order.formaEntrega,
      formaEntregaCarrito:
        order.carrito?.[0]?.configuracion?.datosEntrega?.formaEntrega,
    });

    // Recalcular totales dependientes del valor de envío, descuentos, etc.
    order = this.actualizarValoresPedido(order);

    this.editOrder(order);
  }

  /**
   * Ticket 1684: pone el cliente del pedido en `sessionStorage['cliente']` (de donde
   * el catálogo y `ConfProductToCartComponent` sacan la lista de precios) y devuelve
   * con qué dejarlo como estaba. Sin cliente en el pedido se quita el de la sesión,
   * para que no se cuele la lista de otro cliente. Mismo patrón que el editor de
   * cotizaciones (`abrirPopupConfig`).
   */
  private usarClienteDelPedido(order: Pedido): () => void {
    let previo: string | null = null;
    try {
      previo = sessionStorage.getItem("cliente");
      if (order?.cliente) {
        sessionStorage.setItem("cliente", JSON.stringify(order.cliente));
      } else {
        sessionStorage.removeItem("cliente");
      }
    } catch {
      /* sin sessionStorage se queda como estaba */
    }
    let restaurado = false;
    return () => {
      if (restaurado) return;
      restaurado = true;
      try {
        if (previo === null) {
          sessionStorage.removeItem("cliente");
        } else {
          sessionStorage.setItem("cliente", previo);
        }
      } catch {
        /* ignore */
      }
    };
  }

  addProductToCart(content: any, order: Pedido) {
    if (!this.canModifyProducts(order)) {
      this.toastrService.warning(
        `No se pueden agregar productos. El pedido está en estado: ${order.estadoProceso}`,
        "Pedido Congelado",
      );
      return;
    }
    this.scrollStack.push(window.scrollY);
    this.pedidoUtilService.pedido = order;
    this.ciudadSeleccionada = order.envio?.ciudad;

    // Bodega de trabajo de la recompra. Antes se tomaba `bodegas[0]` a secas: una
    // elección arbitraria que el vendedor no veía, y que lo dejaba viendo UNA
    // bodega de nueve creyendo que ese era todo el catálogo ("no salen todos los
    // productos"). La elección correcta acá no es la primera de la lista: es la
    // bodega DEL PEDIDO que se está recomprando, que es informada y reproducible.
    // Si el pedido no la trae (pedidos viejos), se cae a la primera, pero el
    // modal deja dicho cuál quedó activa y de cuántas.
    if (this.bodegas && this.bodegas.length > 0 && !this.selectedWarehouse) {
      const delPedido = order?.bodegaId
        ? this.bodegas.find((b) => b.idBodega === order.bodegaId)
        : null;
      this.selectedWarehouse = delPedido || this.bodegas[0];
      this.bodegaHeredadaDelPedido = !!delPedido;
    }

    // Ticket 1684: el catálogo y la ventana de configurar producto toman la lista de
    // precios del cliente en `sessionStorage['cliente']`, que es el último cliente
    // abierto en el navegador, no el del pedido. Mientras el modal está abierto se
    // usa el cliente del pedido y al cerrarlo se deja como estaba.
    const restaurarCliente = this.usarClienteDelPedido(order);

    this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: true,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          restaurarCliente();
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (configuracionResult) => {
          restaurarCliente();
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (configuracionResult == "Cross click") {
            return;
          }
          // Solo agregar al carrito si se configuró correctamente el producto
          if (order.carrito && configuracionResult?.producto) {
            // Verificar que al menos tenga producto válido
            if (
              configuracionResult.producto.identificacion?.referencia ||
              configuracionResult.producto.crearProducto?.cd
            ) {
              // Ticket 1703: la bodega escogida en «Agregar producto» queda en la línea (D-539);
              // antes no se guardaba y la línea se descontaba de la bodega del pedido.
              if (this.companyFeatures.isEnabled("multiBodegaMismaZona")) {
                Object.assign(
                  configuracionResult,
                  bodegaDeLineaAlEditar(this.selectedWarehouse, order.bodegaId, this.bodegas),
                );
              }
              order.carrito.push(configuracionResult);
              console.log(
                "✅ Producto agregado a recompra:",
                configuracionResult,
              );

              // Si el producto permite precio manual, preguntar al usuario
              if (configuracionResult.producto?.procesoComercial?.permitePrecioManual === true) {
                const precioBase = configuracionResult.producto?.precio?.precioUnitarioConIva || 0;
                const ivaProducto = configuracionResult.producto?.precio?.precioUnitarioIva || '0';
                Swal.fire({
                  title: 'Precio Manual',
                  html: `<p style="margin-bottom:0.5rem;">El producto <b>${configuracionResult.producto?.crearProducto?.titulo || ''}</b> permite precio manual.</p>
                         <p style="font-size:0.85rem;color:#64748b;">Precio base: <b>$${precioBase.toLocaleString('es-CO')}</b> (IVA ${ivaProducto}%)</p>
                         <div style="display:flex;gap:0.75rem;align-items:flex-end;margin-top:0.75rem;">
                           <div style="flex:1;">
                             <label style="display:block;font-size:0.85rem;font-weight:500;margin-bottom:0.25rem;color:#374151;">Precio base (sin IVA)</label>
                             <input id="swal-precio-manual" type="number" class="swal2-input" placeholder="Ej: 3000" min="0" step="100" style="margin:0;width:100%;">
                           </div>
                           <div style="flex:0 0 auto;">
                             <label style="display:block;font-size:0.85rem;font-weight:500;margin-bottom:0.25rem;color:#374151;">IVA</label>
                             <select id="swal-iva-manual" class="swal2-input" style="margin:0;padding:0.4rem 0.5rem;min-width:80px;">
                               <option value="0" ${ivaProducto === '0' ? 'selected' : ''}>0%</option>
                               <option value="5" ${ivaProducto === '5' ? 'selected' : ''}>5%</option>
                               <option value="8" ${ivaProducto === '8' ? 'selected' : ''}>8%</option>
                               <option value="19" ${ivaProducto === '19' ? 'selected' : ''}>19%</option>
                             </select>
                           </div>
                         </div>`,
                  showCancelButton: true,
                  confirmButtonText: 'Aplicar precio',
                  cancelButtonText: 'Usar precio base',
                  confirmButtonColor: '#5F3FE0',
                  focusConfirm: false,
                  preConfirm: () => {
                    const precioInput = (document.getElementById('swal-precio-manual') as HTMLInputElement)?.value;
                    const ivaInput = (document.getElementById('swal-iva-manual') as HTMLSelectElement)?.value;
                    if (precioInput && (isNaN(Number(precioInput)) || Number(precioInput) < 0)) {
                      Swal.showValidationMessage('Ingrese un precio válido');
                      return false;
                    }
                    return { precio: precioInput, iva: ivaInput };
                  }
                }).then((result) => {
                  if (result.isConfirmed && result.value) {
                    const { precio, iva } = result.value;
                    if (precio) {
                      configuracionResult._precioManualOverride = Number(precio);
                      configuracionResult._ivaManualOverride = Number(iva);
                      console.log('💰 Precio manual asignado:', configuracionResult._precioManualOverride, 'IVA:', configuracionResult._ivaManualOverride + '%');
                    }
                  }
                  this.continuarTrasAgregarProducto(order, configuracionResult);
                });
                return;
              } else {
                // Para todos los productos: permitir cambiar el IVA (por defecto el del producto)
                const ivaDefault = configuracionResult.producto?.precio?.precioUnitarioIva || '0';
                const tituloProducto = configuracionResult.producto?.crearProducto?.titulo || '';
                Swal.fire({
                  title: 'Impuesto (IVA)',
                  html: `<p style="margin-bottom:0.75rem;">Selecciona el IVA para <b>${tituloProducto}</b>.</p>
                         <select id="swal-iva-solo" class="swal2-input" style="margin:0;padding:0.4rem 0.5rem;width:100%;">
                           <option value="0" ${ivaDefault === '0' ? 'selected' : ''}>0% - Excluido</option>
                           <option value="5" ${ivaDefault === '5' ? 'selected' : ''}>5%</option>
                           <option value="8" ${ivaDefault === '8' ? 'selected' : ''}>8% - Impoconsumo</option>
                           <option value="19" ${ivaDefault === '19' ? 'selected' : ''}>19%</option>
                         </select>`,
                  showCancelButton: true,
                  confirmButtonText: 'Aplicar',
                  cancelButtonText: 'Usar IVA original',
                  confirmButtonColor: '#5F3FE0',
                  focusConfirm: false,
                  preConfirm: () => {
                    return (document.getElementById('swal-iva-solo') as HTMLSelectElement)?.value;
                  }
                }).then((result) => {
                  if (result.isConfirmed && result.value !== undefined) {
                    configuracionResult._ivaManualOverride = Number(result.value);
                  }
                  this.continuarTrasAgregarProducto(order, configuracionResult);
                });
                return;
              }
            } else {
              console.error(
                "❌ Producto sin referencia válida:",
                configuracionResult,
              );
            }
          }

          // Sincronizar forma de entrega antes de actualizar valores
          this.sincronizarFormaEntrega(order);

          order = this.actualizarValoresPedido(order);
          this.editOrder(order);
        },
      );
  }

  /**
   * Ticket 1618 (openspec descuento-linea-edicion-pedido): tras precio/IVA manual (o directo, sin
   * ninguno de los dos), con la bandera, pedido editable y sin factura electrónica, pide «Desc. %»
   * para la línea que se acaba de agregar con «Editar productos» antes de guardar.
   */
  private continuarTrasAgregarProducto(order: Pedido, lineaNueva: Carrito): void {
    if (this.puedeDescuentoLinea(order)) {
      this.pedirDescuentoLinea(lineaNueva).then(() => {
        this.finalizarAgregarProducto(order);
      });
      return;
    }
    this.finalizarAgregarProducto(order);
  }

  /** Cola común tras agregar un producto con «Editar productos» (y, si aplica, su descuento). */
  private finalizarAgregarProducto(order: Pedido): void {
    this.sincronizarFormaEntrega(order);
    order = this.actualizarValoresPedido(order);
    this.editOrder(order);
  }

  /**
   * Abre el modal para aplicar código de descuento
   * @param content Referencia del modal
   * @param pedido Pedido al que se aplicará el descuento
   */
  aplicarCodigoDescuento(content: any, pedido: Pedido) {
    // Permitir a administradores aplicar descuentos incluso en pedidos congelados
    if (!this.canModifyProducts(pedido) && !this.isAdminUser()) {
      this.toastrService.warning(
        `No se pueden aplicar descuentos. El pedido está en estado: ${pedido.estadoProceso}`,
        "Pedido Congelado",
      );
      return;
    }

    // Limpiar datos anteriores
    this.codigoDescuentoIngresado = "";
    this.errorCodigoDescuento = "";
    this.descuentoAplicado = null;
    this.pedidoSeleccionadoDescuento = pedido;

    this.scrollStack.push(window.scrollY);
    this.modalService
      .open(content, {
        size: "md",
        scrollable: true,
        centered: true,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
      );
  }

  /**
   * Valida y aplica el código de descuento al pedido
   * @param pedido Pedido al que se aplicará el descuento
   */
  validarYAplicarDescuento(pedido: Pedido) {
    const codigo = (this.codigoDescuentoIngresado || "").trim();
    if (!codigo) {
      this.errorCodigoDescuento = "Por favor ingrese un código de cupón";
      return;
    }

    this.errorCodigoDescuento = "";

    // Ticket 1161: los códigos que crea la empresa viven en Descuentos y Promociones, el mismo
    // módulo que usa el carrito de la venta asistida. Este modal solo miraba la colección vieja
    // de cupones y respondía "Cupón no válido" con códigos que sí existían.
    // Mismo pedido y mismo código: ya está aplicado, no se vuelve a redimir (gastaría otro uso del código).
    if (pedido.descuentoAplicado?.codigoPersonalizado?.toUpperCase() === codigo.toUpperCase()) {
      this.errorCodigoDescuento = `Este pedido ya tiene el código ${pedido.descuentoAplicado.codigoPersonalizado} aplicado`;
      return;
    }

    this.validandoDescuento = true;
    // La base va CON IVA y neta del descuento por línea, igual que el carrito de la venta asistida: sobre
    // ella el backend arma el monto del código, el monto mínimo y el historial de redenciones.
    const precioLinea = (item: any) => this.pedidoUtilService.precioLineaConIvaNeto(item);
    this.ventasService
      .aplicarCodigoDescuento({
        codigoPersonalizado: codigo,
        clienteId: clienteIdParaCodigo(pedido),
        totalCarrito: (pedido.carrito || []).reduce((total: number, item: any) => total + precioLinea(item), 0),
        // Un solo código a la vez: si el pedido ya trae uno, este lo reemplaza.
        codigosActivos: [],
        items: lineasParaCodigo(pedido, precioLinea),
      })
      .subscribe({
        next: (res) => {
          this.validandoDescuento = false;
          if (!res?.descuentoId) {
            this.errorCodigoDescuento = "Cupón no válido";
            return;
          }
          this.aplicarCodigoAlPedido(pedido, res, codigo);
        },
        error: (err) => {
          // 404 = el módulo nuevo no conoce ese código: se prueba con la colección vieja de cupones.
          if (err?.status === 404) {
            this.validarConCuponAnterior(pedido, codigo);
            return;
          }
          this.validandoDescuento = false;
          // 400/409 traen el motivo en español (vencido, agotado, monto mínimo, no aplica a estos productos...).
          this.errorCodigoDescuento = err?.error?.message || "Ocurrió un error al validar el código";
        },
      });
  }

  /** Deja el pedido con el código del módulo Descuentos y Promociones y lo guarda. */
  private aplicarCodigoAlPedido(pedido: Pedido, res: ResultadoCodigo, codigo: string) {
    aplicarResultadoCodigo(pedido, res, codigo);
    pedido = this.actualizarValoresPedido(pedido);

    this.descuentoAplicado = {
      codigo: pedido.descuentoAplicado?.codigoPersonalizado || codigo,
      tipo: res.tipo,
      porcentaje: res.tipo === "porcentaje" ? Number(res.valor) || 0 : 0,
      valor: pedido.totalDescuento || 0,
    };

    this.editOrder(pedido);

    this.toastrService.success(
      res.tipo === "envio_gratis"
        ? "Envío gratis aplicado."
        : `Código "${this.descuentoAplicado.codigo}" aplicado. Descuento: $${(pedido.totalDescuento || 0).toLocaleString()}`,
      "Descuento Aplicado",
      { timeOut: 5000, progressBar: true, positionClass: "toast-bottom-right" },
    );
  }

  /**
   * Respaldo: códigos de la colección vieja `cupones` (porcentaje sobre todo el pedido). Solo se
   * consulta cuando el módulo nuevo responde que no conoce el código.
   */
  private validarConCuponAnterior(pedido: Pedido, codigo: string) {
    this.ventasService
      .validateCupon({ code: codigo })
      .subscribe({
        next: (value) => {
          this.validandoDescuento = false;

          if (!value || value.length === 0) {
            this.errorCodigoDescuento = "Cupón no válido";
            return;
          }

          // Aplicar el descuento al pedido
          const porcentajeDescuento = parseFloat(value[0]?.valor) || 0;

          // Registrar cupón y porcentaje; actualizarValoresPedido calculará
          // el descuento exacto, totales con IVA/envío, faltaPorPagar y estadoPago
          // null y no undefined: undefined se pierde en el JSON y Firestore deja el código anterior guardado.
          (pedido as any).descuentoAplicado = null;
          pedido.cuponAplicado = codigo;
          pedido.porceDescuento = porcentajeDescuento;
          pedido = this.actualizarValoresPedido(pedido);

          // Mostrar información del descuento aplicado
          this.descuentoAplicado = {
            codigo,
            porcentaje: porcentajeDescuento,
            valor: pedido.totalDescuento || 0,
          };

          // Actualizar el pedido en la base de datos
          this.editOrder(pedido);

          this.toastrService.success(
            `Cupón "${codigo}" aplicado exitosamente. Descuento: $${(pedido.totalDescuento || 0).toLocaleString()}`,
            "Descuento Aplicado",
            {
              timeOut: 5000,
              progressBar: true,
              positionClass: "toast-bottom-right",
            },
          );
        },
        error: (err) => {
          this.validandoDescuento = false;
          this.errorCodigoDescuento = "Ocurrió un error al validar el cupón";
          this.toastrService.error("Error al validar el cupón", "Error", {
            timeOut: 4000,
            progressBar: true,
            positionClass: "toast-bottom-right",
          });
        },
      });
  }

  /**
   * Calcula el total de productos en el carrito del pedido
   * @param pedido Pedido del cual calcular el total
   * @returns Total del carrito
   */
  private getTotalProductPriceInCart(pedido: Pedido): number {
    if (!pedido.carrito || pedido.carrito.length === 0) {
      return 0;
    }

    const categoriaClienteId = (pedido as any)?.cliente?.categoria?.id;

    return pedido.carrito.reduce((total, item) => {
      const cantidad = Number(item.cantidad) || 0;
      const producto = item.producto;

      // PRIORIDAD 0: Precio manual
      if (item._precioManualOverride !== undefined && item._precioManualOverride !== null
          && producto?.procesoComercial?.permitePrecioManual === true) {
        return total + (Number(item._precioManualOverride) || 0) * cantidad;
      }

      // PRIORIDAD 1: Precio por categoría de cliente (desactiva volumen)
      const preciosPorTipoCliente = producto?.preciosPorTipoCliente ?? [];
      if (categoriaClienteId && preciosPorTipoCliente.length > 0) {
        const precioCategoria = preciosPorTipoCliente.find(
          (p: any) => p.tipoClienteId === categoriaClienteId && p.activo === true
        );
        if (precioCategoria) {
          return total + (Number(precioCategoria.precioConIva) || 0) * cantidad;
        }
      }
      if (producto?._precioAplicadoPorCategoria) {
        return total + (Number(producto?.precio?.precioUnitarioConIva) || 0) * cantidad;
      }

      // PRIORIDAD 2: Precio por volumen
      const preciosVolumen = escalasVivas(producto?.precio) || [];
      if (preciosVolumen.length > 0 && cantidad > 0) {
        const rangosValidos = preciosVolumen.filter((x: any) => {
          const tieneMinimo = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
          const tieneMaximo = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
          return tieneMinimo && tieneMaximo;
        });

        const precioVolumen = rangosValidos.find((x: any) => {
          const min = Number(x.numeroUnidadesInicial) || 0;
          const max = Number(x.numeroUnidadesLimite) || Infinity;
          return cantidad >= min && cantidad <= max;
        });

        if (precioVolumen) {
          const precio = Number(precioVolumen.valorUnitarioPorVolumenConIVA)
                      || Number(precioVolumen.valorUnitarioPorVolumenIva)
                      || 0;
          return total + precio * cantidad;
        }
      }

      // PRIORIDAD 3: Precio base
      const precioUnitario = producto?.precio?.precioUnitarioConIva || 0;
      return total + precioUnitario * cantidad;
    }, 0);
  }

  /**
   * Abre el modal para editar/eliminar descuento
   * @param content Template del modal
   * @param pedido Pedido al que se le editará el descuento
   */
  editarDescuentoPedido(content: any, pedido: Pedido) {
    // Permitir a administradores editar descuentos incluso en pedidos congelados
    if (!this.canModifyProducts(pedido) && !this.isAdminUser()) {
      this.toastrService.warning(
        `No se pueden editar descuentos. El pedido está en estado: ${pedido.estadoProceso}`,
        "Pedido Congelado",
      );
      return;
    }

    if ((!pedido.porceDescuento || pedido.porceDescuento <= 0) && !pedido.descuentoAplicado) {
      this.toastrService.warning(
        "Este pedido no tiene descuento aplicado",
        "Sin Descuento",
      );
      return;
    }

    // Crear una copia del pedido para editar sin afectar el original
    this.pedidoDescuentoEditando = JSON.parse(JSON.stringify(pedido));
    this.nuevoPorcentajeDescuento = pedido.porceDescuento || 0;
    this.previewTotales = null;
    this.guardandoDescuento = false;

    // Calcular preview inicial
    if (this.pedidoDescuentoEditando) {
      this.calcularPreviewTotales(this.pedidoDescuentoEditando, this.nuevoPorcentajeDescuento);
    }

    this.scrollStack.push(window.scrollY);
    this.modalService
      .open(content, {
        size: "lg",
        scrollable: true,
        centered: true,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          // Limpiar datos al cerrar
          this.pedidoDescuentoEditando = null;
          this.nuevoPorcentajeDescuento = 0;
          this.previewTotales = null;
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          // Limpiar datos al cerrar
          this.pedidoDescuentoEditando = null;
          this.nuevoPorcentajeDescuento = 0;
          this.previewTotales = null;
        },
      );
  }

  /**
   * Calcula el preview de los totales con el nuevo porcentaje de descuento
   * @param pedido Pedido base
   * @param nuevoPorcentaje Nuevo porcentaje de descuento
   */
  calcularPreviewTotales(pedido: Pedido, nuevoPorcentaje: number): void {
    if (!pedido || nuevoPorcentaje < 0 || nuevoPorcentaje > 100) {
      this.previewTotales = null;
      return;
    }

    // Crear una copia del pedido para calcular sin afectar el original
    const pedidoCopia: Pedido = JSON.parse(JSON.stringify(pedido));
    pedidoCopia.porceDescuento = nuevoPorcentaje;

    // Asignar el pedido al servicio de utilidades para calcular
    this.pedidoUtilService.pedido = pedidoCopia;
    this.sincronizarFormaEntrega(pedidoCopia);

    // Recalcular envío y totales usando el mismo método que se usa en la tabla
    this.recalcularEnvioYTotalizarPedido(pedidoCopia);

    // Preparar el preview
    this.previewTotales = {
      totalPedidoSinDescuento: pedidoCopia.totalPedidoSinDescuento || 0,
      totalDescuento: pedidoCopia.totalDescuento || 0,
      totalEnvio: pedidoCopia.totalEnvio || 0,
      subtotal: pedidoCopia.subtotal || 0,
      totalImpuesto: pedidoCopia.totalImpuesto || 0,
      totalPedididoConDescuento: pedidoCopia.totalPedididoConDescuento || 0,
    };
  }

  /**
   * Guarda los cambios del descuento editado
   */
  guardarCambiosDescuento(): void {
    if (!this.pedidoDescuentoEditando) {
      return;
    }

    if (this.nuevoPorcentajeDescuento < 0 || this.nuevoPorcentajeDescuento > 100) {
      this.toastrService.error(
        "El porcentaje de descuento debe estar entre 0 y 100",
        "Error de Validación",
      );
      return;
    }

    this.guardandoDescuento = true;

    // Buscar el pedido original en la lista
    const pedidoOriginal = this.orders.find(
      (p) => p._id === this.pedidoDescuentoEditando?._id || p.nroPedido === this.pedidoDescuentoEditando?.nroPedido,
    );

    if (!pedidoOriginal) {
      this.toastrService.error("No se encontró el pedido en la lista", "Error");
      this.guardandoDescuento = false;
      return;
    }

    // Actualizar el porcentaje de descuento
    pedidoOriginal.porceDescuento = this.nuevoPorcentajeDescuento;

    // Si el descuento es 0, limpiar el cupón aplicado y su snapshot (D-220:
    // dejar descuentoAplicado vivo con el monto viejo resucita el descuento
    // en el próximo getDiscount(), que ahora también lee ese campo).
    // Ticket 1161: tampoco describe el descuento un código que ya no coincide con el porcentaje escrito
    // (fijo, dirigido o envío gratis, o un porcentaje distinto al del código). Se borra con null: con
    // undefined el campo se pierde en el JSON y Firestore conserva el código anterior, que reaparecería.
    const codigoAplicado = pedidoOriginal.descuentoAplicado;
    const codigoYaNoCoincide =
      !!codigoAplicado &&
      (codigoAplicado.tipo !== "porcentaje" || Number(codigoAplicado.valor) !== this.nuevoPorcentajeDescuento);
    if (this.nuevoPorcentajeDescuento === 0 || codigoYaNoCoincide) {
      (pedidoOriginal as any).cuponAplicado = null;
      (pedidoOriginal as any).descuentoAplicado = null;
    }

    // Recalcular todos los totales usando el mismo método que se usa en la tabla
    this.recalcularEnvioYTotalizarPedido(pedidoOriginal);

    // Actualizar el pedido en el backend
    this.ventasService.editOrder(pedidoOriginal, { exigirVersion: true }).subscribe({
      next: (response) => {
        this.guardandoDescuento = false;
        this.toastrService.success(
          `Descuento ${this.nuevoPorcentajeDescuento === 0 ? 'eliminado' : 'actualizado'} exitosamente`,
          "Descuento Actualizado",
          {
            timeOut: 3000,
            progressBar: true,
            positionClass: "toast-bottom-right",
          },
        );

        // Cerrar el modal
        this.modalService.dismissAll();

        // Refrescar los datos de la tabla
        this.refrescarDatos();
      },
      error: (err) => {
        this.guardandoDescuento = false;
        console.error("Error al actualizar el descuento:", err);
        this.toastrService.error(
          "Error al actualizar el descuento. Por favor, intente nuevamente.",
          "Error",
          {
            timeOut: 4000,
            progressBar: true,
            positionClass: "toast-bottom-right",
          },
        );
      },
    });
  }

  /**
   * Elimina el descuento del pedido
   */
  eliminarDescuentoPedido(): void {
    if (!this.pedidoDescuentoEditando) {
      return;
    }

    Swal.fire({
      title: "¿Eliminar descuento?",
      text: "Esta acción eliminará el descuento aplicado al pedido. ¿Desea continuar?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        // Establecer el porcentaje en 0
        this.nuevoPorcentajeDescuento = 0;
        // Guardar los cambios (que ahora eliminará el descuento)
        this.guardarCambiosDescuento();
      }
    });
  }

  /**
   * Elimina directamente un pedido sin mostrar alert (usado cuando ya se confirmó)
   * @param pedido Pedido a eliminar
   */
  private eliminarPedidoCompleto(pedido: Pedido) {
    try {
      console.log(`🗑️ Eliminando pedido completo: ${pedido.nroPedido}`);

      // Eliminar el pedido del backend
      this.ventasService.deleteOrder(pedido).subscribe({
        next: (response) => {
          console.log("✅ Pedido eliminado exitosamente:", response);

          // Mostrar mensaje de éxito
          this.toastrService.success(
            `Pedido ${pedido.nroPedido} eliminado exitosamente`,
            "Pedido Eliminado",
          );

          // Remover el pedido de la lista local
          const index = this.orders.findIndex(
            (order) => order._id === pedido._id,
          );
          if (index !== -1) {
            this.orders.splice(index, 1);
          }

          // Refrescar los datos para actualizar la UI
          this.refrescarDatos();
        },
        error: (error) => {
          console.error("❌ Error al eliminar pedido:", error);
          this.toastrService.error(
            `Error al eliminar el pedido ${pedido.nroPedido}. Inténtalo nuevamente.`,
            "Error al Eliminar",
          );
        },
      });
    } catch (error) {
      console.error("❌ Error inesperado al eliminar pedido:", error);
      this.toastrService.error(
        "Ocurrió un error inesperado al eliminar el pedido",
        "Error",
      );
    }
  }

  /**
   * Elimina automáticamente un pedido que se quedó sin productos
   * @param pedido Pedido sin productos a eliminar
   */
  private eliminarPedidoSinProductos(pedido: Pedido) {
    Swal.fire({
      title: "⚠️ Pedido Sin Productos",
      text: `El pedido ${pedido.nroPedido} se quedó sin productos. Los pedidos sin productos no están permitidos en el sistema. ¿Deseas eliminar automáticamente este pedido?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Sí, eliminar pedido",
      cancelButtonText: "Cancelar",
      allowOutsideClick: false,
      allowEscapeKey: false,
    }).then((result) => {
      if (result.isConfirmed) {
        try {
          console.log(
            `🗑️ Eliminando pedido sin productos: ${pedido.nroPedido}`,
          );

          // Eliminar el pedido del backend
          this.ventasService.deleteOrder(pedido).subscribe({
            next: (response) => {
              console.log(
                "✅ Pedido sin productos eliminado exitosamente:",
                response,
              );

              // Mostrar mensaje de éxito
              this.toastrService.success(
                `Pedido ${pedido.nroPedido} eliminado automáticamente por no tener productos`,
                "Pedido Eliminado",
              );

              // Remover el pedido de la lista local
              const index = this.orders.findIndex(
                (order) => order._id === pedido._id,
              );
              if (index !== -1) {
                this.orders.splice(index, 1);
              }

              // Refrescar los datos para actualizar la UI
              this.refrescarDatos();
            },
            error: (error) => {
              console.error(
                "❌ Error al eliminar pedido sin productos:",
                error,
              );
              this.toastrService.error(
                `Error al eliminar el pedido ${pedido.nroPedido}. Inténtalo nuevamente.`,
                "Error al Eliminar",
              );
            },
          });
        } catch (error) {
          console.error(
            "❌ Error inesperado al eliminar pedido sin productos:",
            error,
          );
          this.toastrService.error(
            "Ocurrió un error inesperado al eliminar el pedido",
            "Error",
          );
        }
      } else {
        // Si el usuario cancela, mostrar mensaje informativo
        this.toastrService.info(
          `El pedido ${pedido.nroPedido} se mantendrá en el sistema pero no tendrá productos. Considera agregar productos o eliminarlo manualmente.`,
          "Pedido Mantenido",
        );
      }
    });
  }

  /**
   * Elimina un producto específico del pedido
   * @param item Producto del carrito a eliminar
   * @param pedido Pedido al que pertenece el producto
   */
  eliminarProductoDelPedido(item: Carrito, pedido: Pedido) {
    // Verificar si se pueden ELIMINAR productos (más restrictivo que modificar)
    // EXCEPTO para productos fantasma que siempre se pueden eliminar
    if (!this.canDeleteProducts(pedido) && !this.isGhostProduct(item)) {
      this.toastrService.warning(
        `No se pueden eliminar productos. Solo se permiten eliminaciones cuando el estado de pago es "Pendiente" o el estado de proceso es "SinProducir". Estado actual - Pago: ${pedido.estadoPago}, Proceso: ${pedido.estadoProceso}`,
        "Eliminación No Permitida",
      );
      return;
    }

    // Mostrar mensaje especial si se está eliminando un producto fantasma
    if (this.isGhostProduct(item)) {
      this.toastrService.info(
        "Eliminando producto fantasma (producto con datos corruptos). Se está saltando la restricción de estado para limpiar el pedido.",
        "Eliminación Especial",
        { timeOut: 5000 },
      );
    }

    // Verificar si será el último producto del pedido
    const seraUltimoProducto = (pedido.carrito?.length || 0) === 1;

    // Si será el último producto, mostrar alert especial primero
    if (seraUltimoProducto) {
      this.confirmarEliminacionUltimoProducto(item, pedido);
      return;
    }

    // Si no será el último producto, proceder con eliminación normal
    this.confirmarEliminacionProducto(item, pedido);
  }

  /**
   * Confirma la eliminación del último producto (que dejará el pedido vacío)
   * @param item Producto a eliminar
   * @param pedido Pedido al que pertenece
   */
  private confirmarEliminacionUltimoProducto(item: Carrito, pedido: Pedido) {
    Swal.fire({
      title: "⚠️ Último Producto del Pedido",
      text: `Al eliminar "${item.producto?.crearProducto?.titulo || "este producto"}" el pedido ${pedido.nroPedido} se quedará sin productos. Los pedidos sin productos no están permitidos en el sistema. ¿Deseas eliminar el producto y el pedido completo?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Sí, eliminar producto y pedido",
      cancelButtonText: "Cancelar",
      allowOutsideClick: false,
      allowEscapeKey: false,
    }).then((result) => {
      if (result.isConfirmed) {
        try {
          // Eliminar el producto del carrito
          const index = pedido.carrito?.findIndex(
            (carritoItem) =>
              carritoItem.producto?.identificacion?.referencia ===
              item.producto?.identificacion?.referencia,
          );

          if (index !== -1 && index !== undefined) {
            // Eliminar el producto del carrito
            pedido.carrito?.splice(index, 1);

            console.log(
              `🗑️ Último producto eliminado del pedido ${pedido.nroPedido}:`,
              {
                producto: item.producto?.crearProducto?.titulo,
                referencia: item.producto?.identificacion?.referencia,
                cantidad: item.cantidad,
              },
            );

            // Recalcular todos los valores del pedido
            pedido = this.actualizarValoresPedido(pedido);

            // Actualizar el pedido en el backend
            this.editOrder(pedido);

            // Mostrar mensaje de éxito
            this.toastrService.success(
              `Producto "${item.producto?.crearProducto?.titulo || "eliminado"}" removido del pedido exitosamente`,
              "Producto Eliminado",
            );

            // Ahora eliminar el pedido completo directamente ya que está vacío
            this.eliminarPedidoCompleto(pedido);
          } else {
            this.toastrService.error(
              "No se pudo encontrar el producto en el pedido",
              "Error al Eliminar",
            );
          }
        } catch (error) {
          console.error("Error al eliminar último producto del pedido:", error);
          this.toastrService.error(
            "Ocurrió un error al eliminar el producto",
            "Error",
          );
        }
      }
    });
  }

  /**
   * Confirma la eliminación de un producto (cuando no es el último)
   * @param item Producto a eliminar
   * @param pedido Pedido al que pertenece
   */
  private confirmarEliminacionProducto(item: Carrito, pedido: Pedido) {
    Swal.fire({
      title: "¿Eliminar producto?",
      text: `¿Estás seguro de que quieres eliminar "${item.producto?.crearProducto?.titulo || "este producto"}" del pedido?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        try {
          // Buscar el índice del producto en el carrito
          const index = pedido.carrito?.findIndex(
            (carritoItem) =>
              carritoItem.producto?.identificacion?.referencia ===
              item.producto?.identificacion?.referencia,
          );

          if (index !== -1 && index !== undefined) {
            const productoId = item.producto?.cd || (item.producto as any)?.id;
            const cantidad = item.cantidad;

            // Eliminar el producto del carrito
            pedido.carrito?.splice(index, 1);

            // Recalcular todos los valores del pedido
            pedido = this.actualizarValoresPedido(pedido);

            // Actualizar el pedido en el backend
            this.editOrder(pedido);

            // Devolver inventario del producto eliminado
            if (productoId && pedido._id) {
              this.ventasService.restoreProductInventory(pedido._id, productoId, cantidad).subscribe({
                next: (res: any) => {
                  if (res?.restored > 0) {
                    this.toastrService.info(
                      `${res.restored} unidades devueltas al inventario`,
                      "Inventario Devuelto",
                    );
                  }
                },
                error: () => {} // No bloquear si falla la devolución
              });
            }

            // Mostrar mensaje de éxito
            this.toastrService.success(
              `Producto "${item.producto?.crearProducto?.titulo || "eliminado"}" removido del pedido exitosamente`,
              "Producto Eliminado",
            );
          } else {
            this.toastrService.error(
              "No se pudo encontrar el producto en el pedido",
              "Error al Eliminar",
            );
          }
        } catch (error) {
          console.error("Error al eliminar producto del pedido:", error);
          this.toastrService.error(
            "Ocurrió un error al eliminar el producto",
            "Error",
          );
        }
      }
    });
  }
  actualizarValoresPedido(order: Pedido) {
    this.pedidoUtilService.pedido = order;

    // Sincronizar forma de entrega antes de actualizar valores
    this.sincronizarFormaEntrega(order);

    // Recalcular descuentos
    order.totalDescuento = this.pedidoUtilService.getDiscount();

    // 🔍 DETECTAR CAMBIOS EN FORMA DE ENTREGA
    const tieneDomicilio = (order.carrito ?? []).some((car) => {
      const forma = car?.configuracion?.datosEntrega?.formaEntrega || "";
      return forma.toLowerCase().includes("domicilio");
    });

    // 🔄 SINCRONIZAR ENVÍO CON FORMA DE ENTREGA ACTUAL
    let costoEnvioAnterior = order.totalEnvio || 0;
    let costoEnvioNuevo = 0;

    // Un código de envío gratis (descuentoAplicado.tipo) lleva el envío a cero, como en el carrito y el backend.
    const envioGratis = order.descuentoAplicado?.tipo === "envio_gratis";

    if (tieneDomicilio && order.envio?.zonaCobro) {
      try {
        costoEnvioNuevo = envioGratis
          ? 0
          : Number(this.pedidoUtilService.getShippingCost(this.allBillingZone));
        order.totalEnvio = costoEnvioNuevo;

        console.log("🚚 ACTUALIZAR VALORES - Envío domicilio detectado:", {
          costoAnterior: costoEnvioAnterior,
          costoNuevo: costoEnvioNuevo,
          formaEntrega: "Domicilio",
          zonaCobro: order.envio.zonaCobro,
        });
      } catch (e) {
        console.warn("No se pudo calcular el costo de envío:", e);
        order.totalEnvio = 0;
        costoEnvioNuevo = 0;
      }
    } else {
      // Recoge en tienda o sin zona de cobro
      if (order.totalEnvio !== 0) {
        console.log(
          "🚚 ACTUALIZAR VALORES - Envío removido (recoge en tienda)",
        );
      }
      order.totalEnvio = 0;
      costoEnvioNuevo = 0;
    }

    // 🔄 CALCULAR SUBTOTAL CORRECTAMENTE - Fórmula consistente con backend
    // 1. Obtener subtotal SOLO de productos (sin envío)
    const subtotalProductos = this.pedidoUtilService.getSubtotal();

    // 2. Valor Bruto (totalPedidoSinDescuento) = SOLO productos (sin envío)
    // CORREGIDO: Antes sumaba envío aquí, lo cual era incorrecto
    order.totalPedidoSinDescuento = subtotalProductos;

    // 3. Calcular descuento SOLO sobre productos (NO sobre envío)
    // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
    const descuento = this.descuentoDelPedido(order, subtotalProductos);
    if (order.porceDescuento || this.tieneDescuentoLinea(order)) order.totalDescuento = descuento;

    // 4. Subtotal = valorBruto - descuento + envío (INCLUYE domicilio)
    const envio = Number(order.totalEnvio || 0);
    order.subtotal = subtotalProductos - descuento + envio;

    // 5. Calcular IVA (incluye IVA de productos + envío, con descuento aplicado)
    const ivaResult = this.checkIVAPrice(order);
    order.totalImpuesto = this.ivaCalculadoOGuardado(ivaResult, order);

    // 6. Total = subtotal + IVA (envío ya está incluido en subtotal)
    order.totalPedididoConDescuento = order.subtotal + order.totalImpuesto;

    console.log("💰 ACTUALIZAR VALORES - Cálculo corregido:", {
      subtotalProductos,
      descuento,
      totalEnvio: order.totalEnvio,
      subtotal: order.subtotal,
      totalImpuesto: order.totalImpuesto,
      totalFinal: order.totalPedididoConDescuento,
      cambioEnvio: costoEnvioAnterior !== costoEnvioNuevo,
      formaEntrega: order.carrito?.map(
        (c) => c.configuracion?.datosEntrega?.formaEntrega,
      ),
    });

    // Ticket 1156: con Tesorería activa el servidor decide anticipo, saldo y estado de pago.
    // Un pago por verificar no es anticipo todavía: si el pedido tiene alguno o ya está en
    // Pospendiente, el recálculo del carrito no los toca. Antes sumaba ese pago, mandaba
    // "Aprobado" y el guard de Tesorería lo bloqueaba con un aviso que el usuario no provocó.
    // Sin Tesorería queda como siempre.
    const tesoreriaDecideElPago =
      this.treasuryService.treasuryEnabledCached === true &&
      (order.estadoPago === EstadoPago.Pospendiente ||
        (order.PagosAsentados ?? []).some((pago) => pago?.estadoVerificacion === "Pendiente"));

    // Recalcular falta por pagar y estado de pago si hay anticipos registrados
    if (!tesoreriaDecideElPago && order.PagosAsentados && order.PagosAsentados.length > 0) {
      const anticipoReal = order.PagosAsentados.reduce((sum, pago) => {
        if (
          pago.formaPago?.toLowerCase().includes("wompi") &&
          pago.estadoVerificacion === "Pendiente"
        ) {
          return sum; // No sumar pagos de Wompi pendientes
        }
        if (
          pago.estadoVerificacion === "Rechazado" ||
          pago.estadoVerificacion === "Cancelado"
        ) {
          return sum; // No sumar pagos rechazados o cancelados
        }
        const valorPago = pago.valor || pago.valorRegistrado || 0;
        return sum + valorPago;
      }, 0);

      order.anticipo = anticipoReal;
      order.faltaPorPagar = Math.max(
        0,
        order.totalPedididoConDescuento - anticipoReal,
      );

      // Recalcular estadoPago completo según nuevo total vs lo pagado
      if (order.faltaPorPagar <= 0) {
        order.estadoPago = EstadoPago.Aprobado;
      } else if (order.estadoPago === EstadoPago.Credito || order.credito?.fecha) {
        // Ticket 1448: un pedido de crédito con saldo sigue en Crédito aunque tenga abonos.
        order.estadoPago = EstadoPago.Credito;
      } else if (anticipoReal > 0 && order.faltaPorPagar < order.totalPedididoConDescuento) {
        order.estadoPago = EstadoPago.PreAprobado;
      } else {
        order.estadoPago = EstadoPago.Pendiente;
      }
    }

    // Sin pagos ni anticipo, el saldo es el total nuevo: antes la pantalla seguía mostrando el saldo viejo tras cambiar los
    // productos (el servidor lo guardaba bien). No toca pedidos sin saldo, con anticipo o cuyo pago decide Tesorería.
    if (!tesoreriaDecideElPago && !order.PagosAsentados?.length && !(Number(order.anticipo) > 0) && Number(order.faltaPorPagar) > 0) {
      order.faltaPorPagar = order.totalPedididoConDescuento;
    }

    return order;
  }

  deleteProductToCart(order: Pedido, carrito: Carrito) {
    // Usar una comparación correcta contra el ítem provisto
    const index: number = (order.carrito ?? []).findIndex(
      (c: any) =>
        c?.producto?.identificacion?.referencia ===
        carrito?.producto?.identificacion?.referencia,
    );
    if (index !== -1) {
      order.carrito?.splice(index, 1);
    }
    // Recalcular totales y estado de pago tras eliminar producto
    order = this.actualizarValoresPedido(order);
    this.editOrder(order);
  }

  deleteOrder(order: Pedido) {
    Swal.fire({
      title: "¿Estás seguro?",
      text: "¡No podrás revertir esto!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Si, eliminarlo",
    }).then((result) => {
      if (result.isConfirmed) {
        this.ventasService.deleteOrder(order).subscribe((data) => {
          console.log(data);
          this.refrescarDatos();
          Swal.fire("Eliminado", "El pedido ha sido eliminado.", "success");
        });
      }
    });
  }

  editSeller(order: Pedido) {
    // Obtener la empresa del pedido para filtrar usuarios
    const empresaPedido = order.company;

    if (!empresaPedido) {
      Swal.fire({
        title: "Error",
        text: "No se puede determinar la empresa del pedido.",
        icon: "error",
        confirmButtonColor: "#3085d6",
        confirmButtonText: "Aceptar",
      });
      return;
    }

    // Cargar la lista de usuarios para mostrar como opciones de asesores
    this.maestroService.consultarUsuarios().subscribe(
      (usuarios: any) => {
        console.log(`🔍 DEBUG ASIGNACIÓN ASESOR - Empresa: ${empresaPedido}`);
        console.log(`📊 Total usuarios obtenidos: ${usuarios.length}`);

        // ✅ CORREGIDO: Filtrar usuarios activos de la empresa específica
        // Incluir TODOS los usuarios activos de la empresa, no solo roles específicos
        const usuariosEmpresa = usuarios.filter((usuario: any) => {
          const esActivo = usuario.activo;
          const esDeEmpresa =
            usuario.empresa === empresaPedido ||
            usuario.company === empresaPedido;

          console.log(`👤 Usuario: ${usuario.nombre} ${usuario.apellido}`, {
            activo: esActivo,
            empresa: usuario.empresa,
            company: usuario.company,
            roles: usuario.roles,
            esDeEmpresa: esDeEmpresa,
          });

          return esActivo && esDeEmpresa;
        });

        console.log(
          `✅ Usuarios filtrados por empresa: ${usuariosEmpresa.length}`,
        );

        if (usuariosEmpresa.length === 0) {
          Swal.fire({
            title: "Error",
            text: `No hay usuarios disponibles en la empresa ${empresaPedido}.`,
            icon: "error",
            confirmButtonColor: "#3085d6",
            confirmButtonText: "Aceptar",
          });
          return;
        }

        // ✅ CORREGIDO: Usar todos los usuarios de la empresa como asesores disponibles
        const asesoresDisponibles = usuariosEmpresa;

        // Crear opciones para el select
        const options = asesoresDisponibles.map((asesor: any) => ({
          value: asesor.cd,
          label: `${asesor.nombre} ${asesor.apellido} (${asesor.email})`,
        }));

        // Agregar opción para el asesor actual si existe
        if (order.asesorAsignado && order.asesorAsignado.nit !== "9999") {
          const asesorActual = asesoresDisponibles.find(
            (a: any) => a.nit === order.asesorAsignado?.nit,
          );
          if (asesorActual) {
            options.unshift({
              value: asesorActual.cd,
              label: `${asesorActual.nombre} ${asesorActual.apellido} (${asesorActual.email}) - ACTUAL`,
            });
          }
        }

        Swal.fire({
          title: "Asignar Asesor",
          text: `Selecciona el asesor que deseas asignar a este pedido de ${empresaPedido}:`,
          input: "select",
          inputOptions: options.reduce((acc, option) => {
            acc[option.value] = option.label;
            return acc;
          }, {} as any),
          inputValue:
            order.asesorAsignado?.nit !== "9999"
              ? asesoresDisponibles.find(
                (a: any) => a.nit === order.asesorAsignado?.nit,
              )?.cd
              : "",
          showCancelButton: true,
          confirmButtonColor: "#3085d6",
          cancelButtonColor: "#d33",
          confirmButtonText: "Asignar Asesor",
          cancelButtonText: "Cancelar",
          inputValidator: (value) => {
            if (!value) {
              return "Debes seleccionar un asesor";
            }
            return null;
          },
        }).then((result) => {
          if (result.isConfirmed && result.value) {
            const asesorSeleccionado = asesoresDisponibles.find(
              (a: any) => a.cd === result.value,
            );

            if (asesorSeleccionado) {
              const userLite: UserLite = {
                name: `${asesorSeleccionado.nombre} ${asesorSeleccionado.apellido}`,
                email: asesorSeleccionado.email,
                nit: asesorSeleccionado.nit,
              };

              order.asesorAsignado = userLite;
              this.editOrder(order);

              Swal.fire({
                title: "Asesor Asignado",
                text: `El asesor ${userLite.name} ha sido asignado exitosamente al pedido.`,
                icon: "success",
                confirmButtonColor: "#3085d6",
                confirmButtonText: "Aceptar",
              });
            }
          }
        });
      },
      (error) => {
        console.error("Error al cargar usuarios:", error);
        Swal.fire({
          title: "Error",
          text: "No se pudo cargar la lista de asesores. Intenta nuevamente.",
          icon: "error",
          confirmButtonColor: "#3085d6",
          confirmButtonText: "Aceptar",
        });
      },
    );
  }

  buscarPorFechas(table?: Table): void {
    // Implementar lógica para filtrar los pedidos entre fechaInicial y fechaFinal
    const filter = {
      fechaInicial: this.fechaInicial,
      fechaFinal: this.fechaFinal,
      tipoFecha: "fechaCreacion",
      company: (() => { const c = JSON.parse(localStorage.getItem("currentCompany") || '{}'); return c.nomComercial || c.nombreComercio; })(),
      estadoProceso: this.isFromProduction
        ? [
          EstadoProceso.SinProducir,
          EstadoProceso.EnProduccion,
          EstadoProceso.ProducidoParcialmente,
        ]
        : ["Todos"],
    };
    this.ventasService.getOrdersByFilter(filter).subscribe((data: Pedido[]) => {
      console.log(data);
      this.orders = data;
      this.loading = false;
    });

    if (table) {
      table.clear();
    }
  }

  filtrarParaHoy(): void {
    // Ajustar fechaInicial y fechaFinal al día actual
    const fechaActual = new Date();
    this.fechaInicial = fechaActual.toISOString().split("T")[0];
    this.fechaFinal = fechaActual.toISOString().split("T")[0];
    // Update Date objects for calendar components
    this.fechaInicialDate = new Date(fechaActual);
    this.fechaFinalDate = new Date(fechaActual);
    this.refrescarDatos(true);
  }
  filter(event) {
    console.log(event);
  }

  filtrarParaManana(): void {
    // Ajustar las fechas para mañana
    const fechaManana = new Date();
    fechaManana.setDate(fechaManana.getDate() + 1);
    this.fechaInicial = fechaManana.toISOString().split("T")[0];
    this.fechaFinal = fechaManana.toISOString().split("T")[0];
    // Update Date objects for calendar components
    this.fechaInicialDate = new Date(fechaManana);
    this.fechaFinalDate = new Date(fechaManana);
    this.refrescarDatos(true);
  }

  filtrarParaPasadoManana(): void {
    // Ajustar las fechas para pasado mañana
    const fechaPasadoManana = new Date();
    fechaPasadoManana.setDate(fechaPasadoManana.getDate() + 2);
    this.fechaInicial = fechaPasadoManana.toISOString().split("T")[0];
    this.fechaFinal = fechaPasadoManana.toISOString().split("T")[0];
    // Update Date objects for calendar components
    this.fechaInicialDate = new Date(fechaPasadoManana);
    this.fechaFinalDate = new Date(fechaPasadoManana);
    this.refrescarDatos(true);
  }

  AsentarPago(content, order: Pedido) {
    this.scrollStack.push(window.scrollY);
    this.pedidoSeleccionado = order;
    this.modalService
      .open(content, {
        size: "xl",
        scrollable: true,
        centered: true,
        fullscreen: false,
        ariaLabelledBy: "modal-basic-title",
      })
      .result.then(
        (result) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
        },
        (reason) => {
          const last = this.scrollStack.pop();
          if (last !== undefined) {
            setTimeout(() => {
              window.scrollTo({ top: last });
            }, 0);
          }
          if (reason == "Cross click") {
            return;
          }
          if (reason && reason.nroPedido) {
            const index = this.orders.findIndex(
              (p) => p.nroPedido === reason.nroPedido,
            );
            if (index !== -1) {
              this.orders[index] = { ...reason };
            }
            this.updatePagosOnly(reason);
          }
        },
      );
  }

  overridePedidoByEntrega(event: Pedido) {
    this.pedidoSeleccionado = event;
  }

  /**
   * Actualiza el pedido con los datos de facturación seleccionados y lo guarda
   * @param event Pedido actualizado con datos de facturación
   */
  overridePedidoByFacturacion(event: Pedido) {
    this.pedidoSeleccionado = event;
    // Guardar el pedido con los nuevos datos de facturación
    this.editOrder(this.pedidoSeleccionado);
    console.log('📧 Datos de facturación actualizados y guardados:', this.pedidoSeleccionado.facturacion);
  }

  /**
   * Exporta pedidos a Excel usando endpoint dedicado SIN LÍMITE de paginación
   * Obtiene TODOS los pedidos que coincidan con el filtro de fechas
   * @since 2025.11.24 - Nuevo endpoint dedicado para exportación sin límites
   */
  async exportarExcel(): Promise<void> {
    // Ticket 1691: el listado de pedidos con formato o el informe de ventas del periodo.
    const tipo = await this.escogerExporte();
    if (!tipo) return;

    // Mostrar loading
    this.loading = true;
    const toastRef = this.toastrService.info(
      'Preparando exportación... Esto puede tomar un momento.',
      'Exportando',
      { disableTimeOut: true, tapToDismiss: false }
    );

    try {
      // Obtener datos de la empresa actual
      const currentCompany = JSON.parse(localStorage.getItem("currentCompany") || '{}');
      const company = currentCompany.nomComercial || currentCompany.nombreComercio;

      if (!company) {
        throw new Error('No se encontró la empresa actual');
      }

      // Ensure dates are set with fallback to today
      const fechaInicial = this.fechaInicial || new Date().toISOString().split("T")[0];
      const fechaFinal = this.fechaFinal || new Date().toISOString().split("T")[0];

      // Formatear fechas para el backend
      const startDate = new Date(fechaInicial + "T00:00:00");
      const endDate = new Date(fechaFinal + "T23:59:59.999");

      console.log(`📤 Exportando pedidos: ${startDate.toISOString()} a ${endDate.toISOString()}`);

      // Usar el nuevo endpoint dedicado para exportación SIN LÍMITES
      const response = await this.ventasService.getAllOrdersForExportDirect(
        company,
        startDate.toISOString(),
        endDate.toISOString(),
        'fechaCreacion'
      ).toPromise();

      if (response && response.success && response.orders && response.orders.length > 0) {
        console.log(`✅ Obtenidos ${response.orders.length} pedidos para exportar (totalItems: ${response.totalItems})`);

        // Procesar los pedidos igual que en refrescarDatos
        // Consistente con PaymentService y recalcularEnvioYTotalizarPedido
        const pedidosProcesados = response.orders.map((order: any) => {
          const subtotalProductos = Number(this.checkPriceScale(order) || 0);
          const envio = Number(order.totalEnvio || 0);

          // 1. Valor Bruto (totalPedidoSinDescuento) = SOLO productos (sin envío)
          order.totalPedidoSinDescuento = subtotalProductos;

          // 2. Calcular descuento SOLO sobre productos (NO sobre envío)
          // Ticket 1654: línea y global compuestos, igual que el backend (antes el global iba sobre el bruto).
          const descuento = this.descuentoDelPedido(order, subtotalProductos);
          if (order.porceDescuento || this.tieneDescuentoLinea(order)) order.totalDescuento = descuento;

          // 3. Subtotal = valorBruto - descuento + envío (INCLUYE domicilio)
          order.subtotal = subtotalProductos - descuento + envio;

          // 4. Calcular IVA (incluye IVA de productos + envío, con descuento aplicado internamente)
          const ivaResultExport = this.checkIVAPrice(order);
          order.totalImpuesto = this.ivaCalculadoOGuardado(ivaResultExport, order);

          // 5. Total = subtotal + IVA (envío ya está incluido en subtotal)
          order.totalPedididoConDescuento = order.subtotal + order.totalImpuesto;

          if (order.PagosAsentados && order.PagosAsentados.length > 0) {
            order.anticipo = order.PagosAsentados.reduce((acc, pago) => {
              const estadoValido = pago.estadoVerificacion !== "Rechazado" && pago.estadoVerificacion !== "Cancelado";
              if (estadoValido) {
                return acc + Number(pago.valor || pago.valorRegistrado || 0);
              }
              return acc;
            }, 0);
          }

          order.faltaPorPagar = Math.max(0, Number(order.totalPedididoConDescuento || 0) - Number(order.anticipo || 0));
          return order;
        });

        // Exportar a Excel
        await this.exportarExcelConDatos(pedidosProcesados, tipo, company, fechaInicial, fechaFinal);

        // Cerrar toast de progreso
        this.toastrService.clear(toastRef.toastId);
        this.toastrService.success(
          `Exportados ${pedidosProcesados.length} pedidos exitosamente`,
          'Exportación completada'
        );
      } else if (response && response.orders && response.orders.length === 0) {
        this.toastrService.clear(toastRef.toastId);
        this.toastrService.warning(
          'No se encontraron pedidos en el rango de fechas seleccionado',
          'Sin datos'
        );
      } else {
        throw new Error(response?.error || 'No se recibieron datos del servidor');
      }
    } catch (error: any) {
      console.error('❌ Error al obtener pedidos para exportar:', error);
      this.toastrService.clear();
      // Ticket 1081: el backend explica por qué no exporta (rango con más de 6000
      // pedidos u otra exportación en curso) en `error.error.error`.
      this.toastrService.error(
        error?.error?.error || error.message || 'Error al obtener los pedidos para exportar. Intente nuevamente.',
        'Error de exportación'
      );
    } finally {
      this.loading = false;
    }
  }

  /**
   * Ticket 1691 (D-752): pregunta qué descargar. «Informe de ventas» = resumen, desgloses y
   * gráficos más el detalle; «Listado de pedidos» = el detalle con formato.
   */
  private async escogerExporte(): Promise<'informe' | 'pedidos' | null> {
    const r = await Swal.fire({
      title: this.translate.instant('ventas.list.exportar.titulo'),
      text: this.translate.instant('ventas.list.exportar.texto'),
      icon: 'question',
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: this.translate.instant('ventas.list.exportar.informe'),
      denyButtonText: this.translate.instant('ventas.list.exportar.pedidos'),
      cancelButtonText: this.translate.instant('ventas.list.exportar.cancelar'),
      confirmButtonColor: '#5F3FE0',
      denyButtonColor: '#6B6890',
    });
    if (r.isConfirmed) return 'informe';
    if (r.isDenied) return 'pedidos';
    return null;
  }

  /**
   * Ticket 1691 (D-752): escribe el Excel con los pedidos ya procesados (los mismos valores del
   * listado). `exceljs` y `echarts` se cargan solo aquí.
   */
  private async exportarExcelConDatos(
    pedidos: Pedido[],
    tipo: 'informe' | 'pedidos',
    empresa: string,
    desde: string,
    hasta: string,
  ): Promise<void> {
    const informe = armarInforme(pedidos, empresa, desde, hasta);
    const ExcelJS = await import('exceljs');
    const ahora = new Date();
    let libro: any;
    if (tipo === 'informe') {
      const graficos = await dibujarGraficos(informe);
      const usuario = (() => {
        try {
          const u = JSON.parse(localStorage.getItem('user') || '{}');
          return u?.name || u?.nombre || u?.email || '';
        } catch {
          return '';
        }
      })();
      libro = construirLibroInformeVentas(ExcelJS, { informe, usuario, ahora, graficos });
    } else {
      libro = construirLibroPedidos(ExcelJS, informe, ahora);
    }
    const buffer = await libro.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nombreArchivo(tipo === 'informe' ? 'Informe_ventas' : 'Pedidos', empresa, desde, hasta)}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /**
   * Construye el objeto de filtro actual basado en el estado del componente
   * Usado para exportación y otras operaciones que necesitan el filtro completo
   */
  private buildCurrentFilter(): any {
    // Ensure dates are set with fallback to today
    const fechaInicial = this.fechaInicial || new Date().toISOString().split("T")[0];
    const fechaFinal = this.fechaFinal || new Date().toISOString().split("T")[0];

    const startDate = new Date(fechaInicial + "T00:00:00");
    const endDate = new Date(fechaFinal + "T23:59:59.999");

    const filter: any = {
      fechaInicial: startDate.toISOString(),
      fechaFinal: endDate.toISOString(),
      company: (() => { const c = JSON.parse(localStorage.getItem("currentCompany") || '{}'); return c.nomComercial || c.nombreComercio; })(),
      tipoFecha: "fechaCreacion", // Cambiado de fechaEntrega a fechaCreacion para incluir TODOS los pedidos
      estadoProceso: ["Todos"],
    };

    // Agregar búsqueda global si existe
    if (this.searchQuery && this.searchQuery.trim() !== '') {
      filter.globalFilter = this.searchQuery.trim();
    }

    // Apply quick filters for payment status
    if (this.quickFilters.estadoPago !== "all") {
      filter.estadosPago = [this.quickFilters.estadoPago];
    } else {
      if (this.isFromProduction) {
        filter.estadosPago = ["Pospendiente", "PreAprobado", "Aprobado", "Pendiente"];
      } else {
        filter.estadosPago = ["Pospendiente", "PreAprobado", "Aprobado", "Pendiente", "Rechazado", "Precancelado", "Cancelado"];
      }
    }

    // Apply quick filters for process status
    if (this.quickFilters.estadoProceso !== "all") {
      filter.estadoProceso = [this.quickFilters.estadoProceso];
    }

    return filter;
  }

  firstEvent(ev: string): void {
    if (new Date(ev) > new Date(this.fechaFinal)) {
      this.fechaFinal = ev;
      this.clearFilter();
      this.refrescarDatos(true);
    }
    this.saveFiltersState();
  }

  secondEvent(ev): void {
    if (ev < this.fechaInicial) {
      this.fechaInicial = ev;
      this.clearFilter();
    }
    this.saveFiltersState();
  }

  clearFilter(): void {
    this.orders = [];
  }

  // Métodos para manejo de columnas
  loadColumnConfiguration(): void {
    const savedColumns = localStorage.getItem("ventasListColumns");
    if (savedColumns) {
      try {
        const parsed = JSON.parse(savedColumns);
        // Validar que las columnas guardadas coincidan con las actuales
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Fusionar columnas guardadas con columnas por defecto (para agregar nuevas columnas)
          const defaultColumns = [...this.displayedColumns];
          const savedFields = parsed.map((col: any) => col.field);

          // Agregar columnas nuevas que no existen en las guardadas
          const newColumns = defaultColumns.filter(col => !savedFields.includes(col.field));
          if (newColumns.length > 0) {
            console.log('📋 Nuevas columnas detectadas:', newColumns.map(c => c.field).join(', '));
            // Insertar nuevas columnas antes de la última columna (generalmente 'opciones')
            this.displayedColumns = [...parsed, ...newColumns];
          } else {
            this.displayedColumns = parsed;
          }
        }
      } catch (e) {
        console.error("Error parsing saved columns configuration", e);
      }
    }

    // Asegurar que la columna 'detalles' esté siempre primera y visible
    const detallesIndex = this.displayedColumns.findIndex(
      (col) => col.field === "detalles",
    );
    if (detallesIndex > 0) {
      const detallesColumn = this.displayedColumns.splice(detallesIndex, 1)[0];
      this.displayedColumns.unshift(detallesColumn);
    }
    if (detallesIndex >= 0) {
      this.displayedColumns[0].visible = true;
    }

    // Inicializar columnas seleccionadas manteniendo el orden
    // La columna 'detalles' debe estar siempre incluida y primera
    this.selectedColumns = this.displayedColumns.filter((col) => col.visible);
    this.updateVisibleColumnsSet();

    // Verificar que 'detalles' esté en selectedColumns y sea la primera
    const detallesInSelected = this.selectedColumns.findIndex(
      (col) => col.field === "detalles",
    );
    if (detallesInSelected === -1) {
      // Si no está, agregarla al inicio
      const detallesColumn = this.displayedColumns.find(
        (col) => col.field === "detalles",
      );
      if (detallesColumn) {
        this.selectedColumns.unshift(detallesColumn);
      }
    } else if (detallesInSelected > 0) {
      // Si está pero no es la primera, moverla al inicio
      const detallesColumn = this.selectedColumns.splice(
        detallesInSelected,
        1,
      )[0];
      this.selectedColumns.unshift(detallesColumn);
    }
  }

  saveColumnConfiguration(): void {
    localStorage.setItem(
      "ventasListColumns",
      JSON.stringify(this.displayedColumns),
    );
  }

  isColumnVisible(field: string): boolean {
    return field === "detalles" || this.visibleColumnsSet.has(field);
  }

  private updateVisibleColumnsSet(): void {
    this.visibleColumnsSet = new Set(this.selectedColumns.map((col) => col.field));
  }

  onColumnSelectionChange(): void {
    // Actualizar la propiedad visible en displayedColumns basado en selectedColumns
    this.displayedColumns.forEach((col) => {
      col.visible = this.selectedColumns.some(
        (selected) => selected.field === col.field,
      );
    });

    // Asegurar que la columna 'detalles' esté siempre visible
    const detallesColumn = this.displayedColumns.find(
      (col) => col.field === "detalles",
    );
    if (detallesColumn) {
      detallesColumn.visible = true;
      if (!this.selectedColumns.some((col) => col.field === "detalles")) {
        this.selectedColumns.unshift(detallesColumn);
      }
    }

    // Guardar la configuración en localStorage
    this.saveColumnConfiguration();
  }

  resetColumnConfig(): void {
    this.displayedColumns = [
      { field: "detalles", header: "Detalles", visible: true, type: "actions" },
      {
        field: "nroPedido",
        header: "# Pedido",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "fechaEntrega",
        header: "Fecha entrega",
        visible: true,
        type: "date",
        filterable: true,
      },
      { field: "opciones", header: "Opciones", visible: true, type: "actions" },
      {
        field: "estadoPago",
        header: "Estado de Pago",
        visible: true,
        type: "status",
        filterable: true,
      },
      {
        field: "estadoProceso",
        header: "Estado de Proceso",
        visible: true,
        type: "status",
        filterable: true,
      },
      {
        field: "validacion",
        header: "Validación",
        visible: true,
        type: "boolean",
        filterable: true,
      },
      {
        field: "cliente",
        header: "Cliente",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "valorBruto",
        header: "Valor Bruto",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "descuento",
        header: "Descuento",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "domicilio",
        header: "Domicilio",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "subtotal",
        header: "Subtotal",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "iva",
        header: "IVA",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "total",
        header: "Total",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "anticipo",
        header: "Anticipo",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "faltaPorPagar",
        header: "Falta por Pagar",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "fechaCreacion",
        header: "Fecha de compra",
        visible: true,
        type: "date",
        filterable: true,
      },
      {
        field: "ciudad",
        header: "Ciudad",
        visible: false,
        type: "text",
        filterable: true,
      },
      {
        field: "referencia",
        header: "Referencia",
        visible: false,
        type: "text",
        filterable: true,
      },
      {
        field: "zonaCobro",
        header: "Zona de Entrega",
        visible: false,
        type: "text",
        filterable: true,
      },
      {
        field: "formaEntrega",
        header: "Forma de Entrega",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "horarioEntrega",
        header: "Horario de Entrega",
        visible: true,
        type: "text",
        filterable: true,
      },
      // Nueva columna para mostrar el canal de procedencia del pedido
      {
        field: "channel",
        header: "Canal",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "vendedor",
        header: "Vendedor",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "ultimaImpresion",
        header: "Última impresión",
        visible: true,
        type: "date",
        filterable: false,
      },
    ];

    // Re-inicializar para asegurar orden correcto
    this.initializeColumns();

    // Asegurar que selectedColumns mantenga el orden correcto con 'detalles' primero
    this.selectedColumns = this.displayedColumns.filter((col) => col.visible);
    this.updateVisibleColumnsSet();
    this.saveColumnConfiguration();
  }

  // Métodos específicos para manejo de columnas de producción
  loadColumnConfigurationProduccion(): void {
    const savedColumns = localStorage.getItem("ventasListProduccionColumns");
    if (savedColumns) {
      try {
        const parsed = JSON.parse(savedColumns);
        // Validar que las columnas guardadas coincidan con las actuales
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.displayedColumnsProduccion = parsed;
        }
      } catch (e) {
        console.error(
          "Error parsing saved production columns configuration",
          e,
        );
      }
    }
    // Inicializar columnas seleccionadas de producción
    this.selectedColumnsProduccion = this.displayedColumnsProduccion.filter(
      (col) => col.visible,
    );
  }

  saveColumnConfigurationProduccion(): void {
    localStorage.setItem(
      "ventasListProduccionColumns",
      JSON.stringify(this.displayedColumnsProduccion),
    );
  }

  onColumnSelectionChangeProduccion(newSelected: ColumnDefinition[]): void {
    this.selectedColumnsProduccion = newSelected;
    // Actualizar la propiedad visible en displayedColumnsProduccion basado en selectedColumnsProduccion
    this.displayedColumnsProduccion.forEach((col) => {
      col.visible = this.selectedColumnsProduccion.some(
        (selected) => selected.field === col.field,
      );
    });
    // Guardar la configuración en localStorage
    this.saveColumnConfigurationProduccion();
  }

  resetColumnConfigProduccion(): void {
    this.displayedColumnsProduccion = [
      {
        field: "producto",
        header: "Producto",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "referencia",
        header: "Referencia",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "ultimaImpresion",
        header: "Última impresión",
        visible: true,
        type: "date",
        filterable: false,
      },
      {
        field: "revisadoParaProduccion",
        header: "Revisado",
        visible: true,
        type: "date",
        filterable: true,
      },
      {
        field: "nroPedido",
        header: "# Pedido",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "cantidad",
        header: "Cantidad",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "cliente",
        header: "Cliente",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "estadoPago",
        header: "Estado de Pago",
        visible: true,
        type: "status",
        filterable: true,
      },
      {
        field: "estadoProceso",
        header: "Estado de Proceso",
        visible: true,
        type: "status",
        filterable: true,
      },
      {
        field: "validacion",
        header: "Validación",
        visible: true,
        type: "status",
        filterable: true,
      },
      {
        field: "totalPedidoSinDescuento",
        header: "Valor Bruto",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "totalDescuento",
        header: "Descuento",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "totalEnvio",
        header: "Domicilio",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "subtotal",
        header: "Subtotal",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "totalImpuesto",
        header: "IVA",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "totalPedididoConDescuento",
        header: "Total",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "anticipo",
        header: "Anticipo",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "faltaPorPagar",
        header: "Falta por Pagar",
        visible: true,
        type: "currency",
        filterable: true,
      },
      {
        field: "fechaEntrega",
        header: "Fecha Entrega",
        visible: true,
        type: "date",
        filterable: true,
      },
      {
        field: "fechaCreacion",
        header: "Fecha de compra",
        visible: true,
        type: "date",
        filterable: true,
      },
      {
        field: "ciudad",
        header: "Ciudad",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "zonaCobro",
        header: "Zona de Entrega",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "formaEntrega",
        header: "Forma de Entrega",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "horarioEntrega",
        header: "Horario de Entrega",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "channel",
        header: "Canal",
        visible: true,
        type: "text",
        filterable: true,
      },
      {
        field: "vendedor",
        header: "Vendedor",
        visible: true,
        type: "text",
        filterable: true,
      },
    ];
    // Asegurar que selectedColumnsProduccion mantenga la nueva configuración
    this.selectedColumnsProduccion = this.displayedColumnsProduccion.filter(
      (col) => col.visible,
    );
    this.saveColumnConfigurationProduccion();
  }

  private initializeColumns(): void {
    // Asegurar que la columna 'detalles' esté siempre primera
    const detallesIndex = this.displayedColumns.findIndex(
      (col) => col.field === "detalles",
    );
    if (detallesIndex > 0) {
      const detallesColumn = this.displayedColumns.splice(detallesIndex, 1)[0];
      this.displayedColumns.unshift(detallesColumn);
    }

    // Asegurar que la columna 'detalles' esté visible
    const detallesColumn = this.displayedColumns.find(
      (col) => col.field === "detalles",
    );
    if (detallesColumn) {
      detallesColumn.visible = true;
    }
  }

  getVisibleColumnsCount(): number {
    // Siempre incluir la columna 'detalles' en el conteo
    const visibleCount = this.selectedColumns.length;
    const hasDetalles = this.selectedColumns.some(
      (col) => col.field === "detalles",
    );
    return hasDetalles ? visibleCount : visibleCount + 1;
  }

  getVisibleColumnFields(): string[] {
    return this.selectedColumns.map((col) => col.field);
  }

  // Nuevos métodos para filtros modernos
  toggleColumnConfig(): void {
    this.showColumnConfig = !this.showColumnConfig;
  }

  toggleFilters(): void {
    this.showFilters = !this.showFilters;
    this.saveFiltersState();
  }

  getActiveFiltersCount(): number {
    let count = 0;
    if (this.fechaInicial) count++;
    if (this.fechaFinal) count++;
    if (this.nroPedido) count++;
    if (this.quickFilters.estadoPago !== "all") count++;
    if (this.quickFilters.estadoProceso !== "all") count++;
    return count;
  }

  hasActiveFilters(): boolean {
    return !!(
      this.fechaInicial ||
      this.fechaFinal ||
      this.nroPedido ||
      this.quickFilters.estadoPago !== "all" ||
      this.quickFilters.estadoProceso !== "all"
    );
  }

  clearDateFilter(type: "inicial" | "final"): void {
    if (type === "inicial") {
      this.fechaInicial = "";
      this.fechaInicialDate = null;
    } else {
      this.fechaFinal = "";
      this.fechaFinalDate = null;
    }
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  // Métodos para rangos de fecha predefinidos
  setDateRange(range: string): void {
    const today = new Date();
    const startOfWeek = new Date(
      today.setDate(today.getDate() - today.getDay()),
    );
    const endOfWeek = new Date(
      today.setDate(today.getDate() - today.getDay() + 6),
    );

    switch (range) {
      case "today":
        const todayDate = new Date();
        this.fechaInicial = todayDate.toISOString().split("T")[0];
        this.fechaFinal = todayDate.toISOString().split("T")[0];
        this.fechaInicialDate = new Date(todayDate);
        this.fechaFinalDate = new Date(todayDate);
        break;
      case "week":
        this.fechaInicial = startOfWeek.toISOString().split("T")[0];
        this.fechaFinal = endOfWeek.toISOString().split("T")[0];
        this.fechaInicialDate = new Date(startOfWeek);
        this.fechaFinalDate = new Date(endOfWeek);
        break;
      case "month":
        const startOfMonth = new Date(
          new Date().getFullYear(),
          new Date().getMonth(),
          1,
        );
        const endOfMonth = new Date(
          new Date().getFullYear(),
          new Date().getMonth() + 1,
          0,
        );
        this.fechaInicial = startOfMonth.toISOString().split("T")[0];
        this.fechaFinal = endOfMonth.toISOString().split("T")[0];
        this.fechaInicialDate = new Date(startOfMonth);
        this.fechaFinalDate = new Date(endOfMonth);
        break;
      case "lastWeek":
        const lastWeekStart = new Date(
          today.setDate(today.getDate() - today.getDay() - 7),
        );
        const lastWeekEnd = new Date(
          today.setDate(today.getDate() - today.getDay() - 1),
        );
        this.fechaInicial = lastWeekStart.toISOString().split("T")[0];
        this.fechaFinal = lastWeekEnd.toISOString().split("T")[0];
        this.fechaInicialDate = new Date(lastWeekStart);
        this.fechaFinalDate = new Date(lastWeekEnd);
        break;
      case "lastMonth":
        const lastMonthStart = new Date(
          new Date().getFullYear(),
          new Date().getMonth() - 1,
          1,
        );
        const lastMonthEnd = new Date(
          new Date().getFullYear(),
          new Date().getMonth(),
          0,
        );
        this.fechaInicial = lastMonthStart.toISOString().split("T")[0];
        this.fechaFinal = lastMonthEnd.toISOString().split("T")[0];
        this.fechaInicialDate = new Date(lastMonthStart);
        this.fechaFinalDate = new Date(lastMonthEnd);
        break;
    }
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  // Métodos para filtros rápidos (movido abajo para evitar duplicación)

  clearQuickFilter(type: "estadoPago" | "estadoProceso"): void {
    this.quickFilters[type] = "all";
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  clearAllFilters(): void {
    this.fechaInicial = "";
    this.fechaFinal = "";
    this.fechaInicialDate = null;
    this.fechaFinalDate = null;
    this.nroPedido = null;
    this.quickFilters = {
      estadoPago: "all",
      estadoProceso: "all",
    };
    // Cerrar filtros si no hay filtros activos
    if (!this.hasActiveFilters()) {
      this.showFilters = false;
    }
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  /** Ticket 1075: "DAD-013699", "DAD-13699" o "dad013699"; no un nombre o un teléfono. */
  private esNumeroDePedido(texto: string): boolean {
    return /^[A-Za-z]{2,5}-?\d{3,}$/.test(String(texto || '').trim());
  }

  /**
   * Ticket 1075: busca el pedido por su número (una consulta directa, ~1 s) y abre
   * la lista en el día en que se creó. Si no aparece, sigue como antes: 2 años.
   */
  private abrirEnElDiaDelPedido(nroPedido: string): void {
    this.ubicandoPedidoBuscado = true;
    this.ventasService.getOrdersByNroPedido(nroPedido.trim()).pipe(
      catchError(() => of([])),
      takeUntil(this.destroy$),
    ).subscribe((resp: any) => {
      const lista: any[] = Array.isArray(resp) ? resp : (resp?.data || []);
      const pedido = lista.find((p) => String(p?.nroPedido || '').toUpperCase() === nroPedido.trim().toUpperCase()) || lista[0];
      const creado = pedido?.fechaCreacion ? new Date(pedido.fechaCreacion) : null;

      let desde: Date;
      let hasta: Date;
      if (creado && !isNaN(creado.getTime())) {
        desde = new Date(creado); desde.setHours(0, 0, 0, 0);
        hasta = new Date(creado); hasta.setHours(23, 59, 59, 999);
      } else {
        desde = new Date(); desde.setFullYear(desde.getFullYear() - 2);
        hasta = new Date();
      }

      this.fechaInicial = desde.toISOString().split('T')[0];
      this.fechaFinal = hasta.toISOString().split('T')[0];
      this.fechaInicialDate = desde;
      this.fechaFinalDate = hasta;
      this.sharedFilterService.updateFilterState({
        searchQuery: this.searchQuery,
        fechaInicial: desde,
        fechaFinal: hasta,
      });

      this.ubicandoPedidoBuscado = false;
      this.refrescarDatos(true);
    });
  }

  // Métodos para persistir estado de filtros
  private loadFiltersState(): void {
    // Si hay navegación directa a un pedido (buscar + fecha en URL), no pisar las
    // fechas que ya fijó el queryParams handler — de lo contrario el refrescarDatos
    // usa las fechas guardadas de la sesión anterior y no encuentra el pedido.
    const snapParams = this.route.snapshot.queryParams;
    const navDirectaAPedido = !!snapParams['buscar'];

    const savedState = localStorage.getItem("ventasFiltersState");
    if (savedState) {
      try {
        const state = JSON.parse(savedState);

        // Restore UI state (existing logic)
        this.showFilters = state.showFilters || false;

        // Restore filter values (NEW) — saltar fechas si venimos de navegación directa
        if (!navDirectaAPedido) {
          if (state.fechaInicial) {
            this.fechaInicial = state.fechaInicial;
            this.fechaInicialDate = this.stringToDate(state.fechaInicial);
          }
          if (state.fechaFinal) {
            this.fechaFinal = state.fechaFinal;
            this.fechaFinalDate = this.stringToDate(state.fechaFinal);
          }
        }
        if (state.nroPedido) this.nroPedido = state.nroPedido;
        if (state.quickFilters) {
          this.quickFilters = { ...this.quickFilters, ...state.quickFilters };
        }

        // Auto-open filters if there are active filters
        if (this.hasActiveFilters()) {
          this.showFilters = true;
        }
      } catch (e) {
        console.error("Error loading filters state", e);
        this.showFilters = false;
      }
    }

    // Ensure Date objects are always initialized even if no saved state
    // or if saved state doesn't have dates
    if (!this.fechaInicialDate && this.fechaInicial) {
      this.fechaInicialDate = this.stringToDate(this.fechaInicial);
    }
    if (!this.fechaFinalDate && this.fechaFinal) {
      this.fechaFinalDate = this.stringToDate(this.fechaFinal);
    }
  }

  private saveFiltersState(): void {
    const state = {
      showFilters: this.showFilters,
      fechaInicial: this.fechaInicial,
      fechaFinal: this.fechaFinal,
      nroPedido: this.nroPedido,
      quickFilters: { ...this.quickFilters },
      timestamp: new Date().getTime(),
    };
    localStorage.setItem("ventasFiltersState", JSON.stringify(state));
  }

  // Auto-abrir filtros cuando se aplicen filtros rápidos
  setQuickFilter(type: "estadoPago" | "estadoProceso", value: string): void {
    this.quickFilters[type] = value;
    // Abrir filtros si se aplica un filtro
    if (value !== "all" && !this.showFilters) {
      this.showFilters = true;
    }
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  // ==================== BODEGAS ====================
  private cargarBodegas(): void {
    this.bodegaService.getBodegasByChannelName("Venta Asistida").subscribe({
      next: (bodegas) => {
        this.bodegas = bodegas;
      },
      error: () => {
        console.error("Error cargando bodegas");
      },
    });
  }

  onWarehouseChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.seleccionarBodegaPorId(target.value);
  }

  /**
   * Cambia la bodega de la recompra por su business code. Además del selector,
   * lo dispara el catálogo cuando el vendedor elige desde el desglose de
   * existencias la bodega donde sí hay el producto.
   */
  seleccionarBodegaPorId(idBodega: string): void {
    const selected = this.bodegas?.find((b) => b.idBodega === idBodega);

    if (selected) {
      if (this.selectedWarehouse?.idBodega === selected.idBodega) return;
      this.selectedWarehouse = selected;

      if (this.recompraCmp) {
        // Pasar objeto completo de bodega para mantener formato de filtro en e-commerce (igual que Crear-Ventas)
        this.recompraCmp.bodega = selected;
        if (typeof this.recompraCmp.filtrarProductos === "function") {
          this.recompraCmp.filtrarProductos();
        }
      }
    } else {
      this.selectedWarehouse = null;
    }
  }

  // === Maneja el evento citySelected proveniente de app-ecomerce-products ===
  onCitySelect(ciudad: any): void {
    if (ciudad && ciudad !== "seleccione") {
      this.ciudadSeleccionada = ciudad;
    } else {
      this.ciudadSeleccionada = "";
    }
  }

  onPrintProduct(event: { pedido: any; producto: any }) {
    console.log(
      "Imprimir producto:",
      event.producto,
      "del pedido:",
      event.pedido,
    );
    // Aquí puedes llamar a la lógica de impresión específica por producto
  }

  // ==================== NUEVOS MÉTODOS PARA DISEÑO MINIMALISTA ====================

  /**
   * Alterna la visibilidad del panel de filtros avanzados
   */
  toggleAdvancedFilters(): void {
    this.showAdvancedFilters = !this.showAdvancedFilters;
  }

  /**
   * Maneja el cambio en el preset de fecha seleccionado
   */
  onDatePresetChange(value: string): void {
    if (value) {
      this.setDateRange(value);
      this.selectedDatePreset = "";
    }
  }

  /**
   * Maneja el cambio en el estado de pago seleccionado
   */
  onEstadoPagoChange(): void {
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  /**
   * Maneja el cambio en el estado de proceso seleccionado
   */
  onEstadoProcesoChange(): void {
    // forceRefresh: acción explícita del usuario sobre filtros — no debe caer
    // en el throttle de 5s ni descartarse por un refresco en vuelo
    this.refrescarDatos(true);
    this.saveFiltersState();
  }

  /**
   * Maneja el cambio en el campo de búsqueda con debounce
   */
  onSearchQueryChange(value: string): void {
    // Solo actualiza estado. La búsqueda HTTP la dispara únicamente el
    // completeMethod del p-autoComplete (onSearchComplete): antes este camino
    // también llamaba performSearch por tecleo y duplicaba POST /v1/orders/search.
    this.searchQuery = value;
  }

  /**
   * Formatea una fecha para mostrar en los tags de filtros
   */
  formatDateForDisplay(dateString: string | Date): string {
    if (!dateString) return "";
    const date =
      typeof dateString === "string" ? new Date(dateString) : dateString;
    return date.toLocaleDateString("es-CO", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  }

  /**
   * Obtiene la clase CSS para un estado específico
   */
  getStatusClass(status: string, type: "pago" | "proceso"): string {
    if (type === "pago") {
      switch (status) {
        case "Aprobado":
          return "status-success";
        case "Pendiente":
        case "Pospendiente":
          return "status-warning";
        case "PreAprobado":
          return "status-info";
        case "Rechazado":
        case "Precancelado":
        case "Cancelado":
          return "status-danger";
        default:
          return "status-secondary";
      }
    } else {
      switch (status) {
        case "Entregado":
          return "status-success";
        case "Despachado":
        case "ParaDespachar":
          return "status-warning";
        case "EnProduccion":
        case "ProducidoParcialmente":
        case "ProducidoTotalmente":
          return "status-info";
        case "Empacado":
          return "status-primary";
        case "Rechazado":
          return "status-danger";
        case "Cerrado":
          return "status-dark";
        default:
          return "status-secondary";
      }
    }
  }

  /**
   * Convert string date (YYYY-MM-DD) to Date object
   */
  private stringToDate(dateString: string): Date {
    if (!dateString) return null;
    const parts = dateString.split("-");
    if (parts.length === 3) {
      // Create date at noon to avoid timezone issues
      return new Date(
        parseInt(parts[0]),
        parseInt(parts[1]) - 1,
        parseInt(parts[2]),
        12,
        0,
        0,
      );
    }
    return null;
  }

  /**
   * Convert Date object to string (YYYY-MM-DD)
   */
  private dateToString(date: Date): string {
    if (!date) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  /**
   * Sync Date objects with string values
   */
  private syncDatesToStrings(): void {
    this.fechaInicial = this.dateToString(this.fechaInicialDate);
    this.fechaFinal = this.dateToString(this.fechaFinalDate);
  }

  /**
   * Maneja el evento de cambio de fecha inicial
   */
  onDateFromChange(date: Date | null): void {
    // Handle clear event
    if (!date) {
      this.fechaInicialDate = null;
      this.fechaInicial = "";
      this.selectedDatePreset = "";
      this.saveFiltersState();
      return;
    }

    // Set the date for the calendar component
    this.fechaInicialDate = date;

    // Create a new date at start of day for the filter
    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    this.fechaInicial = this.dateToString(startDate);

    // Ensure end date is not before start date
    if (this.fechaFinalDate && this.fechaFinalDate < date) {
      this.fechaFinalDate = new Date(date);
      const endDate = new Date(date);
      endDate.setHours(23, 59, 59, 999);
      this.fechaFinal = this.dateToString(endDate);
    }

    // Clear date preset when manually selecting dates
    this.selectedDatePreset = "";

    this.saveFiltersState();
  }

  /**
   * Maneja el evento de cambio de fecha final
   */
  onDateToChange(date: Date | null): void {
    // Handle clear event
    if (!date) {
      this.fechaFinalDate = null;
      this.fechaFinal = "";
      this.selectedDatePreset = "";
      this.saveFiltersState();
      return;
    }

    // Set the date for the calendar component
    this.fechaFinalDate = date;

    // Create a new date at end of day for the filter
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);
    this.fechaFinal = this.dateToString(endDate);

    // Ensure start date is not after end date
    if (this.fechaInicialDate && this.fechaInicialDate > date) {
      this.fechaInicialDate = new Date(date);
      const startDate = new Date(date);
      startDate.setHours(0, 0, 0, 0);
      this.fechaInicial = this.dateToString(startDate);
    }

    // Clear date preset when manually selecting dates
    this.selectedDatePreset = "";

    this.saveFiltersState();
  }

  onOptionsProduccion(event: { pedido: any; producto: any }) {
    this.selectedOrder = event.pedido;
    this.productoSeleccionado = event.producto;
    this.openOptionsModal(event.pedido, event.producto);
  }

  checkIfUserIsBrenda(): boolean {
    const userData = JSON.parse(localStorage.getItem("user") || "{}");
    const allowedEmails = [
      "brendazora@almara.com.co",
      "gerencia@almara.com.co",
    ];
    return allowedEmails.includes(userData.email);
  }

  marcarComoRevisado(order: Pedido): void {
    if (!order) return;

    // Lógica condicional para el cambio de estado
    if (order.estadoProceso === EstadoProceso.SinProducir) {
      // Solo cambiar a EnProduccion si está sin producir
      order.estadoProceso = EstadoProceso.EnProduccion;
    }
    // Si está en EnProduccion, ProducidoParcialmente o ProducidoTotalmente, mantener el estado actual

    // Agregar texto "Revisado" en lugar de fecha
    order.revisadoParaProduccion = "Revisado";

    // Guardar cambios
    this.ventasService.editOrder(order, { exigirVersion: true }).subscribe({
      next: () => {
        const mensaje =
          order.estadoProceso === EstadoProceso.EnProduccion
            ? "Pedido marcado como revisado y enviado a producción"
            : "Pedido marcado como revisado";
        this.toastrService.success(mensaje, "Éxito");
        this.refrescarDatos();
      },
      error: (error) => {
        console.error("Error al marcar como revisado:", error);
        this.toastrService.error("Error al marcar como revisado", "Error");
      },
    });
  }

  quitarRevision(order: Pedido): void {
    if (!order || !order.revisadoParaProduccion) return;

    // D-547 5.3: ventana de Katuq (Swal) en lugar de confirm() del navegador. Lo que pasa al confirmar no cambia.
    Swal.fire({
      title: "Quitar la revisión",
      text: "¿Está seguro de quitar la revisión de este pedido?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Quitar revisión",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#5F3FE0",
      cancelButtonColor: "#6c757d",
    }).then((resultado) => {
      if (!resultado.isConfirmed) return;

      // Quitar revisión - dejar en blanco
      order.revisadoParaProduccion = "";

      // Mantener el estado de proceso actual - NO modificar estadoProceso

      // Guardar cambios
      this.ventasService.editOrder(order, { exigirVersion: true }).subscribe({
        next: () => {
          this.toastrService.success(
            "Revisión removida correctamente",
            "Éxito",
          );
          this.refrescarDatos();
        },
        error: (error) => {
          console.error("Error al quitar revisión:", error);
          this.toastrService.error("Error al quitar revisión", "Error");
        },
      });
    });
  }

  isOrderRevisado(order: Pedido): boolean {
    return order?.revisadoParaProduccion && order.revisadoParaProduccion !== ""
      ? true
      : false;
  }

  /**
   * Duplica un pedido: clona los datos relevantes, reinicia estados e identificadores
   * y lo guarda como un nuevo pedido en la base de datos.
   */
  duplicarPedido(order: Pedido): void {
    if (!order) {
      this.toastrService.error("Pedido inválido", "Error");
      return;
    }

    // Mostrar confirmación antes de duplicar
    Swal.fire({
      title: "¿Duplicar pedido?",
      text: `¿Está seguro de que desea duplicar el pedido ${order.nroPedido}?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      confirmButtonText: "Sí, duplicar",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
    }).then((result) => {
      if (result.isConfirmed) {
        this.procesarDuplicacion(order);
      }
    });
  }

  /**
   * Procesa la duplicación del pedido después de la confirmación
   */
  private procesarDuplicacion(order: Pedido): void {
    try {
      const empresaActual = JSON.parse(
        localStorage.getItem("currentCompany") || "{}",
      );
      const companyNom: string =
        empresaActual?.nomComercial ||
        empresaActual?.nombreComercio ||
        (order.company as unknown as string) ||
        "";

      // Clonar profundamente el pedido seleccionado
      const cloned: Pedido = JSON.parse(JSON.stringify(order));

      // Ticket 1445: con el original, el backend no toma la copia por un doble
      // envío (pedido gemelo de los últimos 2 minutos) y sí la crea.
      (cloned as any).duplicadoDe = (order as any)._id || (order as any).cd || "";

      // Limpiar identificadores y campos que no deben heredarse
      delete (cloned as any)._id;
      delete (cloned as any).transaccionId;
      delete (cloned as any).shippingOrder;
      (cloned as any).nroShippingOrder = "";
      cloned.referencia = "";
      cloned.nroFactura = "";
      cloned.fechaFactura = "";
      cloned.fechaCreacion = new Date().toISOString();
      cloned.company = companyNom as any;

      // Limpiar campos de facturación electrónica
      (cloned as any).pdfUrlInvoice = "";
      (cloned as any).generarFacturaElectronica = undefined;
      // Ticket 1626: la factura emitida vive en facturacionElectronica (y su candado, las
      // anuladas y la marca de refacturar). Sin borrarlos, la copia nacía «facturada» con la
      // factura del original: mostraba «Liberar factura» y no dejaba facturarla.
      delete (cloned as any).facturacionElectronica;
      delete (cloned as any).facturacionEnProceso;
      delete (cloned as any).facturasAnuladas;
      delete (cloned as any).pendienteRefacturar;

      // Reiniciar estados y datos de seguimiento/logística
      cloned.estadoPago = EstadoPago.Pendiente;
      cloned.estadoProceso = EstadoProceso.SinProducir;
      cloned.PagosAsentados = [];
      cloned.anticipo = 0;
      cloned.faltaPorPagar = undefined as any;

      // Limpiar campos adicionales de pagos
      (cloned as any).pagoRecibido = undefined;
      (cloned as any).cambioEntregado = undefined;
      (cloned as any).pagoInformation = undefined;

      (cloned as any).empacador = "";
      (cloned as any).despachador = undefined;
      (cloned as any).entregado = undefined;
      (cloned as any).transportador = undefined;
      (cloned as any).fechaYHorarioDespachado = "";
      (cloned as any).fechaHoraEmpacado = "";
      cloned.validacion = false;

      // Limpiar campos de producción
      (cloned as any).revisadoParaProduccion = undefined;
      (cloned as any).ultimaImpresion = undefined;
      (cloned as any).historialEstadoProceso = [];
      (cloned as any).preAprobadoManual = undefined;

      // Limpiar campos de entrega y evidencias
      (cloned as any).fotosEvidencia = [];
      (cloned as any).fotoEvidencia = "";
      (cloned as any).fotoEvidenciaEmpacado = [];
      (cloned as any).signatureImage = "";
      (cloned as any).quienRecibio = "";
      (cloned as any).parentesco = "";
      (cloned as any).providerShipment = "";
      (cloned as any).notasEntregaMensajero = "";

      // Limpiar campos de tracking y shipping
      (cloned as any).shippment = undefined;
      (cloned as any)._estadoCalculadoEnFrontend = undefined;

      // Limpiar integraciones externas (WooCommerce, Shopify, Osmosis/Cereza).
      // Una orden duplicada NO debe heredar el estado de push/sync de la original
      // (ej. osmosisOrderId), o el guard anti-doble-push del backend la bloquea.
      // Se limpian AMBAS variantes: EN (canónica) y ES (compat de migración).
      (cloned as any).integrations = undefined;
      (cloned as any).integraciones = undefined;

      // Mantener las notas del pedido original (ya no se limpian)

      // Mantener las notas de producción de productos individuales en el carrito

      // Resetear estados de proceso por producto en el carrito
      if (cloned.carrito && Array.isArray(cloned.carrito)) {
        cloned.carrito.forEach((item: any) => {
          if (item.estadoProcesoProducto) {
            item.estadoProcesoProducto = EstadoProceso.SinProducir;
          }
        });
      }

      // Recalcular totales
      this.pedidoUtilService.pedido = cloned as any;
      cloned.subtotal = this.pedidoUtilService.getSubtotal();
      cloned.totalImpuesto = this.pedidoUtilService.checkIVAPrice();
      cloned.totalEnvio = cloned.totalEnvio || 0;
      cloned.totalDescuento = cloned.totalDescuento || 0;
      cloned.totalPedididoConDescuento = this.pedidoUtilService.getTotalToPay(
        Number(cloned.totalEnvio || 0),
      );

      // Obtener el siguiente consecutivo y crear el pedido duplicado
      this.ventasService.getNextRef(companyNom).subscribe({
        next: (res: any) => {
          const texto = companyNom?.toString?.() || "";
          const ultimasLetras = texto.substring(Math.max(0, texto.length - 3));
          const nextConsecutive = (res?.nextConsecutive ?? res ?? 0)
            .toString()
            .padStart(6, "0");
          cloned.nroPedido = `${ultimasLetras}-${nextConsecutive}`;

          this.paymentService.getHtmlContentAsync(
            cloned,
            this.isFromProduction,
          ).then((html) => {
          this.ventasService
            .createOrder({ order: cloned, emailHtml: html })
            .subscribe({
              next: (res: any) => {
                // Ticket 1445: el backend devuelve el pedido que ya existía cuando
                // la copia llega dos veces; no es una copia nueva.
                if (res?._duplicadoEvitado) {
                  this.toastrService.warning(
                    `No se creó otra copia: ${res.nroPedido || "ese pedido"} ya se había creado hace un momento.`,
                    "Pedido ya creado",
                  );
                  this.refrescarDatos(true);
                  return;
                }
                const nuevo = res?.order?.nroPedido || res?.nroPedido || "";
                this.toastrService.success(
                  nuevo ? `Pedido duplicado como ${nuevo}` : "Pedido duplicado correctamente",
                  "Éxito",
                );
                this.refrescarDatos(true); // Forzar refresco después de duplicar
              },
              error: () => {
                this.toastrService.error(
                  "No se pudo duplicar el pedido",
                  "Error",
                );
              },
            });
          }).catch(() => {
            // Ticket 1445: si armar el correo falla, antes no pasaba nada en pantalla.
            this.toastrService.error(
              "No se pudo preparar el pedido duplicado. Intente de nuevo.",
              "Error",
            );
          });
        },
        error: () => {
          this.toastrService.error(
            "No se pudo obtener el consecutivo para el nuevo pedido",
            "Error",
          );
        },
      });
    } catch (e) {
      this.toastrService.error(
        "Ocurrió un error al duplicar el pedido",
        "Error",
      );
    }
  }

  ngOnDestroy(): void {
    this.ventasService.limpiarZonasCobro();
    this.destroy$.next();
    this.destroy$.complete();
    if (this.searchRequestSub) {
      this.searchRequestSub.unsubscribe();
    }
  }

  /**
   * Verifica las preferencias del carrito antes de abrir el modal
   */
  private verifyCartPreferences(carritoConfiguracion: Carrito): void {
    console.log("🔍 Verificando preferencias del carrito:", {
      carrito: carritoConfiguracion,
      configuracion: carritoConfiguracion?.configuracion,
      preferencias: carritoConfiguracion?.configuracion?.preferencias,
      cantidadPreferencias:
        carritoConfiguracion?.configuracion?.preferencias?.length || 0,
    });

    if (carritoConfiguracion?.configuracion?.preferencias) {
      carritoConfiguracion.configuracion.preferencias.forEach(
        (pref: any, index: number) => {
          console.log(`📋 Preferencia ${index + 1} del carrito:`, {
            titulo: pref.titulo,
            tipo: pref.tipo,
            subtitulo: pref.subtitulo,
            valorUnitarioSinIva: pref.valorUnitarioSinIva,
          });
        },
      );
    } else {
      console.warn("⚠️ No hay preferencias en la configuración del carrito");
    }
  }

  // ========================================================================
  // NUEVO: Sistema de Historial de Estados
  // ========================================================================
  // Creado: 2025-10-21
  // NO MODIFICA ninguna funcionalidad existente - Solo agrega nueva

  // Propiedades para el modal de historial
  showHistoryModal: boolean = false;
  currentOrderHistory: any[] = [];
  loadingHistory: boolean = false;
  currentOrderForHistory: Pedido | null = null;
  historyError: string | null = null;

  /**
   * Abre el modal de historial de una orden
   * @param pedido - Pedido del cual ver el historial
   */
  verHistorialPedido(pedido: Pedido): void {
    if (!pedido || !pedido._id) {
      this.toastrService.error(
        "No se puede ver el historial de este pedido",
        "Error",
      );
      return;
    }

    console.log("📜 Abriendo historial para pedido:", pedido.nroPedido);

    this.currentOrderForHistory = pedido;
    this.currentOrderHistory = [];
    this.historyError = null;
    this.showHistoryModal = true;
    this.loadingHistory = true;

    // Consultar historial
    this.ventasService.getOrderHistory(pedido._id).subscribe({
      next: (response) => {
        this.loadingHistory = false;

        if (response.success) {
          this.currentOrderHistory = response.history || [];
          console.log(
            `✅ Historial cargado: ${this.currentOrderHistory.length} registros`,
          );

          if (this.currentOrderHistory.length === 0) {
            this.toastrService.info(
              "No hay cambios de estado registrados para este pedido",
              "Sin historial",
            );
          }
        } else {
          this.historyError =
            response.error || "No se pudo cargar el historial";
          this.toastrService.error(this.historyError, "Error");
        }
      },
      error: (error) => {
        this.loadingHistory = false;
        console.error("❌ Error cargando historial:", error);
        this.historyError =
          error.error?.error || error.message || "Error desconocido";
        this.toastrService.error(
          "No se pudo cargar el historial del pedido",
          "Error",
        );
      },
    });
  }

  /**
   * Cierra el modal de historial
   */
  cerrarHistorialModal(): void {
    this.showHistoryModal = false;
    this.currentOrderForHistory = null;
    this.currentOrderHistory = [];
    this.historyError = null;
  }

  // ========================================================================
  // Editar IVA de una línea de un pedido ya creado
  // ========================================================================
  // OpenSpec `edit-order-line-iva` (D-135). El componente hijo solo envía la
  // intención al backend; los totales recalculados vienen ya persistidos en
  // la respuesta (motor canónico spec010), no se recalcula nada aquí.

  showEditarIvaModal: boolean = false;
  pedidoIvaEditando: Pedido | null = null;

  /**
   * Abre el modal para editar el IVA de una línea de un pedido ya creado.
   * Mismo permiso que editar el pedido (canModifyProducts || isAdminUser).
   */
  abrirModalEditarIva(pedido: Pedido): void {
    if (!pedido || !pedido._id) {
      this.toastrService.error("No se puede editar el IVA de este pedido", "Error");
      return;
    }
    if (!this.canModifyProducts(pedido) && !this.isAdminUser()) {
      this.toastrService.warning(
        `No se puede editar el IVA. El pedido está en estado: ${pedido.estadoProceso}`,
        "Pedido Congelado",
      );
      return;
    }
    this.pedidoIvaEditando = pedido;
    this.showEditarIvaModal = true;
  }

  cerrarModalEditarIva(): void {
    this.showEditarIvaModal = false;
    this.pedidoIvaEditando = null;
  }

  /**
   * El backend ya recalculó y persistió los totales — no se recalcula nada aquí.
   * Se mutan en sitio `orders`/`selectedOrder` con la respuesta del backend (para que un PDF
   * generado inmediatamente después ya muestre el IVA nuevo, sin esperar al refresh) y ADEMÁS
   * se fuerza `refrescarDatos(true)` — un refresh sin forzar puede descartarse en silencio por
   * el throttle de 5s de `refrescarDatos()` y dejar la lista con el IVA viejo.
   */
  onIvaLineaActualizada(ordenActualizada: any): void {
    if (ordenActualizada && ordenActualizada._id) {
      const enLista = this.orders?.find((p: any) => p._id === ordenActualizada._id);
      if (enLista) {
        Object.assign(enLista, ordenActualizada);
      }
      if (this.selectedOrder && this.selectedOrder._id === ordenActualizada._id) {
        Object.assign(this.selectedOrder, ordenActualizada);
      }
    }

    this.toastrService.success("IVA de la línea actualizado exitosamente", "IVA Actualizado", {
      timeOut: 3000,
      progressBar: true,
      positionClass: "toast-bottom-right",
    });
    this.cerrarModalEditarIva();
    this.refrescarDatos(true);
  }

  /**
   * Limpia notas de producción huérfanas de un pedido.
   * Las notas huérfanas son aquellas que referencian productos que ya no existen en el carrito.
   * @param pedido Pedido a limpiar
   */
  limpiarNotasHuerfanasPedido(pedido: Pedido) {
    if (!pedido) {
      this.toastrService.warning('No se seleccionó un pedido', 'Aviso');
      return;
    }

    const notasProduccion = pedido.notasPedido?.notasProduccion;
    if (!notasProduccion || notasProduccion.length === 0) {
      this.toastrService.info(
        'Este pedido no tiene notas de producción.',
        'Sin notas'
      );
      return;
    }

    const productosCarrito = pedido.carrito || [];

    // Recolectar todos los identificadores de los productos actuales del carrito
    const identificadoresCarrito = new Set<string>();
    const titulosCarrito = new Set<string>();
    const cdsCarrito = new Set<string>();
    const bodegaIdsCarrito = new Set<string>();

    productosCarrito.forEach((item) => {
      const ref = item.producto?.identificacion?.referencia;
      const titulo = item.producto?.crearProducto?.titulo;
      const cd = item.producto?.cd || (item.producto?.crearProducto as any)?.cd;
      const bodegaId = item.producto?.bodegaId;

      if (ref) identificadoresCarrito.add(ref);
      if (titulo) titulosCarrito.add(titulo);
      if (cd) cdsCarrito.add(cd);
      if (bodegaId) bodegaIdsCarrito.add(bodegaId);
    });

    // Identificar notas huérfanas usando la misma estrategia jerárquica que notas.component
    const notasHuerfanas: any[] = [];
    const notasValidas: any[] = [];

    notasProduccion.forEach((nota: any) => {
      let perteneceAProductoExistente = false;

      // 1. Si la nota tiene productoId, verificar si existe en el carrito
      if (nota.productoId) {
        perteneceAProductoExistente = identificadoresCarrito.has(nota.productoId);
      }
      // 2. Si tiene productoCD, verificar
      else if (nota.productoCD) {
        perteneceAProductoExistente = cdsCarrito.has(nota.productoCD);
      }
      // 3. Si tiene productoBodegaId + producto (título), verificar ambos
      else if (nota.productoBodegaId && nota.producto) {
        perteneceAProductoExistente =
          bodegaIdsCarrito.has(nota.productoBodegaId) &&
          titulosCarrito.has(nota.producto);
      }
      // 4. Si solo tiene título (producto), verificar
      else if (nota.producto) {
        perteneceAProductoExistente = titulosCarrito.has(nota.producto);
      }
      // 5. Notas sin ningún identificador de producto se consideran huérfanas
      //    solo si el carrito tiene productos (para no borrar notas genéricas en pedidos vacíos)
      else if (productosCarrito.length > 0) {
        // Nota sin ningún identificador - no se puede vincular, se marca como huérfana
        perteneceAProductoExistente = false;
      } else {
        // Pedido sin productos, conservar la nota
        perteneceAProductoExistente = true;
      }

      if (perteneceAProductoExistente) {
        notasValidas.push(nota);
      } else {
        notasHuerfanas.push(nota);
      }
    });

    if (notasHuerfanas.length === 0) {
      this.toastrService.info(
        'No se encontraron notas huérfanas en este pedido. Todas las notas corresponden a productos existentes.',
        'Sin notas huérfanas'
      );
      return;
    }

    // Mostrar detalle de las notas huérfanas encontradas
    const detalleNotas = notasHuerfanas
      .map((n: any) => `- "${n.descripcion || n.nota || 'Sin texto'}" (Producto: ${n.producto || n.productoId || 'Desconocido'})`)
      .join('\n');

    Swal.fire({
      title: `Se encontraron ${notasHuerfanas.length} nota(s) huérfana(s)`,
      html: `<p>Las siguientes notas de producción no están vinculadas a ningún producto actual del pedido <b>${pedido.nroPedido || ''}</b>:</p>
             <div style="text-align:left; max-height:200px; overflow-y:auto; font-size:0.85em; background:#f8f9fa; padding:10px; border-radius:5px;">
               ${notasHuerfanas.map((n: any) =>
                 `<div style="margin-bottom:6px; padding:4px; border-bottom:1px solid #dee2e6;">
                    <b>${n.producto || n.productoId || 'Producto desconocido'}</b><br>
                    <span>${n.descripcion || n.nota || 'Sin texto'}</span>
                    ${n.archivos?.length ? '<br><small>(' + n.archivos.length + ' archivo(s) adjunto(s))</small>' : ''}
                  </div>`
               ).join('')}
             </div>
             <p class="mt-2">Notas válidas que se conservarán: <b>${notasValidas.length}</b></p>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: `Sí, eliminar ${notasHuerfanas.length} nota(s)`,
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.isConfirmed) {
        // Reemplazar con solo las notas válidas
        pedido.notasPedido!.notasProduccion = notasValidas;

        // Guardar el pedido
        this.editOrder(pedido);

        this.toastrService.success(
          `Se eliminaron ${notasHuerfanas.length} nota(s) huérfana(s) del pedido ${pedido.nroPedido || ''}.`,
          'Notas limpiadas'
        );

        console.log(`🧹 Notas huérfanas eliminadas del pedido ${pedido.nroPedido}:`, {
          eliminadas: notasHuerfanas.length,
          conservadas: notasValidas.length,
          detalle: notasHuerfanas,
        });
      }
    });
  }

  // ─── trackBy helpers ──────────────────────────────────────────────────────
  // Evitan que Angular destruya y recree nodos del DOM en cada ciclo de
  // detección de cambios cuando los datos no han cambiado.

  trackByIndex(index: number): number {
    return index;
  }

  trackByNroPedido(index: number, item: any): string | number {
    return item?.nroPedido ?? index;
  }

  trackByCartItem(index: number, item: any): string | number {
    return item?.cartItemId ?? item?._cartUuid ?? item?.producto?.identificacion?.referencia ?? index;
  }

  /**
   * Ticket 1432 (ALMACEN BOMBAS): los archivos que el comercial adjunta a las notas
   * del pedido, para abrirlos desde el detalle sin entrar a «Notas».
   */
  adjuntosDelPedido(pedido: any): { url: string; nombre: string; esImagen: boolean; nota: string }[] {
    const grupos: [string, string][] = [
      ['notasProduccion', 'Producción'],
      ['notasCliente', 'Cliente'],
      ['notasDespachos', 'Despachos'],
      ['notasEntregas', 'Entregas'],
      ['notasFacturacionPagos', 'Facturación'],
    ];
    const adjuntos = [];
    grupos.forEach(([campo, etiqueta]) => {
      const notas = pedido?.notasPedido?.[campo];
      (Array.isArray(notas) ? notas : []).forEach((nota) => {
        (Array.isArray(nota?.archivos) ? nota.archivos : []).forEach((archivo) => {
          if (!archivo?.url) return;
          const texto = [etiqueta, nota.nota || nota.descripcion, nota.producto].filter(Boolean).join(' · ');
          adjuntos.push({
            url: archivo.url,
            nombre: archivo.nombre || 'Archivo adjunto',
            esImagen: archivo.tipo === 'imagen',
            nota: texto,
          });
        });
      });
    });
    return adjuntos;
  }

  /**
   * Ticket 1591: abre la imagen adjunta en una página aparte, ajustada a la hoja, y lanza la
   * impresión; desde ahí se imprime o se guarda como PDF. Arma la página con el DOM (sin HTML
   * concatenado) para no inyectar el nombre ni la dirección del archivo.
   */
  imprimirAdjunto(adj: { url: string; nombre: string }): void {
    if (!/^https:\/\//i.test(String(adj?.url || ''))) return;
    const w = window.open('', '_blank');
    if (!w) {
      Swal.fire({ icon: 'info', title: 'Permite las ventanas emergentes', text: 'El navegador bloqueó la ventana para imprimir el adjunto.' });
      return;
    }
    const doc = w.document;
    doc.title = adj.nombre || 'Adjunto';
    const estilo = doc.createElement('style');
    estilo.textContent = '@page{margin:10mm}html,body{margin:0;background:#fff}img{display:block;max-width:100%;max-height:100vh;margin:0 auto;object-fit:contain}';
    doc.head.appendChild(estilo);
    const img = doc.createElement('img');
    img.alt = adj.nombre || 'Adjunto';
    img.onload = () => { w.focus(); w.print(); };
    img.onerror = () => { doc.body.textContent = 'No se pudo cargar la imagen adjunta.'; };
    img.src = adj.url;
    doc.body.appendChild(img);
  }

  trackByUrl(index: number, item: { url?: string }): string | number {
    return item?.url ?? index;
  }

  trackByPref(index: number, item: any): string | number {
    return item?.titulo ?? index;
  }

  trackByAddon(index: number, item: any): string | number {
    return item?.titulo ?? index;
  }

  trackByEstado(index: number, item: string): string | number {
    return item ?? index;
  }

  trackByBodega(index: number, item: any): string | number {
    return item?.idBodega ?? index;
  }
}

/**
 * Ticket 1471: el motivo que da el servidor (p. ej. «Puedes fijar hasta 4…»), en vez del aviso genérico.
 * Un fallo inesperado (o sin respuesta) sigue con «No pudimos guardar tus acciones».
 */
function motivoAccionesNoGuardadas(e: any): string {
  const m = e?.error?.message;
  const conocido = typeof m === "string" && m.length < 200 && e?.error?.code && e.error.code !== "ORDER_ACTIONS_ERROR";
  return conocido ? m : "No pudimos guardar tus acciones. Intenta de nuevo.";
}
