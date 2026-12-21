/**
 * Contrato del motor de reportes Looker-style.
 * Usado tanto en frontend (builder) como en backend (validación + ejecución).
 */

export type DimensionType = 'string' | 'date' | 'number' | 'boolean';
export type MeasureAgg = 'sum' | 'avg' | 'count' | 'count_distinct' | 'min' | 'max';
export type FilterOp = 'eq' | 'neq' | 'in' | 'nin' | 'between' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'is_null' | 'not_null';
export type DateGranularity = 'day' | 'week' | 'month' | 'quarter' | 'year';
export type VizType = 'table' | 'pivot' | 'bar' | 'line' | 'pie' | 'kpi';

export interface DimensionDef {
  id: string;
  label: string;
  type: DimensionType;
  /** Para fechas: granularidades disponibles. */
  granularities?: DateGranularity[];
  /** Para strings: si tiene cardinalidad acotada (ej. estados). */
  enumValues?: string[];
  group?: string;
}

export interface MeasureDef {
  id: string;
  label: string;
  /** Aggregations permitidas. La primera es la default. */
  aggs: MeasureAgg[];
  format?: 'number' | 'currency' | 'percent';
  group?: string;
}

export interface SourceDef {
  id: string;
  label: string;
  description: string;
  /** Si está presente, el source solo aparece para empresas con esa integración activa. */
  requiresIntegration?: string;
  /** Si está presente, indica que la source tiene un campo de vendedor — habilita el banner "Estás viendo solo tus ventas" cuando el rol del user es vendedor. */
  sellerField?: string;
  dimensions: DimensionDef[];
  measures: MeasureDef[];
}

export interface FilterClause {
  field: string;
  op: FilterOp;
  value?: unknown;
  values?: unknown[];
}

export interface DimensionRef {
  id: string;
  granularity?: DateGranularity;
}

export interface MeasureRef {
  id: string;
  agg: MeasureAgg;
  alias?: string;
}

export interface OrderClause {
  field: string;
  dir: 'asc' | 'desc';
}

/**
 * Medida calculada: fórmula aritmética que combina otras medidas del reporte.
 * El backend NO la conoce — el frontend evalúa la expresión sobre las filas
 * agregadas y agrega la columna resultado con `axis='measure'`.
 *
 * Sintaxis: `[Label (agg)] op [Label (agg)] op número`
 *   - Operadores: + - * / ( )
 *   - Refs: `[Total Pedido (sum)]` — exact match con el label de la columna agregada
 *   - Calcs pueden referenciar otros calcs SI vienen antes en el array (orden de evaluación)
 */
export interface CalculatedMeasureDef {
  id: string;
  label: string;
  expression: string;
  format?: 'number' | 'currency' | 'percent';
}

/** Cuerpo del POST /v1/reports/query */
export interface ReportSpec {
  source: string;
  rows: DimensionRef[];
  cols?: DimensionRef[];
  values: MeasureRef[];
  filters?: FilterClause[];
  orderBy?: OrderClause[];
  limit?: number;
  /**
   * Período en días de Colombia (D-551 3.4): lo manda el constructor y la vista para pedidos, en vez de
   * filtros de fecha en UTC. `base` es la fecha que manda: entrega (por omisión) o creación.
   */
  periodo?: { desde: string; hasta: string; base?: 'entrega' | 'creacion' | 'factura' };
  /**
   * Pide los nombres de negocio en las columnas («Total de pedidos», «Mes») en vez de los de siempre
   * («Total pedido (sum)»). Las fórmulas guardadas siguen funcionando: cada columna trae `claveFormula`.
   */
  etiquetasNegocio?: boolean;
  /**
   * Medidas calculadas — evaluadas en frontend tras recibir el result.
   * Persistidas en el SavedReport para que se restauren al reabrir.
   */
  calculated?: CalculatedMeasureDef[];
  /**
   * Periodos a comparar (request Harmony Lens punto 5: "comparativos por rango").
   * Si presente, el frontend ejecuta N queries adicionales con date filters
   * sobrescritos y merge las columnas como `<measure>_<periodLabel>`.
   * Backend opcional — implementación FE first.
   */
  comparePeriods?: Array<{ label: string; from: string; to: string }>;
}

export interface ReportColumn {
  field: string;
  label: string;
  type: 'dimension' | 'measure';
  dataType: DimensionType;
  format?: 'number' | 'currency' | 'percent';
  /** El nombre de siempre de la columna (`Total pedido (sum)`): lo que escriben las fórmulas guardadas. */
  claveFormula?: string;
  /**
   * Eje al que pertenece esta columna en el ReportSpec original.
   * Permite a las vizualizaciones pivotar correctamente (row → eje Y de la tabla,
   * col → headers pivotados, measure → cells). Opcional para compat con backends
   * antiguos: si falta, las vizes caen al heurístico "última dim = col".
   */
  axis?: 'row' | 'col' | 'measure';
}

export interface ReportResult {
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  meta: {
    totalRows: number;
    truncated: boolean;
    sourceUsed: string;
    durationMs: number;
    /**
     * D-551: versión de la definición única de venta con la que se calculó la cifra
     * (`ventas-v1`). Llega solo si la empresa tiene `reportsOfficialMetrics` y la fuente
     * aplica la regla; si no, `null` o ausente (cifra calculada como siempre).
     */
    reglaVersion?: string | null;
    /**
     * D-551 5.5: cuándo calculó el backend este resultado (ISO, UTC). El front lo muestra
     * en hora de Colombia («Datos de las…»); si no llega, no se pinta nada.
     */
    calculadoAt?: string;
  };
}

/** Una definición del diccionario de métricas (`GET /v1/reports/metricas`, D-551). */
export interface MetricaDefinicion {
  id: string;
  nombre: string;
  frase: string;
  incluye: string[];
  excluye: string[];
}

/** Respuesta de `GET /v1/reports/metricas`. */
export interface DiccionarioMetricas {
  reglaVersion: string;
  metricas: MetricaDefinicion[];
}

/** Un pedido de «Datos por revisar» (`GET /v1/reports/por-revisar`, D-551 D8). */
export interface PorRevisarFila {
  /** Número del pedido (o su id si no tiene número). */
  pedido: string | number;
  /** Total guardado del pedido; null si no es un número. */
  valorGuardado: number | null;
  /** Cuánto se aparta (por ejemplo, lo pagado de más); null si el motivo no tiene diferencia. */
  diferencia: number | null;
  /** Por qué está en la lista, en palabras del backend. */
  motivo: string;
}

/** Respuesta de `GET /v1/reports/por-revisar?desde&hasta&base`. */
export interface PorRevisarRespuesta {
  periodo: { desde: string; hasta: string; base: 'entrega' | 'creacion' | 'factura' };
  reglaVersion: string;
  calculadoAt: string;
  registrosLeidos: number;
  /** Cuántos pedidos del período están por revisar (puede ser más que `lista`). */
  total: number;
  lista: PorRevisarFila[];
  /** `true` si `lista` trae solo los primeros (tope del backend). */
  truncada: boolean;
}

export interface SavedReport {
  id?: string;
  name: string;
  description?: string;
  source: string;
  spec: ReportSpec;
  viz: {
    /** Tipo principal seleccionado (la visualización activa por defecto). */
    type: VizType;
    /** Multi-selección de visualizaciones activas (bar + line + table, etc.). */
    activeTypes?: VizType[];
    options?: Record<string, unknown>;
  };
  /** Rango de fechas usado en el filtro global cuando se guardó el reporte. */
  dateFrom?: string;
  dateTo?: string;
  ownerEmail: string;
  ownerCompany: string;
  /** Si true, todos los usuarios de la empresa pueden ver el reporte. */
  isPublic?: boolean;
  /** Emails de usuarios específicos con acceso (además del owner). */
  visibleToUsers?: string[];
  /** Roles con acceso (además del owner). */
  visibleToRoles?: string[];
  createdAt?: string;
  updatedAt?: string;
  /** Solo de lectura: lo calcula el servidor para quien pregunta (los correos de los demás no salen). */
  esFavorito?: boolean;
  /** Solo de lectura: si ESTA persona fijó el reporte en su tablero (ticket 1341). */
  esFijado?: boolean;
  /** Versión de la definición de venta con la que se guardó (la pone el servidor; solo reportes de pedidos). */
  reglaVersion?: string;
}

/** Una causa de la diferencia del cuadre (`GET /v1/reports/cuadre`): total, cuántos documentos y los mayores. */
export interface CausaCuadre {
  total: number;
  cantidad: number;
  documentos: Array<Record<string, unknown>>;
  hayMas: boolean;
  nota?: string;
}

/** Lo que una fuente de facturas dice del mes (DIAN propio o World Office). */
export interface FuenteCuadre {
  id: string;
  nombre: string;
  facturado: { facturas: number; notasCredito: number; neto: number };
  diferencia: number;
  cuadra: boolean;
  explicada: boolean;
  causas: Record<string, CausaCuadre>;
  resumen: string;
  frescura: { ultimaSincronizacion: string | null; atrasada: boolean; aviso: string | null } | null;
}

/** Respuesta de `GET /v1/reports/cuadre?mes=AAAA-MM`. Sin fuentes de facturas viene `mensaje` y no hay cifras. */
export interface CuadreRespuesta {
  mes: string;
  periodo: { desde: string; hasta: string; base: string };
  reglaVersion: string;
  calculadoAt: string;
  registrosLeidos: number;
  pedidos: { leidos: number; cuentan: number; noCuentan: number };
  ventas?: number;
  ventaNeta?: number;
  tolerancia: number;
  fuentes: Array<Omit<FuenteCuadre, 'diferencia' | 'cuadra' | 'explicada' | 'causas'> & { cuadre: { ventas: number; diferencia: number; cuadra: boolean; explicada: boolean; causas: Record<string, CausaCuadre> } }>;
  mensaje: string | null;
}

/** Respuesta de `GET /v1/reports/frescura`. */
export interface FrescuraRespuesta {
  fuentes: Array<{ id: string; nombre: string; ultimaSincronizacion: string | null; atrasada: boolean; aviso: string | null }>;
  hayAtraso: boolean;
}
