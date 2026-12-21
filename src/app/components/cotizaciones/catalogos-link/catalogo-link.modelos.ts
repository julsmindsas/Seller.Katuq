/**
 * Catálogos por link (D-141, pantalla web D-416).
 *
 * Contrato de `/v1/catalogos/*` tal como lo devuelve `controllers/catalogos.js`
 * del backend. El catálogo guarda solo los ids: precio, nombre y existencias
 * se resuelven contra el maestro al pedir el detalle.
 */
export interface CatalogoLink {
  id: string;
  nombre: string;
  descripcion?: string;
  activo: boolean;
  fechaVencimiento?: string | null;
  publicToken?: string;
  productoIds: string[];
  vistasCount?: number;
  solicitudesCount?: number;
  fechaCreacion?: string;
  /** KCAT-E5: solo existen si el vendedor los eligió; sin ellos la vitrina es la grilla de siempre. */
  tema?: TemaLink;
  modoPresentacion?: string;
  /** KCAT-E4.5: KAI toma pedidos en este catálogo (apagado de fábrica: el campo no existe). */
  kaiPedidos?: boolean;
  /** KCAT-E2: ajustes v3. Todos opcionales: un catálogo de siempre no trae ninguno (cotización, sin lista ni mínimo). */
  resultado?: ResultadoCatalogo;
  seleccion?: SeleccionCatalogo;
  listaPreciosId?: string | null;
  destinatarioId?: string | null;
  stockModo?: StockModo;
  sinInventario?: boolean;
  repartoVendedores?: boolean;
  colecciones?: boolean;
  mediosPago?: string[];
  pedidoMinimo?: number;
  entrega?: { domicilio: boolean; recoge: boolean };
  inicia?: string | null;
  mensajeWhatsapp?: string;
  whatsapp?: string;
  sellerId?: string | null;
  slug?: string | null;
  usarMarca?: boolean;
  reservaHoras?: number;
  /** KCAT-E6.5: umbral y cuotas de referencia; sin ellos valen $200.000 y 12 cuotas. */
  cuotas?: { desde?: number; meses?: number };
  /** Solo viene en el detalle (`GET /:id`). */
  productos?: ProductoVitrina[];
}

export type ResultadoCatalogo = "pedido" | "cotizacion";
export type StockModo = "ocultar-agotados" | "unidades" | "disponible";
export interface SeleccionCatalogo {
  modo: "estatico" | "dinamico";
  categorias: string[];
  productoIds: string[];
  excluidos: string[];
}

/** Lo que guarda `POST /v1/catalogos/:id/config` (solo viajan los campos que cambiaron; `null` quita el campo). */
export interface ConfigCatalogo {
  resultado?: ResultadoCatalogo;
  seleccion?: SeleccionCatalogo | null;
  listaPreciosId?: string | null;
  destinatarioId?: string | null;
  stockModo?: StockModo;
  sinInventario?: boolean | null;
  repartoVendedores?: boolean | null;
  colecciones?: boolean | null;
  mediosPago?: string[] | null;
  pedidoMinimo?: number | null;
  entrega?: { domicilio: boolean; recoge: boolean } | null;
  inicia?: string | null;
  fechaVencimiento?: string | null;
  mensajeWhatsapp?: string | null;
  whatsapp?: string | null;
  sellerId?: string | null;
  slug?: string | null;
  usarMarca?: boolean | null;
  reservaHoras?: number | null;
  cuotas?: { desde?: number | null; meses?: number | null } | null;
}

export interface NodoCategoria { nombre: string; clave: string; hijos: NodoCategoria[]; }
export interface OpcionesCatalogo {
  canalActivo: boolean;
  listas: { id: string; nombre: string }[];
  medios: { paymentMethodId: string; nombre: string; tipo: string }[];
  vendedores: { email: string; nombre: string }[];
  categorias: NodoCategoria[];
  productosDelCanal: number;
}
export interface PreviaSeleccion { porCanal: number; llamados: number; excluidos: number; totalConCanal: number; total: number; tope: number; excede: boolean; }

/** Pedido que llegó por un catálogo (bandeja «Pedidos recibidos»). */
export interface PedidoCatalogo {
  id: string; nroPedido: string; catalogId: string; fuente: string; sellerId: string | null;
  estadoPago: string; estadoProceso?: string; checkoutMethod?: string; total: number; formaDePago?: string;
  fecha?: string; comprador: string; posibleDuplicado?: { de?: string } | null; pagoRecibido: boolean; pagoVencido: boolean;
  telefono?: string; reservaVenceEn?: string | null; motivoRechazo?: string | null; utm?: Record<string, string> | null;
  /** E6.8: comprobante de transferencia que subió el comprador. */
  comprobante?: { tipo: string; subidoEn: string } | null;
  /** E7.10: factura electrónica ya emitida. */
  factura?: { numero: string | null } | null;
}

/** Producto tal como lo ve el comprador (`utils/vitrinaProducto.js`). */
export interface ProductoVitrina {
  productoId: string;
  titulo: string;
  referencia?: string;
  imagen?: string | null;
  precioConIva?: number;
  disponible: boolean;
}

export type EstadoCatalogo = "activo" | "apagado" | "vencido";

/** KCAT-E5 (ticket 1392): los temas del catálogo por link. `grilla` es el de siempre. */
export type TemaLink = "grilla" | "lista-rapida" | "tabla-mayorista";
export const TEMAS_LINK: { id: TemaLink; nombre: string; pista: string }[] = [
  { id: "grilla", nombre: "Grilla visual", pista: "Fotos grandes en cuadrícula." },
  { id: "lista-rapida", nombre: "Lista rápida", pista: "Una columna con foto y botones grandes, pensada para WhatsApp en el celular." },
  { id: "tabla-mayorista", nombre: "Tabla mayorista", pista: "Filas con referencia, precio y cantidad, para pedidos grandes." },
];

/** Lo que se puede crear o editar. Al editar se mandan solo los campos que cambiaron. */
export interface DatosCatalogo {
  nombre?: string;
  descripcion?: string;
  fechaVencimiento?: string | null;
  productoIds?: string[];
  activo?: boolean;
  /** KCAT-E5: `""` quita lo elegido y vuelve a la grilla de siempre. */
  tema?: TemaLink | "";
  modoPresentacion?: string;
  kaiPedidos?: boolean;
}

export interface RespuestaCatalogos<T> {
  success: boolean;
  data: T;
  message?: string;
}

export const MAX_PRODUCTOS_CATALOGO = 200;

/** KCAT-E7.11: informe por fuente, catálogo, comercial y campaña, con alertas de calidad. */
export interface FilaInforme { clave: string; nombre?: string; pedidos: number; preAprobados: number; rechazados: number; pendientes: number; total: number; totalAprobado: number; vistas?: number; conversion?: number | null; }
export interface InformeCatalogos {
  desde: string | null; hasta: string | null; resumen: { pedidos: number; total: number };
  porFuente: FilaInforme[]; porCatalogo: FilaInforme[]; porComercial: FilaInforme[]; porCampana: FilaInforme[];
  alertas: { tipo: string; mensaje: string; catalogo?: string }[];
}
export interface SugerenciaKai { nombre: string; descripcion: string; productoIds: string[]; razon: string; }

/** Un cliente del CRM tal como lo muestran los selectores del catálogo (tickets 1390 y 1395). */
export interface ClienteCrm { cd: string; nombre: string; celular: string; correo: string; documento: string; }

/** Resultado de «Enviar a clientes» (E7.6): cada destinatario con su estado. */
export interface ResultadoEnvio {
  enviados: number; omitidos: number;
  resultados: { id: string; estado: string; razon?: string }[];
}
