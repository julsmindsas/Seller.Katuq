import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, timeout } from 'rxjs/operators';
import { BaseService } from '../../../shared/services/base.service';

export interface OrderInvoicing {
  orderId: string; nroPedido: string; total: number; facturado: number; porFacturar: number; envio: number; envioPendiente: boolean;
  lineas: { i: number; titulo: string; referencia: string; cantidad: number; facturada: number; pendiente: number; valorUnidad: number }[];
  facturas: { numero: string; valor: number; estado: string; fecha: string }[];
}
export interface GroupPreview {
  provider: string; credito: boolean; cliente: { nombre: string; documento: string }; envio: number; impuestos: number; total: number;
  renglones: { titulo: string; referencia: string; cantidad: number; unitario: number; iva: number }[]; pedidos: OrderInvoicing[]; partes: { orderId: string; nroPedido: string; valor: number; completo: boolean }[];
}
export interface GroupedInvoice {
  id: string; estado: 'draft' | 'issuing' | 'issued' | 'failed' | 'unconfirmed' | 'voided'; numero: string; provider: string; total: number; pdfUrl: string; pedidos: { orderId: string; nroPedido: string; valor: number; completo: boolean }[];
  cliente?: string; creado?: string; creadoPor?: string; error?: string; agrupar?: 'pedido' | 'producto'; corte?: boolean;
}
export interface Cutoff { documento: string; nombre: string; frecuencia: 'semanal' | 'quincenal' | 'mensual'; dia?: number; agrupar: 'pedido' | 'producto'; }
export interface GroupRequest { orderIds: string[]; lineas?: Record<string, { i: number; qty: number }[]>; agrupar: 'pedido' | 'producto'; }
const RUTA = '/v1/accounting/invoice-groups';

/** FE-23 (ticket 1281): una factura para varios pedidos, un pedido en varias facturas y cortes por cliente. */
@Injectable({ providedIn: 'root' })
export class GroupedInvoiceService extends BaseService {
  constructor(http: HttpClient) { super(http); }
  preview(p: GroupRequest) { return this.postSinLoader<{ data: GroupPreview }>(RUTA + '/preview', p).pipe(timeout(45000), map((r) => r.data)); }
  issue(p: GroupRequest & { llave: string; borrador?: string; options?: { observaciones?: string } }) { return this.postSinLoader<{ data: GroupedInvoice }>(RUTA, p).pipe(timeout(180000), map((r) => r.data)); }
  retry(id: string) { return this.postSinLoader<{ data: GroupedInvoice }>(`${RUTA}/${encodeURIComponent(id)}/retry`, {}).pipe(timeout(180000), map((r) => r.data)); }
  list() { return this.getSinLoader<{ data: GroupedInvoice[] }>(RUTA).pipe(map((r) => r.data)); }
  discard(id: string) { return this.delete<unknown>(`${RUTA}/${encodeURIComponent(id)}`); }
  cutoffs() { return this.getSinLoader<{ data: Cutoff[] }>(RUTA + '/cutoffs').pipe(map((r) => r.data)); }
  saveCutoffs(cortes: Cutoff[]) { return this.put<{ data: Cutoff[] }>(RUTA + '/cutoffs', { cortes }).pipe(map((r) => r.data)); }
  runCutoffs() { return this.postSinLoader<{ data: { borradores: number } }>(RUTA + '/cutoffs/run', {}).pipe(map((r) => r.data)); }
}
