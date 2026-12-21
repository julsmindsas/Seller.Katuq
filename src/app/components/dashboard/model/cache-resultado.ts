/**
 * Último resultado de cada reporte (ticket 1348, punto 7). Es la caché del NAVEGADOR de quien consulta,
 * no una capa nueva del servidor (D-551: sin caché extra): guarda el resultado de una consulta en
 * `sessionStorage` por unos minutos, con la hora en que se calculó, para abrirlo al instante.
 * «Actualizar» (o cualquier cambio en la consulta) vuelve a calcular. Funciones y clase PURAS: el
 * almacenamiento se inyecta, así se prueba sin navegador.
 */
export interface AlmacenSimple {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export const VIDA_CACHE_MS = 10 * 60 * 1000;
/** Más de esto no se guarda: un resultado enorme llenaría el almacenamiento del navegador. */
export const MAX_BYTES_CACHE = 1_500_000;
const PREFIJO = 'rep-cache:';

/** Texto estable de una consulta: las mismas claves en el mismo orden dan el mismo texto. */
export function textoEstable(valor: unknown): string {
  if (valor === undefined) return 'null';
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor) ?? 'null';
  if (Array.isArray(valor)) return `[${valor.map(textoEstable).join(',')}]`;
  const obj = valor as Record<string, unknown>;
  return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${textoEstable(obj[k])}`).join(',')}}`;
}

/** Huella corta (FNV-1a de 32 bits) de la consulta y de quien la hace. */
export function claveDeConsulta(spec: unknown, quien: string): string {
  const texto = `${quien}|${textoEstable(spec)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${PREFIJO}${h.toString(16)}:${texto.length}`;
}

export interface EntradaCache<T> { guardadoMs: number; resultado: T }

export class CacheResultados {
  constructor(private almacen: AlmacenSimple | null, private vidaMs: number = VIDA_CACHE_MS) {}

  leer<T>(clave: string, ahoraMs: number = Date.now()): EntradaCache<T> | null {
    if (!this.almacen) return null;
    try {
      const crudo = this.almacen.getItem(clave);
      if (!crudo) return null;
      const e = JSON.parse(crudo) as EntradaCache<T>;
      if (!e || typeof e.guardadoMs !== 'number' || e.resultado == null) return null;
      if (ahoraMs - e.guardadoMs > this.vidaMs || e.guardadoMs > ahoraMs + 60_000) { this.almacen.removeItem(clave); return null; }
      return e;
    } catch { return null; }
  }

  guardar<T>(clave: string, resultado: T, ahoraMs: number = Date.now()): boolean {
    if (!this.almacen || resultado == null) return false;
    try {
      const texto = JSON.stringify({ guardadoMs: ahoraMs, resultado });
      if (texto.length > MAX_BYTES_CACHE) return false;
      this.almacen.setItem(clave, texto);
      return true;
    } catch { return false; /* almacenamiento lleno o bloqueado: se sigue sin caché */ }
  }

  olvidar(clave: string): void { try { this.almacen?.removeItem(clave); } catch { /* nada */ } }
}
