/**
 * Ticket 1399 (KLAN-E2.1): de qué anuncio o campaña vino un lead o un pedido de un sitio.
 *
 * El servidor guarda `campana` ya saneado al crear el lead o el pedido (ticket 1238,
 * `utils/siteAtribucion.js`): utm, identificadores de clic, referencia y fecha. Aquí solo se
 * resume para mostrarlo: fuente, campaña y anuncio. Nunca se muestran los identificadores de
 * clic crudos (gclid, fbclid…) ni la URL de referencia.
 */
export interface OrigenCampana {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  [campo: string]: unknown;
}

export interface ResumenCampana {
  fuente: string;
  campana: string;
  anuncio: string;
  /** Ticket 1399 (E2): versión de la landing (prueba A/B) y vendedor del enlace `?v=`. */
  variante: string;
  vendedor: string;
}

/** Sin utm_source, la plataforma se deduce de su identificador de clic (sin mostrar su valor). */
const PLATAFORMA_POR_CLIC: [string, string][] = [
  ["fbclid", "Meta"],
  ["gclid", "Google Ads"],
  ["gbraid", "Google Ads"],
  ["wbraid", "Google Ads"],
  ["ttclid", "TikTok"],
  ["msclkid", "Microsoft Ads"],
];

const texto = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 120) : "");

/** Fuente, campaña y anuncio del origen; `null` si no hay nada que mostrar. */
export function resumenCampana(c: OrigenCampana | null | undefined): ResumenCampana | null {
  if (!c || typeof c !== "object") return null;
  const clic = PLATAFORMA_POR_CLIC.find(([campo]) => texto(c[campo]));
  const resumen = {
    fuente: texto(c.utm_source) || (clic ? clic[1] : ""),
    campana: texto(c.utm_campaign),
    anuncio: texto(c.utm_content),
    variante: texto(c["variante"]),
    vendedor: texto(c["v"]),
  };
  return resumen.fuente || resumen.campana || resumen.anuncio || resumen.variante || resumen.vendedor ? resumen : null;
}
