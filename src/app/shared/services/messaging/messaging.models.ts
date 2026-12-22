/**
 * Contrato del dominio Mensajería (D-437): líneas del comercio y dueño del chat.
 * No depende del canal: una línea es hoy un número de WhatsApp y mañana puede ser
 * una cuenta de Instagram o una página de Messenger.
 */

/** Persona del comercio a la que se le puede asignar una línea o un chat. */
export interface MiembroEquipo {
  email: string;
  nombre: string;
  rol?: string;
  /** Ticket 1671: estado del asesor, solo donde se conoce (quien coordina, al pasar un chat). */
  estado?: EstadoAsesor;
  /** Ticket 1671: chats abiertos a su nombre, solo donde se conoce (quien coordina, al pasar un chat). */
  chatsAbiertos?: number;
}

export interface VendedorLinea {
  email: string;
  nombre: string;
}

export type TipoConexionLinea = 'coexistence' | 'dedicated';
export type EstadoLinea = 'connected' | 'disconnected';
/** ¿La línea quedó operativa? (D-704) `por_terminar`: falta un paso; `por_reconectar`: el proveedor ya no la reconoce. */
export type SetupLinea = 'completo' | 'por_terminar' | 'por_reconectar';
/** Cómo conectar un número directo con Meta (D-704). */
export type ModoConexionMeta = 'celular' | 'nuevo';

/** Línea registrada del comercio (`messaging_lines`). */
export interface MessagingLine {
  id: string;
  provider: string;
  channel: string;
  externalId: string;
  displayName: string;
  displayPhone: string;
  verifiedName?: string | null;
  connectionType: TipoConexionLinea;
  status: EstadoLinea;
  sellers: VendedorLinea[];
  botEnabled: boolean;
  /** ISO, epoch o Timestamp serializado de Firestore: se muestra solo si se puede leer. */
  connectedAt?: unknown;
  setup?: SetupLinea;
  /** Causa en palabras sencillas cuando `setup` no es `completo`. */
  setupError?: string | null;
}

/** `GET /v1/messaging/lines`. */
export interface MessagingLinesResponse {
  habilitado: boolean;
  puedeAdministrar: boolean;
  lines: MessagingLine[];
  equipo: MiembroEquipo[];
  /** Conexión directa con Meta (D-704): si se ofrece y si se puede compartir el número del celular. */
  metaDirecto: { habilitada: boolean; modoCelular: boolean };
}

/** Lo que devuelve conectar en Meta directo: los datos para abrir el registro insertado (D-704). */
export interface DatosRegistroMeta {
  kind: 'embedded_signup';
  appId: string;
  configId: string;
  graphVersion: string;
  versionRegistro: number;
  featureType: string | null;
  modo: ModoConexionMeta;
}

/** Respuesta de `POST /lines/connect`: un enlace (Kapso) o el registro insertado (Meta). */
export type ConexionProveedor = { url: string; expiresAt?: string } | DatosRegistroMeta;

/** Plantilla de la cuenta de WhatsApp de una línea. */
export interface PlantillaLinea {
  id: string | null;
  name: string;
  language: string | null;
  category: string | null;
  status: string | null;
  estadoHumano: string;
  motivoRechazo: string | null;
  bodyText: string;
}

/** Cambios permitidos en `PATCH /v1/messaging/lines/:lineId` (vendedores por email). */
export interface CambiosLinea {
  displayName?: string;
  sellers?: string[];
  botEnabled?: boolean;
}

/** Respuesta de guardar una línea: la línea y, si la hay, una advertencia en palabras (Opttia apagado o en prueba). */
export interface LineaActualizada {
  line: MessagingLine;
  advertencia: string | null;
}

/** Texto de la advertencia que manda el servidor al guardar una línea: texto o `{ message }`; lo demás, null. */
export function textoAdvertencia(v: unknown): string | null {
  const texto = typeof v === 'string' ? v : v && typeof v === 'object' ? (v as { message?: unknown }).message : null;
  return typeof texto === 'string' && texto.trim() ? texto.trim() : null;
}

/** Resumen de la línea que viaja con cada chat del buzón (`null` = número compartido de Katuq). */
export interface LineaResumen {
  id: string;
  displayName: string;
  displayPhone: string;
}

/** Dueño del chat (`messaging_threads.owner`). */
export interface DuenoChat {
  email: string;
  nombre: string;
  desde?: string | null;
}

/** Cuerpo del 409 cuando el chat lo atiende otra persona. */
export interface ErrorChatConDueno {
  error: 'CHAT_CON_DUENO';
  owner: DuenoChat;
  message: string;
}

/** Lee el cuerpo de un error HTTP y dice si es un 409 de chat con dueño. */
export function esErrorChatConDueno(err: any): err is { status: number; error: ErrorChatConDueno } {
  return !!err && err.status === 409 && err.error?.error === 'CHAT_CON_DUENO';
}

/* ---------- Atención multiagente (D-725, fase C de CONV) ---------- */

/** Nota interna de un chat: nunca va al cliente. */
export interface NotaChat {
  id: string;
  texto: string;
  /** Correo de quien la escribió. */
  por: string;
  nombre: string;
  /** ISO. */
  en: string;
  menciones: string[];
}

/** Disponibilidad del asesor para el reparto automático. */
/** Estados del sistema (`disponible`, `ausente`, `ocupado`, `pausa`, `desconectado`) o uno creado por el comercio (ticket 1303). */
export type EstadoAsesor = string;

/** Persona del equipo con su estado (`GET /atencion/equipo`). */
export interface MiembroAtencion {
  email: string;
  nombre: string;
  rol?: string;
  estado: EstadoAsesor;
  coordina: boolean;
}

/** `GET /atencion/yo`. */
export interface YoAtencion {
  email: string;
  nombre: string;
  coordina: boolean;
  esAdmin: boolean;
  estado: EstadoAsesor;
  /** Ticket 1671: cupo del mes de la ayuda de Opttia; ausente = no se sabe (servidor viejo o falló). */
  cupoAyuda?: CupoAyuda;
  /**
   * Ticket 1303: minutos del objetivo de respuesta del comercio (0 = sin objetivo). Ausente = servidor viejo o falló:
   * la lista no muestra la espera.
   */
  minutosSinResponder?: number;
  /** Ticket 1663: hilos que esta persona fijó arriba de su lista (hasta 10). */
  fijados?: string[];
}

/** Ticket 1671: lo que queda del cupo mensual de la ayuda de Opttia. `null` y `null` = el plan no tiene tope. */
export interface CupoAyuda {
  restantes: number | null;
  tope: number | null;
}

/** Ajustes de atención del comercio (`companyConfig/{empresa}.atencion`). */
export interface AjustesAtencion {
  repartoAutomatico: boolean;
  /** 0 apaga el aviso; máximo 240. */
  minutosSinResponder: number;
}

/** Ticket 1662: marca de una persona en «Quién atiende chats». */
export type MarcaAsesor = 'asesor' | 'supervisor';

/** Ticket 1662: una persona del comercio en `GET /atencion/asesores`. */
export interface PersonaAsesores {
  email: string;
  /** Vacío cuando la persona no tiene nombre (nunca el correo). */
  nombre: string;
  sinNombre: boolean;
  /** Rol de la persona en Katuq, solo como dato. */
  rolKatuq: string;
  /** null = no atiende chats. */
  marca: MarcaAsesor | null;
  /** «Máx. conversaciones»: chats abiertos a la vez que le reparte el sistema. null o ausente = sin tope. */
  maxChats?: number | null;
}

/** Ticket 1662: `GET`/`PUT /atencion/asesores`. `configurado` = la lista marca al menos a una persona del equipo. */
export interface AsesoresAtencion {
  configurado: boolean;
  personas: PersonaAsesores[];
}

/** Ticket 1662: lo que se guarda por cada persona marcada. */
export interface AsesorMarcado {
  email: string;
  rol: MarcaAsesor;
  /** «Máx. conversaciones» (1 a 100). Ausente = sin tope. */
  maxChats?: number;
}

/** Una fila de carga por asesor en la vista Equipo. */
export interface CargaAsesor {
  email: string;
  nombre: string;
  estado: EstadoAsesor;
  chats: number;
  sinResponder: number;
  /** false si solo aparece por ser dueño de un chat abierto (p. ej. ya no está en el equipo). Ausente = servidor anterior. */
  enEquipo?: boolean;
  /** Coordina: no se cuenta como asesor disponible. */
  coordina?: boolean;
  /** «Máx. conversaciones» de la persona; ausente = sin tope. */
  maxChats?: number;
}

/** `GET /atencion/cuentas` (ticket 1670): «Sin responder» con las reglas de Equipo y lo que la persona ve. */
export interface CuentasAtencion {
  sinResponder: number;
  /** Por canal pedido. */
  porCanal: Record<string, number>;
  /** Días de la ventana (30, igual que Equipo). */
  ventanaDias: number;
}

/** `GET /atencion/resumen` (solo quien coordina). */
export interface ResumenAtencion {
  sinAsignar: number;
  sinResponder: number;
  porAsesor: CargaAsesor[];
  ajustes: AjustesAtencion;
  /** Fase D (D-727): resumen por cola; ausente o vacío si el comercio no tiene colas. */
  porCola?: ResumenCola[];
  /** Cifras opcionales: la pantalla las muestra solo si llegan. Segundos que lleva esperando el chat sin responder más antiguo (0 = nadie espera). */
  esperaMasLargaSeg?: number | null;
  /** Objetivo de respuesta (los minutos del aviso «sin responder», en segundos); null si el aviso está en 0. */
  objetivoSeg?: number | null;
  /** Chats sin responder que ya esperan `objetivoSeg` o más; null sin objetivo. */
  pasaronObjetivo?: number | null;
  /** «Sin asignar» y «Sin responder» cuentan solo los chats con mensajes de estos últimos días. */
  ventanaDias?: number;
  /** Chats abiertos que quedaron fuera de esas dos cifras por no tener mensajes en la ventana. */
  fueraDeVentana?: { sinAsignar?: number; sinResponder?: number };
}

/** Movimiento del historial del chat (`log`). */
export interface MovimientoChat {
  accion: string;
  por?: string;
  para?: string;
  nota?: string;
  en?: string;
}

/** `GET /atencion/threads/:threadId` (el front trata el 404 como sin dueño y sin notas). */
export interface HiloAtencion {
  threadId: string;
  owner: DuenoChat | null;
  notas: NotaChat[];
  log: MovimientoChat[];
  /** Fase D (D-727): cola del chat; ausente o null si no tiene. */
  colaId?: string | null;
  /** Fase E (D-728): cierre del chat; ausente o null = abierto. */
  cierre?: CierreChat | null;
  /** Fase E (D-728): ids de etiqueta vigentes del chat. */
  etiquetas?: string[];
}

/** Lo que emite `app-chat-dueno.pasar` cuando recibe `conNota=true`: una persona o una cola, nunca las dos. */
export interface Transferencia {
  email?: string;
  colaId?: string;
  nota: string;
}

/* ---------- Colas, horarios y entrada (D-727, fase D de CONV) ---------- */

/** Ticket 1303: `carga` = a quien menos chats tiene; `cliente` = al asesor del cliente en el CRM (si no, por carga). */
export type RepartoCola = 'turnos' | 'manual' | 'carga' | 'cliente';

/** Franja de un día: horas locales de Colombia, `cierra` después de `abre`. */
export interface FranjaCola {
  /** `HH:MM`. */
  abre: string;
  cierra: string;
}

/**
 * Horario de una cola: claves "0" (domingo) a "6"; `null` = cerrado ese día. Un día tiene una franja
 * (objeto, la forma de siempre) o hasta 3 sin cruzarse (lista; ticket 1694).
 */
export interface HorarioCola {
  activo: boolean;
  dias: Record<string, FranjaCola | FranjaCola[] | null>;
}

/** Lo mínimo de una cola: lo que recibe quien no coordina. */
export interface ColaBasica {
  id: string;
  nombre: string;
  activa: boolean;
  /** Calculado por el servidor. */
  enHorario?: boolean;
}

/** Cola completa (`companyConfig/{empresa}.atencion.colas`). Sin `id` = cola nueva. */
export interface ColaAtencion extends Omit<ColaBasica, 'id'> {
  id?: string;
  /** Ids de líneas del comercio o `red_instagram`, `red_facebook`, `red_tiktok`. */
  lineas: string[];
  /** Correos del equipo. */
  asesores: string[];
  reparto: RepartoCola;
  /** Ticket 1303: máximo de chats abiertos por asesor en esta cola (1 a 200). Sin valor = sin tope. */
  topeChats?: number;
  horario: HorarioCola;
  /** 0 a 500 caracteres. Vacío = no se envía nada. */
  mensajeFuera: string;
  /** Fase E (D-728): 0 a 500 caracteres; se envía al chat nuevo en horario. Vacío = no se envía. */
  mensajeBienvenida?: string;
  /** Fase E (D-728): 0 a 500 caracteres; se envía al cerrar el chat a mano. Vacío = no se envía. */
  mensajeCierre?: string;
  /** Ticket 1694: id de la cola de arriba (subcola de un solo nivel). Sin valor = cola principal. */
  padreId?: string | null;
  /** Ticket 1675: restricciones de la cola; solo existe lo que se restringe (`false`). Sin valor = permitido. */
  permisos?: { cerrarSinResponder?: false; notasDeVoz?: false };
}

/** Número o cuenta que se puede meter en una cola (`lineas` de `GET /atencion/colas`). */
export interface LineaDeCola {
  id: string;
  nombre: string;
  canal: string;
}

/** `GET /atencion/colas`. Quien no coordina recibe colas básicas y `lineas` vacío. */
export interface ColasAtencion {
  colas: Array<ColaBasica & Partial<ColaAtencion>>;
  lineas: LineaDeCola[];
}

/** Ticket 1303: estado del sistema (`recibe` = si le llegan chats nuevos) o creado por el comercio. */
export interface EstadoPropio {
  id?: string;
  nombre: string;
  recibe: boolean;
}

export interface EstadosAtencion {
  base: EstadoPropio[];
  propios: EstadoPropio[];
  max: number;
}

/** Segundos que cada persona pasó en cada estado entre `desde` y `hasta`. */
export interface TiemposEstados {
  desde: string;
  hasta: string;
  personas: Array<{ email: string; estados: Record<string, number> }>;
}

/** Una fila de `porCola` en el resumen. */
export interface ResumenCola {
  id: string;
  nombre: string;
  activa: boolean;
  enHorario: boolean;
  /** Chats sin dueño. */
  enEspera: number;
  sinResponder: number;
  chats: number;
  /** Ticket 1303: sin dueño y atendidos por Opttia. */
  enBot?: number;
  /** Ticket 1303: espera promedio (segundos) de los chats que esperan respuesta; null si nadie espera. */
  esperaPromedioSeg?: number | null;
  conAsesor?: number;
  /** Ticket 1303: chats con asesor sobre el cupo total (tope × asesores); null sin tope. */
  capacidad?: { usados: number; total: number } | null;
}

/* ---------- Cerrar con motivo, etiquetas y respuestas rápidas (D-728, fase E de CONV) ---------- */

/** Cierre de un chat; el servidor lo guarda en `messaging_threads.cierre`. */
export interface CierreChat {
  en: string;
  /** Correo de quien cerró, o `sistema` en el cierre automático. */
  por: string;
  nombre?: string;
  motivo: string;
}

export type ColorEtiqueta = 'morado' | 'verde' | 'ambar' | 'rojo' | 'azul' | 'gris';

/** Etiqueta del catálogo del comercio. Sin `id` = etiqueta nueva (el servidor lo genera del nombre). */
export interface EtiquetaChat {
  id?: string;
  nombre: string;
  color: ColorEtiqueta;
}

/** Respuesta rápida: `comando` como `/pagos`; `{cliente}`, `{asesor}` y `{comercio}` se resuelven al insertarla. */
export interface RespuestaRapida {
  id?: string;
  comando: string;
  texto: string;
  /** Ticket 1305: solo se ofrece en los chats de estas colas; sin valor = en todos. */
  colaIds?: string[];
  /** Ticket 1305: enlace que se agrega al mensaje (pago, archivo, imagen o producto); siempre https. */
  enlace?: { tipo: TipoEnlaceRapido; url: string };
}

export type TipoEnlaceRapido = 'pago' | 'archivo' | 'imagen' | 'producto';

/** `GET /atencion/catalogos`: siempre todos, con los valores por defecto del servidor. */
export interface CatalogosAtencion {
  motivosCierre: string[];
  /** 0 = apagado; entero de 1 a 720 = horas sin que el cliente escriba. */
  cierreAutoHoras: number;
  etiquetas: EtiquetaChat[];
  rapidos: RespuestaRapida[];
  /** Mensaje al cerrar general del comercio (ticket 1305); el de la cola lo reemplaza. Vacío = no se envía. */
  mensajeCierre: string;
}

/** Respuesta de cerrar, reabrir y etiquetar un chat. */
export interface AccionHilo {
  owner: DuenoChat | null;
  colaId?: string;
  cierre: CierreChat | null;
  etiquetas: string[];
}

// ─── Informes de atención (fase H, D-729) ───

/** Filtros de `GET /atencion/informe`. Fechas `AAAA-MM-DD` (hora de Colombia); `pagina` 0 = descarga completa. */
export interface FiltrosInformeAtencion {
  desde?: string;
  hasta?: string;
  canal?: string;
  lineId?: string;
  colaId?: string;
  asesor?: string;
  pagina?: number;
  /** Ticket 1695: solo los cierres con ese motivo / hechos por esa persona (correo o «sistema»). */
  motivo?: string;
  cerroPor?: string;
  /** Ticket 1695: pide también la conversión a cotización y pedido. */
  conversion?: boolean;
}

/** Ticket 1695: una fila de la tabla de conversión (por asesor, cola, canal, línea u origen). */
export interface FilaConversion {
  nombre: string;
  pedidos: number;
  valorPedidos: number;
  cotizaciones: number;
  valorCotizaciones: number;
}

export interface ConversionInforme {
  pedidos: number;
  valorPedidos: number;
  cotizaciones: number;
  valorCotizaciones: number;
  chatsConPedido: number;
  tasaPct: number | null;
  porAsesor: FilaConversion[];
  porCola: FilaConversion[];
  porCanal: FilaConversion[];
  porLinea: FilaConversion[];
  porOrigen: FilaConversion[];
  /** Ticket 1401: chats, pedidos y valor por código de enlace o anuncio. */
  porReferencia?: FilaConversion[];
}

/**
 * Demoras de una hora del día o de un día de la semana (ticket 1668): chats nuevos creados en esa hora o día
 * (hora de Colombia) y su primera respuesta. Va por hora y día, no por asesor: el chat no guarda quién respondió.
 */
export interface DemoraInforme {
  /** 0-23 en `porHora`. */
  hora?: number;
  /** 1 = lunes … 7 = domingo en `porDia`. */
  dia?: number;
  chats: number;
  conPrimeraRespuesta: number;
  /** Mediana en segundos; null si ningún chat de esa hora o día la tiene. */
  primeraRespuestaSeg: number | null;
  /** % (0-100, hacia abajo) dentro del objetivo; null sin objetivo o sin medidas. */
  dentroObjetivoPct: number | null;
}

/** Una fila de cifras por canal, cola o asesor. */
export interface CifraInforme {
  clave: string;
  nombre: string;
  creados: number;
  cerrados: number;
}

/**
 * Una fila de «por cola». Las dos cifras del objetivo llegan solo del servidor nuevo (ticket 1695): sin ellas
 * la columna no sale.
 */
export interface CifraColaInforme extends CifraInforme {
  /** Primeras respuestas medidas en los chats nuevos de la cola. */
  conPrimeraRespuesta?: number;
  /** % (0-100, hacia abajo) de esas respuestas dentro del objetivo; null sin objetivo o sin medidas. */
  dentroObjetivoPct?: number | null;
}

/**
 * Una fila de «por asesor». Las cifras de primera respuesta llegan solo del servidor nuevo (ticket 1668): sin
 * ellas las columnas no salen. Son de los chats nuevos que el asesor tiene o atendió (sus «creados»), no
 * necesariamente de quien escribió la primera respuesta: el chat no guarda quién fue.
 */
export interface CifraAsesorInforme extends CifraColaInforme {
  /** Mediana de esas primeras respuestas, en segundos; null sin medidas. */
  primeraRespuestaSeg?: number | null;
}

/** Una fila de «por motivo» o «por etiqueta». */
export interface TotalInforme {
  nombre: string;
  total: number;
}

export interface ResumenInforme {
  creados: number;
  cerrados: number;
  abiertos: number;
  sinResponder: number;
  /** Mediana en segundos; null si ningún chat la tiene. */
  primeraRespuestaSeg: number | null;
  conPrimeraRespuesta: number;
  /** Demoras por hora y por día de la semana (ticket 1668); solo horas y días con chats. El servidor anterior no lo manda. */
  demoras?: { porHora: DemoraInforme[]; porDia: DemoraInforme[] };
  // Cifras que el servidor aún no manda: la pantalla las muestra solo si llegan (nunca se inventan).
  /** Clientes que escribieron por primera vez en el rango. */
  clientesNuevos?: number;
  /** Clientes que ya habían escrito antes y volvieron en el rango. */
  clientesVuelven?: number;
  /** Chats cerrados que el cliente volvió a abrir en el rango. */
  reabiertos?: number;
  /** Percentil 90 de la primera respuesta, en segundos. */
  primeraRespuestaP90Seg?: number | null;
  /** Objetivo de primera respuesta del comercio, en segundos. */
  objetivoSeg?: number | null;
  /** Porcentaje (0-100) de primeras respuestas dentro del objetivo. */
  dentroObjetivoPct?: number | null;
  /** Las mismas cifras del periodo anterior de igual largo, para la tendencia. */
  anterior?: { creados?: number; cerrados?: number; primeraRespuestaSeg?: number | null };
  porCanal: CifraInforme[];
  porCola: CifraColaInforme[];
  porAsesor: CifraAsesorInforme[];
  porMotivo: TotalInforme[];
  porEtiqueta: TotalInforme[];
  /** Ticket 1695: segunda fase (el servidor anterior no las manda). */
  resolucionSeg?: number | null;
  resolucionP90Seg?: number | null;
  conResolucion?: number;
  transferencias?: number | null;
  opttia?: { chats: number; pasaronAAsesor: number };
  porOrigen?: TotalInforme[];
  corteCargaInicial?: string | null;
  conversion?: ConversionInforme | null;
}

/** Fila de auditoría: nunca trae teléfonos completos ni texto de mensajes. */
export interface FilaInforme {
  threadId: string;
  canal: string;
  linea: string;
  contacto: string;
  asesor: string | null;
  cola: string | null;
  etiquetas: string[];
  creadoEn: string | null;
  ultimoMensajeEn: string | null;
  estado: 'abierto' | 'cerrado';
  motivoCierre: string | null;
  cerradoPor: string | null;
  duracionMin: number | null;
  primeraRespuestaSeg: number | null;
}

export interface InformeAtencion {
  rango: { desde: string; hasta: string };
  resumen: ResumenInforme;
  filas: FilaInforme[];
  pagina: number;
  paginas: number;
  total: number;
  /** Solo con `pagina=0`: hay más filas de las que caben en la descarga. */
  truncado?: boolean;
}

// ─── Ayuda de Opttia al asesor (fase F, D-730) ───

/** Qué pide el asesor: un resumen del chat o una respuesta sugerida. */
export type TipoAyudaOpttia = 'resumen' | 'respuesta';

/** `POST /atencion/threads/:id/ayuda`: no guarda nada en el chat ni envía nada al cliente. */
export type AyudaOpttia =
  | { tipo: 'resumen'; resumen: string; pendiente: string; cupo?: CupoAyuda }
  | { tipo: 'respuesta'; texto: string; cupo?: CupoAyuda };

/** Lo que el asesor eligió hacer con la sugerencia en el cuadro de escribir. */
export type ResultadoUsoSugerencia = 'usado' | 'bloqueado' | 'cancelado';

/** Texto sugerido para el cuadro de escribir; `n` cambia en cada uso para detectar repetidos. */
export interface TextoSugerido {
  texto: string;
  n: number;
}

/* ---------- Otros chats de este cliente (CONV, solo lectura) ---------- */

export type CanalRelacionados = 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'telegram' | 'web';

/** Por qué el servidor une el chat con el abierto. `mismo_telefono` y `misma_ficha` son deducidos al leer; solo `vinculo_manual` lo hizo una persona. */
/** `mismo_usuario_meta` (ticket 1671): el chat «Sin número» y el del mismo cliente con teléfono, unidos por su identificador de WhatsApp. */
export type PorqueRelacionado = 'mismo_telefono' | 'misma_ficha' | 'vinculo_manual' | 'mismo_usuario_meta';

export interface AnclaRelacionados {
  tipo: 'telefono' | 'cliente';
  /** Hay más de una ficha con ese teléfono: solo se unen los chats del mismo teléfono. */
  ambiguo?: boolean;
  clienteNombre?: string | null;
}

export interface ItemRelacionado {
  canal: CanalRelacionados;
  /** WhatsApp con número propio: id de la línea; ausente = número compartido. Redes: `red_<canal>`. */
  lineId?: string;
  linea?: { id: string; nombre: string; telefono: string };
  /** WhatsApp: phoneHash. Redes: identidadHash. */
  hash: string;
  phoneMasked?: string;
  nombre: string;
  ultimoEn: string;
  ultimaDireccion: 'inbound' | 'outbound';
  /** No existe en el número compartido. */
  threadId?: string;
  owner?: DuenoChat;
  colaId?: string;
  cerrado: boolean;
  motivoCierre?: string;
  /** Etiquetas vigentes del chat (solo los que tienen hilo): evita que guardar una etiqueta borre las que ya tenía. */
  etiquetas?: string[];
  porque: PorqueRelacionado;
}

export interface RelacionadosRespuesta {
  /** null = sin ancla (ver `motivo`). */
  ancla: AnclaRelacionados | null;
  motivo?: 'sin_telefono' | 'sin_vinculo';
  /** La lista puede estar incompleta (una conversación muy larga tapó otros chats). */
  truncado?: boolean;
  items: ItemRelacionado[];
}
