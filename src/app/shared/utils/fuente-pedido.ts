/**
 * Ticket 1389 (E1.15): la fuente de un pedido que entró por un catálogo, tal como se muestra en Ventas.
 * `source` ya la escribe el servidor al crear el pedido (`catalog_web` / `catalog_link`); aquí solo se nombra.
 * Para pedidos de otra fuente devuelve '' (no se pinta nada).
 */
const ETIQUETAS: Record<string, string> = { catalog_web: 'CATÁLOGO WEB', catalog_link: 'CATÁLOGO LINK' };

export function etiquetaFuentePedido(pedido: { source?: string } | null | undefined): string {
  return ETIQUETAS[String((pedido && pedido.source) || '')] || '';
}
