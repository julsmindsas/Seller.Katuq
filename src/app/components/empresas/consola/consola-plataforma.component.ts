import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import {
  CobrosOverview,
  PedidosFuncionalidad,
  PedidoFuncionalidad,
  TemaFuncionalidad,
  CompaniesService,
  EmpresaPanorama,
  ResumenMes,
  FilaCatalogoIntegracion,
  FilaCobro,
  IntegracionesEmpresa,
  InventoryUnits,
  SoporteEmpresa,
  SoporteResumen,
  TicketReciente,
  TotalesPlataforma,
} from '../../../services/companies.service';
import { DataStoreService } from '../../../shared/services/dataStoreService';
import { NotificationService } from '../../../shared/services/notification.service';
import { SubscriptionService } from '../../../shared/services/subscription.service';
import { escaparHtml } from '../../../shared/utils/escapar-html';
import { mensajeErrorInforme, periodoMesAnterior, validarPeriodo } from '../../../shared/utils/informe-ejecutivo';

import { TranslateService } from '@ngx-translate/core';
/** Filtros de la pestaña de cobros. Cada tarjeta enciende el suyo. */
/** Filtros que abre una tarjeta (o que repiten su cifra): usan el mismo universo que los totales del backend. */
const FILTROS_DE_TARJETA = new Set<string>(['activas', 'inactivas', 'premium', 'freemium', 'enRiesgo', 'sinMovimiento',
  'sinEntrar', 'porVencer', 'conTarjeta', 'sinTarjeta', 'sinIntegrar']);
type FiltroCobros = 'todas' | 'aCobrar' | 'sinTarjeta' | 'vencidas' | 'cortesia';

/** Qué tickets muestra la ficha. Lo enciende la tarjeta del mismo nombre. */
type FiltroTickets = 'todos' | 'errores' | 'consultas' | 'abiertos' | 'sinClasificar';

/**
 * La plataforma de soporte, que es una aplicación aparte. En un solo sitio para
 * que el día que cambie de dominio no haya que buscarla por toda la pantalla.
 */
const BASE_SOPORTE = 'https://support.katuq.com';

type FiltroEstado =
  | 'todas'
  | 'activas'
  | 'inactivas'
  | 'fueraDeCuentas'
  | 'conTarjeta'
  | 'sinTarjeta'
  | 'premium'
  | 'freemium'
  | 'anual'
  | 'pactado'
  | 'enRiesgo'
  | 'sinMovimiento'
  | 'sinEntrar'
  | 'porVencer'
  | 'sinIntegrar'
  | 'nuevas'
  | 'cortesia';
type Orden =
  | 'nombre'
  | 'pedidos30d'
  | 'facturado'
  | 'ultimoPedido'
  | 'ultimoIngreso'
  | 'antiguedad'
  | 'usuarios'
  | 'precio'
  | 'integraciones';

const MS_DIA = 24 * 60 * 60 * 1000;
const DIAS_SIN_MOVIMIENTO = 30;
const DIAS_POR_VENCER = 7;
/**
 * Integraciones que permite el plan freemium. Espejo de
 * `config/subscriptionLimits.js` en el backend, solo para pintar el distintivo
 * "topada": el candado real que impide conectar la segunda está allá.
 */
const LIMITE_INTEGRACIONES_FREEMIUM = 1;

/**
 * Escalones de precio, espejo de `config/subscriptionLimits.BILLING_TIERS`.
 *
 * Está acá SOLO para armar el desplegable del acuerdo; el precio que se muestra
 * en la pantalla y el que se cobra salen del backend. Si esta lista se
 * desactualiza, el backend rechaza el id con INVALID_TIER en vez de guardar
 * algo que nadie sabe cobrar.
 */
const ESCALONES = [
  { id: 'base', nombre: 'Base', hasta: '$15M', usd: 27 },
  { id: 'origen', nombre: 'Origen', hasta: '$30M', usd: 47 },
  { id: 'esencia', nombre: 'Esencia', hasta: '$60M', usd: 77 },
  { id: 'impulso', nombre: 'Impulso', hasta: '$150M', usd: 147 },
  { id: 'expansion', nombre: 'Expansión', hasta: '$300M', usd: 247 },
  { id: 'liderazgo', nombre: 'Liderazgo', hasta: '$500M', usd: 427 },
  { id: 'cumbre', nombre: 'Cumbre', hasta: 'sin tope', usd: 0 },
];

/**
 * Consola de plataforma del Super Administrador.
 *
 * Reemplaza la pantalla anterior, que no leía un solo dato de negocio y cuyas
 * acciones apuntaban a `index + 1` en vez del docId real de Firestore. Acá la
 * identidad de cada fila es siempre `_docId`, que es lo que devuelve el backend.
 *
 * Los números llegan de `GET /v1/companies/overview` ya calculados con
 * aggregation queries y cacheados: la pantalla no calcula nada pesado, solo
 * filtra y ordena lo que ya recibió.
 */
@Component({
  selector: 'app-consola-plataforma',
  templateUrl: './consola-plataforma.component.html',
  styleUrls: ['./consola-plataforma.component.scss'],
})
export class ConsolaPlataformaComponent implements OnInit, OnDestroy {
  cargando = false;
  error = '';

  totales: TotalesPlataforma | null = null;
  empresas: EmpresaPanorama[] = [];
  /**
   * Catálogo del ciclo de vida, indexado por estado. Lo llena el backend.
   * Vacío mientras carga (o si falló): el botón de estado se deshabilita solo.
   */
  catalogoEstados: Record<string, any> = {};
  /** Empresas cuyo estado se está guardando ahora mismo. */
  cambiandoCiclo = new Set<string>();

  /**
   * Los pedidos que NO se cobran, por empresa. Se piden al abrir la ficha y se
   * guardan: son la explicación de por qué "facturado" y "lo que se cobra" no
   * dan lo mismo, y sin ellos esa diferencia parece un error de cálculo.
   */
  excluidosPorEmpresa: Record<string, any> = {};
  cargandoExcluidos = new Set<string>();
  /** Empresas cuyo detalle de pedidos caídos está desplegado. */
  detalleExcluidosAbierto = new Set<string>();
  empresasFiltradas: EmpresaPanorama[] = [];

  generadoEn: number | null = null;
  ventanaDias = 30;

  /**
   * Cuántos días cuenta una empresa como "nueva". Es la misma ventana de
   * 30 días del resto de la consola: lo que se registró en el último mes.
   */
  readonly diasEmpresaNueva = 30;
  /** De qué mes son las columnas Pedidos, Ventas y Ticket (D-347). */
  mesTabla: 'mesActual' | 'mesAnterior' = 'mesAnterior';
  /** Conteos de los botones Nuevas y Cortesía. Se calculan al cargar, no en un getter. */
  cuantasNuevas = 0;
  cuantasCortesia = 0;

  // Filtros
  busqueda = '';
  /** D-856: la ficha 360 manda el docId del comercio para dejarlo abierto al llegar (`?abrir=`). Se usa una vez. */
  private abrirDocId: string | null = null;
  filtroEstado: FiltroEstado = 'todas';
  /**
   * Filtro por escalón de precio, INDEPENDIENTE del de estado.
   *
   * Son dos preguntas distintas —"¿en qué escalón está?" y "¿cómo va?"— y
   * meterlas en un solo desplegable obligaría a renunciar a una: no se podría
   * pedir "los de Liderazgo que están en riesgo", que es justo la consulta que
   * importa.
   */
  filtroEscalon = 'todos';
  readonly escalones = ESCALONES;
  orden: Orden = 'nombre';

  /**
   * Lo integrado mirado por PROVEEDOR, no por empresa: cuántas empresas tiene
   * cada integración. Es la única vista que responde "¿valió la pena lo que
   * construimos?" — una integración que costó semanas y tiene una sola empresa
   * se ve de inmediato.
   *
   * Va en un panel plegado porque es una pregunta que se hace de vez en cuando,
   * no en cada carga de la pantalla.
   */
  catalogoIntegraciones: FilaCatalogoIntegracion[] = [];
  /** Proveedores que el backend soporta y no tiene conectados NADIE. */
  integracionesSinNadie: Array<{ id: string; nombre: string; categoria: string }> = [];
  censoIntegracionesOk = true;
  panelIntegraciones = false;

  // Ficha individual: una expandida a la vez, para no disparar N consultas de
  // inventario de golpe.
  expandidaId: string | null = null;
  unidadesPorEmpresa = new Map<string, InventoryUnits>();
  cargandoUnidades = new Set<string>();

  /** Empresas cuyo informe de ventas se está armando: el botón no se pulsa dos veces. */
  generandoInforme = new Set<string>();
  errorUnidades = new Map<string, string>();

  /**
   * Los tickets de soporte de todas las empresas, ya agrupados por ficha.
   *
   * Se piden UNA vez al cargar la pantalla, no al abrir cada ficha: son una
   * sola lectura de decenas de documentos para las 64 empresas, y pedirlos por
   * ficha costaría una consulta por cada una para el mismo dato. `null` = no se
   * pudo leer; entonces el bloque dice que falta el dato y nunca "0 tickets".
   */
  soporte: SoporteResumen | null = null;
  cargandoSoporte = false;
  errorSoporte = '';

  /**
   * Qué tarjeta de soporte está pulsada en cada ficha. Las tarjetas son el
   * filtro: pulsar "Errores" muestra sus errores y nada más, y volverla a
   * pulsar quita el filtro. Es por empresa porque cada ficha se mira aparte.
   */
  filtroTickets = new Map<string, FiltroTickets>();
  /** Fichas donde se pidió ver la lista completa y no solo las primeras. */
  ticketsDesplegados = new Set<string>();
  /** Cuántos tickets se pintan antes de pedir "ver los N restantes". */
  readonly ticketsVisiblesPorDefecto = 5;

  // Acciones en vuelo, por docId
  cambiandoPlan = new Set<string>();
  cambiandoEstado = new Set<string>();

  /**
   * Distingue una carga normal de un recálculo forzado. No es cosmético: el
   * forzado recalcula las 64 empresas antes de responder y tarda bastante más;
   * un "Cargando…" que no avanza parece la pantalla colgada.
   */
  recalculando = false;

  /**
   * Qué está mirando el operador. La consola tiene dos oficios: administrar las
   * empresas y cobrarles. Comparten los mismos datos, así que viven en la misma
   * pantalla en vez de en dos módulos que se desincronizan.
   */
  vista: 'empresas' | 'cobros' = 'empresas';

  // ── Sugerencias de los clientes ─────────────────────────────────────────
  //
  // En PANTALLA se llaman "Sugerencias": "Pedidos" chocaba de frente con los
  // pedidos de venta, que es lo que esa palabra significa en todo Katuq.
  // En el código siguen siendo `pedido de funcionalidad` (y el endpoint,
  // `/v1/feature-requests`): renombrar los ~70 identificadores es un refactor
  // aparte, sin valor para quien usa la pantalla. Deuda anotada en D-339.
  pedidos: PedidosFuncionalidad | null = null;
  cargandoPedidos = false;
  errorPedidos = '';
  /** Filtra la lista por empresa. Los TEMAS siguen contando a todo el mundo. */
  filtroClientePedidos = '';
  /**
   * Qué pedidos se ven. Arranca en `pendientes` porque es lo que se mira el 90%
   * del tiempo, pero es un filtro CON NOMBRE y no un interruptor: con el
   * interruptor, marcar algo como entregado lo hacia desaparecer de la lista sin
   * ninguna pista de adonde se fue.
   */
  filtroEstadoPedidos: 'pendientes' | 'entregados' | 'descartados' | 'todos' = 'pendientes';

  /** Aviso corto cuando un pedido sale del filtro actual al cambiarle el estado. */
  avisoPedido = '';
  /** El formulario de anotar, abierto o cerrado. */
  anotando = false;
  guardandoPedido = false;
  nuevoPedido: { titulo: string; cliente: string; detalle: string; tema: string; tipo: string } = {
    titulo: '',
    cliente: '',
    detalle: '',
    tema: '',
    tipo: 'mejora',
  };

  cobros: CobrosOverview | null = null;
  cargandoCobros = false;
  errorCobros = '';
  filtroCobros: FiltroCobros = 'todas';

  /**
   * Paginación. Con 64 empresas la lista ya obliga a hacer scroll a ciegas, y
   * abrir la ficha de una del final significa recorrer todo otra vez.
   * Las opciones incluyen "todas" porque para 64 filas a veces es lo cómodo.
   */
  readonly tamanosPagina = [25, 50, 100];
  porPagina = 25;
  pagina = 1;

  porPaginaCobros = 25;
  paginaCobros = 1;

  private destroy$ = new Subject<void>();

  constructor(
    private companiesService: CompaniesService,
    private notificationService: NotificationService,
    private subscriptionService: SubscriptionService,
    private dataStoreService: DataStoreService,
    private router: Router,
    private translate: TranslateService,
    private ruta: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // D-856: vive dentro de `/plataforma`; la ruta dice qué parte se ve (`cuentas` o `cobros-del-mes`) y la
    // ficha 360 puede abrirla ya buscando un comercio (`?q=`).
    const vista = this.ruta.snapshot.data['vista'];
    if (vista === 'cobros' || vista === 'empresas') this.vista = vista;
    const q = (this.ruta.snapshot.queryParamMap.get('q') || '').trim();
    if (q) this.busqueda = q;
    this.abrirDocId = this.ruta.snapshot.queryParamMap.get('abrir');
    // Cobros del mes no usa la lista de cuentas: solo pide lo suyo.
    if (this.vista === 'cobros') {
      this.cargarCobros();
      return;
    }
    this.cargar();
    this.cargarCatalogoEstados();
    this.cargarSoporte();
  }

  /**
   * Los tickets de todas las empresas. Va en paralelo con el panorama y NO lo
   * bloquea: si el soporte falla, las métricas se ven igual y el único que
   * avisa del problema es su propio bloque.
   */
  private cargarSoporte(): void {
    this.cargandoSoporte = true;
    this.errorSoporte = '';

    this.companiesService
      .getTicketsResumen()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.cargandoSoporte = false))
      )
      .subscribe({
        next: (res) => (this.soporte = res),
        error: (err) => {
          // `null` y no `{}`: con un objeto vacío toda empresa diría "sin
          // tickets", que es una afirmación —y es falsa.
          this.soporte = null;
          this.errorSoporte =
            err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudieronLeerTickets');
        },
      });
  }

  /**
   * El catálogo del ciclo de vida. Se pide una vez y se guarda: las etiquetas y
   * las transiciones válidas son del backend, para que la consola no ofrezca un
   * cambio que el servidor va a rechazar.
   */
  private cargarCatalogoEstados(): void {
    this.companiesService
      .getCatalogoEstados()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          (res?.estados || []).forEach((e: any) => (this.catalogoEstados[e.estado] = e));
        },
        // Sin catálogo el botón de estado queda deshabilitado, no roto: es
        // preferible a mostrar un selector vacío que no hace nada.
        error: () => (this.catalogoEstados = {}),
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ── Carga ─────────────────────────────────────────────────────────────────

  cargar(forzar = false): void {
    this.cargando = true;
    this.recalculando = forzar;
    this.error = '';

    this.companiesService
      .getPlatformOverview(forzar)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.cargando = false;
          this.recalculando = false;
        })
      )
      .subscribe({
        next: (res) => {
          this.totales = res.totales;
          this.empresas = res.empresas || [];
          this.generadoEn = res.generadoEn;
          this.ventanaDias = res.ventanaDias || 30;
          this.catalogoIntegraciones = res.integraciones?.catalogo || [];
          this.integracionesSinNadie = res.integraciones?.sinNingunaEmpresa || [];
          // Un backend viejo (sin desplegar todavía) no manda el bloque: se
          // trata como censo caído, que dibuja "—", en vez de como cero.
          this.censoIntegracionesOk = res.integraciones?.disponible === true;
          this.cuantasNuevas = this.empresas.filter((e) => this.esNueva(e)).length;
          this.cuantasCortesia = this.empresas.filter((e) => this.esCortesia(e)).length;
          this.aplicarFiltros();
          const abrir = this.abrirDocId ? this.empresas.find((e) => e._docId === this.abrirDocId) : null;
          this.abrirDocId = null;
          if (abrir && this.expandidaId !== abrir._docId) this.alternarFicha(abrir);
        },
        error: (err) => {
          // Un fallo se muestra como fallo. Nada de datos de ejemplo.
          this.empresas = [];
          this.empresasFiltradas = [];
          this.totales = null;
          this.error =
            err?.status === 403
              ? 'Esta consola es solo para el administrador de la plataforma (Julsmind). Verifica con qué empresa iniciaste sesión.'
              : err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudoCargarPanorama');
        },
      });
  }

  /**
   * El botón Actualizar FUERZA el recálculo. Antes solo volvía a pedir los
   * mismos datos del caché: tras crear los índices de la suma, la pantalla
   * siguió mostrando "—" y parecía que el arreglo no había servido.
   */
  refrescar(): void {
    if (this.vista === 'cobros') {
      this.cargarCobros();
      return;
    }
    this.cargar(true);
  }

  // ── Cobros ────────────────────────────────────────────────────────────────

  cargarCobros(): void {
    this.cargandoCobros = true;
    this.errorCobros = '';

    this.companiesService
      .getBillingOverview()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.cargandoCobros = false))
      )
      .subscribe({
        next: (res) => (this.cobros = res),
        error: (err) => {
          this.cobros = null;
          this.errorCobros = err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudieronCargarCobros');
        },
      });
  }

  /**
   * Las empresas que se ven en la tabla de cobros.
   *
   * Las tarjetas de arriba no son adorno: cada una enciende su filtro, igual que
   * en la pestaña de Empresas. Volver a tocarla lo apaga.
   */
  get cobrosFiltrados(): FilaCobro[] {
    const filas = this.cobros?.empresas || [];

    switch (this.filtroCobros) {
      case 'aCobrar':
        // Las que suman en "A cobrar este periodo": ni cortesía, ni sin calcular.
        return filas.filter((c) => c.modoCobro !== 'cortesia' && c.montoPeriodoCOP !== null && !c.cobroFuturo);
      case 'sinTarjeta':
        return filas.filter((c) => c.modoCobro === 'manual');
      case 'vencidas':
        return filas.filter((c) => c.renovacion?.estado === 'vencido');
      case 'cortesia':
        return filas.filter((c) => c.modoCobro === 'cortesia');
      default:
        // Esta pantalla responde UNA pregunta: a quién hay que cobrarle este
        // mes. Las de cortesía no son parte de esa respuesta, así que por
        // defecto no se listan — mezclarlas obliga a acordarse, fila por fila,
        // de cuáles hay que saltarse. No se esconden: la tarjeta "Cortesía" las
        // muestra en un clic.
        return filas.filter((c) => c.modoCobro !== 'cortesia');
    }
  }

  /** Cuántas quedaron fuera de la lista por ser de cortesía. */
  get cuantasDeCortesia(): number {
    return (this.cobros?.empresas || []).filter((c) => c.modoCobro === 'cortesia').length;
  }

  /** Cuáles se apartaron de Cobros por su estado, para el tooltip. */
  nombresSinCobroPorEstado(): string {
    return (this.cobros?.sinCobroPorEstado || [])
      .map((e) => `${e.nomComercial || e._docId} (${e.etiqueta})`)
      .join('\n');
  }

  filtrarCobros(filtro: FiltroCobros): void {
    // Tocar la tarjeta encendida quita el filtro: es el gesto que espera
    // cualquiera que use un tablero.
    this.filtroCobros = this.filtroCobros === filtro ? 'todas' : filtro;
    this.paginaCobros = 1;
  }

  etiquetaFiltroCobros(): string {
    switch (this.filtroCobros) {
      case 'aCobrar': return 'las empresas que se cobran este periodo';
      case 'sinTarjeta': return 'las empresas sin tarjeta inscrita';
      case 'vencidas': return 'las empresas con el corte vencido';
      case 'cortesia': return 'las empresas de cortesía, a las que no se les cobra';
      default: return '';
    }
  }

  /** Lo que suman las empresas que se están viendo, no el total de siempre. */
  get montoFiltrado(): number {
    return this.cobrosFiltrados.reduce((a, c) => a + (c.montoPeriodoCOP || 0), 0);
  }

  /**
   * Etiqueta del modo de cobro.
   *
   * "Cobrar a mano" estaba mal dicho: hacía pensar que alguien de Katuq tiene
   * que perseguir el pago, cuando el sistema SÍ genera factura y link. Lo que
   * cambia es si hay una tarjeta a la cual cobrarle.
   */
  etiquetaModo(modo: FilaCobro['modoCobro']): string {
    if (modo === 'automatico') return this.translate.instant('empresas.consolaPlataforma.tarjetaInscrita');
    if (modo === 'manual') return this.translate.instant('empresas.consolaPlataforma.linkDePago');
    return this.translate.instant('empresas.consolaPlataforma.cortesiaTipo');
  }

  /**
   * El periodo tal como se factura.
   *
   * "Cortesía" es el tercer valor y no es una periodicidad: es la respuesta
   * honesta a "¿cada cuánto paga?" cuando la respuesta es *nunca*. Las empresas
   * de Katuq y las demo salían acá como "Mensual" con su monto al lado,
   * indistinguibles de un cliente que debe plata.
   */
  etiquetaPeriodo(fila: FilaCobro): string {
    if (fila.modoCobro === 'cortesia') return this.translate.instant('empresas.consolaPlataforma.cortesiaTipo');
    const p = (fila.renovacion?.periodo || fila.periodo || '').toLowerCase();
    if (p === 'anual' || p === 'yearly') return this.translate.instant('empresas.consolaPlataforma.anualPeriodo');
    if (p === 'quarterly') return this.translate.instant('empresas.consolaPlataforma.trimestral');
    if (p === 'mensual' || p === 'monthly') return this.translate.instant('empresas.consolaPlataforma.mensual');
    return '—';
  }

  /**
   * El desglose del prorrateo, en palabras, para el globo de la fila.
   *
   * Un monto más bajo que el escalón que aparece al lado se lee como un error
   * de cálculo. Acá se explica: qué días estuvo en cada escalón, cuánto llevaba
   * vendido al saltar y cuánto vale cada tramo.
   */
  detalleProrrateo(fila: FilaCobro): string {
    const p = fila.prorrateo;
    if (!p || !p.aplicado) return '';

    const lineas = p.tramos.map(
      (t) =>
        `${this.fechaCorta(t.desde)} a ${this.fechaCorta(t.hasta)} · ${t.dias} d · ` +
        `${t.escalonNombre} · ${this.dinero(t.montoCOP)}`
    );

    return (
      `Saltó ${p.saltos} ${p.saltos === 1 ? 'escalón' : 'escalones'} dentro del período, ` +
      `así que cada tramo se cobra al escalón que regía esos días:\n` +
      lineas.join('\n') +
      `\n\nCon la regla anterior habrían sido ${this.dinero(p.montoSinProrrateo)} ` +
      `(el escalón grande por el período entero): ${this.dinero(p.ahorroCliente)} menos para el cliente.`
    );
  }

  /**
   * El monto de la fila, en dólares.
   *
   * NO se lee de una tabla de precios: se deriva del monto en pesos con la
   * misma TRM que lo produjo (`COP = round(USD × TRM)`), así que los dos
   * números de la celda siempre cuentan la misma historia. Tomarlo del precio
   * de lista los haría discrepar justo en los casos que importan —un período
   * anual, un escalón pactado, un cobro prorrateado— y ahí es donde alguien
   * "corrige" el que está bien.
   *
   * Sin TRM devuelve cadena vacía y la nota no se pinta: inventar la
   * conversión sería peor que no mostrarla.
   */
  dolaresDelCobro(c: FilaCobro): string {
    if (c.montoPeriodoCOP === null || !c.trm) return '';
    return this.dineroUSD(Math.round(c.montoPeriodoCOP / c.trm));
  }

  /** Por qué el mismo escalón cuesta distinto en pesos cada mes. */
  tituloDolares(c: FilaCobro): string {
    if (!c.trm) return '';
    const periodo = String(c.periodo || '').toLowerCase().startsWith('y') ||
      String(c.periodo || '').toLowerCase().startsWith('a')
      ? 'por el año'
      : 'al mes';
    return (
      `El precio del plan está en dólares: ${this.dolaresDelCobro(c)} ${periodo}. ` +
      `Los pesos son la conversión con la TRM de hoy (${this.dinero(c.trm)}), y ` +
      `el valor definitivo se fija con la TRM del día del corte.`
    );
  }

  /**
   * Qué es un "hito", explicado una sola vez en el encabezado de la columna.
   *
   * La palabra viene del backend y se mantiene a propósito —es la que aparece
   * en los logs, en el script y en los comentarios del código—, pero nadie
   * tiene por qué adivinar qué significa al mirar una tabla.
   */
  readonly ayudaAvisos =
    'Los correos de la secuencia de renovación que ya salieron para este corte.\n\n' +
    'Un HITO es cada momento en que se manda uno: "−7" es siete días antes del ' +
    'corte, "día 0" es el día del vencimiento, "+3" es tres días después.\n\n' +
    'En verde los que ya se enviaron. Pasá el mouse por cada uno para ver cuándo ' +
    'salió y a qué correo.';

  /**
   * Los casilleros de avisos de una fila: los cinco momentos de la secuencia,
   * marcando cuáles ya salieron.
   *
   * Los días NO están escritos acá: vienen del backend (`hitosAvisos`), que es
   * donde están configurados. Si mañana se cambian, la columna los sigue sin
   * que nadie toque el front. Mientras la respuesta no los traiga se usan los
   * que hay hoy, para que la columna no quede en blanco contra un backend viejo.
   */
  // ── Sugerencias de los clientes (ver la nota de vocabulario arriba) ──────

  cargarPedidos(): void {
    this.cargandoPedidos = true;
    this.errorPedidos = '';

    this.companiesService
      .getPedidosFuncionalidad()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.cargandoPedidos = false))
      )
      .subscribe({
        next: (res) => (this.pedidos = res),
        error: (err) => {
          this.pedidos = null;
          this.errorPedidos = err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudieronCargarPedidos');
        },
      });
  }

  /**
   * La lista que se ve, con los dos filtros aplicados.
   *
   * El filtro se hace acá y no en el servidor a proposito: son decenas de
   * documentos ya cargados, y una consulta por cada cambio de filtro seria
   * pagar una lectura para no mostrar nada nuevo.
   */
  get pedidosVisibles(): PedidoFuncionalidad[] {
    const todos = this.pedidos?.pedidos || [];
    const abiertos = this.pedidos?.catalogo?.abiertos || [];
    return todos.filter((p) => {
      if (this.filtroClientePedidos && p.cliente !== this.filtroClientePedidos) return false;
      if (this.filtroEstadoPedidos === 'pendientes') return abiertos.includes(p.estado);
      if (this.filtroEstadoPedidos === 'entregados') return p.estado === 'entregado';
      if (this.filtroEstadoPedidos === 'descartados') return p.estado === 'descartado';
      return true;
    });
  }

  /**
   * Cuantos pedidos hay en cada filtro.
   *
   * El numero al lado del filtro es lo que contesta "y los entregados donde
   * quedaron" ANTES de que la pregunta aparezca: se ve que existen y cuantos
   * son sin tener que ir a buscarlos.
   */
  get cuentasPedidos(): { pendientes: number; entregados: number; descartados: number; todos: number } {
    const todos = this.pedidos?.pedidos || [];
    const abiertos = this.pedidos?.catalogo?.abiertos || [];
    const delCliente = this.filtroClientePedidos
      ? todos.filter((p) => p.cliente === this.filtroClientePedidos)
      : todos;

    return {
      pendientes: delCliente.filter((p) => abiertos.includes(p.estado)).length,
      entregados: delCliente.filter((p) => p.estado === 'entregado').length,
      descartados: delCliente.filter((p) => p.estado === 'descartado').length,
      todos: delCliente.length,
    };
  }

  /** Como se llama un estado para un humano. */
  etiquetaEstadoPedido(estado: string): string {
    return this.pedidos?.catalogo?.estados?.[estado] || estado;
  }

  /** Los tipos disponibles, con su etiqueta. Salen del backend, no de aca. */
  get tiposPedido(): Array<{ valor: string; etiqueta: string }> {
    const c = this.pedidos?.catalogo?.tipos || {};
    return Object.keys(c).map((valor) => ({ valor, etiqueta: c[valor] }));
  }

  /** Como se llama un tipo para un humano. */
  etiquetaTipoPedido(tipo: string): string {
    return this.pedidos?.catalogo?.tipos?.[tipo] || tipo;
  }

  /**
   * Una palabra corta para la pastilla de la lista.
   *
   * La etiqueta larga ("Integracion con otro sistema") sirve en el formulario,
   * donde hay que elegir; en una tabla de treinta filas ocupa toda la columna
   * y deja de leerse.
   */
  tipoCorto(tipo: string): string {
    const corto: Record<string, string> = {
      integracion: this.translate.instant('empresas.consolaPlataforma.tipoIntegracion'),
      modulo: this.translate.instant('empresas.consolaPlataforma.tipoModuloNuevo'),
      mejora: this.translate.instant('empresas.consolaPlataforma.tipoMejora'),
      reporte: this.translate.instant('empresas.consolaPlataforma.tipoReporte'),
      correccion: this.translate.instant('empresas.consolaPlataforma.tipoCorreccion'),
    };
    return corto[tipo] || tipo;
  }

  /** Los estados disponibles, para el desplegable de cada fila. */
  get estadosPedido(): Array<{ valor: string; etiqueta: string }> {
    const c = this.pedidos?.catalogo?.estados || {};
    return Object.keys(c).map((valor) => ({ valor, etiqueta: c[valor] }));
  }

  /**
   * Los temas que ya existen, para engancharse a uno en vez de crear otro.
   *
   * Es lo unico que evita que el mismo pedido quede partido en dos grupos y
   * ninguno se vea lo bastante grande como para construirlo.
   */
  get temasExistentes(): string[] {
    return (this.pedidos?.temas || []).map((t) => t.titulo);
  }

  abrirAnotacion(cliente?: string): void {
    this.anotando = true;
    this.pedidoEditando = '';
    this.nuevoPedido = { titulo: '', cliente: cliente || '', detalle: '', tema: '', tipo: 'mejora' };
  }

  guardarPedido(): void {
    const p = this.nuevoPedido;
    if (!p.titulo.trim() || !p.cliente.trim()) return;

    this.guardandoPedido = true;

    // El mismo formulario crea y corrige. Si hay un pedido cargado va un PATCH
    // con los campos del formulario; si no, un POST.
    const cuerpo = {
      titulo: p.titulo.trim(),
      detalle: p.detalle.trim(),
      tema: p.tema.trim() || undefined,
      tipo: p.tipo,
    };
    const peticion = this.pedidoEditando
      ? this.companiesService.actualizarPedidoFuncionalidad(this.pedidoEditando, cuerpo)
      : this.companiesService.crearPedidoFuncionalidad({ ...cuerpo, cliente: p.cliente.trim() });

    peticion
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.guardandoPedido = false))
      )
      .subscribe({
        next: () => {
          this.anotando = false;
          this.pedidoEditando = '';
          // Se recarga en vez de insertar a mano: los TEMAS se recalculan en
          // el servidor y meter la fila sola dejaria el conteo desactualizado,
          // que es justo el numero que se usa para decidir.
          this.cargarPedidos();
        },
        error: (err) => {
          this.errorPedidos = err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudoGuardarPedido');
        },
      });
  }

  /**
   * Abre el formulario con un pedido cargado para corregirlo.
   *
   * El CLIENTE no se puede cambiar y por eso el desplegable queda bloqueado:
   * si el pedido era de otro cliente es otro pedido, y moverlo falsearia el
   * conteo que decide que se construye.
   */
  editarPedido(pedido: PedidoFuncionalidad): void {
    this.pedidoEditando = pedido.id;
    this.anotando = true;
    this.nuevoPedido = {
      titulo: pedido.titulo,
      cliente: pedido.cliente || '',
      detalle: pedido.detalle || '',
      tema: pedido.temaTexto || '',
      tipo: pedido.tipo,
    };

    // El formulario vive ARRIBA de la lista. Si se edita un pedido que está
    // abajo, se abre fuera de pantalla y el boton parece no haber hecho nada.
    // El setTimeout espera a que Angular lo pinte: sin eso no hay a donde ir.
    setTimeout(() => {
      document
        .querySelector('.pedido-form')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /**
   * Borra una sugerencia, con confirmación.
   *
   * Borrar es para deshacer una anotación equivocada —una prueba, un duplicado—.
   * Si el cliente SÍ la pidió y se decidió no hacerla, el camino es el estado
   * `Descartado`: deja el rastro de que se evaluó, y sin eso la misma sugerencia
   * vuelve a entrar en tres meses y se discute de cero.
   *
   * El botón que llama a esto vivió meses sin existir: el método estaba escrito
   * y la columna reservada en la rejilla, pero la celda nunca se puso (D-340).
   */
  async eliminarPedido(pedido: PedidoFuncionalidad): Promise<void> {
    const confirmacion = await Swal.fire({
      title: this.translate.instant('empresas.consolaPlataforma.borrarEstaSugerencia'),
      html:
        `<div style="text-align:left">` +
        `<p>${pedido.titulo}</p>` +
        `<p class="text-muted" style="font-size:.9em">${this.translate.instant('empresas.consolaPlataforma.borrarSugerenciaAviso')}</p></div>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: this.translate.instant('empresas.consolaPlataforma.siBorrar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#D7263D',
      reverseButtons: true,
    });
    if (!confirmacion.isConfirmed) return;

    this.companiesService
      .eliminarPedidoFuncionalidad(pedido.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => this.cargarPedidos(),
        error: (err) => {
          this.errorPedidos = err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudoBorrarSugerencia');
        },
      });
  }

  /** Id del pedido que se esta editando. Vacio = el formulario crea uno nuevo. */
  pedidoEditando = '';

  cambiarEstadoPedido(pedido: PedidoFuncionalidad, estado: string): void {
    if (estado === pedido.estado) return;
    const anterior = pedido.estado;
    pedido.estado = estado; // optimista: el desplegable no puede quedarse quieto

    // Si con el estado nuevo el pedido sale del filtro actual, se avisa ANTES de
    // que desaparezca. Una fila que se esfuma sola se lee como "se borro", y ese
    // susto ya paso una vez.
    const abiertos = this.pedidos?.catalogo?.abiertos || [];
    const saleDeLaLista =
      (this.filtroEstadoPedidos === 'pendientes' && !abiertos.includes(estado)) ||
      (this.filtroEstadoPedidos === 'entregados' && estado !== 'entregado') ||
      (this.filtroEstadoPedidos === 'descartados' && estado !== 'descartado');

    this.avisoPedido = saleDeLaLista
      ? `"${pedido.titulo}" quedó como ${this.etiquetaEstadoPedido(estado)} y por eso ya no aparece en este filtro. Está en "${this.etiquetaEstadoPedido(estado)}" o en "Todos".`
      : '';

    this.companiesService
      .actualizarPedidoFuncionalidad(pedido.id, { estado })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => this.cargarPedidos(),
        error: (err) => {
          pedido.estado = anterior; // se deshace: la pantalla no puede mentir
          this.errorPedidos = err?.error?.error || this.translate.instant('empresas.consolaPlataforma.noSePudoCambiarEstado');
        },
      });
  }

  /** Filtra la lista por el tema que se toco en la tabla de arriba. */
  verTema(tema: TemaFuncionalidad): void {
    this.filtroClientePedidos = '';
    this.filtroEstadoPedidos = 'todos';
    this.busquedaTema = this.busquedaTema === tema.tema ? '' : tema.tema;
  }

  /** Tema resaltado en la lista. Vacio = ninguno. */
  busquedaTema = '';

  /** Los hitos configurados en el backend, si la respuesta ya llegó. */
  get hitosAvisos(): { previos: number[]; mora: number[] } | undefined {
    return this.cobros?.hitosAvisos;
  }

  avisosDeLaFila(c: FilaCobro): Array<{ etiqueta: string; enviado: boolean; detalle: string }> {
    const previos = this.hitosAvisos?.previos?.length ? this.hitosAvisos.previos : [7, 3];
    const mora = this.hitosAvisos?.mora?.length ? this.hitosAvisos.mora : [0, 3, 7];

    const casilla = (dias: number, lado: 'previos' | 'mora') => {
      const etiqueta = lado === 'previos' ? `−${dias}` : dias === 0 ? 'día 0' : `+${dias}`;
      const enviado = (c.avisos?.[lado] || []).includes(dias);
      const registro = (c.avisos?.historial || []).find(
        (h) => h.hito === dias && (lado === 'previos' ? h.tipo === 'previo' : h.tipo !== 'previo')
      );

      const cuando = lado === 'previos'
        ? `${dias} días antes del corte`
        : dias === 0 ? 'el día del corte' : `${dias} días después del corte`;

      return {
        etiqueta,
        enviado,
        detalle: enviado
          ? registro?.el
            ? `Enviado el ${this.fechaHora(registro.el)}${registro.a ? ' a ' + registro.a : ''}`
            : 'Enviado (sin fecha registrada: salió antes de que se guardara el detalle)'
          : `Sin enviar · sale ${cuando}`,
      };
    };

    // Descendente en los previos (−7 antes que −3) y ascendente en los de mora:
    // así la fila se lee en orden cronológico de izquierda a derecha.
    return [
      ...[...previos].sort((a, b) => b - a).map((d) => casilla(d, 'previos')),
      ...[...mora].sort((a, b) => a - b).map((d) => casilla(d, 'mora')),
    ];
  }

  /** Fecha con hora, para poder decir "salió el 24 de septiembre a las 8:02". */
  fechaHora(valor: any): string {
    const ms = this.aMs(valor);
    if (!ms) return '—';
    return new Date(ms).toLocaleString('es-CO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** Por qué esta empresa no paga, para el tooltip de la fila. */
  motivoDeCortesia(fila: FilaCobro): string {
    return (
      fila.motivoCortesia ||
      this.translate.instant('empresas.consolaPlataforma.empresaKatuqODemo')
    );
  }

  /** Estado de la última factura, en palabras. */
  /**
   * Abre la factura electrónica en su pantalla, buscada por número.
   *
   * No navega a un detalle: la pantalla de Facturación electrónica no tiene
   * rutas por documento. Se le pasa el número como parámetro y ella abre la
   * lista con esa búsqueda puesta, que es lo que el operador necesita ver.
   */
  verFacturaDian(dian: { numero: string | null; cufe: string | null }, evento: Event): void {
    evento.stopPropagation();
    this.router.navigate(['/facturacion-electronica'], {
      queryParams: { documento: dian.numero || dian.cufe || '' },
    });
  }

  etiquetaFactura(fila: FilaCobro): string {
    const e = fila.ultimaFactura?.estado;
    if (!e) return this.translate.instant('empresas.consolaPlataforma.sinFacturas');
    const mapa: Record<string, string> = {
      overdue: this.translate.instant('empresas.consolaPlataforma.facturaVencida'),
      paid: this.translate.instant('empresas.consolaPlataforma.facturaPagada'),
      open: this.translate.instant('empresas.consolaPlataforma.facturaAbierta'),
      pending_manual: this.translate.instant('empresas.consolaPlataforma.facturaPendientePago'),
      processing: this.translate.instant('empresas.consolaPlataforma.facturaProcesando'),
      failed: this.translate.instant('empresas.consolaPlataforma.facturaFallida'),
      cancelled: this.translate.instant('empresas.consolaPlataforma.facturaCancelada'),
      custom: this.translate.instant('empresas.consolaPlataforma.facturaAConvenir'),
    };
    return mapa[e] || e;
  }

  /**
   * Baja la lista como CSV para pasarla a facturación. Es el puente hasta que el
   * cobro automático esté encendido: hoy nueve de diez empresas se facturan a
   * mano y alguien tiene que tener esa lista en la mano.
   */
  exportarCobros(): void {
    // Se baja lo que se está viendo: si filtró por "sin tarjeta", eso es lo que
    // quiere pasarle a facturación, no las diez.
    const visibles = this.cobrosFiltrados;
    if (!visibles.length) return;

    const columnas = [
      'Empresa', 'NIT', 'Correo', 'Modo de cobro', 'Periodo', 'Renovacion',
      'Dias', 'Plan', 'Ventas del mes', 'Monto a cobrar', 'Ultima factura',
    ];

    const filas = visibles.map((e) => [
      e.nomComercial || '',
      e.nit || '',
      e.correo || '',
      this.etiquetaModo(e.modoCobro),
      this.etiquetaPeriodo(e),
      e.renovacion?.fecha ? this.fechaCorta(e.renovacion.fecha) : '',
      e.renovacion?.diasRestantes ?? '',
      e.tierNombre || '',
      e.ventasMes ?? '',
      e.montoPeriodoCOP ?? '',
      this.etiquetaFactura(e),
    ]);

    // Separador `;` y BOM: es lo que Excel en español abre sin preguntar nada.
    const csv = [columnas, ...filas]
      .map((f) => f.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(';'))
      .join('\r\n');

    const hoy = new Date().toISOString().slice(0, 10);
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cobros-katuq-' + hoy + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── Filtros y orden ───────────────────────────────────────────────────────

  aplicarFiltros(): void {
    const termino = this.busqueda.trim().toLowerCase();

    let resultado = this.empresas.filter((e) => {
      if (termino) {
        const campos = [e.nombre, e.nomComercial, e.nit, e.emailContactoGeneral, e.ciudad];
        if (!campos.some((c) => (c || '').toString().toLowerCase().includes(termino))) {
          return false;
        }
      }

      if (this.filtroEscalon !== 'todos') {
        if (this.filtroEscalon === 'freemium') {
          if (e.escalon?.aplica) return false;
        } else if (e.escalon?.id !== this.filtroEscalon) {
          return false;
        }
      }

      // Ticket 1752: las que no cuentan en las tarjetas tampoco entran en la lista que abre cada tarjeta.
      if (e.metricsExcluded && FILTROS_DE_TARJETA.has(this.filtroEstado)) return false;

      switch (this.filtroEstado) {
        case 'activas':
          return e.activo;
        case 'inactivas':
          return !e.activo;
        // 'pagan' se retiró: era EXACTAMENTE el mismo conjunto que 'premium'
        // con otro nombre. Dos entradas del desplegable que devuelven la misma
        // lista solo sirven para hacer dudar de si son lo mismo.
        case 'premium':
          return e.plan === 'premium';
        case 'freemium':
          return e.plan !== 'premium';
        case 'anual':
          return e.escalon?.periodo === 'anual';
        // Clientes con acuerdo cerrado: su precio NO sale de las ventas, así que
        // son los que hay que revisar a mano cuando cambia la tabla de precios.
        case 'pactado':
          return e.escalon?.pactado === true;
        // Los que pagan pero NO tienen tarjeta: a estos hay que mandarles link
        // y perseguir el pago. La cortesía no entra: no se le cobra a propósito.
        case 'conTarjeta':
          return e.modoCobro === 'automatico';
        case 'sinTarjeta':
          return e.modoCobro === 'manual';
        // EN RIESGO es la unión de las dos señales de abandono, igual que el
        // total del backend. Si acá fuera un AND, la tarjeta diría 18 y la
        // lista mostraría 4.
        case 'enRiesgo':
          return this.sinMovimiento(e) || this.sinEntrar(e);
        case 'sinMovimiento':
          return this.sinMovimiento(e);
        case 'sinEntrar':
          return this.sinEntrar(e);
        case 'porVencer':
          return this.planVencido(e) || this.planPorVencer(e);
        case 'sinIntegrar':
          return this.sinIntegrar(e);
        case 'fueraDeCuentas':
          return !!e.metricsExcluded;
        case 'nuevas':
          return this.esNueva(e);
        case 'cortesia':
          return this.esCortesia(e);
        default:
          return true;
      }
    });

    resultado = resultado.sort((a, b) => {
      switch (this.orden) {
        // Por el mes elegido en "Mes", que es el de la columna que se ve.
        case 'pedidos30d':
          return (
            (this.mesDe(b)?.pedidos || 0) - (this.mesDe(a)?.pedidos || 0)
          );
        case 'facturado':
          return (this.mesDe(b)?.facturado || 0) - (this.mesDe(a)?.facturado || 0);
        // Por lo que DEJA cada cliente al mes, no por lo que vende. Usa el
        // equivalente mensual para que un anual no se cuele arriba por traer la
        // factura del año entero.
        case 'precio':
          return (
            (b.escalon?.precioMensualEquivalenteUSD || 0) -
            (a.escalon?.precioMensualEquivalenteUSD || 0)
          );
        case 'usuarios':
          return (b.metricas?.usuarios || 0) - (a.metricas?.usuarios || 0);
        case 'integraciones':
          return (b.integraciones?.activas || 0) - (a.integraciones?.activas || 0);
        case 'ultimoPedido':
          return this.aMs(b.metricas?.ultimoPedido) - this.aMs(a.metricas?.ultimoPedido);
        case 'ultimoIngreso':
          return this.aMs(b.ultimoIngreso) - this.aMs(a.ultimoIngreso);
        case 'antiguedad':
          // Las más antiguas primero. Una empresa sin fecha va al final, no de
          // primera: no sabemos que sea vieja.
          return (this.aMs(a.creadaEn) || Infinity) - (this.aMs(b.creadaEn) || Infinity);
        default:
          return (a.nombre || '').localeCompare(b.nombre || '');
      }
    });

    this.empresasFiltradas = resultado;

    // Volver a la primera página: quedarse en la 3 de una lista que ahora tiene
    // una sola deja la tabla vacía sin ninguna explicación.
    if (this.pagina > this.totalPaginas) this.pagina = 1;
  }

  // ── Paginación ────────────────────────────────────────────────────────────

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.empresasFiltradas.length / this.porPagina));
  }

  /** Las empresas de la página actual. */
  get empresasPagina(): EmpresaPanorama[] {
    const desde = (this.pagina - 1) * this.porPagina;
    return this.empresasFiltradas.slice(desde, desde + this.porPagina);
  }

  /** Primer registro visible, en base 1. Cero cuando no hay ninguno. */
  get desdeVisible(): number {
    return this.empresasFiltradas.length === 0 ? 0 : (this.pagina - 1) * this.porPagina + 1;
  }

  get hastaVisible(): number {
    return Math.min(this.pagina * this.porPagina, this.empresasFiltradas.length);
  }

  irAPagina(pagina: number): void {
    this.pagina = Math.min(Math.max(1, pagina), this.totalPaginas);
    // La ficha abierta puede quedar en otra página: se cierra para que el
    // acordeón no siga "abierto" en algo que ya no se ve.
    this.expandidaId = null;
  }

  cambiarTamanoPagina(tamano: number | string): void {
    this.porPagina = Number(tamano) || 25;
    this.pagina = 1;
  }

  get totalPaginasCobros(): number {
    return Math.max(1, Math.ceil(this.cobrosFiltrados.length / this.porPaginaCobros));
  }

  get cobrosPagina(): FilaCobro[] {
    const desde = (this.paginaCobros - 1) * this.porPaginaCobros;
    return this.cobrosFiltrados.slice(desde, desde + this.porPaginaCobros);
  }

  get desdeVisibleCobros(): number {
    return this.cobrosFiltrados.length === 0 ? 0 : (this.paginaCobros - 1) * this.porPaginaCobros + 1;
  }

  get hastaVisibleCobros(): number {
    return Math.min(this.paginaCobros * this.porPaginaCobros, this.cobrosFiltrados.length);
  }

  irAPaginaCobros(pagina: number): void {
    this.paginaCobros = Math.min(Math.max(1, pagina), this.totalPaginasCobros);
  }

  cambiarTamanoPaginaCobros(tamano: number | string): void {
    this.porPaginaCobros = Number(tamano) || 25;
    this.paginaCobros = 1;
  }

  filtrarPor(estado: FiltroEstado): void {
    // Volver a tocar la tarjeta activa quita el filtro: es el gesto que espera
    // cualquiera que use un tablero.
    this.filtroEstado = this.filtroEstado === estado ? 'todas' : estado;
    this.buscarDesdeElPrincipio();
  }

  /**
   * Cambiar la búsqueda, el filtro o el orden devuelve a la PRIMERA página.
   *
   * Quedarse en la página 3 después de buscar deja al operador mirando los
   * resultados 51 a 64 de una búsqueda que él cree que empieza arriba. Ojo: las
   * acciones (bloquear, cambiar plan) NO pasan por acá a propósito — reordenar
   * la lista bajo los pies de quien acaba de hacer clic es peor.
   */
  buscarDesdeElPrincipio(): void {
    this.pagina = 1;
    this.aplicarFiltros();
  }

  /**
   * Las tarjetas de Pedidos y Ticket ORDENAN en vez de filtrar.
   *
   * No son una condición que parta la lista en dos ("las empresas con ticket"
   * no existe), así que filtrar por ellas no significaría nada. Lo que sí
   * responde a la pregunta que llevan detrás —¿quién vende más?— es subir esas
   * empresas al principio. Volver a tocarlas devuelve el orden por nombre.
   */
  ordenarPor(criterio: Orden): void {
    this.orden = this.orden === criterio ? 'nombre' : criterio;
    this.buscarDesdeElPrincipio();
  }

  /** Nombre legible del escalón filtrado, para el aviso. */
  etiquetaEscalon(): string {
    if (this.filtroEscalon === 'todos') return '';
    if (this.filtroEscalon === 'freemium') return this.translate.instant('empresas.consolaPlataforma.freemiumNoSeCobra');
    return this.escalones.find((e) => e.id === this.filtroEscalon)?.nombre || this.filtroEscalon;
  }

  /**
   * Quita los filtros de la lista pero DEJA la búsqueda.
   *
   * Existe aparte de `limpiarFiltros` porque el aviso aparece cuando un filtro
   * escondió empresas, y borrarle de paso lo que escribió en el buscador sería
   * hacer más de lo que dice el botón.
   */
  quitarFiltrosDeLista(): void {
    this.filtroEstado = 'todas';
    this.filtroEscalon = 'todos';
    this.buscarDesdeElPrincipio();
  }

  /** Nombre legible del filtro activo, para el aviso. */
  etiquetaFiltro(): string {
    switch (this.filtroEstado) {
      case 'activas': return 'empresas activas';
      case 'inactivas': return 'empresas inactivas';
      case 'premium': return 'clientes Premium (de pago)';
      case 'freemium': return 'clientes Freemium (gratis)';
      case 'anual': return 'clientes que pagan por año';
      case 'pactado': return 'clientes con precio pactado a mano';
      case 'conTarjeta': return 'clientes con tarjeta inscrita';
      case 'sinTarjeta': return 'clientes sin tarjeta inscrita (se les envía link de pago)';
      case 'enRiesgo': return 'empresas que dejaron de vender o de entrar';
      case 'sinMovimiento': return 'empresas sin movimiento';
      case 'sinEntrar': return 'empresas donde nadie entra hace 30 días';
      case 'porVencer': return 'planes vencidos o por vencer';
      case 'sinIntegrar': return 'empresas activas sin ninguna integración conectada';
      case 'nuevas': return 'empresas nuevas (registradas en los últimos ' + this.diasEmpresaNueva + ' días)';
      case 'cortesia': return 'empresas de cortesía (no se les cobra)';
      default: return '';
    }
  }

  /**
   * Limpiar deja la pantalla como recién cargada.
   *
   * Incluye el filtro de la pestaña de COBROS a propósito: es el mismo botón
   * para el operador, y dejar filtrada la otra pestaña hacía que "Limpiar"
   * pareciera no haber servido en cuanto se cambiaba de vista.
   */
  limpiarFiltros(): void {
    this.busqueda = '';
    this.filtroEstado = 'todas';
    this.filtroEscalon = 'todos';
    this.orden = 'nombre';
    this.filtroCobros = 'todas';
    this.paginaCobros = 1;
    this.buscarDesdeElPrincipio();
  }

  // ── Ficha individual ──────────────────────────────────────────────────────

  alternarFicha(empresa: EmpresaPanorama): void {
    if (this.expandidaId === empresa._docId) {
      this.expandidaId = null;
      // El filtro de tickets muere con la ficha: volver a abrirla con un filtro
      // puesto de la vez pasada haría creer que el cliente tiene menos tickets
      // de los que tiene.
      this.filtroTickets.delete(empresa._docId);
      this.ticketsDesplegados.delete(empresa._docId);
      return;
    }

    this.expandidaId = empresa._docId;

    // Las unidades de inventario se piden una sola vez por empresa y solo al
    // abrir: exigen leer y deduplicar, así que no van en el listado.
    if (!this.unidadesPorEmpresa.has(empresa._docId) && !this.cargandoUnidades.has(empresa._docId)) {
      this.cargarUnidades(empresa);
    }

    // Lo mismo con las ventas que se cayeron: se leen los pedidos de la ventana
    // (cientos), no un agregado, así que se piden solo al abrir y una vez.
    if (!this.excluidosPorEmpresa[empresa._docId] && !this.cargandoExcluidos.has(empresa._docId)) {
      this.cargarExcluidos(empresa);
    }
  }

  /**
   * Descarga el informe ejecutivo de ventas de la empresa (ticket 1125, D-394).
   * Por omisión, el mes anterior completo. Solo lee pedidos; el servidor no lo
   * entrega si un desglose no cuadra con los indicadores.
   */
  async verInformeVentas(empresa: EmpresaPanorama): Promise<void> {
    if (this.generandoInforme.has(empresa._docId)) return;

    const porOmision = periodoMesAnterior();
    const peticion = await Swal.fire({
      title: this.translate.instant('empresas.consolaPlataforma.informeDeVentas'),
      html:
        `<p class="text-muted" style="font-size:.9em">${this.translate.instant('empresas.consolaPlataforma.informeNota', {nombre: escaparHtml(empresa.nomComercial || this.translate.instant('empresas.consolaPlataforma.laEmpresa'))})}</p>` +
        `<div style="display:flex;gap:12px;justify-content:center;text-align:left">` +
        `<label style="font-size:.8em">${this.translate.instant('empresas.consolaPlataforma.desde')}<br><input id="informe-desde" type="date" class="swal2-input" style="margin:4px 0 0" value="${porOmision.desde}"></label>` +
        `<label style="font-size:.8em">${this.translate.instant('empresas.consolaPlataforma.hasta')}<br><input id="informe-hasta" type="date" class="swal2-input" style="margin:4px 0 0" value="${porOmision.hasta}"></label>` +
        `</div>`,
      showCancelButton: true,
      confirmButtonText: this.translate.instant('empresas.consolaPlataforma.descargarPdf'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      reverseButtons: true,
      focusConfirm: false,
      preConfirm: () => {
        const desde = (document.getElementById('informe-desde') as HTMLInputElement).value;
        const hasta = (document.getElementById('informe-hasta') as HTMLInputElement).value;
        const problema = validarPeriodo(desde, hasta);
        if (problema) {
          Swal.showValidationMessage(problema);
          return false;
        }
        return { desde, hasta };
      },
    });
    if (!peticion.isConfirmed || !peticion.value) return;

    const { desde, hasta } = peticion.value as { desde: string; hasta: string };
    this.generandoInforme.add(empresa._docId);
    this.companiesService
      .getInformeEjecutivo(empresa._docId, desde, hasta)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.generandoInforme.delete(empresa._docId))
      )
      .subscribe({
        next: (res) => {
          const cabecera = res.headers.get('Content-Disposition') || '';
          const nombre = /filename="?([^";]+)"?/.exec(cabecera)?.[1] || `informe-ventas-${desde}-${hasta}.pdf`;
          const enlace = document.createElement('a');
          const url = URL.createObjectURL(res.body as Blob);
          enlace.href = url;
          enlace.download = nombre;
          enlace.click();
          URL.revokeObjectURL(url);
        },
        error: async (err) => {
          // El cuerpo del error también llega como blob: hay que leerlo para ver el mensaje.
          let mensajeServidor: string | undefined;
          try {
            mensajeServidor = JSON.parse(await (err?.error as Blob).text())?.message;
          } catch {
            mensajeServidor = undefined;
          }
          Swal.fire({
            icon: 'error',
            title: this.translate.instant('empresas.consolaPlataforma.noSePudoArmarEl'),
            text: mensajeErrorInforme(err?.status, mensajeServidor),
            confirmButtonText: this.translate.instant('comun.entendido'),
          });
        },
      });
  }

  private cargarExcluidos(empresa: EmpresaPanorama): void {
    this.cargandoExcluidos.add(empresa._docId);
    this.companiesService
      .getPedidosExcluidos(empresa._docId, this.ventanaDias)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.cargandoExcluidos.delete(empresa._docId))
      )
      .subscribe({
        next: (res) => (this.excluidosPorEmpresa[empresa._docId] = res),
        // Sin el dato, la tarjeta dice "—". Un 0 afirmaría que no se cayó
        // ninguna venta, que es una afirmación que no se puede sostener.
        error: () => (this.excluidosPorEmpresa[empresa._docId] = null),
      });
  }

  /** Las ventas caídas de una empresa, o `null` mientras cargan o si fallaron. */
  excluidosDe(empresa: EmpresaPanorama): any {
    return this.excluidosPorEmpresa[empresa._docId] || null;
  }

  alternarDetalleExcluidos(empresa: EmpresaPanorama, evento: Event): void {
    evento.stopPropagation();
    const id = empresa._docId;
    if (this.detalleExcluidosAbierto.has(id)) this.detalleExcluidosAbierto.delete(id);
    else this.detalleExcluidosAbierto.add(id);
  }

  private cargarUnidades(empresa: EmpresaPanorama): void {
    this.cargandoUnidades.add(empresa._docId);
    this.errorUnidades.delete(empresa._docId);

    this.companiesService
      .getCompanyInventoryUnits(empresa._docId)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.cargandoUnidades.delete(empresa._docId))
      )
      .subscribe({
        next: (res) => this.unidadesPorEmpresa.set(empresa._docId, res),
        error: () =>
          this.errorUnidades.set(empresa._docId, this.translate.instant('empresas.consolaPlataforma.noSePudieronCalcularUnidades')),
      });
  }

  unidadesDe(empresa: EmpresaPanorama): InventoryUnits | undefined {
    return this.unidadesPorEmpresa.get(empresa._docId);
  }

  // ── Soporte ───────────────────────────────────────────────────────────────

  /**
   * Los tickets de esta empresa. `undefined` = no tiene ninguno (respuesta
   * real); si el resumen entero falló, `soporte` es null y el bloque muestra el
   * error en vez de un cero.
   */
  soporteDe(empresa: EmpresaPanorama): SoporteEmpresa | undefined {
    return this.soporte?.porEmpresa[empresa._docId];
  }

  /**
   * Tickets que no calzaron con ninguna empresa. Solo se anuncian en la ficha
   * de un cliente SIN tickets, que es donde alguien se preguntaría por qué no
   * tiene ninguno; repetirlo en las 64 fichas sería ruido.
   */
  get ticketsHuerfanos(): number {
    return (this.soporte?.huerfanos || []).reduce((suma, h) => suma + h.tickets, 0);
  }

  get huerfanosTexto(): string {
    return (this.soporte?.huerfanos || [])
      .slice(0, 3)
      .map((h) => `${h.nombre || 'sin nombre'} (${h.tickets})`)
      .join(', ');
  }

  /** Qué filtro tiene puesto esta ficha. Sin pulsar nada, todos. */
  filtroTicketsDe(empresa: EmpresaPanorama): FiltroTickets {
    return this.filtroTickets.get(empresa._docId) || 'todos';
  }

  /**
   * Pulsar una tarjeta filtra por ella; volverla a pulsar quita el filtro.
   *
   * Sin el segundo clic la única forma de volver a verlos todos sería cerrar y
   * abrir la ficha, y el operador no tiene por qué adivinar eso.
   */
  alternarFiltroTickets(empresa: EmpresaPanorama, filtro: FiltroTickets): void {
    const actual = this.filtroTicketsDe(empresa);
    if (actual === filtro) this.filtroTickets.delete(empresa._docId);
    else this.filtroTickets.set(empresa._docId, filtro);

    // Cambiar de filtro vuelve a plegar la lista: lo que quedaba desplegado era
    // de la selección anterior y su "ver los N restantes" ya no significa nada.
    this.ticketsDesplegados.delete(empresa._docId);
  }

  /** Los tickets que pasan el filtro. Es la lista COMPLETA, sin recortar. */
  ticketsFiltrados(empresa: EmpresaPanorama): TicketReciente[] {
    const todos = this.soporteDe(empresa)?.tickets || [];
    switch (this.filtroTicketsDe(empresa)) {
      case 'errores':
        return todos.filter((t) => t.tipo === 'bug');
      case 'consultas':
        return todos.filter((t) => t.tipo === 'ayuda');
      case 'sinClasificar':
        return todos.filter((t) => !t.tipo);
      case 'abiertos':
        return todos.filter((t) => this.ticketAbierto(t));
      default:
        return todos;
    }
  }

  /** Lo que se pinta: las primeras, salvo que se haya pedido verlas todas. */
  ticketsVisibles(empresa: EmpresaPanorama): TicketReciente[] {
    const filtrados = this.ticketsFiltrados(empresa);
    if (this.ticketsDesplegados.has(empresa._docId)) return filtrados;
    return filtrados.slice(0, this.ticketsVisiblesPorDefecto);
  }

  ticketsOcultos(empresa: EmpresaPanorama): number {
    return Math.max(0, this.ticketsFiltrados(empresa).length - this.ticketsVisibles(empresa).length);
  }

  desplegarTickets(empresa: EmpresaPanorama): void {
    this.ticketsDesplegados.add(empresa._docId);
  }

  /** Mismo criterio que el backend: cerrado es resuelto o archivado. */
  private ticketAbierto(t: TicketReciente): boolean {
    const k = String(t.status || '').toLowerCase();
    return k !== 'resuelto' && k !== 'archivado';
  }

  /**
   * El ticket más reciente de la empresa, para que la tarjeta "Último ticket"
   * lleve a alguna parte. La lista viene ordenada del más nuevo al más viejo.
   */
  ultimoTicket(empresa: EmpresaPanorama): TicketReciente | null {
    return this.soporteDe(empresa)?.tickets[0] || null;
  }

  /** El ticket se abre en la plataforma de soporte, que es donde se trabaja. */
  urlTicket(cd: string): string {
    return `${BASE_SOPORTE}/tickets/ticket/${cd}`;
  }

  /**
   * La bandeja completa de soporte.
   *
   * Va SIN filtrar por esta empresa, y no es un olvido: la plataforma de
   * soporte no guarda el filtro en la dirección —filtrar allá no cambia la
   * URL—, así que no hay ningún parámetro que mandarle. Inventarse uno daría
   * un enlace que parece filtrar y no filtra, que es peor que no tenerlo.
   */
  get urlBandejaSoporte(): string {
    return `${BASE_SOPORTE}/tickets/backlog-tickets`;
  }

  /** Mismo lenguaje que la pantalla de tickets del comercio: Error / Consulta. */
  tipoTicket(tipo: string | null): string {
    if (tipo === 'bug') return this.translate.instant('comun.error');
    if (tipo === 'ayuda') return this.translate.instant('empresas.consolaPlataforma.tipoTicketConsulta');
    if (tipo === 'idea') return this.translate.instant('empresas.consolaPlataforma.tipoTicketSugerencia');
    return this.translate.instant('empresas.consolaPlataforma.sinClasificar');
  }

  estadoTicket(status: string): string {
    const k = String(status || '').toLowerCase();
    if (k === 'haciendo') return this.translate.instant('empresas.consolaPlataforma.estadoEnProgreso');
    if (k === 'pendiente') return this.translate.instant('empresas.consolaPlataforma.estadoPendiente');
    if (k === 'resuelto') return this.translate.instant('empresas.consolaPlataforma.estadoResuelto');
    if (k === 'archivado') return this.translate.instant('empresas.consolaPlataforma.estadoArchivado');
    return status || this.translate.instant('empresas.consolaPlataforma.estadoPendiente');
  }

  /**
   * El detalle que no cabe en la fila: categoría, prioridad y fecha. Va en el
   * globo para que la lista se lea de un vistazo sin perder el contexto.
   */
  tituloTicket(t: TicketReciente): string {
    const partes = [this.tipoTicket(t.tipo), this.estadoTicket(t.status)];
    if (t.categoria) partes.push(t.categoria);
    if (t.prioridad) partes.push(`prioridad ${t.prioridad}`);
    if (t.fecha) partes.push(this.fechaCorta(t.fecha));
    return partes.join(' · ');
  }

  /** Clase del punto de estado. Lo desconocido se pinta como pendiente. */
  claseEstadoTicket(status: string): string {
    const k = String(status || '').toLowerCase();
    if (k === 'resuelto') return 'tk--resuelto';
    if (k === 'archivado') return 'tk--archivado';
    if (k === 'haciendo') return 'tk--haciendo';
    return 'tk--pendiente';
  }

  // ── Acciones ──────────────────────────────────────────────────────────────

  /**
   * Mueve una empresa por el ciclo de vida: prueba, activo, mora, suspendido,
   * pausado, cancelado.
   *
   * Reemplaza al botón de candado, que solo sabía prender y apagar el acceso.
   * La diferencia que importa para el cliente: **suspender ya no es echarlo**.
   * Un suspendido entra, ve todo lo suyo y no puede escribir — así puede
   * consultar su información y pagar para reactivarse. Antes, la única
   * herramienta era bloquear, que lo dejaba por fuera y sin forma de arreglarlo
   * sin llamar a soporte.
   *
   * Nada de esto borra datos, y todo se deshace con otro clic.
   */
  async cambiarEstadoCiclo(empresa: EmpresaPanorama, evento: Event): Promise<void> {
    evento.stopPropagation();

    const actual = empresa.estadoCiclo;
    const info = this.catalogoEstados[actual];
    const destinos: string[] = info?.transiciones || [];

    if (!destinos.length) {
      this.notificationService.error(
        this.translate.instant('empresas.consolaPlataforma.sinMovimientos'),
        info
          ? this.translate.instant('empresas.consolaPlataforma.desdeNoHayAdondeMoverla', {etiqueta: info.etiqueta})
          : this.translate.instant('empresas.consolaPlataforma.todaviaNoCargoElCatalogo')
      );
      return;
    }

    const nombre = empresa.nomComercial || empresa.nombre || this.translate.instant('empresas.consolaPlataforma.estaEmpresa');
    const usuarios = empresa.metricas?.usuarios;
    const opciones = destinos
      .map((e) => {
        const d = this.catalogoEstados[e];
        return `<option value="${e}">${d?.etiqueta || e}</option>`;
      })
      .join('');

    // Qué implica cada destino, en el mismo diálogo. Sin esto, "Suspendido" y
    // "Bloqueado" se ven igual de graves y se elige el equivocado.
    const consecuencias = destinos
      .map((e) => {
        const d = this.catalogoEstados[e] || {};
        return `<li><b>${d.etiqueta || e}:</b> ${d.descripcion || ''}</li>`;
      })
      .join('');

    const resultado = await Swal.fire({
      title: this.translate.instant('empresas.consolaPlataforma.estadoDe', {nombre}),
      html:
        `<div style="text-align:left">` +
        `<p style="margin:0 0 .75rem">${this.translate.instant('empresas.consolaPlataforma.hoyEstaEn', {estado: info?.etiqueta || actual})}` +
        (empresa.estadoMotivo ? ` — <i>${empresa.estadoMotivo}</i>` : '') +
        `. ${this.translate.instant('empresas.consolaPlataforma.tieneUsuarios', {n: typeof usuarios === 'number' ? usuarios : '—'})}</p>` +
        `<label style="display:block;font-size:.85em;margin-bottom:.25rem">${this.translate.instant('empresas.consolaPlataforma.nuevoEstado')}</label>` +
        `<select id="sw-estado" class="swal2-select" style="width:100%;margin:0 0 .75rem">${opciones}</select>` +
        `<label style="display:block;font-size:.85em;margin-bottom:.25rem">${this.translate.instant('empresas.consolaPlataforma.motivoCampo')}</label>` +
        // i18n-ignorar (solo marcado HTML, sin texto)
        `<textarea id="sw-motivo" class="swal2-textarea" style="width:100%;margin:0 0 .75rem" ` +
        // i18n-ignorar (solo marcado HTML, sin texto)
        `placeholder="${this.translate.instant('empresas.consolaPlataforma.ejFacturaSinPagar')}"></textarea>` +
        `<label style="display:block;font-size:.85em;margin-bottom:.25rem">${this.translate.instant('empresas.consolaPlataforma.diasDeGraciaAntesDeSuspender')}` +
        ` <small class="text-muted">${this.translate.instant('empresas.consolaPlataforma.vacioEsElEstandar')}</small></label>` +
        // i18n-ignorar (solo marcado HTML, sin texto)
        `<input id="sw-gracia" type="number" min="0" max="180" class="swal2-input" style="width:100%;margin:0 0 .75rem" ` +
        // i18n-ignorar (solo marcado HTML, sin texto)
        `value="${empresa.diasGracia ?? ''}" placeholder="7">` +
        `<p class="text-muted" style="font-size:.8em;margin:.5rem 0 0">${this.translate.instant('empresas.consolaPlataforma.nadaDeEstoBorraDatos')}</p>` +
        `<ul class="text-muted" style="font-size:.78em;margin:.4rem 0 0;padding-left:1.1rem">${consecuencias}</ul>` +
        `</div>`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: this.translate.instant('empresas.consolaPlataforma.cambiarEstado'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      reverseButtons: true,
      focusCancel: true,
      preConfirm: () => {
        const estado = (document.getElementById('sw-estado') as HTMLSelectElement)?.value;
        const motivo = ((document.getElementById('sw-motivo') as HTMLTextAreaElement)?.value || '').trim();
        const graciaCruda = (document.getElementById('sw-gracia') as HTMLInputElement)?.value ?? '';

        const destino = this.catalogoEstados[estado] || {};
        // El backend exige lo mismo; validarlo acá evita el viaje de ida y vuelta.
        if ((!destino.entra || !destino.escribe) && motivo.length < 4) {
          Swal.showValidationMessage(this.translate.instant('empresas.consolaPlataforma.escribeElMotivoQuedaEn'));
          return false;
        }

        const dias = graciaCruda === '' ? null : Number(graciaCruda);
        if (dias !== null && (!Number.isFinite(dias) || dias < 0 || dias > 180)) {
          Swal.showValidationMessage(this.translate.instant('empresas.consolaPlataforma.losDiasDeGraciaDeben'));
          return false;
        }

        return { estado, motivo, diasGracia: dias };
      },
    });

    if (!resultado.isConfirmed || !resultado.value) return;

    const { estado, motivo, diasGracia } = resultado.value as any;
    this.cambiandoCiclo.add(empresa._docId);

    this.companiesService
      .cambiarEstadoCiclo(empresa._docId, estado, motivo, diasGracia)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.cambiandoCiclo.delete(empresa._docId))
      )
      .subscribe({
        next: (res) => {
          empresa.estadoCiclo = res.estado;
          empresa.estadoCicloInfo = res.descripcion;
          empresa.activo = res.activo;
          empresa.bloqueo = res.bloqueo || null;
          empresa.estadoMotivo = motivo || null;
          if (diasGracia !== null) empresa.diasGracia = diasGracia;
          this.recalcularTotalesLocales();
          this.aplicarFiltros();
          this.notificationService.success(this.translate.instant('empresas.crearEmpresa.listo'), res.message);
        },
        error: (err) => this.notificationService.error(this.translate.instant('empresas.consolaPlataforma.noSePudo'), err.message),
      });
  }

  /**
   * Bloquea o desbloquea una empresa.
   *
   * Es la única acción destructiva que existe en la consola, y es REVERSIBLE a
   * propósito: bloquear corta el acceso de todos sus usuarios, pero no borra
   * nada y se deshace con otro clic. Al bloquear se pide un motivo, que queda
   * guardado con el nombre de quien lo hizo — una empresa sin acceso y sin
   * explicación es indistinguible de una caída del sistema.
   */
  async alternarEstado(empresa: EmpresaPanorama, evento: Event): Promise<void> {
    evento.stopPropagation();

    const desbloqueando = !empresa.activo;
    const nombre = empresa.nomComercial || empresa.nombre || this.translate.instant('empresas.consolaPlataforma.estaEmpresa');
    const usuarios = empresa.metricas?.usuarios;

    let motivo = '';

    if (desbloqueando) {
      const confirmacion = await Swal.fire({
        title: this.translate.instant('empresas.consolaPlataforma.desbloquearEmpresa', {nombre}),
        html:
          this.translate.instant('empresas.consolaPlataforma.susUsuariosPodranVolverA') +
          (empresa.bloqueo
            ? `<br><br><small class="text-muted">${this.translate.instant('empresas.consolaPlataforma.fueBloqueadaPor', {por: empresa.bloqueo.por, motivo: empresa.bloqueo.motivo})}</small>`
            : ''),
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: this.translate.instant('empresas.consolaPlataforma.siDesbloquear'),
        cancelButtonText: this.translate.instant('comun.cancelar'),
        confirmButtonColor: '#0F9D58',
        reverseButtons: true,
      });
      if (!confirmacion.isConfirmed) return;
    } else {
      const confirmacion = await Swal.fire({
        title: this.translate.instant('empresas.consolaPlataforma.bloquearEmpresa', {nombre}),
        html:
          `<div style="text-align:left">` +
          `<p>${typeof usuarios === 'number' ? this.translate.instant('empresas.consolaPlataforma.nUsuariosDejaranDeIniciar', {n: usuarios}) : this.translate.instant('empresas.consolaPlataforma.susUsuariosDejaranDeIniciar')}</p>` +
          `<p class="text-muted" style="font-size:.9em">${this.translate.instant('empresas.consolaPlataforma.noSeBorraNadaProductos')}</p>` +
          `</div>`,
        icon: 'warning',
        input: 'text',
        inputLabel: this.translate.instant('empresas.consolaPlataforma.porQueLaBloqueas'),
        inputPlaceholder: this.translate.instant('empresas.consolaPlataforma.ejFaltaDePagoSolicitud'),
        showCancelButton: true,
        confirmButtonText: this.translate.instant('empresas.consolaPlataforma.bloquear'),
        cancelButtonText: this.translate.instant('comun.cancelar'),
        confirmButtonColor: '#D7263D',
        reverseButtons: true,
        focusCancel: true,
        inputValidator: (v) =>
          (v || '').trim().length < 4 ? this.translate.instant('empresas.consolaPlataforma.escribeElMotivo') : null,
      });
      if (!confirmacion.isConfirmed) return;
      motivo = (confirmacion.value || '').trim();
    }

    this.cambiandoEstado.add(empresa._docId);

    this.companiesService
      .updateCompanyStatus(empresa._docId, desbloqueando, motivo)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.cambiandoEstado.delete(empresa._docId))
      )
      .subscribe({
        next: (res) => {
          empresa.activo = desbloqueando;
          empresa.bloqueo = res?.bloqueo || null;
          this.recalcularTotalesLocales();
          this.aplicarFiltros();
          this.notificationService.success(
            this.translate.instant('empresas.crearEmpresa.listo'),
            desbloqueando ? this.translate.instant('empresas.consolaPlataforma.nombreQuedoDesbloqueada', {nombre}) : this.translate.instant('empresas.consolaPlataforma.nombreQuedoBloqueada', {nombre})
          );
        },
        error: () => this.notificationService.error(this.translate.instant('comun.error'), this.translate.instant('empresas.consolaPlataforma.noSePudoCambiarEl')),
      });
  }

  /**
   * El plan del cliente: qué plan tiene, qué se le pactó y cada cuánto paga.
   *
   * Antes esto era un sí/no —Premium o Freemium— y todo lo demás lo deducía el
   * sistema de las ventas. Eso funciona mientras no haya acuerdo: un cliente al
   * que se le pactó un escalón fijo, o que compró un año por adelantado,
   * terminaba cobrado por Base y en mensual porque el acuerdo no estaba escrito
   * en ninguna parte. Acá se escribe.
   *
   * Lo que NO se toca desde acá: el escalón cuando se deja en "automático", que
   * lo siguen decidiendo las ventas mes a mes.
   */
  async cambiarPlan(empresa: EmpresaPanorama, evento: Event): Promise<void> {
    evento.stopPropagation();
    try {
      await this.abrirEditorDePlan(empresa, evento);
    } catch (e: any) {
      // Un formulario que no abre y no dice nada es indistinguible de un clic
      // que no llegó: se pierde el tiempo buscando el problema donde no está.
      console.error('[consola] no se pudo abrir el editor de plan:', e);
      this.notificationService.error(
        this.translate.instant('empresas.consolaPlataforma.noSePudoAbrirEl'),
        e?.message || this.translate.instant('empresas.consolaPlataforma.errorInesperadoMiraLaConsola')
      );
    }
  }

  private async abrirEditorDePlan(empresa: EmpresaPanorama, evento: Event): Promise<void> {
    const nombre = empresa.nomComercial || empresa.nombre || '';
    const eraPremium = (empresa.plan || 'freemium') === 'premium';
    const pactoActual = (empresa.tierContratado || '').toLowerCase();
    const periodoActual = empresa.billingPeriod === 'yearly' ? 'yearly' : 'monthly';
    // El <input type="date"> solo entiende yyyy-mm-dd.
    const msFecha = this.aMs(empresa.renovacion?.fecha);
    const fechaActual = msFecha ? new Date(msFecha).toISOString().slice(0, 10) : '';
    const msInicio = this.aMs(empresa.billingPeriodStart);
    const inicioActual = msInicio ? new Date(msInicio).toISOString().slice(0, 10) : '';

    const opciones = ESCALONES.map(
      (e) =>
        `<option value="${e.id}" ${pactoActual === e.id ? 'selected' : ''}>` +
        `${e.nombre} — ${e.usd ? this.translate.instant('empresas.consolaPlataforma.precioPorMes', {usd: e.usd}) : this.translate.instant('empresas.consolaPlataforma.aMedida')} (${this.translate.instant('empresas.consolaPlataforma.hastaN', {n: e.hasta})})</option>`
    ).join('');

    const resultado = await Swal.fire({
      title: this.translate.instant('empresas.consolaPlataforma.planDelCliente'),
      width: 520,
        // i18n-ignorar (solo marcado HTML, sin texto)
      html: `
        <div style="text-align:left;font-size:.9rem">
          <p style="margin:0 0 14px"><b>${nombre}</b></p>

          <label style="display:block;font-weight:600;margin-bottom:4px">${this.translate.instant('empresas.consolaPlataforma.plan')}</label>
          <select id="sw-plan" class="swal2-select" style="width:100%;margin:0 0 14px">
            <option value="premium" ${eraPremium ? 'selected' : ''}>${this.translate.instant('empresas.consolaPlataforma.premiumSinLimites')}</option>
            <option value="freemium" ${!eraPremium ? 'selected' : ''}>${this.translate.instant('empresas.consolaPlataforma.freemiumGratis15')}</option>
          </select>

          <div id="sw-pago">
            <label style="display:block;font-weight:600;margin-bottom:4px">${this.translate.instant('empresas.consolaPlataforma.escalonDePrecio')}</label>
            <select id="sw-tier" class="swal2-select" style="width:100%;margin:0 0 4px">
              <option value="auto" ${!pactoActual ? 'selected' : ''}>${this.translate.instant('empresas.consolaPlataforma.automaticoLoDeciden')}</option>
              ${opciones}
            </select>
            <p style="margin:0 0 14px;font-size:.75rem;color:#6b7280">${this.translate.instant('empresas.consolaPlataforma.eligeUnoFijo')}</p>

            <label style="display:block;font-weight:600;margin-bottom:4px">${this.translate.instant('empresas.consolaPlataforma.cadaCuantoPaga')}</label>
            <select id="sw-periodo" class="swal2-select" style="width:100%;margin:0 0 4px">
              <option value="monthly" ${periodoActual === 'monthly' ? 'selected' : ''}>${this.translate.instant('empresas.consolaPlataforma.mensual')}</option>
              <option value="yearly" ${periodoActual === 'yearly' ? 'selected' : ''}>${this.translate.instant('empresas.consolaPlataforma.anual12Meses')}</option>
            </select>
            <p style="margin:0 0 14px;font-size:.75rem;color:#6b7280">${this.translate.instant('empresas.consolaPlataforma.elAnualCobra')}</p>

            <!-- Las dos fechas del ciclo, editables a mano. La de arriba dice
                 DESDE CUÁNDO se miden las ventas (que es lo que decide el
                 escalón) y la de abajo CUÁNDO se cobra. En un anual las dos son
                 un acuerdo comercial, no una cuenta: el año arranca el día que
                 se pactó con el cliente, no doce meses antes del corte. -->
            <label style="display:block;font-weight:600;margin-bottom:4px">${this.translate.instant('empresas.consolaPlataforma.inicioDelPeriodo')}</label>
            <input id="sw-inicio" type="date" class="swal2-input"
                   style="width:100%;margin:0 0 4px" value="${inicioActual}">
            <p style="margin:0 0 14px;font-size:.75rem;color:#6b7280">${this.translate.instant('empresas.consolaPlataforma.desdeCuandoSeCuentan')}</p>

            <label style="display:block;font-weight:600;margin-bottom:4px">${this.translate.instant('empresas.consolaPlataforma.proximoCobro')}</label>
            <input id="sw-fecha" type="date" class="swal2-input"
                   style="width:100%;margin:0 0 4px" value="${fechaActual}">
            <p style="margin:0 0 14px;font-size:.75rem;color:#6b7280">${this.translate.instant('empresas.consolaPlataforma.elDiaEnQueSeCobra')}</p>

            <!-- Cortesía. Va ACÁ, junto al resto del acuerdo comercial, y no en
                 el selector de plan: son dos preguntas distintas —qué puede
                 hacer el cliente y qué se le cobra— y juntarlas obligaría a
                 bajar a freemium a una demo para no cobrarle, quitándole
                 justamente las funciones que tiene que poder mostrar. -->
            <label style="display:flex;gap:8px;align-items:flex-start;font-weight:600;margin-bottom:4px">
              <input id="sw-cortesia" type="checkbox" style="margin-top:3px"
                     ${empresa.cobroCortesia ? 'checked' : ''}>
              <span>${this.translate.instant('empresas.consolaPlataforma.noSeLeCobraCortesia')}</span>
            </label>
            <p style="margin:0 0 8px;font-size:.75rem;color:#6b7280">${this.translate.instant('empresas.consolaPlataforma.paraLasEmpresasDeKatuq')}</p>
            <input id="sw-motivo-cortesia" type="text" class="swal2-input"
                   style="width:100%;margin:0" placeholder="${this.translate.instant('empresas.consolaPlataforma.porQueNoSeLeCobra')}"
                   value="${(empresa.motivoCortesia || '').replace(/"/g, '&quot;')}">
          </div>
        </div>`,
      didOpen: () => {
        // Los campos de cobro no tienen sentido en freemium: a nadie se le pacta
        // un escalón que no se le va a cobrar.
        const plan = document.getElementById('sw-plan') as HTMLSelectElement;
        const pago = document.getElementById('sw-pago') as HTMLElement;
        const sincronizar = () => (pago.style.display = plan.value === 'premium' ? '' : 'none');
        plan.addEventListener('change', sincronizar);
        sincronizar();
      },
      preConfirm: () => ({
        plan: (document.getElementById('sw-plan') as HTMLSelectElement).value as 'premium' | 'freemium',
        tierContratado: (document.getElementById('sw-tier') as HTMLSelectElement).value,
        billingPeriod: (document.getElementById('sw-periodo') as HTMLSelectElement).value as
          | 'monthly'
          | 'yearly',
        nextBillingDate: (document.getElementById('sw-fecha') as HTMLInputElement).value,
        billingPeriodStart: (document.getElementById('sw-inicio') as HTMLInputElement).value,
        cobroCortesia: (document.getElementById('sw-cortesia') as HTMLInputElement).checked,
        motivoCortesia: (document.getElementById('sw-motivo-cortesia') as HTMLInputElement).value.trim(),
      }),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('comun.guardar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#0F9D58',
      reverseButtons: true,
      focusConfirm: false,
    });

    if (!resultado.isConfirmed || !resultado.value) return;

    const v = resultado.value;
    if (v.plan === 'premium' && v.billingPeriod === 'yearly' && v.nextBillingDate) {
      const dias = (new Date(v.nextBillingDate).getTime() - Date.now()) / MS_DIA;
      if (dias < 180) {
        const sigue = await Swal.fire({
          title: this.translate.instant('empresas.consolaPlataforma.revisaLaFecha'),
          html: this.translate.instant('empresas.consolaPlataforma.marcasteAnual', {dias: Math.round(dias)}),
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: this.translate.instant('empresas.consolaPlataforma.guardarAsi'),
          cancelButtonText: this.translate.instant('empresas.consolaPlataforma.volverACorregir'),
          confirmButtonColor: '#d9534f',
          reverseButtons: true,
        });
        if (!sigue.isConfirmed) return this.abrirEditorDePlan(empresa, evento);
      }
    }

    const nuevo = resultado.value.plan;
    // Bajar a gratis borra el acuerdo: no se manda nada que el backend tenga que
    // ignorar, y él ya se encarga de limpiar el pacto viejo.
    const acuerdo =
      nuevo === 'premium'
        ? {
            tierContratado: resultado.value.tierContratado,
            billingPeriod: resultado.value.billingPeriod,
            // Vacío = no la toques. El backend distingue "no vino el campo" de
            // "vino con valor", así que no hay forma de borrarla sin querer.
            nextBillingDate: resultado.value.nextBillingDate || undefined,
            // Acá SÍ viaja el vacío: vaciar el campo significa "vuelve a
            // calcularlo el sistema", que es una edición distinta de "no lo
            // toques". El backend distingue las dos.
            billingPeriodStart: resultado.value.billingPeriodStart,
            cobroCortesia: resultado.value.cobroCortesia,
            motivoCortesia: resultado.value.motivoCortesia || undefined,
          }
        : undefined;

    this.cambiandoPlan.add(empresa._docId);

    this.subscriptionService
      .adminUpgradePlan(nombre, nuevo, acuerdo)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.cambiandoPlan.delete(empresa._docId))
      )
      .subscribe({
        next: () => {
          empresa.plan = nuevo;
          empresa.tierContratado =
            nuevo === 'premium' && acuerdo && acuerdo.tierContratado !== 'auto'
              ? acuerdo.tierContratado
              : null;
          empresa.billingPeriod = nuevo === 'premium' && acuerdo ? acuerdo.billingPeriod : null;
          empresa.cobroCortesia = nuevo === 'premium' && !!acuerdo?.cobroCortesia;
          empresa.motivoCortesia = empresa.cobroCortesia
            ? acuerdo?.motivoCortesia || 'Empresa de Katuq / demo'
            : null;
          this.recalcularTotalesLocales();
          this.aplicarFiltros();
          // El escalón, el monto y la FECHA DE COBRO los resuelve el BACKEND:
          // repetir esa cuenta acá sería una segunda tabla de precios. Antes se
          // esperaba a que alguien recargara la página, y la fila seguía diciendo
          // "cobra 30 de sept" con el corte ya corregido (ALMACEN BOMBAS). Se
          // vuelven a pedir ya, y Cobros del mes se suelta para que se recargue
          // al abrirla (el backend ya borró su caché al guardar).
          this.cobros = null;
          if (this.vista === 'cobros') this.cargarCobros();
          this.cargar();
          this.notificationService.success(
            this.translate.instant('empresas.crearEmpresa.listo'),
            this.translate.instant('empresas.consolaPlataforma.quedoEnPlan', {nombre, plan: nuevo.toUpperCase()})
          );
        },
        error: (err) =>
          this.notificationService.error(
            this.translate.instant('comun.error'),
            err?.error?.message || this.translate.instant('empresas.consolaPlataforma.noSePudoActualizarPlan')
          ),
      });
  }

  /** Crear empresa: reutiliza el formulario existente, no se reimplementa. */
  crearEmpresa(): void {
    // Ya no hay que limpiar ningún borrador: el formulario sabe que está creando
    // porque la RUTA se lo dice, no porque el almacén del navegador esté vacío.
    this.router.navigateByUrl('empresas/crearEmpresa');
  }

  /**
   * Abre la ficha de la empresa: solo navega a `empresas/editar/:docId`.
   *
   * El formulario pide él mismo el documento COMPLETO al backend. Antes esa
   * carga se hacía acá y se dejaba la empresa en IndexedDB para que el
   * formulario la recogiera: si esa escritura fallaba, el botón quedaba mudo, y
   * la otra lista (la del comercio) hacía lo mismo pero pasando la FILA de la
   * tabla, que no trae `sedes` ni `contactos` y los borraba al guardar. Con la
   * empresa identificada en la URL, las dos listas hacen lo mismo y no hay dos
   * maneras de abrir la ficha.
   */
  editarEmpresa(empresa: EmpresaPanorama, evento: Event): void {
    evento.stopPropagation();
    this.router.navigate(['empresas', 'editar', empresa._docId]);
  }

  /**
   * Los totales se recalculan localmente tras una acción para que la franja
   * superior no quede mintiendo hasta el próximo refresco. Solo los que dependen
   * de campos que acabamos de cambiar: los de movimiento vienen del backend.
   */
  private recalcularTotalesLocales(): void {
    if (!this.totales) return;
    const lista = this.empresas.filter((e) => !e.metricsExcluded); // el mismo universo del backend
    this.totales = {
      ...this.totales,
      activas: lista.filter((e) => e.activo).length,
      inactivas: lista.filter((e) => !e.activo).length,
      premium: lista.filter((e) => e.plan === 'premium').length,
      freemium: lista.filter((e) => e.plan !== 'premium').length,
      empresasSinMovimiento: lista.filter((e) => this.sinMovimiento(e)).length,
      empresasEnRiesgo: lista.filter(
        (e) => this.sinMovimiento(e) || this.sinEntrar(e)
      ).length,
      empresasSinTarjeta: lista.filter((e) => e.modoCobro === 'manual').length,
      empresasConTarjeta: lista.filter((e) => e.modoCobro === 'automatico').length,
      // El ingreso NO se recalcula acá: subir una empresa a plan pago le cambia
      // el escalón, y ese lo deduce el backend de sus ventas. Inventarlo en el
      // front sería una segunda copia de la tabla de precios, que es justo lo
      // que `planPricing` existe para evitar. Se corrige en el próximo refresco.
    };
  }

  // ── Estado derivado de una empresa ────────────────────────────────────────

  /**
   * EL estado de una empresa, en una sola palabra.
   *
   * Una empresa puede estar bloqueada, con el plan vencido y sin vender al
   * mismo tiempo. Mostrar las tres etiquetas volvería la columna ilegible y
   * mostrar una al azar sería peor, así que hay un ORDEN DE PRIORIDAD fijo y
   * gana la más grave. El globo cuenta el detalle completo.
   *
   * El orden responde a "¿qué hago con este cliente hoy?":
   * 1. **Bloqueada** — no puede entrar. Nada más importa hasta resolver eso.
   * 2. **Plan vencido** — dinero que ya se debía cobrar.
   * 3. **En riesgo** — se está yendo; es lo único que se puede prevenir.
   * 4. **Vence pronto** — rutina de la semana.
   * 5. **Al día / Activa** — no hay nada que hacer.
   */
  estadoEmpresa(empresa: EmpresaPanorama): {
    clave: string;
    etiqueta: string;
    titulo: string;
  } {
    if (!empresa.activo) {
      const b = empresa.bloqueo;
      return {
        clave: 'bloqueada',
        etiqueta: this.translate.instant('empresas.consolaPlataforma.saludBloqueada'),
        titulo: b?.motivo
          ? `Bloqueada el ${this.fechaCorta(b.fecha)} por ${b.por || 'alguien'}: ${b.motivo}`
          : 'Desactivada: sus usuarios no pueden entrar a Katuq. Sin motivo registrado.',
      };
    }

    if (this.planVencido(empresa)) {
      return {
        clave: 'vencida',
        etiqueta: this.translate.instant('empresas.consolaPlataforma.saludPlanVencido'),
        titulo: `Se le venció el ${this.fechaCorta(empresa.renovacion?.fecha)} y sigue usando Katuq: hay un cobro pendiente.`,
      };
    }

    const noVende = this.sinMovimiento(empresa);
    const noEntra = this.sinEntrar(empresa);
    if (noVende || noEntra) {
      const razones = [];
      if (noVende) razones.push(`no vende hace ${this.ventanaDias} días`);
      if (noEntra) razones.push('nadie inicia sesión hace más de 30 días');
      return {
        clave: 'riesgo',
        etiqueta: this.translate.instant('empresas.consolaPlataforma.saludEnRiesgo'),
        titulo: `Se está enfriando: ${razones.join(' y ')}.`,
      };
    }

    if (this.planPorVencer(empresa)) {
      return {
        clave: 'porvencer',
        etiqueta: this.translate.instant('empresas.consolaPlataforma.saludVencePronto'),
        titulo: `Renueva el ${this.fechaCorta(empresa.renovacion?.fecha)}, esta semana.`,
      };
    }

    // Freemium "al día" se leería como que está pagando puntual. No paga nada.
    if (!empresa.escalon?.aplica) {
      return {
        clave: 'activa',
        etiqueta: this.translate.instant('empresas.consolaPlataforma.saludActiva'),
        titulo: 'Operando con el plan gratis. No tiene ningún cobro pendiente porque no se le cobra.',
      };
    }

    return {
      clave: 'aldia',
      etiqueta: this.translate.instant('empresas.consolaPlataforma.saludAlDia'),
      titulo: 'Operando, vendiendo y con el plan vigente.',
    };
  }

  /** Empresa activa que no ha vendido nada en la ventana. */
  sinMovimiento(empresa: EmpresaPanorama): boolean {
    if (!empresa.activo) return false;
    const pedidos = empresa.metricas?.pedidos30d;
    if (typeof pedidos === 'number') return pedidos === 0;
    const ultimo = this.aMs(empresa.metricas?.ultimoPedido);
    if (!ultimo) return true;
    return Date.now() - ultimo > DIAS_SIN_MOVIMIENTO * MS_DIA;
  }

  /**
   * Abre o cierra el desglose por proveedor.
   *
   * La tarjeta de integraciones NO ordena la lista como las de pedidos o
   * ticket: la pregunta que lleva detrás no es "¿qué empresa tiene más?" sino
   * "¿cuáles integraciones se usan?", y eso no se responde reordenando
   * empresas. Ordenar por integraciones sigue disponible en el desplegable.
   */
  alternarPanelIntegraciones(): void {
    this.panelIntegraciones = !this.panelIntegraciones;
  }

  /** Etiqueta legible de la categoría de un proveedor. */
  etiquetaCategoria(categoria: string): string {
    switch (categoria) {
      case 'ecommerce': return 'E-commerce';
      case 'pagos': return this.translate.instant('empresas.consolaPlataforma.categoriaPagos');
      case 'logistica': return this.translate.instant('empresas.consolaPlataforma.categoriaLogistica');
      case 'contabilidad': return this.translate.instant('empresas.consolaPlataforma.categoriaContabilidad');
      default: return this.translate.instant('empresas.consolaPlataforma.categoriaOtras');
    }
  }

  /**
   * Empresa activa sin ninguna integración CONECTADA.
   *
   * Con el censo caído (`integraciones === null`) devuelve `false`: no saber si
   * tiene integraciones no es lo mismo que saber que no tiene, y acusarla acá
   * la metería en una lista de "hay que llamarla" sin fundamento.
   */
  /**
   * ¿Se registró en los últimos 30 días? Una empresa sin fecha de alta NO
   * cuenta como nueva: no saber cuándo llegó no es saber que llegó hace poco.
   */
  esNueva(empresa: EmpresaPanorama): boolean {
    const creada = this.aMs(empresa.creadaEn);
    if (!creada) return false;
    return Date.now() - creada <= this.diasEmpresaNueva * 86400000;
  }

  sinIntegrar(empresa: EmpresaPanorama): boolean {
    if (!empresa.activo) return false;
    if (!empresa.integraciones) return false;
    return empresa.integraciones.activas === 0;
  }

  /**
   * Las integraciones que se muestran en la fila y en la ficha.
   *
   * Devuelve `null` cuando no hay censo, para que la plantilla dibuje "—" en
   * vez de un 0. La lista ya viene ordenada del backend (activas primero).
   */
  integracionesDe(empresa: EmpresaPanorama): IntegracionesEmpresa | null {
    return empresa.integraciones || null;
  }

  /**
   * Texto del tooltip de la columna: los nombres, sin obligar a abrir la ficha.
   */
  tituloIntegraciones(empresa: EmpresaPanorama): string {
    const integraciones = empresa.integraciones;
    if (!integraciones) return this.translate.instant('empresas.consolaPlataforma.noSePudoLeerCensoIntegraciones');
    if (!integraciones.proveedores.length) return this.translate.instant('empresas.consolaPlataforma.sinIntegracionesConfiguradas');

    const activas = integraciones.proveedores.filter((p) => p.activa).map((p) => p.nombre);
    const apagadas = integraciones.proveedores.filter((p) => !p.activa).map((p) => p.nombre);

    const partes: string[] = [];
    if (activas.length) partes.push(`Conectadas: ${activas.join(', ')}`);
    if (apagadas.length) partes.push(`Desconectadas: ${apagadas.join(', ')}`);
    return partes.join(' · ');
  }

  /**
   * ¿Esta empresa ya no puede conectar más integraciones con el plan que tiene?
   *
   * El límite freemium es 1 (`config/subscriptionLimits` en el backend) y los
   * planes pagos son ilimitados. Se repite acá porque es solo un distintivo
   * visual; el candado que de verdad bloquea vive en el backend, en
   * `integrationConfigService.saveConfig`.
   */
  enLimiteIntegraciones(empresa: EmpresaPanorama): boolean {
    if (!empresa.activo || empresa.plan === 'premium') return false;
    return (empresa.integraciones?.activas || 0) >= LIMITE_INTEGRACIONES_FREEMIUM;
  }

  /** Expiración del plan: `nextBillingDate`, o inicio + 1 mes. */
  expiracion(empresa: EmpresaPanorama): number | null {
    const siguiente = this.aMs(empresa.nextBillingDate);
    if (siguiente) return siguiente;

    const inicio = this.aMs(empresa.subscriptionStartDate);
    if (!inicio) return null;

    const d = new Date(inicio);
    d.setMonth(d.getMonth() + 1);
    return d.getTime();
  }

  // La cortesía no se cobra: no vence ni está por vencer, igual que en el total del backend (ticket 1752).
  planVencido(empresa: EmpresaPanorama): boolean {
    if (empresa.plan !== 'premium' || this.esCortesia(empresa)) return false;
    const exp = this.expiracion(empresa);
    return exp !== null && exp < Date.now();
  }

  planPorVencer(empresa: EmpresaPanorama): boolean {
    if (empresa.plan !== 'premium' || this.esCortesia(empresa)) return false;
    const exp = this.expiracion(empresa);
    if (exp === null) return false;
    return exp >= Date.now() && exp <= Date.now() + DIAS_POR_VENCER * MS_DIA;
  }

  /**
   * Días desde el último inicio de sesión de la empresa. `null` si nadie ha
   * entrado nunca — que NO es lo mismo que cero días.
   */
  /**
   * Empresa activa donde nadie entra hace más de 30 días. Solo con dato
   * conocido: "no sabemos cuándo entró" no es lo mismo que "está abandonada".
   * Espeja `sinEntrar` del backend para que la tarjeta y el filtro cuenten igual.
   */
  sinEntrar(empresa: EmpresaPanorama): boolean {
    if (!empresa.activo) return false;
    const dias = this.diasDesdeUltimoIngreso(empresa);
    return dias !== null && dias > 30;
  }

  /**
   * Texto del globo del chip de plan: qué pasa si lo tocas Y cuándo renueva.
   * Antes solo decía "Subir/Bajar", que era la acción pero no el estado.
   */
  tituloPlan(empresa: EmpresaPanorama): string {
    const accion = empresa.plan === 'premium' ? 'Bajar a Freemium' : 'Subir a Premium';
    const r = empresa.renovacion;

    if (!r || !r.aplica) return `${accion} · Freemium no vence`;
    if (!r.fecha) return `${accion} · sin fecha de renovación`;

    const cuando = new Date(r.fecha).toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const estado = r.estado === 'vencido' ? 'venció' : 'renueva';
    const periodo = r.periodo ? ` (cobro ${r.periodo})` : '';
    return `${accion} · ${estado} el ${cuando}${periodo}`;
  }

  /**
   * Cuánto lleva en Katuq la empresa promedio, EN PALABRAS.
   *
   * Nada de "5 m": abreviado no se entiende si son meses o minutos. El rótulo
   * de la tarjeta dice de qué se trata y el pie sobre cuántas empresas se
   * promedió, porque 3 no tienen fecha de alta.
   */
  antiguedadMedia(): string {
    const dias = this.totales?.antiguedadMediaDias;
    if (dias === null || dias === undefined) return '—';

    if (dias < 31) return dias === 1 ? '1 día' : `${dias} días`;

    const meses = Math.round(dias / 30.44);
    if (meses < 12) return meses === 1 ? '1 mes' : `${meses} meses`;

    const anios = Math.floor(meses / 12);
    const resto = meses % 12;
    const parteAnios = anios === 1 ? '1 año' : `${anios} años`;
    if (resto === 0) return parteAnios;
    return `${parteAnios} ${resto === 1 ? '1 mes' : resto + ' meses'}`;
  }

  diasDesdeUltimoIngreso(empresa: EmpresaPanorama): number | null {
    const ultimo = this.aMs(empresa.ultimoIngreso);
    if (!ultimo) return null;
    return Math.floor((Date.now() - ultimo) / 86400000);
  }

  /**
   * Antigüedad en Katuq, en palabras: "1 año 3 meses", "8 meses", "12 días".
   * Vacío si no se sabe cuándo se creó (3 empresas no tienen ninguna fecha).
   */
  antiguedadEmpresa(empresa: EmpresaPanorama): string {
    const creada = this.aMs(empresa.creadaEn);
    if (!creada) return '';

    const meses = Math.floor((Date.now() - creada) / (30.44 * 86400000));
    if (meses < 1) {
      const dias = Math.max(0, Math.floor((Date.now() - creada) / 86400000));
      return dias === 1 ? '1 día' : `${dias} días`;
    }
    if (meses < 12) return meses === 1 ? '1 mes' : `${meses} meses`;

    const anios = Math.floor(meses / 12);
    const resto = meses % 12;
    const parteAnios = anios === 1 ? '1 año' : `${anios} años`;
    if (resto === 0) return parteAnios;
    return `${parteAnios} ${resto === 1 ? '1 mes' : resto + ' meses'}`;
  }

  /**
   * "hoy", "ayer", "hace 12 días". Acompaña a la fecha, no la reemplaza.
   *
   * El conteo suelto se quedaba corto en los dos extremos: "hace 0 días" no
   * distingue esta mañana de anoche, y "hace 412 días" no le dice nada a nadie
   * hasta que lo convierte a fecha mentalmente.
   */
  haceDias(dias: number | null): string {
    if (dias === null || dias === undefined) return '';
    if (dias <= 0) return 'hoy';
    if (dias === 1) return 'ayer';
    return `hace ${dias} días`;
  }

  diasDesdeUltimoPedido(empresa: EmpresaPanorama): number | null {
    const ultimo = this.aMs(empresa.metricas?.ultimoPedido);
    if (!ultimo) return null;
    return Math.floor((Date.now() - ultimo) / MS_DIA);
  }

  // ── Presentación ──────────────────────────────────────────────────────────

  /**
   * Un número que no se pudo calcular se muestra como "—", nunca como 0.
   * Un 0 falso parece una respuesta y no lo es.
   */
  num(valor: number | null | undefined): string {
    if (valor === null || valor === undefined) return '—';
    return valor.toLocaleString('es-CO');
  }

  /**
   * Pesos abreviados para una columna angosta: "$160,6 M", "$345 mil".
   * El valor exacto va en el globo con `dinero()`.
   */
  dineroCorto(valor: number | null | undefined): string {
    if (valor === null || valor === undefined) return '—';
    const abs = Math.abs(valor);
    const fmt = (v: number, dec: number) =>
      v.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: dec });
    if (abs >= 1e9) return '$' + fmt(valor / 1e9, 2) + ' mil M';
    if (abs >= 1e6) return '$' + fmt(valor / 1e6, 1) + ' M';
    if (abs >= 1e3) return '$' + fmt(valor / 1e3, 0) + ' mil';
    return '$' + fmt(valor, 0);
  }

  dinero(valor: number | null | undefined): string {
    if (valor === null || valor === undefined) return '—';
    return valor.toLocaleString('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    });
  }

  /**
   * Los precios de Katuq son contractuales en DÓLARES (`BILLING_TIERS`), y el
   * monto en pesos depende de la TRM del día del cobro. Mostrar un valor en COP
   * acá obligaría a pedir la TRM en cada carga de la pantalla para acabar
   * enseñando un número que el día del cobro va a ser otro.
   */
  dineroUSD(valor: number | null | undefined): string {
    if (valor === null || valor === undefined) return '—';
    return 'US$' + valor.toLocaleString('es-CO', { maximumFractionDigits: 0 });
  }

  /**
   * El escalón de precio de una empresa, listo para pintar.
   *
   * Los tres casos son distintos a propósito y ninguno puede caer en el otro:
   * freemium no se cobra, Cumbre se negocia, y "sin dato" es no haber podido
   * medir las ventas — que NO es lo mismo que vender poco.
   */
  /**
   * ¿Es una empresa de cortesía? Premium con acceso a todo y sin cobro: las de
   * Katuq y las demo. Se pregunta por el MODO DE COBRO, que lo resuelve el
   * backend, y no por el plan: siguen siendo premium.
   */
  esCortesia(empresa: EmpresaPanorama): boolean {
    return empresa.modoCobro === 'cortesia' || empresa.cobroCortesia === true;
  }

  /**
   * El desglose del precio anual: el mensual del escalón y el descuento.
   * El porcentaje se deduce de los dos precios que manda el backend en vez de
   * repetir el 20% acá: si algún día cambia, la pantalla no queda mintiendo.
   */
  desgloseAnual(empresa: EmpresaPanorama): { mensual: number; descuento: number } | null {
    const e = empresa.escalon;
    if (!e?.conocido || e.aMedida || e.periodo !== 'anual' || this.esCortesia(empresa)) return null;
    const mensual = Number(e.precioUSD) || 0;
    const anual = Number(e.precioPeriodoUSD) || 0;
    if (!mensual || !anual) return null;
    const descuento = Math.round((1 - anual / (mensual * 12)) * 100);
    return { mensual, descuento: Math.max(0, descuento) };
  }

  escalonTexto(empresa: EmpresaPanorama): string {
    const e = empresa.escalon;

    // Cortesía primero: sin esto caía en la rama de freemium y la ficha decía
    // "sin cobro · 15 pedidos al mes" de una empresa PREMIUM sin ningún tope.
    // Lo cierto es que no se le cobra, no que esté limitada.
    if (this.esCortesia(empresa)) {
      return empresa.motivoCortesia
        ? `cortesía · ${empresa.motivoCortesia.toLowerCase()}`
        : 'cortesía · no se le cobra';
    }

    // El renglón de arriba ya dice FREEMIUM: repetirlo acá gastaría la línea en
    // no decir nada. Lo que falta saber de un freemium es que no se le cobra.
    if (!e || !e.aplica) return 'sin cobro · 15 pedidos al mes';
    if (e.aMedida) return `${e.nombre} · a medida`;
    if (!e.conocido) return 'escalón sin calcular · —';

    // En anual, el número que importa es lo que se le factura DE UNA. Mostrar
    // solo el mensual haría esperar un cobro doce veces más chico del que sale.
    if (e.periodo === 'anual') {
      return `${e.nombre} · ${this.dineroUSD(e.precioPeriodoUSD)} al año`;
    }
    return `${e.nombre} · ${this.dineroUSD(e.precioUSD)} al mes`;
  }

  /** ¿El escalón lo decidió un acuerdo y no las ventas? */
  escalonPactado(empresa: EmpresaPanorama): boolean {
    return empresa.escalon?.pactado === true;
  }

  /** Por qué dice ese escalón. Va en el globo, no en la tarjeta. */
  escalonTitulo(empresa: EmpresaPanorama): string {
    const e = empresa.escalon;

    if (this.esCortesia(empresa)) {
      return (
        `CORTESÍA${empresa.motivoCortesia ? ': ' + empresa.motivoCortesia : ''}. ` +
        'Tiene premium y acceso a todo, y no se le factura ni mensual ni anualmente. ' +
        'No aparece en Cobros del mes ni suma en el ingreso estimado. ' +
        'Se quita desde el editor de plan, destildando "No se le cobra (cortesía)".'
      );
    }

    if (!e || !e.aplica) {
      return 'Plan gratis: 15 pedidos al mes, 1 bodega, 5 usuarios y 1 integración. No se le cobra.';
    }
    if (!e.conocido) {
      return 'Paga, pero no se pudieron medir sus ventas del período: sin ellas no se puede saber el escalón.';
    }

    const periodo =
      e.periodo === 'anual'
        ? ` Paga ANUAL: se le factura ${this.dineroUSD(e.precioPeriodoUSD)} de una vez (12 meses con 20% de descuento), que equivale a ${this.dineroUSD(e.precioMensualEquivalenteUSD)} al mes.`
        : '';

    // Un acuerdo cerrado y una estimación no se pueden contar igual: el primero
    // es un compromiso y el segundo puede cambiar el mes que viene.
    if (e.pactado) {
      return (
        `PACTADO con el cliente en ${e.nombre} (${this.dineroUSD(e.precioUSD)} al mes de lista). ` +
        `No depende de sus ventas: se le cobra esto venda lo que venda.${periodo}`
      );
    }

    const ventas = this.dinero(e.ventasBase);
    if (e.aMedida) {
      return `Vendió ${ventas} en ${this.ventanaDias} días, por encima del último escalón: el precio se negocia.`;
    }
    return (
      `Estimado: vendió ${ventas} en ${this.ventanaDias} días y eso cae en el escalón ${e.nombre} ` +
      `(${this.dineroUSD(e.precioUSD)} al mes). El cobro real usa su propio período y excluye los ` +
      `pedidos cancelados, así que el monto puede variar un poco.${periodo}`
    );
  }

  /**
   * Fecha corta de verdad ("1 oct"), para la columna del plan: el chip mide
   * 104 px y "1 oct 2026" lo desborda. El año va en el globo y en la ficha,
   * donde sí hay espacio.
   */
  /** El mes elegido de UNA empresa. */
  mesDe(empresa: EmpresaPanorama): ResumenMes | null | undefined {
    return empresa.metricas?.[this.mesTabla];
  }

  /** El mes elegido, sumado para toda la plataforma. */
  mesTotales(): ResumenMes | null | undefined {
    return this.totales?.[this.mesTabla];
  }

  /** El globo de los encabezados: qué mes y con qué regla se cuenta. */
  tituloMes(que: string): string {
    const mes = this.mesTotales();
    return `${que} de ${this.nombreMes(mes)} (${this.rangoMes(mes)}), por fecha de entrega y sin cancelados ni rechazados. El mes se cambia en el selector "Mes".`;
  }

  nombreMesMayus(mes: ResumenMes | null | undefined): string {
    const nombre = this.nombreMes(mes);
    return nombre.charAt(0).toUpperCase() + nombre.slice(1);
  }

  /** "octubre", o "—" si el backend todavía no manda los meses (sin desplegar). */
  nombreMes(mes: ResumenMes | null | undefined): string {
    return mes?.mes || '—';
  }

  /** "01 a hoy" para el mes en curso; "01 al 30" para uno cerrado. */
  rangoMes(mes: ResumenMes | null | undefined): string {
    if (!mes) return '';
    if (!mes.completo) return '01 a hoy';
    // El último día en hora de Colombia: el cierre es la medianoche del 1 del
    // mes siguiente, así que se le resta un instante y se lee en Bogotá.
    const ultimo = new Date(new Date(mes.hasta).getTime() - 1).toLocaleDateString('es-CO', {
      day: '2-digit',
      timeZone: 'America/Bogota',
    });
    return '01 al ' + ultimo;
  }

  fechaDiaMes(valor: any): string {
    const ms = this.aMs(valor);
    if (!ms) return '—';
    return new Date(ms).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }

  /**
   * El globo de la fecha de cobro: la fecha completa, cuánto falta y si es
   * estimada. Una fecha estimada no puede leerse como un cobro confirmado.
   */
  /** Etiqueta corta del periodo, para la lista. '' cuando es mensual. */
  etiquetaPeriodoPlan(empresa: EmpresaPanorama): string {
    return empresa.escalon?.periodo === 'anual' ? 'anual' : '';
  }

  tituloRenovacion(empresa: EmpresaPanorama): string {
    const r = empresa.renovacion;
    if (this.esCortesia(empresa)) return 'De cortesía: no vence y no se le cobra.';
    if (!r || !r.aplica) return 'El plan gratis no vence.';
    if (!r.fecha) {
      return 'Paga, pero no tiene fecha de renovación registrada por el sistema de facturación.';
    }

    const cuando = this.fechaCorta(r.fecha);
    const periodo = r.periodo ? `, cobro ${r.periodo}` : '';
    const origen = r.estimada
      ? ' Es una fecha ESTIMADA desde el inicio de la suscripción, no la confirmó el sistema de facturación.'
      : '';

    if (r.estado === 'vencido') {
      return `Se le venció el ${cuando}${periodo}.${origen}`;
    }
    return `Próximo cobro el ${cuando} (en ${r.diasRestantes} días)${periodo}.${origen}`;
  }

  // Uno solo: fechaCorta se llama desde la plantilla, por fila.
  private readonly formatoFechaCorta = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

  fechaCorta(valor: any): string {
    const ms = this.aMs(valor);
    if (!ms) return '—';
    const fecha = new Date(ms);
    // Un número fuera de rango haría lanzar a formatToParts y rompería el render de toda la consola.
    if (isNaN(fecha.getTime())) return '—';
    // "8 oct 2026": sin los "de" de la fecha larga, cabe en la columna sin partirse en dos renglones.
    return this.formatoFechaCorta
      .formatToParts(fecha)
      .filter((p) => p.type !== 'literal')
      .map((p) => p.value.replace(/\.$/, ''))
      .join(' ');
  }

  /** "hace 3 minutos" para el sello de antigüedad de los datos. */
  antiguedad(ms: number | null): string {
    if (!ms) return '';
    const minutos = Math.floor((Date.now() - ms) / 60000);
    if (minutos < 1) return 'hace un momento';
    if (minutos < 60) return `hace ${minutos} min`;
    const horas = Math.floor(minutos / 60);
    if (horas < 24) return `hace ${horas} h`;
    return `hace ${Math.floor(horas / 24)} d`;
  }

  nitCompleto(empresa: EmpresaPanorama): string {
    if (!empresa.nit) return '—';
    return empresa.digitoVerificacion ? `${empresa.nit}-${empresa.digitoVerificacion}` : empresa.nit;
  }

  telefono(empresa: EmpresaPanorama): string {
    const t = empresa.cel || empresa.fijo;
    return t ? t.toString() : '—';
  }

  iniciales(nombre: string | null): string {
    if (!nombre) return '?';
    return nombre
      .split(' ')
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  }

  trackPorId(_i: number, empresa: EmpresaPanorama): string {
    return empresa._docId;
  }

  /** Normaliza ISO string, Date, número o Timestamp serializado a milisegundos. */
  private aMs(valor: any): number {
    if (!valor) return 0;
    if (typeof valor === 'number') return valor;
    if (typeof valor === 'string') {
      const t = Date.parse(valor);
      return isNaN(t) ? 0 : t;
    }
    if (valor instanceof Date) return valor.getTime();
    if (typeof valor._seconds === 'number') return valor._seconds * 1000;
    if (typeof valor.seconds === 'number') return valor.seconds * 1000;
    return 0;
  }
}
