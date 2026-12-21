/**
 * KCAT-E5 (ticket 1392): lógica pura de cómo se presenta la vitrina del catálogo por link, según el tema y el modo que
 * manda el servidor (`presentacion`). Sin ellos, la vitrina es la grilla de siempre y nada de esto se usa.
 */
export type TemaVitrina = "grilla" | "lista-rapida" | "tabla-mayorista";
export type ModoVitrina = "" | "single" | "few" | "few_categories" | "many_categories" | "many_products";

export interface ConCategoria {
  categoria?: string;
}

export interface GrupoCategoria<T> {
  nombre: string;
  productos: T[];
}

export const PRODUCTOS_POR_PAGINA = 40;
const OTROS = "Otros";

/** Agrupa por categoría en el orden en que aparecen; lo que no trae categoría va al final como «Otros». */
export function agruparPorCategoria<T extends ConCategoria>(productos: T[]): GrupoCategoria<T>[] {
  const grupos = new Map<string, T[]>();
  for (const p of productos) {
    const nombre = (p.categoria || "").trim() || OTROS;
    const lista = grupos.get(nombre) || [];
    lista.push(p);
    grupos.set(nombre, lista);
  }
  const salida = [...grupos.entries()].map(([nombre, ps]) => ({ nombre, productos: ps }));
  return [...salida.filter((g) => g.nombre !== OTROS), ...salida.filter((g) => g.nombre === OTROS)];
}

/** Una página de la lista (1 = la primera). Una página fuera de rango se ajusta. */
export function paginar<T>(lista: T[], pagina: number, porPagina = PRODUCTOS_POR_PAGINA): { items: T[]; paginas: number; pagina: number } {
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(Math.max(1, Math.floor(pagina) || 1), paginas);
  return { items: lista.slice((actual - 1) * porPagina, actual * porPagina), paginas, pagina: actual };
}

/** Un identificador seguro para el ancla de una sección (sin tildes ni símbolos). */
export function idSeccion(nombre: string): string {
  return (
    "cat-" +
    (nombre || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}

/**
 * El tema con que se pinta: con muchos productos, la lista compacta tipo ERP; con uno o pocos, la lista de fotos grandes
 * (salvo que se pidió la tabla); en los demás, el tema elegido.
 */
export function temaEfectivo(tema: TemaVitrina, modo: ModoVitrina): TemaVitrina {
  if (modo === "many_products") return "tabla-mayorista";
  if ((modo === "few" || modo === "single") && tema === "grilla") return "lista-rapida";
  return tema;
}

export function conBuscador(modo: ModoVitrina): boolean {
  return modo !== "few" && modo !== "single";
}

export function conSecciones(modo: ModoVitrina, grupos: number): boolean {
  return (modo === "few_categories" || modo === "many_categories") && grupos > 1;
}
