import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, Subscription, timer } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { CuentaClienteService, ResultadoPago } from '../../shared/services/cobro/cuenta-cliente.service';

const SCRIPT_EPAYCO = 'https://checkout.epayco.co/checkout-v2.js';

/**
 * Resultado de un pago en línea, igual para Wompi, ePayco y Bold (ticket 1648). El estado lo dice el servidor: lo que trae
 * la dirección solo ayuda a saber por cuál transacción preguntar. ePayco abre aquí su ventana de pago (ticket 1645).
 */
@Component({
  selector: 'app-resultado-pago',
  templateUrl: './resultado-pago.component.html',
  styleUrls: ['./cuenta-cliente.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultadoPagoComponent implements OnInit, OnDestroy {
  pago: ResultadoPago | null = null;
  error = '';
  ocupado = '';
  readonly iconos: Record<string, string> = { aprobado: 'pi-check', pendiente: 'pi-clock', abierto: 'pi-credit-card', rechazado: 'pi-times', anulado: 'pi-undo', cancelado: 'pi-ban', por_revisar: 'pi-clock' };
  private id = '';
  private transaccion = '';
  private vueltas = 0;
  private espera?: Subscription;
  private destroy$ = new Subject<void>();

  constructor(private ruta: ActivatedRoute, private cuenta: CuentaClienteService, private cdr: ChangeDetectorRef, private translate: TranslateService) {}

  ngOnInit(): void {
    const q = this.ruta.snapshot.queryParamMap;
    this.id = this.ruta.snapshot.paramMap.get('id') || '';
    this.transaccion = q.get('id') || q.get('ref_payco') || (q.get('bold-tx-status') ? 'bold' : '');
    this.consultar();
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  /** Se pregunta cada pocos segundos mientras el pago esté en camino; después de tres minutos se deja de insistir. */
  private consultar(): void {
    this.cuenta.resultado(this.id, this.transaccion).pipe(takeUntil(this.destroy$)).subscribe({
      next: (p) => {
        this.pago = p;
        const enCamino = p.estado === 'pendiente' || (p.estado === 'abierto' && !!this.transaccion);
        if (enCamino && this.vueltas++ < 36) { this.espera?.unsubscribe(); this.espera = timer(5000).pipe(takeUntil(this.destroy$)).subscribe(() => this.consultar()); }
        this.cdr.markForCheck();
      },
      error: (e) => { if (!this.pago) this.error = e?.error?.message || this.translate.instant('cuentaCliente.error'); this.cdr.markForCheck(); },
    });
  }

  /** Regresó de la pasarela pero el aviso no ha llegado: se muestra como en confirmación. */
  get estado(): string { return this.pago?.estado === 'abierto' && this.transaccion && this.vueltas < 36 ? 'pendiente' : this.pago?.estado || ''; }

  pagar(): void {
    const p = this.pago?.pagar;
    if (!p) return;
    if (p.url) { window.location.href = p.url; return; }
    this.ocupado = 'pagar';
    this.cargarEpayco().then((epayco) => {
      const checkout = epayco.checkout.configure({ sessionId: p.sesion, type: 'standard', test: p.pruebas === true });
      checkout.open();
      this.ocupado = '';
      this.cdr.markForCheck();
    }).catch(() => { this.ocupado = ''; this.error = this.translate.instant('cuentaCliente.pasarelaNoAbre'); this.cdr.markForCheck(); });
  }

  escoger(id: string): void {
    this.ocupado = id;
    this.cuenta.escogerPasarela(this.id, id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => { window.location.href = r.url; },
      error: (e) => { this.ocupado = ''; this.error = e?.error?.message || this.translate.instant('cuentaCliente.error'); this.cdr.markForCheck(); },
    });
  }

  private cargarEpayco(): Promise<any> {
    const w = window as any;
    if (w.ePayco?.checkout) return Promise.resolve(w.ePayco);
    return new Promise((bien, mal) => {
      const s = document.createElement('script');
      s.src = SCRIPT_EPAYCO;
      s.onload = () => (w.ePayco?.checkout ? bien(w.ePayco) : mal());
      s.onerror = () => { s.remove(); mal(); };
      document.head.appendChild(s);
    });
  }
}
