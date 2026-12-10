import { ArticuloAyuda, ModuloAyuda } from './centro-ayuda.models';

/**
 * «Ayuda para esta pantalla» del panel de Opttia (D-628, fase 2, ticket 1440). Funciones puras, sin Angular:
 * eligen hasta 3 artículos para la ruta actual con lo que ya trae el listado (`routes` y `module`), sin pedir
 * nada nuevo al servidor.
 */

/** Lo mínimo del menú (`Menu` de nav.service.ts) que hace falta para saber de qué módulo es una pantalla. */
export interface ElementoMenuAyuda {
  id?: string;
  headTitle1?: string;
  path?: string;
  children?: ElementoMenuAyuda[];
}

/** Secciones del menú lateral → módulo del centro de ayuda (los módulos son las secciones del menú). */
const MODULO_DE_SECCION: Record<string, ModuloAyuda> = {
  'seccion-comercial': 'gestion-comercial',
  'seccion-operaciones': 'operaciones',
  'seccion-inventario': 'inventario',
  'seccion-finanzas': 'finanzas',
  'seccion-marketing': 'marketing',
  'seccion-comunicaciones': 'comunicaciones',
  'seccion-analitica': 'analitica',
  'seccion-configuracion': 'configuracion',
};

/** Grupos del menú que son un módulo propio dentro de su sección. */
const MODULO_DE_GRUPO: Record<string, ModuloAyuda> = {
  integraciones: 'integraciones',
};

/** `/ventas/pedidos?x=1#y` → `ventas/pedidos` (sin parámetros, sin barras de los extremos, en minúsculas). */
export function normalizarRuta(url: string | null | undefined): string {
  let ruta = String(url || '').split(/[?#]/)[0].replace(/;[^/]*/g, '');
  try { ruta = decodeURIComponent(ruta); } catch { /* se deja como llegó */ }
  return ruta.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
}

/** ¿La pantalla `url` es la ruta `ruta` o una pantalla dentro de ella? Devuelve el largo de la coincidencia (0 = no). */
function coincidencia(url: string, ruta: string): number {
  if (!ruta) return 0;
  return url === ruta || url.startsWith(`${ruta}/`) ? ruta.length : 0;
}

/** El módulo de la pantalla según la sección del menú donde está su enlace (la coincidencia más larga gana). */
export function moduloDeRuta(url: string, menu: ElementoMenuAyuda[] | null | undefined): ModuloAyuda | null {
  const actual = normalizarRuta(url);
  if (!actual || !Array.isArray(menu)) return null;
  let mejor = 0;
  let modulo: ModuloAyuda | null = null;
  let seccion = '';
  const recorrer = (item: ElementoMenuAyuda, delGrupo: ModuloAyuda | null) => {
    const largo = coincidencia(actual, normalizarRuta(item.path));
    const deEste = delGrupo || MODULO_DE_SECCION[seccion] || null;
    if (largo > mejor && deEste) { mejor = largo; modulo = deEste; }
    (item.children || []).forEach((hijo) => recorrer(hijo, delGrupo));
  };
  for (const item of menu) {
    if (item.headTitle1) { seccion = item.id || ''; continue; }
    recorrer(item, (item.id && MODULO_DE_GRUPO[item.id]) || null);
  }
  return modulo;
}

/**
 * Hasta `maximo` artículos para la pantalla: primero los que nombran la ruta en `routes` (la más específica
 * primero); si ninguno la nombra, los del módulo de la pantalla (primero la explicación del módulo). En el
 * propio centro de ayuda no se sugiere nada.
 */
export function articulosParaPantalla(
  url: string,
  articulos: ArticuloAyuda[] | null | undefined,
  moduloPantalla: ModuloAyuda | null,
  maximo = 3,
): ArticuloAyuda[] {
  const actual = normalizarRuta(url);
  const lista = Array.isArray(articulos) ? articulos.filter((a) => a && a.id && a.title) : [];
  if (!actual || actual === 'centro-de-ayuda' || actual.startsWith('centro-de-ayuda/') || !lista.length) return [];

  const porRuta = lista
    .map((a, i) => ({ a, i, largo: Math.max(0, ...(a.routes || []).map((r) => coincidencia(actual, normalizarRuta(r)))) }))
    .filter((x) => x.largo > 0)
    .sort((x, y) => y.largo - x.largo || x.i - y.i)
    .map((x) => x.a);
  if (porRuta.length) return porRuta.slice(0, maximo);

  if (!moduloPantalla) return [];
  return lista
    .map((a, i) => ({ a, i }))
    .filter((x) => x.a.module === moduloPantalla)
    .sort((x, y) => Number(y.a.type === 'modulo') - Number(x.a.type === 'modulo') || x.i - y.i)
    .map((x) => x.a)
    .slice(0, maximo);
}
