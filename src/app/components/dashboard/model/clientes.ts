import { ReportColumn, ReportResult } from './report-spec.interfaces';

/** Respuesta de `GET /v1/reports/clientes` (ronda 2 de 1343/1346). Las cuentas las hace el servidor; aquí solo la forma y las frases. */
export interface ClientesRespuesta {
  periodo: { desde: string; hasta: string; base: string };
  reglaVersion: string;
  calculadoAt: string;
  definiciones: { nuevo: string; recurrente: string; perdido: string };
  registrosLeidos: number;
  conCompras: number;
  nuevos: { cantidad: number; ventas: number };
  recurrentes: { cantidad: number; ventas: number };
  sinIdentificar: { pedidos: number; ventas: number };
  perdidos: {
    cantidad: number;
    ventaUltimos12Meses: number;
    hayMas: boolean;
    lista: Array<{ cliente: string; ultimaCompra: string; diasSinComprar: number; ventaUltimos12Meses: number }>;
  };
}

/** Respuesta de `GET /v1/reports/productos-sin-ventas` (ronda 2 de 1344). `valorEnCosto` solo llega a quien ve costos. */
export interface ProductosSinVentasRespuesta {
  dias: number;
  desde: string;
  hasta: string;
  calculadoAt: string;
  productosConExistencias: number;
  sinMovimiento: number;
  valorEnCosto?: number;
  hayMas: boolean;
  productos: Array<{ id: string; producto: string; referencia?: string; existencias: number; activo: boolean; valorEnCosto?: number }>;
}

/** Cuántos clientes hay, en una frase («3 clientes nuevos y 2 que volvieron a comprar»). */
export function lecturaDeClientes(r: ClientesRespuesta, pesos: (n: number) => string): string {
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  const partes = [
    plural(r.nuevos.cantidad, 'cliente nuevo', 'clientes nuevos') + (r.nuevos.cantidad ? ` (${pesos(r.nuevos.ventas)})` : ''),
    plural(r.recurrentes.cantidad, 'cliente que volvió a comprar', 'clientes que volvieron a comprar'),
  ];
  const perdidos = r.perdidos.cantidad ? `; ${plural(r.perdidos.cantidad, 'cliente dejó de comprar', 'clientes dejaron de comprar')}` : '';
  return `${partes.join(' y ')}${perdidos}.`;
}

/** Los productos sin movimiento como un resultado del motor, para usar la misma tabla, exportes y lectura. */
export function sinVentasAResultado(r: ProductosSinVentasRespuesta): ReportResult {
  const columnas: ReportColumn[] = [
    { field: 'producto', label: 'Producto', type: 'dimension', dataType: 'string' },
    { field: 'referencia', label: 'Referencia', type: 'dimension', dataType: 'string' },
    { field: 'existencias', label: 'Existencias', type: 'measure', dataType: 'number', format: 'number' },
  ];
  const conCosto = r.productos.some((p) => p.valorEnCosto !== undefined);
  if (conCosto) columnas.push({ field: 'valorEnCosto', label: 'Valor en costo', type: 'measure', dataType: 'number', format: 'currency' });
  const rows = r.productos.map((p) => ({ producto: p.producto, referencia: p.referencia || '', existencias: p.existencias, ...(conCosto ? { valorEnCosto: p.valorEnCosto ?? 0 } : {}) }));
  return {
    columns: columnas,
    rows,
    meta: { totalRows: rows.length, totalDocsScanned: r.productosConExistencias, totalDocsAfterFilter: r.sinMovimiento, truncated: r.hayMas, sourceUsed: 'products', durationMs: 0 },
  } as ReportResult;
}
