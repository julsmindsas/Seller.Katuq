import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseService } from '../BaseService';

/** Ventas TAT (tienda a tienda). Todo pasa por `/v1/route-sales`; la empresa y el rol salen de la sesión (interceptor). */
@Injectable({ providedIn: 'root' })
export class VentasTatService extends BaseService {
  private readonly b = '/v1/route-sales';
  constructor(http: HttpClient) {
    super(http);
  }

  private qs(p: Record<string, any> = {}): string {
    const e = Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== '');
    return e.length ? '?' + e.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&') : '';
  }

  // Perfil y configuración
  me(): Observable<any> { return this.get(`${this.b}/me`); }
  getConfig(): Observable<any> { return this.get(`${this.b}/config`); }
  saveConfig(body: any): Observable<any> { return this.put(`${this.b}/config`, body); }
  acceptLegal(confirm: boolean): Observable<any> { return this.post(`${this.b}/config/legal`, { confirm }); }
  people(): Observable<any> { return this.get(`${this.b}/people`); }
  warehouses(): Observable<any> { return this.get(`${this.b}/warehouses`); }

  // Rutas y plan
  routes(mine = false): Observable<any> { return this.get(`${this.b}/routes${mine ? '?mine=1' : ''}`); }
  createRoute(body: any): Observable<any> { return this.post(`${this.b}/routes`, body); }
  updateRoute(id: string, body: any): Observable<any> { return this.put(`${this.b}/routes/${id}`, body); }
  deleteRoute(id: string): Observable<any> { return this.delete(`${this.b}/routes/${id}`); }
  importRoutes(rows: any[], dryRun: boolean): Observable<any> { return this.post(`${this.b}/routes/import`, { rows, dryRun }); }
  plan(routeId: string, date?: string): Observable<any> { return this.get(`${this.b}/routes/${routeId}/plan${this.qs({ date })}`); }
  addStop(routeId: string, body: any): Observable<any> { return this.post(`${this.b}/routes/${routeId}/stops`, body); }
  updateStop(stopId: string, body: any): Observable<any> { return this.put(`${this.b}/stops/${stopId}`, body); }
  removeStop(stopId: string): Observable<any> { return this.delete(`${this.b}/stops/${stopId}`); }
  reorder(routeId: string, order: string[]): Observable<any> { return this.put(`${this.b}/routes/${routeId}/order`, { order }); }
  importStops(rows: any[], dryRun: boolean): Observable<any> { return this.post(`${this.b}/stops/import`, { rows, dryRun }); }
  searchStores(q: string): Observable<any> { return this.get(`${this.b}/stores/search${this.qs({ q })}`); }

  // Mi ruta y visita
  myDay(routeId?: string): Observable<any> { return this.get(`${this.b}/my-day${this.qs({ routeId })}`); }
  startDay(routeId: string, loc?: any): Observable<any> { return this.post(`${this.b}/day/start`, { routeId, ...(loc || {}) }); }
  closeDay(routeId: string, body: any = {}): Observable<any> { return this.post(`${this.b}/day/close`, { routeId, ...body }); }
  arrive(body: any): Observable<any> { return this.post(`${this.b}/visits/arrive`, body); }
  visit(id: string): Observable<any> { return this.get(`${this.b}/visits/${id}`); }
  suggested(id: string): Observable<any> { return this.get(`${this.b}/visits/${id}/suggested-order`); }
  noSale(id: string, reasonId: string, note?: string, capturedAt?: string): Observable<any> { return this.post(`${this.b}/visits/${id}/no-sale`, { reasonId, note, ...(capturedAt ? { capturedAt } : {}) }); }
  /** Pedido que estaba en cola sin señal: el servidor lo valida igual que uno normal (mínimo, crédito, stock, vehículo). */
  createOrderRaw(template: any): Observable<any> { return this.post('/v1/orders/create', template); }
  collect(id: string, body: any): Observable<any> { return this.post(`${this.b}/visits/${id}/collect`, body); }
  noPayment(id: string, note?: string): Observable<any> { return this.post(`${this.b}/visits/${id}/no-payment`, { note }); }
  returnOptions(id: string): Observable<any> { return this.get(`${this.b}/visits/${id}/return-options`); }
  /** Buscador de productos del catálogo que ya usa la Venta asistida. */
  searchCatalog(q: string): Observable<any> { return this.get(`/v1/productos/search/quick${this.qs({ q, searchBy: 'titulo', limit: 8 })}`); }
  commissions(q: any = {}): Observable<any> { return this.get(`${this.b}/commissions${this.qs(q)}`); }
  commissionsMine(q: any = {}): Observable<any> { return this.get(`${this.b}/commissions/mine${this.qs(q)}`); }
  commissionsExport(q: any = {}): Observable<any> { return this.get(`${this.b}/commissions/export${this.qs(q)}`); }
  registerReturn(id: string, body: any): Observable<any> { return this.post(`${this.b}/visits/${id}/return`, body); }
  receipt(id: string): Observable<any> { return this.post(`${this.b}/visits/${id}/receipt`, {}); }
  closeVisit(id: string, body: any = {}): Observable<any> { return this.post(`${this.b}/visits/${id}/close`, body); }
  newStore(body: any): Observable<any> { return this.post(`${this.b}/stores`, body); }
  fixLocation(clientId: string, lat: number, lng: number): Observable<any> { return this.put(`${this.b}/stores/${clientId}/location`, { lat, lng }); }

  // Vehículo y liquidación
  mainStock(routeId: string, q: string): Observable<any> { return this.get(`${this.b}/routes/${routeId}/main-stock${this.qs({ q })}`); }
  vehicleStock(routeId: string): Observable<any> { return this.get(`${this.b}/routes/${routeId}/vehicle-stock`); }
  settlements(q: any = {}): Observable<any> { return this.get(`${this.b}/settlements${this.qs(q)}`); }
  settlement(id: string): Observable<any> { return this.get(`${this.b}/settlements/${id}`); }
  load(id: string, lines: any[], operationKey: string): Observable<any> { return this.post(`${this.b}/settlements/${id}/load`, { lines, operationKey }); }
  leftovers(id: string, lines: any[], operationKey: string): Observable<any> { return this.post(`${this.b}/settlements/${id}/leftovers`, { lines, operationKey }); }
  waste(id: string, lines: any[], reason: string, operationKey: string): Observable<any> { return this.post(`${this.b}/settlements/${id}/waste`, { lines, reason, operationKey }); }
  counts(id: string, body: any): Observable<any> { return this.put(`${this.b}/settlements/${id}/counts`, body); }
  approve(id: string, body: any = {}): Observable<any> { return this.post(`${this.b}/settlements/${id}/approve`, body); }
  differences(id: string, body: any): Observable<any> { return this.put(`${this.b}/settlements/${id}/differences`, body); }

  // Metas, tablero, reportes
  targets(): Observable<any> { return this.get(`${this.b}/targets`); }
  createTarget(body: any): Observable<any> { return this.post(`${this.b}/targets`, body); }
  deleteTarget(id: string): Observable<any> { return this.delete(`${this.b}/targets/${id}`); }
  importTargets(rows: any[], dryRun: boolean): Observable<any> { return this.post(`${this.b}/targets/import`, { rows, dryRun }); }
  board(q: any = {}): Observable<any> { return this.get(`${this.b}/board${this.qs(q)}`); }
  boardExport(q: any = {}): Observable<any> { return this.get(`${this.b}/board/export${this.qs(q)}`); }
  alerts(q: any = {}): Observable<any> { return this.get(`${this.b}/alerts${this.qs(q)}`); }
  reports(q: any = {}): Observable<any> { return this.get(`${this.b}/reports${this.qs(q)}`); }

  // Reparto
  delivery(date?: string): Observable<any> { return this.get(`${this.b}/delivery${this.qs({ date })}`); }
  delivered(orderId: string, body: any): Observable<any> { return this.post(`${this.b}/delivery/${orderId}/delivered`, body); }
  deliveryFailed(orderId: string, body: any): Observable<any> { return this.post(`${this.b}/delivery/${orderId}/failed`, body); }
  deliveryCollect(orderId: string, body: any): Observable<any> { return this.post(`${this.b}/delivery/${orderId}/collect`, body); }
  deliveryReturn(orderId: string, body: any): Observable<any> { return this.post(`${this.b}/delivery/${orderId}/return`, body); }
}

/** Ubicación del momento (solo cuando la persona toca «Llegué», «Salí», etc.; nunca de fondo). Devuelve {} si no hay permiso. */
export function ubicacionAhora(timeoutMs = 8000): Promise<{ lat?: number; lng?: number }> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve({});
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve({}),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}

/** Llave de operación nueva: evita cobrar o cargar dos veces si se repite el toque. */
export function llaveNueva(prefijo = 'op'): string {
  return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const cop = (n: any): string => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
