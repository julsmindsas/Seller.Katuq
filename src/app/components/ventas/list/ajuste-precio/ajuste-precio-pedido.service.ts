import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from '../../../../shared/services/base.service';

/**
 * Corregir el precio de una línea (ticket 1355) y cambiar la lista de precios (ticket 1356) de un pedido ya creado.
 * Servicio sobre `BaseService`: el interceptor agrega la sesión y la empresa sale del token, no se manda. El navegador
 * NO calcula dinero: todo lo que se muestra (antes, después, por línea, bloqueos) viene del servidor y lo que se confirma
 * es exactamente lo que firmó la vista previa.
 */

export interface LineaOpcionPrecio {
  index: number;
  productId: string;
  fingerprint: string;
  lineKey?: string;
  unitPriceWithoutTax: number;
  rate: number;
  quantity: number;
  eligible: boolean;
  reason: { code: string; message: string } | null;
}

export interface ListaPrecioOpcion {
  id: string;
  nombre: string;
  descripcion: string;
  current: boolean;
}

export interface CapacidadesPrecio {
  correctLinePrice: boolean;
  changePriceList: boolean;
  updateCustomerType: boolean;
}

export interface OpcionesAjustePrecio {
  capabilities: CapacidadesPrecio;
  availability: { available: boolean; reason: { code: string; message: string } | null };
  lines: LineaOpcionPrecio[];
  lists: ListaPrecioOpcion[];
  currentList?: { id: string | null; nombre: string | null } | null;
}

export interface ImportesPedido {
  productsGross: number;
  discount: number;
  shipping: number;
  tax: number;
  orderTotal: number;
  paid: number;
  amountDue: number;
  overpayment: number;
}

export interface ImportesLinea {
  unitPriceWithoutTax: number;
  rate: number;
  total: number;
  gross: number;
  tax: number;
  [clave: string]: number;
}

export interface LineaVistaPrecio {
  lineKey: string;
  productId: string;
  source: string;
  quantity: number;
  before: ImportesLinea;
  after: ImportesLinea;
}

export interface BloqueoPrecio {
  code: string;
  message: string;
  lines?: number[];
}

export interface LineaListaVista {
  index: number;
  lineKey: string;
  productId: string;
  action: 'applyList' | 'preserveManual' | 'keepCurrent' | 'manual';
  hasListPrice: boolean;
  needsDecision: boolean;
  canManual: boolean;
}

export interface VistaPrevioPrecio {
  operationId: string;
  previewToken: string | null;
  expiresAt: string | null;
  before: ImportesPedido;
  after: ImportesPedido;
  lines: LineaVistaPrecio[];
  blocks: BloqueoPrecio[];
  warnings: BloqueoPrecio[];
  priceList?: { fromId: string | null; fromName: string | null; toId: string; toName: string; updateCustomerType: boolean };
  listLines?: LineaListaVista[];
  customer?: { willUpdate: boolean };
}

export type ReferenciaLinea = { index: number; productId: string; fingerprint: string };

export interface IntencionLinea {
  kind: 'linePrice';
  orderId: string;
  line: ReferenciaLinea;
  unitPriceWithoutTax: number;
  reason: string;
}

export interface DecisionLinea {
  line: ReferenciaLinea;
  action: 'applyList' | 'preserveManual' | 'keepCurrent' | 'manual';
  unitPriceWithoutTax?: number;
}

export interface IntencionLista {
  kind: 'priceList';
  orderId: string;
  priceListId: string;
  lineDecisions: DecisionLinea[];
  updateCustomerType: boolean;
  reason: string;
}

export type IntencionPrecio = IntencionLinea | IntencionLista;

export interface ResultadoAjustePrecio {
  applied: boolean;
  replay: boolean;
  operationId: string;
  order: any;
  history: { status: 'pending' | 'delivered'; eventId: string };
}

@Injectable({ providedIn: 'root' })
export class AjustePrecioPedidoService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  /** Qué puede hacer esta persona con este pedido (y las listas activas). Sin escribir nada; sin el indicador de carga. */
  opciones(orderId: string): Observable<OpcionesAjustePrecio> {
    return this.postSinLoader<OpcionesAjustePrecio>('/v1/orders/price-change/options', { orderId });
  }

  /** Solo lectura: el antes y el después exactos, los bloqueos y el comprobante firmado que hay que devolver al confirmar. */
  vistaPrevia(intencion: IntencionPrecio): Observable<VistaPrevioPrecio> {
    return this.postSinLoader<VistaPrevioPrecio>('/v1/orders/price-change/preview', intencion);
  }

  /** Aplica el cambio. Repetir con la MISMA operación es seguro: el servidor no vuelve a mover dinero. */
  confirmar(operationId: string, previewToken: string, intencion: IntencionPrecio): Observable<ResultadoAjustePrecio> {
    return this.post<ResultadoAjustePrecio>('/v1/orders/price-change/confirm', { operationId, previewToken, intent: intencion });
  }
}
