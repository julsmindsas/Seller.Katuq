/**
 * Fila de las descargas automáticas del chat (fotos, audios, videos y PDF que se traen solos al quedar a la vista).
 *
 * El servidor atiende pocas descargas de archivos a la vez por empresa (si se pasa, responde 503 MEDIA_OCUPADO) y
 * ese cupo lo comparten todos los asesores. Por eso cada pestaña trae sola de a una; lo que el asesor pide con un
 * clic (Reproducir, Abrir, Descargar) no pasa por aquí y sale enseguida. Sin Angular, para probarla sola.
 */
export class FilaDescargas {
  private readonly espera: { clave: string; iniciar: () => void }[] = [];
  private readonly activas = new Set<string>();

  constructor(private readonly maximo = 1) {}

  /** Pone una descarga en la fila (si ya está en la fila o en curso, no la repite) y arranca si hay cupo. */
  encolar(clave: string, iniciar: () => void): void {
    if (this.activas.has(clave) || this.espera.some((t) => t.clave === clave)) return;
    this.espera.push({ clave, iniciar });
    this.siguiente();
  }

  /** La saca de la fila si todavía no arrancó (el asesor la pidió con un clic). `true` si estaba esperando. */
  sacar(clave: string): boolean {
    const i = this.espera.findIndex((t) => t.clave === clave);
    if (i < 0) return false;
    this.espera.splice(i, 1);
    return true;
  }

  /** Terminó (bien, mal o se cortó): suelta su lugar y arranca la siguiente. */
  terminar(clave: string): void {
    if (!this.activas.delete(clave)) return;
    this.siguiente();
  }

  /** Al cambiar de chat: se olvidan las pendientes y las que iban en curso (quien llama corta las peticiones). */
  vaciar(): void {
    this.espera.length = 0;
    this.activas.clear();
  }

  enCurso(clave: string): boolean {
    return this.activas.has(clave);
  }

  get pendientes(): number {
    return this.espera.length;
  }

  get ocupadas(): number {
    return this.activas.size;
  }

  private siguiente(): void {
    while (this.activas.size < this.maximo && this.espera.length) {
      const t = this.espera.shift()!;
      this.activas.add(t.clave);
      try {
        t.iniciar();
      } catch {
        this.activas.delete(t.clave);
      }
    }
  }
}

/** Código con que el servidor dice que no tiene cupo para bajar más archivos en este momento. */
export const CODIGO_MEDIA_OCUPADO = "MEDIA_OCUPADO";

/** Reintentos de una descarga automática que encontró el servidor ocupado. */
export const MAX_REINTENTOS_OCUPADO = 3;

/** Espera antes del reintento `n` (1, 2, 3…): 2 s, 4 s, 8 s, con un poco de azar para no chocar con otra pestaña. */
export function esperaReintento(n: number, azar: number = Math.random()): number {
  const base = 2000 * Math.pow(2, Math.max(0, n - 1));
  return Math.round(base + base * 0.25 * Math.min(Math.max(azar, 0), 1));
}

/** ¿Es el 503 de cupo lleno? Si el cuerpo no se pudo leer, un 503 se trata igual (es pasajero). */
export function esRespuestaOcupado(status: number, codigo: string | null | undefined): boolean {
  return status === 503 && (codigo == null || codigo === CODIGO_MEDIA_OCUPADO);
}
