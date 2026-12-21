import { calcularVariacion, textoDeVariacion, Variacion } from '../../../shared/report-viz/kpi-calculo';

/**
 * Tablero gerencial y metas (ticket 1343). Aquí solo hay forma de datos y cuentas de presentación: las cifras
 * las calcula el motor de reportes en el backend (la misma definición de venta de todo Katuq).
 */
export interface KpiTablero {
  id: 'ventas' | 'pedidos' | 'ticket' | 'ventaNeta';
  titulo: string;
  formato: 'currency' | 'number';
  valor: number;
  anterior: number;
  variacion: { direccion: 'sube' | 'baja' | 'igual' | 'sinBase'; porcentaje: number | null } | null;
  serie: number[];
}

export interface AvanceMeta {
  mes: string;
  alcance: 'empresa' | 'vendedor';
  meta: number;
  vendido: number;
  cumplido: number;
  faltan: number;
  proyeccionDeCierre: number;
  proyeccionCumplida: number;
  enRiesgo: boolean;
}

export interface TableroRespuesta {
  periodo: { desde: string; hasta: string };
  periodoAnterior: { desde: string; hasta: string };
  filtros: { canal?: string };
  reglaVersion: string;
  calculadoAt: string;
  kpis: KpiTablero[];
  cartera?: { titulo: string; formato: 'currency'; valor: number; desde: string };
  meta?: AvanceMeta;
  metasDetalle?: MetasDetalle;
  /** Solo llega a quien ve costos y márgenes (ticket 1342). */
  rentabilidad?: { utilidad: number; margenPct: number | null; ventaSinCosto: number; confiable: boolean; pctVentaSinCosto: number; productosSinCosto: number };
}

export interface MetaMes {
  total?: number;
  vendedor?: Array<{ clave: string; meta: number }>;
  canal?: Array<{ clave: string; meta: number }>;
  /** Ronda 2: la sede es la bodega del pedido; la categoría es la del producto. */
  sede?: Array<{ clave: string; meta: number }>;
  categoria?: Array<{ clave: string; meta: number }>;
}

/** Avance de una meta de sede o de categoría (ronda 2 de 1343): solo lo recibe administración. */
export interface AvanceDetalle extends Omit<AvanceMeta, 'alcance' | 'mes'> {
  clave: string;
}

export interface MetasDetalle {
  mes: string;
  sede?: AvanceDetalle[];
  categoria?: AvanceDetalle[];
  /** La categoría se mide en venta neta (sin IVA ni envío), porque no los tiene por separado. */
  categoriaBase?: 'ventaNeta';
}

export type PeriodoRapido = 'mes' | 'mesPasado' | 'siete' | 'treinta';

export const PERIODOS_RAPIDOS: Array<{ id: PeriodoRapido; titulo: string }> = [
  { id: 'mes', titulo: 'Este mes' },
  { id: 'mesPasado', titulo: 'Mes pasado' },
  { id: 'siete', titulo: 'Últimos 7 días' },
  { id: 'treinta', titulo: 'Últimos 30 días' },
];

const dos = (n: number) => String(n).padStart(2, '0');
const aTexto = (d: Date) => `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;

/** Día de hoy en Colombia (UTC-5, sin horario de verano) como AAAA-MM-DD. */
export function hoyColombia(ahora: Date = new Date()): string {
  return aTexto(new Date(ahora.getTime() - 5 * 60 * 60 * 1000));
}

/** Rango desde-hasta (días de Colombia) de un período rápido. */
export function rangoDePeriodo(id: PeriodoRapido, hoy: string = hoyColombia()): { desde: string; hasta: string } {
  const [a, m, d] = hoy.split('-').map(Number);
  const base = new Date(Date.UTC(a, m - 1, d));
  if (id === 'mes') return { desde: `${a}-${dos(m)}-01`, hasta: hoy };
  if (id === 'mesPasado') {
    const ini = new Date(Date.UTC(a, m - 2, 1));
    const fin = new Date(Date.UTC(a, m - 1, 0));
    return { desde: aTexto(ini), hasta: aTexto(fin) };
  }
  const dias = id === 'siete' ? 6 : 29;
  return { desde: aTexto(new Date(base.getTime() - dias * 86400000)), hasta: hoy };
}

/** Variación de un indicador en palabras («▲ 12,5 % vs período anterior»), o vacío si no hay con qué comparar. */
export function variacionEnPalabras(k: KpiTablero): { texto: string; direccion: Variacion['direccion'] } | null {
  const v = k.variacion ? calcularVariacion(k.valor, k.anterior, 'el período anterior') : null;
  if (!v) return null;
  return { texto: textoDeVariacion(v), direccion: v.direccion };
}

/** Frase de lectura del tablero: nunca inventa, solo repite lo que dicen las cifras del servidor. */
export function lecturaDelTablero(t: TableroRespuesta, formatoPesos: (n: number) => string): string {
  const ventas = t.kpis.find((k) => k.id === 'ventas');
  const pedidos = t.kpis.find((k) => k.id === 'pedidos');
  if (!ventas || !pedidos) return '';
  if (ventas.valor === 0 && pedidos.valor === 0) return 'En este período no hay ventas.';
  let frase = `Vendiste ${formatoPesos(ventas.valor)} en ${pedidos.valor} pedido${pedidos.valor === 1 ? '' : 's'}`;
  const v = ventas.variacion;
  if (v && v.porcentaje !== null && v.direccion !== 'igual') {
    frase += ` (${Math.abs(v.porcentaje).toLocaleString('es-CO')} % ${v.direccion === 'sube' ? 'más' : 'menos'} que el período anterior)`;
  }
  frase += '.';
  if (t.meta) {
    frase += t.meta.enRiesgo
      ? ` Al ritmo de ahora cerrarías el mes en ${t.meta.proyeccionCumplida.toLocaleString('es-CO')} % de la meta.`
      : ` Vas bien: al ritmo de ahora llegas a la meta del mes.`;
  }
  return frase;
}

/** Cuerpo para guardar las metas: sin filas vacías. Devuelve el error en palabras si algo no sirve. */
export function armarMetas(total: string, vendedores: Array<{ clave: string; meta: string }>, canales: Array<{ clave: string; meta: string }>, sedes: Array<{ clave: string; meta: string }> = [], categorias: Array<{ clave: string; meta: string }> = []): { meta?: MetaMes; error?: string } {
  const num = (t: string) => (/-/.test(String(t)) ? NaN : Number(String(t).replace(/\D/g, '')));
  const lista = (filas: Array<{ clave: string; meta: string }>, nombre: string) => {
    const salida: Array<{ clave: string; meta: number }> = [];
    for (const f of filas) {
      const k = (f.clave || '').trim();
      const vacio = !k && !String(f.meta).trim();
      if (vacio) continue;
      const m = num(f.meta);
      if (!k) return { error: `Falta el nombre en una meta de ${nombre}.` };
      if (!(m > 0)) return { error: `La meta de ${k} debe ser un número mayor que cero.` };
      salida.push({ clave: k, meta: m });
    }
    return { lista: salida };
  };
  const out: MetaMes = {};
  if (String(total).trim()) {
    const t = num(total);
    if (!(t > 0)) return { error: 'La meta total debe ser un número mayor que cero.' };
    out.total = t;
  }
  const v = lista(vendedores, 'vendedor');
  if ('error' in v) return { error: v.error };
  if (v.lista && v.lista.length) out.vendedor = v.lista;
  const c = lista(canales, 'canal');
  if ('error' in c) return { error: c.error };
  if (c.lista && c.lista.length) out.canal = c.lista;
  const sd = lista(sedes, 'sede');
  if ('error' in sd) return { error: sd.error };
  if (sd.lista && sd.lista.length) out.sede = sd.lista;
  const ct = lista(categorias, 'categoría');
  if ('error' in ct) return { error: ct.error };
  if (ct.lista && ct.lista.length) out.categoria = ct.lista;
  if (!Object.keys(out).length) return { error: 'Escribe al menos una meta.' };
  return { meta: out };
}
