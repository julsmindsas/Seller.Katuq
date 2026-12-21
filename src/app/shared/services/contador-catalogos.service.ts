import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Subscription, timer } from 'rxjs';
import { BaseService } from './base.service';

/**
 * Insignia del menú «Catálogo por link» (ticket 1395, E7.1): cuántos pedidos esperan pre-aprobación.
 * Consulta un conteo liviano cada 3 minutos mientras la pestaña está visible; la bandeja lo actualiza al instante.
 */
@Injectable({ providedIn: 'root' })
export class ContadorCatalogosService extends BaseService implements OnDestroy {
  readonly pendientes$ = new BehaviorSubject<number>(0);
  private sub: Subscription | null = null;

  constructor(http: HttpClient) {
    super(http);
  }

  /** Arranca el sondeo (una sola vez). */
  iniciar(): void {
    if (this.sub) return;
    this.sub = timer(0, 180000).subscribe(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      this.get<{ success: boolean; pendientes: number }>('/v1/catalogos/pedidos/contador').subscribe({
        next: (r) => this.fijar(r && r.pendientes),
        error: () => undefined,
      });
    });
  }

  /** La bandeja ya sabe el número exacto: se lo pasa al menú sin esperar al sondeo. */
  fijar(n: number): void {
    const v = Number.isFinite(Number(n)) && Number(n) > 0 ? Math.floor(Number(n)) : 0;
    if (v !== this.pendientes$.value) this.pendientes$.next(v);
  }

  ngOnDestroy(): void {
    if (this.sub) this.sub.unsubscribe();
    this.sub = null;
  }
}
