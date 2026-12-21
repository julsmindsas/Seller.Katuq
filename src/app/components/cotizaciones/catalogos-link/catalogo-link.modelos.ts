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
  /** Solo viene en el detalle (`GET /:id`). */
  productos?: ProductoVitrina[];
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
}

export interface RespuestaCatalogos<T> {
  success: boolean;
  data: T;
  message?: string;
}

export const MAX_PRODUCTOS_CATALOGO = 200;
