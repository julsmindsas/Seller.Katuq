/**
 * Formato de los gráficos de Reportes (D-551 7.1, ticket 1345). Funciones PURAS, sin Angular ni `Intl`,
 * para que el resultado sea igual en cualquier navegador: pesos colombianos («$41.400»), ejes abreviados
 * («$1,2 M», «$350 mil») y fechas en español («may 2026», «20 may»).
 */
import { MESES } from '../../components/dashboard/model/periodos';

/**
 * Paleta por omisión de los gráficos, del sistema de diseño (`openspec/specs/design-system/spec.md`): el
 * acento primero y después los colores semánticos, todos legibles sobre blanco. Sin degradados.
 */
export const PALETA_GRAFICOS: ReadonlyArray<string> = [
  '#5F3FE0', // acento
  '#1E874B', // éxito
  '#D9820A', // alerta
  '#1E6FD9', // info
  '#D64545', // error
  '#8E27B0', // empacado
  '#5A6B78', // pizarra
  '#7C5CFF', // acento claro
];

/** Color de la barra o porción «Otros»: el gris del texto terciario, para que no compita con las demás. */
export const COLOR_OTROS = '#9995b3';

/** Formato de una medida tal como lo declara su columna (`ReportColumn.format`). */
export type FormatoMedida = 'number' | 'currency' | 'percent' | undefined | null;

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const conMiles = (entero: string) => entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Número con hasta `decimales` decimales, punto de miles y coma decimal: 1234,5 → «1.234,5». */
export function numeroConMiles(valor: number, decimales: number = 2): string {
  if (!esNumero(valor)) return '';
  const factor = Math.pow(10, decimales);
  const r = Math.round(Math.abs(valor) * factor) / factor;
  const [entero, fraccion] = r.toFixed(decimales).split('.');
  const dec = (fraccion || '').replace(/0+$/, '');
  const signo = valor < 0 && r !== 0 ? '-' : '';
  return `${signo}${conMiles(entero)}${dec ? ',' + dec : ''}`;
}

/** Pesos colombianos sin decimales: 41400 → «$41.400»; -5000 → «-$5.000». */
export function pesos(valor: number): string {
  if (!esNumero(valor)) return '';
  const r = Math.round(Math.abs(valor));
  return `${valor < 0 && r !== 0 ? '-' : ''}$${conMiles(String(r))}`;
}

/** Un decimal con coma, sin «,0»: 1.25 → «1,3»; 2 → «2». */
const unDecimal = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return String(r).replace('.', ',');
};

/**
 * Cifra abreviada para el eje: «1,2 M», «350 mil», «2,5 mil M» (mil millones) o «900». Un valor que al
 * redondear llega al siguiente escalón sube de escalón (999.600 → «1 M», no «1000 mil»).
 */
export function numeroAbreviado(valor: number): string {
  if (!esNumero(valor)) return '';
  const a = Math.abs(valor);
  const signo = valor < 0 ? '-' : '';
  if (a >= 999950000) return `${signo}${unDecimal(a / 1e9)} mil M`;
  if (a >= 999500) return `${signo}${unDecimal(a / 1e6)} M`;
  if (a >= 1000) return `${signo}${Math.round(a / 1000)} mil`;
  return numeroConMiles(valor, 1);
}

/** Pesos abreviados para el eje: 1200000 → «$1,2 M»; 350000 → «$350 mil»; 900 → «$900». */
export function pesosAbreviados(valor: number): string {
  if (!esNumero(valor)) return '';
  const texto = numeroAbreviado(Math.abs(valor));
  return `${valor < 0 && texto !== '0' ? '-' : ''}$${texto}`;
}

/** Un porcentaje ya en escala 0-100: 23.46 → «23,5 %». */
export function textoPorcentaje(valor: number, decimales: number = 1): string {
  if (!esNumero(valor)) return '';
  return `${numeroConMiles(valor, decimales)} %`;
}

/** El valor completo de una medida según su formato: pesos, porcentaje (la medida viene como razón) o número. */
export function valorDeMedida(valor: number, formato: FormatoMedida): string {
  if (!esNumero(valor)) return '';
  if (formato === 'currency') return pesos(valor);
  if (formato === 'percent') return textoPorcentaje(valor * 100, 2);
  return numeroConMiles(valor);
}

/** El valor abreviado de una medida para el eje. */
export function ejeDeMedida(valor: number, formato: FormatoMedida): string {
  if (!esNumero(valor)) return '';
  if (formato === 'currency') return pesosAbreviados(valor);
  if (formato === 'percent') return textoPorcentaje(valor * 100, 0);
  return numeroAbreviado(valor);
}

/**
 * Porcentajes de cada valor sobre el total que suman exactamente 100 (método del mayor residuo), con
 * `decimales` decimales. Con total 0 todos son 0.
 */
export function porcentajesQueSuman100(valores: number[], decimales: number = 1): number[] {
  const limpios = valores.map((v) => (esNumero(v) && v > 0 ? v : 0));
  const total = limpios.reduce((s, v) => s + v, 0);
  if (total <= 0) return limpios.map(() => 0);
  const escala = Math.pow(10, decimales);
  const meta = 100 * escala;
  const exactos = limpios.map((v) => (v / total) * meta);
  const pisos = exactos.map((x) => Math.floor(x));
  let faltan = meta - pisos.reduce((s, v) => s + v, 0);
  const orden = exactos
    .map((x, i) => ({ i, resto: x - pisos[i] }))
    .sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (const { i } of orden) {
    if (faltan <= 0) break;
    pisos[i] += 1;
    faltan -= 1;
  }
  return pisos.map((p) => p / escala);
}

const mesCorto = (mes: number) => (MESES[mes - 1] || '').slice(0, 3);

/**
 * Etiqueta en español de una clave de fecha del motor: «2026-05-20» → «20 may» (o «20 may 2026» si el
 * gráfico abarca varios años), «2026-05» → «may 2026», «2026-Q2» → «T2 2026». Otro texto queda igual.
 */
export function etiquetaDeFecha(clave: string, conAnio: boolean = true): string {
  const texto = String(clave ?? '');
  const dia = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dia && mesCorto(Number(dia[2]))) {
    const base = `${Number(dia[3])} ${mesCorto(Number(dia[2]))}`;
    return conAnio ? `${base} ${dia[1]}` : base;
  }
  const mes = texto.match(/^(\d{4})-(\d{2})$/);
  if (mes && mesCorto(Number(mes[2]))) return `${mesCorto(Number(mes[2]))} ${mes[1]}`;
  const trimestre = texto.match(/^(\d{4})-Q([1-4])$/);
  if (trimestre) return `T${trimestre[2]} ${trimestre[1]}`;
  return texto;
}

/** ¿Las claves de fecha (día o mes) caen en más de un año? Así se decide si los días llevan el año. */
export function abarcaVariosAnios(claves: string[]): boolean {
  const anios = new Set<string>();
  for (const c of claves) {
    const m = String(c ?? '').match(/^(\d{4})-/);
    if (m) anios.add(m[1]);
    if (anios.size > 1) return true;
  }
  return false;
}
