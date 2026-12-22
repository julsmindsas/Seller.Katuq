import { FacturaCompraLeida, LineaFacturaLeida, ProductoReconocido } from '../../../../shared/services/inventarios/inventario.service';

/** Una línea de la factura mientras la persona la revisa. */
export interface LineaRevision extends LineaFacturaLeida {
  /** No es mercancía (un servicio, un cargo): no entra al inventario y su valor va a «Otros costos». */
  fuera: boolean;
  busqueda: string;
  resultados: ProductoReconocido[];
}

export interface TotalesRevision {
  mercancia: number;
  iva: number;
  fuera: number;
  total: number;
}

const n = (v: any): number => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

export function lineasParaRevisar(leida: FacturaCompraLeida): LineaRevision[] {
  return (leida.lineas || []).map((l) => ({ ...l, fuera: false, busqueda: '', resultados: [] }));
}

export const costoPorUnidad = (l: LineaRevision): number => (n(l.cantidad) ? n(l.subtotal) / n(l.cantidad) : 0);

export function totales(lineas: LineaRevision[], flete: number | null): TotalesRevision {
  const t = { mercancia: 0, iva: 0, fuera: 0, total: 0 };
  for (const l of lineas) {
    const iva = n(l.subtotal) * (n(l.ivaPct) / 100);
    if (l.fuera) t.fuera += n(l.subtotal) + iva;
    else { t.mercancia += n(l.subtotal); t.iva += iva; }
  }
  t.fuera = Math.round(t.fuera * 100) / 100;
  t.total = t.mercancia + t.iva + t.fuera + n(flete);
  return t;
}

/** Cada proveedor redondea a su manera: hasta un peso por línea, con un mínimo de 50, no es diferencia. */
export function diferencia(total: number | null, calculado: number, lineas: number): number {
  const d = n(total) - calculado;
  return Math.abs(d) <= Math.max(50, lineas) ? 0 : d;
}

/** Lo que falta para poder guardar, en palabras de la persona. Vacío = se puede. */
export function loQueFalta(e: {
  numero: string; total: number | null; moneda: string; proveedorId: string; proveedorNombre: string; bodega: string; ordenId: string; lineas: LineaRevision[];
}): string {
  if (e.moneda && e.moneda !== 'COP') return `La factura está en ${e.moneda}. Por ahora solo se guardan facturas en pesos.`;
  if (!e.proveedorId && !e.proveedorNombre.trim()) return 'Falta el proveedor.';
  if (!e.numero.trim()) return 'Falta el número de la factura.';
  if (!n(e.total)) return 'Falta el total de la factura.';
  if (e.ordenId) return '';
  if (!e.bodega) return 'Escoge la bodega que va a recibir la mercancía.';
  const dentro = e.lineas.filter((l) => !l.fuera);
  if (!dentro.length) return 'La factura no tiene productos para recibir.';
  const sinProducto = dentro.filter((l) => !l.producto).length;
  if (sinProducto) return sinProducto === 1 ? 'Falta escoger 1 producto.' : `Falta escoger ${sinProducto} productos.`;
  if (dentro.some((l) => !n(l.cantidad))) return 'Hay productos sin cantidad.';
  return '';
}
