/** Estados de ciclo de un comercio, en español. Una sola lista para la tabla, los segmentos y la ficha (ticket 1758). */
export const CICLOS: Array<[string, string]> = [
  ['trial', 'En prueba'], ['active', 'Activo'], ['past_due', 'En mora'], ['suspended', 'Suspendido'],
  ['paused', 'Pausado'], ['blocked', 'Bloqueado'], ['cancelled', 'Cancelado'], ['deleted', 'Eliminado'],
];

export function cicloEnTexto(c: string | null | undefined): string {
  const par = CICLOS.find((x) => x[0] === c);
  return par ? par[1] : c || '—';
}
