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
