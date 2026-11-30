import { MiembroEquipo } from "../../../../shared/services/messaging/messaging.models";

/**
 * Nombre visible de un asesor: el del equipo del comercio; si no está, el nombre guardado en el chat (que en
 * acciones viejas puede ser el mismo correo); y solo al final, uno legible sacado del correo (ver
 * `nombreDeCorreo`), nunca el correo completo. Así «Atiende ana@tienda.com» se lee «Atiende Ana López» aunque el
 * chat haya guardado el correo como nombre. Función pura: no guarda nada.
 */
export function nombreDeAsesor(
  email: string | null | undefined,
  nombreGuardado: string | null | undefined,
  equipo: MiembroEquipo[] | null | undefined,
): string {
  return nombreConMapa(email, nombreGuardado, mapaDeEquipo(equipo));
}

/** Mapa correo → nombre del equipo, para resolver muchas filas sin recorrer la lista cada vez. */
export function mapaDeEquipo(equipo: MiembroEquipo[] | null | undefined): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const m of equipo || []) {
    const clave = (m.email || "").trim().toLowerCase();
    const nombre = (m.nombre || "").trim();
    // Un correo no es un nombre (el servidor manda el correo cuando el usuario no tiene nombre).
    if (clave && nombre && !nombre.includes("@")) mapa.set(clave, nombre);
  }
  return mapa;
}

/** Igual que `nombreDeAsesor`, con el mapa ya armado. */
export function nombreConMapa(
  email: string | null | undefined,
  nombreGuardado: string | null | undefined,
  mapa: Map<string, string>,
): string {
  const correo = String(email || "").trim();
  const delEquipo = mapa.get(correo.toLowerCase());
  if (delEquipo) return delEquipo;
  const guardado = String(nombreGuardado || "").trim();
  if (guardado && !guardado.includes("@")) return guardado;
  return nombreDeCorreo(correo || guardado) || correo || guardado;
}

/**
 * Nombre legible para quien no tiene nombre (ticket 1670): la parte del correo antes de «@», con puntos, guiones
 * y rayas al piso como espacios y cada palabra en mayúscula («direccion.comercial@x.co» → «Direccion Comercial»).
 * Un texto sin «@» se devuelve igual. Igual que `nombreDeCorreo` del servidor.
 */
export function nombreDeCorreo(texto: string | null | undefined): string {
  const t = String(texto || "").trim();
  if (!t.includes("@")) return t;
  const palabras = t.split("@")[0].replace(/[._+-]+/g, " ").replace(/\s+/g, " ").trim();
  return palabras
    .split(" ")
    .filter(Boolean)
    .map((p) => p.charAt(0).toLocaleUpperCase("es") + p.slice(1))
    .join(" ");
}

/**
 * El equipo con el nombre ya resuelto para mostrar (nunca el correo como nombre). Para listas como «Pasar»,
 * que pintan `nombre` y siguen buscando también por correo.
 */
export function equipoConNombres(equipo: MiembroEquipo[] | null | undefined): MiembroEquipo[] {
  const mapa = mapaDeEquipo(equipo);
  return (equipo || []).map((m) => ({ ...m, nombre: nombreConMapa(m.email, m.nombre, mapa) }));
}
