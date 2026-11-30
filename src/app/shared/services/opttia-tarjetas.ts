// Tarjetas de producto y de pedido bajo la respuesta de Opttia. Lógica pura (sin Angular).

export const MAX_TARJETAS = 6;
const ID_VALIDO = /^[A-Za-z0-9_-]{1,128}$/;

export interface OpttiaTarjetaProducto {
  id: string;
  nombre: string;
  referencia: string;
  precio: number | null;
  imagen: string | null;
  disponible: boolean;
  activo: boolean;
}

export interface OpttiaTarjetaPedido {
  id: string;
  numero: string;
  cliente: string;
  estado: string;
  total: number | null;
  fecha: string | null;
}

export interface OpttiaTarjetas {
  productos: OpttiaTarjetaProducto[];
  pedidos: OpttiaTarjetaPedido[];
}

export interface OpttiaReferencias {
  productos: string[];
  pedidos: string[];
}

const esObjeto = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Ids del evento katuq:REFERENCES: válidos, sin repetir, máximo 6 por tipo. */
export function limpiarReferencias(raw: unknown): OpttiaReferencias {
  const lista = (v: unknown): string[] => {
    if (!Array.isArray(v)) return [];
    const vistos: string[] = [];
    for (const id of v) {
      if (typeof id === 'string' && ID_VALIDO.test(id) && !vistos.includes(id)) vistos.push(id);
      if (vistos.length >= MAX_TARJETAS) break;
    }
    return vistos;
  };
  const r = esObjeto(raw) ? raw : {};
  return { productos: lista(r['productos']), pedidos: lista(r['pedidos']) };
}

export function hayReferencias(r: OpttiaReferencias): boolean {
  return r.productos.length > 0 || r.pedidos.length > 0;
}

/** Valida y recorta la respuesta de GET /v1/opttia/tarjetas. Lo que no cumple se descarta. */
export function validarTarjetas(raw: unknown): OpttiaTarjetas {
  const r = esObjeto(raw) ? raw : {};
  const productos: OpttiaTarjetaProducto[] = [];
  for (const p of Array.isArray(r['productos']) ? r['productos'] : []) {
    if (productos.length >= MAX_TARJETAS) break;
    if (!esObjeto(p) || typeof p['id'] !== 'string' || !ID_VALIDO.test(p['id'])) continue;
    const nombre = texto(p['nombre'], 120);
    if (!nombre) continue;
    productos.push({
      id: p['id'],
      nombre,
      referencia: texto(p['referencia'], 60),
      precio: typeof p['precio'] === 'number' && Number.isFinite(p['precio']) ? p['precio'] : null,
      imagen: imagenSegura(p['imagen']),
      disponible: p['disponible'] === true,
      activo: p['activo'] !== false
    });
  }
  const pedidos: OpttiaTarjetaPedido[] = [];
  for (const p of Array.isArray(r['pedidos']) ? r['pedidos'] : []) {
    if (pedidos.length >= MAX_TARJETAS) break;
    if (!esObjeto(p) || typeof p['id'] !== 'string' || !ID_VALIDO.test(p['id'])) continue;
    const numero = typeof p['numero'] === 'number' ? String(p['numero']) : texto(p['numero'], 40);
    if (!numero) continue;
    pedidos.push({
      id: p['id'],
      numero,
      cliente: texto(p['cliente'], 60),
      estado: estadoLegible(texto(p['estado'], 40)),
      total: typeof p['total'] === 'number' && Number.isFinite(p['total']) ? p['total'] : null,
      fecha: typeof p['fecha'] === 'string' && !isNaN(Date.parse(p['fecha'])) ? p['fecha'] : null
    });
  }
  return { productos, pedidos };
}

export function hayTarjetas(t: OpttiaTarjetas | undefined | null): boolean {
  return !!t && (t.productos.length > 0 || t.pedidos.length > 0);
}

/** Solo https: nada de http, data: ni javascript:. */
export function imagenSegura(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const u = url.trim();
  if (u.length > 2000 || !/^https:\/\/[^\s"'<>]+$/i.test(u)) return null;
  return u;
}

/** $ 1.250.000 (pesos colombianos, sin decimales). */
export function formatearPesos(valor: number | null | undefined): string {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '';
  const entero = Math.round(Math.abs(valor)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${valor < 0 ? '-' : ''}$ ${entero}`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «30 nov» (o «30 nov 2025» si no es del año actual). Sin dependencias de ICU. */
export function fechaCorta(iso: string | null | undefined, ahora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const base = `${d.getDate()} ${MESES[d.getMonth()]}`;
  return d.getFullYear() === ahora.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

export interface OpttiaRuta {
  commands: any[];
  queryParams?: Record<string, string>;
}

/**
 * Pedido: la lista de pedidos (/ventas/pedidos) reacciona a ?buscar=<número> (list.component.ts, suscripción a queryParams; ticket 1075 ubica el día del pedido);
 * ?nroPedido solo se lee una vez y no filtra. El detalle solo existe como modal de esa lista.
 * Producto: la edición (/productos/crearProductos) lee el producto de sessionStorage y no
 * tiene ruta por id; se lleva a la lista de productos, la pantalla real que lo contiene.
 */
export function rutaDePedido(t: OpttiaTarjetaPedido): OpttiaRuta {
  return { commands: ['/ventas/pedidos'], queryParams: { buscar: t.numero } };
}

/** La lista de productos filtrada por la referencia (o por el nombre si no tiene), que acepta `?buscar=&por=`. */
export function rutaDeProducto(t: OpttiaTarjetaProducto): OpttiaRuta {
  const referencia = String((t && t.referencia) || '').trim();
  const nombre = String((t && t.nombre) || '').trim();
  if (referencia) return { commands: ['/productos'], queryParams: { buscar: referencia.slice(0, 80), por: 'referencia' } };
  if (nombre && nombre !== '(sin nombre)') return { commands: ['/productos'], queryParams: { buscar: nombre.slice(0, 80), por: 'titulo' } };
  return { commands: ['/productos'] };
}

const TILDES: Record<string, string> = { produccion: 'producción', transito: 'tránsito', despachar: 'despachar' };

/** «EnProduccion» → «En producción», «ParaDespachar» → «Para despachar». Un texto con espacios queda igual. */
export function estadoLegible(estado: string): string {
  const e = String(estado || '').trim();
  if (!e || /\s/.test(e)) return e;
  const palabras = e.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2').split(' ').map((w, i) => {
    const min = w.toLowerCase();
    const conTilde = TILDES[min] || min;
    return i === 0 ? conTilde.charAt(0).toUpperCase() + conTilde.slice(1) : conTilde;
  });
  return palabras.join(' ');
}
