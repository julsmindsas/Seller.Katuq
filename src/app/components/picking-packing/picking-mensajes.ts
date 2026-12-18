/**
 * Alistamiento (picking y packing) — lógica PURA de las pantallas, sin Angular, para poder probarla con
 * Node (tests/picking-packing/). openspec/changes/alistamiento-flujo-completo.
 *
 * El flujo no inventa estados: el picking vive en su propio registro y el packing deja el pedido
 * «Empacado», el mismo estado que pone el botón «Empacar» de Despachos.
 */

/** Una línea de la hoja de recolección, como la manda el servidor. */
export interface LineaAlistamiento {
  productoId: string;
  referencia?: string | null;
  nombre: string;
  cantidad: number;
  idBodega?: string | null;
  ubicacion?: string | null;
  cantidadRecolectada?: number;
  motivo?: string;
}

export interface PickingVista {
  id: string;
  estado: 'iniciado' | 'completado' | 'con_faltantes' | 'cancelado';
  productos: LineaAlistamiento[];
  faltantes: { productoId: string; nombre: string; solicitada: number; recogida: number; motivo: string }[];
  usuarioInicio?: string | null;
  usuarioCompletado?: string | null;
}

export interface PackingVista {
  id: string;
  estado: string;
  pedidoEmpacado: boolean;
  informacionEmbalaje: InformacionEmbalaje | null;
  usuarioCompletado?: string | null;
}

export interface InformacionEmbalaje {
  cantidadPaquetes: number;
  peso?: number | null;
  dimensiones?: { alto: number | null; ancho: number | null; largo: number | null } | null;
  observaciones?: string | null;
}

export interface PedidoAlistamiento {
  id: string;
  nroPedido: string | null;
  cliente: string | null;
  fechaCreacion: string | null;
  fechaEntrega: string | null;
  estadoProceso: string | null;
  bodegaId: string | null;
  formaEntrega: string | null;
  lineas: number;
  picking?: { pickingId: string; estado: string; faltantes: number; usuarioInicio: string | null } | null;
}

export interface DetalleAlistamiento {
  pedido: PedidoAlistamiento;
  lineas: LineaAlistamiento[];
  picking: PickingVista | null;
  packing: PackingVista | null;
  puedeEmpacar: boolean;
}

const ESTADOS: { [k: string]: string } = {
  SinProducir: 'Sin producir',
  EnProduccion: 'En producción',
  ProducidoParcialmente: 'Producido parcialmente',
  ProducidoTotalmente: 'Producido totalmente',
  ParaDespachar: 'Para despachar',
  EnDespacho: 'En despacho',
  Empacado: 'Empacado',
  Despachado: 'Despachado',
  Entregado: 'Entregado',
  Cerrado: 'Cerrado',
};

/** El estado del pedido en palabras del comercio. */
export function textoEstadoPedido(estado: string | null | undefined): string {
  return (estado && ESTADOS[estado]) || estado || '';
}

/** La marca de la lista: «En picking» o «Faltan N». Sin picking activo, null. */
export function marcaDePicking(picking: PedidoAlistamiento['picking']): { texto: string; tono: 'info' | 'warn' } | null {
  if (!picking) return null;
  if (picking.estado === 'con_faltantes') {
    return { texto: picking.faltantes === 1 ? 'Falta 1 producto' : `Faltan ${picking.faltantes} productos`, tono: 'warn' };
  }
  return { texto: 'En picking', tono: 'info' };
}

/** Clave de una línea (producto + bodega): la misma con la que el servidor cruza lo recogido. */
export const claveDeLinea = (l: { productoId: string; idBodega?: string | null }) => `${l.productoId}|${l.idBodega || ''}`;

/**
 * Lo que se le manda al servidor al completar el picking y lo que falta sin motivo. Una cantidad
 * recogida se recorta entre 0 y lo pedido; lo vacío cuenta como 0.
 */
export function productosParaCompletar(
  lineas: LineaAlistamiento[],
  recogidas: { [clave: string]: number | null | undefined },
  motivos: { [clave: string]: string | null | undefined },
): { productos: { productoId: string; idBodega: string | null; cantidadRecolectada: number; motivo: string }[]; sinMotivo: string[]; faltantes: number } {
  const productos = [];
  const sinMotivo: string[] = [];
  let faltantes = 0;
  for (const l of lineas || []) {
    const clave = claveDeLinea(l);
    const bruto = Number(recogidas[clave]);
    const cantidadRecolectada = Number.isFinite(bruto) ? Math.max(0, Math.min(l.cantidad, Math.floor(bruto))) : 0;
    const motivo = String(motivos[clave] || '').trim();
    if (cantidadRecolectada < l.cantidad) {
      faltantes++;
      if (!motivo) sinMotivo.push(l.nombre);
    }
    productos.push({ productoId: l.productoId, idBodega: l.idBodega || null, cantidadRecolectada, motivo });
  }
  return { productos, sinMotivo, faltantes };
}

/** Errores del formulario de empaque, en palabras del comercio. Vacío = se puede guardar. */
export function erroresDeEmbalaje(e: { cantidadPaquetes?: any; peso?: any; alto?: any; ancho?: any; largo?: any }): string[] {
  const errores: string[] = [];
  const n = Number(e.cantidadPaquetes);
  if (!Number.isInteger(n) || n < 1 || n > 500) errores.push('Indica cuántos paquetes son (de 1 a 500).');
  const numeroOpcional = (v: any) => v === null || v === undefined || v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100000);
  if (!numeroOpcional(e.peso)) errores.push('El peso tiene que ser un número de 0 en adelante.');
  if (![e.alto, e.ancho, e.largo].every(numeroOpcional)) errores.push('Las medidas tienen que ser números de 0 en adelante.');
  return errores;
}

/** El cuerpo `informacionEmbalaje` a partir del formulario (los vacíos se van como null). */
export function embalajeDelFormulario(e: { cantidadPaquetes?: any; peso?: any; alto?: any; ancho?: any; largo?: any; observaciones?: any }): InformacionEmbalaje {
  const num = (v: any) => (v === null || v === undefined || v === '' ? null : Number(v));
  const alto = num(e.alto);
  const ancho = num(e.ancho);
  const largo = num(e.largo);
  return {
    cantidadPaquetes: Number(e.cantidadPaquetes),
    peso: num(e.peso),
    dimensiones: alto === null && ancho === null && largo === null ? null : { alto, ancho, largo },
    observaciones: String(e.observaciones || '').trim() || null,
  };
}

const PERMISO = 'Tu rol no tiene permiso para esto. Pídele a un administrador que te lo dé en Roles y permisos.';
const MENSAJES: { [codigo: string]: string } = {
  FEATURE_DISABLED: 'El alistamiento todavía no está activo para tu empresa. Escríbenos por soporte y te lo activamos.',
  NOT_FOUND: 'No encontramos ese pedido. Puede que ya no exista o que sea de otra empresa.',
  YA_EMPACADO: 'Este pedido ya está empacado, despachado o cancelado.',
  PICKING_CON_FALTANTES: 'Este pedido tiene productos sin recoger. Resuelve los faltantes del picking antes de empacarlo.',
  PICKING_EN_CURSO: 'El picking de este pedido sigue en curso. Termínalo o cancélalo antes de empacar.',
  PICKING_CERRADO: 'Este picking ya se cerró. Recarga la página para ver cómo quedó.',
  NO_SE_PUEDE_EMPACAR: 'Este pedido todavía no está listo para empacar: primero tiene que producirse.',
  PEDIDO_CAMBIO: 'Alguien cambió el pedido mientras lo empacabas. Vuelve a guardar: el empaque ya quedó anotado.',
  ROLE_NOT_FOUND: PERMISO,
  PERMISSION_DENIED: PERMISO,
  INSUFFICIENT_PERMISSION: PERMISO,
};

/**
 * El texto que ve el comercio ante un error del servidor. Usa el código conocido; si no hay, el texto
 * del servidor cuando es un 4xx (ya viene en español y dice qué pasó); si no, uno genérico.
 */
export function mensajeDeError(err: any, porDefecto = 'No se pudo completar. Inténtalo de nuevo.'): string {
  const cuerpo = (err && err.error) || {};
  const codigo = String(cuerpo.code || '');
  if (MENSAJES[codigo]) return MENSAJES[codigo];
  if (err && err.status === 403 && /permiso/i.test(String(cuerpo.message || cuerpo.error || ''))) return PERMISO;
  const texto = String(cuerpo.error || cuerpo.message || '').trim();
  if (err && err.status >= 400 && err.status < 500 && texto) return texto;
  if (err && err.status === 0) return 'No hay conexión con Katuq. Revisa el internet e inténtalo de nuevo.';
  return porDefecto;
}

/** Escapa texto para meterlo en el HTML de una ventana de SweetAlert. */
export function escaparHtml(texto: any): string {
  return String(texto === undefined || texto === null ? '' : texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** AAAA-MM-DD de hace `dias` días (hora local), para el rango por defecto de la lista. */
export function fechaHaceDias(dias: number, hoy: Date = new Date()): string {
  const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias);
  const dd = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`;
}

/**
 * Llaves de intento: la misma acción sobre lo mismo reusa la llave hasta que sale bien, así un
 * reintento (se cayó el internet, doble clic) no se aplica dos veces.
 */
export class LlavesDeIntento {
  private llaves = new Map<string, string>();
  constructor(private generar: () => string = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`) {}

  obtener(accion: string, id: string, firma = ''): string {
    const clave = `${accion}|${id}|${firma}`;
    let llave = this.llaves.get(clave);
    if (!llave) {
      llave = `${accion}-${this.generar()}`;
      this.llaves.set(clave, llave);
    }
    return llave;
  }

  olvidar(accion: string, id: string, firma = ''): void {
    this.llaves.delete(`${accion}|${id}|${firma}`);
  }
}
