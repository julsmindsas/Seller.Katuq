/**
 * Pedido con precio corregido (tickets 1355 y 1356).
 *
 * Al corregir el precio o cambiar el tipo de precio de un pedido, el servidor deja la marca
 * `pricingAgreement` en el pedido y, en cada línea, el precio pactado sin IVA
 * (`precioSinIvaResuelto`) y su tarifa (`tarifaEfectiva`). Los datos anteriores de la línea
 * (precio manual viejo, precio de catálogo, lista del cliente) se conservan como historia.
 *
 * Las pantallas e impresiones del Seller resuelven el precio de una línea con la jerarquía
 * manual → lista del cliente → promoción → volumen → base. Para que muestren lo pactado sin
 * repetir esa jerarquía en cada lector, aquí se entrega una COPIA de la línea donde el precio
 * pactado ocupa el lugar del precio manual, que es la primera prioridad de todos los lectores.
 *
 * Nunca se modifica el pedido recibido: el Seller lo devuelve entero al servidor al editar, y un
 * carrito distinto al guardado bloquea la edición.
 */

const esNumero = (v: any): boolean => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** El pedido tiene el precio corregido por el servidor. */
export function tienePrecioCorregido(pedido: any): boolean {
  return !!pedido && typeof pedido === "object" && !!pedido.pricingAgreement
    && Array.isArray(pedido.pricingAgreement.lines);
}

const lineaTienePacto = (item: any): boolean =>
  !!item && typeof item === "object" && esNumero(item.precioSinIvaResuelto) && esNumero(item.tarifaEfectiva);

const copiasDeLinea = new WeakMap<object, { precio: number; tarifa: number; copia: any }>();

function copiaPactada(item: any): any {
  const previa = copiasDeLinea.get(item);
  if (previa && previa.precio === item.precioSinIvaResuelto && previa.tarifa === item.tarifaEfectiva) {
    return previa.copia;
  }
  const producto = item.producto || {};
  const copia = {
    ...item,
    _precioManualOverride: item.precioSinIvaResuelto,
    _ivaManualOverride: item.tarifaEfectiva,
    producto: {
      ...producto,
      // Sin estas dos marcas los lectores saltarían al precio de promoción o de lista.
      procesoComercial: { ...(producto.procesoComercial || {}), permitePrecioManual: true },
      _precioAplicadoPorCategoria: false,
    },
  };
  copiasDeLinea.set(item, { precio: item.precioSinIvaResuelto, tarifa: item.tarifaEfectiva, copia });
  return copia;
}

/**
 * Línea tal como debe leerse su precio. Si el pedido no tiene precio corregido, o la línea no
 * pertenece a ese pedido, devuelve la misma línea sin tocar.
 */
export function lineaConPrecioPactado<T = any>(pedido: any, item: T): T {
  if (!tienePrecioCorregido(pedido) || !lineaTienePacto(item)) return item;
  if (!Array.isArray(pedido.carrito) || !pedido.carrito.includes(item)) return item;
  return copiaPactada(item);
}

const copiasDePedido = new WeakMap<object, { carrito: any[]; copia: any }>();

/**
 * Pedido para LEER precios (totales, IVA, PDF, comanda, orden de venta). Sin precio corregido
 * devuelve el mismo pedido. Con precio corregido devuelve una copia cuyas líneas llevan el
 * precio pactado; lo que un lector escriba en esa copia no llega al pedido original.
 */
export function pedidoConPrecioPactado<T = any>(pedido: T): T {
  const p: any = pedido;
  if (!tienePrecioCorregido(p) || !Array.isArray(p.carrito)) return pedido;
  const previa = copiasDePedido.get(p);
  const carrito = p.carrito.map((item: any) => (lineaTienePacto(item) ? copiaPactada(item) : item));
  if (previa && previa.carrito.length === carrito.length && previa.carrito.every((l, i) => l === carrito[i])) {
    return Object.assign(previa.copia, p, { carrito: previa.carrito });
  }
  const copia = { ...p, carrito };
  copiasDePedido.set(p, { carrito, copia });
  return copia;
}
