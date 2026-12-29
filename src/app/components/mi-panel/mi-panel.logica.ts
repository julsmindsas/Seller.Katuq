/**
 * Mi panel de ventas (D-890): cálculos puros, sin Angular, para poder probarlos solos.
 *
 * Las fechas son días de Colombia (UTC-5) en formato YYYY-MM-DD, igual que la bienvenida.
 * El panel compara el mismo tramo de dos meses: del 1 al día de hoy de este mes contra
 * del 1 al mismo día del mes pasado (si el mes pasado es más corto, hasta su último día).
 */

export interface RangoDias {
  desde: string;
  hasta: string;
}

export interface RangosPanel {
  hoy: string;
  dia: number;
  mesActual: RangoDias;
  mesPasado: RangoDias;
}

export interface VentaDia {
  fecha: string;
  ventas: number;
  pedidos: number;
}

export interface BarraDia {
  dia: number;
  actual: number;
  pasado: number;
  /** Alto de cada barra en % del día con más ventas de los dos meses (0 a 100). */
  altoActual: number;
  altoPasado: number;
}

export type TendenciaMes = 'arriba' | 'abajo' | 'igual' | 'sinBase';

const dos = (n: number): string => String(n).padStart(2, '0');

/** Día de hoy en Colombia (UTC-5), sin depender de la zona horaria del equipo. */
export function hoyColombia(ahora: Date = new Date()): string {
  return new Date(ahora.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Último día del mes (mes de 1 a 12). */
export function ultimoDiaDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** Rangos del panel a partir del día de hoy (YYYY-MM-DD). */
export function rangosDelPanel(hoy: string): RangosPanel {
  const [anio, mes, dia] = hoy.split('-').map(Number);
  const anioPasado = mes === 1 ? anio - 1 : anio;
  const mesPasado = mes === 1 ? 12 : mes - 1;
  const diaPasado = Math.min(dia, ultimoDiaDelMes(anioPasado, mesPasado));
  return {
    hoy,
    dia,
    mesActual: { desde: `${anio}-${dos(mes)}-01`, hasta: hoy },
    mesPasado: {
      desde: `${anioPasado}-${dos(mesPasado)}-01`,
      hasta: `${anioPasado}-${dos(mesPasado)}-${dos(diaPasado)}`,
    },
  };
}

/** Variación en % del mes actual frente al pasado; null si el mes pasado no tuvo ventas. */
export function variacionPorcentual(actual: number, pasado: number): number | null {
  if (!pasado || pasado <= 0) return null;
  return Math.round(((actual - pasado) / pasado) * 1000) / 10;
}

export function tendencia(variacion: number | null): TendenciaMes {
  if (variacion === null) return 'sinBase';
  if (variacion > 0) return 'arriba';
  if (variacion < 0) return 'abajo';
  return 'igual';
}

/** Ventas por día de los dos meses, alineadas por número de día, del 1 al día de hoy. */
export function barrasPorDia(dias: number, actual: VentaDia[] = [], pasado: VentaDia[] = []): BarraDia[] {
  const porDia = (lista: VentaDia[]): Map<number, number> => {
    const m = new Map<number, number>();
    for (const v of lista || []) {
      const d = Number(String(v?.fecha || '').slice(8, 10));
      if (!d) continue;
      m.set(d, (m.get(d) || 0) + (Number(v.ventas) || 0));
    }
    return m;
  };
  const a = porDia(actual);
  const p = porDia(pasado);
  const filas: BarraDia[] = [];
  let maximo = 0;
  for (let d = 1; d <= dias; d++) {
    const fila = { dia: d, actual: a.get(d) || 0, pasado: p.get(d) || 0, altoActual: 0, altoPasado: 0 };
    maximo = Math.max(maximo, fila.actual, fila.pasado);
    filas.push(fila);
  }
  if (maximo > 0) {
    for (const f of filas) {
      f.altoActual = Math.round((f.actual / maximo) * 100);
      f.altoPasado = Math.round((f.pasado / maximo) * 100);
    }
  }
  return filas;
}

/** Días sin comprar desde los que un cliente se marca para volver a contactarlo. */
export const DIAS_PARA_RECONTACTAR = 30;

export interface ClienteFiltrable {
  nombre: string;
  documento: string;
  email: string;
  telefono: string;
  diasSinComprar: number | null;
}

const sinTildes = (v: string): string =>
  String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Filtra por texto (nombre, documento, correo o teléfono) y, si se pide, solo los que llevan tiempo sin comprar. */
export function filtrarClientes<T extends ClienteFiltrable>(lista: T[], texto: string, soloParaRecontactar: boolean): T[] {
  const q = sinTildes(texto);
  const digitos = q.replace(/\D/g, '');
  return (lista || []).filter((c) => {
    if (soloParaRecontactar && !((c.diasSinComprar ?? 0) >= DIAS_PARA_RECONTACTAR)) return false;
    if (!q) return true;
    if (sinTildes(c.nombre).includes(q) || sinTildes(c.email).includes(q) || sinTildes(c.documento).includes(q)) return true;
    return digitos.length >= 3 && String(c.telefono || '').includes(digitos);
  });
}

export type GrupoPedido = 'enCurso' | 'entregado' | 'cancelado';

export interface PedidoFiltrable {
  nroPedido: string;
  cliente: string;
  estadoProceso: string | null;
  cancelado: boolean;
}

/** En curso, entregado o cancelado, a partir del estado del pedido (los nombres varían por comercio). */
export function grupoPedido(p: PedidoFiltrable): GrupoPedido {
  if (p.cancelado) return 'cancelado';
  return sinTildes(p.estadoProceso || '').includes('entregad') ? 'entregado' : 'enCurso';
}

/** Filtra por grupo ('todos' o uno) y por número de pedido o nombre del cliente. */
export function filtrarPedidos<T extends PedidoFiltrable>(lista: T[], grupo: GrupoPedido | 'todos', texto: string): T[] {
  const q = sinTildes(texto);
  return (lista || []).filter((p) => {
    if (grupo !== 'todos' && grupoPedido(p) !== grupo) return false;
    if (!q) return true;
    return sinTildes(p.nroPedido).includes(q) || sinTildes(p.cliente).includes(q);
  });
}
