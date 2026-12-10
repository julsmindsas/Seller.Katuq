/**
 * Lo que Opttia sabe de la pantalla donde está la persona: su nombre y las preguntas de inicio que le sirven ahí.
 *
 * Es una lista corta de zonas del Seller, no una por pantalla. Cada pregunta dice qué herramienta necesita; si el rol
 * de la persona no la tiene, la pregunta no sale. Sin zona conocida, quedan las cuatro de siempre.
 */
export interface OpttiaSugerencia {
  tool: string;
  text: string;
}

export interface OpttiaPantalla {
  ruta: string;
  titulo: string;
}

interface Zona {
  prefijos: string[];
  titulo: string;
  sugerencias: OpttiaSugerencia[];
}

const GENERALES: OpttiaSugerencia[] = [
  { tool: 'get_sales_today', text: '¿Cómo van las ventas de hoy?' },
  { tool: 'get_inventory_insights', text: '¿Qué tengo que comprar esta semana?' },
  { tool: 'get_low_stock_products', text: '¿Qué productos tienen bajo stock?' },
  { tool: 'get_orders', text: 'Muéstrame los pedidos pendientes' }
];

const ZONAS: Zona[] = [
  {
    prefijos: ['/ventas/pedidos', '/pos/list-ventas'],
    titulo: 'Pedidos',
    sugerencias: [
      { tool: 'get_orders_attention', text: '¿Qué pedidos necesitan atención?' },
      { tool: 'get_orders', text: 'Muéstrame los pedidos pendientes' },
      { tool: 'get_order_summary', text: 'Resume los pedidos de esta semana' },
      { tool: 'get_sales_today', text: '¿Cómo van las ventas de hoy?' }
    ]
  },
  {
    prefijos: ['/ventas/clientes', '/crm', '/cartera'],
    titulo: 'Clientes',
    sugerencias: [
      { tool: 'get_top_customers', text: '¿Quiénes son mis mejores clientes?' },
      { tool: 'get_customer_insights', text: '¿Qué clientes dejaron de comprar?' },
      { tool: 'get_receivables_summary', text: '¿Cuánto me deben y quiénes?' },
      { tool: 'get_customer_stats', text: '¿Cuántos clientes nuevos tengo este mes?' }
    ]
  },
  {
    prefijos: ['/ventas', '/pos', '/cotizaciones'],
    titulo: 'Ventas',
    sugerencias: [
      { tool: 'get_sales_today', text: '¿Cómo van las ventas de hoy?' },
      { tool: 'get_sales_by_period', text: 'Compara las ventas de esta semana con la pasada' },
      { tool: 'get_top_products', text: '¿Qué es lo que más se vende este mes?' },
      { tool: 'get_company_info', text: '¿Qué medios de pago y formas de entrega tengo activos?' },
      { tool: 'get_top_customers', text: '¿Quiénes son mis mejores clientes?' }
    ]
  },
  {
    prefijos: ['/inventario', '/compras', '/picking-packing'],
    titulo: 'Inventario',
    sugerencias: [
      { tool: 'get_low_stock_products', text: '¿Qué productos tienen bajo stock?' },
      { tool: 'get_inventory_insights', text: '¿Qué tengo que comprar esta semana?' },
      { tool: 'get_inventory_movements', text: '¿Qué movimientos de inventario hubo hoy?' },
      { tool: 'get_inventory_by_warehouse', text: '¿Cómo está el inventario por bodega?' }
    ]
  },
  {
    prefijos: ['/productos', '/categorias', '/proceso/combos', '/lista-precios', '/ecommerce'],
    titulo: 'Productos',
    sugerencias: [
      { tool: 'get_top_products', text: '¿Qué es lo que más se vende este mes?' },
      { tool: 'get_low_stock_products', text: '¿Qué productos tienen bajo stock?' },
      { tool: 'search_site_content', text: '¿Qué dice mi sitio sobre cambios y garantías?' },
      { tool: 'get_product_catalog', text: '¿Cuántos productos tengo activos?' },
      { tool: 'get_combos', text: '¿Qué combos tengo activos?' }
    ]
  },
  {
    prefijos: ['/despachos', '/centro-operaciones'],
    titulo: 'Envíos',
    sugerencias: [
      { tool: 'get_pending_dispatches', text: '¿Qué envíos tengo pendientes?' },
      { tool: 'get_dispatches_by_date', text: '¿Qué se entrega hoy?' },
      { tool: 'get_company_info', text: '¿Cuánto cobro de envío y desde qué monto es gratis?' },
      { tool: 'get_dispatch_insights', text: '¿Dónde se me están demorando los envíos?' },
      { tool: 'get_orders_attention', text: '¿Qué pedidos necesitan atención?' }
    ]
  },
  {
    prefijos: ['/sitios'],
    titulo: 'Sitios web',
    sugerencias: [
      { tool: 'search_site_content', text: '¿Qué dice mi sitio sobre envíos y devoluciones?' },
      { tool: 'get_company_info', text: '¿Mis sitios están publicados?' },
      { tool: 'get_company_info', text: '¿Cuánto cobro de envío y desde qué monto es gratis?' }
    ]
  },
  {
    prefijos: ['/empresas', '/extras/formasPago', '/formasEntrega'],
    titulo: 'Mi empresa',
    sugerencias: [
      { tool: 'get_company_info', text: '¿Qué medios de pago tengo activos?' },
      { tool: 'get_company_info', text: '¿Qué formas de entrega tengo?' },
      { tool: 'get_company_info', text: '¿Qué datos de contacto tengo registrados?' }
    ]
  },
  {
    prefijos: ['/agenda'],
    titulo: 'Citas',
    sugerencias: [
      { tool: 'get_appointments', text: '¿Qué citas tengo hoy?' },
      { tool: 'get_appointments', text: '¿Qué citas tengo esta semana?' },
      { tool: 'get_services', text: '¿Qué servicios ofrezco?' }
    ]
  }
];

function rutaLimpia(ruta: string): string {
  const limpia = String(ruta || '').split('?')[0].split('#')[0];
  return limpia.startsWith('/') ? limpia : '/' + limpia;
}

function zonaDe(ruta: string): Zona | null {
  const actual = rutaLimpia(ruta);
  // Gana el prefijo más largo: «/ventas/pedidos» es Pedidos y no Ventas.
  let mejor: Zona | null = null;
  let largo = 0;
  for (const zona of ZONAS) {
    for (const prefijo of zona.prefijos) {
      if (actual.startsWith(prefijo) && prefijo.length > largo) {
        mejor = zona;
        largo = prefijo.length;
      }
    }
  }
  return mejor;
}

/** La pantalla que se le cuenta a Opttia. Solo la ruta, sin parámetros, y el nombre de la zona si se conoce. */
export function pantallaParaOpttia(ruta: string): OpttiaPantalla | null {
  const actual = rutaLimpia(ruta).slice(0, 160);
  if (!/^\/[A-Za-z0-9/_.\-]*$/.test(actual) || actual === '/') return null;
  return { ruta: actual, titulo: zonaDe(actual)?.titulo || '' };
}

/** Preguntas de inicio para esta pantalla, sin repetir y solo las que el rol puede usar. */
export function sugerenciasDeOpttia(ruta: string, tieneHerramienta: (nombre: string) => boolean): string[] {
  const propias = zonaDe(ruta)?.sugerencias || [];
  const vistas = new Set<string>();
  return [...propias, ...GENERALES]
    .filter(s => tieneHerramienta(s.tool))
    .filter(s => (vistas.has(s.text) ? false : (vistas.add(s.text), true)))
    .slice(0, 4)
    .map(s => s.text);
}

/**
 * «¿Cómo funciona esto?» (ticket 1439): la pregunta que se envía por el chat para que Opttia explique la pantalla
 * abierta con el centro de ayuda. Nombra la pantalla (zona y ruta, sin parámetros) para que la búsqueda dé con el
 * artículo; sin pantalla conocida pregunta por Katuq en general.
 */
export function preguntaComoFunciona(ruta: string): string {
  const pantalla = pantallaParaOpttia(ruta);
  const cual = !pantalla ? '' : pantalla.titulo ? ` «${pantalla.titulo}» (${pantalla.ruta})` : ` ${pantalla.ruta}`;
  const que = cual ? `la pantalla${cual} de Katuq` : 'Katuq';
  return `¿Cómo funciona ${que}? Explícamelo con el centro de ayuda y cita el artículo.`;
}

const MAX_MENSAJES_CONTEXTO = 6;
const MAX_LETRAS_CONTEXTO = 500;

/**
 * Los últimos mensajes de la conversación que viajan con la pregunta nueva, para que Opttia entienda «¿y ayer?».
 * Pocos y recortados: es memoria corta, no el historial completo.
 */
export function contextoDeConversacion(
  mensajes: { role: 'user' | 'assistant'; content: string; includeInContext?: boolean }[]
): { role: 'user' | 'assistant'; content: string }[] {
  return mensajes
    .filter(m => m.includeInContext !== false && !!(m.content || '').trim())
    .slice(-MAX_MENSAJES_CONTEXTO)
    .map(m => ({ role: m.role, content: Array.from(m.content.trim()).slice(0, MAX_LETRAS_CONTEXTO).join('') }));
}
