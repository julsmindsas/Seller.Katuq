import {
  DuenoChat,
  LineaResumen,
} from "../../../shared/services/messaging/messaging.models";
import { WhatsappThread } from "../whatsapp-inbox/models/whatsapp-thread.model";
import { MetaCanal, MetaHilo } from "../meta-inbox/models/meta-thread.model";

/**
 * Modelos de presentación de la bandeja única (conv-bandeja-unica).
 * Solo sirven para pintar la lista: nada de esto se guarda ni viaja al servidor.
 */

export type CanalBandeja = "whatsapp" | MetaCanal;

export type DireccionMensaje = "inbound" | "outbound";

interface ConversacionBase {
  /** Identifica la fila: canal + (número y cliente | identidad de la red). */
  clave: string;
  /** Número del comercio (solo WhatsApp con varios números). */
  lineId?: string;
  /** Vacío si el canal no trae nombre: la pantalla pone el texto de «sin nombre». */
  nombre: string;
  resumen: string;
  /** ISO del último mensaje. */
  ultimoEn: string;
  ultimaDireccion: DireccionMensaje;
  /** Entrantes sin marcar como vistos (WhatsApp; redes con la bandeja única, tope 99). */
  sinLeer?: number;
  /** Solo WhatsApp: número por el que va el chat; ausente = número compartido de Katuq. */
  linea?: LineaResumen;
  /** Quien atiende el chat (WhatsApp con número propio y, con la bandeja única, también las redes). */
  dueno?: DuenoChat;
  /** Id del hilo de atención (`messaging_threads`); ausente en el número compartido de Katuq. */
  threadId?: string;
  /** Cola del chat (fase D); ausente si no tiene o no hay colas. */
  colaId?: string;
  /** Fase E (D-728): chat cerrado con motivo. */
  cerrado?: boolean;
  motivoCierre?: string;
  /** Ticket 1671: cuándo (ISO) y quién cerró (correo en minúsculas o «sistema»), y el nombre guardado al cerrar. */
  cerradoEn?: string;
  cerradoPor?: string;
  cerradoPorNombre?: string;
  /** Fase E (D-728): ids de etiqueta vigentes del catálogo. */
  etiquetas?: string[];
  /** Ticket 1663: pospuesto hasta esta hora (ISO) y su nota; ausente = no está pospuesto. */
  pospuestoHasta?: string;
  pospuestoNota?: string;
  /** Ticket 1663: prioridad marcada por el equipo; ausente = normal. */
  prioridad?: "alta" | "baja";
  /**
   * Desde cuándo el cliente espera a una persona (ISO), según el hilo de atención; `null` = nadie espera (hubo un
   * saliente, de una persona o de Opttia, o el chat se cerró; tras un traspaso de Opttia el servidor lo vuelve a
   * poner). `undefined` = la fila no lo trae (servidor sin el dato, hilo sin el campo o número compartido): se usa
   * la dirección del último mensaje. El servidor solo debe mandar `null` si el hilo tiene el campo. Ver
   * `esSinResponder`.
   */
  sinResponderDesde?: string | null;
  /**
   * Ticket 1404: último mensaje del cliente (ISO) que abre la ventana de 24 h, según el servidor. WhatsApp lo trae en
   * la fila; Instagram y Facebook salen de su ventana. Ausente = no se sabe (servidor sin el dato o TikTok). Ver
   * `cierreVentana`.
   */
  ultimoEntranteEn?: string;
}

export interface ConversacionWhatsapp extends ConversacionBase {
  canal: "whatsapp";
  /** Hilo original, para pasarlo tal cual al detalle de WhatsApp. */
  origen: WhatsappThread;
}

export interface ConversacionRed extends ConversacionBase {
  canal: MetaCanal;
  /** Hilo original, para pasarlo tal cual al detalle de redes. */
  origen: MetaHilo;
}

export type ConversacionResumen = ConversacionWhatsapp | ConversacionRed;

export interface FiltroBandeja {
  /** null = todos los canales. */
  canal: CanalBandeja | null;
  /** null = todos los números. */
  lineId: string | null;
  /** El cliente espera respuesta de una persona (ver `esSinResponder`). */
  sinResponder: boolean;
  /** Chats cuyo dueño es el usuario. */
  mios: boolean;
  /**
   * Ticket 1663: vista «Nuevos», chats abiertos sin asignar con algún mensaje en los últimos días (ver `esNuevo`).
   * Solo cuenta en «Abiertos».
   */
  nuevos: boolean;
  /** Ticket 1663: vista «En curso», chats abiertos con asesor (ver `esEnCurso`). Solo cuenta en «Abiertos». */
  enCurso: boolean;
  /** Ticket 1663: chats sin responder hace más de 15 minutos (ver `esEsperaLarga`). Solo cuenta en «Abiertos». */
  esperaLarga: boolean;
  /**
   * Ticket 1404: vista «Ventana por vencer», chats abiertos a los que les quedan pocas horas para responder sin
   * plantilla (ver `esVentanaPorVencer`). Solo cuenta en «Abiertos».
   */
  ventanaPorVencer: boolean;
  /** Ticket 1663: vista «En bot», chats que hoy atiende Opttia (sesiones del bot, solo lectura). Solo en «Abiertos». */
  enBot: boolean;
  /** Ticket 1663: vista «Pospuestos», chats con recordatorio. Solo en «Abiertos»; los demás los esconden hasta que vuelven. */
  pospuestos: boolean;
  /** Búsqueda por nombre. */
  busqueda: string;
  /** Solo quien coordina: correo del asesor, 'sin-asignar' o null (todos). */
  asesor: string | null;
  /** Id de la cola; null = todas. */
  colaId: string | null;
  /** Fase E (D-728): la lista muestra abiertos o cerrados, nunca mezclados. */
  estado: "abiertos" | "cerrados";
  /** Id de etiqueta; null = todas. */
  etiqueta: string | null;
  /** Ticket 1664: etiqueta de contacto (de la ficha del cliente, en Clientes); filtra con los hilos que trae el servidor. */
  etiquetaContacto: string | null;
  /**
   * Ticket 1671: filtros de «Cerrados» (solo cuentan con `estado` en «cerrados»). Motivo exacto, quién cerró (correo
   * en minúsculas o «sistema») y rango de la fecha de cierre `AAAA-MM-DD` (día del navegador, ambos incluidos).
   */
  cierreMotivo: string | null;
  cierrePor: string | null;
  cierreDesde: string | null;
  cierreHasta: string | null;
}

/** Valor del filtro por asesor para los chats sin dueño. */
export const ASESOR_SIN_ASIGNAR = "sin-asignar";

export const FILTRO_BANDEJA_VACIO: FiltroBandeja = {
  canal: null,
  lineId: null,
  sinResponder: false,
  mios: false,
  nuevos: false,
  enCurso: false,
  esperaLarga: false,
  ventanaPorVencer: false,
  enBot: false,
  pospuestos: false,
  busqueda: "",
  asesor: null,
  colaId: null,
  estado: "abiertos",
  etiqueta: null,
  etiquetaContacto: null,
  cierreMotivo: null,
  cierrePor: null,
  cierreDesde: null,
  cierreHasta: null,
};

/** Lo que devuelve una carga de la bandeja. */
export interface CargaBandeja {
  /** Mezcladas, de la más reciente a la más antigua. */
  conversaciones: ConversacionResumen[];
  /** Canales pedidos cuyo listado falló. */
  canalesCaidos: CanalBandeja[];
  /** Páginas de WhatsApp ya traídas (1 = solo la primera). */
  paginasWhatsapp: number;
  /** Hay otra página de WhatsApp por pedir. */
  hayMasWhatsapp: boolean;
}
