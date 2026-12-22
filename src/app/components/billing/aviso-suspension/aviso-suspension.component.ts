import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription, timer } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { AvisoSuspension, CobroService } from '../cobro.service';

const ROLES = ['administrador', 'tesorero', 'super administrador'];
const CLAVE = 'avisoSuspensionOcultoHasta';

/**
 * Aviso de suspensión (ticket 1619): franja en el encabezado cuando la cuenta tiene un pago vencido, con los días que
 * quedan y el botón para pagar. SOLO avisa: la suspensión se decide aparte. Se ve para Administrador y Tesorero, no
 * para los demás roles. «Recordármelo mañana» lo oculta hasta el día siguiente en este navegador.
 */
@Component({
  selector: 'app-aviso-suspension',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  template: `
    <div class="sus-franja" *ngIf="aviso?.mostrar && !oculto" role="alert" [class.sus-franja--pasada]="aviso?.fase === 'pasada'">
      <i class="fa fa-exclamation-circle sus-icono" aria-hidden="true"></i>
      <span class="sus-texto">
        <ng-container *ngIf="aviso?.tarjetaFallida">{{ 'cobro.aviso.tarjeta' | translate }} </ng-container>
        <ng-container *ngIf="aviso?.fase === 'en_gracia'">{{ 'cobro.aviso.enGracia' | translate:{ dias: aviso?.diasRestantes } }}</ng-container>
        <ng-container *ngIf="aviso?.fase === 'pasada'">{{ 'cobro.aviso.pasada' | translate }}</ng-container>
      </span>
      <a class="sus-btn" *ngIf="aviso?.enlacePago" [href]="aviso?.enlacePago" target="_blank" rel="noopener noreferrer">{{ (aviso?.tarjetaFallida ? 'cobro.aviso.pagarEnlace' : 'cobro.aviso.pagar') | translate }}</a>
      <a class="sus-btn" *ngIf="!aviso?.enlacePago" routerLink="/billing">{{ 'cobro.aviso.verFacturacion' | translate }}</a>
      <button type="button" class="sus-ocultar" (click)="ocultarHoy()">{{ 'cobro.aviso.manana' | translate }}</button>
    </div>
  `,
  styles: [`
    .sus-franja { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 8px 16px; background: var(--ds-warn-soft, #FFF4DB); color: var(--ds-warn, #8A5A00); border-bottom: 1px solid var(--ds-line-soft, #E4DDFB); font-size: 14px; }
    .sus-franja--pasada { background: var(--ds-err-soft, #FDE7E9); color: var(--ds-err, #A4162B); }
    .sus-icono { font-size: 18px; }
    .sus-texto { flex: 1; min-width: 200px; color: inherit; font-size: 14px; font-weight: 600; }
    .sus-btn { background: #5F3FE0; color: #fff; border-radius: 11px; padding: 6px 14px; font-weight: 800; letter-spacing: normal; text-decoration: none; }
    .sus-ocultar { background: transparent; border: 0; color: inherit; font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }
    .sus-btn:focus-visible, .sus-ocultar:focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 2px; }
  `],
})
export class AvisoSuspensionComponent implements OnInit, OnDestroy {
  aviso: AvisoSuspension | null = null;
  oculto = false;
  private sub?: Subscription;

  constructor(private readonly cobro: CobroService) {}

  ngOnInit(): void {
    if (!this.puede()) return;
    this.oculto = Number(localStorage.getItem(CLAVE) || 0) > Date.now();
    // Una vez al abrir y luego cada 30 minutos; si falla, sin aviso.
    this.sub = timer(0, 30 * 60 * 1000).pipe(
      switchMap(() => this.cobro.aviso().pipe(catchError(() => of(null)))),
    ).subscribe((r) => (this.aviso = r?.data || null));
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  private puede(): boolean {
    try {
      const sesion = JSON.parse(localStorage.getItem('user') || '{}');
      return ROLES.includes(String(sesion?.rol || '').trim().toLowerCase());
    } catch { return false; }
  }

  ocultarHoy(): void {
    const manana = new Date(); manana.setHours(24, 0, 0, 0);
    localStorage.setItem(CLAVE, String(manana.getTime()));
    this.oculto = true;
  }
}
