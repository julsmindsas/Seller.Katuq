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
