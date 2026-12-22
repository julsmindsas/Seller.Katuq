/**
 * Modelos TypeScript del módulo WhatsApp Inbox (spec 009).
 *
 * Hilo = agrupación de mensajes WhatsApp por phoneHash (E.164 hasheado).
 * El frontend nunca recibe el teléfono completo, solo `phoneMasked`.
 */

import { DuenoChat, LineaResumen } from "../../../../shared/services/messaging/messaging.models";

export type WhatsappMessageDirection = "outbound" | "inbound";

export type WhatsappMessageStatus = "sent" | "delivered" | "read" | "failed";

export type WhatsappMessageType =
  | "text"
  | "image"
  | "audio"
  | "video"
  | "document"
  | "sticker"
  | "location"
  | "contact";

/** Tipo de archivo de un mensaje (bandeja única). */
export type MediaKind = "image" | "audio" | "video" | "document" | "sticker";

/**
 * Archivo de un mensaje, tal como lo entrega el servidor con la bandeja única. Nunca trae el id ni la dirección
 * del proveedor: `url` es la ruta de Katuq que se pide con la sesión (como blob), nunca un enlace directo.
 */
export interface MediaInfo {
  id: string;
  kind: MediaKind;
  mime: string | null;
  bytes: number | null;
  filename: string | null;
  /** Nota de voz (audio grabado en el celular o en el navegador). */
  voice: boolean;
  caption: string | null;
  /** false: no se puede bajar (`motivo` dice por qué). */
  disponible: boolean;
  motivo?: "vencido" | "compartido" | "sin_archivo";
  url: string;
}

/** Ubicación que mandó el cliente. */
export interface UbicacionMensaje {
  lat: number;
  lng: number;
  nombre: string | null;
  direccion: string | null;
}

/** Contacto compartido en un mensaje (entrante o saliente). */
export interface ContactoMensaje {
  nombre: string;
  telefonos: string[];
  correo: string | null;
}

/** Ventana de 24 h según el servidor (solo para avisar; al enviar decide el servidor). */
export interface VentanaChat {
  abierta: boolean;
  cierraEn: string | null;
}

/**
 * Banderas opcionales del hilo (retención, flags operativos).
 * - `inboundTruncatedAt90d`: hubo mensajes entrantes >90 días que se truncaron por política.
 */
export interface WhatsappThreadFlags {
  inboundTruncatedAt90d?: boolean;
}

/**
 * Hilo de conversación WhatsApp resumido (listado).
 */
export interface WhatsappThread {
  /** Hash determinístico del E.164 — clave de agrupación cross-empresa. */
  phoneHash: string;
  /** Teléfono enmascarado para UI (ej: "+57***4567"). */
  phoneMasked: string;
  /** Nombre del cliente registrado o, en su defecto, profileName de WhatsApp. */
  contactName: string;
  /** ISO string del último mensaje (entrante o saliente) del hilo. */
  lastMessageAt: string;
  /** Snippet (primeros ~120 chars) del último mensaje. */
  lastMessageSnippet: string;
  /** Mensajes entrantes sin marcar como vistos por el operador. */
  unreadCount: number;
  /** Dirección del último mensaje del hilo. */
  lastDirection: WhatsappMessageDirection;
  /** Total acumulado de mensajes en el hilo (entrantes + salientes). */
  messageCount: number;
  /** Banderas operativas (retención, etc.). */
  flags?: WhatsappThreadFlags;
  /** [D-437] Id del chat en `messaging_threads` (para tomar, soltar y pasar). */
  threadId?: string | null;
  /** [D-437] Número del comercio por el que va el chat; `null` = número compartido de Katuq. */
  line?: LineaResumen | null;
  /** [D-437] Quién atiende el chat; `null` = sin asignar. */
  owner?: DuenoChat | null;
  /** [D-727] Cola del chat; `null` o ausente = sin cola. */
  colaId?: string | null;
  /** [D-728] Chat cerrado con motivo; ausente = abierto. Solo llega con la bandeja única. */
  cerrado?: boolean;
  motivoCierre?: string | null;
  /** Ticket 1671: cuándo (ISO) y quién cerró (correo o «sistema») y el nombre guardado al cerrar; null si está abierto. */
  cerradoEn?: string | null;
  cerradoPor?: string | null;
  cerradoPorNombre?: string | null;
  /** [D-728] Ids de etiqueta vigentes. */
  etiquetas?: string[];
  /**
   * Desde cuándo el cliente espera respuesta de una persona (ISO); `null` = nadie espera (hubo un saliente, de
   * una persona o de Opttia, o se cerró). El servidor lo vuelve a marcar cuando Opttia pasa el chat a un asesor,
   * aunque el último mensaje sea del bot. Ausente = el servidor no lo manda o el hilo no tiene el campo: la
   * pantalla mira quién escribió último. El servidor solo manda `null` si el hilo tiene el campo.
   */
  sinResponderDesde?: string | null;
  /** Ticket 1663: chat pospuesto hasta esta hora (con su nota) y prioridad (ausente = normal). */
  pospuestoHasta?: string;
  pospuestoNota?: string;
  prioridad?: 'alta' | 'baja';
  /**
   * Ticket 1404: último mensaje del cliente (ISO), sin los traídos del historial del celular; null = no hay en los
   * 90 días o el servidor no lo manda. Solo para la Bandeja (ventana de 24 h por vencer).
   */
  lastInboundAt?: string | null;
}

/** [D-437] Clave de un chat: el mismo cliente en dos números son dos chats. */
export function claveChat(phoneHash: string, lineId?: string | null): string {
  return `${lineId || ""}|${phoneHash}`;
}

/**
 * Mensaje individual dentro de un hilo (vista detalle).
 */
export interface WhatsappMessage {
  /** ID del mensaje en backend (uuid o waMessageId). */
  id: string;
  direction: WhatsappMessageDirection;
  type: WhatsappMessageType;
  /** Cuerpo del mensaje (solo texto; media usa placeholder). */
  body: string;
  /** Snippet recortado para el listado. */
  snippet: string;
  /** ISO string del envío/recepción. */
  sentAt: string;
  status: WhatsappMessageStatus;
  /** Media (imagen/audio/doc) no se renderiza inline — se muestra placeholder. */
  mediaPlaceholder?: boolean;
  /** true si lo escribió el bot de pedidos (consumo tipo BOT_REPLY). */
  esBot?: boolean;
  /** [D-725] Correo de quien lo envió desde Katuq (o "bot"); solo llega con la bandeja única. */
  sentBy?: string | null;
  /** [D-725] Nombre de quien lo envió; el bot no lleva nombre. */
  sentByName?: string | null;
  /** Nombre técnico de la plantilla con que salió (aviso automático); un mensaje así no se reintenta como texto. */
  plantilla?: string | null;
  /**
   * Saliente escrito a mano por una persona (tipo REPLY_INBOUND del servidor) cuyo `body` es el texto real que se
   * escribió, no una etiqueta puesta en su lugar («Respuesta enviada»). Solo así se puede reintentar.
   */
  textoReintentable?: boolean;
  /** Bandeja única: archivo del mensaje (0 o 1). Con archivo, `body` es solo el texto que lo acompaña. */
  adjuntos?: MediaInfo[];
  /** Ticket 1311: lo que Opttia transcribió de la nota de voz (o describió de la foto); se muestra bajo el archivo. */
  transcripcion?: { tipo: 'audio' | 'imagen'; texto: string; por: 'opttia' } | null;
  /** Bandeja única: ubicación del mensaje (la que mandó el cliente o la que se le envió). */
  ubicacion?: UbicacionMensaje | null;
  /** Bandeja única: contactos compartidos en el mensaje (de los dos lados). */
  contactos?: ContactoMensaje[];
  /**
   * Entrante de un tipo que Katuq no sabe mostrar (una encuesta, un mensaje editado…): qué fue, para avisarlo en
   * palabras. Sin texto, la burbuja dice «El cliente envió una encuesta; ábrela en el celular».
   */
  noAdmitido?: TipoNoAdmitido | null;
  /**
   * Saliente que llegó con la sincronización del historial del celular (al conectar la línea): su hora es la de
   * la sincronización, no la real, y el chat no la muestra.
   */
  historialCelular?: boolean;
}

/** Lo que mandó el cliente y Katuq no sabe mostrar. */
export type TipoNoAdmitido = "encuesta" | "editado" | "unaVez" | "evento" | "videoRedondo" | "otro";

/**
 * Línea del carrito que el bot de pedidos lleva armado en una conversación.
 */
export interface BotCarritoLinea {
  productoId: string;
  referencia?: string | null;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
}

/**
 * Resumen de una conversación del bot de pedidos (GET /bot/sesiones).
 * Alimenta la vista "Pedidos" del buzón: qué carritos van en curso, cuáles
 * pasaron a un vendedor y cuáles cerraron con cotización.
 */
export interface BotSesionResumen {
  phoneHash: string;
  estado: "bot" | "humano" | "cerrada" | string;
  tomadaPor?: string | null;
  motivoTraspaso?: string | null;
  carrito: BotCarritoLinea[];
  totalCarrito: number;
  turnos: number;
  cotizacionCreada?: { id?: string | null; numero?: string | null } | null;
  /** Epoch ms de la última actividad (para ordenar y pintar "hace X"). */
  actualizadoAt?: number | null;
  /** Enriquecidos en el front cruzando con el listado de hilos. */
  contactName?: string;
  phoneMasked?: string;
}

/**
 * Estado del bot de pedidos para un hilo (GET /:phoneHash/bot).
 * `atendiendoBot` es la verdad del servidor: el buzón solo la pinta.
 */
export interface BotThreadState {
  botHabilitado: boolean;
  modoSombra: boolean;
  atendiendoBot: boolean;
  estado?: string | null;
  tomadaPor?: string | null;
  motivoTraspaso?: string | null;
  carrito: BotCarritoLinea[];
  totalCarrito: number;
  turnos: number;
  cotizacionCreada?: { id?: string | null; numero?: string | null } | null;
  /** Último pedido creado por el bot en este hilo (leído de orders). Ausente si no hay. */
  pedidoCreado?: { nroPedido: string; total: number; estadoPago?: string | null } | null;
}

/**
 * Página paginada de hilos para el listado.
 */
export interface ThreadsPage {
  items: WhatsappThread[];
  totalCount: number;
  hasMore: boolean;
  nextCursor?: string;
}

/**
 * Página de mensajes de un hilo (paginación hacia atrás).
 */
export interface MessagesPage {
  items: WhatsappMessage[];
  hasMore: boolean;
  /** Bandeja única: ventana de 24 h según el servidor; ausente sin la bandera. */
  ventana?: VentanaChat | null;
}

/**
 * Lead vinculado al contacto (CRM Katuq).
 */
export interface ContactProfileLead {
  leadId: string;
  name: string;
  stage: string;
  ownerName: string;
  score?: number;
}

/**
 * Rating draft pendiente de persistir (operador califica al contacto).
 */
export interface ContactProfileRatingDraft {
  score: number;
  updatedAt: string;
}

/**
 * Perfil del contacto del hilo (panel derecho — spec 009.5.1).
 * `isClienteRegistrado=false` cuando solo hay `profileName` de WhatsApp.
 */
export interface ContactProfile {
  phoneHash: string;
  phoneMasked: string;
  /** Final del identificador de usuario de Meta guardado con el chat («···1234»); null si no hay (ticket 1671). */
  identificadorMeta?: string | null;
  clienteNombre?: string;
  /** Id de la ficha en `clients` (abre la ficha en Clientes). */
  clienteId?: string | null;
  /** Ticket 1664: etiquetas de contacto de la ficha en Clientes; ausente con un servidor anterior. */
  etiquetas?: string[];
  profileName?: string;
  isClienteRegistrado: boolean;
  lead?: ContactProfileLead | null;
  ratingDraft?: ContactProfileRatingDraft | null;
  /** [D-098] true = el contacto pidió no recibir mensajes de marketing. */
  optedOut?: boolean;
  hasOrderHistory?: boolean;
}

/**
 * Pedido vinculado al contacto (panel derecho — spec 009.5.1).
 */
export interface Order {
  orderId: string;
  nroPedido: string;
  fechaCreacion: string;
  estado: string;
  total: number;
  currency: string;
  /** Deep-link al módulo de ventas (ej: `/ventas/detalle/KAT-2026-00123`). */
  deepLink: string;
}
