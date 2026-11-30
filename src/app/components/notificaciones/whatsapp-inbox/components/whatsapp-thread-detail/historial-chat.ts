/**
 * Historial del chat de WhatsApp: «Ver mensajes anteriores» y el refresco que no los pierde. Funciones puras,
 * sin Angular (se prueban solas).
 *
 * El servidor devuelve los mensajes de 50 en 50, del más reciente hacia atrás. El cursor es (hora, id) del
 * mensaje más viejo que ya se ve: varios mensajes del historial del celular comparten el segundo y, con solo la
 * hora, se saltaban los empatados.
 */

/** Lo mínimo de un mensaje que usan estas funciones. */
export interface MensajeConHora {
  id: string;
  sentAt: string;
}

function msDe(m: MensajeConHora): number {
  const t = new Date(m.sentAt).getTime();
  return Number.isNaN(t) ? Number.NaN : t;
}

/**
 * Cursor del servidor: el mensaje más viejo (hora y, entre los de la misma hora, el id menor, que es el orden del
 * servidor). null si no hay ninguno con hora válida.
 */
export function cursorAnteriores(mensajes: readonly MensajeConHora[]): { sentAt: string; id: string } | null {
  let mejor: MensajeConHora | null = null;
  let mejorMs = Number.POSITIVE_INFINITY;
  for (const m of mensajes) {
    const ms = msDe(m);
    if (Number.isNaN(ms)) continue;
    if (ms < mejorMs || (ms === mejorMs && mejor !== null && String(m.id) < String(mejor.id))) {
      mejor = m;
      mejorMs = ms;
    }
  }
  return mejor ? { sentAt: new Date(mejorMs).toISOString(), id: String(mejor.id) } : null;
}

/** Pone arriba los anteriores que no estaban (por id). Devuelve la lista nueva y cuántos entraron. */
export function agregarAnteriores<T extends MensajeConHora>(actuales: readonly T[], anteriores: readonly T[]): { lista: T[]; nuevos: number } {
  const vistos = new Set(actuales.map((m) => m.id));
  const viejos = anteriores.filter((m) => !vistos.has(m.id));
  return { lista: viejos.length ? [...viejos, ...actuales] : actuales.slice(), nuevos: viejos.length };
}

/**
 * Refresco con anteriores ya traídos: la página más reciente reemplaza lo suyo y se conservan los que quedaron
 * fuera de ella (de la hora de su primer mensaje o antes). Sin anteriores traídos, la página tal cual.
 */
export function unirConAnteriores<T extends MensajeConHora>(actuales: readonly T[], recientes: readonly T[], conAnteriores: boolean): T[] {
  if (!conAnteriores || recientes.length === 0) return recientes.slice();
  const primero = msDe(recientes[0]);
  const ids = new Set(recientes.map((m) => m.id));
  const viejos = actuales.filter((m) => !ids.has(m.id) && !(msDe(m) > primero));
  return [...viejos, ...recientes];
}
