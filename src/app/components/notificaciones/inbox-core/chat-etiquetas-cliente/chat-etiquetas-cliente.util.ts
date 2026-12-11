import type { ClientTag } from '../../../ventas/clientes/services/client-config.service';
import { mayusculaInicial } from '../../../../shared/utils/mayuscula-inicial';

/** Color del catálogo de Clientes (`clientTags`) → variante de la marca de etiqueta de la bandeja. */
const COLOR_MARCA: Record<string, string> = {
  violet: 'morado',
  green: 'verde',
  blue: 'azul',
  amber: 'ambar',
  red: 'rojo',
  gray: 'gris',
};

const MAX_MARCAS = 30;

export interface MarcaCliente {
  nombre: string;
  color: string;
}

/**
 * Pura: las etiquetas de la ficha con el nombre y el color del catálogo del comercio. Una etiqueta que ya no
 * está en el catálogo sale en morado, igual que en la ficha de Clientes. Sin repetir (sin distinguir mayúsculas).
 */
export function marcasDeCliente(etiquetas: unknown, catalogo: ClientTag[] | null | undefined): MarcaCliente[] {
  const lista = Array.isArray(etiquetas) ? etiquetas : [];
  const porNombre = new Map<string, ClientTag>();
  for (const t of Array.isArray(catalogo) ? catalogo : []) {
    if (t && typeof t.name === 'string') porNombre.set(t.name.trim().toLocaleLowerCase('es-CO'), t);
  }
  const vistas = new Set<string>();
  const salida: MarcaCliente[] = [];
  for (const e of lista) {
    if (typeof e !== 'string') continue;
    const nombre = e.trim();
    const clave = nombre.toLocaleLowerCase('es-CO');
    if (!nombre || vistas.has(clave)) continue;
    vistas.add(clave);
    const delCatalogo = porNombre.get(clave);
    salida.push({
      nombre: delCatalogo ? delCatalogo.name : mayusculaInicial(nombre),
      color: (delCatalogo && COLOR_MARCA[delCatalogo.color]) || 'morado',
    });
    if (salida.length >= MAX_MARCAS) break;
  }
  return salida;
}

/** Una casilla del editor: `valor` es lo que se guarda (el nombre del catálogo o el que la ficha ya tenía). */
export interface CasillaCliente extends MarcaCliente {
  valor: string;
  marcada: boolean;
}

/**
 * Pura: las casillas del editor (ticket 1664). Primero el catálogo del comercio, en su orden, marcadas las que la
 * ficha ya tiene; después las que la ficha tiene y ya no están en el catálogo, marcadas, para poder quitarlas.
 */
export function casillasDeCliente(etiquetas: unknown, catalogo: ClientTag[] | null | undefined): CasillaCliente[] {
  const actuales = new Map<string, string>();
  for (const e of Array.isArray(etiquetas) ? etiquetas : []) {
    if (typeof e === 'string' && e.trim()) actuales.set(e.trim().toLocaleLowerCase('es-CO'), e);
  }
  const vistas = new Set<string>();
  const salida: CasillaCliente[] = [];
  for (const t of Array.isArray(catalogo) ? catalogo : []) {
    const nombre = t && typeof t.name === 'string' ? t.name.trim() : '';
    const clave = nombre.toLocaleLowerCase('es-CO');
    if (!nombre || vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push({ valor: nombre, nombre, color: COLOR_MARCA[t.color] || 'morado', marcada: actuales.has(clave) });
  }
  for (const [clave, valor] of actuales) {
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push({ valor, nombre: mayusculaInicial(valor.trim()), color: 'morado', marcada: true });
  }
  return salida;
}

/** Tope de etiquetas de contacto por cliente (el mismo del servidor). */
export const MAX_ETIQUETAS_CLIENTE = MAX_MARCAS;

/** Pura: la clave de traducción del aviso de error al guardar, según la respuesta del servidor. */
export function claveErrorEtiquetasCliente(err: unknown): string {
  const base = 'notificaciones.whatsapp.contact.customerTags';
  const e = err as { status?: number; error?: { code?: string; error?: string } | string | null } | null;
  const status = e && typeof e.status === 'number' ? e.status : 0;
  const cuerpo = e && e.error && typeof e.error === 'object' ? e.error : null;
  // El 404 del chat que no se encontró (`{error: 'not_found'}`) es un fallo, no un servidor viejo.
  const code = cuerpo ? cuerpo.code || cuerpo.error : undefined;
  if (status === 404 && code === 'SIN_FICHA') return `${base}NoFicha`;
  if (status === 400 && code === 'FUERA_DE_CATALOGO') return `${base}OutOfCatalog`;
  if (status === 400 && code === 'DEMASIADAS_ETIQUETAS') return `${base}TooMany`;
  // Servidor sin la ruta todavía (404/405 sin código propio).
  if ((status === 404 || status === 405) && !code) return `${base}Unavailable`;
  if (status === 403) return `${base}NoAccess`;
  return `${base}Error`;
}
