import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { timeout } from 'rxjs/operators';
import { BaseService } from '../../../shared/services/base.service';

export type TrayView = 'toInvoice' | 'toReinvoice' | 'inProgress' | 'invoiced' | 'voided' | 'posWithoutDocument';
export type TrayState = 'pending' | 'sending' | 'accepted' | 'rejected' | 'providerError' | 'voided';
export type TrayAction = 'invoice' | 'retry' | 'reinvoice' | 'creditNote' | 'verify' | 'completeEmail' | 'openOrder' | 'openInvoice' | 'reinvoiceWithNote' | 'posTicket' | 'markNoInvoice' | 'unmarkNoInvoice' | 'retryQueue' | 'convertPosTicket' | 'invoicePart';

export interface TrayItem {
  orderId: string;
  orderNumber: string | null;
  createdAt: string | null;
  customer: { name: string | null; documentMasked: string | null };
  total: number;
  typeOrder: string | null;
  requestedByCustomer?: boolean;
  noInvoiceRequested?: boolean;
  requestedAt?: string | null;
  /** Ticket 1281: lo ya facturado de este pedido en otras facturas. */
  invoicedAmount?: number;
  state: TrayState;
  uncertain?: boolean;
  reasons: { code: string; message: string; detail?: string | null }[];
  invoice: { provider: string | null; number: string | number | null; id: string | null } | null;
  creditNote?: string | null;
  actions: TrayAction[];
}

export interface TrayResponse {
  success: boolean;
  provider: { id: string | null; name: string | null; source: string | null; capabilities: Record<string, boolean> } | null;
  providerReason?: { code: string; message: string } | null;
  window: { from: string; to: string };
  rule: 'any' | 'paid' | 'dispatched' | 'delivered';
  counts: Record<TrayView | 'notReady', number>;
  countsPartial: boolean;
  view: TrayView;
  items: TrayItem[];
  nextCursor: string | null;
}

/** FE-02 (ticket 1277): la bandeja única de facturación. Solo lectura; la empresa la pone el servidor. */
@Injectable({ providedIn: 'root' })
export class InvoicingTrayService extends BaseService {
  constructor(http: HttpClient) { super(http); }

  tray(view: TrayView, cursor?: string | null, from?: string, to?: string) {
    let q = '?view=' + encodeURIComponent(view);
    if (cursor) q += '&cursor=' + encodeURIComponent(cursor);
    if (from) q += '&from=' + encodeURIComponent(from);
    if (to) q += '&to=' + encodeURIComponent(to);
    return this.get<TrayResponse>('/v1/accounting/invoicing-tray' + q).pipe(timeout(60000));
  }

  saveRule(invoiceWhen: TrayResponse['rule']) {
    return this.put<{ success: boolean; invoiceWhen: string }>('/v1/accounting/invoicing-tray/rule', { invoiceWhen }).pipe(timeout(30000));
  }

  /** FE-06 (ticket 1275): nota crédito total + liberar la factura + revisión de la factura nueva, con DIAN directa. */
  reinvoice(orderId: string, correction: { code: string; description: string }) {
    return this.post<{ success: boolean; data: { creditNote: string | null; resumed: boolean; review: { requestId: string } | null; warning: string | null } }>(
      '/v1/accounting/dian/orders/' + encodeURIComponent(orderId) + '/reinvoice', { correction });
  }
}
