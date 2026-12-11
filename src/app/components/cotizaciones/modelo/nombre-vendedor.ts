/**
 * Nombre del asesor tal como se muestra en la lista, el editor y el documento de cotizaciones.
 *
 * Ticket 1402: las cotizaciones que toma Opttia por WhatsApp se guardan con el
 * asesor `kai` / «KAI». Frente al comercio la IA se llama solo Opttia, así que
 * aquí se muestra «Opttia». Solo cambia lo que se ve: el correo `kai` sigue
 * siendo el valor del filtro y la llave de las metas, y el dato no se toca.
 */
export function nombreVendedorCotizacion(email?: string | null, nombre?: string | null): string {
  if (email === "kai") return "Opttia";
  return nombre || email || "";
}
