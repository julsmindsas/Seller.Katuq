/**
 * Carga de metas por Excel (ronda 2 de 1343). Aquí solo se lee la hoja y se arma la plantilla; TODA la revisión
 * (mes, tipo, nombre, monto, repetidos, correos del equipo) la hace el servidor y devuelve el error de cada fila.
 */
export interface FilaMetaExcel {
  mes: string;
  tipo: string;
  nombre: string;
  meta: string | number;
}

export interface FilaRevisada {
  fila: number;
  mes: string;
  tipo: string;
  nombre: string;
  meta: number | null;
  ok: boolean;
  errores: string[];
}

export interface ImportacionMetas {
  filas: FilaRevisada[];
  aceptadas: number;
  conError: number;
  meses: string[];
  guardado: boolean;
  code?: string;
  error?: string;
}

export const ENCABEZADOS_METAS = ['Mes', 'Tipo', 'Nombre', 'Meta'] as const;

/** Filas de ejemplo de la plantilla descargable. */
export const EJEMPLO_METAS: Array<Array<string | number>> = [
  ['2027-01', 'Total', '', 50000000],
  ['2027-01', 'Vendedor', 'ana@empresa.co', 20000000],
  ['2027-01', 'Canal', 'Web', 15000000],
  ['2027-01', 'Sede', 'BOD-001', 12000000],
  ['2027-01', 'Categoría', 'Flores', 9000000],
];

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const COLUMNAS: Record<string, keyof FilaMetaExcel> = { mes: 'mes', tipo: 'tipo', nombre: 'nombre', meta: 'meta' };

/**
 * Convierte la hoja (matriz de celdas) en filas para el servidor. Busca los encabezados Mes, Tipo, Nombre y Meta en la
 * primera fila, en cualquier orden y con cualquier mayúscula. Ignora las filas totalmente vacías. Un mes que Excel
 * convirtió en fecha («2027-01-01») se deja como texto AAAA-MM.
 */
export function filasDeHoja(matriz: unknown[][]): { filas: FilaMetaExcel[]; error: string | null } {
  if (!Array.isArray(matriz) || !matriz.length) return { filas: [], error: 'El archivo está vacío.' };
  const cab = (matriz[0] || []).map((c) => sinTildes(String(c ?? '')));
  const idx: Partial<Record<keyof FilaMetaExcel, number>> = {};
  cab.forEach((c, i) => { const k = COLUMNAS[c]; if (k && idx[k] === undefined) idx[k] = i; });
  const faltan = (['mes', 'tipo', 'meta'] as const).filter((k) => idx[k] === undefined);
  if (faltan.length) return { filas: [], error: `Faltan las columnas: ${faltan.map((k) => k.charAt(0).toUpperCase() + k.slice(1)).join(', ')}. Descarga la plantilla.` };
  const filas: FilaMetaExcel[] = [];
  for (const f of matriz.slice(1)) {
    const celda = (k: keyof FilaMetaExcel) => (idx[k] === undefined ? '' : (f || [])[idx[k] as number]);
    const crudo = { mes: celda('mes'), tipo: celda('tipo'), nombre: celda('nombre'), meta: celda('meta') };
    if (Object.values(crudo).every((v) => v === undefined || v === null || String(v).trim() === '')) continue;
    filas.push({
      mes: mesComoTexto(crudo.mes),
      tipo: String(crudo.tipo ?? '').trim(),
      nombre: String(crudo.nombre ?? '').trim(),
      meta: typeof crudo.meta === 'number' ? crudo.meta : String(crudo.meta ?? '').trim(),
    });
  }
  return filas.length ? { filas, error: null } : { filas, error: 'El archivo no trae metas debajo de los encabezados.' };
}

function mesComoTexto(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}`;
  const t = String(v ?? '').trim();
  const m = /^(\d{4})-(\d{2})-\d{2}/.exec(t);
  return m ? `${m[1]}-${m[2]}` : t;
}

/** Texto corto del resultado de la vista previa («4 filas listas, 6 con error»). */
export function resumenDeImportacion(r: Pick<ImportacionMetas, 'aceptadas' | 'conError'>): string {
  const listas = `${r.aceptadas} ${r.aceptadas === 1 ? 'fila lista' : 'filas listas'}`;
  const errores = r.conError ? `, ${r.conError} con error` : '';
  return `${listas}${errores}.`;
}
