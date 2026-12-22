import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";

import {
  LineaResumen,
  ColaAtencion,
  ColaBasica,
  EtiquetaChat,
  MessagingLine,
  MiembroAtencion,
  MiembroEquipo,
} from "../../../../../shared/services/messaging/messaging.models";
import { inicialesDe, tonoDe } from "../../../inbox-core/iniciales";
import { mapaDeEquipo, nombreConMapa } from "../../../inbox-core/chat-dueno/nombre-asesor";
import { textoHumanoDePlantilla } from "../../../whatsapp-inbox/components/whatsapp-thread-list/plantillas-humanas";
import { CANAL_BANDEJA_ICONO, CANAL_BANDEJA_LABEL } from "../../bandeja.canales";
import {
  ASESOR_SIN_ASIGNAR,
  CanalBandeja,
  ConversacionResumen,
  FILTRO_BANDEJA_VACIO,
  FiltroBandeja,
} from "../../bandeja.models";
import { MarcaEtiqueta, marcasDe } from "../../bandeja.catalogos";
import {
  HORAS_VENTANA_POR_VENCER,
  MINUTOS_ESPERA_LARGA,
  colaIdDe,
  contarSinResponder,
  esEnCurso,
  esEsperaLarga,
  esNuevo,
  esEnBot,
  esPospuesto,
  esVentanaPorVencer,
  ventanaCerrada,
  esperaDeFila,
  esperaDesdeMs,
  filtrar,
  mezclar,
  normalizarTexto,
  PREFIJO_CUENTA,
  telefonoDe,
} from "../../bandeja.util";
import { textoMinutos } from "../bandeja-informes/bandeja-informes.util";

/**
 * Lo que la lista recuerda al volver (de un pedido, por ejemplo): sus filtros locales. La búsqueda no va: puede
 * ser el número o el nombre de un cliente, y lo guardado solo lleva claves internas.
 */
export type FiltroListaGuardado = Partial<
  Pick<
    FiltroBandeja,
    "canal" | "lineId" | "sinResponder" | "mios" | "nuevos" | "enCurso" | "esperaLarga" | "ventanaPorVencer"
    | "estado" | "etiqueta"
  >
>;

/** Una fila ya lista para pintar: se arma una vez por cambio de datos o de filtro, no en cada ciclo. */
interface FilaVista {
  conversacion: ConversacionResumen;
  /** Nombre del contacto; sin nombre, su número enmascarado (WhatsApp) o «Contacto de <canal>». */
  nombre: string;
  /** Iniciales del nombre; sin nombre, las dos últimas cifras del número (WhatsApp). Vacío = ícono del canal. */
  iniciales: string;
  /** Tono del avatar (0 a 5): el mismo cliente, el mismo color. */
  tono: number;
  /** Número enmascarado bajo el nombre (solo WhatsApp con nombre: sin nombre, el número ya es el título). */
  numero: string;
  /** Quién atiende y cola, en una sola línea; vacío = no se pinta. */
  meta: string;
  /** El chat tiene dueño (ícono de persona); si no, solo la cola (ícono de cola). */
  metaPersona: boolean;
  hora: string;
  resumen: string;
  canalLabel: string;
  canalIcono: string;
  /** Etiquetas del chat que siguen en el catálogo (D-728). */
  etiquetas: MarcaEtiqueta[];
  /** Motivo del cierre; vacío si el chat está abierto. */
  motivo: string;
  /** Ticket 1671: fecha y quién cerró («03/12/2026 · Ana López»); vacío si no se sabe o está abierto. */
  cierreDetalle: string;
  /**
   * Ticket 1663: hace cuánto espera respuesta («hace 12 min»); vacío si no espera, si la fila no lo sabe o si ya se
   * pinta la espera del ticket 1303 (`espera`, con objetivo de respuesta), para no decirlo dos veces.
   */
  esperaHace: string;
  /** Ticket 1671: el chat que se abrió desde Informes; va de primero y resaltado. */
  fijada: boolean;
  /** …y no cumple los filtros puestos (se muestra igual). */
  fueraDeFiltro: boolean;
  /** Ticket 1303: «Esperando 12 min» mientras el cliente espera respuesta; vacío = no se pinta. */
  espera: string;
  /** …y ya pasó el objetivo de respuesta (tono de aviso); `esperaTitulo` lo dice con palabras. */
  esperaTarde: boolean;
  esperaTitulo: string;
  /** Ticket 1663: «Vuelve el 22/12 9:00» mientras está pospuesto; vacío = no. */
  pospuestoTexto: string;
  prioridad: "alta" | "baja" | "";
  /** Ticket 1663: fijado arriba por esta persona (no confundir con `fijada`, la de Informes). */
  anclada: boolean;
  /** Ticket 1663: la ventana de 24 h cerró, solo admite plantilla. */
  ventanaCerrada: boolean;
  /** Ticket 1663: nombre del número (línea) por el que escribe, si el comercio tiene varios. */
  lineaNombre: string;
  /** Ticket 1663: marcado para una acción en bloque. */
  marcada: boolean;
}

/** Ticket 1671: una opción del filtro «Cerró» (correo en minúsculas o «sistema»). */
export interface OpcionCierrePor {
  valor: string;
  nombre: string;
}

/** Valor de `cerradoPor` en el cierre automático por inactividad. */
const CIERRE_SISTEMA = "sistema";

const LARGO_RESUMEN = 60;

/** Filtros que viven dentro de «Filtros» (cerrado no se ven): cada uno sale como chip mientras está puesto. */
export type TipoFiltroOculto = "asesor" | "cola" | "etiqueta" | "etiquetaContacto" | "linea";

/** Chip «Filtrando por» de un filtro puesto (ticket 1670), con lo que hace falta para quitarlo. */
export interface ChipFiltro {
  tipo: TipoFiltroOculto;
  /** Etiqueta del filtro ya traducida («Asesor», «Cola»…). */
  etiqueta: string;
  /** Valor legible: el nombre del asesor, de la cola, de la etiqueta o del número. */
  valor: string;
}

/**
 * Lista de la bandeja única (columna izquierda): una fila por conversación de cualquier canal, con su
 * distintivo de canal, el número de WhatsApp si hay varios, el dueño y los no leídos. Solo presenta y
 * filtra lo que le pasan: no llama a ningún servicio. Quien la aloja carga los datos y abre el chat.
 *
 * Filtros: canal, número, «Sin responder», «Míos», «Nuevos», «En curso», «+15 min», «Ventana por vencer» y
 * búsqueda por nombre. Todos locales, sobre lo cargado.
 */
@Component({
  selector: "app-bandeja-lista",
  templateUrl: "./bandeja-lista.component.html",
  styleUrls: ["./bandeja-lista.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaListaComponent implements OnChanges, AfterViewChecked, OnDestroy {
  @Input() conversaciones: ConversacionResumen[] = [];
  /** Canales que el usuario puede ver y están conectados: son los chips del filtro. */
  @Input() canalesDisponibles: CanalBandeja[] = [];
  @Input() canalesCaidos: CanalBandeja[] = [];
  /**
   * Ticket 1660: canales que el rol puede ver pero no están conectados. Se ofrecen junto a los filtros para
   * conectarlos en Integraciones › Canales de atención (solo llega lleno si la persona puede abrir esa pantalla).
   */
  @Input() canalesSinConectar: CanalBandeja[] = [];
  @Input() rutaConectar = "";
  @Input() cargando = false;
  /** Ningún canal pedido pudo cargarse. */
  @Input() errorCarga = false;
  @Input() hayMas = false;
  @Input() cargandoMas = false;
  /** Clave de la conversación abierta. */
  @Input() claveSeleccion: string | null = null;
  /** Bandera `whatsappMultiNumero`: habilita el selector de número y el chip del número en cada fila. */
  @Input() multiNumero = false;
  @Input() lineas: MessagingLine[] = [];
  @Input() esAdministrador = false;
  @Input() miEmail = "";
  /** Bandeja con atención multiagente (D-725): «Míos» siempre visible y el filtro «Sin asignar» por asesor. */
  @Input() atencion = false;
  /** Quien coordina ve el filtro por asesor. */
  @Input() coordina = false;
  @Input() asesores: MiembroAtencion[] = [];
  /** Asesor elegido: lo manda quien aloja la lista (también lo cambia la pestaña Equipo). */
  @Input() asesor: string | null = null;

  /** [D-727] Colas del comercio (campo estable de quien aloja la lista); sin colas no hay filtro ni nombre. */
  @Input() colas: Array<ColaBasica & Partial<ColaAtencion>> = [];
  /** Cola elegida: la manda quien aloja la lista (también la cambia la pestaña Equipo). */
  @Input() cola: string | null = null;

  /** [D-728] Catálogo de etiquetas (campo estable de quien aloja); sin él no hay filtro ni marcas. */
  @Input() etiquetasCat: EtiquetaChat[] = [];

  /** Equipo del comercio: la fila dice «Atiende Ana López» aunque el chat haya guardado el correo. */
  @Input() equipo: MiembroEquipo[] = [];

  /**
   * Resultados de la búsqueda en el servidor (WhatsApp, últimos 90 días) para `busquedaServidor`. Se suman a lo
   * cargado mientras la búsqueda sea esa misma; los demás filtros se les aplican igual.
   */
  @Input() resultadosBusqueda: ConversacionResumen[] = [];
  @Input() busquedaServidor = "";
  @Input() buscandoServidor = false;

  /**
   * Ticket 1670: «Sin responder» que cuenta el servidor con las reglas de Equipo y lo que esta persona ve (todos
   * los chats con hilo de atención de sus canales, cargados o no). null = no se sabe (servidor viejo, sin bandeja o
   * falló): la cifra sale de lo cargado, como antes.
   */
  @Input() sinResponderServidor: number | null = null;

  /**
   * Ticket 1303: minutos del objetivo de respuesta (de `/atencion/yo`). Con objetivo, cada chat que espera respuesta
   * dice cuánto lleva esperando y cambia de tono al pasarlo. 0 o null (sin objetivo o servidor viejo) = no se muestra.
   */
  @Input() objetivoRespuesta: number | null = null;

  /** Filtros que la lista tenía al salir de la bandeja. Se aplican una vez, cuando existe cada opción. */
  @Input() filtroInicial: FiltroListaGuardado | null = null;

  /**
   * Ticket 1671: chat abierto con «Abrir chat» de Informes. Se muestra de primero y resaltado aunque no cumpla los
   * filtros o no esté en lo cargado, hasta que se abra otro chat. null = ninguno.
   */
  @Input() fijada: ConversacionResumen | null = null;

  /** Ticket 1663: `phoneHash` de los chats que Opttia atiende hoy (solo lectura); vacío = no se sabe. */
  @Input() sesionesBot: ReadonlySet<string> = new Set<string>();
  /** Ticket 1663: hilos que esta persona fijó arriba. */
  @Input() fijados: string[] = [];
  /** Ticket 1663: quien coordina puede marcar chats y hacer acciones en bloque. */
  @Input() esCoordinador = false;
  /** Ticket 1663: cifras de hoy de esta persona (respondidos, cerrados, pasados, pospuestos). */
  @Input() resumenDia: { respondidos: number; cerrados: number; pasados: number; pospuestos: number } | null = null;
  /** Ticket 1663: motivos de cierre del comercio (para «Cerrar» en bloque). */
  @Input() motivosCierre: string[] = [];
  /** Ticket 1664: nombres de las etiquetas de contacto (catálogo de Clientes) y los hilos del cliente con la elegida. */
  @Input() etiquetasContactoCat: string[] = [];
  @Input() hilosEtiquetaContacto: ReadonlySet<string> | null = null;
  @Input() etiquetaContactoLimitada = false;
  @Output() etiquetaContactoChange = new EventEmitter<string | null>();
  @Output() masivaHecha = new EventEmitter<void>();

  @Output() colaChange = new EventEmitter<string | null>();
  @Output() asesorChange = new EventEmitter<string | null>();
  @Output() seleccionar = new EventEmitter<ConversacionResumen>();
  @Output() verMas = new EventEmitter<void>();
  @Output() reintentar = new EventEmitter<void>();
  /** Texto de búsqueda (sin esperar): quien aloja decide si pregunta también al servidor. */
  @Output() busquedaChange = new EventEmitter<string>();
  /** Cada cambio de filtro hecho por la persona, para recordarlo al volver. */
  @Output() filtroChange = new EventEmitter<FiltroListaGuardado>();

  filtro: FiltroBandeja = { ...FILTRO_BANDEJA_VACIO };
  filas: FilaVista[] = [];
  opcionesLinea: LineaResumen[] = [];
  sinResponderCount = 0;
  hayDuenos = false;
  avisoCaidos = "";
  /** Cuántos chats cerrados hay en lo cargado; con 0 el estado vacío de «Cerrados» lo dice. */
  cerradosCount = 0;
  /** «Sin responder» cuenta solo lo cargado: con más páginas de WhatsApp por traer dice «3+». */
  sinResponderTexto = "";
  /** Puede haber chats sin cargar que cumplan los filtros (quedan páginas de WhatsApp). */
  puedeHaberMas = false;
  /** La cifra de «Sin responder» puede quedarse corta (lleva «+»). */
  sinResponderMas = false;
  /** Ticket 1663: cifra de «Nuevos» (sale de lo cargado: con más páginas por traer dice «3+»); vacío = 0. */
  nuevosTexto = "";
  /** Ticket 1663: cifras de «En curso» y «+15 min», igual que «Nuevos» (de lo cargado, con «+»); vacío = 0. */
  enCursoTexto = "";
  esperaLargaTexto = "";
  readonly minutosEsperaLarga = MINUTOS_ESPERA_LARGA;
  /** Ticket 1663: cifras de «En bot» y «Pospuestos» (de lo cargado); vacío = 0. */
  enBotTexto = "";
  pospuestosTexto = "";
  /** Ticket 1663: marcar chats para una acción en bloque (solo quien coordina). */
  modoSeleccion = false;
  marcados = new Set<string>();
  marcadosLista: string[] = [];
  /** Ticket 1404: cifra de «Ventana por vencer» (de lo cargado, como «Nuevos»); vacío = 0. */
  ventanaTexto = "";
  /** Ticket 1404: horas del umbral, para la ayuda del botón. */
  readonly horasVentanaPorVencer = HORAS_VENTANA_POR_VENCER;
  /** Cuántos de asesor, etiqueta, cola y número están puestos (cifra del botón «Filtros»). */
  filtrosActivos = 0;
  filtrosAbiertos = false;
  /** Chips «Filtrando por» de asesor, cola, etiqueta y número (se arman al recalcular, no en cada pintado). */
  chipsFiltro: ChipFiltro[] = [];
  /** Opciones del filtro por asesor, con el nombre resuelto (nunca el correo como nombre). */
  opcionesAsesor: Array<{ email: string; nombre: string }> = [];
  /** Ticket 1671: motivos y personas que cerraron entre los chats cerrados cargados (filtros de «Cerrados»). */
  opcionesMotivoCierre: string[] = [];
  opcionesCierrePor: OpcionCierrePor[] = [];
  /** Cuántos filtros de «Cerrados» están puestos (para «Quitar filtros»). */
  filtrosCierreActivos = 0;
  readonly cierreSistema = CIERRE_SISTEMA;

  private mapaEquipo = new Map<string, string>();
  /** Filtros recordados que esperan su opción (el canal, la etiqueta o el número llegan después). */
  private restaurar: FiltroListaGuardado | null = null;
  private restaurado = false;
  /** El chat de Informes cambió: al pintar se lleva a la vista una vez. */
  private llevarAFijada = false;

  constructor(private readonly translate: TranslateService, private readonly host: ElementRef<HTMLElement>, private readonly cdr: ChangeDetectorRef) {}

  /** Ticket 1403: «Más urgentes primero». Preferencia de cada asesor (su navegador, por correo); usa el objetivo de respuesta ya configurado. */
  urgentesPrimero = false;
  private urgentesCargado = "";
  private relojUrgentes: ReturnType<typeof setInterval> | null = null;
  private get claveUrgentes(): string {
    return `katuq.bandeja.urgentes.${(this.miEmail || "").toLowerCase()}`;
  }
  get puedeUrgentes(): boolean {
    return typeof this.objetivoRespuesta === "number" && this.objetivoRespuesta > 0;
  }
  alternarUrgentes(): void {
    this.urgentesPrimero = !this.urgentesPrimero;
    try { localStorage.setItem(this.claveUrgentes, this.urgentesPrimero ? "1" : "0"); } catch { /* sin almacenamiento */ }
    this.ajustarRelojUrgentes();
    this.recalcular();
  }
  private cargarUrgentes(): void {
    if (!this.miEmail || this.urgentesCargado === this.miEmail) return;
    this.urgentesCargado = this.miEmail;
    try { this.urgentesPrimero = localStorage.getItem(this.claveUrgentes) === "1"; } catch { this.urgentesPrimero = false; }
    this.ajustarRelojUrgentes();
  }
  /** Con el orden encendido, se revisa cada 30 s para que un chat suba justo cuando vence su tiempo de respuesta. */
  private ajustarRelojUrgentes(): void {
    if (this.urgentesPrimero && !this.relojUrgentes) {
      this.relojUrgentes = setInterval(() => { this.recalcular(); this.cdr.markForCheck(); }, 30000);
    } else if (!this.urgentesPrimero && this.relojUrgentes) {
      clearInterval(this.relojUrgentes);
      this.relojUrgentes = null;
    }
  }
  ngOnDestroy(): void {
    if (this.relojUrgentes) clearInterval(this.relojUrgentes);
  }
  /** Los que ya pasaron el objetivo, del que más espera al que menos; el resto conserva su orden. */
  private ordenarUrgentes(lista: ConversacionResumen[]): ConversacionResumen[] {
    if (!this.urgentesPrimero || !this.puedeUrgentes) return lista;
    const ahora = Date.now();
    const vencidos = lista
      .map((c) => ({ c, e: esperaDeFila(c, this.objetivoRespuesta, ahora) }))
      .filter((x) => x.e && x.e.pasoObjetivo)
      .sort((a, b) => Date.parse(a.c.sinResponderDesde as string) - Date.parse(b.c.sinResponderDesde as string))
      .map((x) => x.c);
    if (!vencidos.length) return lista;
    const set = new Set(vencidos);
    return [...vencidos, ...lista.filter((c) => !set.has(c))];
  }

  ngAfterViewChecked(): void {
    if (!this.llevarAFijada) return;
    this.llevarAFijada = false;
    const fila = this.host.nativeElement.querySelector(".bj-fila.is-fijada") as HTMLElement | null;
    if (fila && typeof fila.scrollIntoView === "function") fila.scrollIntoView({ block: "nearest" });
  }

  /** Ticket 1661: cada cambio abre las acciones en bloque ya en «viejos sin asignar» (lo pide la guía de puesta en marcha). */
  @Input() abrirViejos = 0;
  origenMasivas: "marcados" | "viejos" = "marcados";

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios["abrirViejos"] && this.abrirViejos > 0 && this.coordina) {
      this.origenMasivas = "viejos";
      if (!this.modoSeleccion) this.alternarSeleccion();
    }
    if (cambios["fijada"] && this.fijada) this.llevarAFijada = true;
    if (cambios["equipo"]) this.mapaEquipo = mapaDeEquipo(this.equipo);
    if (cambios["equipo"] || cambios["asesores"]) {
      this.opcionesAsesor = (this.asesores || []).map((a) => ({ email: a.email, nombre: nombreConMapa(a.email, a.nombre, this.mapaEquipo) }));
    }
    if (cambios["filtroInicial"] && this.filtroInicial && !this.restaurado) {
      this.restaurado = true;
      this.restaurar = { ...this.filtroInicial };
    }
    this.recalcular();
  }

  /** Asesor, etiqueta, cola y número van juntos en «Filtros», que se abre y se cierra. */
  get mostrarBotonFiltros(): boolean {
    return this.mostrarAsesor || this.mostrarEtiqueta || this.mostrarEtiquetaContacto || this.mostrarCola || this.mostrarLinea;
  }

  alternarFiltros(): void {
    this.filtrosAbiertos = !this.filtrosAbiertos;
  }

  get mostrarCanales(): boolean {
    return this.canalesDisponibles.length > 1 || this.canalesSinConectar.length > 0;
  }

  get mostrarLinea(): boolean {
    return this.opcionesLinea.length > 1;
  }

  /** «Míos» solo existe donde hay dueños de chat; si ya está activo se deja para poder apagarlo. */
  get mostrarMios(): boolean {
    return this.atencion || this.hayDuenos || this.filtro.mios;
  }

  /** Ticket 1663: «Nuevos» existe con la atención multiagente (hay dueños de chat) y solo en «Abiertos». */
  get mostrarNuevos(): boolean {
    return this.atencion && this.filtro.estado === "abiertos";
  }

  /** Ticket 1663: «En curso» y «+15 min», igual que «Nuevos»: con la atención multiagente y solo en «Abiertos». */
  get mostrarEnCurso(): boolean {
    return this.mostrarNuevos;
  }

  get mostrarEsperaLarga(): boolean {
    return this.mostrarNuevos;
  }

  /** Ticket 1663: «En bot» y «Pospuestos» existen con la atención y solo en «Abiertos»; «En bot» solo si hay WhatsApp. */
  get mostrarPospuestos(): boolean {
    return this.mostrarNuevos;
  }

  get mostrarEnBot(): boolean {
    return this.mostrarNuevos && this.canalesDisponibles.includes("whatsapp");
  }

  alternarEnBot(): void {
    const enBot = !this.filtro.enBot;
    this.cambiarFiltro(enBot ? { enBot, pospuestos: false } : { enBot });
  }

  alternarPospuestos(): void {
    const pospuestos = !this.filtro.pospuestos;
    this.cambiarFiltro(pospuestos ? { pospuestos, enBot: false } : { pospuestos });
  }

  /** Ticket 1663: acciones en bloque. */
  alternarSeleccion(): void {
    this.modoSeleccion = !this.modoSeleccion;
    if (!this.modoSeleccion) this.origenMasivas = "marcados";
    this.marcados = new Set<string>();
    this.marcadosLista = [];
    this.recalcular();
  }

  private marcar(f: FilaVista): void {
    const id = f.conversacion.threadId;
    if (!id) return;
    const nuevo = new Set(this.marcados);
    if (nuevo.has(id)) nuevo.delete(id);
    else if (nuevo.size < 100) nuevo.add(id);
    this.marcados = nuevo;
    this.marcadosLista = [...nuevo];
    this.recalcular();
  }

  alTerminarMasiva(): void {
    this.marcados = new Set<string>();
    this.marcadosLista = [];
    this.masivaHecha.emit();
  }

  /** Ticket 1404: «Ventana por vencer» solo tiene sentido en «Abiertos» (un chat cerrado no se responde). */
  get mostrarVentanaPorVencer(): boolean {
    return this.filtro.estado === "abiertos";
  }

  get mostrarAsesor(): boolean {
    return this.atencion && this.coordina;
  }

  /** El filtro por cola solo existe con la atención multiagente y al menos una cola. */
  get mostrarCola(): boolean {
    return this.atencion && this.colas.length > 0;
  }

  /** Abiertos / Cerrados solo existe con la atención multiagente (D-728). */
  get mostrarEstado(): boolean {
    return this.atencion;
  }

  get mostrarEtiqueta(): boolean {
    return this.atencion && this.etiquetasCat.length > 0;
  }

  elegirEstado(estado: "abiertos" | "cerrados"): void {
    this.cambiarFiltro({ estado });
  }

  /** Ticket 1671: filtros de «Cerrados» (no se recuerdan al salir: son de una consulta puntual). */
  elegirCierreMotivo(valor: string): void {
    this.cambiarFiltro({ cierreMotivo: valor || null });
  }

  elegirCierrePor(valor: string): void {
    this.cambiarFiltro({ cierrePor: valor || null });
  }

  elegirCierreDesde(valor: string): void {
    this.cambiarFiltro({ cierreDesde: valor || null });
  }

  elegirCierreHasta(valor: string): void {
    this.cambiarFiltro({ cierreHasta: valor || null });
  }

  quitarFiltrosCierre(): void {
    this.cambiarFiltro({ cierreMotivo: null, cierrePor: null, cierreDesde: null, cierreHasta: null });
  }

  get mostrarEtiquetaContacto(): boolean {
    return this.atencion && (this.etiquetasContactoCat.length > 0 || !!this.filtro.etiquetaContacto);
  }

  elegirEtiquetaContacto(valor: string): void {
    this.cambiarFiltro({ etiquetaContacto: valor || null });
    this.etiquetaContactoChange.emit(valor || null);
  }

  elegirEtiqueta(valor: string): void {
    this.cambiarFiltro({ etiqueta: valor || null });
  }

  elegirCola(valor: string): void {
    this.colaChange.emit(valor || null);
  }

  readonly sinAsignar = ASESOR_SIN_ASIGNAR;

  elegirAsesor(valor: string): void {
    this.asesorChange.emit(valor || null);
  }

  canalLabel(canal: CanalBandeja): string {
    return CANAL_BANDEJA_LABEL[canal];
  }

  elegirCanal(canal: CanalBandeja | null): void {
    this.cambiarFiltro({ canal });
  }

  elegirLinea(lineId: string): void {
    this.cambiarFiltro({ lineId: lineId || null });
  }

  alternarSinResponder(): void {
    this.cambiarFiltro({ sinResponder: !this.filtro.sinResponder });
  }

  /**
   * «Nuevos» se excluye con «Míos» y con «En curso» (un chat sin asignar no tiene asesor): encender uno apaga el
   * otro. «Míos» y «En curso» conviven (los míos que siguen abiertos); «+15 min» convive con todos.
   */
  alternarMios(): void {
    const mios = !this.filtro.mios;
    this.cambiarFiltro(mios ? { mios, nuevos: false } : { mios });
  }

  alternarNuevos(): void {
    const nuevos = !this.filtro.nuevos;
    this.cambiarFiltro(nuevos ? { nuevos, mios: false, enCurso: false } : { nuevos });
  }

  alternarEnCurso(): void {
    const enCurso = !this.filtro.enCurso;
    this.cambiarFiltro(enCurso ? { enCurso, nuevos: false } : { enCurso });
  }

  alternarEsperaLarga(): void {
    this.cambiarFiltro({ esperaLarga: !this.filtro.esperaLarga });
  }

  alternarVentanaPorVencer(): void {
    this.cambiarFiltro({ ventanaPorVencer: !this.filtro.ventanaPorVencer });
  }

  buscar(texto: string): void {
    this.cambiarFiltro({ busqueda: texto || "" });
    this.busquedaChange.emit(this.filtro.busqueda);
  }

  /** «Cargar más» del estado vacío: el mismo pedido que «Ver más». */
  cargarMas(): void {
    this.verMas.emit();
  }

  /** ✕ de un chip «Filtrando por»: quita ese filtro (y deja de recordarse). */
  quitarFiltro(tipo: TipoFiltroOculto): void {
    if (tipo === "asesor") this.asesorChange.emit(null);
    else if (tipo === "cola") this.colaChange.emit(null);
    else if (tipo === "etiqueta") this.cambiarFiltro({ etiqueta: null });
    else if (tipo === "etiquetaContacto") this.elegirEtiquetaContacto("");
    else this.cambiarFiltro({ lineId: null });
  }

  trackChip(_: number, c: ChipFiltro): string {
    return c.tipo;
  }

  /** Un cambio de la persona: gana sobre lo recordado y se avisa para recordarlo. */
  private cambiarFiltro(cambio: Partial<FiltroBandeja>): void {
    if (this.restaurar) {
      const pendiente: FiltroListaGuardado = { ...this.restaurar };
      for (const k of Object.keys(cambio)) delete (pendiente as Record<string, unknown>)[k];
      this.restaurar = Object.keys(pendiente).length ? pendiente : null;
    }
    this.filtro = { ...this.filtro, ...cambio };
    this.recalcular();
    const f = this.filtro;
    this.filtroChange.emit({
      canal: f.canal,
      lineId: f.lineId,
      sinResponder: f.sinResponder,
      mios: f.mios,
      nuevos: f.nuevos,
      enCurso: f.enCurso,
      esperaLarga: f.esperaLarga,
      ventanaPorVencer: f.ventanaPorVencer,
      estado: f.estado,
      etiqueta: f.etiqueta,
    });
  }

  alElegir(fila: FilaVista): void {
    if (this.modoSeleccion) return this.marcar(fila);
    this.seleccionar.emit(fila.conversacion);
  }

  esSeleccionada(fila: FilaVista): boolean {
    return this.claveSeleccion === fila.conversacion.clave;
  }

  trackFila(_: number, fila: FilaVista): string {
    return fila.conversacion.clave;
  }

  /**
   * Aplica lo recordado a medida que existe su opción: los interruptores enseguida; el canal, el
   * número, la etiqueta y «Cerrados» cuando llegan los canales, los números, el catálogo y la atención.
   */
  private aplicarRestaurado(todas: ConversacionResumen[]): void {
    const r = this.restaurar;
    if (!r) return;
    const listo: Partial<FiltroBandeja> = {};
    const pendiente: FiltroListaGuardado = {};
    if (typeof r.sinResponder === "boolean") listo.sinResponder = r.sinResponder;
    if (typeof r.mios === "boolean") listo.mios = r.mios;
    // Ticket 1663: «Nuevos», «En curso» y «+15 min» recordados esperan a la atención multiagente (sin ella su botón
    // no existe y no se podrían apagar); con la atención, se aplican aunque se esté en «Cerrados» (ahí no filtran).
    for (const k of ["nuevos", "enCurso", "esperaLarga"] as const) {
      if (r[k] === true && !this.atencion) pendiente[k] = true;
      else if (typeof r[k] === "boolean") listo[k] = r[k];
    }
    if (listo.nuevos && listo.enCurso) listo.enCurso = false;
    if (typeof r.ventanaPorVencer === "boolean") listo.ventanaPorVencer = r.ventanaPorVencer;
    if (r.canal) {
      if (this.canalesDisponibles.includes(r.canal)) listo.canal = r.canal;
      else pendiente.canal = r.canal;
    }
    if (r.estado === "cerrados") {
      if (this.mostrarEstado) listo.estado = "cerrados";
      else pendiente.estado = "cerrados";
    }
    if (r.etiqueta) {
      if (this.etiquetasCat.some((e) => e.id === r.etiqueta)) listo.etiqueta = r.etiqueta;
      else pendiente.etiqueta = r.etiqueta;
    }
    if (r.lineId) {
      if (this.armarOpcionesLinea(todas).some((l) => l.id === r.lineId)) listo.lineId = r.lineId;
      else pendiente.lineId = r.lineId;
    }
    this.filtro = { ...this.filtro, ...listo };
    this.restaurar = Object.keys(pendiente).length ? pendiente : null;
  }

  private recalcular(): void {
    this.cargarUrgentes();
    const todas = this.conversaciones || [];
    this.aplicarRestaurado(todas);
    this.hayDuenos = todas.some((c) => !!c.dueno);
    // El asesor elegido lo manda quien aloja la lista (null si no coordina).
    this.filtro = {
      ...this.filtro,
      asesor: this.mostrarAsesor ? this.asesor : null,
      colaId: this.mostrarCola ? this.cola : null,
    };
    // Un chat cerrado ya no cuenta como sin responder (D-728). Con el dato del servidor cuenta también el chat que
    // Opttia pasó a un asesor; sin él, mira quién escribió último (ver `esSinResponder`).
    // Ticket 1670: «el mismo número» que Equipo, y la misma cifra que muestra el filtro (ver `contarSinResponder`).
    const cuenta = contarSinResponder(todas, this.sinResponderServidor);
    this.sinResponderCount = cuenta.total;
    this.cerradosCount = todas.filter((c) => c.cerrado).length;
    // Con la bandeja apagada nadie trae `cerrado` y el filtro se queda en «Abiertos».
    if (!this.mostrarEstado && this.filtro.estado !== "abiertos") this.filtro = { ...this.filtro, estado: "abiertos" };
    // Ticket 1663: sin la atención no hay botones de «Nuevos», «En curso» ni «+15 min»: no filtran a escondidas.
    if (!this.atencion && (this.filtro.nuevos || this.filtro.enCurso || this.filtro.esperaLarga)) {
      this.filtro = { ...this.filtro, nuevos: false, enCurso: false, esperaLarga: false };
    }
    if (this.filtro.etiqueta && !this.etiquetasCat.some((e) => e.id === this.filtro.etiqueta)) {
      this.filtro = { ...this.filtro, etiqueta: null };
    }
    this.opcionesLinea = this.armarOpcionesLinea(todas);
    // Si el canal o el número elegidos dejaron de estar disponibles, el filtro se suelta.
    if (this.filtro.canal && !this.canalesDisponibles.includes(this.filtro.canal)) {
      this.filtro = { ...this.filtro, canal: null };
    }
    if (this.filtro.lineId && !this.opcionesLinea.some((l) => l.id === this.filtro.lineId)) {
      this.filtro = { ...this.filtro, lineId: null };
    }
    this.filtrosActivos = [
      this.filtro.asesor,
      this.mostrarEtiqueta ? this.filtro.etiqueta : null,
      this.filtro.etiquetaContacto,
      this.filtro.colaId,
      this.mostrarLinea ? this.filtro.lineId : null,
    ].filter(Boolean).length;
    // Con más páginas de WhatsApp por traer, las cifras y el vacío no pueden asegurar que no haya más.
    this.puedeHaberMas = this.hayMas && (!this.filtro.canal || this.filtro.canal === "whatsapp");
    // El «+» solo cuando una parte de la cifra sale de lo cargado y quedan páginas sin traer.
    this.sinResponderMas = this.puedeHaberMas && (this.sinResponderServidor === null || cuenta.locales > 0);
    this.sinResponderTexto = this.sinResponderCount > 0 ? `${this.sinResponderCount}${this.sinResponderMas ? "+" : ""}` : "";
    // Ticket 1663: «Nuevos» se cuenta de lo cargado, con «+» si quedan páginas por traer.
    const ahoraMs = Date.now();
    const nuevosCount = todas.filter((c) => esNuevo(c, ahoraMs)).length;
    this.nuevosTexto = this.cifraDeCargados(nuevosCount);
    this.enCursoTexto = this.cifraDeCargados(todas.filter((c) => esEnCurso(c, ahoraMs)).length);
    this.esperaLargaTexto = this.cifraDeCargados(todas.filter((c) => esEsperaLarga(c, ahoraMs)).length);
    // Ticket 1404: «Ventana por vencer» también se cuenta de lo cargado, con «+» si quedan páginas por traer.
    this.ventanaTexto = this.cifraDeCargados(todas.filter((c) => esVentanaPorVencer(c, ahoraMs)).length);
    // Ticket 1663: «En bot» y «Pospuestos» también se cuentan de lo cargado.
    this.enBotTexto = this.cifraDeCargados(todas.filter((c) => esEnBot(c, this.sesionesBot) && !esPospuesto(c, ahoraMs)).length);
    this.pospuestosTexto = this.cifraDeCargados(todas.filter((c) => esPospuesto(c, ahoraMs)).length);
    if (!this.atencion && (this.filtro.enBot || this.filtro.pospuestos)) this.filtro = { ...this.filtro, enBot: false, pospuestos: false };
    if (!this.esCoordinador && this.modoSeleccion) this.modoSeleccion = false;
    this.chipsFiltro = this.armarChips();
    this.armarOpcionesCierre(todas);
    const f = this.filtro;
    this.filtrosCierreActivos = [f.cierreMotivo, f.cierrePor, f.cierreDesde, f.cierreHasta].filter(Boolean).length;
    let lista = this.conBusquedaServidor(todas, filtrar(todas, this.filtro, this.miEmail, this.colas, this.sesionesBot, this.hilosEtiquetaContacto));
    // Ticket 1663: los chats que esta persona fijó van arriba (en su orden de fijado); el resto, como venía.
    if (this.fijados.length) {
      const orden = new Map(this.fijados.map((id, i) => [id, i] as const));
      const dePrimero = lista.filter((c) => c.threadId && orden.has(c.threadId)).sort((a, b) => orden.get(a.threadId!)! - orden.get(b.threadId!)!);
      if (dePrimero.length) lista = [...dePrimero, ...lista.filter((c) => !(c.threadId && orden.has(c.threadId)))];
    }
    lista = this.ordenarUrgentes(lista);
    // Ticket 1671: el chat abierto desde Informes va de primero aunque no cumpla los filtros (o no esté cargado).
    // Se usa la fila cargada si existe, que es la que el canal en vivo pone al día.
    const claveFijada = this.fijada?.clave || null;
    let fueraDeFiltro = false;
    if (claveFijada && this.fijada) {
      const actual = todas.find((c) => c.clave === claveFijada) ?? this.fijada;
      const i = lista.findIndex((c) => c.clave === claveFijada);
      fueraDeFiltro = i < 0;
      lista = [actual, ...lista.filter((c) => c.clave !== claveFijada)];
    }
    this.filas = lista.map((c) => this.armarFila(c));
    if (claveFijada && this.filas.length) {
      this.filas[0] = { ...this.filas[0], fijada: true, fueraDeFiltro };
    }
    this.avisoCaidos = this.canalesCaidos.map((c) => CANAL_BANDEJA_LABEL[c]).join(", ");
  }

  /**
   * Suma a lo filtrado los chats que el servidor encontró para esta misma búsqueda (por número completo o por
   * el último mensaje, también en páginas sin cargar). Si el chat ya está cargado se usa la fila cargada, que es
   * la que el canal en vivo pone al día. Los demás filtros se aplican igual; sin búsqueda no cambia nada.
   * Una búsqueda con letras se vuelve a revisar aquí; una de solo cifras, no (el servidor ve el número entero).
   */
  private conBusquedaServidor(todas: ConversacionResumen[], filtradas: ConversacionResumen[]): ConversacionResumen[] {
    const q = normalizarTexto(this.filtro.busqueda);
    if (!q || !this.resultadosBusqueda?.length || normalizarTexto(this.busquedaServidor) !== q) return filtradas;
    const yaEstan = new Set(filtradas.map((c) => c.clave));
    const cargadas = new Map(todas.map((c) => [c.clave, c]));
    // La marca «coincide en un mensaje» viene solo en el resultado del servidor: la fila cargada (que la reemplaza
    // abajo) no la trae, así que se toma antes del cambio.
    const enMensajeSrv = new Set(this.resultadosBusqueda.filter((c) => coincideEnMensaje(c)).map((c) => c.clave));
    const candidatas = this.resultadosBusqueda
      .filter((c) => !yaEstan.has(c.clave))
      .map((c) => cargadas.get(c.clave) ?? c);
    if (!candidatas.length) return filtradas;
    // Solo cifras («4521», «+57 300»): se confía en el servidor, que ve el número completo. Con letras («hola 2»,
    // «Ana 3») el servidor se queda con las cifras y trae chats cuyo número termina en ellas: aquí se exige que el
    // texto aparezca de verdad en el nombre, el número o el último mensaje.
    const soloCifras = /^[\d\s+()-]+$/.test(this.filtro.busqueda.trim());
    // Ticket 1670: lo que el servidor encontró en un mensaje que no es el último ya está comprobado allá (el texto
    // no se ve en la fila): se le aplican los demás filtros, sin volver a exigir el texto.
    const sinTexto = { ...this.filtro, busqueda: "" };
    const enMensaje = candidatas.filter((c) => enMensajeSrv.has(c.clave));
    const resto = candidatas.filter((c) => !enMensajeSrv.has(c.clave));
    const extra = [
      ...filtrar(resto, soloCifras ? sinTexto : this.filtro, this.miEmail, this.colas, this.sesionesBot, this.hilosEtiquetaContacto),
      ...filtrar(enMensaje, sinTexto, this.miEmail, this.colas, this.sesionesBot, this.hilosEtiquetaContacto),
    ];
    return extra.length ? mezclar([filtradas, extra]) : filtradas;
  }

  /**
   * Chips «Filtrando por» (ticket 1670): asesor, cola, etiqueta y número viven dentro de «Filtros» y, recordados al
   * volver, ocultaban chats sin que se notara. Cada uno puesto sale a la vista con su ✕.
   */
  private armarChips(): ChipFiltro[] {
    const t = (k: string) => this.translate.instant(k);
    const chips: ChipFiltro[] = [];
    const f = this.filtro;
    if (f.asesor) {
      const valor = f.asesor === ASESOR_SIN_ASIGNAR
        ? t("notificaciones.owner.unassigned")
        : nombreConMapa(f.asesor, (this.asesores || []).find((a) => (a.email || "").toLowerCase() === f.asesor!.toLowerCase())?.nombre, this.mapaEquipo);
      chips.push({ tipo: "asesor", etiqueta: t("notificaciones.bandeja.asesor.label"), valor });
    }
    if (f.colaId) {
      const cola = (this.colas || []).find((q) => q.id === f.colaId);
      chips.push({ tipo: "cola", etiqueta: t("notificaciones.bandeja.colas.filtro"), valor: cola?.nombre || f.colaId });
    }
    if (this.mostrarEtiqueta && f.etiqueta) {
      const et = this.etiquetasCat.find((e) => e.id === f.etiqueta);
      chips.push({ tipo: "etiqueta", etiqueta: t("notificaciones.bandeja.etiquetas.filtro"), valor: et?.nombre || "" });
    }
    if (f.etiquetaContacto) {
      chips.push({ tipo: "etiquetaContacto", etiqueta: t("notificaciones.gestion.filtro.etiquetaContacto"), valor: f.etiquetaContacto });
    }
    if (this.mostrarLinea && f.lineId) {
      const l = this.opcionesLinea.find((x) => x.id === f.lineId);
      chips.push({ tipo: "linea", etiqueta: t("notificaciones.whatsapp.list.line"), valor: (l && (l.displayName || l.displayPhone)) || "" });
    }
    return chips;
  }

  /**
   * Ticket 1671: opciones de los filtros de «Cerrados» sacadas de los chats cerrados cargados: cada motivo y cada
   * persona que cerró (con su nombre del equipo; el cierre automático, con su nombre). Lo elegido se conserva
   * aunque ya no aparezca, para poder quitarlo.
   */
  private armarOpcionesCierre(todas: ConversacionResumen[]): void {
    const motivos = new Set<string>();
    const por = new Map<string, string>();
    for (const c of todas) {
      if (!c.cerrado) continue;
      if (c.motivoCierre) motivos.add(c.motivoCierre);
      if (c.cerradoPor && !por.has(c.cerradoPor)) por.set(c.cerradoPor, this.nombreDeQuienCerro(c.cerradoPor, c.cerradoPorNombre));
    }
    const f = this.filtro;
    if (f.cierreMotivo) motivos.add(f.cierreMotivo);
    if (f.cierrePor && !por.has(f.cierrePor)) por.set(f.cierrePor, this.nombreDeQuienCerro(f.cierrePor, null));
    const orden = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" });
    this.opcionesMotivoCierre = [...motivos].sort(orden);
    this.opcionesCierrePor = [...por.entries()]
      .map(([valor, nombre]) => ({ valor, nombre }))
      .sort((a, b) => orden(a.nombre, b.nombre));
  }

  private nombreDeQuienCerro(por: string, nombreGuardado: string | null | undefined): string {
    if (por === CIERRE_SISTEMA) return this.translate.instant("notificaciones.bandeja.cierreFiltro.automatico");
    return nombreConMapa(por, nombreGuardado, this.mapaEquipo);
  }

  /** «03/12/2026 · Ana López»: el día del cierre y quién cerró; vacío si no se sabe nada. */
  private detalleDeCierre(c: ConversacionResumen): string {
    if (!c.cerrado) return "";
    const partes: string[] = [];
    const t = Date.parse(c.cerradoEn || "");
    if (Number.isFinite(t)) {
      const opciones: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" };
      try {
        partes.push(new Date(t).toLocaleDateString(this.translate.currentLang || undefined, opciones));
      } catch {
        partes.push(new Date(t).toLocaleDateString(undefined, opciones));
      }
    }
    if (c.cerradoPor) partes.push(this.nombreDeQuienCerro(c.cerradoPor, c.cerradoPorNombre));
    return partes.join(" · ");
  }

  /**
   * Números del selector: quien administra ve todos; los demás, los que tienen asignados. A ambos se
   * suman los que aparecen en sus chats (igual que el buzón de WhatsApp). Sin la bandera, ninguno.
   */
  private armarOpcionesLinea(todas: ConversacionResumen[]): LineaResumen[] {
    const mapa = new Map<string, LineaResumen>();
    if (this.multiNumero) {
      const yo = (this.miEmail || "").toLowerCase();
      for (const l of this.lineas || []) {
        const mia = (l.sellers || []).some((s) => (s.email || "").toLowerCase() === yo);
        if (this.esAdministrador || mia) {
          mapa.set(l.id, { id: l.id, displayName: l.displayName, displayPhone: l.displayPhone });
        }
      }
      for (const c of todas) {
        if (c.linea?.id && !c.linea.id.startsWith(PREFIJO_CUENTA) && !mapa.has(c.linea.id)) mapa.set(c.linea.id, c.linea);
      }
    }
    // Ticket 1301: Instagram y Facebook con más de una cuenta conectada: cada cuenta se filtra como una línea.
    const cuentas = new Map<string, Map<string, LineaResumen>>();
    for (const c of todas) {
      if (c.canal === "whatsapp" || !c.linea?.id?.startsWith(PREFIJO_CUENTA)) continue;
      if (!cuentas.has(c.canal)) cuentas.set(c.canal, new Map());
      cuentas.get(c.canal)!.set(c.linea.id, c.linea);
    }
    cuentas.forEach((porCanal, canal) => {
      if (porCanal.size < 2) return;
      const etiqueta = CANAL_BANDEJA_LABEL[canal as keyof typeof CANAL_BANDEJA_LABEL] || canal;
      porCanal.forEach((l, id) => mapa.set(id, { ...l, displayName: `${etiqueta} · ${l.displayName || l.id.split(":").pop()}` }));
    });
    return Array.from(mapa.values());
  }

  /** La fila muestra la línea o cuenta solo si esa línea está entre las opciones del selector. */
  mostrarChipLinea(c: ConversacionResumen): boolean {
    if (!c.linea?.id) return this.multiNumero;
    return c.linea.id.startsWith(PREFIJO_CUENTA) ? this.opcionesLinea.some((l) => l.id === c.linea!.id) : this.multiNumero;
  }

  private armarFila(c: ConversacionResumen): FilaVista {
    const canalLabel = CANAL_BANDEJA_LABEL[c.canal];
    const sinNombre = this.translate.instant("notificaciones.sinNombre");
    // Una respuesta vieja del servicio de WhatsApp trae «Sin nombre» como si fuera el nombre: cuenta como vacío.
    const crudo = (c.nombre || "").trim();
    const propio = crudo === sinNombre ? "" : crudo;
    const telefono = telefonoDe(c);
    const nombre =
      propio ||
      (c.canal === "whatsapp"
        ? telefono || sinNombre
        : this.translate.instant("notificaciones.meta.contactOf", { canal: canalLabel }));
    const base = (c.canal === "whatsapp" ? textoHumanoDePlantilla(c.resumen) : c.resumen) || "";
    // «Tú:» cuando el último mensaje lo mandó el comercio: se ve de un vistazo quién debe responder.
    const resumen = base && c.ultimaDireccion === "outbound"
      ? this.translate.instant("notificaciones.bandeja2.tuPrefijo") + base
      : base;
    const { meta, metaPersona } = this.metaDe(c);
    const { espera, esperaTarde, esperaTitulo } = this.esperaDe(c);
    return {
      conversacion: c,
      nombre,
      iniciales: inicialesDe(propio) || telefono.replace(/\D/g, "").slice(-2),
      tono: tonoDe(c.clave),
      numero: propio && telefono ? telefono : "",
      meta,
      metaPersona,
      hora: this.tiempoRelativo(c.ultimoEn),
      resumen: resumen.length > LARGO_RESUMEN ? resumen.slice(0, LARGO_RESUMEN) + "…" : resumen,
      canalLabel,
      canalIcono: CANAL_BANDEJA_ICONO[c.canal],
      etiquetas: this.atencion ? marcasDe(c.etiquetas, this.etiquetasCat) : [],
      motivo: c.cerrado ? c.motivoCierre || "" : "",
      cierreDetalle: this.detalleDeCierre(c),
      esperaHace: espera ? "" : this.esperaHaceDe(c),
      fijada: false,
      fueraDeFiltro: false,
      espera,
      esperaTarde,
      esperaTitulo,
      pospuestoTexto: this.pospuestoDe(c),
      prioridad: c.prioridad || "",
      anclada: !!c.threadId && this.fijados.includes(c.threadId),
      ventanaCerrada: this.atencion && ventanaCerrada(c),
      lineaNombre: this.mostrarChipLinea(c) && c.linea ? c.linea.displayName || c.linea.displayPhone || "" : "",
      marcada: !!c.threadId && this.marcados.has(c.threadId),
    };
  }

  private pospuestoDe(c: ConversacionResumen): string {
    if (!esPospuesto(c)) return "";
    const t = Date.parse(c.pospuestoHasta || "");
    let cuando: string;
    try {
      cuando = new Date(t).toLocaleString(this.translate.currentLang || undefined, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch {
      cuando = new Date(t).toLocaleString();
    }
    return this.translate.instant("notificaciones.gestion.fila.pospuesto", { cuando });
  }

  /**
   * Ticket 1303: cuánto lleva esperando el cliente («Esperando 12 min», «1 h 5 min» o «2 d») y si pasó el objetivo.
   * Se recalcula con cada refresco de la lista, igual que la hora de la fila.
   */
  private esperaDe(c: ConversacionResumen): { espera: string; esperaTarde: boolean; esperaTitulo: string } {
    const e = esperaDeFila(c, this.objetivoRespuesta);
    if (!e) return { espera: "", esperaTarde: false, esperaTitulo: "" };
    const t = e.minutos < 1
      ? "< 1 min"
      : e.minutos < 24 * 60
        ? textoMinutos(e.minutos)
        : this.translate.instant("notificaciones.bandeja.espera.dias", { n: Math.floor(e.minutos / (24 * 60)) });
    return {
      espera: this.translate.instant("notificaciones.bandeja.espera.texto", { t }),
      esperaTarde: e.pasoObjetivo,
      esperaTitulo: e.pasoObjetivo
        ? this.translate.instant("notificaciones.bandeja.espera.tarde", { t: textoMinutos(this.objetivoRespuesta) })
        : "",
    };
  }

  /**
   * Quién atiende y la cola, juntos en una línea corta. «Sin asignar» no se pinta en cada fila: para eso está el
   * filtro por asesor, y en los comercios grandes repetirlo en todas las filas solo alargaba la lista.
   */
  private metaDe(c: ConversacionResumen): { meta: string; metaPersona: boolean } {
    const partes: string[] = [];
    let metaPersona = false;
    if (c.dueno) {
      metaPersona = true;
      const nombre = nombreConMapa(c.dueno.email, c.dueno.nombre, this.mapaEquipo);
      partes.push(this.translate.instant("notificaciones.bandeja.handledBy", { nombre }));
    }
    const cola = this.nombreDeCola(c);
    if (cola) partes.push(this.translate.instant("notificaciones.bandeja.colas.deCola", { nombre: cola }));
    return { meta: partes.join(" · "), metaPersona };
  }

  private nombreDeCola(c: ConversacionResumen): string {
    if (!this.mostrarCola) return "";
    const id = colaIdDe(c, this.colas);
    return id ? this.colas.find((q) => q.id === id)?.nombre || "" : "";
  }

  /** Cifra de lo cargado, con «+» si quedan páginas por traer; vacío = 0. */
  private cifraDeCargados(n: number): string {
    return n > 0 ? `${n}${this.puedeHaberMas ? "+" : ""}` : "";
  }

  /** Ticket 1663: «hace 12 min» desde que el cliente espera a una persona (solo filas con el dato del hilo). */
  private esperaHaceDe(c: ConversacionResumen): string {
    return esperaDesdeMs(c) === null ? "" : this.tiempoRelativo(c.sinResponderDesde || "");
  }

  /** Mismo formato relativo del buzón de WhatsApp: ahora, minutos, horas, días y, después, la fecha. */
  private tiempoRelativo(iso: string): string {
    const entonces = Date.parse(iso);
    if (Number.isNaN(entonces)) return "";
    const seg = Math.floor((Date.now() - entonces) / 1000);
    if (seg < 60) return this.translate.instant("notificaciones.whatsapp.list.justNow");
    const min = Math.floor(seg / 60);
    if (min < 60) return this.translate.instant("notificaciones.whatsapp.list.minutesAgo", { n: min });
    const h = Math.floor(min / 60);
    if (h < 24) return this.translate.instant("notificaciones.whatsapp.list.hoursAgo", { n: h });
    const d = Math.floor(h / 24);
    if (d < 7) return this.translate.instant("notificaciones.whatsapp.list.daysAgo", { n: d });
    // La fecha en el idioma de la pantalla, no en el del navegador.
    const fecha = new Date(entonces);
    try {
      return fecha.toLocaleDateString(this.translate.currentLang || undefined);
    } catch {
      return fecha.toLocaleDateString();
    }
  }
}

/** Fila que el servidor encontró por un mensaje que no es el último (ticket 1670; solo WhatsApp). */
function coincideEnMensaje(c: ConversacionResumen): boolean {
  return c.canal === "whatsapp" && (c.origen as { coincideEnMensaje?: boolean }).coincideEnMensaje === true;
}
