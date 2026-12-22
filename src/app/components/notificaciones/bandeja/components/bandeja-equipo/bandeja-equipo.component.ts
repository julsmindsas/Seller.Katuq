import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from "@angular/core";

import {
  AjustesAtencion,
  AsesorMarcado,
  AsesoresAtencion,
  CargaAsesor,
  CatalogosAtencion,
  ColaAtencion,
  EtiquetaChat,
  LineaDeCola,
  MiembroEquipo,
  RespuestaRapida,
  ResumenAtencion,
} from "../../../../../shared/services/messaging/messaging.models";
import { MAX_COLAS, paraGuardar } from "../../bandeja.colas";
import { mapaDeEquipo, nombreConMapa } from "../../../inbox-core/chat-dueno/nombre-asesor";
import { ASESOR_SIN_ASIGNAR } from "../../bandeja.models";
import { CLAVE_ESTADO_BASE } from "../bandeja-shell/estados-asesor.util";
import { numeroOpcional as numero, textoSegundos } from "../bandeja-informes/bandeja-informes.util";

/** Una fila de la tarjeta «Colas»: la cola con sus cifras del resumen. */
export interface FilaCola {
  id: string;
  nombre: string;
  activa: boolean;
  enHorario: boolean;
  enEspera: number;
  sinResponder: number;
  chats: number;
  /** Ticket 1303: cifras del tablero por cola; llegan solo con un servidor nuevo. */
  enBot?: number;
  esperaPromedioSeg?: number | null;
  capacidad?: { usados: number; total: number } | null;
}

/**
 * Pestaña «Equipo» de la bandeja (solo quien coordina): tres cifras, la carga por asesor y, para el
 * administrador, los ajustes de atención. Solo presenta lo que le pasan y avisa lo que el usuario hace:
 * quien la aloja llama al servidor. No inventa datos: sin resumen muestra el estado de carga o de error.
 */
@Component({
  selector: "app-bandeja-equipo",
  templateUrl: "./bandeja-equipo.component.html",
  styleUrls: ["./bandeja-equipo.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaEquipoComponent implements OnChanges {
  /**
   * Ticket 1660: la antigua pestaña Equipo se partió en dos pantallas. `supervision` (Comunicaciones › Supervisión):
   * cifras, carga por asesor y colas para ver sus chats. `ajustes` (Integraciones › Canales de atención): colas y
   * horarios con su editor, motivos de cierre, etiquetas, respuestas rápidas y reglas de reparto y aviso.
   */
  @Input() modo: 'supervision' | 'ajustes' = 'supervision';
  @Input() resumen: ResumenAtencion | null = null;
  @Input() cargando = false;
  @Input() error = false;
  /** Solo el administrador cambia los ajustes. */
  @Input() esAdmin = false;
  @Input() guardando = false;
  @Input() guardadoOk = false;
  @Input() errorGuardar = false;

  // ─── Colas (D-727) ───
  /** Colas completas (quien coordina las recibe completas). */
  @Input() colas: ColaAtencion[] = [];
  /** Ticket 1661: el servidor ya respondió las colas al menos una vez (sin eso, `[]` no quiere decir «sin colas»). */
  @Input() colasCargadas = false;
  /** Números y cuentas que el editor ofrece. */
  @Input() lineasCola: LineaDeCola[] = [];
  /** Personas del equipo para elegir asesores. Debe ser un campo estable, no un getter. */
  @Input() equipoCola: MiembroEquipo[] = [];
  @Input() guardandoColas = false;
  /** Pasa a true cuando el servidor guardó las colas: el editor se cierra. */
  @Input() colasGuardadoOk = false;
  /** Mensaje del servidor al fallar el guardado; vacío = el texto general. */
  @Input() errorColas = "";
  /** Ticket 1303: estados que creó el comercio, para nombrar el de cada asesor. */
  @Input() estadosPropios: Array<{ id?: string; nombre: string; recibe: boolean }> = [];

  // ─── Catálogos de la fase E (D-728): campos estables de quien aloja; solo el administrador los edita ───
  @Input() motivosCierre: string[] = [];
  @Input() cierreAutoHoras = 0;
  /** Mensaje al cerrar general del comercio (ticket 1305). */
  @Input() mensajeCierre = '';
  @Input() etiquetasCat: EtiquetaChat[] = [];
  @Input() rapidos: RespuestaRapida[] = [];
  /** Tarjeta que está guardando ('motivos' | 'etiquetas' | 'rapidos'); vacío = ninguna. */
  @Input() guardandoCat = '';
  /** Tarjeta que guardó bien por última vez. */
  @Input() okCat = '';
  /** Tarjeta a la que pertenece el error 422 y su mensaje. */
  @Input() errorCatClave = '';
  @Input() errorCatMensaje = '';

  // ─── Quién atiende chats (ticket 1662): campos estables de quien aloja; solo el administrador ───
  @Input() asesoresConfig: AsesoresAtencion | null = null;
  @Input() asesoresCargando = false;
  @Input() asesoresError = false;
  @Input() guardandoAsesores = false;
  @Input() asesoresGuardados = false;
  /** Mensaje del servidor (o el general) al fallar el guardado; vacío = sin error. */
  @Input() errorAsesores = '';

  /** Correo del asesor, o `sin-asignar`: la bandeja filtra la lista y vuelve a Chats. */
  @Output() verAsesor = new EventEmitter<string>();
  @Output() reintentar = new EventEmitter<void>();
  @Output() guardar = new EventEmitter<AjustesAtencion>();
  /** Id de la cola: la bandeja filtra la lista por ella y vuelve a Chats. */
  @Output() verCola = new EventEmitter<string>();
  /** La lista completa de colas con el cambio ya hecho. */
  @Output() guardarColas = new EventEmitter<ColaAtencion[]>();
  /** Un pedazo de los catálogos con su tarjeta de origen. */
  @Output() guardarCatalogos = new EventEmitter<{ clave: string; parcial: Partial<CatalogosAtencion> }>();
  /** Ticket 1662: la lista de personas marcadas para guardar. */
  @Output() guardarAsesores = new EventEmitter<AsesorMarcado[]>();
  @Output() reintentarAsesores = new EventEmitter<void>();
  /** Ticket 1661: sugeridas confirmadas en la puesta en marcha (quien aloja revisa que la lista siga vacía). */
  /** Ticket 1661: la guía pide limpiar los chats viejos sin asignar (se hace en la Bandeja). */
  @Output() ordenarArrastre = new EventEmitter<void>();
  @Output() cargarSugeridas = new EventEmitter<{ clave: 'rapidos' | 'etiquetas'; parcial: Partial<CatalogosAtencion> }>();

  readonly minutosMax = 240;
  readonly sinAsignar = ASESOR_SIN_ASIGNAR;

  form: AjustesAtencion = { repartoAutomatico: false, minutosSinResponder: 10 };
  /** El usuario tocó el formulario: el refresco automático no le pisa lo escrito. */
  sucio = false;

  // ── Configuración por secciones (rediseño 4-dic): una sección a la vez, con su menú ──
  private static readonly SECCIONES: ReadonlyArray<{ id: string; icono: string; soloAdmin: boolean }> = [
    { id: 'equipo', icono: 'pi pi-users', soloAdmin: true },
    { id: 'colas', icono: 'pi pi-sitemap', soloAdmin: false },
    { id: 'reparto', icono: 'pi pi-share-alt', soloAdmin: true },
    { id: 'cierre', icono: 'pi pi-check-circle', soloAdmin: true },
    { id: 'etiquetas', icono: 'pi pi-tags', soloAdmin: true },
    { id: 'rapidos', icono: 'pi pi-bolt', soloAdmin: true },
    { id: 'enrutado', icono: 'pi pi-directions', soloAdmin: true },
    { id: 'campos', icono: 'pi pi-list', soloAdmin: true },
    { id: 'entradas', icono: 'pi pi-qrcode', soloAdmin: true },
    { id: 'estados', icono: 'pi pi-clock', soloAdmin: true },
    { id: 'automaticos', icono: 'pi pi-comments', soloAdmin: true },
    { id: 'wnegocio', icono: 'pi pi-whatsapp', soloAdmin: true },
    { id: 'opttia', icono: 'pi pi-sparkles', soloAdmin: true },
    { id: 'seguimientos', icono: 'pi pi-replay', soloAdmin: true },
    { id: 'consentimiento', icono: 'pi pi-verified', soloAdmin: true },
    { id: 'informes', icono: 'pi pi-chart-bar', soloAdmin: true },
    { id: 'supervisor', icono: 'pi pi-eye', soloAdmin: true },
    { id: 'gestion', icono: 'pi pi-shield', soloAdmin: false },
  ];
  /** Sección que eligió el usuario; `null` = ninguna todavía (en el celular se ve el menú). */
  seccion: string | null = null;

  /** Secciones que este usuario puede ver: quien no administra solo ve las colas. */
  get secciones(): ReadonlyArray<{ id: string; icono: string; soloAdmin: boolean }> {
    return BandejaEquipoComponent.SECCIONES.filter((s) => this.esAdmin || !s.soloAdmin);
  }

  /** Sección a la vista: la elegida o, si no hay o ya no se puede ver, la primera. */
  get seccionActiva(): string {
    const lista = this.secciones;
    return lista.some((s) => s.id === this.seccion) ? (this.seccion as string) : lista[0].id;
  }

  abrirSeccion(id: string): void {
    this.seccion = id;
  }

  volverAlMenu(): void {
    this.seccion = null;
  }

  /** Ticket 1661: un paso de la puesta en marcha abre su sección y la trae a la vista (en el celular queda abajo). */
  irASeccion(id: string): void {
    if (!this.secciones.some((s) => s.id === id)) return;
    this.abrirSeccion(id);
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    window.requestAnimationFrame(() =>
      document.getElementById('eq-aj-contenido')?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  }

  /** Dato corto de cada sección en el menú (cuántos hay); vacío si no aplica. */
  datoDeSeccion(id: string): string {
    switch (id) {
      case 'equipo': {
        const marcados = (this.asesoresConfig?.personas || []).filter((x) => !!x.marca).length;
        return this.asesoresConfig ? String(marcados) : '';
      }
      case 'colas': return String(this.colas.length);
      case 'cierre': return String(this.motivosCierre.length);
      case 'etiquetas': return String(this.etiquetasCat.length);
      case 'rapidos': return String(this.rapidos.length);
      default: return '';
    }
  }

  trackSeccion(_: number, s: { id: string }): string {
    return s.id;
  }

  filasCola: FilaCola[] = [];
  /** Cola en edición: `null` cerrado, `{}` vacío para una nueva. */
  editando: ColaAtencion | null = null;
  abierto = false;
  /** Última lista que se mandó a guardar, para cerrar el editor solo si fue la de este editor. */
  private enviada = false;
  readonly maxColas = MAX_COLAS;

  /** Correo → nombre del equipo (ticket 1670): la carga por asesor nunca muestra el correo como nombre. */
  private mapaEquipo = new Map<string, string>();

  /** Nombre del asesor: el del equipo (como en «Atiende: …»), el que manda el servidor o uno legible del correo. */
  nombreAsesor(a: CargaAsesor): string {
    return nombreConMapa(a.email, a.nombre, this.mapaEquipo);
  }

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios["equipoCola"]) this.mapaEquipo = mapaDeEquipo(this.equipoCola);
    if (cambios["colas"] || cambios["resumen"]) this.armarFilasCola();
    if (cambios["colasGuardadoOk"] && this.colasGuardadoOk && this.enviada) {
      this.enviada = false;
      this.cerrarEditor();
    }
    if (cambios["resumen"] && this.resumen?.ajustes && !this.sucio) {
      this.form = { ...this.resumen.ajustes };
    }
    // Guardó bien: el formulario vuelve a seguir al servidor.
    if (cambios["guardadoOk"] && this.guardadoOk) {
      this.sucio = false;
      if (this.resumen?.ajustes) this.form = { ...this.resumen.ajustes };
    }
  }

  /**
   * Asesores disponibles: del equipo, que no coordinan y no están ausentes. Con un servidor que aún no
   * manda `enEquipo`/`coordina`, cuenta como antes (todos menos los ausentes).
   */
  get disponibles(): number {
    return (this.resumen?.porAsesor || []).filter((a) => a.enEquipo !== false && !a.coordina && a.estado !== "ausente").length;
  }

  /**
   * Cifras opcionales del servidor: la tarjeta sale solo si llegan (nunca se inventan). La espera vale 0
   * cuando nadie espera; la pantalla la muestra como «—».
   */
  get esperaMasLarga(): number | null {
    return numero(this.resumen?.esperaMasLargaSeg);
  }

  /** null cuando no hay objetivo (el aviso «sin responder» está en 0): la tarjeta no sale. */
  get pasaronObjetivo(): number | null {
    return numero(this.resumen?.pasaronObjetivo);
  }

  /** Objetivo de respuesta, en segundos, para decir cuál es en la tarjeta; null si no llega. */
  get objetivo(): number | null {
    const v = numero(this.resumen?.objetivoSeg);
    return v !== null && v > 0 ? v : null;
  }

  /** Días de la ventana con la que el servidor cuenta «Sin asignar» y «Sin responder»; null si no la manda. */
  get ventanaDias(): number | null {
    const v = numero(this.resumen?.ventanaDias);
    return v !== null && v > 0 ? v : null;
  }

  /** Chats abiertos que quedaron fuera de «Sin asignar» por viejos (0 si el servidor no lo manda). */
  get fueraSinAsignar(): number {
    return numero(this.resumen?.fueraDeVentana?.sinAsignar) || 0;
  }

  /** Chats abiertos que quedaron fuera de «Sin responder» por viejos (0 si el servidor no lo manda). */
  get fueraSinResponder(): number {
    return numero(this.resumen?.fueraDeVentana?.sinResponder) || 0;
  }

  /** Ticket 1303: clave de traducción de un estado del sistema, o null si es uno del comercio. */
  claveEstado(id: string): string | null {
    return CLAVE_ESTADO_BASE[id] || null;
  }

  /** Ticket 1303: nombre de un estado creado por el comercio (si ya no existe, su id). */
  nombreEstadoPropio(id: string): string {
    return (this.estadosPropios || []).find((e) => e.id === id)?.nombre || id;
  }

  /** «45 s», «12 min» o «1 h 5 min». */
  tiempo(seg: number): string {
    return textoSegundos(seg);
  }

  get minutosValidos(): boolean {
    const m = this.form.minutosSinResponder;
    return typeof m === "number" && Number.isInteger(m) && m >= 0 && m <= this.minutosMax;
  }

  get puedeGuardar(): boolean {
    return this.sucio && this.minutosValidos && !this.guardando;
  }

  marcar(): void {
    this.sucio = true;
  }

  cambiarReparto(valor: boolean): void {
    this.form = { ...this.form, repartoAutomatico: !!valor };
    this.marcar();
  }

  cambiarMinutos(valor: unknown): void {
    const n = valor === "" || valor === null || valor === undefined ? NaN : Number(valor);
    this.form = { ...this.form, minutosSinResponder: n };
    this.marcar();
  }

  enviar(): void {
    if (!this.puedeGuardar) return;
    this.guardar.emit({ ...this.form });
  }

  get puedeCrearCola(): boolean {
    return this.esAdmin && this.colas.length < this.maxColas;
  }

  nuevaCola(): void {
    this.editando = null;
    this.enviada = false;
    this.abierto = true;
  }

  editarCola(id: string): void {
    this.editando = this.colas.find((c) => c.id === id) || null;
    this.enviada = false;
    this.abierto = !!this.editando;
  }

  cerrarEditor(): void {
    this.abierto = false;
    this.editando = null;
  }

  /** Reemplaza o suma la cola editada y manda la lista completa. */
  guardarCola(cola: ColaAtencion): void {
    const lista = this.colas.map(paraGuardar);
    const i = cola.id ? lista.findIndex((c) => c.id === cola.id) : -1;
    if (i >= 0) lista[i] = paraGuardar(cola);
    else lista.push(paraGuardar(cola));
    this.enviada = true;
    this.guardarColas.emit(lista);
  }

  guardarCat(clave: string, parcial: Partial<CatalogosAtencion>): void {
    this.guardarCatalogos.emit({ clave, parcial });
  }

  trackCola(_: number, f: FilaCola): string {
    return f.id;
  }

  /** Cada cola con sus cifras; una cola sin fila en el resumen cuenta cero. */
  private armarFilasCola(): void {
    const cifras = new Map((this.resumen?.porCola || []).map((c) => [c.id, c]));
    const filas: FilaCola[] = this.colas
      .filter((c) => !!c.id)
      .map((c) => {
        const r = cifras.get(c.id as string);
        cifras.delete(c.id as string);
        return {
          id: c.id as string,
          nombre: c.nombre,
          activa: c.activa,
          enHorario: r ? r.enHorario : c.enHorario !== false,
          enEspera: r?.enEspera || 0,
          sinResponder: r?.sinResponder || 0,
          chats: r?.chats || 0,
          ...(r?.enBot !== undefined ? { enBot: r.enBot } : {}),
          ...(r?.esperaPromedioSeg !== undefined ? { esperaPromedioSeg: r.esperaPromedioSeg } : {}),
          ...(r?.capacidad ? { capacidad: r.capacidad } : {}),
        };
      });
    // Colas que el resumen conoce y la lista aún no (entre dos refrescos).
    cifras.forEach((r) => filas.push({ ...r }));
    this.filasCola = filas;
  }

  trackAsesor(_: number, a: CargaAsesor): string {
    return a.email;
  }
}
