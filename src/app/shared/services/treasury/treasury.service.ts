import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, shareReplay, tap } from 'rxjs/operators';
import { BaseService } from '../base.service';
import {
  TreasuryConfig,
  TreasuryMetrics,
  SubmitPaymentPayload,
  SubmitPaymentResponse,
  ReviewPaymentResponse,
  ChangePaymentStateResponse,
  PaymentsHistoryResponse,
  PaymentsHistoryFilters,
  AlertsResponse,
  AlertGroupsResponse,
  OrdersTotals,
  ReviewAction,
  ReviewQueueFilters,
  ReviewQueueResponse,
  PaymentAuditResponse,
  VistaPreviaPagoGrupo,
  PagoGrupoPayload,
  RegistroPagoGrupoResponse,
  RevisionPagoGrupoResponse,
  LecturaComprobanteResponse,
  ComprobanteConfigVista,
  ComprobanteConfigPayload,
  AjusteAlPesoConfigVista,
  AprobacionAutomaticaConfigVista,
  AjusteAlPesoConfigPayload,
  AjusteAlPesoReporte,
  SiigoRecibosConfig,
  SiigoLoteResultado,
  CorregirPagoPayload,
  CorregirPagoResponse,
  CorreccionPagoConfig,
} from './treasury.models';

/**
 * Spec 013 — Tesorería MVP.
 * Cliente HTTP del módulo de tesorería. Extiende BaseService para que el
 * interceptor adjunte auth + header `company` (multi-tenant) en cada request.
 * Vive en shared/services para que otros módulos (ventas, POS) lo reusen.
 */
@Injectable({ providedIn: 'root' })
export class TreasuryService extends BaseService {
  private readonly base = '/v1/treasury';

  /** Cache de GET /config: una sola consulta por sesión (compartida entre módulos). */
  private config$: Observable<TreasuryConfig> | null = null;
  private cachedEnabled: boolean | null = null;

  constructor(http: HttpClient) {
    super(http);
  }

  /**
   * GET /config → { treasuryEnabled }. Ausente = false (lo resuelve el server).
   * El resultado se cachea en el servicio (shareReplay) para no repetir el GET
   * desde cada componente; en error NO se cachea y la próxima llamada reintenta.
   */
  getConfig(): Observable<TreasuryConfig> {
    if (!this.config$) {
      this.config$ = this.get<TreasuryConfig>(`${this.base}/config`).pipe(
        tap((cfg) => (this.cachedEnabled = cfg?.treasuryEnabled === true)),
        catchError((err) => {
          this.config$ = null;
          return throwError(() => err);
        }),
        shareReplay(1),
      );
    }
    return this.config$;
  }

  /**
   * Valor sincrónico del flag ya cacheado: true/false si /config respondió,
   * null si aún no cargó. Los consumidores deben tratar null como legacy
   * (comportamiento actual) de forma conservadora.
   */
  get treasuryEnabledCached(): boolean | null {
    return this.cachedEnabled;
  }

  /** POST /payments/submit — registro de pago del vendedor (queda en revisión con flag ON). */
  submitPayment(payload: SubmitPaymentPayload): Observable<SubmitPaymentResponse> {
    return this.post<SubmitPaymentResponse>(`${this.base}/payments/submit`, payload);
  }

  /** POST /payments/read-receipt — ticket 1449: el servidor lee el comprobante ya subido a Storage y SUGIERE los datos (no registra nada). */
  readReceipt(orderId: string, archivoUrl: string): Observable<LecturaComprobanteResponse> {
    return this.post<LecturaComprobanteResponse>(`${this.base}/payments/read-receipt`, { orderId, archivoUrl });
  }

  /** Ticket 1705 (parte b): igual que `readReceipt`, para el comprobante del pago a varios pedidos (carpeta `grupo_<documento>`). */
  readReceiptGroup(documento: string, archivoUrl: string): Observable<LecturaComprobanteResponse> {
    return this.post<LecturaComprobanteResponse>(`${this.base}/payments/read-receipt`, { documento, archivoUrl });
  }

  /** GET /comprobante/config — ticket 1449: cuentas activas, comprobante obligatorio y formas sin referencia. `completo`: solo Administrador. */
  getComprobanteConfig(completo = false): Observable<ComprobanteConfigVista> {
    return this.get<ComprobanteConfigVista>(`${this.base}/comprobante/config${completo ? '?completo=1' : ''}`);
  }

  /** PUT /comprobante/config — ticket 1449: solo Administrador. */
  saveComprobanteConfig(payload: ComprobanteConfigPayload): Observable<ComprobanteConfigVista> {
    return this.put<ComprobanteConfigVista>(`${this.base}/comprobante/config`, payload);
  }

  /** GET /aprobacion-automatica/config — ticket 1745 (D-857): con la bandera apagada, `habilitada: false`. */
  getAprobacionAutomaticaConfig(): Observable<AprobacionAutomaticaConfigVista> {
    return this.get<AprobacionAutomaticaConfigVista>(`${this.base}/aprobacion-automatica/config`);
  }

  /** GET /ajuste-al-peso/config — ticket 1452: tolerancias del ajuste al peso; con la bandera apagada, `habilitada: false`. */
  getAjusteAlPesoConfig(): Observable<AjusteAlPesoConfigVista> {
    return this.get<AjusteAlPesoConfigVista>(`${this.base}/ajuste-al-peso/config`);
  }

  /** GET /adjustments/report — ticket 1452 (1.9): informe mensual del ajuste al peso (mes = AAAA-MM). */
  getAjusteAlPesoReporte(mes: string): Observable<AjusteAlPesoReporte> {
    return this.get<AjusteAlPesoReporte>(`${this.base}/adjustments/report?mes=${encodeURIComponent(mes)}`);
  }

  /** PUT /ajuste-al-peso/config — ticket 1452: solo Administrador. */
  saveAjusteAlPesoConfig(payload: AjusteAlPesoConfigPayload): Observable<AjusteAlPesoConfigVista> {
    return this.put<AjusteAlPesoConfigVista>(`${this.base}/ajuste-al-peso/config`, payload);
  }

  /** POST /payments/:id/review — decisión del tesorero (idempotente en el server). */
  reviewPayment(paymentId: string, action: ReviewAction, motivo: string = '', motivoCodigo: string = ''): Observable<ReviewPaymentResponse> {
    // Ticket 1455: `motivoCodigo` (motivo de la lista) solo viaja cuando la empresa tiene la bandera `motivoRechazoPago`.
    return this.post<ReviewPaymentResponse>(`${this.base}/payments/${paymentId}/review`, motivoCodigo ? { action, motivo, motivoCodigo } : { action, motivo });
  }

  /** POST /payments/:id/correct — ticket 1738: corrige un pago pendiente al revisarlo (solo Tesorería). */
  correctPayment(paymentId: string, payload: CorregirPagoPayload): Observable<CorregirPagoResponse> {
    return this.post<CorregirPagoResponse>(`${this.base}/payments/${encodeURIComponent(paymentId)}/correct`, payload);
  }

  /** GET /correccion-pago/config — ticket 1738: desde qué diferencia se avisa. */
  getCorreccionPagoConfig(): Observable<CorreccionPagoConfig> {
    return this.get<CorreccionPagoConfig>(`${this.base}/correccion-pago/config`);
  }

  /** PUT /correccion-pago/config — ticket 1738: solo Administrador. `null` apaga el aviso. */
  saveCorreccionPagoConfig(alertaDesde: number | null): Observable<CorreccionPagoConfig> {
    return this.put<CorreccionPagoConfig>(`${this.base}/correccion-pago/config`, { alertaDesde });
  }

  /** GET /payments/:id/audit — ticket 1455: línea de tiempo de un pago (quién lo subió, lo decidió y qué cambió después). */
  getPaymentAudit(paymentId: string, page = 1): Observable<PaymentAuditResponse> {
    return this.get<PaymentAuditResponse>(`${this.base}/payments/${encodeURIComponent(paymentId)}/audit?page=${page}`);
  }

  /** GET /orders/:orderId/payments-audit — ticket 1455: línea de tiempo de todos los pagos de un pedido. */
  getOrderPaymentsAudit(orderId: string, page = 1): Observable<PaymentAuditResponse> {
    return this.get<PaymentAuditResponse>(`${this.base}/orders/${encodeURIComponent(orderId)}/payments-audit?page=${page}`);
  }

  /** POST /payments/:id/annul — ticket 1361: deshace un pago Aprobado (motivo obligatorio). */
  annulPayment(paymentId: string, motivo: string): Observable<{ success: boolean; estadoPago: string; valorRestante: number; avisoSiigo?: { reciboNumero: string | null; mensaje: string } }> {
    return this.post<{ success: boolean; estadoPago: string; valorRestante: number; avisoSiigo?: { reciboNumero: string | null; mensaje: string } }>(`${this.base}/payments/${paymentId}/annul`, { motivo });
  }

  // ── Ticket 1458: recibos de caja hacia Siigo ───────────────────────────────────────────────────────
  siigoReciboVistaPrevia(paymentId: string): Observable<any> {
    return this.get(`${this.base}/payments/${paymentId}/siigo-receipt/preview`);
  }

  siigoReciboEnviar(paymentId: string): Observable<any> {
    return this.post(`${this.base}/payments/${paymentId}/siigo-receipt/send`, { confirmar: true });
  }

  siigoReciboResolver(paymentId: string, accion: 'ya_esta' | 'reenviar' | 'anulado', numero?: string): Observable<any> {
    return this.post(`${this.base}/payments/${paymentId}/siigo-receipt/resolve`, { accion, ...(numero ? { numero } : {}) });
  }

  getSiigoRecibosConfig(): Observable<{ success: boolean; config: SiigoRecibosConfig }> {
    return this.get(`${this.base}/siigo-receipts/config`);
  }

  saveSiigoRecibosConfig(config: Partial<SiigoRecibosConfig>): Observable<{ success: boolean; config: SiigoRecibosConfig; validacion?: { verificada: boolean; mensaje: string; invalidas: string[] } }> {
    return this.put(`${this.base}/siigo-receipts/config`, config);
  }

  getSiigoRecibosResumen(): Observable<{ success: boolean; modo: string; porEstado: { [estado: string]: number } }> {
    return this.get(`${this.base}/siigo-receipts/summary`);
  }

  /** Lote: por omisión SIMULA. `simular: false` exige `confirmar: true` y envía de a uno, con tope por llamada. */
  siigoRecibosLote(cuerpo: { simular?: boolean; confirmar?: boolean; desde?: string; hasta?: string; ids?: string[] }): Observable<SiigoLoteResultado> {
    return this.post(`${this.base}/siigo-receipts/batch`, cuerpo);
  }

  /** POST /orders/:orderId/sobrante-a-favor — ticket 1453: pasa lo que el pedido recibió de más a saldo a favor del cliente. */
  sobranteASaldoAFavor(orderId: string): Observable<{ success: boolean; valor?: number; anticipoId?: string }> {
    return this.post<{ success: boolean; valor?: number; anticipoId?: string }>(`${this.base}/orders/${encodeURIComponent(orderId)}/sobrante-a-favor`, {});
  }

  /** POST /orders/:orderId/adjust — ticket 1452: «Cerrar con ajuste» (motivo obligatorio; el servidor valida rol y tope). */
  cerrarConAjuste(orderId: string, motivo: string): Observable<{ success: boolean; tipo: string; valor: number; estadoPago: string; valorRestante: number }> {
    return this.post<{ success: boolean; tipo: string; valor: number; estadoPago: string; valorRestante: number }>(
      `${this.base}/orders/${encodeURIComponent(orderId)}/adjust`, { motivo });
  }

  /** POST /payments/direct — pago del tesorero desde cero, aprobado directo. */
  directPayment(payload: SubmitPaymentPayload): Observable<SubmitPaymentResponse> {
    return this.post<SubmitPaymentResponse>(`${this.base}/payments/direct`, payload);
  }

  /** POST /orders/:orderId/payment-state — cambio manual validando la matriz de transiciones. */
  changePaymentState(
    orderId: string,
    nuevoEstado: string,
    motivo: string,
    mercanciaVolvioABodega = false,
    cupoCredito?: number,
  ): Observable<ChangePaymentStateResponse> {
    // D-493: mercanciaVolvioABodega = "el producto volvió a la bodega" (pedido ya despachado).
    // Ticket 1448: `cupoCredito` solo viaja al marcar Crédito; el servidor lo guarda en la ficha si el cliente no tiene cupo.
    return this.post<ChangePaymentStateResponse>(`${this.base}/orders/${orderId}/payment-state`, {
      nuevoEstado,
      motivo,
      mercanciaVolvioABodega,
      ...(cupoCredito !== undefined ? { cupoCredito } : {}),
    });
  }

  /** GET /metrics — KPIs server-side. */
  getMetrics(): Observable<TreasuryMetrics> {
    return this.get<TreasuryMetrics>(`${this.base}/metrics`);
  }

  /** GET /payments — historial paginado con filtros. */
  getPayments(filtros: PaymentsHistoryFilters = {}): Observable<PaymentsHistoryResponse> {
    const qs = this.buildQuery(filtros);
    return this.get<PaymentsHistoryResponse>(`${this.base}/payments${qs ? '?' + qs : ''}`);
  }

  /** GET /payments/queue — cola "Por revisar": todo comprobante pendiente (ticket 1126). */
  getReviewQueue(filtros: ReviewQueueFilters = {}): Observable<ReviewQueueResponse> {
    const qs = this.buildQuery(filtros);
    return this.get<ReviewQueueResponse>(`${this.base}/payments/queue${qs ? '?' + qs : ''}`);
  }

  /** GET /alerts — lista de alertas (opcionalmente filtrada por resolved). */
  getAlerts(resolved?: boolean): Observable<AlertsResponse> {
    const qs = resolved === undefined ? '' : `?resolved=${resolved}`;
    return this.get<AlertsResponse>(`${this.base}/alerts${qs}`);
  }

  /** Alertas agrupadas por referencia, con números de pedido (ticket 1451). */
  getAlertGroups(resolved: boolean | undefined, page = 1, pageSize = 15): Observable<AlertGroupsResponse> {
    const qs = this.buildQuery({ agrupar: true, resolved, page, pageSize });
    return this.get<AlertGroupsResponse>(`${this.base}/alerts?${qs}`);
  }

  /** Resuelve de una vez las alertas de un grupo (máx. 500 por llamada). */
  resolveAlerts(alertIds: string[]): Observable<{ success: boolean; resueltas: number }> {
    return this.post<{ success: boolean; resueltas: number }>(`${this.base}/alerts/resolve-many`, { alertIds });
  }

  /** Totales (pedidos, anticipos, falta por pagar) de todo el resultado filtrado (ticket 1454). */
  getOrdersTotals(filtros: {
    estadosPago: string[];
    fechaInicial?: string;
    fechaFinal?: string;
    nroPedido?: string;
    cliente?: string;
    formaPago?: string;
    /** Ticket 1461 (tarea 3.1): sin los pedidos de clientes internos (el servidor exige la bandera `carteraInterna`). */
    excluirInternos?: boolean;
  }): Observable<OrdersTotals> {
    const qs = this.buildQuery({ ...filtros, estadosPago: filtros.estadosPago.join(',') });
    return this.get<OrdersTotals>(`${this.base}/orders/totals?${qs}`);
  }

  /** POST /payments/group/preview — ticket 1453: pedidos abiertos del cliente con su saldo y el reparto sugerido (solo lee). */
  previewGroupPayment(documento: string, valor = 0): Observable<VistaPreviaPagoGrupo> {
    return this.post<VistaPreviaPagoGrupo>(`${this.base}/payments/group/preview`, { documento, valor });
  }

  /** POST /payments/group — ticket 1453: UN pago repartido entre varios pedidos del mismo cliente (queda en revisión). */
  registerGroupPayment(payload: PagoGrupoPayload): Observable<RegistroPagoGrupoResponse> {
    return this.post<RegistroPagoGrupoResponse>(`${this.base}/payments/group`, payload);
  }

  /** POST /payments/group/:grupoPagoId/review — ticket 1453: aprueba o rechaza todo el pago de grupo en un paso. */
  reviewGroupPayment(grupoPagoId: string, action: ReviewAction, motivo = '', motivoCodigo = ''): Observable<RevisionPagoGrupoResponse> {
    return this.post<RevisionPagoGrupoResponse>(
      `${this.base}/payments/group/${encodeURIComponent(grupoPagoId)}/review`,
      motivoCodigo ? { action, motivo, motivoCodigo } : { action, motivo },
    );
  }

  /** POST /alerts/:id/resolve — marca la alerta como resuelta. */
  resolveAlert(alertId: string): Observable<{ success: boolean }> {
    return this.post<{ success: boolean }>(`${this.base}/alerts/${alertId}/resolve`, {});
  }

  /** Serializa un objeto plano a query string, omitiendo vacíos/undefined. */
  private buildQuery(obj: Record<string, any>): string {
    return Object.keys(obj)
      .filter((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '')
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
      .join('&');
  }
}
