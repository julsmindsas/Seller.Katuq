/**
 * «La cifra cambió» (ticket 1346, D-551 6.3): un reporte guarda con qué versión de la definición de venta se
 * guardó. Si hoy el servidor calcula con otra, quien lo abre lo ve avisado en lugar de descubrirlo en la cifra.
 */

/** ¿La definición de venta cambió desde que se guardó el reporte? Sin una de las dos versiones, no se avisa. */
export function laCifraCambio(guardada: string | null | undefined, actual: string | null | undefined): boolean {
  const a = String(guardada || '').trim();
  const b = String(actual || '').trim();
  return !!a && !!b && a !== b;
}

/** Los dos números con que se lee el aviso de atraso de una sincronización (solo lo que el servidor sabe). */
export function textoDeAtraso(f: { nombre: string; atrasada: boolean; aviso: string | null }): string | null {
  if (!f || f.atrasada !== true) return null;
  return f.aviso || `La sincronización con ${f.nombre} está atrasada: las cifras pueden no incluir lo más reciente.`;
}

/** Las causas del cuadre con su nombre de negocio, en el orden en que se leen. Una causa que no está aquí no se pinta. */
export const CAUSAS_DEL_CUADRE: ReadonlyArray<{ id: string; titulo: string; ayuda: string }> = [
  { id: 'pedidosSinFactura', titulo: 'Pedidos sin facturar', ayuda: 'Se vendieron y todavía no tienen factura.' },
  { id: 'facturasSinPedido', titulo: 'Facturas sin pedido del mes', ayuda: 'Hay factura, pero su pedido no es de este mes o no se encontró.' },
  { id: 'notasCredito', titulo: 'Notas crédito', ayuda: 'Devoluciones o descuentos facturados después: restan a lo facturado.' },
  { id: 'pedidosQueNoCuentanFacturados', titulo: 'Facturados, pero no cuentan como venta', ayuda: 'Pedidos anulados o fuera de la regla de venta que sí tienen factura.' },
  { id: 'diferenciasDeValor', titulo: 'Facturas con otro valor', ayuda: 'El pedido y su factura no tienen el mismo valor.' },
  { id: 'diferenciaSinEnlace', titulo: 'Diferencia sin repartir', ayuda: 'Este sistema no enlaza cada factura con su pedido, así que no se puede repartir.' },
];

/** El mes anterior completo (AAAA-MM) respecto a una fecha: el que normalmente se cuadra. */
export function mesAnterior(hoy: Date = new Date()): string {
  const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function esMesValido(mes: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || ''));
}
