export function mensajeDeError(e: any, porDefecto = 'No se pudo completar. Intenta de nuevo.'): string {
  const b = e && e.error;
  return (b && (b.message || b.msg)) || porDefecto;
}

/** Texto corto para cada estado de una parada del día. */
export const ESTADO_PARADA: Record<string, { texto: string; clase: string }> = {
  pending: { texto: 'Pendiente', clase: 'cfg-pill--neutro' },
  in_visit: { texto: 'En visita', clase: 'cfg-pill--info' },
  effective: { texto: 'Con venta', clase: 'cfg-pill--ok' },
  not_effective: { texto: 'Sin venta', clase: 'cfg-pill--warn' },
  out_of_plan: { texto: 'Fuera de plan', clase: 'cfg-pill--info' },
};

export const MEDIOS_PAGO = ['Efectivo', 'Transferencia', 'Nequi', 'DaviPlata'];

/** «Hoy» en Colombia (AAAA-MM-DD). `toISOString()` da el día siguiente después de las 7 p. m. */
export function hoyColombia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export const MODO_RUTA: Record<string, string> = { presale: 'Preventa', van_sale: 'Autoventa', mixed: 'Mixto' };
export const PERIODO_META: Record<string, string> = { day: 'Día', week: 'Semana', month: 'Mes' };
export const FRECUENCIA_PARADA: Record<string, string> = { daily: 'Todos los días', every_other_day: 'Día por medio', weekly: 'Cada semana', biweekly: 'Cada 15 días' };
export const ESTADO_PAGO: Record<string, string> = { Rechazado: 'Rechazado', Cancelado: 'Cancelado', Anulado: 'Anulado', rejected: 'Rechazado', cancelled: 'Cancelado', voided: 'Anulado' };

/** Texto legible de un código; si no lo conoce, lo deja como llegó. */
export const nombreDe = (mapa: Record<string, string>, codigo: string | null | undefined, vacio = 'Sin asignar'): string => (codigo ? mapa[codigo] || codigo : vacio);
