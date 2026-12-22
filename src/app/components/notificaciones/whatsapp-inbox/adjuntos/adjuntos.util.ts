/**
 * Archivos del chat de WhatsApp (bandeja única): tipos, topes y la lista blanca de formatos con que se crea un
 * `Blob` en el navegador. Funciones puras, sin Angular.
 *
 * Los topes y los tipos son solo para avisar antes de subir: quien decide es el servidor (firma del archivo,
 * reducción de fotos grandes y topes de WhatsApp).
 */
import { MediaKind, TipoNoAdmitido } from "../models/whatsapp-thread.model";

const MB = 1024 * 1024;

/**
 * Lo que se le puede enviar al cliente por WhatsApp (atributo `accept` del selector). Las fotos van solo como
 * JPG o PNG para que el iPhone convierta las HEIC al elegirlas.
 */
export const ACCEPT_WHATSAPP = [
  "image/jpeg",
  "image/png",
  "application/pdf",
  ".docx",
  ".xlsx",
  ".pptx",
  ".txt",
  "video/mp4",
  "video/3gpp",
  "audio/mpeg",
  "audio/mp4",
  "audio/aac",
  "audio/amr",
  "audio/ogg",
  ".m4a",
  ".mp3",
].join(",");

/** Extensiones que WhatsApp acepta (las mismas del servidor: services/messaging/media/adjunto.js). */
const EXTENSIONES_WHATSAPP: ReadonlySet<string> = new Set([
  "jpg", "jpeg", "jpe", "jfif", "pjpeg", "pjp", "png", "pdf", "docx", "xlsx", "pptx", "txt", "mp4", "3gp", "mp3", "m4a",
  "aac", "amr", "ogg", "opus",
]);

/** Formatos que WhatsApp acepta según lo que dice el navegador (el servidor los confirma por la firma). */
const MIMES_WHATSAPP: ReadonlySet<string> = new Set([
  "image/jpeg", "image/pjpeg", "image/png", "application/pdf", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "video/mp4", "video/3gpp", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/amr", "audio/ogg",
]);

/**
 * ¿WhatsApp acepta este archivo? Sirve para avisar AL ELEGIRLO, antes de subir: un ZIP, un RAR, un .md o un .doc
 * viejo no salen. Pasa si la extensión o el formato que dice el navegador están en la lista (una foto «.jfif» es
 * image/jpeg). Lo que va después del último punto cuenta como extensión solo si es corta y sin espacios
 * («Factura No. 45» no tiene extensión). Sin extensión ni formato conocido, decide el servidor por la firma de los
 * bytes, que es quien decide siempre al final.
 */
export function tipoAdmitidoWhatsapp(archivo: { type?: string; name?: string }): boolean {
  const nombre = String(archivo.name || "").trim().toLowerCase();
  const punto = nombre.lastIndexOf(".");
  const cola = punto > 0 ? nombre.slice(punto + 1) : "";
  const extension = /^[a-z0-9]{1,5}$/.test(cola) ? cola : "";
  const tipo = String(archivo.type || "").split(";")[0].trim().toLowerCase();
  if (extension && EXTENSIONES_WHATSAPP.has(extension)) return true;
  if (tipo && MIMES_WHATSAPP.has(tipo)) return true;
  return !extension && !tipo;
}

/** Ticket 1693: otras formas de mandar un archivo que no cabe como archivo (`documento` solo para un video). */
export type SalidaArchivo = "documento" | "enlace";
export const SALIDAS_ARCHIVO: ReadonlyArray<SalidaArchivo> = ["documento", "enlace"];

/** Ticket 1693: lo más que se manda como enlace de descarga o como video-documento. */
export const TOPE_ENLACE = 100 * MB;

/** Tope por tipo antes de subir. Las fotos de más de 5 MB las reduce el servidor, así que se dejan hasta 25 MB. */
export const TOPE_SUBIDA: Record<MediaKind, number> = {
  image: 25 * MB,
  sticker: 1 * MB,
  audio: 16 * MB,
  video: 16 * MB,
  document: 25 * MB,
};

/** Texto que acompaña un archivo en WhatsApp. */
export const MAX_CAPTION = 1024;

/** Corte automático de una nota de voz. */
export const MAX_SEGUNDOS_VOZ = 150;

/** Formatos que el navegador puede mostrar o reproducir; con otro, el archivo solo se descarga. */
const MIME_POR_KIND: Record<MediaKind, string[]> = {
  image: ["image/jpeg", "image/png", "image/gif", "image/webp"],
  sticker: ["image/webp", "image/png", "image/jpeg", "image/gif"],
  audio: ["audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/amr", "audio/wav", "audio/webm", "audio/x-m4a"],
  video: ["video/mp4", "video/3gpp", "video/webm"],
  document: [],
};

/** Ruta de un archivo del chat que sí se pide con la sesión. Cualquier otra no se pide. */
const RUTA_MEDIA = /^\/v1\/whatsapp\/conversations\/[A-Fa-f0-9]{64}\/media\/[A-Za-z0-9_.:=%-]{3,600}(\?lineId=[A-Za-z0-9_.:=%@+-]{1,300})?$/;

export function esRutaDeMedia(ruta: unknown): ruta is string {
  return typeof ruta === "string" && RUTA_MEDIA.test(ruta) && !ruta.includes("..");
}

/** Formato seguro para crear el `Blob`: el que llegó si está en la lista del tipo; si no, `application/octet-stream`. */
export function mimeSeguro(kind: MediaKind, ...candidatos: Array<string | null | undefined>): string {
  const permitidos = MIME_POR_KIND[kind] || [];
  for (const c of candidatos) {
    const base = String(c || "").split(";")[0].trim().toLowerCase();
    if (base && permitidos.includes(base)) return base;
  }
  return "application/octet-stream";
}

/** Tipo del archivo elegido (para la vista previa y el aviso de tamaño); el servidor lo confirma por la firma. */
export function kindDeArchivo(archivo: { type?: string; name?: string }): MediaKind {
  const tipo = String(archivo.type || "").toLowerCase();
  const nombre = String(archivo.name || "").toLowerCase();
  if (tipo.startsWith("image/")) return "image";
  if (tipo.startsWith("video/")) return "video";
  if (tipo.startsWith("audio/") || /\.(m4a|mp3|aac|amr|ogg|opus)$/.test(nombre)) return "audio";
  return "document";
}

/** «850 KB», «3,4 MB». */
export function tamanoLegible(bytes: number | null | undefined, locale = "es-CO"): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < MB) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / MB;
  try {
    return `${mb.toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
  } catch {
    return `${mb.toFixed(1)} MB`;
  }
}

/** «1:05» */
export function duracionLegible(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Id del envío que el servidor usa para no mandar dos veces el mismo archivo (`^[A-Za-z0-9_-]{8,80}$`). */
export function nuevoClientMessageId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Enlace de Google Maps de una ubicación (se abre aparte; no lleva datos de Katuq). */
export function enlaceMapa(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

/**
 * ¿Es el texto que el servidor guarda en lugar de un archivo («[imagen]», «[documento: x.pdf]», «[nota de voz]»…)?
 * Lo leen el bot, la lista y la búsqueda; en la burbuja, junto al archivo, sobra. Solo se usa cuando el mensaje
 * trae el archivo o la ubicación: un texto «[imagen]» escrito a mano, sin archivo, se muestra tal cual.
 */
export function esMarcadorDeArchivo(texto: string | null | undefined): boolean {
  const t = String(texto || "").trim();
  if (!t) return false;
  return (
    /^\[(imagen|video|audio|nota de voz|documento|sticker|ubicación|contacto|contacto compartido)\]$/i.test(t) ||
    /^\[(documento|ubicación|contacto): [\s\S]*\]$/i.test(t)
  );
}

/** Tipos de entrante que el chat sabe pintar (con texto o con archivo). */
const TIPOS_CONOCIDOS: ReadonlySet<string> = new Set([
  "", "text", "image", "photo", "audio", "voice", "ptt", "video", "document", "file", "sticker", "location",
  "contacts", "interactive", "button", "reaction", "order", "system",
]);

const NO_ADMITIDOS: ReadonlySet<string> = new Set(["encuesta", "editado", "unaVez", "evento", "videoRedondo", "otro"]);

/**
 * Qué mandó el cliente que Katuq no sabe mostrar, o null si es un tipo conocido. `dichoPorServidor` es el
 * `tipoNoAdmitido` del listado (si el servidor lo manda); si no, una encuesta se reconoce por su tipo y lo demás
 * queda como «otro».
 */
export function noAdmitidoDe(tipoCrudo: string | null | undefined, dichoPorServidor?: unknown): TipoNoAdmitido | null {
  const tipo = String(tipoCrudo || "").toLowerCase();
  if (TIPOS_CONOCIDOS.has(tipo)) return null;
  if (typeof dichoPorServidor === "string" && NO_ADMITIDOS.has(dichoPorServidor)) return dichoPorServidor as TipoNoAdmitido;
  if (/^poll/.test(tipo)) return "encuesta";
  return "otro";
}

// ─── Ticket 1677 (etapa 1): menú del clip, varios archivos, ubicación, contacto y vistas previas ─────────────

/** Opciones del menú del clip que abren el selector de archivos. */
export type OpcionArchivo = "documento" | "fotosVideos" | "audio" | "camara";

/**
 * Tipos que ofrece el selector según la opción del menú (siempre dentro de lo que acepta WhatsApp). La cámara
 * del celular usa `capture` con fotos JPG o PNG (el iPhone convierte la HEIC al tomarla).
 */
export const ACCEPT_POR_OPCION: Record<OpcionArchivo, string> = {
  documento: [
    "application/pdf",
    ".pdf",
    ".docx",
    ".xlsx",
    ".pptx",
    ".txt",
  ].join(","),
  fotosVideos: ["image/jpeg", "image/png", "video/mp4", "video/3gpp", ".jpg", ".jpeg", ".png", ".mp4", ".3gp"].join(","),
  audio: ["audio/mpeg", "audio/mp4", "audio/aac", "audio/amr", "audio/ogg", ".m4a", ".mp3", ".aac", ".amr", ".ogg", ".opus"].join(","),
  camara: ["image/jpeg", "image/png"].join(","),
};

/** Archivos que se pueden enviar de una vez (clip, arrastrar o pegar). */
export const MAX_ARCHIVOS = 10;

/** Por qué no se puede enviar un archivo (clave de traducción y sus datos), o el tipo si sí se puede. */
export type RevisionArchivo =
  | { ok: true; kind: MediaKind; modo?: SalidaArchivo; opciones?: SalidaArchivo[] }
  | { ok: false; clave: string; params?: Record<string, unknown> };

/**
 * Revisión de un archivo al elegirlo, igual para el clip, la cámara, arrastrar y pegar: vacío, HEIC, video .mov,
 * tipo que WhatsApp no acepta y tamaño. Solo avisa: quien decide al final es el servidor.
 */
export function revisarArchivo(archivo: { type?: string; name?: string; size?: number }): RevisionArchivo {
  const tipo = String(archivo.type || "");
  const nombre = String(archivo.name || "");
  if (!archivo.size) return { ok: false, clave: "notificaciones.wa2.adjuntos.errores.vacio" };
  const kind = kindDeArchivo(archivo);
  if (/^image\/(heic|heif)$/i.test(tipo) || /\.(heic|heif)$/i.test(nombre)) {
    return { ok: false, clave: "notificaciones.wa2.adjuntos.avisoHeic" };
  }
  // Ticket 1693: hasta 100 MB todo se puede mandar como enlace de descarga (vence); más, no.
  if (Number(archivo.size) > TOPE_ENLACE) {
    return { ok: false, clave: "notificaciones.wa2.adjuntos.avisoPesado", params: { mb: Math.round(TOPE_ENLACE / MB) } };
  }
  // .mov y tipos que WhatsApp no acepta (ZIP, RAR, .md…): salen como enlace.
  if ((kind === "video" && (/quicktime/i.test(tipo) || /\.mov$/i.test(nombre))) || !tipoAdmitidoWhatsapp(archivo)) {
    return { ok: true, kind, modo: "enlace" };
  }
  const tope = TOPE_SUBIDA[kind];
  if (Number(archivo.size) > tope) {
    // Un video de más de 16 MB puede probarse como documento (hasta 100 MB); lo demás, como enlace.
    return kind === "video"
      ? { ok: true, kind, modo: "enlace", opciones: ["documento", "enlace"] }
      : { ok: true, kind, modo: "enlace" };
  }
  return { ok: true, kind };
}

/**
 * A cuál de los archivos va el texto escrito: al primero que lo admite (WhatsApp no deja texto en un audio),
 * como hace WhatsApp con la primera foto. -1 si ninguno lo admite (solo audios).
 */
export function indicePie(kinds: ReadonlyArray<MediaKind>): number {
  return kinds.findIndex((k) => k !== "audio");
}

/** Inserta `insercion` donde está el cursor (o en lugar de lo seleccionado) y dice dónde queda el cursor. */
export function insertarEnCursor(
  texto: string,
  inicio: number | null | undefined,
  fin: number | null | undefined,
  insercion: string,
): { texto: string; cursor: number } {
  const base = String(texto || "");
  const largo = base.length;
  const a = Number.isFinite(Number(inicio)) ? Math.min(Math.max(0, Number(inicio)), largo) : largo;
  const b = Number.isFinite(Number(fin)) ? Math.min(Math.max(a, Number(fin)), largo) : a;
  const nuevo = base.slice(0, a) + insercion + base.slice(b);
  return { texto: nuevo, cursor: a + insercion.length };
}

/** Velocidades del audio y la nota de voz, en orden. */
export const VELOCIDADES_AUDIO: ReadonlyArray<number> = [1, 1.5, 2];

/** Siguiente velocidad (1x → 1.5x → 2x → 1x). */
export function siguienteVelocidad(actual: number): number {
  const i = VELOCIDADES_AUDIO.indexOf(actual);
  return VELOCIDADES_AUDIO[(i + 1) % VELOCIDADES_AUDIO.length] || 1;
}

/** Tope para traer solos el video, el audio y el PDF al quedar a la vista; con más peso se pide con un botón. */
export const TOPE_AUTOMATICO = 16 * MB;

/** ¿Los bytes empiezan como un PDF («%PDF-»)? Solo así se abre en otra pestaña. */
export function pareceDePdf(inicio: ArrayLike<number> | null | undefined): boolean {
  if (!inicio || inicio.length < 5) return false;
  const firma = [0x25, 0x50, 0x44, 0x46, 0x2d];
  // Algunos PDF traen unos bytes basura antes de la firma: se busca en los primeros 1024.
  const hasta = Math.min(inicio.length - 5, 1024);
  for (let i = 0; i <= hasta; i++) {
    let igual = true;
    for (let j = 0; j < 5; j++) {
      if (inicio[i + j] !== firma[j]) {
        igual = false;
        break;
      }
    }
    if (igual) return true;
  }
  return false;
}

/** ¿El archivo del mensaje es un PDF (por el formato o por el nombre)? */
export function esPdf(a: { kind?: string; mime?: string | null; filename?: string | null }): boolean {
  if (a.kind !== "document") return false;
  return /pdf/i.test(String(a.mime || "")) || /\.pdf$/i.test(String(a.filename || "").trim());
}

/** Posición vecina en la galería (sin dar la vuelta): -1 si no hay. */
export function indiceVecino(total: number, actual: number, paso: 1 | -1): number {
  const siguiente = actual + paso;
  return siguiente >= 0 && siguiente < total ? siguiente : -1;
}

// ─── Ubicación y contacto ───────────────────────────────────────────────

/** Ubicación lista para enviar. */
export interface UbicacionEnvio {
  lat: number;
  lng: number;
  nombre?: string;
  direccion?: string;
}

/** Contacto listo para enviar. */
export interface ContactoEnvio {
  nombre: string;
  telefonos: string[];
  correo?: string;
}

/** Topes del servidor para la ubicación (nombre y dirección). */
export const MAX_NOMBRE_UBICACION = 120;
export const MAX_DIRECCION_UBICACION = 300;

/** Indicativo que se pone a un teléfono escrito sin él (Colombia), para que el cliente vea «Escribir por WhatsApp». */
export const INDICATIVO_POR_DEFECTO = "+57";

/** Máximo de teléfonos por contacto. */
export const MAX_TELEFONOS_CONTACTO = 3;

/** Coordenadas con sentido (no 0,0 ni fuera del rango). */
export function coordenadasValidas(lat: unknown, lng: unknown): boolean {
  const a = Number(lat);
  const b = Number(lng);
  if (lat === null || lat === undefined || lat === "" || lng === null || lng === undefined || lng === "") return false;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return false;
  return !(a === 0 && b === 0);
}

/** Texto sin espacios de más, recortado a `max`; vacío → undefined. */
function textoCorto(v: unknown, max: number): string | undefined {
  const t = String(v ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : undefined;
}

/** Arma la ubicación que se envía, o null si las coordenadas no sirven. */
export function armarUbicacion(lat: unknown, lng: unknown, nombre?: unknown, direccion?: unknown): UbicacionEnvio | null {
  if (!coordenadasValidas(lat, lng)) return null;
  const redondear = (n: number) => Math.round(n * 1e6) / 1e6;
  const u: UbicacionEnvio = { lat: redondear(Number(lat)), lng: redondear(Number(lng)) };
  const n = textoCorto(nombre, MAX_NOMBRE_UBICACION);
  const d = textoCorto(direccion, MAX_DIRECCION_UBICACION);
  if (n) u.nombre = n;
  if (d) u.direccion = d;
  return u;
}

/**
 * Teléfono como lo entiende WhatsApp: «+» al inicio y de 7 a 15 dígitos (se quitan espacios, guiones y
 * paréntesis). Con `indicativo`, al que se escribió sin «+» se le pone ese indicativo (un «57…» de 12 dígitos ya
 * lo trae).
 */
export function normalizarTelefono(v: unknown, indicativo?: string): string | null {
  const crudo = String(v ?? "").trim();
  if (!crudo) return null;
  if (/[^0-9+()\-.\s]/.test(crudo) || crudo.lastIndexOf("+") > 0) return null;
  const mas = crudo.startsWith("+");
  let digitos = crudo.replace(/\D/g, "");
  let conMas = mas;
  if (!mas && indicativo) {
    const ind = indicativo.replace(/\D/g, "");
    if (ind && !(digitos.startsWith(ind) && digitos.length >= 11)) digitos = ind + digitos;
    conMas = true;
  }
  if (digitos.length < 7 || digitos.length > 15) return null;
  return (conMas ? "+" : "") + digitos;
}

const CORREO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@.]{2,24}$/;

/** Error del formulario de contacto: qué campo y qué clave de traducción. */
export interface ErrorContacto {
  campo: "nombre" | "telefono" | "correo";
  /** Posición del teléfono con el error (solo con `campo: "telefono"`). */
  indice?: number;
  clave: string;
}

/**
 * Revisa y arma el contacto: nombre obligatorio, de uno a tres teléfonos válidos (los vacíos se ignoran, los
 * repetidos se juntan) y correo opcional con forma de correo.
 */
export function armarContacto(
  nombre: unknown,
  telefonos: ReadonlyArray<unknown>,
  correo?: unknown,
): { ok: true; contacto: ContactoEnvio } | { ok: false; error: ErrorContacto } {
  const n = textoCorto(nombre, 100);
  if (!n) return { ok: false, error: { campo: "nombre", clave: "notificaciones.wa2.envio.contacto.errores.nombre" } };
  const lista: string[] = [];
  const crudos = (telefonos || []).slice(0, MAX_TELEFONOS_CONTACTO);
  for (let i = 0; i < crudos.length; i++) {
    const t = String(crudos[i] ?? "").trim();
    // Vacío o solo el indicativo que viene puesto: ese renglón no cuenta.
    if (!t || t.replace(/\s/g, "") === INDICATIVO_POR_DEFECTO) continue;
    const norm = normalizarTelefono(t, INDICATIVO_POR_DEFECTO);
    if (!norm || norm === INDICATIVO_POR_DEFECTO) return { ok: false, error: { campo: "telefono", indice: i, clave: "notificaciones.wa2.envio.contacto.errores.telefono" } };
    if (!lista.includes(norm)) lista.push(norm);
  }
  if (!lista.length) {
    return { ok: false, error: { campo: "telefono", indice: 0, clave: "notificaciones.wa2.envio.contacto.errores.sinTelefono" } };
  }
  const c: ContactoEnvio = { nombre: n, telefonos: lista };
  const correoTexto = String(correo ?? "").trim();
  if (correoTexto) {
    if (correoTexto.length > 254 || !CORREO.test(correoTexto)) {
      return { ok: false, error: { campo: "correo", clave: "notificaciones.wa2.envio.contacto.errores.correo" } };
    }
    c.correo = correoTexto;
  }
  return { ok: true, contacto: c };
}

/** Texto para copiar un contacto: nombre, teléfonos y correo, uno por línea. */
export function textoParaCopiarContacto(c: { nombre: string; telefonos: string[]; correo: string | null }): string {
  return [c.nombre, ...c.telefonos, c.correo || ""].map((l) => String(l || "").trim()).filter((l) => !!l).join("\n");
}

/** Contacto de un mensaje (entrante o saliente), como lo pinta la burbuja. */
export interface ContactoMensajeUtil {
  nombre: string;
  telefonos: string[];
  correo: string | null;
}

/**
 * Contactos del mensaje tal como llegan del servidor (`contacto` o `contactos`). Se descarta lo que no tenga la
 * forma esperada; como máximo 5 por mensaje y 3 teléfonos por contacto.
 */
export function adaptarContactos(crudo: unknown): ContactoMensajeUtil[] {
  const lista = Array.isArray(crudo) ? crudo : crudo && typeof crudo === "object" ? [crudo] : [];
  const out: ContactoMensajeUtil[] = [];
  for (const c of lista) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    const telefonos = (Array.isArray(o["telefonos"]) ? (o["telefonos"] as unknown[]) : [])
      .map((t) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, 30) : ""))
      .filter((t) => !!t)
      .slice(0, MAX_TELEFONOS_CONTACTO);
    const nombre = textoCorto(o["nombre"], 100) || "";
    const correo = typeof o["correo"] === "string" && CORREO.test(o["correo"].trim()) ? o["correo"].trim() : null;
    if (!nombre && !telefonos.length) continue;
    out.push({ nombre, telefonos, correo });
    if (out.length >= 5) break;
  }
  return out;
}

/** Enlace `tel:` de un teléfono del contacto (solo dígitos y «+»); null si no parece un teléfono. */
export function enlaceTelefono(t: string): string | null {
  const norm = normalizarTelefono(t);
  return norm ? `tel:${norm}` : null;
}
