import Swal from 'sweetalert2';

/**
 * Ticket 1407, punto 4: aviso (no bloqueo) cuando una escala de precio por volumen
 * no es más barata que el precio unitario. Compara sin IVA contra sin IVA (D-636:
 * manda el sin IVA). Solo lee: no cambia valores ni lo que se guarda.
 */
export interface EscalaNoMasBarata {
  desde: number;
  hasta: number | null;
  precioSinIva: number;
}

/**
 * Escalas de precio fijo cuyo precio sin IVA es igual o mayor al precio unitario sin IVA.
 * Se saltan la fila base (desde 1 o sin rango), las filas sin precio y las de porcentaje.
 * Sin precio unitario no hay con qué comparar: no devuelve nada.
 */
export function escalasNoMasBaratasQueBase(filas: any[], precioBaseSinIva: any): EscalaNoMasBarata[] {
  const base = parseFloat(precioBaseSinIva);
  if (!Array.isArray(filas) || !(base > 0)) return [];
  const centavos = (n: number) => Math.round(n * 100);
  return filas
    .filter((f) => f && f.modo !== 'porcentaje' && Number(f.numeroUnidadesInicial) > 1)
    .map((f) => ({
      desde: Number(f.numeroUnidadesInicial),
      hasta: Number(f.numeroUnidadesLimite) > 0 ? Number(f.numeroUnidadesLimite) : null,
      precioSinIva: parseFloat(f.valorUnitarioPorVolumenSinIVA),
    }))
    .filter((e) => e.precioSinIva > 0 && centavos(e.precioSinIva) >= centavos(base));
}

/**
 * Pregunta si se guarda igual cuando hay escalas no más baratas que el precio unitario.
 * Devuelve true si no hay nada que avisar o si la persona elige guardar de todas formas.
 */
export async function confirmarEscalasNoMasBaratas(filas: any[], precioBaseSinIva: any): Promise<boolean> {
  const escalas = escalasNoMasBaratasQueBase(filas, precioBaseSinIva);
  if (!escalas.length) return true;
  const pesos = (n: number) => `$${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })}`;
  const items = escalas
    .map((e) => {
      const rango = e.hasta ? `De ${e.desde} a ${e.hasta} unidades` : `Desde ${e.desde} unidades`;
      return `<li>${rango}: <strong>${pesos(e.precioSinIva)}</strong></li>`;
    })
    .join('');
  const r = await Swal.fire({
    icon: 'warning',
    title: 'Hay precios por volumen que no son más baratos',
    html:
      `<p>El precio unitario es <strong>${pesos(parseFloat(precioBaseSinIva))}</strong> sin IVA, ` +
      `y estas escalas quedaron iguales o por encima:</p>` +
      `<ul style="text-align:left;margin:0;padding-left:18px">${items}</ul>` +
      `<p style="margin-top:10px">Quien compre por volumen pagaría lo mismo o más. ¿Quieres guardar de todas formas?</p>`,
    showCancelButton: true,
    confirmButtonText: 'Guardar de todas formas',
    cancelButtonText: 'Revisar los precios',
    confirmButtonColor: '#5F3FE0',
    reverseButtons: true,
  });
  return !!r.isConfirmed;
}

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
