import { UrlMatchResult, UrlSegment } from "@angular/router";

/**
 * Ticket 1660: vistas de la bandeja única con dirección propia. Las cuatro montan el MISMO componente desde una
 * sola ruta (este matcher): al pasar de una a otra Angular reusa la pantalla, así la lista, el chat abierto y los
 * filtros se conservan igual que cuando eran pestañas.
 *
 * - `/comunicaciones/bandeja` → los chats («Bandeja»);
 * - `/comunicaciones/supervision` → la parte de arriba de la antigua pestaña Equipo;
 * - `/comunicaciones/informes` → la pestaña Informes;
 * - `/integrations/canales-de-atencion/atencion` → la parte de configuración de la antigua pestaña Equipo
 *   (colas y horarios, motivos de cierre, etiquetas, respuestas rápidas y reglas), en Canales de atención.
 */
export type VistaBandejaRuta = "chats" | "equipo" | "informes" | "ajustes";

/** Segmento de la dirección → vista de la bandeja (y al revés en `RUTA_DE_VISTA`). */
export const VISTA_DE_SEGMENTO: Readonly<Record<string, VistaBandejaRuta>> = {
  bandeja: "chats",
  supervision: "equipo",
  informes: "informes",
  atencion: "ajustes",
};

export const RUTA_DE_VISTA: Readonly<Record<VistaBandejaRuta, string>> = {
  chats: "/comunicaciones/bandeja",
  equipo: "/comunicaciones/supervision",
  informes: "/comunicaciones/informes",
  ajustes: "/integrations/canales-de-atencion/atencion",
};

/** ¿Estos segmentos son una vista de la bandeja? Devuelve el segmento de la vista o null. Puro: lo prueban los tests. */
export function segmentoDeVista(segmentos: string[]): string | null {
  if (segmentos.length < 2) return null;
  if (segmentos[0] === "comunicaciones" && ["bandeja", "supervision", "informes"].includes(segmentos[1])) {
    return segmentos.length === 2 ? segmentos[1] : null;
  }
  if (
    segmentos.length === 3 &&
    segmentos[0] === "integrations" &&
    segmentos[1] === "canales-de-atencion" &&
    segmentos[2] === "atencion"
  ) {
    return "atencion";
  }
  return null;
}

/** Matcher de la ruta de la bandeja (AOT pide una función exportada). La vista llega como parámetro `vista`. */
export function vistaBandejaMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  const seg = segmentoDeVista(segments.map((s) => s.path));
  if (!seg) return null;
  const consumidos = segments[0].path === "comunicaciones" ? 2 : 3;
  return { consumed: segments.slice(0, consumidos), posParams: { vista: segments[consumidos - 1] } };
}
