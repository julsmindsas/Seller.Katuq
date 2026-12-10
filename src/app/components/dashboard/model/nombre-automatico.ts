import { AGG_LABELS, GRANULARITY_LABELS } from './report-labels';
import { esDia, textoDelPeriodo } from './periodos';

/**
 * Nombre automático de un reporte (D-551 6.5, ticket 1347). Función PURA, sin Angular.
 *
 * Cuando la persona guarda un reporte sin escribirle nombre, se le pone uno que dice qué mide, cómo
 * agrupa y qué período cubre, al estilo «Total pedido por mes · 2026». Si ya hay uno igual en la lista,
 * se le agrega « (2)», « (3)»… para que no queden repetidos. El nombre se arma con las etiquetas en
 * español del catálogo y de `report-labels.ts`, sin siglas ni nombres internos.
 */

/** El nombre con el que arranca el constructor. Guardarlo así es «no escribió nombre». */
export const NOMBRE_POR_OMISION = 'Nuevo reporte';

export interface DatosDelNombre {
  /** Etiqueta de la fuente («Pedidos»); se usa si no hay nada en «Qué medir». */
  fuente?: string | null;
  /** «Qué medir»: etiqueta del dato y su función guardada ('sum', 'avg'…). */
  medidas: ReadonlyArray<{ label: string; agg?: string | null }>;
  /** «Agrupar por» y «Comparar por», en orden. La granularidad solo para los datos de fecha. */
  agrupacion: ReadonlyArray<{ label: string; granularity?: string | null }>;
  /** Filtro de fechas del reporte, AAAA-MM-DD. */
  desde?: string | null;
  hasta?: string | null;
}

/**
 * ¿Hay que ponerle nombre automático? Sí, si el nombre está vacío, o si es un reporte nuevo que sigue
 * con el nombre por omisión. A un reporte ya guardado no se le cambia el nombre que tenga.
 */
export function faltaNombre(nombre: string | null | undefined, esNuevo: boolean): boolean {
  const limpio = String(nombre ?? '').trim();
  if (!limpio) return true;
  return esNuevo && limpio.toLowerCase() === NOMBRE_POR_OMISION.toLowerCase();
}

// Siglas y palabras internas que no pueden quedar en el nombre (lista del spec `reportes-lenguaje-claro`).
const SIGLAS_INTERNAS = /(^|[^A-Za-z0-9áéíóúñÁÉÍÓÚÑ])(?:WO|FV|CxC|CxP)(?=$|[^A-Za-z0-9áéíóúñÁÉÍÓÚÑ])/g;
const PALABRAS_INTERNAS = /(^|[^A-Za-z0-9_áéíóúñÁÉÍÓÚÑ-])(?:orders|bar|table|pivot|kpi|sum|avg|count|count_distinct|day|month|persistLines|bucket|aging)(?=$|[^A-Za-z0-9_áéíóúñÁÉÍÓÚÑ-])/gi;

/** Quita lo que va entre paréntesis («(WO)», «(sum)», «(min)»), las siglas internas y los separadores sueltos. */
export function limpiarEtiqueta(texto: string | null | undefined): string {
  return String(texto ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(SIGLAS_INTERNAS, '$1 ')
    .replace(PALABRAS_INTERNAS, '$1 ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s/·,-]+|[\s/·,-]+$/g, '')
    .trim();
}

/** «Total pedido» → «total pedido» para ir en medio de la frase; las siglas («IVA», «SKU») no cambian. */
function enMinuscula(texto: string): string {
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(texto) ? texto.charAt(0).toLowerCase() + texto.slice(1) : texto;
}

const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** «A», «A y b», «A, b y más». */
function enumerar(partes: string[]): string {
  if (partes.length <= 1) return partes[0] || '';
  const resto = partes.slice(1).map(enMinuscula);
  if (partes.length === 2) return `${partes[0]} y ${resto[0]}`;
  return `${partes[0]}, ${resto[0]} y más`;
}

function textoDeMedida(medida: { label: string; agg?: string | null }): string {
  const etiqueta = limpiarEtiqueta(medida.label);
  if (!etiqueta) return '';
  // Suma y conteos se leen con el nombre del dato («Total pedido», «Pedidos»); promedio, mínimo y máximo lo dicen.
  if (medida.agg === 'avg' || medida.agg === 'min' || medida.agg === 'max') {
    return `${AGG_LABELS[medida.agg]} de ${enMinuscula(etiqueta)}`;
  }
  return etiqueta;
}

function textoDeAgrupacion(campo: { label: string; granularity?: string | null }): string {
  const granularidad = campo.granularity ? GRANULARITY_LABELS[campo.granularity as keyof typeof GRANULARITY_LABELS] : undefined;
  return enMinuscula(granularidad || limpiarEtiqueta(campo.label));
}

const ultimoDiaDelMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0)).getUTCDate();

/** «2026», «Octubre de 2026», «1 al 23 de octubre de 2026», «Desde 1 de octubre de 2026» o «Todas las fechas». */
export function textoDelRango(desde?: string | null, hasta?: string | null): string {
  const d = esDia(desde) ? desde : null;
  const h = esDia(hasta) ? hasta : null;
  if (d && h) {
    const [ini, fin] = d <= h ? [d, h] : [h, d];
    const [a1, m1, d1] = ini.split('-').map(Number);
    const [a2, m2, d2] = fin.split('-').map(Number);
    if (a1 === a2 && m1 === 1 && d1 === 1 && m2 === 12 && d2 === 31) return String(a1);
    if (a1 === a2 && m1 === m2 && d1 === 1 && d2 === ultimoDiaDelMes(a2, m2)) {
      // textoDelPeriodo daría «1 al 31 de octubre de 2026»: el mes completo se dice por su nombre.
      return conMayuscula(textoDelPeriodo({ desde: ini, hasta: ini }).replace(/^\d+ de /, ''));
    }
    return conMayuscula(textoDelPeriodo({ desde: ini, hasta: fin }));
  }
  if (d) return `Desde ${textoDelPeriodo({ desde: d, hasta: d })}`;
  if (h) return `Hasta ${textoDelPeriodo({ desde: h, hasta: h })}`;
  return 'Todas las fechas';
}

/** Para comparar nombres sin importar mayúsculas, tildes ni espacios de más. */
const normalizar = (texto: string) => String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * El nombre automático: «<qué se mide> por <agrupación> · <período>». `existentes` son los nombres de los
 * reportes que la persona ya ve; si el nombre ya está, se le agrega « (2)», « (3)»…
 */
export function nombreAutomatico(datos: DatosDelNombre, existentes: ReadonlyArray<string | null | undefined> = []): string {
  const medidas = [...new Set((datos.medidas || []).map(textoDeMedida).filter(Boolean))];
  const que = enumerar(medidas) || limpiarEtiqueta(datos.fuente) || 'Reporte';
  const grupos = [...new Set((datos.agrupacion || []).map(textoDeAgrupacion).filter(Boolean))];
  const por = grupos.length ? ` por ${enumerar(grupos)}` : '';
  const base = `${conMayuscula(que)}${por} · ${textoDelRango(datos.desde, datos.hasta)}`;

  const usados = new Set((existentes || []).filter((n): n is string => typeof n === 'string').map(normalizar));
  if (!usados.has(normalizar(base))) return base;
  for (let i = 2; i < 1000; i++) {
    const candidato = `${base} (${i})`;
    if (!usados.has(normalizar(candidato))) return candidato;
  }
  return `${base} (${usados.size + 1})`;
}
