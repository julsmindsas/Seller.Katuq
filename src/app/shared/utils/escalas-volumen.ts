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

export * from './escalas-porcentaje';
