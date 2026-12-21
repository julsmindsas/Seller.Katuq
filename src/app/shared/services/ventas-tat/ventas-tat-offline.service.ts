import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { VentasTatService } from './ventas-tat.service';

/**
 * Ventas TAT sin señal (ticket 1555). Lo recomendado por la investigación: una cola de «intenciones» que el servidor aplica al
 * sincronizar, nunca saldos ni existencias escritos desde el teléfono, consecutivos solo del servidor.
 *  - Se guarda en el navegador (localStorage): la ruta del día, la visita abierta y lo que se hizo sin señal.
 *  - Se encolan: llegada, no venta, cobro (con su `operationKey`), salida y pedido. Cada una se manda en orden al volver la señal.
 *  - El servidor sigue validando todo (pedido mínimo, crédito, existencias del vehículo…); lo que rechace queda a la vista con su motivo.
 *  - Un reintento no duplica: llegada y cobro son idempotentes en el servidor; el pedido tiene la guarda de pedidos gemelos.
 * No se encolan devoluciones, cargues ni cierres del día: dependen de existencias y dinero y se hacen con señal.
 */
export type TipoCola = 'arrive' | 'noSale' | 'collect' | 'closeVisit' | 'order';
export interface ItemCola {
  id: string; email: string; tipo: TipoCola; etiqueta: string;
  visitRef: string; body: any; capturedAt: string;
  estado: 'pending' | 'failed'; intentos: number; error?: string;
}

const K_COLA = 'tat:cola', K_MAPA = 'tat:mapa';

@Injectable({ providedIn: 'root' })
export class VentasTatOfflineService {
  private items = new BehaviorSubject<ItemCola[]>([]);
  readonly cola$ = this.items.asObservable();
  private sincronizando = false;
  private timer: any = null;

  constructor(private tat: VentasTatService) {
    this.items.next(this.leer());
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.sincronizar());
      this.timer = setInterval(() => { if (this.pendientes().length && navigator.onLine) this.sincronizar(); }, 30000);
    }
  }

  // ── Datos guardados para leer sin señal ────────────────────────────────────────────────────────────────────
  email(): string { try { return String(JSON.parse(localStorage.getItem('user') || '{}').email || '').toLowerCase(); } catch { return ''; } }
  private k(...p: string[]): string { return ['tat', ...p].join(':'); }
  guardar(clave: string, valor: any): void { try { localStorage.setItem(this.k(this.email(), clave), JSON.stringify(valor)); } catch { /* sin espacio: no pasa nada */ } }
  leerGuardado<T = any>(clave: string): T | null { try { return JSON.parse(localStorage.getItem(this.k(this.email(), clave)) || 'null'); } catch { return null; } }

  /** ¿El error es de conexión (no una respuesta del servidor)? */
  sinSenal(e?: any): boolean { return !navigator.onLine || (e && e.status === 0); }

  // ── Cola ───────────────────────────────────────────────────────────────────────────────────────────────────
  private leer(): ItemCola[] { try { return JSON.parse(localStorage.getItem(K_COLA) || '[]'); } catch { return []; } }
  private escribir(todos: ItemCola[]): void { localStorage.setItem(K_COLA, JSON.stringify(todos)); this.items.next(todos); }
  private mapa(): Record<string, string> { try { return JSON.parse(localStorage.getItem(K_MAPA) || '{}'); } catch { return {}; } }
  mios(): ItemCola[] { const e = this.email(); return this.leer().filter((i) => i.email === e); }
  pendientes(): ItemCola[] { return this.mios().filter((i) => i.estado === 'pending'); }
  fallidos(): ItemCola[] { return this.mios().filter((i) => i.estado === 'failed'); }
  esLocal(id: string): boolean { return String(id || '').startsWith('local-'); }

  encolar(tipo: TipoCola, etiqueta: string, visitRef: string, body: any): ItemCola {
    const item: ItemCola = { id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, email: this.email(), tipo, etiqueta, visitRef, body, capturedAt: new Date().toISOString(), estado: 'pending', intentos: 0 };
    this.escribir([...this.leer(), item]);
    return item;
  }
  descartar(id: string): void { this.escribir(this.leer().filter((i) => i.id !== id)); }
  reintentar(id: string): void { this.escribir(this.leer().map((i) => (i.id === id ? { ...i, estado: 'pending', error: undefined } : i))); this.sincronizar(); }

  /** Visita creada sin señal: se lee desde lo guardado hasta que el servidor le dé su número. */
  nuevaVisitaLocal(routeId: string, tienda: any, body: any): any {
    const id = `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const at = new Date().toISOString();
    const snap = {
      visit: { id, routeId, clientId: tienda.clientId, status: 'in_progress', arrival: { at, noLocation: body.lat === undefined, outOfRadius: false, distanceM: null }, orderIds: [], collections: [], offline: true },
      store: tienda, cartera: { total: 0, overdue: 0, orders: [] }, credit: { limit: null, available: null }, lastPurchase: null, offlineData: true,
    };
    this.guardar(`visita:${id}`, snap);
    return snap;
  }
  /** Resuelve un id de visita local al real si ya se sincronizó. */
  idReal(id: string): string { return this.esLocal(id) ? (this.mapa()[id] || id) : id; }

  // ── Sincronizar ────────────────────────────────────────────────────────────────────────────────────────────
  async sincronizar(): Promise<{ enviados: number; fallidos: number; pendientes: number }> {
    const out = { enviados: 0, fallidos: 0, pendientes: 0 };
    if (this.sincronizando || !navigator.onLine) { out.pendientes = this.pendientes().length; return out; }
    this.sincronizando = true;
    try {
      const mapa = this.mapa();
      for (const item of this.pendientes()) {
        const real = this.esLocal(item.visitRef) ? mapa[item.visitRef] : item.visitRef;
        if (this.esLocal(item.visitRef) && !real && item.tipo !== 'arrive') { this.marcar(item.id, 'failed', 'Depende de una llegada que no se pudo enviar.'); out.fallidos++; continue; }
        try {
          await this.enviar(item, real, mapa);
          this.escribir(this.leer().filter((i) => i.id !== item.id));
          out.enviados++;
        } catch (e: any) {
          if (this.sinSenal(e) || (e && e.status >= 500)) { this.marcar(item.id, 'pending', undefined, true); break; }
          const code = e?.error?.code;
          if (item.tipo === 'closeVisit' && code === 'VISIT_CLOSED') { this.escribir(this.leer().filter((i) => i.id !== item.id)); out.enviados++; continue; }
          this.marcar(item.id, 'failed', (e?.error && (e.error.message || e.error.msg)) || 'El servidor no aceptó esta operación.');
          out.fallidos++;
        }
      }
    } finally { this.sincronizando = false; }
    out.pendientes = this.pendientes().length;
    return out;
  }

  private marcar(id: string, estado: 'pending' | 'failed', error?: string, sumar = false): void {
    this.escribir(this.leer().map((i) => (i.id === id ? { ...i, estado, error, intentos: i.intentos + (sumar ? 1 : 0) } : i)));
  }

  private enviar(item: ItemCola, real: string | undefined, mapa: Record<string, string>): Promise<any> {
    const b = item.body; const at = item.capturedAt;
    switch (item.tipo) {
      case 'arrive':
        return this.tat.arrive({ ...b, capturedAt: at }).toPromise().then((r: any) => {
          mapa[item.visitRef] = r.visit.id; localStorage.setItem(K_MAPA, JSON.stringify(mapa));
          this.moverGuardado(item.visitRef, r.visit.id);
        });
      case 'noSale': return this.tat.noSale(real as string, b.reasonId, b.note, at).toPromise();
      case 'collect': return this.tat.collect(real as string, b).toPromise();
      case 'closeVisit': return this.tat.closeVisit(real as string, { ...b, capturedAt: at }).toPromise();
      case 'order': {
        const order = { ...b.order, routeSale: { visitId: real, mode: b.mode } };
        return this.tat.createOrderRaw({ ...b, order }).toPromise();
      }
    }
  }
  private moverGuardado(local: string, real: string): void { const v = this.leerGuardado(`visita:${local}`); if (v) { this.guardar(`visita:${real}`, v); } }
}
