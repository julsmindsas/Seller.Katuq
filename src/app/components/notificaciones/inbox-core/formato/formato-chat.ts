/**
 * Texto de un mensaje del chat (WhatsApp, Instagram y Facebook) con el formato de WhatsApp y enlaces activos.
 * Función pura, sin Angular. Ticket 1676, puntos 1 y 2.
 *
 * El texto viene del cliente: se trata como hostil.
 *  1. Primero se sacan los bloques ```monoespaciado```, el `código` y los enlaces, y se cambian por marcas
 *     internas (caracteres de uso privado que se quitan del texto antes de empezar).
 *  2. Lo demás se ESCAPA (& < > " ') antes de poner cualquier etiqueta.
 *  3. Sobre el texto ya escapado se ponen *negrita*, _cursiva_ y ~tachado~ con las reglas de WhatsApp: el signo
 *     abre pegado a una letra y cierra pegado a otra, en la misma línea, y fuera de una palabra (snake_case no
 *     cambia).
 *  4. Se devuelven las marcas: el código y el texto del enlace también van escapados.
 *
 * Solo son enlace las direcciones http(s):// o www. que `URL` entiende; javascript:, data: y lo demás quedan como
 * texto. El enlace abre en otra pestaña con rel="noopener noreferrer". El resultado lo pasa además el sanitizador
 * de Angular (`TextoChatPipe`) y nunca se marca como seguro a mano.
 *
 * Solo se generan las etiquetas strong, em, s, code y a, con las clases `txc-*` (ninguna lleva «p-»).
 */

const MARCA_ABRE = '';
const MARCA_CIERRA = '';
const MARCAS = /[]/g;
const MARCA_GUARDADA = /(\d+)/g;

/** Escapa el texto para HTML (contenido y atributos entre comillas dobles). */
export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** http(s)://… o www.…, sin espacios, comillas ni < >; empieza al inicio o después de algo que no es letra ni número. */
const ENLACE = /(^|[^\p{L}\p{N}@./:-])((?:https?:\/\/|www\.)[^\s<>"'`]+)/giu;

/** Signos que no se quedan pegados al final de un enlace (el punto final de la frase, el cierre de *negrita*…). */
const COLA_ENLACE = /[.,;:!?*_~'"¡¿]+$/u;

/** Quita del final del enlace la puntuación de la frase y un paréntesis de cierre que no abrió dentro. */
function recortarEnlace(crudo: string): string {
  let url = crudo;
  for (let i = 0; i < 6; i++) {
    const antes = url;
    url = url.replace(COLA_ENLACE, '');
    if (url.endsWith(')')) {
      const abre = (url.match(/\(/g) || []).length;
      const cierra = (url.match(/\)/g) || []).length;
      if (cierra > abre) url = url.slice(0, -1);
    }
    if (url === antes) break;
  }
  return url;
}

/** Dirección segura del enlace (solo http y https), o null. */
export function hrefSeguro(textoEnlace: string): string | null {
  const conEsquema = /^www\./i.test(textoEnlace) ? `https://${textoEnlace}` : textoEnlace;
  let url: URL;
  try {
    url = new URL(conEsquema);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || url.username || url.password) return null;
  return url.href;
}

/** Signo de formato de WhatsApp en el texto ya escapado: abre y cierra pegado a algo que no es espacio, en una línea. */
function estilo(texto: string, signo: string, etiqueta: string): string {
  const s = signo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Antes del signo que abre: inicio, espacio, puntuación o símbolo (no una letra: snake_case no cambia).
  // Después del que cierra: fin, espacio, puntuación o símbolo.
  const re = new RegExp(`(^|[\\s\\p{P}\\p{S}])${s}(?=[^\\s${s}])([^\\n${s}]*?[^\\s${s}])${s}(?=$|[\\s\\p{P}\\p{S}])`, 'gmu');
  return texto.replace(re, `$1<${etiqueta}>$2</${etiqueta}>`);
}

/**
 * HTML del texto de un mensaje con el formato de WhatsApp y los enlaces activos. El resultado solo trae texto
 * escapado y las etiquetas strong, em, s, code y a.
 */
export function formatoChat(texto: string | null | undefined): string {
  let s = String(texto ?? '').replace(MARCAS, '');
  if (!s) return '';
  const guardadas: string[] = [];
  const guardar = (html: string) => `${MARCA_ABRE}${guardadas.push(html) - 1}${MARCA_CIERRA}`;

  // 1. Monoespaciado (puede tener varias líneas) y código en línea: sin formato ni enlaces adentro.
  s = s.replace(/```([\s\S]+?)```/g, (_t, dentro: string) => guardar(`<code class="txc-mono">${escaparHtml(dentro)}</code>`));
  s = s.replace(/`([^`\n]+)`/g, (_t, dentro: string) => guardar(`<code class="txc-codigo">${escaparHtml(dentro)}</code>`));

  // 2. Enlaces: sus * o _ no son formato.
  s = s.replace(ENLACE, (todo: string, antes: string, crudo: string) => {
    const url = recortarEnlace(crudo);
    const resto = crudo.slice(url.length);
    const href = url ? hrefSeguro(url) : null;
    if (!href) return todo;
    const a = `<a class="txc-enlace" href="${escaparHtml(href)}" target="_blank" rel="noopener noreferrer">${escaparHtml(url)}</a>`;
    return `${antes}${guardar(a)}${resto}`;
  });

  // 3. Lo demás se escapa ANTES de poner etiquetas; luego negrita, cursiva y tachado.
  s = escaparHtml(s);
  s = estilo(s, '*', 'strong');
  s = estilo(s, '_', 'em');
  s = estilo(s, '~', 's');

  // 4. Se devuelven el código y los enlaces.
  return s.replace(MARCA_GUARDADA, (_t, n: string) => guardadas[Number(n)] ?? '');
}
