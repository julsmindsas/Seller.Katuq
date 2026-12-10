import * as MarkdownItModule from 'markdown-it';

// Angular/Webpack envuelve módulos CommonJS; TypeScript 4.7 los tipa con
// `export =`. Resolver ambas formas evita depender de esModuleInterop.
const MarkdownItConstructor = (MarkdownItModule as any).default || MarkdownItModule;

// No HTML from the model, embedded images or automatic remote resource loads.
// Angular additionally sanitizes the resulting string at the innerHTML binding.
const parser = new MarkdownItConstructor({ html: false, breaks: true, linkify: false });
parser.disable('image');

// Centro de ayuda (ticket 1439): Opttia cita los artículos con su ruta interna. Solo esas rutas se vuelven enlace
// cuando llegan sueltas en el texto, y solo esas navegan dentro del Seller (ver rutaInternaDeAyuda). Nada de
// direcciones externas ni HTML del modelo.
const RUTA_DE_AYUDA = /^\/centro-de-ayuda(?:\/[A-Za-z0-9_-]{1,80}){0,2}\/?$/;
const ARTICULO_SUELTO = /\/centro-de-ayuda\/articulo\/[A-Za-z0-9_-]{1,80}/g;
const PEGADO_ANTES = /[A-Za-z0-9._~:/%-]/;

/** La ruta del centro de ayuda si el enlace es una de ellas; cualquier otro enlace devuelve null. */
export function rutaInternaDeAyuda(href: string | null | undefined): string | null {
  const ruta = String(href || '').trim();
  return RUTA_DE_AYUDA.test(ruta) ? ruta : null;
}

parser.core.ruler.push('opttia_rutas_de_ayuda', (state: any) => {
  for (const bloque of state.tokens) {
    if (bloque.type !== 'inline' || !bloque.children) continue;
    const hijos: any[] = [];
    let dentroDeEnlace = 0;
    for (const token of bloque.children) {
      if (token.type === 'link_open') dentroDeEnlace++;
      if (token.type === 'link_close') dentroDeEnlace--;
      if (token.type !== 'text' || dentroDeEnlace > 0) {
        hijos.push(token);
        continue;
      }
      const texto: string = token.content;
      let desde = 0;
      ARTICULO_SUELTO.lastIndex = 0;
      let hallado: RegExpExecArray | null;
      while ((hallado = ARTICULO_SUELTO.exec(texto))) {
        // Parte de otra dirección (https://otro.sitio/centro-de-ayuda/…): se deja como texto.
        if (hallado.index > 0 && PEGADO_ANTES.test(texto[hallado.index - 1])) continue;
        if (hallado.index > desde) hijos.push(textoComo(state, texto.slice(desde, hallado.index), token.level));
        const abre = new state.Token('link_open', 'a', 1);
        abre.attrs = [['href', hallado[0]]];
        abre.level = token.level;
        hijos.push(abre, textoComo(state, hallado[0], token.level + 1));
        const cierra = new state.Token('link_close', 'a', -1);
        cierra.level = token.level;
        hijos.push(cierra);
        desde = hallado.index + hallado[0].length;
      }
      if (desde === 0) hijos.push(token);
      else if (desde < texto.length) hijos.push(textoComo(state, texto.slice(desde), token.level));
    }
    bloque.children = hijos;
  }
});

function textoComo(state: any, contenido: string, nivel: number): any {
  const token = new state.Token('text', '', 0);
  token.content = contenido;
  token.level = nivel;
  return token;
}

export function renderOpttiaMarkdown(content: string): string {
  return parser.render(content || '');
}
