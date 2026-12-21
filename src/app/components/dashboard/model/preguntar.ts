import { ReportColumn, ReportResult, ReportSpec } from './report-spec.interfaces';
import { FilaRentabilidad, RentabilidadRespuesta } from './rentabilidad';

/**
 * «Pregúntale a Opttia» (ticket 1341). Opttia solo traduce la pregunta en consultas que el servidor ya validó;
 * las cifras salen del motor oficial, por el mismo camino y con los mismos permisos que cualquier reporte.
 */
export interface InterpretacionConsulta { id: string; tipo: 'consulta'; titulo: string; spec: ReportSpec }
export interface InterpretacionRentabilidad {
  id: string; tipo: 'rentabilidad'; titulo: string;
  rentabilidad: { agrupar: 'producto' | 'canal' | 'vendedor' | 'cliente'; orden: string; desde: string; hasta: string; filtro?: string };
}
export type Interpretacion = InterpretacionConsulta | InterpretacionRentabilidad;
export interface RespuestaPreguntar { interpretaciones: Interpretacion[]; aclaracion: string }

export const MAX_PREGUNTA = 400;

/** Revisa la pregunta antes de enviarla: devuelve el texto limpio o el motivo por el que no sirve. */
export function revisarPregunta(texto: string | null | undefined): { ok: boolean; texto: string; motivo: string } {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  if (t.length < 3) return { ok: false, texto: '', motivo: 'Escribe tu pregunta con unas palabras más.' }; // i18n-ignorar: texto nuevo, sin traducir
  if (t.length > MAX_PREGUNTA) return { ok: false, texto: '', motivo: `La pregunta puede tener hasta ${MAX_PREGUNTA} letras.` }; // i18n-ignorar: texto nuevo, sin traducir
  return { ok: true, texto: t, motivo: '' };
}

/** Ejemplos que se muestran bajo la caja; los de rentabilidad solo para quien puede ver márgenes. */
export function ejemplosDePregunta(puedeVerMargen: boolean): string[] {
  const base = ['¿Cuánto vendí el mes pasado por canal?', '¿Qué productos vendí más esta semana?', '¿Cómo van mis ventas por vendedor este mes?']; // i18n-ignorar: texto nuevo, sin traducir
  return puedeVerMargen ? [...base, '¿Qué canal me deja más utilidad?'] : base; // i18n-ignorar: texto nuevo, sin traducir
}

/** Convierte la rentabilidad en un resultado como el del motor para reutilizar la misma tabla y los mismos gráficos. */
export function rentabilidadAResultado(r: RentabilidadRespuesta): ReportResult {
  const columnas: ReportColumn[] = [
    { field: 'nombre', label: 'Nombre', type: 'dimension', dataType: 'string' },
    { field: 'ventaNeta', label: 'Venta neta', type: 'measure', dataType: 'number', format: 'currency' },
    { field: 'costo', label: 'Costo', type: 'measure', dataType: 'number', format: 'currency' },
    { field: 'utilidad', label: 'Utilidad bruta', type: 'measure', dataType: 'number', format: 'currency' },
    { field: 'margenPct', label: 'Margen (%)', type: 'measure', dataType: 'number', format: 'number' },
  ];
  const rows = (r.filas || []).map((f: FilaRentabilidad) => ({ nombre: f.nombre, ventaNeta: f.ventaNeta, costo: f.costo, utilidad: f.utilidad, margenPct: f.margenPct ?? 0 }));
  return { columns: columnas, rows, meta: { totalRows: rows.length, truncated: !!r.hayMas, sourceUsed: 'orders', durationMs: 0 } } as unknown as ReportResult;
}

/** Cuántos reportes puede fijar cada persona en el tablero (el mismo tope del servidor). */
export const MAX_FIJADOS = 6;
