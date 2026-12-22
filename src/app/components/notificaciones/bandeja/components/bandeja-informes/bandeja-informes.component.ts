import { AuditoriaExportacionesService } from 'src/app/shared/services/auditoria-exportaciones.service';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { FavoritoInforme, GestionService } from "../../../../../shared/services/messaging/gestion.service";

import {
  CifraInforme,
  ColaAtencion,
  FilaInforme,
  FiltrosInformeAtencion,
  InformeAtencion,
  LineaDeCola,
  MiembroAtencion,
} from "../../../../../shared/services/messaging/messaging.models";
import { CANAL_BANDEJA_LABEL } from "../../bandeja.canales";
import { mapaDeEquipo, nombreConMapa, nombreDeCorreo } from "../../../inbox-core/chat-dueno/nombre-asesor";
import { CanalBandeja } from "../../bandeja.models";
import {
  conPorcentaje,
  construirCsv,
  construirCsvResumen,
  descargarCsv,
  diasDelRango,
  fechaCorta,
  FilaDemora,
  filasDemora,
  FILAS_POR_PAGINA,
  hoyColombia,
  MAX_DIAS_INFORME,
  numeroOpcional,
  objetivoPorCola,
  primeraPorAsesor,
  sumarDias,
  textoMinutos,
  textoSegundos,
  TotalConPorcentaje,
} from "./bandeja-informes.util";

/** Lo que se pide al pulsar «Abrir chat» en la auditoría: el chat, sin datos del cliente. */
export interface ChatDelInforme {
  threadId: string;
  canal: string;
  linea: string;
}

/** Valor del filtro de asesor para lo cerrado por el sistema (cierre automático). */
const ASESOR_SISTEMA = "sistema";

/**
 * Pestaña «Informes» de la bandeja (solo quien coordina, D-729). Presentacional: recibe el informe ya
 * leído y avisa lo que la persona pide (consultar, cambiar de página, descargar); quien la aloja llama al
 * servidor. Solo lectura. Los arreglos de entrada son campos estables de quien aloja, nunca de un getter.
 */
@Component({
  selector: "app-bandeja-informes",
  templateUrl: "./bandeja-informes.component.html",
  styleUrls: ["./bandeja-informes.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaInformesComponent implements OnChanges, OnInit {
  @Input() informe: InformeAtencion | null = null;
  @Input() cargando = false;
  /** Mensaje del servidor (422); vacío = el texto general. */
  @Input() error = false;
  @Input() mensajeError = "";
  @Input() descargando = false;
  @Input() errorDescarga = false;
  /** La descarga trajo el máximo y hay más chats. */
  @Input() truncado = false;

  /** Opciones de los filtros (campos estables de quien aloja). */
  @Input() canales: CanalBandeja[] = [];
  @Input() lineas: LineaDeCola[] = [];
  @Input() colas: ColaAtencion[] = [];
  @Input() asesores: MiembroAtencion[] = [];

  /** Filtros completos (con `pagina`). La bandeja lee el servidor y devuelve el informe. */
  @Output() consultar = new EventEmitter<FiltrosInformeAtencion>();
  /** Filtros aplicados (sin `pagina`): la bandeja pide `pagina=0` y arma el CSV. Solo si el informe no trae ya todas las filas. */
  @Output() descargar = new EventEmitter<FiltrosInformeAtencion>();
  /**
   * «Abrir chat» junto a «Contacto» en la auditoría. El botón solo aparece si quien aloja escucha este
   * evento; lleva el id del chat, su canal y su número, nunca nombres ni teléfonos.
   */
  @Output() abrirChat = new EventEmitter<ChatDelInforme>();

  readonly maxDias = MAX_DIAS_INFORME;
  readonly sistema = ASESOR_SISTEMA;

  /** Lo que la persona escribe en el formulario. */
  form = { desde: "", hasta: "", canal: "", lineId: "", colaId: "", asesor: "", motivo: "", cerroPor: "" };
  /** Ticket 1695: pedir también la conversión a cotización y pedido (consulta más pesada, solo si se marca). */
  conConversion = false;
  /** Ticket 1695: informes favoritos de la persona. */
  favoritos: FavoritoInforme[] = [];
  nombreFavorito = "";
  guardandoFavorito = false;
  errorFavorito = "";
  /** Motivos de cierre que la persona ya ha visto en informes (para el filtro). */
  motivosConocidos: string[] = [];
  /** Los filtros con los que se leyó el informe que se ve: lo que usan las páginas y la descarga. */
  aplicados: FiltrosInformeAtencion = {};
  errorFiltro = "";
  /** La persona tocó los filtros: el informe que llega no los pisa. */
  private sucio = false;
  /** Filtros pedidos que aún no tienen su informe: pasan a `aplicados` solo cuando el informe llega. */
  private pedidos: FiltrosInformeAtencion | null = null;

  /** Motivos y etiquetas con su porcentaje (se arman al llegar el informe, no en cada pintado). */
  motivos: TotalConPorcentaje[] = [];
  etiquetas: TotalConPorcentaje[] = [];
  /** La tabla «por cola» lleva la columna «A tiempo» (hay objetivo y el servidor manda sus cifras). */
  objetivoCola = false;
  /** La tabla «por asesor» lleva la primera respuesta (el servidor manda sus cifras por asesor, ticket 1668). */
  asesorPrimera = false;

  /**
   * Auditoría a la vista. Si el informe llegó completo (`pagina` 0, hasta 5000 filas), las páginas se
   * pasan aquí sin volver a leer el servidor; si llegó por páginas, cada página se le pide a la bandeja.
   */
  filasVista: FilaInforme[] = [];
  paginaVista = 1;
  paginasVista = 1;
  totalVista = 0;
  /** El informe trae todas las filas: páginas y descarga se resuelven en el navegador. */
  completo = false;

  /** Demoras por hora del día y por día de la semana (ticket 1668); vacías si el servidor no las manda. */
  demorasHora: FilaDemora[] = [];
  demorasDia: FilaDemora[] = [];

  constructor(
    private translate: TranslateService,
    private gestion: GestionService,
    private cdr: ChangeDetectorRef,
    private auditoria: AuditoriaExportacionesService,
  ) {
    this.rangoPorDefecto();
  }

  ngOnInit(): void {
    this.gestion.favoritosInformes().subscribe({
      next: (r) => {
        this.favoritos = r.favoritos || [];
        this.cdr.markForCheck();
      },
      error: () => undefined, // sin favoritos el informe funciona igual
    });
  }

  /** Aplica un favorito: los últimos N días con sus filtros, y lo consulta. */
  usarFavorito(f: FavoritoInforme): void {
    const hoy = hoyColombia();
    this.form = { desde: sumarDias(hoy, -(f.dias - 1)), hasta: hoy, canal: "", lineId: "", colaId: "", asesor: "", motivo: "", cerroPor: "", ...f.filtros };
    this.sucio = true;
    this.ver();
  }

  guardarComoFavorito(): void {
    const nombre = this.nombreFavorito.trim();
    if (!nombre || this.guardandoFavorito) return;
    const dias = diasDelRango(this.form.desde, this.form.hasta);
    if (isNaN(dias) || dias < 1 || dias > MAX_DIAS_INFORME) {
      this.errorFavorito = "notificaciones.informes3.errorFavoritoRango";
      return;
    }
    const filtros = this.limpiar({ canal: this.form.canal, lineId: this.form.lineId, colaId: this.form.colaId, asesor: this.form.asesor, motivo: this.form.motivo, cerroPor: this.form.cerroPor }) as FavoritoInforme["filtros"];
    this.guardandoFavorito = true;
    this.errorFavorito = "";
    this.gestion.guardarFavoritosInformes([...this.favoritos, { nombre, dias, filtros }]).subscribe({
      next: (r) => {
        this.favoritos = r.favoritos || [];
        this.nombreFavorito = "";
        this.guardandoFavorito = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardandoFavorito = false;
        this.errorFavorito = e?.status === 422 && e?.error?.message ? e.error.message : "notificaciones.informes3.errorFavorito";
        this.cdr.markForCheck();
      },
    });
  }

  quitarFavorito(f: FavoritoInforme): void {
    this.gestion.guardarFavoritosInformes(this.favoritos.filter((x) => x !== f)).subscribe({
      next: (r) => {
        this.favoritos = r.favoritos || [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.errorFavorito = "notificaciones.informes3.errorFavorito";
        this.cdr.markForCheck();
      },
    });
  }

  trackFavorito(_i: number, f: FavoritoInforme): string {
    return f.nombre;
  }

  /** Tablas de conversión que trae el servidor, con su título por clave literal. */
  get tablasConversion(): { titulo: string; filas: import("../../../../../shared/services/messaging/messaging.models").FilaConversion[] }[] {
    const c = this.informe?.resumen?.conversion;
    if (!c) return [];
    return [
      { titulo: "notificaciones.informes3.conv.porAsesor", filas: c.porAsesor },
      { titulo: "notificaciones.informes3.conv.porCola", filas: c.porCola },
      { titulo: "notificaciones.informes3.conv.porCanal", filas: c.porCanal },
      { titulo: "notificaciones.informes3.conv.porLinea", filas: c.porLinea },
      { titulo: "notificaciones.informes3.conv.porOrigen", filas: c.porOrigen },
      { titulo: "notificaciones.informes3.conv.porReferencia", filas: c.porReferencia || [] },
    ].filter((t) => t.filas && t.filas.length);
  }

  /** Moneda sin decimales, como se lee en Colombia. */
  dinero(v: number | null | undefined): string {
    return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(v || 0);
  }

  get hayMasCifras(): boolean {
    const r = this.informe?.resumen;
    return !!r && (r.resolucionSeg !== undefined || !!r.opttia || (r.porOrigen || []).length > 0 || !!r.conversion);
  }

  /** Nombre visible del número o cuenta de una fila (D-729); el mapa se arma al cambiar `lineas`. */
  private nombresLinea = new Map<string, string>();
  nombreLinea(id: string): string {
    return this.nombresLinea.get(id) || String(id || "").replace(/^red_/, "");
  }

  /** Correo → nombre del equipo (ticket 1670): el asesor sale con su nombre, nunca con el correo. */
  private mapaAsesores = new Map<string, string>();

  /** Nombre del asesor de una fila «por asesor»: el del equipo, el que manda el servidor o uno legible del correo. */
  nombreAsesor(f: CifraInforme): string {
    return nombreConMapa(f.clave, f.nombre, this.mapaAsesores);
  }

  /** Opción del filtro por asesor. */
  nombreOpcion(a: MiembroAtencion): string {
    return nombreConMapa(a.email, a.nombre, this.mapaAsesores);
  }

  /** Columnas Asesor y «Cerró por» de la auditoría: si el servidor mandara un correo, se muestra legible. */
  legible(texto: string | null | undefined): string {
    return nombreDeCorreo(texto);
  }

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios["asesores"]) this.mapaAsesores = mapaDeEquipo(this.asesores);
    if (cambios["lineas"]) this.nombresLinea = new Map((this.lineas || []).map((l) => [l.id, l.nombre]));
    if (cambios["informe"]) {
      this.anotarMotivos();
      this.armarVista();
      this.demorasHora = filasDemora(this.informe?.resumen?.demoras?.porHora);
      this.demorasDia = filasDemora(this.informe?.resumen?.demoras?.porDia);
    }
    if (cambios["informe"] && this.informe && this.pedidos) {
      // Llegó el informe de los filtros pedidos: ahora sí son los de la pantalla (páginas y descarga).
      this.aplicados = this.pedidos;
      this.pedidos = null;
    } else if (cambios["informe"] && this.informe && !this.sucio) {
      // Primera lectura (rango por defecto del servidor): el formulario la sigue.
      this.form = { ...this.form, desde: this.informe.rango.desde, hasta: this.informe.rango.hasta };
      this.aplicados = { desde: this.informe.rango.desde, hasta: this.informe.rango.hasta };
    }
    if (!this.informe && !this.form.desde) this.rangoPorDefecto();
  }

  /** Los motivos del informe que se ve alimentan el filtro de motivo (sin perder los ya vistos). */
  private anotarMotivos(): void {
    const nuevos = (this.informe?.resumen?.porMotivo || []).map((m) => m.nombre).filter((n) => !!n);
    this.motivosConocidos = Array.from(new Set([...this.motivosConocidos, ...nuevos])).sort((a, b) => a.localeCompare(b, "es"));
  }

  private rangoPorDefecto(): void {
    const hoy = hoyColombia();
    this.form = { ...this.form, desde: sumarDias(hoy, -6), hasta: hoy };
  }

  tocar(): void {
    this.sucio = true;
    this.errorFiltro = "";
  }

  /** «Ver informe»: valida el rango y pide la página 1. */
  ver(): void {
    const { desde, hasta } = this.form;
    const dias = diasDelRango(desde, hasta);
    if (isNaN(dias)) {
      this.errorFiltro = "notificaciones.bandeja.informes.errorFecha";
      return;
    }
    if (dias < 1) {
      this.errorFiltro = "notificaciones.bandeja.informes.errorOrden";
      return;
    }
    if (dias > MAX_DIAS_INFORME) {
      this.errorFiltro = "notificaciones.bandeja.informes.errorRango";
      return;
    }
    this.errorFiltro = "";
    this.sucio = true;
    this.pedidos = this.limpiar({ ...this.form });
    if (this.conConversion) this.pedidos = { ...this.pedidos, conversion: true };
    // Una sola lectura con todas las filas (`pagina` 0): las páginas y la descarga ya no vuelven al servidor.
    this.consultar.emit({ ...this.pedidos, pagina: 0 });
  }

  reintentar(): void {
    if (this.pedidos) this.consultar.emit({ ...this.pedidos, pagina: 0 });
    else if (this.completo || !this.informe) this.consultar.emit({ ...this.aplicados, pagina: 0 });
    else this.consultar.emit({ ...this.aplicados, pagina: this.informe.pagina || 1 });
  }

  irA(pagina: number): void {
    if (!this.informe) return;
    if (pagina < 1 || pagina > this.paginasVista) return;
    if (this.completo) {
      this.paginaVista = pagina;
      this.cortarPagina();
      return;
    }
    if (this.cargando) return;
    this.pedidos = null; // la página es del informe que se ve, no de filtros pendientes
    this.consultar.emit({ ...this.aplicados, pagina });
  }

  bajar(): void {
    if (this.descargando) return;
    // Con todas las filas en memoria el CSV se arma aquí, sin otra lectura.
    if (this.completo && this.informe) {
      const inf = this.informe;
      descargarCsv(construirCsv(inf.filas || [], this.textosAuditoria()), `informe-atencion-${inf.rango.desde}-${inf.rango.hasta}.csv`);
      this.auditoria.registrar('informe_atencion', (inf.filas || []).length);
      return;
    }
    this.descargar.emit({ ...this.aplicados });
  }

  /** «Descargar resumen»: cifras y tablas pequeñas del informe que se ve, sin otra llamada al servidor. */
  bajarResumen(): void {
    const inf = this.informe;
    if (!inf) return;
    // Claves completas y literales: así el chequeo de i18n las encuentra.
    const t = (k: string, p?: Record<string, unknown>) => this.traducir(k, p);
    const csv = construirCsvResumen(inf.resumen, {
      titulo: t("notificaciones.informes2.csvTitulo", { desde: fechaCorta(inf.rango.desde), hasta: fechaCorta(inf.rango.hasta) }),
      cifras: t("notificaciones.informes2.csvCifras"),
      valor: t("notificaciones.informes2.csvValor"),
      creados: t("notificaciones.bandeja.informes.creados"),
      cerrados: t("notificaciones.bandeja.informes.cerrados"),
      abiertos: t("notificaciones.bandeja.informes.abiertos"),
      sinResponder: t("notificaciones.informes2.sinResponderNuevos"),
      primeraRespuestaSeg: t("notificaciones.informes2.csvPrimeraSeg"),
      conPrimeraRespuesta: t("notificaciones.informes2.csvConPrimera"),
      opcionales: {
        clientesNuevos: t("notificaciones.informes2.clientesNuevos"),
        clientesVuelven: t("notificaciones.informes2.clientesVuelven"),
        reabiertos: t("notificaciones.informes2.reabiertos"),
        p90Seg: t("notificaciones.informes2.csvP90Seg"),
        dentroObjetivoPct: t("notificaciones.informes2.csvDentroObjetivo"),
      },
      porCanal: t("notificaciones.bandeja.informes.porCanal"),
      porCola: t("notificaciones.bandeja.informes.porCola"),
      porAsesor: t("notificaciones.bandeja.informes.porAsesor"),
      porMotivo: t("notificaciones.bandeja.informes.porMotivo"),
      porEtiqueta: t("notificaciones.bandeja.informes.porEtiqueta"),
      colCanal: t("notificaciones.bandeja.informes.colCanal"),
      colCola: t("notificaciones.bandeja.informes.colCola"),
      colAsesor: t("notificaciones.bandeja.informes.colAsesor"),
      colMotivo: t("notificaciones.bandeja.informes.colMotivo"),
      colEtiqueta: t("notificaciones.bandeja.informes.colEtiqueta"),
      colCreados: t("notificaciones.bandeja.informes.colCreados"),
      colCerrados: t("notificaciones.bandeja.informes.colCerrados"),
      colTotal: t("notificaciones.bandeja.informes.colTotal"),
      colPct: t("notificaciones.informes2.colPct"),
      colPctEtiquetas: t("notificaciones.informes2.colPctEtiquetas"),
      sinCola: t("notificaciones.bandeja.informes.sinCola"),
      sinAsignar: t("notificaciones.bandeja.informes.sinAsignar"),
      sistema: t("notificaciones.bandeja.informes.sistema"),
      nombreCanal: (c) => this.nombreCanal(c),
    });
    descargarCsv(csv, `resumen-atencion-${inf.rango.desde}-${inf.rango.hasta}.csv`);
  }

  /** El host escucha «Abrir chat»: solo entonces se muestra el botón. */
  get puedeAbrirChat(): boolean {
    return this.abrirChat.observed;
  }

  abrir(f: FilaInforme): void {
    this.abrirChat.emit({ threadId: f.threadId, canal: f.canal, linea: f.linea });
  }

  /** Mismos textos y columnas que la descarga que arma la bandeja. */
  private textosAuditoria() {
    // Claves completas y literales: así el chequeo de i18n las encuentra.
    return {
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
      nombreCanal: (c: string) => this.nombreCanal(c),
      nombreLinea: (id: string) =>
        this.nombresLinea.get(id) || CANAL_BANDEJA_LABEL[String(id).replace(/^red_/, "") as CanalBandeja] || id,
    };
  }

  private traducir(clave: string, params?: Record<string, unknown>): string {
    const v = this.translate.instant(clave, params);
    return typeof v === "string" ? v : clave;
  }

  /** Arma lo que se ve del informe recién llegado: barras de motivos y etiquetas, y la página de la auditoría. */
  private armarVista(): void {
    const inf = this.informe;
    this.motivos = conPorcentaje(inf?.resumen?.porMotivo);
    this.etiquetas = conPorcentaje(inf?.resumen?.porEtiqueta);
    this.objetivoCola = objetivoPorCola(inf?.resumen);
    this.asesorPrimera = primeraPorAsesor(inf?.resumen);
    if (!inf) {
      this.completo = false;
      this.filasVista = [];
      this.paginaVista = this.paginasVista = 1;
      this.totalVista = 0;
      return;
    }
    this.completo = inf.pagina === 0;
    if (this.completo) {
      // El texto dice el total real del servidor (puede pasar de las 5000 filas que llegan);
      // las páginas se cuentan con las filas que sí están en memoria.
      const recibidas = (inf.filas || []).length;
      this.totalVista = typeof inf.total === "number" ? inf.total : recibidas;
      this.paginasVista = Math.max(1, Math.ceil(recibidas / FILAS_POR_PAGINA));
      this.paginaVista = 1;
      this.cortarPagina();
    } else {
      this.filasVista = inf.filas || [];
      this.paginaVista = inf.pagina || 1;
      this.paginasVista = inf.paginas || 1;
      this.totalVista = inf.total || 0;
    }
  }

  private cortarPagina(): void {
    const todas = this.informe?.filas || [];
    const desde = (this.paginaVista - 1) * FILAS_POR_PAGINA;
    this.filasVista = todas.slice(desde, desde + FILAS_POR_PAGINA);
  }

  private limpiar(f: Record<string, string>): FiltrosInformeAtencion {
    const res: Record<string, string> = {};
    Object.keys(f).forEach((k) => {
      if (f[k]) res[k] = f[k];
    });
    return res as FiltrosInformeAtencion;
  }

  // ─── Texto de la tabla ───

  nombreCanal(canal: string): string {
    return CANAL_BANDEJA_LABEL[canal as CanalBandeja] || canal;
  }

  /** Los nombres de «sin cola», «sin asignar» y «sistema» vienen del servidor en español: se traducen por su clave. */
  claveNombre(tipo: "cola" | "asesor", f: CifraInforme): string | null {
    if (tipo === "cola" && f.clave === "") return "notificaciones.bandeja.informes.sinCola";
    if (tipo === "asesor" && f.clave === "") return "notificaciones.bandeja.informes.sinAsignar";
    if (tipo === "asesor" && f.clave === ASESOR_SISTEMA) return "notificaciones.bandeja.informes.sistema";
    return null;
  }

  seg(s: number | null | undefined): string {
    return textoSegundos(s);
  }

  min(m: number | null | undefined): string {
    return textoMinutos(m);
  }

  trackIdx(i: number): number {
    return i;
  }

  trackFila(_i: number, f: { threadId: string }): string {
    return f.threadId;
  }

  get hayDatos(): boolean {
    const r = this.informe?.resumen;
    return !!r && (r.creados > 0 || r.cerrados > 0);
  }

  /** Rango en `dd/MM/yyyy`. */
  fecha(f: string): string {
    return fechaCorta(f);
  }

  /** Una cifra que el servidor puede mandar o no (nunca se inventa): null = no se muestra. */
  opcional(v: unknown): number | null {
    return numeroOpcional(v);
  }

  /** Hay más filas de las que se leyeron (la descarga o el informe completo llegaron al máximo). */
  get hayTruncado(): boolean {
    return this.truncado || (this.completo && !!this.informe?.truncado);
  }
}
