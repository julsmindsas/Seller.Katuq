/**
 * Rentabilidad (ticket 1342). Forma de la respuesta de `GET /v1/reports/rentabilidad` y las cuentas de presentación.
 * Las cifras las calcula el servidor; aquí solo se eligen vistas y se escribe la lectura en palabras.
 */
export type AgruparPor = 'producto' | 'canal' | 'vendedor' | 'cliente' | 'categoria';

/** Comisión de pasarela: solo la que el pedido trae guardada; si ninguno la trae, `disponible` es falso y no se estima. */
export interface ComisionPasarela {
  pedidosPorPasarela: number;
  pedidosConComision: number;
  total: number;
  disponible: boolean;
}

/** Etiqueta de la primera columna de la tabla según cómo se agrupa. */
export function etiquetaDeAgrupacion(a: AgruparPor): string {
  return a === 'producto' ? 'Producto' : a === 'canal' ? 'Canal' : a === 'vendedor' ? 'Vendedor' : a === 'categoria' ? 'Categoría' : 'Cliente';
}

/** Lo que se le dice a la persona de la comisión de pasarela (nunca una cifra estimada). */
export function avisoDeComision(c: ComisionPasarela | undefined, pesos: (n: number) => string): string | null {
  if (!c || !c.pedidosPorPasarela) return null;
  if (!c.disponible) return `${c.pedidosPorPasarela} pedidos se pagaron por pasarela, pero ninguno trae la comisión guardada; no se estima y la utilidad no la resta.`;
  const faltan = c.pedidosPorPasarela - c.pedidosConComision;
  return `Comisión de pasarela guardada: ${pesos(c.total)} en ${c.pedidosConComision} pedidos${faltan > 0 ? `; ${faltan} pagos por pasarela no la traen y no se estiman` : ''}. La utilidad de arriba no la resta.`;
}

export interface FilaRentabilidad {
  clave: string;
  nombre: string;
  unidades: number;
  ventaNeta: number;
  costo: number;
  utilidad: number;
  margenPct: number | null;
  margenSinDescuentosPct: number | null;
  descuentos: number;
  ventaSinCosto: number;
  completo: boolean;
}

export interface RentabilidadRespuesta {
  periodo: { desde: string; hasta: string; base: string };
  metodoDeCosto: string;
  definiciones: Record<string, string>;
  pedidos: number;
  agrupar: AgruparPor;
  totales: FilaRentabilidad;
  calidad: {
    umbralPct: number;
    pctVentaSinCosto: number;
    ventaSinCosto: number;
    confiable: boolean;
    productosSinCosto: number;
    adicionesSinCosto: number;
    lista: Array<{ id: string; producto: string; referencia: string; unidades: number; ventaNeta: number }>;
  };
  hayMas: boolean;
  filas: FilaRentabilidad[];
  comisionPasarela?: ComisionPasarela;
}

export interface VistaRentabilidad {
  id: string;
  titulo: string;
  ayuda: string;
  agrupar: AgruparPor;
  orden: 'utilidad' | 'margen' | 'ventas' | 'descuentos';
  filtro?: 'pocoMargen' | 'conDescuentos';
  /** Qué columna destaca la vista. */
  destaca: 'utilidad' | 'margen' | 'descuentos';
}

/** Las plantillas del ticket: cada una es una pregunta del dueño. */
export const VISTAS_RENTABILIDAD: VistaRentabilidad[] = [
  { id: 'mas-plata', titulo: '¿Qué productos me dejan más plata?', ayuda: 'Ordenados por utilidad, no por unidades vendidas.', agrupar: 'producto', orden: 'utilidad', destaca: 'utilidad' },
  { id: 'poco-margen', titulo: 'Productos que vendo mucho pero con poco margen', ayuda: 'Venden por encima de la mitad de tus productos y dejan menos margen que tu promedio.', agrupar: 'producto', orden: 'ventas', filtro: 'pocoMargen', destaca: 'margen' },
  { id: 'canal', titulo: '¿Qué canal es más rentable?', ayuda: 'Margen de cada canal de venta. Todavía no resta comisiones de pasarela ni de marketplace.', agrupar: 'canal', orden: 'margen', destaca: 'margen' },
  { id: 'categoria', titulo: '¿Qué categoría deja más?', ayuda: 'Cada venta cuenta en la categoría de su producto; lo que no tiene categoría va en «Sin categoría».', agrupar: 'categoria', orden: 'utilidad', destaca: 'utilidad' },
  { id: 'descuentos', titulo: 'Impacto de los descuentos en mi margen', ayuda: 'Cuánto margen perdiste por descuentos y cupones, producto por producto.', agrupar: 'producto', orden: 'descuentos', filtro: 'conDescuentos', destaca: 'descuentos' },
];

/** Misma regla del servidor (`puedeVerMargen`): quien ve costos y márgenes de las cotizaciones. */
export function puedeVerRentabilidad(rol: string | null | undefined): boolean {
  return /admin|super|gerente|gerencia|direcci[oó]n|l[ií]der comercial/i.test(String(rol || ''));
}

const pct = (n: number | null) => (n === null ? 'sin dato' : `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`);

/** La lectura en palabras; con datos incompletos lo dice antes que la cifra. */
export function lecturaDeRentabilidad(r: RentabilidadRespuesta, pesos: (n: number) => string): string {
  const t = r.totales;
  if (!r.pedidos) return 'En este período no hay ventas.';
  if (t.margenPct === null) return 'Ningún producto vendido tiene costo cargado, así que todavía no se puede calcular la utilidad.';
  let frase = `De ${pesos(t.ventaNeta)} de venta neta, la utilidad bruta es ${pesos(t.utilidad)} (margen de ${pct(t.margenPct)}).`;
  if (!r.calidad.confiable) {
    frase = `Cifra no confiable todavía: ${r.calidad.pctVentaSinCosto.toLocaleString('es-CO', { maximumFractionDigits: 1 })} % de la venta es de productos sin costo cargado (el máximo es ${r.calidad.umbralPct} %). ` + frase;
  }
  if (t.descuentos > 0 && t.margenSinDescuentosPct !== null && t.margenPct !== null) {
    frase += ` Sin descuentos tu margen sería de ${pct(t.margenSinDescuentosPct)}.`;
  }
  return frase;
}
