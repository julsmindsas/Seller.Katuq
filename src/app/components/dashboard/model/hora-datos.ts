/**
 * Hora de los datos de un reporte (D-551 design D8, tarea 6.7, ticket 1346): «Datos de las 3:05 p. m.
 * del 10 de diciembre», a partir de `meta.calculadoAt` del resultado. Siempre en hora de Colombia,
 * sin importar la zona del equipo de quien mira. El resultado no se guarda: «Actualizar» vuelve a calcular.
 */
import { APP_LANGUAGES, DEFAULT_APP_LANGUAGE } from '../../../shared/utils/app-language.utils';

export const ZONA_COLOMBIA = 'America/Bogota';

/** Las piezas del texto, ya en el idioma de la pantalla: van como parámetros de la traducción. */
export interface PartesHoraDatos {
  hora: string;
  dia: string;
  mes: string;
}

/** La región con la que se escriben hora y mes para el idioma del panel (es → es-CO, de → de-CH…). */
export function localeDelIdioma(codigo: string | null | undefined): string {
  return APP_LANGUAGES.find((l) => l.code === codigo)?.htmlLang || DEFAULT_APP_LANGUAGE.htmlLang;
}

/** Hora, día y mes de `calculadoAt` en hora de Colombia; null si no llega o no es una fecha. */
export function partesHoraDatos(calculadoAt: unknown, locale: string = DEFAULT_APP_LANGUAGE.htmlLang): PartesHoraDatos | null {
  if (typeof calculadoAt !== 'string' || !calculadoAt.trim()) return null;
  const ms = Date.parse(calculadoAt);
  if (!Number.isFinite(ms)) return null;
  const fecha = new Date(ms);
  const armar = (region: string): PartesHoraDatos => {
    const parte = (opciones: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(region, { timeZone: ZONA_COLOMBIA, ...opciones }).format(fecha);
    return { hora: parte({ hour: 'numeric', minute: '2-digit' }), dia: parte({ day: 'numeric' }), mes: parte({ month: 'long' }) };
  };
  try {
    return armar(locale);
  } catch {
    // Región que el navegador no conoce: se escribe como en Colombia.
    try { return armar(DEFAULT_APP_LANGUAGE.htmlLang); } catch { return null; }
  }
}

/**
 * Guarda el último cálculo para usarlo desde la plantilla sin crear formateadores en cada
 * detección de cambios: solo se recalcula si cambia `calculadoAt` o el idioma.
 */
export class HoraDatosMemo {
  private clave: string | null = null;
  private partes: PartesHoraDatos | null = null;

  de(calculadoAt: unknown, idioma: string | null | undefined): PartesHoraDatos | null {
    const locale = localeDelIdioma(idioma);
    const clave = `${typeof calculadoAt === 'string' ? calculadoAt : ''}|${locale}`;
    if (clave !== this.clave) {
      this.clave = clave;
      this.partes = partesHoraDatos(calculadoAt, locale);
    }
    return this.partes;
  }
}
