import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { MovimientoInventario, MovimientosResponse } from '../../../components/inventarios/model/movimientoinventario';
import { TipoMovimientoInventario } from '../../../components/inventarios/enums/tipos-movimiento.enum';
import { Bodega } from '../../models/inventarios/bodega.model';
import { Traslado } from '../../models/inventarios/traslado.model';
import { RespuestaInsights } from '../../../components/inventarios/central-abastecimiento/insights.modelos';

export interface Proveedor {
  id: string;
  nombre: string;
  nit: string | null;
  digitoVerificacion?: string | null;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  direccion?: string | null;
  ciudad: string | null;
  /** Plazo acordado. 0 = de contado. */
  diasCredito: number;
  /** Lo que se demora en entregar. Lo usa la sugerencia de compra. */
  diasEntrega?: number;
  observaciones?: string | null;
  estado: 'activo' | 'inactivo';
}

export interface SaldoProveedor {
  proveedorId: string | null;
  nombre: string;
  ordenes: number;
  pedido: number;
  recibido: number;
  facturado: number;
  /** Lo recibido que aún no llega facturado. Negativo = nos facturaron de más. */
  porFacturar: number;
  conExceso: number;
  /** Lo que ya se le pagó. */
  pagado?: number;
  /** Lo facturado que todavía no se paga: la plata que va a salir. */
  porPagar?: number;
}

export interface FilaReposicion {
  productoId: string;
  referencia: string | null;
  nombre: string | null;
  idBodega: string;
  saldo: number;
  consumoDiario: number;
  /** null = sin demanda; no es cero. */
  coberturaDias: number | null;
  /** Unidades ya pedidas y sin llegar. Se descuentan de la necesidad. */
  yaPedido: number;
  sugerido: number;
  horizonteDias: number;
  diasEntrega: number;
  /** De dónde salió ese plazo: observado > acordado > supuesto. */
  origenDeLosDias?: 'observado' | 'acordado' | 'supuesto';
  diasEntregaSupuesto: boolean;
  /** Se agota antes de que llegue el pedido. */
  urgente: boolean;
  costoUnitario: number;
  sinCosto: boolean;
  proveedorId: string | null;
  proveedor: string | null;
  // --- Compras V2 (D-626, bandera `comprasV2`): solo vienen con la bandera encendida ---
  /** Foto principal del producto. */
  imagen?: string | null;
  categorias?: string[];
  /** Lo que se necesita antes de redondear a la unidad de compra y al pedido mínimo. */
  cantidadNecesaria?: number;
  calculo?: CalculoCompraServidor;
  proveedorOrigen?: 'principal' | 'ultima_compra' | null;
  unidadCompra?: string | null;
  factorCompra?: number;
  pedidoMinimo?: number;
  referenciaProveedor?: string | null;
  opcionesProveedor?: OpcionProveedor[];
}

/** El cálculo de una fila tal como lo hizo el servidor. */
export interface CalculoCompraServidor {
  consumoDiario: number;
  coberturaObjetivoDias: number;
  diasEntrega: number;
  horizonteDias: number;
  proyeccion: number;
  existencia: number;
  yaPedido: number;
  necesidad: number;
  cantidad: number;
  factorCompra: number;
  pedidoMinimo: number;
  porFactor: boolean;
  porMinimo: boolean;
}

/** Un proveedor del producto, con SU costo y SU tiempo de entrega. */
export interface OpcionProveedor {
  proveedorId: string;
  nombre: string;
  esPrincipal: boolean;
  /** Por unidad base, no por caja. */
  costoCompra: number;
  diasEntrega: number;
  origenDeLosDias: 'observado' | 'acordado' | 'supuesto';
  unidadCompra: string | null;
  factorCompra: number;
  pedidoMinimo: number;
  referenciaProveedor: string | null;
}

/** Un aviso de la sugerencia con los productos a corregir y dónde hacerlo. */
export interface AvisoReposicion {
  codigo: 'sin_costo' | 'sin_proveedor' | 'saldo_negativo' | 'salidas_sin_motivo' | 'sin_venta';
  texto: string;
  total: number;
  productos: { productoId: string; referencia: string | null; nombre: string | null; idBodega: string | null; detalle: string | null }[];
  enlace: { texto: string; ruta?: string; filtro?: 'sin_costo' | 'sin_proveedor' };
}

export interface FilaProduccion {
  productoId: string;
  referencia: string | null;
  nombre: string | null;
  idBodega: string;
  saldo: number;
  consumoDiario: number;
  coberturaDias: number | null;
  sugerido: number;
  horizonteDias: number;
  diasEntrega: number;
  urgente: boolean;
  imagen?: string | null;
  categorias?: string[];
  calculo?: CalculoCompraServidor;
}

export interface SugerenciaProduccion {
  company: string;
  idBodega: string | null;
  ventanaDias: number;
  coberturaObjetivoDias: number;
  diasProduccion: number;
  diasProduccionSupuesto: boolean;
  filas: FilaProduccion[];
  resumen: { sugeridos: number; urgentes: number; cubiertos: number; sinDemandaRegistrada: number };
  advertencias: string[];
}

export interface ResultadoGenerarBorradores {
  creadas: { id: string; proveedorId: string; proveedor: string; idBodega: string; productos: number; total: number }[];
  yaExistian: { id: string; proveedorId: string; proveedor: string | null; idBodega: string }[];
  sinProveedor: { productoId: string; referencia: string | null; nombre: string | null; idBodega: string }[];
  omitidos: { productoId: string | null; motivo: string }[];
  fallidas: { proveedorId: string; idBodega: string; code: string | null; message: string }[];
}

export interface ResultadoCostoEnLinea {
  success: boolean;
  aplicado: boolean;
  motivo?: string;
  destino: 'general' | 'principal' | 'alternativo';
  costoAnterior: number;
  costoNuevo: number;
  requiereAviso?: boolean;
  deltaPct?: number | null;
  afectaVigente?: boolean;
  creoRelacion?: boolean;
  costoVigente?: number;
}

export interface RelacionProductoProveedor {
  id: string;
  productoId: string;
  proveedorId: string;
  proveedorNombre?: string | null;
  costoCompra: number;
  factorCompra: number;
  unidadCompra?: string | null;
  pedidoMinimo: number;
  diasEntrega: number | null;
  referenciaProveedor?: string | null;
  esPrincipal: boolean;
  esPrimero?: boolean;
  /** El costo del proveedor principal es también el del producto: dice si ese también cambió. */
  cambioCostoProducto?: boolean;
}

/** Condiciones de un proveedor para un producto (D-876). `diasEntrega` e `ivaCompra` en null se borran. */
export interface CondicionesProveedor {
  costoCompra?: number;
  moneda?: 'COP' | 'USD';
  /** Solo en dólares: el valor y la tasa. El servidor deja `costoCompra` en pesos. */
  costoMoneda?: number;
  tasaCambio?: number;
  ivaCompra?: number | null;
  factorCompra?: number;
  unidadCompra?: string;
  pedidoMinimo?: number;
  diasEntrega?: number | null;
  referenciaProveedor?: string;
}

// --- Productos y proveedores (D-826) ---

export interface FiltrosProductosProveedores {
  q?: string;
  categoria?: string;
  marca?: string;
  estado?: '' | 'activos' | 'inactivos';
  proveedorId?: string;
  rol?: 'principal' | 'cualquiera';
  sinProveedor?: boolean;
  offset?: number;
  limite?: number;
}

/** Un proveedor dentro de una fila. Sin permiso de costos no trae `costoCompra`. */
export interface ProveedorDeProducto {
  proveedorId: string;
  proveedorNombre: string | null;
  esPrincipal: boolean;
  referenciaProveedor: string | null;
  diasEntrega: number | null;
  unidadCompra: string | null;
  pedidoMinimo?: number;
  ivaCompra?: number | null;
  costoCompra?: number | null;
  moneda?: 'COP' | 'USD';
  costoMoneda?: number | null;
  tasaCambio?: number | null;
  /** Cuándo cambió el costo por última vez. */
  costoActualizadoEn?: string | null;
}

export interface FilaProductoProveedores {
  productoId: string;
  referencia: string | null;
  nombre: string | null;
  categoria: string | null;
  marca?: string | null;
  activo: boolean;
  principal: ProveedorDeProducto | null;
  secundarios: ProveedorDeProducto[];
}

export interface TableroProductosProveedores {
  total: number;
  offset: number;
  limite: number;
  marcas?: string[];
  filas: FilaProductoProveedores[];
  /** Ticket 1733: si la sesión puede ver costos. Sin este permiso no se ofrece pasar el costo del proveedor al producto. */
  puedeVerCostos?: boolean;
}

/** Quién surte cada producto, solo con nombres (sin costos): para las columnas de proveedor del Excel de Productos. */
export interface ResumenProveedoresPorProducto {
  productos: Record<string, { principal: string; secundarios: string[] }>;
}

/** Una fila de la asignación masiva o del Excel: producto por id o referencia; proveedor por id, NIT o nombre. */
export interface FilaAsignacionProveedor {
  productoId?: string;
  referencia?: string;
  proveedorId?: string;
  proveedor?: string;
  rol: 'principal' | 'secundario';
  datos?: CondicionesProveedor;
}

export type AccionAsignacion = 'agregar' | 'agregar_principal' | 'cambiar_principal' | 'actualizar' | 'ya_estaba' | 'error';

export interface PasoAsignacion {
  fila: number;
  productoId?: string;
  referencia: string | null;
  proveedorId?: string;
  proveedorNombre?: string | null;
  accion: AccionAsignacion;
  quedaPrincipal?: boolean;
  /** La fila trae un costo distinto. Con `quedaPrincipal`, también cambia el del producto. */
  cambiaCosto?: boolean;
  error?: string;
  mensaje?: string;
  aplicado?: boolean;
}

export interface ResultadoAsignacionMasiva {
  simulado: boolean;
  resumen: Record<AccionAsignacion, number>;
  productos: number;
  fallidos?: number;
  plan: PasoAsignacion[];
}

export interface ResumenReposicion {
  sugeridos: number;
  urgentes: number;
  sinCosto: number;
  sinProveedor: number;
  valorEstimado: number;
  cubiertos: number;
  /** Productos que no se pudieron proyectar por no registrar salidas. */
  sinDemandaRegistrada: number;
  /** Se fabrican, no se compran. */
  seProducen: number;
  conDiasDeEntregaSupuestos: number;
}

export interface SugerenciaReposicion {
  company: string;
  idBodega: string | null;
  ventanaDias: number;
  coberturaObjetivoDias: number;
  confianza: string | null;
  filas: FilaReposicion[];
  resumen: ResumenReposicion;
  advertencias: string[];
  /** Compras V2: avisos con la lista de productos y el enlace para corregirlos. */
  avisos?: AvisoReposicion[];
  comprasV2?: boolean;
  /** Compras V2: ¿esta sesión puede escribir costos? */
  puedeEditarCostos?: boolean;
}

export interface FacturaOrden {
  numero: string;
  valor: number;
  fecha: string | null;
  vence?: string | null;
  registradaPor?: string;
}

/** Un producto del comercio que Katuq reconoció, o sugiere, para una línea de la factura (D-873). */
export interface ProductoReconocido { productoId: string; referencia: string | null; nombre: string | null; }

export interface LineaFacturaLeida {
  codigo: string | null;
  descripcion: string | null;
  cantidad: number | null;
  unidad?: string | null;
  /** Si se cobra por caja o paquete: cuántas unidades trae cada uno. */
  porEmpaque?: number | null;
  subtotal: number | null;
  ivaPct: number;
  /** Null = no se reconoció: lo escoge la persona. */
  producto: ProductoReconocido | null;
  sugeridos: ProductoReconocido[];
  /** El costo por unidad quedó muy lejos del actual: puede venir por caja. */
  costoRaro: boolean;
}

/** Lo que Katuq leyó de la factura y cómo cruza con lo que ya existe. No se ha guardado nada. */
export interface FacturaCompraLeida {
  fuente: 'xml' | 'pdf' | 'foto';
  factura: {
    proveedor: { nombre: string | null; nit: string | null };
    comprador: { nombre: string | null; nit: string | null };
    numero: string | null; fecha: string | null; vence: string | null; moneda: string; flete: number; total: number | null; dudas: string[];
  };
  proveedor: { id: string; nombre: string; nit: string | null; activo: boolean } | null;
  lineas: LineaFacturaLeida[];
  repetida: { ordenId: string } | null;
  /** Donde se le recibió la última vez a este proveedor. */
  bodegaHabitual: string | null;
  ordenesAbiertas: { id: string; idBodega: string; estado: string; productos: number; creada: string | null; total: number }[];
  otroComprador: boolean;
}

export interface FacturaCompraRevisada {
  proveedor: { id?: string; nombre?: string; nit?: string };
  factura: { numero: string; fecha?: string; vence?: string; total: number };
  /** Si la factura es de una orden que ya existía. */
  ordenId?: string;
  bodega?: string;
  flete?: number;
  otrosCostos?: number;
  lineas?: { productoId: string; cantidad: number; subtotal: number; ivaPct: number; codigoProveedor: string | null; descripcionProveedor: string | null }[];
}

export interface PagoOrden {
  valor: number;
  fecha: string | null;
  medio?: string | null;
  /** Opcional: un anticipo se paga antes de que exista la factura. */
  factura?: string | null;
}

export interface CuentaOrden {
  pedido: number;
  recibido: number;
  /** IVA de lo recibido. No entra al costo del producto: es descontable. */
  iva?: number;
  /** Flete y otros costos, en la proporción de lo que ya llegó. */
  adicionales?: number;
  /** Lo que el proveedor puede cobrar por lo entregado: mercancía + IVA + flete. */
  esperado?: number;
  /** Lo que se le devolvió, en plata: debería volver como nota crédito. */
  devuelto?: number;
  facturado: number;
  porFacturar: number;
  facturadoDeMas: boolean;
  facturas: number;
  pagado?: number;
  porPagar?: number;
  pagadoDeMas?: boolean;
  pagos?: number;
}

export type EstadoOrdenCompra = 'borrador' | 'abierta' | 'parcial' | 'recibida' | 'anulada';

export interface LineaOrdenCompra {
  productoId: string;
  referencia: string | null;
  descripcion: string | null;
  cantidad: number;
  recibido: number;
  /** Devuelto al proveedor. Deja de contar como recibido, pero no se borra. */
  devuelto?: number;
  costoUnitario: number;
  /** Porcentaje. Solo para saber cuánto va a facturar el proveedor. */
  ivaPct?: number;
}

export interface CumplimientoProveedor {
  proveedorId: string | null;
  nombre: string;
  ordenes: number;
  entregadas: number;
  /** Órdenes puestas y todavía sin recibir. No son incumplimiento. */
  sinRecibir: number;
  /** null = todavía no ha entregado nada; no es cero. */
  diasPromedio: number | null;
  diasPeor: number | null;
  /** Solo con dos o más entregas: con una hay anécdota, no comportamiento. */
  diasObservados: number | null;
  completitudPromedio: number | null;
  completas: number;
  conDevolucion: number;
}

export interface PrecioProveedor {
  proveedorId: string | null;
  proveedor: string;
  compras: number;
  unidades: number;
  ultimoCosto: number;
  ultimaFecha: string | null;
  mejorCosto: number;
  peorCosto: number;
}

export interface PreciosDeProducto {
  productoId: string;
  proveedores: PrecioProveedor[];
  resumen: {
    proveedoresDistintos: number;
    comprasRegistradas: number;
    masBarato: { proveedor: string; costo: number } | null;
    masCaro: { proveedor: string; costo: number } | null;
    diferencia: number;
    diferenciaPct: number;
    /** false = un solo proveedor: no hay con qué comparar. */
    comparable: boolean;
  };
}

export interface PendienteOrdenCompra {
  productoId: string;
  referencia: string | null;
  pedido: number;
  recibido: number;
  /** Lo que se le devolvió al proveedor. */
  devuelto?: number;
  pendiente: number;
  /** Lo que el proveedor mandó de más. */
  excedente: number;
}

export interface OrdenCompra {
  id: string;
  idBodega: string;
  proveedor: { nombre: string; nit: string | null };
  /** Presente cuando la orden se creó eligiendo del maestro. */
  proveedorId?: string | null;
  facturas?: FacturaOrden[];
  pagos?: PagoOrden[];
  /** Lo que costó traer la mercancía, aparte del producto. */
  flete?: number;
  otrosCostos?: number;
  cuenta?: CuentaOrden;
  lineas: LineaOrdenCompra[];
  pendientes?: PendienteOrdenCompra[];
  estado: EstadoOrdenCompra;
  total: number;
  observaciones: string | null;
  creadoPor?: string;
  createdAt?: any;
}

export type CriterioConteo = 'valor' | 'movimiento' | 'sin_contar' | 'ubicacion' | 'todo';
export type EstadoConteo = 'abierta' | 'contada' | 'aplicada' | 'cancelada';

export interface LineaConteo {
  productoId: string;
  referencia: string | null;
  /** Ticket 1034: nombre del producto (el operario cuenta por nombre, no por id). */
  nombre?: string | null;
  ubicacion: string | null;
  /** Ticket 1690: marca y familia del producto, para filtrar el conteo. */
  marca?: string | null;
  categoria?: string | null;
  subcategoria?: string | null;
  /** Lo que el sistema dice que debería haber. */
  esperado: number;
  /** Lo que el operario contó. null = todavía no lo ha contado. */
  contado: number | null;
  diferencia?: number | null;
  estado?: 'exacta' | 'sobra' | 'falta' | 'sin_contar';
}

export interface ResumenConteo {
  lineas: number;
  contadas: number;
  sinContar: number;
  exactas: number;
  conDiferencia: number;
  /** Exactitud por líneas que coinciden (IRA). null si no se ha contado nada. */
  exactitud: number | null;
  unidadesSobran: number;
  unidadesFaltan: number;
}

export interface AjustePropuesto {
  productoId: string;
  referencia: string | null;
  ubicacion: string | null;
  cantidadAnterior: number;
  cantidadNueva: number;
  diferencia: number;
}

export interface SesionConteo {
  id: string;
  idBodega: string;
  criterio: CriterioConteo;
  estado: EstadoConteo;
  lineas?: LineaConteo[];
  resumen: ResumenConteo;
  ajustesPropuestos?: AjustePropuesto[];
  /** Cuántas diferencias ya ajustó un intento anterior (ticket 1701). */
  ajustesAplicados?: number;
  creadoPor?: string;
  createdAt?: any;
}

/** Una ubicación del catálogo de la bodega. */
export interface UbicacionCatalogo {
  codigo: string;
  zona: string;
  estante: string | null;
  posicion: string | null;
  nivel: string | null;
  descripcion: string | null;
  activa: boolean;
}

export interface ProductoEnUbicacion {
  productoId: string;
  referencia: string | null;
  /** Nombre del producto. Lo resuelve el backend (ticket 1034): el mapa de la
   *  bodega mostraba solo el código y el operario no sabía qué estaba mirando.
   *  Puede venir null si el producto ya no existe en el catálogo. */
  nombre: string | null;
  cantidad: number;
  ubicacion: string | null;
}

export interface UbicacionConProductos extends UbicacionCatalogo {
  productos: ProductoEnUbicacion[];
}

export interface UbicacionesBodegaResponse {
  idBodega: string;
  nombre: string;
  ubicaciones: UbicacionConProductos[];
  /** Usadas por el inventario pero no dadas de alta en el catálogo. */
  fueraDeCatalogo: { codigo: string; productos: ProductoEnUbicacion[] }[];
  sinUbicar: ProductoEnUbicacion[];
  resumen: {
    ubicacionesDefinidas: number;
    ubicacionesOcupadas: number;
    productosUbicados: number;
    productosSinUbicar: number;
  };
}

/** Una fila de disponibilidad: el mismo producto visto de tres maneras. */
export interface FilaDisponibilidad {
  productoId: string;
  referencia: string | null;
  idBodega: string;
  /** Lo que se puede vender (el saldo, nunca negativo). */
  disponible: number;
  /** Vendido que sigue en el estante porque el pedido no ha salido. */
  comprometido: number;
  /** Lo que un operario contaría hoy: disponible + comprometido. */
  fisicoEsperado: number;
  /** Unidades vendidas sin respaldo (saldo negativo). */
  deudaDeRegistro: number;
  sobrecomprometido: boolean;
  /** Hay compromiso pero ni siquiera existe fila de inventario. */
  sinFilaDeInventario?: boolean;
}

export interface ResumenDisponibilidadBodega {
  skus: number;
  disponible: number;
  comprometido: number;
  fisicoEsperado: number;
  sobrecomprometidos: number;
  skusConCompromiso: number;
}

export interface DisponibilidadBodega {
  idBodega: string;
  resumen: ResumenDisponibilidadBodega;
  filas: FilaDisponibilidad[];
}

export interface DisponibilidadResponse {
  company: string;
  pedidosAbiertos: number;
  advertencias: string[];
  bodegas: DisponibilidadBodega[];
}

/** Fila de indicadores: un producto en una bodega. */
export interface IndicadorProducto {
  productoId: string;
  referencia: string | null;
  nombre: string | null;
  idBodega: string;
  /** Saldo contable para efectos del informe (los negativos cuentan como 0). */
  saldo: number;
  /** Saldo tal como está guardado, incluido el negativo. */
  saldoReal: number;
  saldoNegativo: boolean;
  demandaNeta: number;
  consumoDiario: number;
  /** null = sin demanda en la ventana; no es cero. */
  coberturaDias: number | null;
  coberturaTopeada: boolean;
  rotacionAnual: number | null;
  inmovilizado: boolean;
  costoUnitario: number;
  sinCosto: boolean;
  valorCosto: number;
}

export interface ResumenIndicadoresBodega {
  skus: number;
  unidades: number;
  valorCosto: number;
  sinExistencias: number;
  coberturaBaja: number;
  inmovilizados: number;
  valorInmovilizado: number;
  demandaNeta: number;
  coberturaDiasBodega: number | null;
  coberturaTopeada: boolean;
  rotacionAnualBodega: number | null;
  skusSinCosto: number;
  unidadesSinCosto: number;
  skusEnNegativo: number;
}

export interface IndicadoresBodega {
  idBodega: string;
  resumen: ResumenIndicadoresBodega;
  filas: IndicadorProducto[];
}

export interface IndicadoresInventarioResponse {
  company: string;
  ventana: { dias: number; desde: string; hasta: string };
  /** 'exacta' solo si todo tiene costo y toda salida tiene motivo. */
  confianza: 'exacta' | 'parcial';
  advertencias: string[];
  coberturaBajaDias: number;
  bodegas: IndicadoresBodega[];
}

/**
 * Interfaz para producto en vista consolidada de inventario
 */
export interface PrecioPorTipoClienteResp {
  tipoClienteId: string;
  tipoClienteNombre: string;
  precioConIva: number;
}

export interface ProductoConsolidado {
  id: string;
  referencia: string;
  nombre: string;
  /** Ticket 1062: familia del producto (ruta guardada en el producto). */
  categoria?: string;
  subcategoria?: string;
  imagen: string | null;
  precio: number;
  precioSinIva: number;
  /** Costo unitario de compra (importado desde fulfillment / Aliaddo) */
  costoUnitario?: number;
  /** Costo alternativo si backend decide exponer objeto histórico/último costo. */
  costo?: {
    costoUnitario?: number;
    valor?: number;
    fechaVigencia?: string;
    fuente?: string;
  };
  /** Precios por tipo de cliente (lista de precios activa). */
  preciosPorTipoCliente?: PrecioPorTipoClienteResp[];
  inventariable: boolean;
  stockPorBodega: { [bodegaId: string]: number };
  stockTotal: number;
  /** Valor total a costo del producto (costoUnitario * stockTotal) */
  valorCostoTotal?: number;
  fulfillmentId: string | null;
  fulfillmentProvider: string | null;
  /** Fuente del costo: aliaddo-api | prindel-excel | manual | null. */
  costoFuente?: string | null;
  // Campos para UI
  expanded?: boolean;
  fulfillmentLoading?: boolean;
  fulfillmentStock?: { [warehouseId: string]: number };
  fulfillmentWarehouses?: any[];
}

/** Tipo de cliente (lista de precios) activo del comercio. */
export interface TipoClienteResp {
  id: string;
  nombre: string;
  [key: string]: any;
}

/**
 * Interfaz para métricas globales de una bodega
 */
export interface MetricasBodega {
  valorTotal: number;
  /** Ticket 1063: el mismo valor, con el precio SIN IVA. */
  valorTotalSinIva?: number;
  /** Valor a costo del inventario (suma de costoUnitario * stock) */
  valorCostoTotal?: number;
  /** Valor venta por cada tipo de cliente { tipoClienteId → total }. */
  valorPorTipoCliente?: { [tipoClienteId: string]: number };
  /** Margen estimado en pesos: valorTotal - valorCostoTotal */
  margenEstimado?: number;
  totalUnidades: number;
  totalProductos: number;
  productosSinStock: number;
  productosBajoStock: number;
  // Métricas adicionales
  coberturaCatalogo: number;      // % de SKUs con stock
  valorPromedioPorSKU: number;    // Valor promedio
  porcentajeInventario: number;   // % del total
}

/**
 * Interfaz para bodega en vista consolidada
 */
export interface BodegaConsolidada {
  id: string;
  docId: string;
  nombre: string;
  tipo: string;
  fulfillmentId: string | null;
  fulfillmentProvider: string | null;
  metricas?: MetricasBodega;
}

/**
 * Interfaz para totales globales del inventario
 */
export interface TotalesGlobales {
  stockAlerts?: {
    threshold: number;
    productosEvaluados: number;
    productosSinDatos: number;
    productosSinStock: number;
    productosBajoStock: number;
    productosConStock: number;
  };
  valorTotal: number;
  /** Ticket 1063: el mismo valor, con el precio SIN IVA. */
  valorTotalSinIva?: number;
  /** Valor a costo total del inventario */
  valorCostoTotal?: number;
  /** Valor venta global por cada tipo de cliente. */
  valorPorTipoCliente?: { [tipoClienteId: string]: number };
  /** Margen estimado global: valorTotal - valorCostoTotal */
  margenEstimado?: number;
  totalUnidades: number;
  totalProductos: number;        // SKUs únicos con stock
  totalSKUsCatalogo: number;     // Total SKUs inventariables
}

/**
 * Totales calculados sobre el subconjunto filtrado (cuando hay filtros activos).
 * `porBodega` mapea idBodega → unidades en esa bodega para los productos filtrados.
 */
export interface TotalesFiltrados {
  totalUnidades: number;
  totalProductos: number;
  productosSinStock: number;
  productosBajoStock: number;
  porBodega: { [bodegaId: string]: number };
  valorTotal?: number;
  valorTotalSinIva?: number;
  valorCostoTotal?: number;
  valorPorTipoCliente?: { [tipoClienteId: string]: number };
}

/**
 * Interfaz para respuesta del endpoint consolidado
 */
export interface InventarioConsolidadoResponse {
  success: boolean;
  productos: ProductoConsolidado[];
  bodegas: BodegaConsolidada[];
  /** Tipos de cliente activos del comercio (lista de precios). */
  tiposCliente: TipoClienteResp[];
  totalProductos: number;
  estadisticas: {
    totalStock: number;
    productosSinStock: number;
    productosBajoStock: number;
  };
  totalesGlobales: TotalesGlobales;
  totalesFiltrados?: TotalesFiltrados | null;
  pagination: {
    limit: number;
    currentPage?: number;
    totalPages?: number;
    totalItems?: number;
    returned: number;
    hasMore: boolean;
    lastDoc: string | null;
  };
}

export type InventarioCorteEstado = 'certified' | 'ambiguous' | 'incomplete';
/** Lo que ve el comercio: si la cantidad cuadra con los movimientos, es una cuenta aproximada o no se pudo calcular. */
export type InventarioCorteConfianza = 'confirmada' | 'estimada' | 'sin_dato';

export interface InventarioCorteFila {
  key: string;
  productId: string | null;
  referencia: string;
  nombre: string;
  idBodega: string | null;
  bodegaNombre: string;
  anchorQuantity: number | null;
  quantityAtCutoff: number | null;
  quantityMode: 'chained' | 'estimate';
  status: InventarioCorteEstado;
  confianza?: InventarioCorteConfianza;
  explicacion?: string;
  causes: string[];
  warnings: string[];
  movementCount: number;
}

export interface InventarioCorteResponse {
  success: boolean;
  company: string;
  timezone: 'America/Bogota';
  mode: string;
  snapshotConsistency: 'ATOMIC_VERIFIED' | 'SEQUENTIAL_LIVE_READ';
  cutoffAt: string;
  anchorAt: string;
  anchorVerified: boolean;
  certifiedFrom: string | null;
  minimumCertifiableAt: string | null;
  certified: boolean;
  statusCounts: Record<InventarioCorteEstado, number>;
  causeCounts: { [cause: string]: number };
  coverage: {
    rows: number;
    filteredRows: number;
    movementsAfterCutoff: number;
    movementsWithBeforeAfter: number;
    movementsWithoutDate: number;
    sourceReads: {
      inventory: number;
      inventoryMovement: number;
      products: number;
      warehouses: number;
    };
  };
  rows: InventarioCorteFila[];
  pagination: {
    limit: number;
    returned: number;
    total: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
}

@Injectable({
  providedIn: 'root'
})
export class InventarioService {
  private apiUrl = environment.urlApi + '/v1';
  private firebaseApiUrl = '';

  constructor(private http: HttpClient) { }

  private createOperationKey(scope: string): string {
    return `${scope}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }

  /**
   * Registra un movimiento de inventario en el sistema
   * @param movimientos Lista de movimientos de inventario
   * @returns Observable con el resultado de la operación
   */
  registrarMovimientoInventario(movimientos: MovimientoInventario[]): Observable<any> {
    const url = `${this.apiUrl}/inventory/movimientos`;
    const headers = new HttpHeaders({
      'Content-Type': 'application/json'
    });

    return this.http.post(url, { movimientos }, { headers });
  }

  /**
   * Ingresa productos al inventario
   * @param bodegaId ID de la bodega
   * @param productos Lista de productos a ingresar
   * @param tipoMovimiento Tipo de movimiento de inventario
   * @returns Observable con el resultado de la operación
   */
  /** Qué comprar ya, capital parado y avisos, calculado en el servidor. No gasta cupo de IA (D-401). */
  getInventoryInsights(dias: number = 30, idBodega?: string, conPlan = false): Observable<RespuestaInsights> {
    let params = new HttpParams().set('dias', String(dias));
    if (idBodega) params = params.set('idBodega', idBodega);
    if (conPlan) params = params.set('plan', '1');
    return this.http.get<RespuestaInsights>(`${this.apiUrl}/inventory/insights`, { params });
  }

  /** Lo mismo, más las frases de Opttia. Consume un mensaje del cupo de chat. */
  explicarInventoryInsights(dias: number = 30, idBodega?: string): Observable<RespuestaInsights> {
    return this.http.post<RespuestaInsights>(`${this.apiUrl}/inventory/insights/explicar`, { dias, idBodega: idBodega || null });
  }

  quitarProductoSinStock(productoId: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/inventory/quitar-sin-stock/${productoId}`);
  }

  ingresarProductos(
    bodegaId: string,
    productos: any[],
    tipoMovimiento: TipoMovimientoInventario,
    observaciones: string,
    operationKey: string = this.createOperationKey('manual-inventory')
  ): Observable<any> {
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'x-idempotency-key': operationKey
    });

    // Un producto usa la ruta individual; varios conservan la ruta de lote.
    // El backend decide por empresa si corre legacy, sombra o transaccional.
    if (productos.length === 1) {
      const producto = productos[0];
      return this.http.post(`${this.apiUrl}/inventory/ingresar`, {
        bodegaId,
        productoId: producto.productoId,
        cantidad: producto.cantidad,
        tipoMovimiento,
        observaciones,
        ordenCompraId: producto.ordenCompraId || null,
        operationKey
      }, { headers });
    }

    const url = `${this.apiUrl}/inventory/ingresar-multiples`;
    return this.http.post(url, {
      bodegaId,
      productos,
      tipoMovimiento,
      observaciones,
      operationKey
    }, { headers });
  }

  /**
   * Obtiene el historial de movimientos de un producto
   * @param productId ID del producto
   * @returns Observable con el historial de movimientos
   */
  obtenerHistorialMovimientos(productId: string): Observable<{
    movimientos: MovimientoInventario[];
    lastDoc: string | null;
    hasMore: boolean;
  }> {
    const url = `${this.apiUrl}/inventory/historial/producto/${encodeURIComponent(productId)}`;

    return this.http.get<{
      movimientos: MovimientoInventario[];
      lastDoc: string | null;
      hasMore: boolean;
    }>(url);
  }

  /**
   * Obtiene el historial de movimientos por bodega
   * @param bodegaId ID de la bodega
   * @returns Observable con el historial de movimientos
   */
  obtenerMovimientosPorBodega(bodegaId: string): Observable<{
    movimientos: MovimientoInventario[];
    lastDoc: string | null;
    hasMore: boolean;
  }> {
    const url = `${this.apiUrl}/inventory/historial/bodega/${encodeURIComponent(bodegaId)}`;

    return this.http.get<{
      movimientos: MovimientoInventario[];
      lastDoc: string | null;
      hasMore: boolean;
    }>(url);
  }

  /**
   * Obtener el inventario actual por bodega
   * @deprecated Usar obtenerInventarioConsolidado() para la nueva vista consolidada
   * @param bodegaId ID de la bodega
   * @returns Observable con el inventario actual
   */
  obtenerInventarioPorBodega(bodegaId: string): Observable<any> {
    const url = `${this.apiUrl}/inventory/bodega/${bodegaId}?loadAll=true`;

    return this.http.get<any>(url);
  }

  /**
   * Obtener inventario consolidado - todos los productos con stock por bodega
   * Diseñado para la vista consolidada de inventarios (sin selector de bodega)
   * 
   * @param options Opciones de paginación y filtro
   * @returns Observable con productos, bodegas y estadísticas
   */
  /**
   * Exporta el inventario consolidado a Excel (.xlsx) respetando los filtros activos.
   * Devuelve un Blob para descarga directa desde el browser.
   */
  exportarInventarioExcel(options: {
    bodega?: string;
    linkedToFulfillment?: string;
    search?: string;
    stockFilter?: string;
    onlyWithStock?: boolean;
    soloInventariables?: boolean;
    fechaCorte?: string;
    status?: InventarioCorteEstado;
    confianza?: InventarioCorteConfianza;
    categoria?: string;
    subcategoria?: string;
  } = {}): Observable<Blob> {
    let params = new HttpParams();
    if (options.bodega) params = params.set('bodega', options.bodega);
    if (options.linkedToFulfillment) params = params.set('linkedToFulfillment', options.linkedToFulfillment);
    if (options.search) params = params.set('search', options.search);
    if (options.stockFilter) params = params.set('stockFilter', options.stockFilter);
    if (options.onlyWithStock !== undefined) params = params.set('onlyWithStock', String(options.onlyWithStock));
    if (options.soloInventariables !== undefined) params = params.set('soloInventariables', String(options.soloInventariables));
    if (options.fechaCorte) params = params.set('fechaCorte', options.fechaCorte);
    if (options.status) params = params.set('status', options.status);
    if (options.confianza) params = params.set('confianza', options.confianza);
    if (options.categoria) params = params.set('categoria', options.categoria);
    if (options.subcategoria) params = params.set('subcategoria', options.subcategoria);

    return this.http.get(`${this.apiUrl}/inventory/export-excel`, {
      params,
      responseType: 'blob',
    });
  }

  consultarInventarioCorte(options: {
    fechaCorte: string;
    bodega?: string;
    search?: string;
    status?: InventarioCorteEstado;
    limit?: number;
    cursor?: string;
    paginate?: boolean;
  }): Observable<InventarioCorteResponse> {
    let params = new HttpParams().set('fechaCorte', options.fechaCorte);
    if (options.bodega) params = params.set('bodega', options.bodega);
    if (options.search) params = params.set('search', options.search);
    if (options.status) params = params.set('status', options.status);
    if (options.limit) params = params.set('limit', String(options.limit));
    if (options.cursor) params = params.set('cursor', options.cursor);
    if (options.paginate !== undefined) params = params.set('paginate', String(options.paginate));

    return this.http.get<InventarioCorteResponse>(
      `${this.apiUrl}/inventory/cutoff-report`,
      { params },
    );
  }

  /**
   * Indicadores de bodega: cobertura en días, rotación, inmovilizados y
   * valorizado a costo. Read-only, derivado del libro de movimientos.
   */
  consultarIndicadoresInventario(options: {
    bodega?: string;
    dias?: number;
  } = {}): Observable<IndicadoresInventarioResponse> {
    let params = new HttpParams();
    if (options.bodega) params = params.set('bodega', options.bodega);
    if (options.dias) params = params.set('dias', String(options.dias));

    return this.http.get<IndicadoresInventarioResponse>(
      `${this.apiUrl}/inventory/kpi`,
      { params },
    );
  }

  /**
   * Disponible vs comprometido vs físico en estante. Read-only.
   */
  consultarDisponibilidad(options: { bodega?: string } = {}): Observable<DisponibilidadResponse> {
    let params = new HttpParams();
    if (options.bodega) params = params.set('bodega', options.bodega);

    return this.http.get<DisponibilidadResponse>(
      `${this.apiUrl}/inventory/disponibilidad`,
      { params },
    );
  }

  /** Mapa de ubicaciones de una bodega: catálogo, qué hay en cada una y qué falta ubicar. */
  consultarUbicaciones(bodega: string): Observable<UbicacionesBodegaResponse> {
    const params = new HttpParams().set('bodega', bodega);
    return this.http.get<UbicacionesBodegaResponse>(`${this.apiUrl}/inventory/ubicaciones`, { params });
  }

  /** Guarda el catálogo completo de ubicaciones de una bodega. */
  guardarUbicaciones(bodega: string, ubicaciones: UbicacionCatalogo[], forzar = false): Observable<any> {
    return this.http.put(`${this.apiUrl}/inventory/ubicaciones`, { bodega, ubicaciones, forzar });
  }

  /** Asigna (o quita, con null) el lugar donde vive un producto en una bodega. */
  asignarUbicacionProducto(bodega: string, productoId: string, ubicacion: string | null): Observable<any> {
    return this.http.put(`${this.apiUrl}/inventory/producto-ubicacion`, { bodega, productoId, ubicacion });
  }

  // --- Proveedores (dominio de compras) ---

  listarProveedores(options: { incluirInactivos?: boolean; busqueda?: string } = {}): Observable<{ proveedores: Proveedor[] }> {
    let params = new HttpParams();
    if (options.incluirInactivos) params = params.set('incluirInactivos', 'true');
    if (options.busqueda) params = params.set('busqueda', options.busqueda);
    return this.http.get<{ proveedores: Proveedor[] }>(`${this.apiUrl}/proveedores`, { params });
  }

  crearProveedor(datos: Partial<Proveedor> & { forzar?: boolean }): Observable<Proveedor> {
    return this.http.post<Proveedor>(`${this.apiUrl}/proveedores`, datos);
  }

  actualizarProveedor(id: string, datos: Partial<Proveedor>): Observable<Proveedor> {
    return this.http.put<Proveedor>(`${this.apiUrl}/proveedores/${id}`, datos);
  }

  desactivarProveedor(id: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/proveedores/${id}`);
  }

  /** Cuánto se le debe a cada proveedor: pedido, recibido y facturado. */
  consultarSaldoProveedores(): Observable<{ proveedores: SaldoProveedor[]; total: number; totalPorPagar?: number }> {
    return this.http.get<{ proveedores: SaldoProveedor[]; total: number }>(
      `${this.apiUrl}/ordenes-compra/saldo-proveedores`,
    );
  }

  /** Lee la factura del proveedor (PDF, foto, XML o ZIP) y la cruza con proveedores y productos. No guarda nada. */
  leerFacturaCompra(archivo: string): Observable<FacturaCompraLeida> {
    return this.http.post<FacturaCompraLeida>(`${this.apiUrl}/ordenes-compra/factura/leer`, { archivo });
  }

  /** Guarda la factura ya revisada como compra con su cuenta por pagar. No mueve inventario. */
  guardarFacturaCompra(cuerpo: FacturaCompraRevisada): Observable<{ id: string; nueva: boolean }> {
    return this.http.post<{ id: string; nueva: boolean }>(`${this.apiUrl}/ordenes-compra/factura`, cuerpo);
  }

  /** Anota la factura del proveedor sobre una orden. No mueve inventario. */
  registrarFacturaOrden(id: string, factura: { numero: string; valor: number; fecha?: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/ordenes-compra/${id}/factura`, factura);
  }

  /** Qué comprar, cuánto y a quién. Solo lee: la orden la crea una persona. */
  sugerenciaReposicion(opciones: { bodega?: string; dias?: number; cobertura?: number } = {}): Observable<SugerenciaReposicion> {
    let params = new HttpParams();
    if (opciones.bodega) params = params.set('bodega', opciones.bodega);
    if (opciones.dias) params = params.set('dias', String(opciones.dias));
    if (opciones.cobertura) params = params.set('cobertura', String(opciones.cobertura));
    return this.http.get<SugerenciaReposicion>(`${this.apiUrl}/ordenes-compra/sugerencia`, { params });
  }

  // --- Compras V2 (D-626, bandera `comprasV2`) ---

  /** Qué producir: lo marcado para producción con la misma lógica de Qué comprar. Solo lee. */
  sugerenciaProduccion(opciones: { bodega?: string; dias?: number; cobertura?: number; diasProduccion?: number } = {}): Observable<SugerenciaProduccion> {
    let params = new HttpParams();
    if (opciones.bodega) params = params.set('bodega', opciones.bodega);
    if (opciones.dias) params = params.set('dias', String(opciones.dias));
    if (opciones.cobertura) params = params.set('cobertura', String(opciones.cobertura));
    if (opciones.diasProduccion !== undefined) params = params.set('diasProduccion', String(opciones.diasProduccion));
    return this.http.get<SugerenciaProduccion>(`${this.apiUrl}/ordenes-compra/produccion`, { params });
  }

  /** «Generar órdenes de compra»: un borrador por proveedor y bodega. No mueve inventario. */
  generarBorradoresCompra(cuerpo: {
    items: { productoId: string; referencia?: string; descripcion?: string; idBodega: string; cantidad: number; costoUnitario?: number; proveedorId?: string }[];
    cobertura?: number;
    /** Una clave por pulsación: repetirla no duplica las órdenes. */
    generacionId: string;
  }): Observable<ResultadoGenerarBorradores> {
    return this.http.post<ResultadoGenerarBorradores>(`${this.apiUrl}/ordenes-compra/generar-borradores`, cuerpo);
  }

  /** Escribe el costo desde Qué comprar con la regla única de costos. Historial con origen «Qué comprar». */
  registrarCostoEnLinea(cuerpo: { productoId: string; costoUnitario: number; proveedorId?: string | null }): Observable<ResultadoCostoEnLinea> {
    return this.http.post<ResultadoCostoEnLinea>(`${this.apiUrl}/ordenes-compra/costo-en-linea`, cuerpo);
  }

  /** Asigna un proveedor a un producto (el primero queda como principal). */
  asignarProveedorAProducto(cuerpo: {
    productoId: string;
    proveedorId: string;
    datos?: CondicionesProveedor;
  }): Observable<RelacionProductoProveedor> {
    return this.http.put<RelacionProductoProveedor>(`${this.apiUrl}/ordenes-compra/producto-proveedor`, cuerpo);
  }

  // --- Productos y proveedores (D-826, ticket 1707; bandera `comprasV2`) ---

  /** Productos con su proveedor principal y sus secundarios, filtrados y paginados. Solo lee. */
  productosConProveedores(filtros: FiltrosProductosProveedores = {}): Observable<TableroProductosProveedores> {
    let params = new HttpParams();
    Object.entries(filtros).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== false) params = params.set(k, String(v));
    });
    return this.http.get<TableroProductosProveedores>(`${this.apiUrl}/ordenes-compra/productos-proveedores`, { params });
  }

  /** Los proveedores de un producto con sus condiciones. Solo lee. Sin permiso de costos no trae costos. */
  proveedoresDeProducto(productoId: string): Observable<{ relaciones: ProveedorDeProducto[]; puedeVerCostos?: boolean }> {
    const params = new HttpParams().set('producto', productoId);
    return this.http.get<{ relaciones: ProveedorDeProducto[]; puedeVerCostos?: boolean }>(`${this.apiUrl}/ordenes-compra/producto-proveedor`, { params });
  }

  /** Quién surte cada producto (solo nombres, sin costos), para las columnas de proveedor del Excel de Productos. Solo lee. */
  resumenProveedoresPorProducto(): Observable<ResumenProveedoresPorProducto> {
    return this.http.get<ResumenProveedoresPorProducto>(`${this.apiUrl}/ordenes-compra/producto-proveedor/resumen`);
  }

  /** Marca el proveedor principal de un producto. No cambia el costo del producto. */
  marcarProveedorPrincipal(productoId: string, proveedorId: string): Observable<{ cambiado: boolean }> {
    return this.http.put<{ cambiado: boolean }>(`${this.apiUrl}/ordenes-compra/producto-proveedor/principal`, { productoId, proveedorId });
  }

  /** Quita un proveedor de un producto (el principal, solo si es el único). */
  quitarProveedorDeProducto(productoId: string, proveedorId: string): Observable<{ quitado: boolean; quedan: number }> {
    const params = new HttpParams().set('productoId', productoId).set('proveedorId', proveedorId);
    return this.http.delete<{ quitado: boolean; quedan: number }>(`${this.apiUrl}/ordenes-compra/producto-proveedor`, { params });
  }

  /** Asignación masiva o importación: con `simular` devuelve el plan sin escribir. Nunca quita. */
  asignarProveedoresMasivo(filas: FilaAsignacionProveedor[], simular: boolean): Observable<ResultadoAsignacionMasiva> {
    return this.http.post<ResultadoAsignacionMasiva>(`${this.apiUrl}/ordenes-compra/producto-proveedor/masivo`, { filas, simular });
  }

  /** Un borrador pasa a orden abierta. No mueve inventario. */
  confirmarBorradorOrden(id: string): Observable<{ id: string; estado: EstadoOrdenCompra }> {
    return this.http.post<{ id: string; estado: EstadoOrdenCompra }>(`${this.apiUrl}/ordenes-compra/${id}/confirmar`, {});
  }

  /** Anota lo que se le devuelve al proveedor. La salida de stock va aparte. */
  registrarDevolucionOrden(
    id: string,
    devueltas: { productoId: string; cantidad: number }[],
    motivo?: string,
  ): Observable<any> {
    return this.http.post(`${this.apiUrl}/ordenes-compra/${id}/devolucion`, { devueltas, motivo });
  }

  /** Cuánto se demora de verdad cada proveedor y cuánto entrega completo. */
  cumplimientoProveedores(): Observable<{ proveedores: CumplimientoProveedor[] }> {
    return this.http.get<{ proveedores: CumplimientoProveedor[] }>(`${this.apiUrl}/ordenes-compra/cumplimiento`);
  }

  /** A quién y a cómo se le ha comprado un producto. */
  preciosDeProducto(productoId: string): Observable<PreciosDeProducto> {
    const params = new HttpParams().set('producto', productoId);
    return this.http.get<PreciosDeProducto>(`${this.apiUrl}/ordenes-compra/precios`, { params });
  }

  /** Anota que la plata salió. No mueve inventario ni cambia la factura. */
  registrarPagoOrden(id: string, pago: PagoOrden): Observable<{ cuenta: CuentaOrden }> {
    return this.http.post<{ cuenta: CuentaOrden }>(`${this.apiUrl}/ordenes-compra/${id}/pago`, pago);
  }

  // --- Órdenes de compra ---

  crearOrdenCompra(orden: {
    proveedor: { nombre: string; nit?: string };
    /** Del maestro. Si viene, el backend toma de ahí el nombre y el NIT. */
    proveedorId?: string;
    bodega: string;
    lineas: { productoId: string; referencia?: string; descripcion?: string; cantidad: number; costoUnitario?: number; ivaPct?: number }[];
    flete?: number;
    otrosCostos?: number;
    observaciones?: string;
  }): Observable<OrdenCompra> {
    return this.http.post<OrdenCompra>(`${this.apiUrl}/ordenes-compra`, orden);
  }

  listarOrdenesCompra(options: { bodega?: string; pendientes?: boolean } = {}): Observable<{ ordenes: OrdenCompra[] }> {
    let params = new HttpParams();
    if (options.bodega) params = params.set('bodega', options.bodega);
    if (options.pendientes !== undefined) params = params.set('pendientes', String(options.pendientes));
    return this.http.get<{ ordenes: OrdenCompra[] }>(`${this.apiUrl}/ordenes-compra`, { params });
  }

  obtenerOrdenCompra(id: string): Observable<OrdenCompra> {
    return this.http.get<OrdenCompra>(`${this.apiUrl}/ordenes-compra/${id}`);
  }

  /** Anota lo que llegó contra la orden. La entrada de stock va por su camino. */
  /**
   * Recibe mercancía en un solo paso: el servidor suma el inventario, deja el movimiento y anota
   * la orden juntos. Con la misma `operationKey`, un reintento no vuelve a sumar.
   */
  recibirOrden(id: string, recibidas: { productoId: string; cantidad: number }[], operationKey: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/ordenes-compra/${id}/recibir`, { recibidas, operationKey });
  }

  /** Devuelve al proveedor en un solo paso: sale del inventario y se anota la orden juntos. */
  devolverOrden(
    id: string,
    devueltas: { productoId: string; cantidad: number }[],
    motivo: string | undefined,
    operationKey: string,
  ): Observable<any> {
    return this.http.post(`${this.apiUrl}/ordenes-compra/${id}/devolver`, { devueltas, motivo, operationKey });
  }

  /** Aplica las diferencias de un conteo y lo cierra, en un solo paso del servidor. */
  aplicarConteo(id: string, operationKey: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/inventory/conteos/${id}/aplicar`, { operationKey });
  }

  registrarRecepcionOrden(id: string, recibidas: { productoId: string; cantidad: number }[]): Observable<any> {
    return this.http.put(`${this.apiUrl}/ordenes-compra/${id}/recepcion`, { recibidas });
  }

  anularOrdenCompra(id: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/ordenes-compra/${id}`);
  }

  // --- Conteos cíclicos ---

  /** Arma el conteo del día para una bodega según el criterio elegido. */
  crearConteo(bodega: string, criterio: CriterioConteo, tamano: number): Observable<SesionConteo> {
    return this.http.post<SesionConteo>(`${this.apiUrl}/inventory/conteos`, { bodega, criterio, tamano });
  }

  listarConteos(bodega?: string): Observable<{ sesiones: SesionConteo[] }> {
    let params = new HttpParams();
    if (bodega) params = params.set('bodega', bodega);
    return this.http.get<{ sesiones: SesionConteo[] }>(`${this.apiUrl}/inventory/conteos`, { params });
  }

  obtenerConteo(id: string): Observable<SesionConteo> {
    return this.http.get<SesionConteo>(`${this.apiUrl}/inventory/conteos/${id}`);
  }

  /** Guarda lo contado. No ajusta inventario. */
  registrarConteo(id: string, lineas: { productoId: string; contado: number | null }[]): Observable<any> {
    return this.http.put(`${this.apiUrl}/inventory/conteos/${id}`, { lineas });
  }

  cerrarConteo(id: string, aplicado: boolean): Observable<any> {
    return this.http.post(`${this.apiUrl}/inventory/conteos/${id}/cerrar`, { aplicado });
  }

  obtenerInventarioConsolidado(options: {
    limit?: number;
    page?: number;
    lastDoc?: string;
    soloInventariables?: boolean;
    includeMetrics?: boolean;
    stockFilter?: string;
    search?: string;
    bodega?: string;
    /** @deprecated Filtro legacy sobre bodegas warehouses.fulfillmentId. Usar linkedToFulfillment. */
    fulfillment?: string;
    /** 'con' = producto con costoFuente=aliaddo-api o integrations.fulfillment.id; 'sin' = ninguno. */
    linkedToFulfillment?: string;
    /** Ticket 1062: familia de producto. */
    categoria?: string;
    subcategoria?: string;
  } = {}): Observable<InventarioConsolidadoResponse> {
    let params = new HttpParams();

    if (options.limit) params = params.set('limit', options.limit.toString());
    if (options.page) params = params.set('page', options.page.toString());
    if (options.lastDoc) params = params.set('lastDoc', options.lastDoc);
    if (options.soloInventariables !== undefined) params = params.set('soloInventariables', options.soloInventariables.toString());
    if (options.includeMetrics !== undefined) params = params.set('includeMetrics', options.includeMetrics.toString());
    if (options.stockFilter) params = params.set('stockFilter', options.stockFilter);
    if (options.search) params = params.set('search', options.search);
    if (options.bodega) params = params.set('bodega', options.bodega);
    if (options.fulfillment) params = params.set('fulfillment', options.fulfillment);
    if (options.linkedToFulfillment) params = params.set('linkedToFulfillment', options.linkedToFulfillment);
    if (options.categoria) params = params.set('categoria', options.categoria);
    if (options.subcategoria) params = params.set('subcategoria', options.subcategoria);

    return this.http.get<InventarioConsolidadoResponse>(
      `${this.apiUrl}/inventory/consolidado`,
      { params }
    );
  }

  /** Ticket 1062: categorías y subcategorías que tienen los productos del inventario. */
  obtenerCategoriasInventario(): Observable<{
    success: boolean;
    categorias: { nombre: string; total: number; subcategorias: { nombre: string; total: number }[] }[];
    sinCategoria: number;
    valorSinCategoria: string;
  }> {
    return this.http.get<any>(`${this.apiUrl}/inventory/consolidado/categorias`);
  }

  getBodegas(): Observable<Bodega[]> {
    return this.http.get<Bodega[]>(`${this.apiUrl}/bodegas/all`);
  }

  /** Stock de un producto en TODAS las bodegas del comercio (popover de venta asistida). */
  getStockProductoEnBodegas(productoId: string): Observable<{
    productoId: string;
    stockTotal: number;
    bodegas: { idBodega: string; nombre: string; cantidad: number }[];
  }> {
    return this.http.get<{
      productoId: string;
      stockTotal: number;
      bodegas: { idBodega: string; nombre: string; cantidad: number }[];
    }>(`${this.apiUrl}/inventory/producto-bodegas/${encodeURIComponent(productoId)}`);
  }

  getProductosBodega(bodegaId: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/bodegas/${bodegaId}/productos`);
  }

  realizarTraslado(traslado: Traslado): Observable<any> {
    const operationKey =
      (traslado as any).operationKey || this.createOperationKey('inventory-transfer');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'x-idempotency-key': operationKey
    });
    return this.http.post(`${this.apiUrl}/inventory/traslados`, {
      ...traslado,
      operationKey
    }, { headers });
  }

  getHistorialMovimientos(filtros: {
    fechaInicio?: string;
    fechaFin?: string;
    bodegaId?: string;
    productoId?: string;
    tipo?: string;
    search?: string;
    limit?: number;
    lastDoc?: string;
    orderBy?: string;
    orderDirection?: 'asc' | 'desc';
  }): Observable<MovimientosResponse> {
    let params = new HttpParams();

    if (filtros.fechaInicio) {
      params = params.set('fechaInicio', filtros.fechaInicio);
    }
    if (filtros.fechaFin) {
      params = params.set('fechaFin', filtros.fechaFin);
    }
    if (filtros.bodegaId) {
      params = params.set('bodegaId', filtros.bodegaId);
    }
    if (filtros.productoId) {
      params = params.set('productoId', filtros.productoId);
    }
    if (filtros.limit) {
      params = params.set('limit', filtros.limit.toString());
    }
    if (filtros.lastDoc) {
      params = params.set('lastDoc', filtros.lastDoc);
    }
    if (filtros.orderBy) {
      params = params.set('orderBy', filtros.orderBy);
    }
    if (filtros.orderDirection) {
      params = params.set('orderDirection', filtros.orderDirection);
    }
    if (filtros.tipo) {
      params = params.set('tipo', filtros.tipo);
    }
    if (filtros.search) {
      params = params.set('search', filtros.search);
    }

    return this.http.get<MovimientosResponse>(`${this.apiUrl}/inventory/historial`, { params });
  }

  getProductos(pageSize: number = 100): Observable<any> {
    let params = new HttpParams();
    params = params.set('pageSize', pageSize.toString());
    return this.http.get(`${this.apiUrl}/productos/all`, { params });
  }

  /**
   * Búsqueda de productos sobre el catálogo completo (índice ligero en backend).
   * Busca por referencia o título, incluyendo productos inactivos
   * (un movimiento histórico puede ser de un producto descontinuado).
   */
  buscarProductosQuick(termino: string, limit: number = 30): Observable<any> {
    const params = new HttpParams()
      .set('q', termino)
      .set('searchBy', 'general')
      .set('incluirInactivos', 'true')
      .set('limit', limit.toString());
    return this.http.get(`${this.apiUrl}/productos/search/quick`, { params });
  }

  /**
   * Respaldo del escáner del POS.
   *
   * `/inventory/bodega/{id}?loadAll=true` trae como máximo 500 productos, así
   * que un código válido puede no estar entre los precargados. Este método
   * pregunta por ese código al catálogo completo. La respuesta viene enriquecida
   * con `stockPorBodega`, que es lo que debe usarse en el POS: `cantidadDisponible`
   * llega como stock TOTAL de todas las bodegas y vender contra ese número
   * permitiría despachar existencias de otra bodega.
   *
   * Solo productos activos (no se pasa incluirInactivos).
   */
  buscarCodigoParaPOS(
    codigo: string,
    searchBy: 'codigoBarras' | 'general' = 'codigoBarras',
    limit: number = 5
  ): Observable<any> {
    const params = new HttpParams()
      .set('q', codigo)
      .set('searchBy', searchBy)
      .set('limit', limit.toString());
    return this.http.get(`${this.apiUrl}/productos/search/quick`, { params });
  }

  getMovimientoDetalle(id: string): Observable<any> {
    return this.http.get(`${this.apiUrl}/movimiento/${id}`);
  }

  /**
   * Obtiene el inventario de un producto en todas las bodegas
   * @param productoId ID del producto
   * @returns Observable con el inventario en todas las bodegas
   */
  obtenerInventarioProducto(productoId: string): Observable<any[]> {
    const url = `${this.apiUrl}/inventory/producto/${productoId}`;
    return this.http.get<any[]>(url);
  }

  /**
   * Elimina FÍSICAMENTE todo el inventario de un comercio
   * ⚠️ OPERACIÓN DESTRUCTIVA - USO ADMINISTRATIVO/DESARROLLO
   * @param confirmCompanyName Nombre del comercio para confirmar
   */
  deleteAllInventoryByCompany(confirmCompanyName: string): Observable<any> {
    const payload = {
      confirmCompanyName: confirmCompanyName,
      confirmDelete: 'ELIMINAR_TODO_EL_INVENTARIO'
    };
    return this.http.post(`${this.apiUrl}/inventory/delete-all-by-company`, payload);
  }

  /**
   * Diagnóstico del inventario: detecta inconsistencias sin modificar nada.
   * - Registros con idBodega usando Firestore docId en vez de business code.
   * - Bodegas huérfanas (idBodega que ya no existe).
   * - Productos fantasma (productoId sin documento).
   */
  diagnosticarInventario(): Observable<any> {
    return this.http.get(`${this.apiUrl}/inventory/diagnostico`);
  }

  /**
   * Simula la reparación del inventario sin escribir datos (Gate 0 D-134).
   * La aplicación real permanece bloqueada hasta verificar backup y restore.
   */
  repararInventario(options: {
    corregirBodegas?: boolean;
    eliminarBodegasHuerfanas?: boolean;
    eliminarProductosFantasma?: boolean;
  } = {}): Observable<any> {
    const params: any = {
      corregirBodegas: String(options.corregirBodegas ?? true),
      eliminarBodegasHuerfanas: String(options.eliminarBodegasHuerfanas ?? true),
      eliminarProductosFantasma: String(options.eliminarProductosFantasma ?? true),
      apply: 'false',
    };
    return this.http.post(`${this.apiUrl}/inventory/reparar`, {}, { params });
  }

  /**
   * Obtiene el detalle de inventario de una bodega con paginación y búsqueda
   * @param options Opciones: bodegaId, search, page, limit
   * @returns Observable con productos, totales y paginación
   */
  getBodegaDetalle(options: {
    bodegaId: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Observable<any> {
    let params = new HttpParams();
    params = params.set('bodegaId', options.bodegaId);
    if (options.search) params = params.set('search', options.search);
    if (options.page) params = params.set('page', options.page.toString());
    if (options.limit) params = params.set('limit', options.limit.toString());
    return this.http.get<any>(`${this.apiUrl}/inventory/bodega-detalle`, { params });
  }
}
