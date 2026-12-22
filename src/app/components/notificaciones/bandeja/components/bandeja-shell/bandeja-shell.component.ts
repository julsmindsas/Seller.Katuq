import { AuditoriaExportacionesService } from 'src/app/shared/services/auditoria-exportaciones.service';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { ChatNotasComponent } from "../../../inbox-core/chat-notas/chat-notas.component";
import { ChatAyudaComponent } from "../../../inbox-core/chat-ayuda/chat-ayuda.component";
import { ChatCierreComponent } from "../../../inbox-core/chat-cierre/chat-cierre.component";
import { ChatEtiquetasComponent } from "../../../inbox-core/chat-etiquetas/chat-etiquetas.component";
import { ChatGestionComponent } from "../../../inbox-core/chat-gestion/chat-gestion.component";
import { GestionService, PrioridadChat, ResumenDia } from "../../../../../shared/services/messaging/gestion.service";
import { ClientConfigService } from "../../../../ventas/clientes/services/client-config.service";
import { ChatInsercionService } from "../../../inbox-core/chat-insercion.service";
import { WhatsappInboxService } from "../../../whatsapp-inbox/whatsapp-inbox.service";
import { BandejaRelacionadosComponent } from "../bandeja-relacionados/bandeja-relacionados.component";
import { TranslateService } from "@ngx-translate/core";
import { Subject, Subscription, asyncScheduler, interval, of } from "rxjs";
import { debounceTime, distinctUntilChanged, map, switchMap, takeUntil, throttleTime } from "rxjs/operators";

import { CompanyFeaturesService } from "../../../../../shared/services/company-features.service";
import { LoaderService } from "../../../../../shared/services/loader.service";
import { AtencionService } from "../../../../../shared/services/messaging/atencion.service";
import { EstadoPropio, ItemRelacionado } from "../../../../../shared/services/messaging/messaging.models";
import { nombreDeEstado } from "./estados-asesor.util";
import { MessagingLinesService } from "../../../../../shared/services/messaging/messaging-lines.service";
import {
  BandejaEnVivoService,
  ChatAbiertoEnVivo,
  EstadoEnVivo,
  EventoChatEnVivo,
  SONDEO_RESPALDO_MS,
  eventoEsDelChat,
  eventoTocaMensajes,
} from "../../../../../shared/services/messaging/bandeja-en-vivo.service";
import {
  AccionHilo,
  AjustesAtencion,
  AsesorMarcado,
  AsesoresAtencion,
  CatalogosAtencion,
  ColaAtencion,
  ColaBasica,
  DuenoChat,
  CupoAyuda,
  EstadoAsesor,
  EtiquetaChat,
  FiltrosInformeAtencion,
  HiloAtencion,
  InformeAtencion,
  LineaDeCola,
  MessagingLine,
  MiembroAtencion,
  MiembroEquipo,
  NotaChat,
  RespuestaRapida,
  ResumenAtencion,
  ResultadoUsoSugerencia,
  TextoSugerido,
} from "../../../../../shared/services/messaging/messaging.models";
import { ResultadoUso } from "../../../inbox-core/chat-ayuda/chat-ayuda.component";
import { NavService } from "../../../../../shared/services/nav.service";
import { esFamiliaAdministrador } from "../../../../../shared/utils/roles";
import { MetaInboxService } from "../../../meta-inbox/meta-inbox.service";
import { MetaConexiones, MetaHilo } from "../../../meta-inbox/models/meta-thread.model";
import { WhatsappThread } from "../../../whatsapp-inbox/models/whatsapp-thread.model";
import { BandejaService } from "../../bandeja.service";
import { CANAL_BANDEJA_LABEL, CANALES_BANDEJA } from "../../bandeja.canales";
import { RUTA_DE_VISTA, VISTA_DE_SEGMENTO, VistaBandejaRuta } from "../../../../../shared/routes/comunicaciones.rutas";
import {
  CanalBandeja,
  CargaBandeja,
  ConversacionResumen,
} from "../../bandeja.models";
import { claveRelacionado, desdeHiloDelInforme, desdeRelacionado, mezclar, ventanaCerrada } from "../../bandeja.util";
import { normalizarCola } from "../../bandeja.colas";
import { construirCsv } from "../bandeja-informes/bandeja-informes.util";
import { ChatDelInforme } from "../bandeja-informes/bandeja-informes.component";
import { FiltroListaGuardado } from "../bandeja-lista/bandeja-lista.component";
import { guardarUltimoMotivo, guardarVuelta, leerUltimoMotivo, leerVuelta } from "./bandeja-recuerdo";

/**
 * Vistas de la bandeja: la lista de chats o, para quien coordina, Supervisión («equipo») e Informes (D-729) y,
 * en Integraciones › Canales de atención, la configuración de la atención («ajustes»). Ticket 1660: cada una
 * tiene su dirección (`comunicaciones.rutas.ts`); las pestañas navegan y la pantalla se reusa.
 */
export type VistaBandeja = VistaBandejaRuta;

/** Orden de las pestañas (las flechas del teclado se mueven en este orden). */
const PESTANAS: VistaBandeja[] = ["chats", "equipo", "informes"];

/** Cada cuánto se vuelve a leer la lista: el mismo intervalo de la lista del buzón de WhatsApp. */
const REFRESCO_MS = 5000;

/**
 * Con el canal en vivo, la lista se confirma por HTTP como mucho cada 3 s por página de WhatsApp abierta: la
 * fila ya cambió en memoria al llegar el evento, y la lista comparte con el envío el cupo de consultas del
 * buzón de WhatsApp (90 por minuto por usuario).
 */
const CONFIRMA_EN_VIVO_MS = 3000;

/** El resumen de Equipo se pide solo con esa pestaña abierta, y con el refresco como mucho cada 30 s. */
const RESUMEN_MIN_MS = 30000;

/**
 * Ticket 1670: la cifra de «Sin responder» de la lista se le pide al servidor (las reglas de Equipo). La pide
 * cada asesor y lee los chats de la empresa, así que va con freno: con los cambios en vivo que la mueven, como
 * mucho cada 30 s; con el sondeo de respaldo (sin canal en vivo, o con chats del número compartido, que corre
 * cada 5 s), como mucho cada 60 s. Al entrar y al refrescar a mano se pide en el momento.
 */
const CUENTAS_MIN_MS = 30000;
const CUENTAS_SONDEO_MS = 60000;
/** Cambios en vivo que pueden mover «Sin responder»: un mensaje, un cambio de dueño o un cierre/reapertura. */
const MOTIVOS_CUENTA: ReadonlySet<string> = new Set(["entrante", "saliente", "dueno", "estado"]);

/** La búsqueda en el servidor espera a que la persona deje de escribir y pide al menos 3 caracteres. */
const BUSQUEDA_ESPERA_MS = 450;
const BUSQUEDA_MIN = 3;
/** Con una búsqueda activa, el refresco completo la repite en el servidor como mucho cada 30 s. */
const REPETIR_BUSQUEDA_MS = 30000;

/**
 * Bandeja única («Todos los mensajes»): una sola lista con los chats de WhatsApp, Instagram, Facebook y
 * TikTok, y a la derecha la misma conversación que abre cada buzón. Aquí no se envía nada: la respuesta
 * sale por el canal y el número de la conversación, desde el detalle de ese canal.
 *
 * Qué canales se consultan: los que el usuario tiene en su menú «Mensajes» (TikTok ya viene con su
 * bandera) y, en redes, los que están conectados. Un canal sin conectar no es error: no se pide.
 *
 * La pantalla muestra su propio «Cargando…» y refresca sola, así que suprime el overlay global de carga
 * mientras está montada (igual que los buzones de hoy).
 */
@Component({
  selector: "app-bandeja-shell",
  templateUrl: "./bandeja-shell.component.html",
  styleUrls: ["./bandeja-shell.component.scss"],
})
export class BandejaShellComponent implements OnInit, OnDestroy {
  /** Canales que el usuario puede ver y están conectados (los que se consultan). */
  canales: CanalBandeja[] = [];
  carga: CargaBandeja | null = null;
  cargando = true;
  cargandoMas = false;
  /** La conversación abierta. */
  seleccion: ConversacionResumen | null = null;

  /** Bandera `whatsappMultiNumero`: líneas, chip del número y selector. */
  readonly multiNumero: boolean;
  readonly esAdministrador: boolean;
  readonly miEmail: string;
  lineas: MessagingLine[] = [];
  equipo: MiembroEquipo[] = [];
  /**
   * Ticket 1671: el equipo para «Pasar», con el estado y los chats abiertos de cada uno cuando se conocen (quien
   * coordina). Campo estable: se arma al llegar el equipo o el resumen, no en cada revisión.
   */
  equipoPasar: MiembroEquipo[] = [];
  /** Cuándo se pidió el resumen para «Pasar» (como mucho cada 30 s). */
  private ultimoResumenPasar = 0;
  /** Ticket 1671: chat abierto con «Abrir chat» de Informes; la lista lo muestra de primero y resaltado. */
  fijadaInforme: ConversacionResumen | null = null;
  /** Ticket 1671: cupo del mes de la ayuda de Opttia; undefined = no se sabe. */
  cupoAyuda: CupoAyuda | undefined = undefined;
  /** Ticket 1303: minutos del objetivo de respuesta (de `/atencion/yo`); null = no se sabe (la lista no muestra la espera). */
  objetivoRespuesta: number | null = null;

  /** Ticket 1663: chats que Opttia atiende hoy (`phoneHash` de las sesiones del bot en estado «bot»; solo lectura). */
  sesionesBot: ReadonlySet<string> = new Set<string>();
  /** Ticket 1663: hilos que esta persona fijó arriba de su lista. */
  fijados: string[] = [];
  /** Ticket 1663: cifras de hoy de esta persona; null = no se sabe. */
  resumenDia: ResumenDia | null = null;
  /** Ticket 1664: etiquetas de contacto (catálogo de Clientes) y hilos de los clientes con la elegida. */
  etiquetasContactoCat: string[] = [];
  hilosEtiquetaContacto: ReadonlySet<string> | null = null;
  etiquetaContactoLimitada = false;

  // ─── Atención multiagente (D-725). Si `/atencion/yo` falla, todo queda como antes ───
  atencion = false;
  coordina = false;
  esAdmin = false;
  estado: EstadoAsesor = "disponible";
  /** Ticket 1303: estados propios del comercio (los del sistema aparte); se piden al entrar a la atención. */
  estadosPropios: EstadoPropio[] = [];
  /** Estados del sistema que no tienen botón propio (el selector «Otro estado»). */
  readonly estadosBaseExtra: ReadonlyArray<string> = ["ocupado", "pausa", "desconectado"];
  cambiandoEstado = false;
  errorEstado = false;
  asesores: MiembroAtencion[] = [];
  vista: VistaBandeja = "chats";
  /** La dirección pidió Supervisión, Informes o Ajustes antes de saber si la persona coordina (`/atencion/yo`). */
  vistaPendiente: VistaBandeja | null = null;
  /**
   * La lista de chats se pide y se refresca solo si alguna vez se mostró una vista que la usa: quien entra
   * directo a la configuración de la atención no consulta los chats.
   */
  private listaArrancada = false;
  /** Ticket 1660: el engranaje lleva a Integraciones › Canales de atención, si la persona puede abrirla. */
  readonly ajustesVisible: boolean;
  readonly rutaAjustes = NavService.RUTAS_COMUNICACIONES.canalesAtencion;
  /** Canales del rol que no están conectados: la lista ofrece conectarlos en Canales de atención. */
  canalesSinConectar: CanalBandeja[] = [];
  /** Filtro por asesor: correo, 'sin-asignar' o null. */
  asesor: string | null = null;

  /** Filtro por cola (D-727): id o null. */
  cola: string | null = null;
  /** Colas del comercio. Campos estables: no se recrean en cada revisión ni en cada refresco sin cambios. */
  colas: ColaAtencion[] = [];
  colasActivas: ColaBasica[] = [];
  lineasCola: LineaDeCola[] = [];
  guardandoColas = false;
  colasGuardadoOk = false;
  errorColas = "";
  /** Ticket 1661: el servidor ya respondió las colas; antes de eso `colas = []` no quiere decir «sin colas». */
  colasCargadas = false;
  private colasFirma = "";

  // ─── Cerrar con motivo, etiquetas y respuestas rápidas (D-728). Campos estables: nunca arreglos de un getter ───
  /** Catálogos del comercio. Se cargan una vez (y al guardar); la firma evita recrearlos sin cambios. */
  motivosCierre: string[] = [];
  cierreAutoHoras = 0;
  /** Mensaje al cerrar general del comercio (ticket 1305); vacío = no se envía. */
  mensajeCierreGeneral = "";
  etiquetasCat: EtiquetaChat[] = [];
  rapidos: RespuestaRapida[] = [];
  miNombre = "";
  private catalogosFirma = "";
  /** Qué tarjeta de Equipo está guardando ('motivos' | 'etiquetas' | 'rapidos') y cuál guardó bien; vacío = ninguna. */
  guardandoCat = "";
  okCat = "";
  /** Error 422 del servidor y a qué tarjeta pertenece. */
  errorCatClave = "";
  errorCatMensaje = "";
  /** Acciones del chat abierto: cerrar, abrir de nuevo y etiquetar. */
  ocupadoCierre = false;
  errorCierre = "";
  ocupadoEtiquetas = false;
  errorEtiquetas = "";
  /** Misma referencia siempre: lo que reciben los hijos cuando el chat no trae etiquetas. */
  private readonly sinEtiquetas: string[] = [];

  // ─── Informes de atención (fase H, D-729). Solo lectura; campos estables ───
  /** Se crea al entrar por primera vez y después solo se oculta: conserva filtros y resultados. */
  informesVisto = false;
  informe: InformeAtencion | null = null;
  informeCargando = false;
  informeError = false;
  informeMensaje = "";
  descargandoInforme = false;
  errorDescargaInforme = false;
  informeTruncado = false;
  /** Cada lectura invalida la anterior: una respuesta tardía no pisa a la nueva. */
  private informeSeq = 0;
  /**
   * «Abrir chat» del informe: solo el último pulsado abre su chat, y nunca después de que la persona abrió otro
   * chat, volvió a la lista o cambió de pestaña (ver `cancelarAperturaInforme`).
   */
  private abrirInformeSeq = 0;
  /** Se espera al servidor para abrir el chat del informe (no está en la lista cargada). */
  abriendoChatInforme = false;
  /** El chat del informe no se pudo abrir: su id no tiene la forma esperada. */
  avisoAbrirInforme = false;

  resumen: ResumenAtencion | null = null;
  /** «Sin responder» del servidor para la lista (ticket 1670); null = no se sabe y la lista cuenta lo cargado. */
  sinResponderServidor: number | null = null;
  private ultimaCuenta = 0;
  private cuentasSub?: Subscription;
  resumenCargando = false;
  resumenError = false;
  /** Cuándo se pidió el último resumen (para no pedirlo en cada refresco de la lista). */
  private ultimoResumen = 0;
  guardandoAjustes = false;
  ajustesGuardados = false;
  errorAjustes = false;
  /** Ticket 1662: quién atiende chats (solo el administrador, en Canales de atención). */
  asesoresConfig: AsesoresAtencion | null = null;
  asesoresCargando = false;
  asesoresError = false;
  guardandoAsesores = false;
  asesoresGuardados = false;
  errorAsesores = "";

  // Ayuda de Opttia (D-730): texto que «Usar» pone en el cuadro de escribir y lo que el cuadro contestó.
  // Son campos estables (no se arman en la plantilla) y se sueltan al cambiar de chat.
  textoSugerido: TextoSugerido | null = null;
  resultadoUso: ResultadoUso | null = null;
  private sugeridoN = 0;

  // Notas internas del chat abierto
  notasAbiertas = false;
  notas: NotaChat[] = [];
  notasCargando = false;
  notasError = false;
  notasGuardando = false;
  errorNota = false;

  // ─── Canal en vivo (solo con `bandejaUnica`; sin él o sin la ruta en el servidor, todo queda como antes) ───
  /** Conectado: la lista y el chat abierto se refrescan al llegar un evento y el sondeo baja a uno lento. */
  enVivo = false;
  /** Para el indicador «En vivo» / «Reconectando…». */
  estadoEnVivo: EstadoEnVivo = "apagado";
  /** Cada cambio le pide al chat abierto releer sus mensajes en silencio. */
  senalDetalle = 0;
  private detallePendiente = false;
  private notasPendiente = false;
  private readonly rafaga$ = new Subject<void>();
  /** Un refresco en vivo pedido mientras otra carga iba en camino: se hace al terminar esa. */
  private recargaEnVivoPendiente = false;
  /**
   * Cuándo se hizo la última carga completa (lista, resumen y colas). El sondeo de respaldo se mide contra esta
   * y no contra los refrescos en vivo, que son solo de la lista: si no, con tráfico el resumen nunca se refresca.
   */
  private ultimoRefrescoCompleto = 0;
  /** Confirmación por HTTP de la lista en vivo: cuándo salió la última y la que espera su turno. */
  private ultimaConfirmacion = 0;
  private temporizadorConfirmacion: ReturnType<typeof setTimeout> | null = null;
  /**
   * Eventos aplicados en memoria mientras una carga iba en camino. Esa carga pudo leer el servidor antes del
   * evento: al llegar se le vuelven a aplicar, para que la fila no salte atrás y luego adelante.
   */
  private eventosEnCarga: EventoChatEnVivo[] = [];

  // ─── Búsqueda en el servidor (WhatsApp): encuentra chats de páginas sin cargar por número o mensaje ───
  resultadosBusqueda: ConversacionResumen[] = [];
  busquedaServidor = "";
  buscandoServidor = false;
  private readonly busqueda$ = new Subject<string>();
  /** Cuándo llegaron los resultados del servidor: el refresco los repite como mucho cada 30 s. */
  private busquedaServidorEn = 0;
  private repeticionBusquedaSub?: Subscription;

  // ─── Volver a la bandeja: mismo chat y mismos filtros; el aviso «Chat sin responder» abre su chat ───
  /** Filtros de la lista al salir; la lista los aplica una vez. */
  filtroListaInicial: FiltroListaGuardado | null = null;
  private filtroLista: FiltroListaGuardado | null = null;
  /** Fila que estaba abierta al salir: se abre cuando llega la primera lista. */
  private claveARestaurar: string | null = null;
  /** Chat que pide abrir el enlace (`?chat=<id del hilo>`, del aviso): gana sobre la fila recordada. */
  private hiloPedido: string | null = null;
  private readonly usuarioClave: string;

  /** Último motivo de cierre que usó la persona; se ofrece marcado si sigue en el catálogo. */
  private ultimoMotivo = "";

  /** Redes en pantallas de menos de 1200 px: la ficha se ve en lugar del chat, con un botón (como en WhatsApp). */
  fichaRedAbierta = false;
  @ViewChild("botonVerFicha") private botonVerFicha?: ElementRef<HTMLButtonElement>;
  @ViewChild("botonVolverChat") private botonVolverChat?: ElementRef<HTMLButtonElement>;

  private conexiones: MetaConexiones | null = null;
  private refrescoSub?: Subscription;
  private cargaSub?: Subscription;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly bandeja: BandejaService,
    private readonly meta: MetaInboxService,
    private readonly nav: NavService,
    private readonly lineasService: MessagingLinesService,
    private readonly atencionSrv: AtencionService,
    private readonly whatsappSrv: WhatsappInboxService,
    private readonly gestionSrv: GestionService,
    private readonly clientConfig: ClientConfigService,
    private readonly insercion: ChatInsercionService,
    private readonly loader: LoaderService,
    private readonly translate: TranslateService,
    private readonly enVivoSrv: BandejaEnVivoService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly auditoriaExport: AuditoriaExportacionesService,
    features: CompanyFeaturesService,
  ) {
    this.multiNumero = features.isEnabled("whatsappMultiNumero");
    this.ajustesVisible = this.nav.pantallaPermitida(this.rutaAjustes);
    const usuario = this.leerUsuario();
    this.esAdministrador = esFamiliaAdministrador(usuario["rol"]);
    this.miEmail = String(usuario["email"] || "");
    // La empresa va en la clave: la misma persona en otra empresa no recibe filtros ajenos.
    this.usuarioClave = this.miEmail ? `${String(usuario["company"] || "")}|${this.miEmail}` : "";
    this.ultimoMotivo = leerUltimoMotivo(this.usuarioClave);
    const vuelta = leerVuelta(this.usuarioClave);
    if (vuelta) {
      this.asesor = vuelta.asesor;
      this.cola = vuelta.cola;
      this.filtroLista = vuelta.filtro;
      this.filtroListaInicial = vuelta.filtro;
      this.claveARestaurar = vuelta.clave;
    }
  }

  ngOnInit(): void {
    this.loader.suppressGlobalLoader();
    this.loader.ocultarBarraSuperior();
    this.escucharEnlace();
    this.escucharBusqueda();
    this.cargarAtencion();
    this.escucharVista();
    this.refrescoSub = interval(REFRESCO_MS).subscribe(() => {
      // Con la pestaña oculta no se pollea (D-117); al volver, el siguiente tick refresca.
      if (!this.listaArrancada || document.hidden || this.cargando || this.cargandoMas) return;
      // Con el canal en vivo conectado este sondeo queda de respaldo: como mucho cada 30 s. Salvo con chats del
      // número compartido de WhatsApp, que no producen eventos: ahí sigue el de siempre.
      if (this.enVivo && !this.hayWhatsappSinHilo() && Date.now() - this.ultimoRefrescoCompleto < SONDEO_RESPALDO_MS) return;
      this.cargar(true);
      this.cargarSesionesBot();
    });
    this.escucharEnVivo();
    // Ticket 1671: textos que otras piezas (el enlace de pago del pedido) ponen en el cuadro de mensaje.
    this.desregistrarInsercion = this.insercion.registrar();
    this.insercion.texto$.pipe(takeUntil(this.destroy$)).subscribe((t) => this.usarSugerencia(t));
  }

  private desregistrarInsercion: (() => void) | null = null;

  /**
   * Ticket 1663: «En bot» se saca de las sesiones de Opttia que ya existen (solo lectura): el chat no guarda nada
   * nuevo. Sin WhatsApp o sin atención no se pide; un fallo deja la vista vacía.
   */
  private cargarSesionesBot(): void {
    if (this.atencion) {
      this.gestionSrv
        .resumenDia()
        .pipe(takeUntil(this.destroy$))
        .subscribe({ next: (r) => (this.resumenDia = r), error: () => undefined });
    }
    if (!this.atencion || !this.canales.includes("whatsapp")) return;
    this.whatsappSrv
      .getBotSesiones()
      .pipe(takeUntil(this.destroy$))
      .subscribe((items) => {
        this.sesionesBot = new Set(items.filter((i) => i.estado === "bot").map((i) => i.phoneHash));
      });
  }

  private cargarEtiquetasContacto(): void {
    this.clientConfig
      .loadClientTags()
      .pipe(takeUntil(this.destroy$))
      .subscribe({ next: (tags) => (this.etiquetasContactoCat = (tags || []).map((t) => t.name)), error: () => undefined });
  }

  /** Ticket 1664: el filtro por etiqueta de contacto pide al servidor los chats de esos clientes. */
  alElegirEtiquetaContacto(etiqueta: string | null): void {
    this.hilosEtiquetaContacto = null;
    this.etiquetaContactoLimitada = false;
    if (!etiqueta) return;
    this.gestionSrv
      .chatsDeEtiquetaContacto(etiqueta)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.hilosEtiquetaContacto = new Set(r.threadIds || []);
          this.etiquetaContactoLimitada = !!r.limitado;
        },
        // Sin poder preguntar, la lista queda sin ese filtro en vez de vacía.
        error: () => (this.hilosEtiquetaContacto = null),
      });
  }

  /** Ticket 1663: posponer, prioridad o fijar cambió algo: se vuelve a pedir quién soy (fijados) y la lista. */
  alCambiarGestion(): void {
    this.atencionSrv
      .yo()
      .pipe(takeUntil(this.destroy$))
      .subscribe({ next: (yo) => (this.fijados = Array.isArray(yo.fijados) ? yo.fijados : []), error: () => undefined });
    this.cargar(true);
  }

  get pospuestoHastaAbierto(): string | null {
    return this.seleccion?.pospuestoHasta || null;
  }

  get pospuestoNotaAbierto(): string {
    return this.seleccion?.pospuestoNota || "";
  }

  get prioridadAbierta(): PrioridadChat {
    return this.seleccion?.prioridad || "normal";
  }

  get ancladoAbierto(): boolean {
    const id = this.threadIdAbierto;
    return !!id && this.fijados.includes(id);
  }

  get ventanaCerradaAbierta(): boolean {
    const s = this.seleccion;
    return !!s && ventanaCerrada(s);
  }

  // ─── Canal en vivo ───

  /**
   * Cada evento pone al día la fila en memoria (si ya está en la lista) y, si con eso no basta, pide una
   * confirmación por HTTP de la lista (como mucho cada 3 s por página de WhatsApp). Si el evento trae mensajes
   * nuevos del chat abierto, el detalle los relee (agrupado: uno cada 400 ms como mucho).
   */
  private escucharEnVivo(): void {
    this.enVivoSrv.conectado$.pipe(takeUntil(this.destroy$)).subscribe((v) => (this.enVivo = v));
    this.enVivoSrv.estado$.pipe(takeUntil(this.destroy$)).subscribe((e) => (this.estadoEnVivo = e));
    this.enVivoSrv.eventos$.pipe(takeUntil(this.destroy$)).subscribe((e) => this.alEventoEnVivo(e));
    this.enVivoSrv.recargar$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.programarConfirmacion(true);
      this.detallePendiente = !!this.seleccion;
      this.notasPendiente = this.notasAbiertas;
      this.rafaga$.next();
    });
    this.rafaga$
      .pipe(throttleTime(400, asyncScheduler, { leading: true, trailing: true }), takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.detallePendiente) this.senalDetalle++;
        if (this.notasPendiente && this.notasAbiertas) this.cargarNotas(true);
        this.detallePendiente = false;
        this.notasPendiente = false;
      });
  }

  private alEventoEnVivo(e: EventoChatEnVivo): void {
    if (!this.canales.includes(e.canal)) return;
    const delAbierto = eventoEsDelChat(e, this.chatAbiertoEnVivo());
    // Todo motivo cambia la fila: «estado» es que el chat se cerró o se reabrió.
    if (this.cargaEnCurso()) this.eventosEnCarga.push(e);
    const r = this.carga ? aplicarEventoEnVivo(this.carga, e, this.claveSeleccion) : null;
    if (r && r.carga !== this.carga) {
      this.carga = r.carga;
      // La barra del chat abierto (dueño, cerrado) sigue a su fila.
      if (delAbierto) this.actualizarSeleccion();
    }
    if (!r || !r.completo) this.programarConfirmacion();
    // Un mensaje, un cierre o un cambio de dueño pueden mover «Sin responder»: se vuelve a contar (con freno).
    if (MOTIVOS_CUENTA.has(e.motivo)) this.cargarCuentas();
    if (delAbierto) {
      if (e.motivo === "nota") this.notasPendiente = true;
      if (eventoTocaMensajes(e)) this.detallePendiente = true;
      if (this.notasPendiente || this.detallePendiente) this.rafaga$.next();
    }
  }

  private chatAbiertoEnVivo(): ChatAbiertoEnVivo | null {
    const s = this.seleccion;
    return s ? chatEnVivoDe(s) : null;
  }

  /** Chats de WhatsApp del número compartido de Katuq: no tienen hilo y no producen eventos en vivo. */
  private hayWhatsappSinHilo(): boolean {
    if (!this.canales.includes("whatsapp")) return false;
    if (!this.multiNumero) return true;
    return this.conversaciones.some((c) => c.canal === "whatsapp" && !c.threadId);
  }

  private cargaEnCurso(): boolean {
    return this.cargando || this.cargandoMas || (!!this.cargaSub && !this.cargaSub.closed);
  }

  /**
   * Confirmación por HTTP de la lista en vivo: la primera sale enseguida y las siguientes esperan su turno
   * (`CONFIRMA_EN_VIVO_MS` por página de WhatsApp). `ya` (el servidor pidió recargar) no espera.
   */
  private programarConfirmacion(ya = false): void {
    if (this.temporizadorConfirmacion) {
      if (!ya) return;
      clearTimeout(this.temporizadorConfirmacion);
      this.temporizadorConfirmacion = null;
    }
    const intervalo = CONFIRMA_EN_VIVO_MS * Math.max(1, this.carga?.paginasWhatsapp ?? 1);
    const espera = ya ? 0 : this.ultimaConfirmacion + intervalo - Date.now();
    if (espera <= 0) {
      this.confirmarEnVivo();
      return;
    }
    this.temporizadorConfirmacion = setTimeout(() => {
      this.temporizadorConfirmacion = null;
      this.confirmarEnVivo();
    }, espera);
  }

  private confirmarEnVivo(): void {
    this.ultimaConfirmacion = Date.now();
    this.refrescarEnVivo();
  }

  /**
   * Refresco en silencio solo de la lista (el resumen y las colas siguen con el sondeo). Uno a la vez: si
   * otra carga va en camino, se pide otra confirmación al terminar, así una ráfaga no cancela todas las cargas.
   */
  private refrescarEnVivo(): void {
    if (this.cargaEnCurso()) {
      this.recargaEnVivoPendiente = true;
      return;
    }
    this.cargar(true, true);
  }

  /** Terminó una carga: si se pidió confirmar mientras iba en camino, se pide en su turno. */
  private seguirConfirmacionPendiente(): void {
    if (!this.recargaEnVivoPendiente) return;
    this.recargaEnVivoPendiente = false;
    this.programarConfirmacion();
  }

  /** Vuelve a aplicar sobre una carga recién llegada los eventos que llegaron mientras iba en camino. */
  private conEventosEnCarga(carga: CargaBandeja): CargaBandeja {
    let r = carga;
    for (const e of this.eventosEnCarga) r = aplicarEventoEnVivo(r, e, this.claveSeleccion).carga;
    this.eventosEnCarga = [];
    return r;
  }

  ngOnDestroy(): void {
    this.desregistrarInsercion?.();
    if (this.temporizadorConfirmacion) clearTimeout(this.temporizadorConfirmacion);
    this.temporizadorConfirmacion = null;
    this.loader.releaseGlobalLoader();
    this.loader.mostrarBarraSuperior();
    this.refrescoSub?.unsubscribe();
    this.cargaSub?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  get conversaciones(): ConversacionResumen[] {
    return this.carga?.conversaciones ?? [];
  }

  // ─── Enlace del aviso y vuelta a la bandeja ───

  /**
   * `?chat=<id del hilo>` abre ese chat en cuanto aparece en la lista (el aviso «Chat sin responder» lo puede
   * traer). El id del hilo es interno: no lleva el número ni el nombre del cliente. Si ya estamos en la bandeja,
   * el aviso cambia solo el enlace y también se atiende.
   */
  private escucharEnlace(): void {
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((q) => {
      const id = (q.get("chat") || "").trim();
      if (!id) return;
      this.hiloPedido = id.slice(0, 300);
      this.claveARestaurar = null;
      if (this.vista !== "chats") this.irAChats(true);
      if (this.carga) this.abrirPendiente();
    });
  }

  /**
   * Tras la primera lista (y tras cada carga mientras siga pendiente el chat del enlace): abre el chat pedido o
   * el que estaba abierto al salir. Si no está en lo cargado no se inventa nada: queda la lista como siempre.
   */
  private abrirPendiente(): void {
    if (this.hiloPedido) {
      const id = this.hiloPedido;
      const fila = this.conversaciones.find((c) => c.threadId === id);
      this.hiloPedido = null;
      this.quitarEnlace();
      if (fila) this.abrir(fila);
      return;
    }
    if (this.claveARestaurar) {
      const clave = this.claveARestaurar;
      this.claveARestaurar = null;
      // Solo en la pestaña de chats: en Equipo o Informes el chat abierto taparía las pestañas en el celular.
      if (this.vista !== "chats" || this.seleccion) return;
      const fila = this.conversaciones.find((c) => c.clave === clave);
      // Con mensajes nuevos no se reabre solo: abrirlo los daría por leídos sin que nadie los viera. La fila
      // queda en la lista con su cifra de no leídos.
      if (fila && !((fila.sinLeer || 0) > 0)) this.abrir(fila);
    }
  }

  /** El enlace ya se usó: se quita para que recargar la página no lo vuelva a abrir. */
  private quitarEnlace(): void {
    this.router
      .navigate([], { relativeTo: this.route, queryParams: { chat: null }, queryParamsHandling: "merge", replaceUrl: true })
      .catch(() => undefined);
  }

  /** La lista cambió un filtro: se recuerda para volver igual. */
  alCambiarFiltroLista(filtro: FiltroListaGuardado): void {
    this.filtroLista = filtro;
    this.recordarVuelta();
  }

  private recordarVuelta(): void {
    guardarVuelta(this.usuarioClave, {
      clave: this.seleccion?.clave ?? null,
      asesor: this.asesor,
      cola: this.cola,
      filtro: this.filtroLista,
    });
  }

  // ─── Búsqueda en el servidor ───

  /** La lista avisa cada letra; aquí se espera a que la persona pare y se pregunta al servidor (solo WhatsApp). */
  alBuscar(texto: string): void {
    this.busqueda$.next(texto || "");
  }

  private escucharBusqueda(): void {
    this.busqueda$
      .pipe(
        debounceTime(BUSQUEDA_ESPERA_MS),
        distinctUntilChanged(),
        switchMap((texto) => {
          const q = texto.trim();
          if (q.length < BUSQUEDA_MIN || !this.canales.includes("whatsapp")) {
            this.buscandoServidor = false;
            return of({ q: "", items: [] as ConversacionResumen[] | null });
          }
          this.buscandoServidor = true;
          return this.bandeja.buscarWhatsapp(q).pipe(map((items) => ({ q, items })));
        }),
        takeUntil(this.destroy$),
      )
      .subscribe(({ q, items }) => {
        this.buscandoServidor = false;
        this.repeticionBusquedaSub?.unsubscribe();
        // Si el servidor falla, la lista se queda con la búsqueda local.
        this.busquedaServidor = items ? q : "";
        this.resultadosBusqueda = items || [];
        this.busquedaServidorEn = Date.now();
      });
  }

  /**
   * Los chats que solo trajo la búsqueda (no cargados en la lista) no los ponen al día ni el canal en vivo ni el
   * refresco. Con una búsqueda activa, el refresco completo la repite como mucho cada 30 s.
   */
  private repetirBusquedaServidor(): void {
    const q = this.busquedaServidor;
    if (!q || !this.resultadosBusqueda.length || Date.now() - this.busquedaServidorEn < REPETIR_BUSQUEDA_MS) return;
    this.busquedaServidorEn = Date.now();
    this.repeticionBusquedaSub?.unsubscribe();
    this.repeticionBusquedaSub = this.bandeja
      .buscarWhatsapp(q)
      .pipe(takeUntil(this.destroy$))
      .subscribe((items) => {
        // Si la persona cambió la búsqueda mientras tanto, esta respuesta ya no sirve; si falla, queda la anterior.
        if (items && this.busquedaServidor === q) this.resultadosBusqueda = items;
      });
  }

  // ─── Último motivo de cierre ───

  /** El último motivo usado, si sigue en el catálogo; vacío si no. */
  get motivoSugerido(): string {
    return this.ultimoMotivo && this.motivosCierre.includes(this.ultimoMotivo) ? this.ultimoMotivo : "";
  }

  /** Ningún canal pedido pudo cargarse y no hay nada que mostrar: se ofrece reintentar. */
  get errorCarga(): boolean {
    return (
      !!this.carga &&
      this.canales.length > 0 &&
      this.carga.canalesCaidos.length >= this.canales.length &&
      this.carga.conversaciones.length === 0
    );
  }

  /** Id del hilo de atención del chat abierto; sin él (número compartido) no hay notas ni dueño. */
  get threadIdAbierto(): string | null {
    return this.seleccion?.threadId || null;
  }

  // ─── Otros chats de este cliente: viven en la barra también en el número compartido (sin threadId) ───

  /** El botón ya sabe si tiene algo que mostrar: sin eso, y sin hilo propio, la barra no se pinta. */
  relacionadosVisible = false;

  get relCanal(): CanalBandeja | null {
    return this.atencion ? this.seleccion?.canal ?? null : null;
  }

  get relHash(): string | null {
    const s = this.seleccion;
    if (!this.atencion || !s) return null;
    return s.canal === "whatsapp" ? s.origen.phoneHash || null : s.origen.identidadHash || null;
  }

  /** Solo WhatsApp con número propio; el número compartido va sin línea. */
  get relLineId(): string | null {
    const s = this.seleccion;
    return s && s.canal === "whatsapp" ? s.lineId || null : null;
  }

  get barraVisible(): boolean {
    return !!this.seleccion && this.atencion && (this.puedeVerNotas || this.relacionadosVisible);
  }

  alCambiarRelacionadosVisible(visible: boolean): void {
    this.relacionadosVisible = visible;
  }

  /** Abre un chat relacionado por el mismo camino de la lista; si no está cargado, con una fila mínima. */
  abrirRelacionado(item: ItemRelacionado): void {
    const clave = claveRelacionado(item);
    this.abrir(this.conversaciones.find((c) => c.clave === clave) ?? desdeRelacionado(item));
  }

  get puedeVerNotas(): boolean {
    return this.atencion && !!this.threadIdAbierto;
  }

  get dueno(): DuenoChat | null {
    return this.seleccion?.dueno || null;
  }

  /** Etiquetas del chat abierto; la misma referencia mientras el chat no cambie. */
  get etiquetasAbiertas(): string[] {
    return this.seleccion?.etiquetas ?? this.sinEtiquetas;
  }

  get cerradoAbierto(): boolean {
    return !!this.seleccion?.cerrado;
  }

  get motivoAbierto(): string {
    return this.seleccion?.motivoCierre || "";
  }

  get claveSeleccion(): string | null {
    return this.seleccion?.clave ?? null;
  }

  /** El hilo de WhatsApp abierto, tal cual lo trae la lista de hoy. */
  get whatsappAbierto(): WhatsappThread | null {
    return this.seleccion?.canal === "whatsapp" ? this.seleccion.origen : null;
  }

  /** El hilo de redes abierto, tal cual lo trae el buzón de hoy. */
  get redAbierta(): MetaHilo | null {
    return this.seleccion && this.seleccion.canal !== "whatsapp" ? this.seleccion.origen : null;
  }

  get redConectada(): boolean {
    const canal = this.redAbierta?.canal;
    return !!canal && this.conexiones?.[canal]?.estado === "conectado";
  }

  abrir(conversacion: ConversacionResumen): void {
    // Un «Abrir chat» del informe que aún espera respuesta ya no debe cambiar este chat por el suyo.
    this.cancelarAperturaInforme();
    // Ticket 1671: abrir otro chat suelta el que venía de Informes (si es el mismo, lo vuelve a fijar quien llama).
    this.fijadaInforme = null;
    // Marcado visual de «leído», como el buzón de WhatsApp; el detalle lo confirma al servidor.
    if ((conversacion.sinLeer || 0) > 0) {
      conversacion.sinLeer = 0;
      if (conversacion.canal === "whatsapp") {
        conversacion.origen.unreadCount = 0;
      } else {
        conversacion.origen.noLeidos = 0;
        // El refresco de 10 s no debe devolver la insignia antes de que el servidor confirme.
        this.bandeja.recordarLeidoLocal(conversacion.clave, conversacion.ultimoEn);
      }
    }
    this.seleccion = conversacion;
    this.fichaRedAbierta = false;
    this.reiniciarNotas();
    this.reiniciarAcciones();
    // Si el catálogo no llegó la primera vez, se vuelve a pedir al abrir un chat.
    if (this.atencion && !this.motivosCierre.length) this.cargarCatalogos();
    this.recordarVuelta();
  }

  /** Mobile: de vuelta a la lista. */
  volver(): void {
    this.cancelarAperturaInforme();
    this.fijadaInforme = null;
    this.seleccion = null;
    this.fichaRedAbierta = false;
    this.reiniciarNotas();
    this.reiniciarAcciones();
    this.recordarVuelta();
  }

  /** Redes en pantalla angosta: alterna entre el chat y la ficha del contacto. */
  alternarFichaRed(): void {
    this.fichaRedAbierta = !this.fichaRedAbierta;
    // El botón pulsado se esconde con su panel: el foco pasa al botón del panel que aparece.
    const abierta = this.fichaRedAbierta;
    setTimeout(() => {
      const destino = abierta ? this.botonVolverChat : this.botonVerFicha;
      destino?.nativeElement.focus();
    }, 0);
  }

  /** El detalle cambió el dueño del chat abierto (tomar, soltar, pasar o un 409). */
  onDuenoCambiado(dueno: DuenoChat | null): void {
    const abierta = this.seleccion;
    if (!abierta) return;
    if (abierta.canal === "whatsapp") {
      this.seleccion = {
        ...abierta,
        dueno: dueno || undefined,
        origen: { ...abierta.origen, owner: dueno },
      };
      this.cargar(true);
      return;
    }
    // Redes: el detalle recarga la conversación si su `hilo` cambia de objeto y pisaría lo que se escribe.
    // Por eso se conserva el mismo objeto y solo se actualiza su dueño.
    const igual = (abierta.dueno?.email || "").toLowerCase() === (dueno?.email || "").toLowerCase();
    abierta.origen.owner = dueno;
    this.seleccion = { ...abierta, dueno: dueno || undefined };
    if (!igual) this.cargar(true);
  }

  // ─── Pestañas, filtro por asesor y estado ───

  // ─── Vista según la dirección (ticket 1660) ───

  /** La vista sale de la dirección (`/comunicaciones/bandeja`, `/supervision`, `/informes` o la de la atención). */
  private escucharVista(): void {
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe((p) => {
      const vista = VISTA_DE_SEGMENTO[p.get("vista") || ""] || "chats";
      if (vista === "chats") {
        this.vistaPendiente = null;
        this.mostrarVista("chats");
        return;
      }
      // Hasta saber si la persona coordina, la vista espera (sin pedir la lista si es la configuración).
      if (!this.atencion) {
        this.vistaPendiente = vista;
        if (vista !== "ajustes") this.arrancarLista();
        return;
      }
      if (this.coordina) this.mostrarVista(vista);
      else this.irAChats(true);
    });
  }

  /** `/atencion/yo` respondió (o falló): la vista que pidió la dirección se muestra o vuelve a la Bandeja. */
  private resolverVistaPendiente(): void {
    const vista = this.vistaPendiente;
    if (!vista) return;
    this.vistaPendiente = null;
    if (this.atencion && this.coordina) this.mostrarVista(vista);
    else this.irAChats(true);
  }

  /** La lista de chats empieza a pedirse (una sola vez). */
  private arrancarLista(): void {
    if (this.listaArrancada) return;
    this.listaArrancada = true;
    this.elegirCanalesYCargar();
  }

  /** Vuelve a la Bandeja: la dirección cambia y la pantalla se reusa (la lista y sus filtros siguen). */
  private irAChats(reemplazar = false): void {
    this.mostrarVista("chats");
    if (this.route.snapshot.paramMap.get("vista") === "bandeja") return;
    this.router
      .navigateByUrl(
        this.router.createUrlTree([RUTA_DE_VISTA.chats], { queryParams: this.route.snapshot.queryParams }),
        { replaceUrl: reemplazar },
      )
      .catch(() => undefined);
  }

  /** Pestañas: cambian la dirección; la vista la pone `escucharVista` al llegar. */
  /** Ticket 1661: contador que le pide a la lista abrir las acciones en bloque sobre los chats viejos sin asignar. */
  abrirViejosN = 0;

  ordenarArrastre(): void {
    if (!this.coordina) return;
    this.cambiarVista("chats");
    this.abrirViejosN += 1;
  }

  cambiarVista(vista: VistaBandeja): void {
    if (vista === this.vista) return;
    if (vista !== "chats" && !this.coordina) return;
    this.router.navigateByUrl(RUTA_DE_VISTA[vista]).catch(() => undefined);
  }

  /** Claves del encabezado de cada vista (ticket 1660: cada una es una pantalla del menú). */
  get cabeza(): { eyebrow: string; titulo: string; sub: string } {
    switch (this.vistaPendiente || this.vista) {
      case "equipo":
        return {
          eyebrow: "notificaciones.comunicaciones.chats",
          titulo: "notificaciones.comunicaciones.supervision.titulo",
          sub: "notificaciones.comunicaciones.supervision.sub",
        };
      case "informes":
        return {
          eyebrow: "notificaciones.comunicaciones.chats",
          titulo: "notificaciones.comunicaciones.informes.titulo",
          sub: "notificaciones.comunicaciones.informes.sub",
        };
      case "ajustes":
        return {
          eyebrow: "notificaciones.canalesAtencion.titulo",
          titulo: "notificaciones.comunicaciones.ajustes.titulo",
          sub: "notificaciones.comunicaciones.ajustes.sub",
        };
      default:
        return {
          eyebrow: "notificaciones.comunicaciones.chats",
          titulo: "notificaciones.bandeja.title",
          sub: "notificaciones.bandeja.subtitle",
        };
    }
  }

  /** Muestra una vista (la dirección ya es la suya). Supervisión, Informes y Ajustes solo para quien coordina. */
  private mostrarVista(vista: VistaBandeja): void {
    if (vista !== "chats" && !this.coordina) return;
    if (vista !== "ajustes") this.arrancarLista();
    if (vista === this.vista && vista !== "equipo") return;
    this.cancelarAperturaInforme();
    this.vista = vista;
    // El resumen solo se pide aquí y con esta pestaña abierta (antes, en cada refresco de la lista).
    if (vista === "equipo" || vista === "ajustes") this.cargarResumen(true);
    if (vista === "informes" && !this.informesVisto) {
      this.informesVisto = true;
      // Rango por defecto del servidor (los últimos 7 días) con todas las filas de una vez (`pagina` 0): cambiar de
      // página y descargar ya no vuelven a consultar, igual que después de «Ver informe».
      this.consultarInforme({ pagina: 0 });
    }
    // Al entrar a la configuración se trae el catálogo al día (lo escrito en una tarjeta no se pisa: ver `sucio`).
    if ((vista === "equipo" || vista === "ajustes") && this.esAdmin) this.cargarCatalogos();
    // Ticket 1661: la puesta en marcha también le muestra a quien supervisa si ya hay asesores marcados.
    if (vista === "ajustes") this.cargarAsesores();
  }

  /** Pestañas con flechas, Inicio y Fin (patrón de pestañas): mueven la elegida y el foco. */
  alTeclaPestana(ev: KeyboardEvent): void {
    const i = PESTANAS.indexOf(this.vista);
    let destino = -1;
    if (ev.key === "ArrowRight") destino = (i + 1) % PESTANAS.length;
    else if (ev.key === "ArrowLeft") destino = (i - 1 + PESTANAS.length) % PESTANAS.length;
    else if (ev.key === "Home") destino = 0;
    else if (ev.key === "End") destino = PESTANAS.length - 1;
    if (destino < 0) return;
    ev.preventDefault();
    const vista = PESTANAS[destino];
    this.cambiarVista(vista);
    setTimeout(() => document.getElementById(`bj-tab-${vista}`)?.focus(), 0);
  }

  /**
   * «Abrir chat» de la auditoría del informe: vuelve a Chats y abre ese chat. Si está en la lista cargada se abre
   * su fila; si no (otra página, cerrado o viejo), una fila mínima armada con el id del hilo (línea y hash del
   * contacto, sin nombre ni teléfono) y lo que el hilo de atención dice de su dueño, cola, cierre y etiquetas.
   */
  abrirChatDelInforme(c: ChatDelInforme): void {
    const threadId = (c?.threadId || "").trim();
    const canal = c?.canal as CanalBandeja;
    if (!threadId || !CANALES_BANDEJA.includes(canal)) return;
    const cargada = this.conversaciones.find((x) => x.threadId === threadId);
    if (cargada) {
      this.irAChats();
      this.abrir(cargada);
      this.fijadaInforme = cargada;
      return;
    }
    // Sin la forma «<línea>__<hash>» no hay fila que armar: se avisa en el informe en lugar de no hacer nada.
    if (!desdeHiloDelInforme(canal, threadId)) {
      this.cancelarAperturaInforme();
      this.avisoAbrirInforme = true;
      return;
    }
    this.cancelarAperturaInforme();
    const seq = this.abrirInformeSeq;
    // Mientras llega el hilo se queda en el informe con «Abriendo el chat…»; Chats se muestra ya con el chat.
    this.abriendoChatInforme = true;
    const lineaDe = (lineId: string) => {
      const l = this.lineas.find((x) => x.id === lineId);
      return l ? { nombre: l.displayName || "", telefono: l.displayPhone || "" } : undefined;
    };
    const abrirMinima = (h: HiloAtencion | null) => {
      if (seq !== this.abrirInformeSeq) return;
      this.abriendoChatInforme = false;
      // Pudo llegar con la lista mientras tanto.
      const yaEsta = this.conversaciones.find((x) => x.threadId === threadId);
      const lineId = threadId.slice(0, Math.max(0, threadId.lastIndexOf("__")));
      const fila = yaEsta ?? desdeHiloDelInforme(canal, threadId, {
        owner: h?.owner || null,
        colaId: h?.colaId || null,
        cerrado: !!h?.cierre,
        motivoCierre: h?.cierre?.motivo || null,
        etiquetas: h?.etiquetas,
        linea: canal === "whatsapp" ? lineaDe(lineId) : undefined,
      });
      if (!fila) {
        this.avisoAbrirInforme = true;
        return;
      }
      this.irAChats();
      this.abrir(fila);
      this.fijadaInforme = fila;
    };
    this.atencionSrv
      .hilo(threadId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({ next: (h) => abrirMinima(h), error: () => abrirMinima(null) });
  }

  /** Invalida un «Abrir chat» del informe que espera al servidor y limpia su aviso. */
  private cancelarAperturaInforme(): void {
    this.abrirInformeSeq++;
    this.abriendoChatInforme = false;
    this.avisoAbrirInforme = false;
  }

  /** Lee el informe (D-729). Un error 422 muestra el mensaje del servidor; lo anterior se conserva a la vista. */
  consultarInforme(filtros: FiltrosInformeAtencion): void {
    const seq = ++this.informeSeq;
    this.informeCargando = true;
    this.informeError = false;
    this.informeMensaje = "";
    this.atencionSrv
      .informe(filtros)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          if (seq !== this.informeSeq) return;
          this.informe = res;
          this.informeCargando = false;
          this.informeTruncado = false;
        },
        error: (err) => {
          if (seq !== this.informeSeq) return;
          this.informeCargando = false;
          this.informeError = true;
          const m = err?.status === 422 ? err?.error?.message : "";
          this.informeMensaje = typeof m === "string" ? m : "";
        },
      });
  }

  /** Pide todas las filas (`pagina=0`) y arma el CSV en el navegador. Nada se guarda en el servidor. */
  descargarInforme(filtros: FiltrosInformeAtencion): void {
    if (this.descargandoInforme) return;
    this.descargandoInforme = true;
    this.errorDescargaInforme = false;
    this.informeTruncado = false;
    this.atencionSrv
      .informe({ ...filtros, pagina: 0 })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.descargandoInforme = false;
          this.informeTruncado = !!res.truncado;
          const csv = construirCsv(res.filas || [], {
            cabeceras: [
              "notificaciones.bandeja.informes.colCanal",
              "notificaciones.bandeja.informes.colNumero",
              "notificaciones.bandeja.informes.colContacto",
              "notificaciones.bandeja.informes.colAsesor",
              "notificaciones.bandeja.informes.colCola",
              "notificaciones.bandeja.informes.colEtiquetas",
              "notificaciones.bandeja.informes.colCreacion",
              "notificaciones.bandeja.informes.colUltimo",
              "notificaciones.bandeja.informes.colEstado",
              "notificaciones.bandeja.informes.colMotivo",
              "notificaciones.bandeja.informes.colCerroPor",
              "notificaciones.bandeja.informes.colDuracionMin",
              "notificaciones.bandeja.informes.colPrimeraSeg",
            ].map((k) => this.traducir(k)),
            abierto: this.traducir("notificaciones.bandeja.informes.estado.abierto"),
            cerrado: this.traducir("notificaciones.bandeja.informes.estado.cerrado"),
            sistema: this.traducir("notificaciones.bandeja.informes.sistema"),
            nombreCanal: (c) => CANAL_BANDEJA_LABEL[c as CanalBandeja] || c,
            nombreLinea: (id) => (this.lineasCola.find((l) => l.id === id) || { nombre: "" }).nombre || CANAL_BANDEJA_LABEL[String(id).replace(/^red_/, "") as CanalBandeja] || id,
          });
          const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `informe-atencion-${res.rango.desde}-${res.rango.hasta}.csv`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          this.auditoriaExport.registrar("informe_atencion", (res.filas || []).length);
        },
        error: () => {
          this.descargandoInforme = false;
          this.errorDescargaInforme = true;
        },
      });
  }

  elegirAsesor(asesor: string | null): void {
    this.asesor = asesor;
    this.recordarVuelta();
  }

  elegirCola(cola: string | null): void {
    this.cola = cola;
    this.recordarVuelta();
  }

  /** Desde la pestaña Equipo: filtra la lista por esa cola y vuelve a Chats. */
  verChatsDeCola(cola: string): void {
    this.cola = cola;
    this.asesor = null;
    this.irAChats();
    this.recordarVuelta();
  }

  /** Manda la lista completa de colas. Un 422 deja su mensaje en el editor, que sigue abierto. */
  guardarColas(lista: ColaAtencion[]): void {
    if (this.guardandoColas) return;
    this.guardandoColas = true;
    this.colasGuardadoOk = false;
    this.errorColas = "";
    this.atencionSrv
      .guardarColas(lista)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (guardadas) => {
          this.guardandoColas = false;
          // La respuesta del guardado ya trae la lista con sus ids: se usa de una vez, antes de cerrar el editor.
          if (Array.isArray(guardadas)) {
            const previas = new Map(this.colas.map((c) => [c.id, c.enHorario]));
            this.colas = guardadas.map((c) => normalizarCola({ ...c, enHorario: c.enHorario ?? previas.get(c.id) }));
            this.colasActivas = this.colas.filter((c) => c.activa).map((c) => ({
              id: c.id as string,
              nombre: c.nombre,
              activa: true,
              enHorario: c.enHorario,
            }));
            this.colasFirma = "";
            this.colasCargadas = true;
          }
          this.colasGuardadoOk = true;
          // Refresco de fondo: trae el horario en vivo y los números.
          this.cargarColas();
          if (this.coordina) this.cargarResumen(true);
        },
        error: (err) => {
          this.guardandoColas = false;
          this.errorColas = err?.error?.message || this.traducir("notificaciones.bandeja.colas.errorGuardar");
        },
      });
  }

  /** El detalle pasó el chat abierto a una cola: se anota en el chat y se refresca la lista. */
  onColaCambiada(colaId: string): void {
    const abierta = this.seleccion;
    if (!abierta) return;
    if (abierta.canal === "whatsapp") {
      this.seleccion = { ...abierta, colaId, origen: { ...abierta.origen, colaId } };
    } else {
      // Redes: mismo objeto de `hilo` (ver `onDuenoCambiado`); solo se anota la cola.
      abierta.origen.colaId = colaId;
      this.seleccion = { ...abierta, colaId };
    }
    this.cargar(true);
  }

  /** Desde la pestaña Equipo: filtra la lista por ese asesor y vuelve a Chats. */
  verChatsDe(asesor: string): void {
    this.asesor = asesor;
    this.cola = null;
    this.irAChats();
    this.recordarVuelta();
  }

  cambiarEstado(estado: EstadoAsesor): void {
    if (this.cambiandoEstado || estado === this.estado) return;
    this.cambiandoEstado = true;
    this.errorEstado = false;
    this.atencionSrv
      .cambiarEstado(estado)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (nuevo) => {
          this.estado = nuevo;
          this.cambiandoEstado = false;
          if (this.coordina) this.cargarResumen(true);
        },
        error: () => {
          this.cambiandoEstado = false;
          this.errorEstado = true;
        },
      });
  }

  /** Ticket 1303: el estado elegido en el selector «Otro estado». */
  elegirEstado(id: string): void {
    if (id) this.cambiarEstado(id);
  }

  nombreEstado(id: string): string {
    return nombreDeEstado(id, this.estadosPropios, (c) => this.translate.instant(c));
  }

  /** El selector muestra «Otro estado» salvo que el estado actual sea uno de ellos. */
  get estadoEnSelector(): string {
    return this.estado === "disponible" || this.estado === "ausente" ? "" : this.estado;
  }

  guardarAjustes(ajustes: AjustesAtencion): void {
    if (this.guardandoAjustes) return;
    this.guardandoAjustes = true;
    this.ajustesGuardados = false;
    this.errorAjustes = false;
    this.atencionSrv
      .guardarAjustes(ajustes)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (nuevos) => {
          this.guardandoAjustes = false;
          this.ajustesGuardados = true;
          if (this.resumen) this.resumen = { ...this.resumen, ajustes: nuevos || ajustes };
          // Ticket 1303: la lista toma el objetivo nuevo (solo si el servidor ya lo mandaba en `/atencion/yo`).
          if (this.objetivoRespuesta !== null) {
            this.objetivoRespuesta = minutosObjetivo((nuevos || ajustes).minutosSinResponder) ?? this.objetivoRespuesta;
          }
        },
        error: () => {
          this.guardandoAjustes = false;
          this.errorAjustes = true;
        },
      });
  }

  // ─── Cerrar con motivo, etiquetas y catálogos (D-728) ───

  /** Cierra el chat abierto con un motivo del catálogo; un 403/409/422 se muestra en la barra. */
  cerrarChat(motivo: string): void {
    const id = this.threadIdAbierto;
    if (!id || this.ocupadoCierre) return;
    this.ocupadoCierre = true;
    this.errorCierre = "";
    this.atencionSrv
      .cerrar(id, motivo)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.ocupadoCierre = false;
          // Se recuerda en este navegador para ofrecerlo marcado en el próximo cierre.
          this.ultimoMotivo = motivo;
          guardarUltimoMotivo(this.usuarioClave, motivo);
          this.aplicarAccion(id, res);
        },
        error: (err) => {
          if (this.threadIdAbierto !== id) return;
          this.ocupadoCierre = false;
          this.errorCierre = this.mensajeDe(err, "notificaciones.bandeja.cierre.errorCerrar");
        },
      });
  }

  /** Abre de nuevo el chat cerrado (no se asigna a nadie). */
  reabrirChat(): void {
    const id = this.threadIdAbierto;
    if (!id || this.ocupadoCierre) return;
    this.ocupadoCierre = true;
    this.errorCierre = "";
    this.atencionSrv
      .reabrir(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.ocupadoCierre = false;
          this.aplicarAccion(id, res);
        },
        error: (err) => {
          if (this.threadIdAbierto !== id) return;
          this.ocupadoCierre = false;
          this.errorCierre = this.mensajeDe(err, "notificaciones.bandeja.cierre.errorAbrir");
        },
      });
  }

  etiquetarChat(ids: string[]): void {
    const id = this.threadIdAbierto;
    if (!id || this.ocupadoEtiquetas) return;
    this.ocupadoEtiquetas = true;
    this.errorEtiquetas = "";
    this.atencionSrv
      .etiquetar(id, ids)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.ocupadoEtiquetas = false;
          this.aplicarAccion(id, res);
        },
        error: (err) => {
          if (this.threadIdAbierto !== id) return;
          this.ocupadoEtiquetas = false;
          this.errorEtiquetas = this.mensajeDe(err, "notificaciones.bandeja.etiquetas.errorGuardar");
        },
      });
  }

  /**
   * Guarda un pedazo de los catálogos (solo el administrador). Un 422 deja su mensaje en la tarjeta que lo
   * envió y la tarjeta sigue abierta con lo escrito.
   */
  guardarCatalogos(clave: string, parcial: Partial<CatalogosAtencion>): void {
    if (this.guardandoCat) return;
    this.guardandoCat = clave;
    this.okCat = "";
    this.errorCatClave = "";
    this.errorCatMensaje = "";
    this.atencionSrv
      .guardarCatalogos(parcial)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (nuevos) => {
          this.guardandoCat = "";
          this.okCat = clave;
          this.catalogosFirma = "";
          this.aplicarCatalogos(nuevos);
        },
        error: (err) => {
          this.guardandoCat = "";
          this.errorCatClave = clave;
          this.errorCatMensaje = this.mensajeDe(err, "notificaciones.bandeja.catalogos.errorGuardar");
        },
      });
  }

  /**
   * Ticket 1661: «Cargar sugeridas» de la puesta en marcha (solo el administrador). Antes de guardar se vuelve a
   * leer el catálogo: si la lista ya no está vacía (otra persona u otra pestaña la llenó) no se guarda nada y se
   * muestra lo que hay. Así nunca se pisa lo que el comercio ya tenía.
   */
  cargarSugeridas(clave: "rapidos" | "etiquetas", parcial: Partial<CatalogosAtencion>): void {
    if (!this.esAdmin || this.guardandoCat) return;
    const nuevos = clave === "rapidos" ? parcial.rapidos : parcial.etiquetas;
    if (!Array.isArray(nuevos) || !nuevos.length) return;
    this.guardandoCat = clave;
    this.okCat = "";
    this.errorCatClave = "";
    this.errorCatMensaje = "";
    this.atencionSrv
      .catalogos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (actual) => {
          this.guardandoCat = "";
          const yaTiene = clave === "rapidos" ? actual.rapidos.length > 0 : actual.etiquetas.length > 0;
          if (yaTiene) {
            this.catalogosFirma = JSON.stringify(actual);
            this.aplicarCatalogos(actual);
            return;
          }
          this.guardarCatalogos(clave, clave === "rapidos" ? { rapidos: nuevos as RespuestaRapida[] } : { etiquetas: nuevos as EtiquetaChat[] });
        },
        error: (err) => {
          this.guardandoCat = "";
          this.errorCatClave = clave;
          this.errorCatMensaje = this.mensajeDe(err, "notificaciones.bandeja.puestaMarcha.sugeridas.error");
        },
      });
  }

  /** El mensaje del servidor (422 en español) o el texto general. */
  private mensajeDe(err: any, claveGeneral: string): string {
    const m = err?.error?.message;
    return typeof m === "string" && m.trim() ? m : this.traducir(claveGeneral);
  }

  /** Lo que respondió el servidor se anota en el chat abierto y se refresca la lista (cerrado y etiquetas). */
  private aplicarAccion(threadId: string, res: AccionHilo): void {
    const abierta = this.seleccion;
    if (!abierta || abierta.threadId !== threadId) {
      this.cargar(true);
      return;
    }
    const cerrado = !!res.cierre;
    const motivoCierre = res.cierre?.motivo || undefined;
    const etiquetas = res.etiquetas;
    if (abierta.canal === "whatsapp") {
      this.seleccion = {
        ...abierta,
        cerrado,
        motivoCierre,
        etiquetas,
        dueno: res.owner || undefined,
        origen: { ...abierta.origen, cerrado, motivoCierre: motivoCierre || null, etiquetas, owner: res.owner },
      };
    } else {
      // Redes: mismo objeto de `hilo` (ver `onDuenoCambiado`); solo se anotan los datos nuevos.
      abierta.origen.cerrado = cerrado;
      abierta.origen.motivoCierre = motivoCierre || null;
      abierta.origen.etiquetas = etiquetas;
      abierta.origen.owner = res.owner;
      this.seleccion = { ...abierta, cerrado, motivoCierre, etiquetas, dueno: res.owner || undefined };
    }
    this.cargar(true);
  }

  /**
   * Ticket 1670: el chat abierto lo atiende otra persona, así que su cuadro de escribir está en lectura (mismo
   * criterio que el detalle de WhatsApp y de redes). «Usar» de Opttia queda deshabilitado y lo explica.
   */
  get ayudaSoloLectura(): boolean {
    const dueno = this.atencion ? this.seleccion?.dueno : null;
    if (!dueno || !dueno.email) return false;
    return dueno.email.toLowerCase() !== (this.miEmail || "").toLowerCase();
  }

  /** «Usar» de la ayuda de Opttia: el chat abierto lo pone en su cuadro sin enviar (D-730). */
  usarSugerencia(texto: string): void {
    this.resultadoUso = null;
    this.textoSugerido = { texto, n: ++this.sugeridoN };
  }

  /** El cuadro del chat abierto dice qué pasó con la sugerencia (usada, bloqueado o cancelada). */
  alResultadoSugerido(estado: ResultadoUsoSugerencia): void {
    this.resultadoUso = { estado, n: ++this.sugeridoN };
  }

  private reiniciarAcciones(): void {
    this.textoSugerido = null;
    this.resultadoUso = null;
    this.ocupadoCierre = false;
    this.errorCierre = "";
    this.ocupadoEtiquetas = false;
    this.errorEtiquetas = "";
  }

  /** Catálogos, para todos. Un fallo conserva los anteriores; sin cambios se conservan los mismos arreglos. */
  private cargarCatalogos(): void {
    if (!this.atencion) return;
    this.atencionSrv
      .catalogos()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (c) => {
          const firma = JSON.stringify(c);
          if (firma === this.catalogosFirma) return;
          this.catalogosFirma = firma;
          this.aplicarCatalogos(c);
        },
        error: () => undefined,
      });
  }

  private aplicarCatalogos(c: CatalogosAtencion): void {
    this.motivosCierre = c.motivosCierre;
    this.cierreAutoHoras = c.cierreAutoHoras;
    this.mensajeCierreGeneral = c.mensajeCierre;
    this.etiquetasCat = c.etiquetas;
    this.rapidos = c.rapidos;
  }

  // ─── Notas internas ───

  alternarNotas(): void {
    this.notasAbiertas = !this.notasAbiertas;
    if (this.notasAbiertas) {
      this.alAbrirPanel("notas");
      this.cargarNotas(false);
    }
  }

  // ─── Un panel del chat a la vez (ticket 1671) ───
  // Otros chats, Cerrar chat, Etiquetas, Opttia y Notas comparten el mismo lugar al lado del chat (en el celular,
  // la hoja de abajo): al abrir uno se cierran los demás, como con su «✕».
  @ViewChild(BandejaRelacionadosComponent) private panelRelacionados?: BandejaRelacionadosComponent;
  @ViewChild(ChatCierreComponent) private panelCierre?: ChatCierreComponent;
  @ViewChild(ChatEtiquetasComponent) private panelEtiquetas?: ChatEtiquetasComponent;
  @ViewChild(ChatAyudaComponent) private panelAyuda?: ChatAyudaComponent;
  @ViewChild(ChatGestionComponent) private panelGestion?: ChatGestionComponent;

  alAbrirPanel(cual: "relacionados" | "cierre" | "etiquetas" | "ayuda" | "notas" | "gestion"): void {
    if (cual !== "relacionados") this.panelRelacionados?.cerrarPanel();
    if (cual !== "cierre") this.panelCierre?.cerrarPanel();
    if (cual !== "etiquetas") this.panelEtiquetas?.cerrarPanel();
    if (cual !== "ayuda") this.panelAyuda?.cerrarPanel();
    if (cual !== "gestion") this.panelGestion?.cerrarPanel();
    if (cual !== "notas") this.notasAbiertas = false;
  }

  @ViewChild(ChatNotasComponent) private cuadroNotas?: ChatNotasComponent;

  agregarNota(nota: { texto: string; menciones: string[] }): void {
    const id = this.threadIdAbierto;
    if (!id || this.notasGuardando) return;
    this.notasGuardando = true;
    this.errorNota = false;
    this.atencionSrv
      .agregarNota(id, nota.texto, nota.menciones)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (creada) => {
          // Si ya se abrió otro chat, no se pisa su estado.
          if (this.threadIdAbierto !== id) return;
          this.notasGuardando = false;
          if (creada) this.notas = [...this.notas, creada];
          this.cuadroNotas?.limpiar();
        },
        error: () => {
          if (this.threadIdAbierto !== id) return;
          this.notasGuardando = false;
          this.errorNota = true;
        },
      });
  }

  reintentarNotas(): void {
    this.cargarNotas(false);
  }

  private reiniciarNotas(): void {
    this.notas = [];
    this.notasError = false;
    this.errorNota = false;
    this.notasGuardando = false;
    this.notasCargando = false;
    if (this.notasAbiertas && this.puedeVerNotas) this.cargarNotas(false);
  }

  /** En silencio (refresco) no muestra «Cargando…» ni borra lo que hay si falla. */
  private cargarNotas(enSilencio: boolean): void {
    const id = this.threadIdAbierto;
    if (!this.atencion || !id) return;
    if (!enSilencio) {
      this.notasCargando = true;
      this.notasError = false;
    }
    this.atencionSrv
      .hilo(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (h) => {
          if (this.threadIdAbierto !== id) return;
          this.notasCargando = false;
          if (!(enSilencio && this.notasGuardando)) this.notas = h.notas || [];
        },
        error: () => {
          if (this.threadIdAbierto !== id) return;
          this.notasCargando = false;
          if (!enSilencio) this.notasError = true;
        },
      });
  }

  // ─── Atención: quién soy, el equipo y el resumen ───

  /** Pide quién es el usuario y su equipo. Un fallo deja la bandeja como estaba (sin atención). */
  private cargarAtencion(): void {
    this.atencionSrv
      .yo()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (yo) => {
          this.atencion = true;
          this.coordina = !!yo.coordina;
          this.esAdmin = !!yo.esAdmin;
          this.estado = typeof yo.estado === "string" && yo.estado ? yo.estado : "disponible";
          this.atencionSrv
            .estados()
            .pipe(takeUntil(this.destroy$))
            .subscribe({ next: (e) => (this.estadosPropios = e?.propios || []), error: () => (this.estadosPropios = []) });
          this.miNombre = yo.nombre || "";
          this.cupoAyuda = esCupoAyuda(yo.cupoAyuda) ? yo.cupoAyuda : undefined;
          this.objetivoRespuesta = minutosObjetivo(yo.minutosSinResponder);
          this.fijados = Array.isArray(yo.fijados) ? yo.fijados : [];
          this.cargarSesionesBot();
          this.cargarEtiquetasContacto();
          this.cargarCatalogos();
          this.cargarEquipo();
          if (this.coordina) this.cargarResumen();
          this.cargarCuentas(true);
          this.cargarColas();
          this.resolverVistaPendiente();
        },
        error: () => this.resolverVistaPendiente(),
      });
  }

  /**
   * El equipo de atención (filtro de asesor, «Pasar», menciones, colas). Con la lista «Quién atiende chats»
   * (ticket 1662) el servidor manda solo a los marcados. Un fallo conserva el equipo anterior.
   */
  private cargarEquipo(): void {
    this.atencionSrv
      .equipo()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (equipo) => {
          this.asesores = equipo;
          this.equipo = equipo.map((m) => ({ email: m.email, nombre: m.nombre, rol: m.rol }));
          this.armarEquipoPasar();
        },
        error: () => undefined,
      });
  }

  /**
   * Ticket 1662: todo el equipo con su marca, para la tarjeta «Quién atiende chats» (solo el administrador la ve).
   * Ticket 1661: también quien coordina, para el paso 1 de la puesta en marcha (el servidor lo permite: GET coordina).
   */
  cargarAsesores(): void {
    if (!this.atencion || !this.coordina || this.asesoresCargando) return;
    this.asesoresCargando = true;
    this.asesoresError = false;
    this.atencionSrv
      .asesores()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (datos) => {
          this.asesoresCargando = false;
          this.asesoresConfig = datos;
        },
        error: () => {
          this.asesoresCargando = false;
          this.asesoresError = true;
        },
      });
  }

  /**
   * Ticket 1662: guarda quién atiende chats. Al guardar se recargan el equipo y el resumen, para que las listas y
   * el contador de asesores disponibles coincidan con lo marcado.
   */
  guardarAsesores(asesores: AsesorMarcado[]): void {
    if (this.guardandoAsesores) return;
    this.guardandoAsesores = true;
    this.asesoresGuardados = false;
    this.errorAsesores = "";
    this.atencionSrv
      .guardarAsesores(asesores)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (datos) => {
          this.guardandoAsesores = false;
          this.asesoresGuardados = true;
          this.asesoresConfig = datos;
          this.cargarEquipo();
          this.cargarResumen(true);
        },
        error: (err) => {
          this.guardandoAsesores = false;
          this.errorAsesores = this.mensajeDe(err, "notificaciones.bandeja.asesores.errorGuardar");
        },
      });
  }

  /**
   * Ticket 1670: «Sin responder» de la lista con la cuenta del servidor (las mismas reglas de Equipo y solo los
   * chats que esta persona ve), para los canales de su bandeja. Como mucho cada `minMs`; `forzar` no espera. Si
   * falla, se conserva la última cifra y, si nunca llegó, la lista cuenta lo cargado.
   */
  private cargarCuentas(forzar = false, minMs = CUENTAS_MIN_MS): void {
    if (!this.atencion || !this.canales.length) return;
    if (!forzar && Date.now() - this.ultimaCuenta < minMs) return;
    if (this.cuentasSub && !this.cuentasSub.closed && !forzar) return;
    this.ultimaCuenta = Date.now();
    const canales = [...this.canales];
    this.cuentasSub?.unsubscribe();
    this.cuentasSub = this.atencionSrv
      .cuentas(canales)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          const por = (r && r.porCanal) || {};
          const n = canales.reduce((t, c) => t + (Number.isFinite(por[c]) ? Number(por[c]) : 0), 0);
          this.sinResponderServidor = Number.isFinite(n) ? n : null;
        },
        error: () => undefined,
      });
  }

  /**
   * Colas, para todos. Un fallo conserva las anteriores; si la lista no cambió se conserva el mismo
   * arreglo, para no recrear lo que reciben los componentes hijos.
   */
  private cargarColas(): void {
    if (!this.atencion) return;
    this.atencionSrv
      .colas()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.colasCargadas = true;
          const firma = JSON.stringify(res);
          if (firma === this.colasFirma) return;
          this.colasFirma = firma;
          this.colas = res.colas.map((c) => normalizarCola(c));
          this.colasActivas = this.colas.filter((c) => c.activa).map((c) => ({
            id: c.id as string,
            nombre: c.nombre,
            activa: true,
            enHorario: c.enHorario,
          }));
          this.lineasCola = res.lineas;
          // Si la cola filtrada ya no existe, el filtro se suelta.
          if (this.cola && !this.colas.some((c) => c.id === this.cola)) this.cola = null;
        },
        error: () => undefined,
      });
  }

  private traducir(clave: string): string {
    return this.translate.instant(clave);
  }

  /**
   * Quien coordina: cifras y carga por asesor. Un fallo conserva las cifras anteriores. Solo se pide con la
   * pestaña Equipo abierta (es lo único que lo usa) y el refresco de la lista lo pide como mucho cada 30 s;
   * `forzar` (entrar a Equipo, guardar, reintentar) no espera.
   */
  private cargarResumen(forzar = false): void {
    if (!this.atencion || !this.coordina || (this.vista !== "equipo" && this.vista !== "ajustes")) return;
    if (!forzar && Date.now() - this.ultimoResumen < RESUMEN_MIN_MS) return;
    this.ultimoResumen = Date.now();
    if (!this.resumen) this.resumenCargando = true;
    this.atencionSrv
      .resumen()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.resumen = r;
          this.resumenCargando = false;
          this.resumenError = false;
          this.armarEquipoPasar();
        },
        error: () => {
          this.resumenCargando = false;
          this.resumenError = true;
        },
      });
  }

  reintentarResumen(): void {
    this.cargarResumen(true);
  }

  /**
   * Ticket 1671: se abrió «Pasar». Quien coordina pide el resumen de fondo (como mucho cada 30 s) para ver el estado
   * y los chats abiertos de cada asesor junto a su nombre. Quien no coordina ve solo los nombres (el servidor no le
   * da el estado ni la carga del equipo).
   */
  alAbrirPasar(): void {
    if (!this.atencion || !this.coordina) return;
    if (Date.now() - Math.max(this.ultimoResumenPasar, this.ultimoResumen) < RESUMEN_MIN_MS && this.resumen) return;
    this.ultimoResumenPasar = Date.now();
    this.atencionSrv
      .resumenDeFondo()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.resumen = r;
          this.armarEquipoPasar();
        },
        error: () => undefined,
      });
  }

  /**
   * El equipo de «Pasar» con estado y chats abiertos. El estado sale del resumen (lo más reciente) o del equipo; los
   * chats, del resumen (sin fila en el resumen = 0). Sin resumen, sin cifra; quien no coordina, solo nombres.
   */
  private armarEquipoPasar(): void {
    if (!this.coordina) {
      this.equipoPasar = this.equipo;
      return;
    }
    const norm = (e: string) => (e || "").trim().toLowerCase();
    const estados = new Map<string, EstadoAsesor>();
    for (const a of this.asesores) if (a.estado) estados.set(norm(a.email), a.estado);
    const carga = new Map<string, number>();
    for (const f of this.resumen?.porAsesor || []) {
      carga.set(norm(f.email), f.chats || 0);
      if (f.estado) estados.set(norm(f.email), f.estado);
    }
    const conResumen = !!this.resumen;
    this.equipoPasar = this.equipo.map((m) => {
      const k = norm(m.email);
      const estado = estados.get(k);
      return {
        ...m,
        ...(estado ? { estado } : {}),
        ...(conResumen ? { chatsAbiertos: carga.get(k) || 0 } : {}),
      };
    });
  }

  verMas(): void {
    if (!this.carga || this.cargandoMas) return;
    this.cargandoMas = true;
    this.cargaSub?.unsubscribe();
    this.eventosEnCarga = [];
    this.cargaSub = this.bandeja
      .verMasWhatsapp(this.carga)
      .pipe(takeUntil(this.destroy$))
      .subscribe((carga) => {
        // La página se sumó a la carga de cuando se pidió: los eventos de mientras tanto se vuelven a aplicar.
        this.carga = this.conEventosEnCarga(carga);
        this.cargandoMas = false;
        this.actualizarSeleccion();
        // Llegaron eventos en vivo mientras se traía la página: se confirma con un refresco en silencio.
        this.seguirConfirmacionPendiente();
      });
  }

  reintentar(): void {
    this.cargar(false);
  }

  /** Líneas y equipo del comercio. Si falla, la bandeja sigue sin selector de número. */
  private cargarLineas(): void {
    this.lineasService
      .listar()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.lineas = res.lines;
          if (!this.asesores.length) {
            this.equipo = res.equipo;
            this.armarEquipoPasar();
          }
        },
        error: () => undefined,
      });
  }

  /**
   * Canales del menú «Mensajes» del usuario, y de ellos los conectados. La lista de conexiones se pide una
   * sola vez; si no llega, se consultan todos los autorizados (un canal sin cuenta devuelve vacío).
   */
  private elegirCanalesYCargar(): void {
    const autorizados = this.canalesAutorizados();
    const redes = autorizados.filter((c) => c !== "whatsapp");
    if (!redes.length) {
      this.canales = autorizados;
      this.cargarLineasSiHayWhatsapp();
      this.cargar(false);
      return;
    }
    this.meta
      .obtenerConexiones()
      .pipe(takeUntil(this.destroy$))
      .subscribe((conexiones) => {
        this.conexiones = conexiones;
        this.canales = autorizados.filter(
          (c) => c === "whatsapp" || !conexiones || (conexiones[c]?.estado ?? "sin_conectar") !== "sin_conectar",
        );
        // Ticket 1660: los canales del rol sin conectar se ofrecen en la lista, para conectarlos en Canales de atención.
        this.canalesSinConectar = conexiones ? autorizados.filter((c) => !this.canales.includes(c)) : [];
        this.cargarLineasSiHayWhatsapp();
        this.cargar(false);
      });
  }

  /** Las líneas son datos del canal WhatsApp: solo se piden si el usuario lo tiene en su menú. */
  private cargarLineasSiHayWhatsapp(): void {
    if (this.multiNumero && this.canales.includes("whatsapp")) this.cargarLineas();
  }

  /**
   * Los buzones que el rol de este usuario ve hoy, en el orden de los filtros. Ticket 1660: con la bandeja los
   * canales ya no se dibujan en el menú, así que se leen de los permisos con la misma regla (TikTok con su bandera).
   */
  private canalesAutorizados(): CanalBandeja[] {
    const permitidos = new Set(this.nav.canalesAutorizados());
    return CANALES_BANDEJA.filter((c) => permitidos.has(c));
  }

  /**
   * Trae la lista. En silencio (refresco) no muestra «Cargando…», no pisa lo que ya hay si todo falla y,
   * si un canal falla, conserva sus chats de la carga anterior en vez de hacerlos desaparecer.
   */
  private cargar(enSilencio: boolean, soloLista = false): void {
    // «Ver más» en curso: no se le quita la carga de las manos; el siguiente refresco lo recoge.
    if (enSilencio && this.cargandoMas) return;
    if (!enSilencio) this.cargando = true;
    this.cargaSub?.unsubscribe();
    if (!soloLista) this.ultimoRefrescoCompleto = Date.now();
    // Esta carga ya trae lo que un refresco en vivo pendiente iba a pedir, y lo que ya se aplicó en memoria.
    this.recargaEnVivoPendiente = false;
    this.eventosEnCarga = [];
    const previa = this.carga;
    this.cargaSub = this.bandeja
      .cargar(this.canales, previa?.paginasWhatsapp ?? 1)
      .pipe(takeUntil(this.destroy$))
      .subscribe((nueva) => {
        const lista = enSilencio && previa ? this.conservarCaidos(previa, nueva) : nueva;
        this.carga = this.conEventosEnCarga(lista);
        this.cargando = false;
        this.actualizarSeleccion();
        this.abrirPendiente();
        if (enSilencio && !soloLista) this.repetirBusquedaServidor();
        // Llegaron eventos mientras esta carga iba en camino: otra confirmación, en su turno.
        this.seguirConfirmacionPendiente();
      });
    if (soloLista) return;
    // El resumen, la cifra de «Sin responder» y las notas se refrescan junto con la lista.
    this.cargarResumen();
    this.cargarCuentas(!enSilencio, CUENTAS_SONDEO_MS);
    this.cargarColas();
    if (this.notasAbiertas && enSilencio) this.cargarNotas(true);
  }

  private conservarCaidos(previa: CargaBandeja, nueva: CargaBandeja): CargaBandeja {
    if (!nueva.canalesCaidos.length) return nueva;
    const caidosPrevios = previa.conversaciones.filter((c) => nueva.canalesCaidos.includes(c.canal));
    const whatsappCaido = nueva.canalesCaidos.includes("whatsapp");
    return {
      ...nueva,
      conversaciones: mezclar([nueva.conversaciones, caidosPrevios]),
      paginasWhatsapp: whatsappCaido ? previa.paginasWhatsapp : nueva.paginasWhatsapp,
      hayMasWhatsapp: whatsappCaido ? previa.hayMasWhatsapp : nueva.hayMasWhatsapp,
    };
  }

  /**
   * Tras refrescar, el chat abierto sigue abierto. En WhatsApp se toma su dato nuevo (por ejemplo, otro
   * dueño); en redes se deja el mismo objeto, porque el detalle recarga la conversación cada vez que su
   * `hilo` cambia y pisaría lo que el asesor está escribiendo.
   */
  private actualizarSeleccion(): void {
    const abierta = this.seleccion;
    if (!abierta) return;
    const nueva = this.conversaciones.find((c) => c.clave === abierta.clave);
    if (!nueva) return;
    if (abierta.canal === "whatsapp") {
      this.seleccion = nueva;
      return;
    }
    // Redes: mismo objeto de `hilo`; solo se pone al día el dueño (el detalle lo recibe como entrada).
    const antes = (abierta.dueno?.email || "").toLowerCase();
    const ahora = (nueva.dueno?.email || "").toLowerCase();
    if (antes !== ahora) {
      abierta.origen.owner = nueva.dueno || null;
      this.seleccion = { ...abierta, dueno: nueva.dueno };
    }
    // D-728: cerrado, motivo y etiquetas también se ponen al día sin cambiar el objeto de `hilo`.
    const actual = this.seleccion as typeof abierta;
    const etNuevas = (nueva.etiquetas || []).join("|");
    if (!!actual.cerrado !== !!nueva.cerrado || (actual.motivoCierre || "") !== (nueva.motivoCierre || "") || (actual.etiquetas || []).join("|") !== etNuevas) {
      abierta.origen.cerrado = !!nueva.cerrado;
      abierta.origen.motivoCierre = nueva.motivoCierre || null;
      abierta.origen.etiquetas = nueva.etiquetas || [];
      this.seleccion = { ...actual, cerrado: nueva.cerrado, motivoCierre: nueva.motivoCierre, etiquetas: nueva.etiquetas };
    }
  }

  private leerUsuario(): Record<string, unknown> {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return u && typeof u === "object" ? u : {};
    } catch {
      return {};
    }
  }
}

/** Lo mínimo de una fila para saber si un evento en vivo es suyo. */
function chatEnVivoDe(c: ConversacionResumen): ChatAbiertoEnVivo {
  return c.canal === "whatsapp"
    ? { canal: "whatsapp", hash: c.origen.phoneHash, lineId: c.lineId || null, threadId: c.threadId || null }
    : { canal: c.canal, hash: c.origen.identidadHash, threadId: c.threadId || null };
}

/**
 * Aplica un evento en vivo a la fila que ya está en la lista y la reordena por hora, como la carga. No agrega
 * filas: las nuevas llegan con la confirmación. Si el evento coincide con más de una fila (el mismo cliente en
 * dos números sin línea en el evento), no toca nada.
 *
 * `completo` dice si con esto la fila ya quedó como la dejaría el servidor; si no (fila nueva, varias
 * coincidencias, sin texto, estado o etiquetas que el evento no trae completos), hay que confirmar por HTTP.
 * Se puede volver a aplicar el mismo evento sin efecto doble (la insignia solo sube con un mensaje más nuevo).
 */
function aplicarEventoEnVivo(
  carga: CargaBandeja,
  e: EventoChatEnVivo,
  claveAbierta: string | null,
): { carga: CargaBandeja; completo: boolean } {
  const indices: number[] = [];
  carga.conversaciones.forEach((c, i) => {
    if (eventoEsDelChat(e, chatEnVivoDe(c))) indices.push(i);
  });
  // «nota» no cambia nada de la lista.
  const sinLista = e.motivo === "nota" && !e.puestaAlDia;
  if (indices.length !== 1) return { carga, completo: sinLista };
  const actual = carga.conversaciones[indices[0]];
  const abierta = actual.clave === claveAbierta;
  const cambios: Partial<ConversacionBaseEnVivo> = {};
  let completo = !e.puestaAlDia;
  const hora = e.hora && Number.isFinite(Date.parse(e.hora)) ? e.hora : null;
  const horaMs = hora ? Date.parse(hora) : 0;
  const actualMs = Date.parse(actual.ultimoEn) || 0;

  if (e.motivo === "entrante" || e.motivo === "saliente") {
    // Sin texto (la puesta al día no lo trae) la fila no se mueve: la confirmación la ordena con su texto.
    if (hora && e.textoCorto !== null && horaMs >= actualMs) {
      cambios.ultimoEn = hora;
      cambios.ultimaDireccion = e.motivo === "entrante" ? "inbound" : "outbound";
      cambios.resumen = e.textoCorto;
      // Ticket 1404: un mensaje del cliente abre otra vez la ventana de 24 h (la fila guarda cuándo escribió).
      if (e.motivo === "entrante") cambios.ultimoEntranteEn = hora;
      // «Sin responder» del hilo de atención (solo si la fila lo trae): un mensaje del cliente lo marca, como hace
      // el servidor. Un saliente lo apaga en el servidor, sea de una persona o de Opttia, pero si Opttia pasa el
      // chat a un asesor el servidor lo vuelve a poner: por eso no se adivina aquí y lo dice la confirmación.
      // Un chat cerrado que el cliente reabre al escribir llega con estado «abierto».
      const quedaCerrado = e.estado === "cerrado" || (e.estado !== "abierto" && !!actual.cerrado);
      if (actual.sinResponderDesde !== undefined && !quedaCerrado) {
        if (e.motivo === "entrante") {
          if (!actual.sinResponderDesde) cambios.sinResponderDesde = hora;
        } else if (actual.sinResponderDesde) {
          completo = false;
        }
      }
    } else if (!hora || e.textoCorto === null) {
      // Con hora vieja (la fila ya trae algo más nuevo) no hay nada que confirmar.
      completo = false;
    }
    if (e.motivo === "entrante" && !abierta && e.noLeidos === null && actual.canal === "whatsapp") {
      // WhatsApp no manda su cuenta de no leídos: se suma uno (solo con un mensaje más nuevo que la fila) y
      // la confirmación trae la cifra del servidor.
      if (hora && e.textoCorto !== null && horaMs > actualMs) cambios.sinLeer = (actual.sinLeer || 0) + 1;
      completo = false;
    }
  } else if (e.motivo === "dueno") {
    cambios.dueno = e.asesor ? { email: e.asesor.email, nombre: e.asesor.nombre || e.asesor.email } : undefined;
    // El reparto también puede cambiar la cola, que el evento no trae.
    completo = false;
  } else if (e.motivo !== "nota") {
    // estado (cierre o reapertura), leido, etiquetas o un motivo desconocido: lo que el evento trae se aplica,
    // el resto (motivo del cierre, etiquetas, no leídos de WhatsApp) llega con la confirmación.
    completo = false;
  }
  if (e.estado === "cerrado" || e.estado === "abierto") {
    const cerrado = e.estado === "cerrado";
    if (!!actual.cerrado !== cerrado) {
      cambios.cerrado = cerrado;
      if (!cerrado) cambios.motivoCierre = undefined;
      // Cerrar deja el chat sin dueño.
      if (cerrado && e.motivo === "estado") cambios.dueno = undefined;
    }
  }
  // El chat abierto no muestra insignia: el detalle lo marca como leído.
  if (e.noLeidos !== null && !abierta) cambios.sinLeer = e.noLeidos;
  if (!Object.keys(cambios).length) return { carga, completo };

  const nueva = { ...actual, ...cambios } as ConversacionResumen;
  if ("dueno" in cambios || "cerrado" in cambios) {
    // El detalle lee el dueño y el cierre del hilo original: se pone al día una copia (nunca el mismo objeto).
    const dueno = nueva.dueno || null;
    const cerrado = !!nueva.cerrado;
    if (nueva.canal === "whatsapp") {
      nueva.origen = { ...nueva.origen, owner: dueno, cerrado, motivoCierre: cerrado ? nueva.origen.motivoCierre : null };
    } else {
      // Mismo cambio, otro tipo de hilo (redes).
      nueva.origen = { ...nueva.origen, owner: dueno, cerrado, motivoCierre: cerrado ? nueva.origen.motivoCierre : null };
    }
  }
  const lista = carga.conversaciones.slice();
  lista[indices[0]] = nueva;
  return { carga: { ...carga, conversaciones: mezclar([lista]) }, completo };
}

/** Campos de la fila que un evento en vivo puede cambiar. */
interface ConversacionBaseEnVivo {
  ultimoEn: string;
  ultimaDireccion: "inbound" | "outbound";
  resumen: string;
  sinLeer: number;
  dueno: DuenoChat | undefined;
  cerrado: boolean;
  motivoCierre: string | undefined;
  sinResponderDesde: string | null | undefined;
  ultimoEntranteEn: string | undefined;
}

/** Ticket 1671: el cupo de la ayuda de Opttia tiene la forma esperada (números o null los dos). */
export function esCupoAyuda(c: unknown): c is CupoAyuda {
  if (!c || typeof c !== "object") return false;
  const { restantes, tope } = c as CupoAyuda;
  const ok = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);
  return ok(restantes) && ok(tope) && (restantes === null) === (tope === null);
}

/** Ticket 1303: minutos del objetivo de respuesta tal como llegan (entero >= 0; 0 = sin objetivo), o null si no sirven. */
export function minutosObjetivo(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}
