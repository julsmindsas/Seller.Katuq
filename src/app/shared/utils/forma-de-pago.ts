/**
 * Ticket 1735 (ALMARA FELICIDAD): cuál forma de pago eligió la persona en un formulario.
 *
 * El campo `id` de una forma de pago es un código que el comercio escribe a mano al crearla.
 * Se repite (ALMARA: 100 = «CXC MARKETPLACE» y «Ajuste al peso»; 2 = «Nequi», «Daviplata» y
 * «Efectivo») o viene vacío (las que se crean en el registro). Los formularios de pago
 * identificaban la opción por ese código y tomaban la primera que lo tuviera: un «Ajuste al
 * peso» quedaba guardado como «CXC MARKETPLACE» y un pago en efectivo como «Nequi».
 *
 * La opción se identifica por `cd`, el id del documento, que es único (misma regla del
 * ticket 1223 en el checkout). El código queda solo de respaldo y nunca decide entre dos.
 */

const texto = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** Valor único de la opción en el selector. */
export function claveFormaPago(forma: any): string {
  const cd = texto(forma?.cd ?? forma?._id);
  if (cd) return cd;
  // Sin id de documento (no debería pasar con `/v1/pagos/all`): el nombre distingue mejor que el código.
  return `nombre:${texto(forma?.nombre)}`;
}

/**
 * La forma de pago que corresponde a lo elegido en el selector.
 * Respaldo para valores viejos: un código solo sirve si lo tiene UNA sola forma.
 */
export function buscarFormaPago(formas: any, elegido: unknown): any | null {
  const lista: any[] = Array.isArray(formas) ? formas.filter(Boolean) : [];
  const clave = texto(elegido);
  if (!clave) return null;
  const porClave = lista.find((f) => claveFormaPago(f) === clave);
  if (porClave) return porClave;
  const porCodigo = lista.filter((f) => texto(f?.id) !== '' && texto(f?.id) === clave);
  return porCodigo.length === 1 ? porCodigo[0] : null;
}

/** Nombre con el que se guarda el pago. Si no se reconoce lo elegido, se deja tal cual venía. */
export function nombreFormaPago(formas: any, elegido: unknown): string {
  const forma = buscarFormaPago(formas, elegido);
  return texto(forma?.nombre || elegido);
}

/**
 * Ticket 1705: la forma de pago que sugiere el banco o medio que leyó el comprobante («Nequi», «Bancolombia»…).
 * Solo si UNA sola forma del comercio coincide con el nombre (igual o contenido, sin tildes ni mayúsculas). Con dos
 * coincidencias o ninguna devuelve '' y la persona escoge: nunca se adivina entre dos cuentas.
 */
export function sugerirFormaPago(formas: any, banco: unknown): string {
  const norm = (v: unknown) => texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const leido = norm(banco);
  if (leido.length < 4) return '';
  const lista: any[] = Array.isArray(formas) ? formas.filter(Boolean) : [];
  const coinciden = lista.filter((f) => {
    const n = norm(f?.nombre);
    return n.length >= 4 && (n === leido || n.includes(leido) || leido.includes(n));
  });
  return coinciden.length === 1 ? claveFormaPago(coinciden[0]) : '';
}
