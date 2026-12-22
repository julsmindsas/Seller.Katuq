import { WhatsappThread, claveChat } from "../whatsapp-inbox/models/whatsapp-thread.model";
import { MetaCanal, MetaHilo } from "../meta-inbox/models/meta-thread.model";
import { ItemRelacionado } from "../../../shared/services/messaging/messaging.models";
import {
  ASESOR_SIN_ASIGNAR,
  CanalBandeja,
  ConversacionRed,
  ConversacionResumen,
  ConversacionWhatsapp,
  FiltroBandeja,
} from "./bandeja.models";

/** Funciones puras de la bandeja: sin Angular ni HTTP. */

export function desdeWhatsapp(hilo: WhatsappThread): ConversacionWhatsapp {
  const lineId = hilo.line?.id;
  return {
    clave: `whatsapp|${claveChat(hilo.phoneHash, lineId)}`,
    canal: "whatsapp",
    lineId: lineId || undefined,
    nombre: hilo.contactName || "",
    resumen: hilo.lastMessageSnippet || "",
    ultimoEn: hilo.lastMessageAt,
    ultimaDireccion: hilo.lastDirection === "inbound" ? "inbound" : "outbound",
    sinLeer: hilo.unreadCount || 0,
    linea: hilo.line || undefined,
    dueno: hilo.owner || undefined,
    threadId: hilo.threadId || undefined,
    colaId: hilo.colaId || undefined,
    cerrado: hilo.cerrado === true,
    motivoCierre: hilo.motivoCierre || undefined,
    ...datosDeCierre(hilo),
    etiquetas: hilo.etiquetas || undefined,
    sinResponderDesde: hilo.threadId ? leerSinResponderDesde(hilo) : undefined,
    ultimoEntranteEn: isoValido(hilo.lastInboundAt),
    ...gestionDeHilo(hilo),
    origen: hilo,
  };
}

/**
 * `sinResponderDesde` tal como lo manda el servidor en la fila: texto, `null` o ausente (`undefined`). Cualquier
 * otro valor cuenta como ausente, para no esconder un chat por un dato raro.
 */
export function leerSinResponderDesde(fila: object): string | null | undefined {
  if (!("sinResponderDesde" in fila)) return undefined;
  const v = (fila as { sinResponderDesde?: unknown }).sinResponderDesde;
  if (v === null) return null;
  return typeof v === "string" && v.trim() ? v : undefined;
}

/**
 * ¿El cliente espera respuesta de una persona? Con el dato del hilo de atención (`sinResponderDesde`) manda ese
 * dato: así cuenta también el chat que Opttia pasó a un asesor aunque el último mensaje sea del bot. Sin el dato,
 * la regla de siempre: el último mensaje es del cliente. Un chat cerrado nunca cuenta (D-728).
 * Daniel (30-nov): igual que Equipo y la cifra del servidor, solo cuentan los chats con algún mensaje en los últimos
 * `VENTANA_SIN_RESPONDER_DIAS` días; si no se sabe la fecha, cuenta (no se esconde un chat por un dato raro).
 */
export const VENTANA_SIN_RESPONDER_DIAS = 30;

export function esSinResponder(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  if (c.cerrado) return false;
  const espera = c.sinResponderDesde !== undefined ? !!c.sinResponderDesde : c.ultimaDireccion === "inbound";
  if (!espera) return false;
  const fechas = [Date.parse(c.ultimoEn || ""), Date.parse(c.sinResponderDesde || "")].filter((n) => Number.isFinite(n));
  if (!fechas.length) return true;
  return Math.max(...fechas) >= ahoraMs - VENTANA_SIN_RESPONDER_DIAS * 24 * 60 * 60 * 1000;
}

/**
 * Ticket 1303: cuánto lleva esperando el cliente (minutos enteros) y si ya pasó el objetivo de respuesta, con la regla
 * de «pasaron el objetivo» de Equipo (espera >= objetivo). Solo para filas con `sinResponderDesde` en texto (hilo de
 * atención) que cuentan como sin responder. null = no se muestra nada: sin objetivo (0 o no llegó), chat cerrado o
 * respondido, o fila sin el dato (número compartido de Katuq, redes sin hilo).
 */
export function esperaDeFila(
  c: ConversacionResumen,
  objetivoMin: number | null | undefined,
  ahoraMs: number = Date.now(),
): { minutos: number; pasoObjetivo: boolean } | null {
  if (typeof objetivoMin !== "number" || !Number.isFinite(objetivoMin) || objetivoMin <= 0) return null;
  if (typeof c.sinResponderDesde !== "string" || !esSinResponder(c, ahoraMs)) return null;
  const desde = Date.parse(c.sinResponderDesde);
  if (!Number.isFinite(desde)) return null;
  const seg = Math.max(0, Math.floor((ahoraMs - desde) / 1000));
  return { minutos: Math.floor(seg / 60), pasoObjetivo: seg >= objetivoMin * 60 };
}

/** Chat sin dueño. Sin threadId (número compartido de Katuq) no se puede asignar: no cuenta como «sin asignar». */
export function esSinAsignar(c: ConversacionResumen): boolean {
  return !!c.threadId && !(c.dueno?.email || "").trim();
}

/**
 * Ticket 1663, vista «Nuevos»: chat abierto, sin asignar y con algún mensaje en los últimos
 * `VENTANA_SIN_RESPONDER_DIAS` días, igual que «Sin asignar» de Equipo. Si no se sabe la fecha, cuenta.
 * Incluye los chats sin dueño que atiende Opttia: la fila no dice si el bot los atiende (eso vive en la sesión del
 * bot, no en el hilo), así que «En bot» no se puede separar desde aquí.
 */
export function esNuevo(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  if (c.cerrado || !esSinAsignar(c)) return false;
  return esReciente(c, ahoraMs);
}

/**
 * Ticket 1663, vista «En curso»: lo contrario de «Nuevos» entre los abiertos. Chat abierto con hilo de atención,
 * con asesor y con algún mensaje en los últimos `VENTANA_SIN_RESPONDER_DIAS` días. Si no se sabe la fecha, cuenta.
 */
export function esEnCurso(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  if (c.cerrado || !c.threadId || esSinAsignar(c)) return false;
  return esReciente(c, ahoraMs);
}

/** ¿Algún mensaje en los últimos `VENTANA_SIN_RESPONDER_DIAS` días? Sin fecha conocida, sí (no se esconde nada). */
function esReciente(c: ConversacionResumen, ahoraMs: number): boolean {
  const fechas = [Date.parse(c.ultimoEn || ""), Date.parse(c.sinResponderDesde || "")].filter((n) => Number.isFinite(n));
  if (!fechas.length) return true;
  return Math.max(...fechas) >= ahoraMs - VENTANA_SIN_RESPONDER_DIAS * 24 * 60 * 60 * 1000;
}

/** Ticket 1663: minutos que marca el filtro «por responder hace más de…» (fijo, como lo pide el ticket). */
export const MINUTOS_ESPERA_LARGA = 15;

/**
 * Desde cuándo (ms) espera el cliente a una persona, según el hilo de atención. Solo las filas que traen
 * `sinResponderDesde` lo saben; las demás (y las que no esperan) dan null.
 */
export function esperaDesdeMs(c: ConversacionResumen, ahoraMs: number = Date.now()): number | null {
  if (!c.sinResponderDesde || !esSinResponder(c, ahoraMs)) return null;
  const t = Date.parse(c.sinResponderDesde);
  return Number.isFinite(t) ? t : null;
}

/** Ticket 1663: sin responder hace más de `MINUTOS_ESPERA_LARGA` minutos (solo filas con `sinResponderDesde`). */
export function esEsperaLarga(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  const desde = esperaDesdeMs(c, ahoraMs);
  return desde !== null && ahoraMs - desde > MINUTOS_ESPERA_LARGA * 60 * 1000;
}

const HORA_MS = 60 * 60 * 1000;

/** Ticket 1404: en WhatsApp, Instagram y Facebook se responde sin plantilla hasta 24 h después del último mensaje del cliente. */
export const VENTANA_RESPUESTA_HORAS = 24;

/**
 * Ticket 1404: un chat sale en «Ventana por vencer» cuando le quedan estas horas o menos para responder sin plantilla
 * (el cliente escribió hace entre 20 y 24 horas). Es el único número que hay que cambiar para ajustarlo.
 */
export const HORAS_VENTANA_POR_VENCER = 4;

/**
 * Ticket 1404: hora (ms) en que se cierra la ventana de 24 h del chat, o null si no se sabe. Usa el último entrante
 * que manda el servidor y, si el último mensaje de la fila es del cliente (también uno que llegó en vivo), ese; gana
 * el más reciente. TikTok no cuenta: su ventana sigue otra regla (D-709).
 */
export function cierreVentana(c: ConversacionResumen): number | null {
  if (c.canal === "tiktok") return null;
  const entrantes = [Date.parse(c.ultimoEntranteEn || "")];
  if (c.ultimaDireccion === "inbound") entrantes.push(Date.parse(c.ultimoEn || ""));
  const validos = entrantes.filter((n) => Number.isFinite(n));
  if (!validos.length) return null;
  return Math.max(...validos) + VENTANA_RESPUESTA_HORAS * HORA_MS;
}

/**
 * Ticket 1404, vista «Ventana por vencer»: chat abierto cuya ventana de 24 h sigue abierta pero se cierra en
 * `HORAS_VENTANA_POR_VENCER` horas o menos. Ya vencida o sin dato, no cuenta. Es una guía: al enviar decide el servidor.
 */
export function esVentanaPorVencer(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  if (c.cerrado) return false;
  const cierre = cierreVentana(c);
  if (cierre === null) return false;
  const queda = cierre - ahoraMs;
  return queda > 0 && queda <= HORAS_VENTANA_POR_VENCER * HORA_MS;
}

/**
 * Cifra de «Sin responder» de la lista (ticket 1670), igual a lo que muestra el filtro. El servidor cuenta los
 * hilos de atención que tienen `sinResponderDesde`; esas filas llegan con el dato (texto o null) y salen solo de su
 * cifra. Las filas sin el dato (número compartido de Katuq, redes sin hilo, hilos que aún no lo guardan) el
 * servidor no las cuenta, pero el filtro sí las muestra (regla de quién escribió último): esas se suman de lo
 * cargado. Sin la cifra del servidor, todo sale de lo cargado. `locales` son las que se sumaron de lo cargado.
 */
export function contarSinResponder(
  todas: ConversacionResumen[],
  servidor: number | null,
  ahoraMs: number = Date.now(),
): { total: number; locales: number } {
  const locales = todas.filter((c) => (servidor === null || c.sinResponderDesde === undefined) && esSinResponder(c, ahoraMs)).length;
  return { total: (servidor ?? 0) + locales, locales };
}

/** Ticket 1301: prefijo del id de «línea» de un chat de Instagram o Facebook: identifica la cuenta, no un número. */
export const PREFIJO_CUENTA = "cuenta:";

export function desdeRed(hilo: MetaHilo): ConversacionRed {
  // Con varias cuentas conectadas el chat dice por cuál entró; el filtro de la bandeja usa ese id.
  const cuenta = hilo.cuentaId
    ? {
        lineId: `${PREFIJO_CUENTA}${hilo.canal}:${hilo.cuentaId}`,
        linea: { id: `${PREFIJO_CUENTA}${hilo.canal}:${hilo.cuentaId}`, displayName: hilo.cuentaNombre || "", displayPhone: "" },
      }
    : {};
  return {
    ...cuenta,
    clave: `${hilo.canal}|${hilo.identidadHash}`,
    canal: hilo.canal,
    nombre: hilo.contactoNombre || "",
    resumen: hilo.ultimoMensajeResumen || "",
    ultimoEn: hilo.ultimoMensajeEn,
    ultimaDireccion: hilo.ultimaDireccion === "inbound" ? "inbound" : "outbound",
    // Sin la bandera el servidor no manda `noLeidos`: queda en 0 y la fila no muestra insignia.
    sinLeer: Math.max(0, Math.floor(Number(hilo.noLeidos) || 0)),
    // Sin la bandera el servidor no manda dueño ni threadId: quedan vacíos y nada cambia.
    dueno: hilo.owner || undefined,
    threadId: hilo.threadId || `red_${hilo.canal}__${hilo.identidadHash}`,
    colaId: hilo.colaId || undefined,
    cerrado: hilo.cerrado === true,
    motivoCierre: hilo.motivoCierre || undefined,
    ...datosDeCierre(hilo),
    etiquetas: hilo.etiquetas || undefined,
    // Solo con el hilo de atención que manda el servidor (con la bandeja); si no, la regla de siempre.
    sinResponderDesde: hilo.threadId ? leerSinResponderDesde(hilo) : undefined,
    // Ticket 1404: Instagram y Facebook traen la ventana del servidor (último entrante + 24 h). TikTok tiene otra regla.
    ultimoEntranteEn: hilo.canal === "tiktok" ? undefined : entranteDeVentana(hilo.ventana?.expiraEn),
    ...gestionDeHilo(hilo),
    origen: hilo,
  };
}

/** Ticket 1663: pospuesto y prioridad tal como los manda el servidor en la fila (solo si el chat los tiene). */
function gestionDeHilo(hilo: { pospuestoHasta?: unknown; pospuestoNota?: unknown; prioridad?: unknown }): Pick<
  ConversacionResumen,
  "pospuestoHasta" | "pospuestoNota" | "prioridad"
> {
  const r: Pick<ConversacionResumen, "pospuestoHasta" | "pospuestoNota" | "prioridad"> = {};
  const hasta = isoValido(hilo.pospuestoHasta);
  if (hasta) {
    r.pospuestoHasta = hasta;
    if (typeof hilo.pospuestoNota === "string" && hilo.pospuestoNota.trim()) r.pospuestoNota = hilo.pospuestoNota;
  }
  if (hilo.prioridad === "alta" || hilo.prioridad === "baja") r.prioridad = hilo.prioridad;
  return r;
}

/** Ticket 1663: ¿el chat está pospuesto y su hora aún no llega? Pasada la hora, vuelve solo a la lista. */
export function esPospuesto(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  if (c.cerrado || !c.pospuestoHasta) return false;
  const t = Date.parse(c.pospuestoHasta);
  return Number.isFinite(t) && t > ahoraMs;
}

/**
 * Ticket 1663: ¿Opttia atiende hoy este chat? Las sesiones del bot (solo lectura) se identifican por
 * `phoneHash` (solo en estado «bot», WhatsApp); las redes no tienen bot.
 */
export function esEnBot(c: ConversacionResumen, sesionesBot: ReadonlySet<string>): boolean {
  if (c.cerrado || c.canal !== "whatsapp" || sesionesBot.size === 0) return false;
  const hash = (c.origen as { phoneHash?: string }).phoneHash || "";
  return !!hash && sesionesBot.has(hash);
}

/** Ticket 1663: la ventana de 24 h ya cerró (el chat solo admite plantilla). Sin dato, no se afirma. */
export function ventanaCerrada(c: ConversacionResumen, ahoraMs: number = Date.now()): boolean {
  if (c.cerrado) return false;
  const cierre = cierreVentana(c);
  return cierre !== null && cierre <= ahoraMs;
}

/** Texto ISO legible o `undefined` (un dato raro cuenta como «no se sabe»). */
function isoValido(v: unknown): string | undefined {
  return typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : undefined;
}

/** Ticket 1404: hora del último entrante de una red a partir de cuándo cierra su ventana (`expiraEn` − 24 h). */
function entranteDeVentana(expiraEn: string | null | undefined): string | undefined {
  const t = Date.parse(expiraEn || "");
  return Number.isFinite(t) ? new Date(t - VENTANA_RESPUESTA_HORAS * HORA_MS).toISOString() : undefined;
}

/**
 * Ticket 1671: cuándo y quién cerró, tal como lo manda el servidor en la fila (solo si el chat está cerrado). Un
 * dato que no es texto se ignora. Sin él (servidor viejo), los filtros de «Cerrados» por fecha y persona no lo
 * encuentran.
 */
export function datosDeCierre(
  hilo: { cerrado?: boolean; cerradoEn?: string | null; cerradoPor?: string | null; cerradoPorNombre?: string | null },
): { cerradoEn?: string; cerradoPor?: string; cerradoPorNombre?: string } {
  if (hilo.cerrado !== true) return {};
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const por = texto(hilo.cerradoPor);
  return {
    cerradoEn: texto(hilo.cerradoEn),
    cerradoPor: por ? por.toLowerCase() : undefined,
    cerradoPorNombre: texto(hilo.cerradoPorNombre),
  };
}

/**
 * Ticket 1671: ¿el chat cerrado cumple los filtros de «Cerrados»? Motivo exacto, quién cerró y el día del cierre
 * (`AAAA-MM-DD` del navegador, ambos extremos incluidos). Con fecha pedida y sin fecha conocida, no cumple.
 */
export function cumpleFiltrosDeCierre(c: ConversacionResumen, filtro: FiltroBandeja): boolean {
  if (filtro.cierreMotivo && (c.motivoCierre || "") !== filtro.cierreMotivo) return false;
  if (filtro.cierrePor && (c.cerradoPor || "") !== filtro.cierrePor.trim().toLowerCase()) return false;
  if (filtro.cierreDesde || filtro.cierreHasta) {
    const dia = diaLocal(c.cerradoEn);
    if (!dia) return false;
    if (filtro.cierreDesde && dia < filtro.cierreDesde) return false;
    if (filtro.cierreHasta && dia > filtro.cierreHasta) return false;
  }
  return true;
}

/** `AAAA-MM-DD` del día (hora del navegador) de una fecha ISO; vacío si no se puede leer. */
export function diaLocal(iso: string | null | undefined): string {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Clave de fila de un chat relacionado: la misma que arman desdeWhatsapp y desdeRed. */
export function claveRelacionado(item: Pick<ItemRelacionado, "canal" | "hash" | "lineId">): string {
  return item.canal === "whatsapp"
    ? `whatsapp|${claveChat(item.hash, item.lineId)}`
    : `${item.canal}|${item.hash}`;
}

/**
 * Fila mínima válida para abrir un chat relacionado que no está en la lista cargada (otra página de WhatsApp,
 * filtro «Cerrados», fuera de los 90 días). Sin texto de mensajes: el detalle trae la conversación por su cuenta.
 */
export function desdeRelacionado(item: ItemRelacionado): ConversacionResumen {
  const direccion = item.ultimaDireccion === "inbound" ? "inbound" : "outbound";
  if (item.canal === "whatsapp") {
    return desdeWhatsapp({
      phoneHash: item.hash,
      phoneMasked: item.phoneMasked || "",
      contactName: item.nombre || "",
      lastMessageAt: item.ultimoEn,
      lastMessageSnippet: "",
      unreadCount: 0,
      lastDirection: direccion,
      messageCount: 0,
      threadId: item.threadId || null,
      line: item.lineId
        ? { id: item.lineId, displayName: item.linea?.nombre || "", displayPhone: item.linea?.telefono || "" }
        : null,
      owner: item.owner || null,
      colaId: item.colaId || null,
      cerrado: item.cerrado === true,
      motivoCierre: item.motivoCierre || null,
      etiquetas: item.etiquetas,
    });
  }
  const canal = item.canal as MetaCanal;
  return desdeRed({
    identidadHash: item.hash,
    canal,
    contactoNombre: item.nombre || null,
    ultimoMensajeEn: item.ultimoEn,
    ultimoMensajeResumen: "",
    ultimaDireccion: direccion,
    totalMensajes: 0,
    // El detalle pide la ventana real al abrir; mientras llega el campo de respuesta queda cerrado.
    ventana: { abierta: false, minutosRestantes: 0, expiraEn: null },
    threadId: item.threadId || null,
    owner: item.owner || null,
    colaId: item.colaId || null,
    cerrado: item.cerrado === true,
    motivoCierre: item.motivoCierre || null,
    etiquetas: item.etiquetas,
  });
}

/** Lo que guarda un id de hilo de atención: `<línea>__<hash del contacto>` (redes: `red_<canal>__<hash>`). */
export function partesDeThreadId(threadId: string): { lineId: string; hash: string } | null {
  const id = (threadId || "").trim();
  const i = id.lastIndexOf("__");
  if (i <= 0 || i + 2 >= id.length) return null;
  return { lineId: id.slice(0, i), hash: id.slice(i + 2) };
}

/** Lo que se sabe de un chat del informe que no está en la lista cargada (de `GET /atencion/threads/:id`). */
export interface DatosHiloInforme {
  owner?: { email: string; nombre: string } | null;
  colaId?: string | null;
  cerrado?: boolean;
  motivoCierre?: string | null;
  etiquetas?: string[];
  /** WhatsApp: nombre y teléfono del número del comercio, si se conocen. */
  linea?: { nombre: string; telefono: string };
}

/**
 * Fila mínima para abrir desde el informe un chat que no está en la lista cargada (otra página, cerrado o viejo).
 * Sale del id del hilo, que ya lleva la línea y el hash del contacto: sin nombre ni número del cliente. El
 * detalle trae la conversación y la ficha por su cuenta. Null si el id no tiene esa forma.
 */
export function desdeHiloDelInforme(
  canal: CanalBandeja,
  threadId: string,
  datos: DatosHiloInforme = {},
): ConversacionResumen | null {
  const partes = partesDeThreadId(threadId);
  if (!partes) return null;
  if (canal !== "whatsapp" && partes.lineId !== `red_${canal}`) return null;
  return desdeRelacionado({
    canal,
    lineId: partes.lineId,
    linea: canal === "whatsapp" && datos.linea ? { id: partes.lineId, ...datos.linea } : undefined,
    hash: partes.hash,
    nombre: "",
    ultimoEn: "",
    ultimaDireccion: "inbound",
    threadId,
    owner: datos.owner || undefined,
    colaId: datos.colaId || undefined,
    cerrado: datos.cerrado === true,
    motivoCierre: datos.motivoCierre || undefined,
    etiquetas: datos.etiquetas,
    // No se usa para armar la fila: lo pide el tipo del chat relacionado.
    porque: "mismo_telefono",
  });
}

function epoch(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Junta varias listas en una, sin repetir claves (gana la primera vez que
 * aparece) y de la conversación más reciente a la más antigua.
 */
export function mezclar(listas: ConversacionResumen[][]): ConversacionResumen[] {
  const vistas = new Set<string>();
  const todas: ConversacionResumen[] = [];
  for (const lista of listas) {
    for (const c of lista) {
      if (vistas.has(c.clave)) continue;
      vistas.add(c.clave);
      todas.push(c);
    }
  }
  return todas.sort((a, b) => epoch(b.ultimoEn) - epoch(a.ultimoEn));
}

/** Minúsculas y sin tildes, para buscar «jose» y encontrar «José». */
export function normalizarTexto(texto: string): string {
  return (texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Número enmascarado del chat (solo WhatsApp; las redes no tienen número). Vacío si no hay. */
export function telefonoDe(c: ConversacionResumen): string {
  return c.canal === "whatsapp" ? (c.origen?.phoneMasked || "").trim() : "";
}

/**
 * La búsqueda local mira el nombre, el número enmascarado y el último mensaje. Con solo cifras («4521») compara
 * también las cifras del número, para que «+57 300***4521» aparezca aunque se escriba sin signos.
 */
function coincideBusqueda(c: ConversacionResumen, busqueda: string): boolean {
  const telefono = telefonoDe(c);
  if (normalizarTexto([c.nombre, telefono, c.resumen].join(" ")).includes(busqueda)) return true;
  const cifras = busqueda.replace(/\s+/g, "");
  return /^\d{3,}$/.test(cifras) && telefono.replace(/\D/g, "").includes(cifras);
}

/** Colas con las líneas que cubren: lo mínimo para ubicar un chat que aún no trae `colaId`. */
export interface ColaConLineas {
  id: string;
  activa: boolean;
  lineas?: string[];
}

/**
 * Cola de un chat: la suya, o la cola activa que tiene su número o cuenta (WhatsApp: id de la línea;
 * redes: `red_<canal>`). Sin colas o sin coincidencia, null.
 */
export function colaIdDe(c: ConversacionResumen, colas: ColaConLineas[] = []): string | null {
  if (c.colaId) return c.colaId;
  const linea = c.canal === "whatsapp" ? c.lineId : `red_${c.canal}`;
  if (!linea) return null;
  return colas.find((q) => q.activa && (q.lineas || []).includes(linea))?.id ?? null;
}

export function filtrar(
  lista: ConversacionResumen[],
  filtro: FiltroBandeja,
  miEmail: string,
  colas: ColaConLineas[] = [],
  sesionesBot: ReadonlySet<string> = new Set<string>(),
  hilosDeEtiquetaContacto: ReadonlySet<string> | null = null,
): ConversacionResumen[] {
  const busqueda = normalizarTexto(filtro.busqueda);
  const yo = (miEmail || "").trim().toLowerCase();
  return lista.filter((c) => {
    if (filtro.canal && c.canal !== filtro.canal) return false;
    if (filtro.lineId && c.lineId !== filtro.lineId) return false;
    if (filtro.sinResponder && !esSinResponder(c)) return false;
    if (filtro.mios && (!yo || (c.dueno?.email || "").trim().toLowerCase() !== yo)) return false;
    // Ticket 1663: «Nuevos», «En curso» y «+15 min» solo existen en «Abiertos».
    if (filtro.estado === "abiertos") {
      // Ticket 1663: los chats pospuestos salen de la lista hasta que vuelven; «Pospuestos» los muestra.
      if (filtro.pospuestos ? !esPospuesto(c) : esPospuesto(c)) return false;
      if (filtro.enBot && !esEnBot(c, sesionesBot)) return false;
      if (filtro.nuevos && !esNuevo(c)) return false;
      if (filtro.enCurso && !esEnCurso(c)) return false;
      if (filtro.esperaLarga && !esEsperaLarga(c)) return false;
      // Ticket 1404: «Ventana por vencer» también solo existe en «Abiertos».
      if (filtro.ventanaPorVencer && !esVentanaPorVencer(c)) return false;
    }
    if (filtro.asesor) {
      const dueno = (c.dueno?.email || "").trim().toLowerCase();
      if (filtro.asesor === ASESOR_SIN_ASIGNAR) {
        if (!esSinAsignar(c)) return false;
      } else if (dueno !== filtro.asesor.trim().toLowerCase()) {
        return false;
      }
    }
    if (filtro.colaId && colaIdDe(c, colas) !== filtro.colaId) return false;
    // D-728: abiertos y cerrados no se mezclan; sin la bandeja nadie trae `cerrado` y todo es «abierto».
    if (!!c.cerrado !== (filtro.estado === "cerrados")) return false;
    // Ticket 1671: motivo, quién cerró y fecha, solo en «Cerrados».
    if (filtro.estado === "cerrados" && !cumpleFiltrosDeCierre(c, filtro)) return false;
    if (filtro.etiqueta && !(c.etiquetas || []).includes(filtro.etiqueta)) return false;
    // Ticket 1664: con la etiqueta de contacto elegida solo pasan los chats de esos clientes (mientras carga, no se filtra).
    if (filtro.etiquetaContacto && hilosDeEtiquetaContacto && !(c.threadId && hilosDeEtiquetaContacto.has(c.threadId))) return false;
    if (busqueda && !coincideBusqueda(c, busqueda)) return false;
    return true;
  });
}
