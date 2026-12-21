/**
 * Exportes con la marca de la empresa (ticket 1345, D-551 7.8 a 7.11). Compartido por «Ver reporte» y el
 * constructor: el pie del PDF, el resumen en palabras, el aviso de más de 10.000 filas, el logo y la imagen
 * (PNG) con título, período y logo. Las funciones de texto son PURAS y salen solo de lo que trae el resultado:
 * ninguna cifra se calcula ni se inventa aparte.
 */
import { ReportColumn, ReportResult } from './report-spec.interfaces';
import { diaBogota, esDia, textoDelPeriodo } from './periodos';

/** Desde este número de filas se avisa antes de exportar (el archivo pesa y la descarga tarda). */
export const LIMITE_FILAS_EXPORTE = 10000;

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «21 dic 2026» (día de Colombia). */
export function fechaCortaDeGeneracion(ms: number = Date.now()): string {
  const dia = diaBogota(ms);
  if (!dia) return '';
  const [a, m, d] = dia.split('-').map(Number);
  return `${d} ${MESES_CORTOS[m - 1]} ${a}`;
}

/** Pie del PDF: «Generado con Katuq · 21 dic 2026». */
export function pieDeExporte(ms: number = Date.now()): string {
  return `Generado con Katuq · ${fechaCortaDeGeneracion(ms)}`;
}

/** El período en palabras para títulos y subtítulos, o `''` si no hay fechas. */
export function textoDePeriodoParaExporte(desde?: string | null, hasta?: string | null): string {
  if (esDia(desde) && esDia(hasta)) return textoDelPeriodo(desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde });
  if (esDia(desde)) return `Desde el ${textoDelPeriodo({ desde, hasta: desde })}`;
  if (esDia(hasta)) return `Hasta el ${textoDelPeriodo({ desde: hasta, hasta })}`;
  return '';
}

/** Si el reporte trae demasiadas filas, el texto del aviso; `null` si no hace falta avisar. */
export function avisoFilasGrandes(filas: number, extension: 'xlsx' | 'pdf' | 'png'): { titulo: string; texto: string } | null {
  if (!Number.isFinite(filas) || filas <= LIMITE_FILAS_EXPORTE) return null;
  const n = new Intl.NumberFormat('es-CO').format(filas);
  const limite = new Intl.NumberFormat('es-CO').format(LIMITE_FILAS_EXPORTE);
  const consejo = extension === 'pdf'
    ? 'Un PDF de tantas páginas es difícil de leer: te conviene Excel, o acotar el período o los filtros.'
    : 'El archivo va a pesar y puede tardar. Si puedes, acota el período o los filtros.';
  return { titulo: `Este reporte tiene ${n} filas`, texto: `Pasa de ${limite} filas. ${consejo}` };
}

const numeroEs = (n: number, col: ReportColumn): string => {
  if (col.format === 'currency') return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
  if (col.format === 'percent') return `${(n * 100).toFixed(1).replace('.', ',')} %`;
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(n);
};

/**
 * Resumen en palabras de lo que hay en pantalla, para el PDF: cuántas filas, y de la primera medida el total
 * (solo si es de suma o conteo) y el valor más alto con su grupo. Cada número es uno que está en el resultado.
 */
export function resumenEnPalabras(result: ReportResult | null | undefined, sumables: Set<string> = new Set()): string {
  if (!result || !result.rows || result.rows.length === 0) return '';
  const filas = result.rows;
  const partes: string[] = [`El reporte muestra ${new Intl.NumberFormat('es-CO').format(filas.length)} ${filas.length === 1 ? 'fila' : 'filas'}.`];
  const medida = result.columns.find((c) => c.type === 'measure');
  const dimension = result.columns.find((c) => c.type === 'dimension');
  if (medida) {
    const valores = filas.map((f) => Number(f[medida.field])).filter((n) => Number.isFinite(n));
    if (valores.length) {
      if (sumables.has(medida.field) && filas.length > 1) {
        const total = valores.reduce((s, n) => s + n, 0);
        partes.push(`${medida.label}: ${numeroEs(total, medida)} en total.`);
      }
      if (dimension && filas.length > 1) {
        let mejor = filas[0];
        for (const f of filas) if (Number(f[medida.field]) > Number(mejor[medida.field])) mejor = f;
        const v = Number(mejor[medida.field]);
        if (Number.isFinite(v)) partes.push(`El valor más alto de ${medida.label.toLowerCase()} es ${numeroEs(v, medida)}, en ${String(mejor[dimension.field] ?? '—')}.`);
      } else if (filas.length === 1) {
        partes.push(`${medida.label}: ${numeroEs(valores[0], medida)}.`);
      }
    }
  }
  if (result.meta && (result.meta as any).truncated) partes.push('Se muestran solo las primeras filas del resultado.');
  return partes.join(' ');
}

export interface LogoParaExporte {
  /** Base64 sin el prefijo `data:`. */
  base64: string;
  extension: 'png' | 'jpeg';
  ancho: number;
  alto: number;
  dataUrl: string;
}

/**
 * Baja el logo de la empresa para ponerlo en el archivo. Si no hay logo, no se puede bajar (permisos del
 * servidor de imágenes) o no es una imagen, devuelve `null` y el exporte sale sin logo: nunca falla por eso.
 */
export async function cargarLogo(url: string | null | undefined): Promise<LogoParaExporte | null> {
  if (!url || typeof url !== 'string' || typeof fetch !== 'function') return null;
  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!/^image\/(png|jpe?g)$/i.test(blob.type)) return null; // el SVG y el WebP no entran en Excel ni en el PDF
    const dataUrl: string = await new Promise((ok, mal) => {
      const lector = new FileReader();
      lector.onload = () => ok(String(lector.result));
      lector.onerror = () => mal(lector.error);
      lector.readAsDataURL(blob);
    });
    const medidas: { w: number; h: number } = await new Promise((ok, mal) => {
      const img = new Image();
      img.onload = () => ok({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => mal(new Error('logo ilegible'));
      img.src = dataUrl;
    });
    if (!medidas.w || !medidas.h) return null;
    return {
      base64: dataUrl.replace(/^data:image\/[a-z]+;base64,/i, ''),
      extension: /png/i.test(blob.type) ? 'png' : 'jpeg',
      ancho: medidas.w,
      alto: medidas.h,
      dataUrl,
    };
  } catch (_) {
    return null;
  }
}

/** Tamaño (px) del logo dentro de una caja, sin deformarlo. */
export function ajustarLogo(logo: { ancho: number; alto: number }, maxAncho: number, maxAlto: number): { ancho: number; alto: number } {
  const factor = Math.min(maxAncho / logo.ancho, maxAlto / logo.alto, 1);
  return { ancho: Math.max(1, Math.round(logo.ancho * factor)), alto: Math.max(1, Math.round(logo.alto * factor)) };
}

/**
 * La imagen para WhatsApp o presentaciones: la captura del gráfico (ya a 2x) con una franja arriba con el
 * título, el período y el logo, y un pie «Generado con Katuq». Blanca y plana, con el acento de marca.
 */
export async function componerImagenDeMarca(
  captura: HTMLCanvasElement,
  datos: { titulo: string; subtitulo?: string; empresa?: string | null; logo?: LogoParaExporte | null; generadoMs?: number },
): Promise<HTMLCanvasElement> {
  const escala = 2;
  const margen = 24 * escala;
  const franja = 72 * escala;
  const pie = 28 * escala;
  const ancho = Math.max(captura.width, 640 * escala) + margen * 2;
  const alto = franja + captura.height + pie + margen;
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const c = lienzo.getContext('2d');
  if (!c) return captura;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, ancho, alto);
  // Acento de marca: una línea arriba, sin degradados.
  c.fillStyle = '#5F3FE0';
  c.fillRect(0, 0, ancho, 6 * escala);

  let derecha = ancho - margen;
  if (datos.logo) {
    try {
      const img = await new Promise<HTMLImageElement>((ok, mal) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => mal(new Error('logo'));
        i.src = datos.logo!.dataUrl;
      });
      const t = ajustarLogo(datos.logo, 140 * escala, 44 * escala);
      c.drawImage(img, derecha - t.ancho, 20 * escala, t.ancho, t.alto);
      derecha -= t.ancho + 16 * escala;
    } catch (_) { /* sin logo */ }
  }
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#211F3A';
  c.font = `700 ${20 * escala}px Arial, Helvetica, sans-serif`;
  let titulo = datos.titulo || 'Reporte';
  while (c.measureText(titulo).width > derecha - margen && titulo.length > 4) titulo = titulo.slice(0, -2);
  if (titulo !== (datos.titulo || 'Reporte')) titulo = titulo.trimEnd() + '…';
  c.fillText(titulo, margen, 40 * escala);
  const sub = [datos.empresa, datos.subtitulo].filter((x) => x && String(x).trim()).join(' · ');
  if (sub) {
    c.fillStyle = '#5B5878';
    c.font = `${12 * escala}px Arial, Helvetica, sans-serif`;
    let s = sub;
    while (c.measureText(s).width > derecha - margen && s.length > 4) s = s.slice(0, -2);
    if (s !== sub) s = s.trimEnd() + '…';
    c.fillText(s, margen, 60 * escala);
  }
  c.drawImage(captura, margen, franja);
  c.fillStyle = '#6b6a85';
  c.font = `${10 * escala}px Arial, Helvetica, sans-serif`;
  c.fillText(pieDeExporte(datos.generadoMs), margen, alto - 12 * escala);
  return lienzo;
}
