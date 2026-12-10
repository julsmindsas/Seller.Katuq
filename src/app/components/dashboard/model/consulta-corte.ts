/**
 * D-551 6.8 parcial (ticket 1348, design D4): lectura del corte por tiempo de una consulta de reportes.
 *
 * Cuando una consulta pasa el tope de 30 s, `POST /v1/reports/query` responde 408 con
 * `{ code: 'CONSULTA_MUY_GRANDE', mensaje, sugerencias }` (`services/reports/consultaControl.js` del backend).
 * Esta función pura convierte ese error HTTP en lo que la pantalla muestra; cualquier otro error devuelve
 * `null` y sigue por el camino de siempre. Solo presentación: no toca cifras ni la consulta.
 */
export interface CorteConsulta {
  /** Texto del backend, o `null` si no vino (la pantalla usa entonces el suyo traducido). */
  mensaje: string | null;
  /** Por dónde acotarla (período, filtro, menos columnas). Solo textos, máximo 5. */
  sugerencias: string[];
}

export function leerCorteConsulta(err: any): CorteConsulta | null {
  if (!err || err.status !== 408) return null;
  const cuerpo = err.error && typeof err.error === 'object' ? err.error : {};
  if (cuerpo.code && cuerpo.code !== 'CONSULTA_MUY_GRANDE') return null;
  const texto = typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje.trim() : '';
  const sugerencias = Array.isArray(cuerpo.sugerencias)
    ? cuerpo.sugerencias
        .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s: string) => s.trim())
        .slice(0, 5)
    : [];
  return { mensaje: texto || null, sugerencias };
}

/** Segundos enteros transcurridos desde `inicioMs` (nunca negativos). */
export function segundosDesde(inicioMs: number, ahoraMs: number): number {
  return Math.max(0, Math.floor((ahoraMs - inicioMs) / 1000));
}
