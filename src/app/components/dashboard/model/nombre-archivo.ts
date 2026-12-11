/**
 * Nombre de los archivos que se exportan de Reportes (D-551 7.10, ticket 1345). Funciones PURAS, sin
 * Angular ni `Date` local: «Ventas por producto» de mayo de 2026 → «Ventas-por-producto_may-2026.xlsx».
 * Los tres exportes (Excel, PNG y PDF) de un mismo reporte salen con el mismo nombre base.
 */
import { esDia, MESES } from './periodos';

export type ExtensionDeExporte = 'xlsx' | 'png' | 'pdf';

/** Largo máximo del título dentro del nombre (el período va aparte y es corto). */
const LARGO_MAXIMO_TITULO = 60;
const TITULO_DE_RESPALDO = 'Reporte';

const mesCorto = (mes: number) => MESES[mes - 1].slice(0, 3);
const ultimoDiaDelMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0)).getUTCDate();
const partes = (dia: string) => dia.split('-').map(Number);
const diaCorto = (dia: string) => { const [a, m, d] = partes(dia); return `${d}-${mesCorto(m)}-${a}`; };

/**
 * El texto sin tildes y con solo letras y números separados por guiones, cortado en una palabra
 * completa si pasa del largo: «Ventas por producto / año» → «Ventas-por-producto-ano».
 */
export function textoParaArchivo(texto: string | null | undefined, largoMaximo: number = LARGO_MAXIMO_TITULO): string {
  let limpio = String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (limpio.length > largoMaximo) {
    limpio = limpio.slice(0, largoMaximo);
    const ultimoGuion = limpio.lastIndexOf('-');
    if (ultimoGuion > 0) limpio = limpio.slice(0, ultimoGuion);
    limpio = limpio.replace(/-+$/g, '');
  }
  return limpio;
}

/**
 * El período en el nombre: «may-2026» (mes completo), «2026» (año completo), «20-may-2026» (un día),
 * «1-al-23-oct-2026», «ene-al-mar-2026», «28-sep-al-3-oct-2026», «28-dic-2025-al-3-ene-2026»,
 * «desde-1-may-2026» o «hasta-31-may-2026». Vacío si no hay un día válido.
 */
export function periodoParaArchivo(desde?: string | null, hasta?: string | null): string {
  const d = esDia(desde) ? desde : null;
  const h = esDia(hasta) ? hasta : null;
  if (d && h) {
    const [inicio, fin] = d <= h ? [d, h] : [h, d];
    const [a1, m1, d1] = partes(inicio);
    const [a2, m2, d2] = partes(fin);
    if (inicio === fin) return diaCorto(inicio);
    if (a1 === a2) {
      const mesesCompletos = d1 === 1 && d2 === ultimoDiaDelMes(a2, m2);
      if (mesesCompletos && m1 === 1 && m2 === 12) return `${a1}`;
      if (m1 === m2) return mesesCompletos ? `${mesCorto(m1)}-${a1}` : `${d1}-al-${d2}-${mesCorto(m1)}-${a1}`;
      return mesesCompletos
        ? `${mesCorto(m1)}-al-${mesCorto(m2)}-${a1}`
        : `${d1}-${mesCorto(m1)}-al-${d2}-${mesCorto(m2)}-${a1}`;
    }
    return `${diaCorto(inicio)}-al-${diaCorto(fin)}`;
  }
  if (d) return `desde-${diaCorto(d)}`;
  if (h) return `hasta-${diaCorto(h)}`;
  return '';
}

/**
 * Nombre completo del archivo: título del reporte, período y extensión. Sin título usa «Reporte»; sin
 * período queda solo el título («Ventas-por-producto.xlsx»).
 */
export function nombreDeArchivo(
  titulo: string | null | undefined,
  periodo: { desde?: string | null; hasta?: string | null } | null | undefined,
  extension: ExtensionDeExporte,
): string {
  const base = textoParaArchivo(titulo) || TITULO_DE_RESPALDO;
  const textoPeriodo = periodo ? periodoParaArchivo(periodo.desde, periodo.hasta) : '';
  return `${textoPeriodo ? `${base}_${textoPeriodo}` : base}.${extension}`;
}
