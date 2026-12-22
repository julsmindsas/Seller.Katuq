/**
 * Ticket 1407: cuentas de las escalas de precio por volumen en «% de descuento». Sin dependencias (ni Angular ni SweetAlert):
 * lo usan los servicios de cálculo. Espejo exacto de `functions/utils/preciosVolumen.js` del servidor.
 */

// ── Ticket 1407: escalas en «% de descuento sobre el precio base» ───────────────────────────────
// Mismas reglas que `utils/preciosVolumen.js` del servidor (manda el sin IVA; sin IVA a 2 decimales; el IVA del producto).
// Aquí solo se MUESTRA lo que el servidor va a cobrar: al guardar, el servidor recalcula con su propia función.

export type ModoEscala = 'fijo' | 'porcentaje';

const redondear2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** `precioUnitarioIva` es un texto porcentaje: acepta "19", "19,5" y 19. */
export function tarifaIva(valor: any): number {
  const n = Number(String(valor ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Base sin IVA del producto; si está vacío se deriva del con IVA (D-219). */
export function baseSinIva(precio: { precioUnitarioSinIva?: any; precioUnitarioConIva?: any; precioUnitarioIva?: any }): number {
  const sin = Number(precio?.precioUnitarioSinIva) || 0;
  if (sin > 0) return sin;
  const con = Number(precio?.precioUnitarioConIva) || 0;
  return con > 0 ? redondear2(con / (1 + tarifaIva(precio?.precioUnitarioIva) / 100)) : 0;
}

/** Valores de una escala en % (sin IVA, monto de IVA, con IVA). null si el porcentaje o la base no sirven. */
export function valoresEscalaPorcentaje(base: number, tarifa: number, pct: any): { sinIva: number; iva: number; conIva: number } | null {
  const p = Number(pct);
  if (!(base > 0) || !Number.isFinite(p) || p < 0 || p > 100) return null;
  const sinIva = redondear2((base * (100 - p)) / 100);
  const iva = redondear2((sinIva * tarifa) / 100);
  return { sinIva, iva, conIva: redondear2(sinIva + iva) };
}

/**
 * Porcentaje que reproduce un precio fijo sin IVA (a 2 decimales) y si lo reproduce al centavo.
 * Sirve para pasar una escala de «precio fijo» a «%» sin que cambie lo que se cobra: si no es exacto, se avisa.
 */
export function porcentajeDesdeFijo(base: number, fijoSinIva: number, tarifa: number): { pct: number; exacto: boolean } | null {
  if (!(base > 0) || !(fijoSinIva > 0)) return null;
  const pct = redondear2((1 - fijoSinIva / base) * 100);
  const v = valoresEscalaPorcentaje(base, tarifa, pct);
  if (!v || pct < 0) return null;
  return { pct, exacto: Math.round(v.sinIva * 100) === Math.round(fijoSinIva * 100) };
}

/** Escribe los valores de una fila en % (sin disparar los cálculos del precio fijo). */
function aplicarValoresPorcentaje(fila: any, base: number, tarifa: number): boolean {
  const v = valoresEscalaPorcentaje(base, tarifa, fila.get('descuentoVolumenPct')?.value);
  if (!v) return false;
  const o = { emitEvent: false };
  fila.get('valorIVAPorVolumen')?.setValue(tarifa, o);
  fila.get('valorUnitarioPorVolumenSinIVA')?.setValue(v.sinIva, o);
  fila.get('valorUnitarioPorVolumenIva')?.setValue(v.iva, o);
  fila.get('valorUnitarioPorVolumenConIVA')?.setValue(v.conIva, o);
  return true;
}

/**
 * Agrega a una fila de escala el modo («Precio fijo» / «% de descuento») y el porcentaje, y los mantiene al día:
 * al escribir el porcentaje se calcula el precio con la base del producto. `base()` se lee cada vez (el producto puede cambiar).
 */
export function enlazarModoEscala(fila: any, fb: any, base: () => { sinIva: number; tarifa: number }): void {
  fila.addControl('modo', fb.control('fijo'));
  fila.addControl('descuentoVolumenPct', fb.control(null));
  const recalcular = () => {
    if (fila.get('modo')?.value !== 'porcentaje') return;
    const b = base();
    aplicarValoresPorcentaje(fila, b.sinIva, b.tarifa);
  };
  fila.get('descuentoVolumenPct').valueChanges.subscribe(recalcular);
  fila.get('modo').valueChanges.subscribe(recalcular);
  (fila as any).__recalcularPorcentaje = recalcular;
}

/**
 * Cambia el modo de una fila. De «fijo» a «%» conserva el precio: calcula el porcentaje que lo reproduce y devuelve
 * si fue exacto al centavo (si no, quien llama avisa). De «%» a «fijo» el precio queda como está.
 */
export function cambiarModoEscala(fila: any, modo: ModoEscala, base: { sinIva: number; tarifa: number }): { exacto: boolean } {
  if (modo === 'porcentaje') {
    const actual = Number(fila.get('valorUnitarioPorVolumenSinIVA')?.value) || 0;
    const conv = porcentajeDesdeFijo(base.sinIva, actual, base.tarifa);
    fila.get('modo').setValue('porcentaje', { emitEvent: false });
    fila.get('descuentoVolumenPct').setValue(conv ? conv.pct : 0, { emitEvent: false });
    aplicarValoresPorcentaje(fila, base.sinIva, base.tarifa);
    return { exacto: conv ? conv.exacto : false };
  }
  fila.get('modo').setValue('fijo', { emitEvent: false });
  fila.get('descuentoVolumenPct').setValue(null, { emitEvent: false });
  return { exacto: true };
}

/** Recalcula todas las filas en % de una lista (por ejemplo, cuando cambia el precio base del producto en pantalla). */
export function recalcularFilasPorcentaje(filas: any[]): void {
  for (const f of filas || []) (f as any).__recalcularPorcentaje?.();
}

/** Quita lo que sobra al guardar: una escala fija no lleva porcentaje. */
export function limpiarEscalasParaGuardar<T extends { modo?: any; descuentoVolumenPct?: any }>(escalas: T[]): T[] {
  return (escalas || []).map((e) => {
    if (!e || e.modo === 'porcentaje') return e;
    const { descuentoVolumenPct, ...resto } = e as any;
    return resto as T;
  });
}

/**
 * UNA sola función del Seller para las escalas en %: devuelve las escalas del producto con las de % ya calculadas
 * desde el precio base de la misma foto (espejo exacto de `utils/preciosVolumen.js` del servidor). Las fijas
 * vuelven tal cual (mismo objeto). Cada pantalla que lee `preciosVolumen` lo lee por aquí, así ninguna usa
 * una copia guardada vieja. No muta nada.
 */
/** Tope que se usa en pantalla para una escala «o más» (límite 0 guardado). */
export const SIN_TOPE_ESCALA = 999999999;

export function escalasVivas(precio: any): any[] {
  const lista = precio?.preciosVolumen;
  if (!Array.isArray(lista)) return [];
  if (!lista.some((e: any) => e && e.modo === 'porcentaje')) return lista;
  const base = baseSinIva(precio);
  const tarifa = tarifaIva(precio?.precioUnitarioIva);
  return lista.map((e: any) => {
    if (!e || e.modo !== 'porcentaje') return e;
    const v = valoresEscalaPorcentaje(base, tarifa, e.descuentoVolumenPct);
    if (!v) return e;
    return {
      ...e,
      // límite 0 = «o más»: las pantallas que comparan `cantidad <= límite` lo leen como sin tope
      numeroUnidadesLimite: Number(e.numeroUnidadesLimite) > 0 ? e.numeroUnidadesLimite : SIN_TOPE_ESCALA,
      valorUnitarioPorVolumenSinIVA: v.sinIva,
      valorIVAPorVolumen: tarifa,
      valorUnitarioPorVolumenIva: v.iva,
      valorUnitarioPorVolumenConIVA: v.conIva,
    };
  });
}
