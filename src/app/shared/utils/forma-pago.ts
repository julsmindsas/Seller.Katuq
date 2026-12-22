/** Formas de pago (ticket 1760): reglas que comparten la lista y el formulario. */

/** Ticket 1215: misma regla del servidor (utils/siteFormasPago.js) para conceptos internos. */
export function esConceptoInterno(forma: any): boolean {
  const norm = (v: any) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const re = /\b(ajuste|cxc|cuentas? por cobrar|cartera|marketplace|anticipo|nota credito|cruce de cuentas|uso interno)\b/;
  return re.test(norm(forma && forma.nombre));
}

/** Dónde se ofrece. Una forma de antes, sin la marca, conserva lo que ya hacía; un catálogo sin marca sigue a la tienda web. */
export function canalesDeForma(forma: any): { web: boolean; link: boolean; catalogo: boolean } {
  const f = forma || {};
  const web = f.disponibleWeb === undefined ? !esConceptoInterno(f) : f.disponibleWeb === true;
  return {
    web,
    link: f.disponibleCatalogoLink === undefined ? web : f.disponibleCatalogoLink === true,
    catalogo: f.disponibleCatalogoWeb === undefined ? web : f.disponibleCatalogoWeb === true,
  };
}

/** Clasificaciones que existen en los datos. El valor guardado no cambia; solo el texto que se lee. */
export const CLASIFICACIONES: { valor: string; texto: string }[] = [
  { valor: 'Online', texto: 'Online' },
  { valor: 'Online (Tarjeta de crédito, débito, PSE, Billeteras digitales)', texto: 'Online (tarjeta de crédito, débito, PSE, billeteras digitales)' },
  { valor: 'Offline (Efectivo, Datafono, consignación, Transferencia, App, QR)', texto: 'Offline (efectivo, datafono, consignación, transferencia, App, QR)' },
  { valor: 'Hybrid (Efectivo + Digital)', texto: 'Mixto (efectivo + digital)' },
  { valor: 'Billeteras Virtuales', texto: 'Billeteras virtuales' },
  { valor: 'Criptomonedas', texto: 'Criptomonedas' },
  { valor: 'Pago a Credito', texto: 'Pago a crédito' },
  { valor: 'Envío de dinero a Colombia desde cualquier lugar del mundo', texto: 'Envío de dinero a Colombia desde cualquier lugar del mundo' },
];

export function textoClasificacion(valor: any): string {
  const v = String(valor || '');
  return CLASIFICACIONES.find((c) => c.valor === v)?.texto || v;
}

/** Lo que pasó con las páginas al guardar un medio (lo responde el servidor). */
export interface PaginaDeForma { id: string; nombre: string; estado: 'actualizada' | 'encendida' | 'apagada' | 'falta' | 'unica' | 'llena'; }

/** Frase para la persona según lo que pasó en sus páginas. Vacía si no hay nada que contar. */
export function resumenPaginas(res: any): string {
  if (res?.paginasError) return 'El medio quedó guardado, pero no pudimos actualizar tu página. Guarda de nuevo en un momento.';
  const paginas: PaginaDeForma[] = Array.isArray(res?.paginas) ? res.paginas : [];
  const de = (e: PaginaDeForma['estado']) => paginas.filter((p) => p.estado === e).map((p) => `«${p.nombre}»`).join(', ');
  const frases: string[] = [];
  if (de('encendida')) frases.push(`Ya se ofrece en ${de('encendida')}.`);
  if (de('actualizada')) frases.push(`También se actualizó en ${de('actualizada')}.`);
  if (de('apagada')) frases.push(`Dejó de ofrecerse en ${de('apagada')}.`);
  if (de('unica')) frases.push(`En ${de('unica')} sigue saliendo porque es la única forma de pagar. Enciende otra en el editor de la página, en «Cómo te pagan», y vuelve a intentarlo.`);
  if (de('llena')) frases.push(`${de('llena')} ya ofrece 6 medios, que es el máximo. Apaga uno para mostrar este.`);
  return frases.join(' ');
}
