import { Component, EventEmitter, Input, Output } from '@angular/core';
import { PASOS_RECORRIDO, PasoRecorrido, VIDEO_REPORTES_URL } from './pasos-recorrido';

/**
 * Recorrido guiado de Reportes (ticket 1347, D-551 6.6): una tarjeta con 4 pasos, saltable y repetible.
 * No toca datos: quien lo abre decide cuándo se cierra y si queda como visto.
 */
@Component({
  selector: 'app-recorrido-reportes',
  template: `
    <div class="rec-fondo" role="dialog" aria-modal="true" aria-labelledby="rec-titulo" *ngIf="abierto" (keydown.escape)="cerrar()">
      <div class="rec-tarjeta">
        <button type="button" class="rec-saltar" (click)="cerrar()">Saltar recorrido</button> <!-- i18n-ignorar: texto nuevo, sin traducir -->
        <div class="rec-icono"><i class="fa" [ngClass]="paso.icono" aria-hidden="true"></i></div>
        <p class="rec-conteo">Paso {{ indice + 1 }} de {{ pasos.length }}</p> <!-- i18n-ignorar: texto nuevo, sin traducir -->
        <h2 id="rec-titulo" class="rec-titulo">{{ paso.titulo }}</h2>
        <p class="rec-texto">{{ paso.texto }}</p>
        <a *ngIf="esUltimo && video" class="rec-video" [href]="video" target="_blank" rel="noopener noreferrer"><i class="fa fa-play-circle me-1" aria-hidden="true"></i>Ver el video corto</a> <!-- i18n-ignorar: texto nuevo, sin traducir -->
        <div class="rec-acciones">
          <button type="button" class="cfg-btn cfg-btn--sec" (click)="atras()" [disabled]="indice === 0">Atrás</button> <!-- i18n-ignorar: texto nuevo, sin traducir -->
          <button type="button" class="cfg-btn" (click)="siguiente()">{{ esUltimo ? 'Entendido' : 'Siguiente' }}</button> <!-- i18n-ignorar: texto nuevo, sin traducir -->
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .rec-fondo { position: fixed; inset: 0; z-index: 1080; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(33, 31, 58, .45); }
      .rec-tarjeta { position: relative; width: 100%; max-width: 460px; padding: 28px 24px 22px; border-radius: 20px; background: var(--ds-surface, #fff); box-shadow: 0 18px 48px rgba(95, 63, 224, .22); text-align: center; }
      .rec-saltar { position: absolute; top: 12px; right: 14px; border: 0; background: transparent; color: var(--ds-muted, #6b6a85); font-size: 12px; font-weight: 600; letter-spacing: normal; cursor: pointer; }
      .rec-saltar:focus-visible, .rec-video:focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 2px; }
      .rec-icono { display: inline-flex; align-items: center; justify-content: center; width: 52px; height: 52px; border-radius: 16px; background: var(--ds-accent-soft, #efeaff); color: var(--ds-accent-ink, #5F3FE0); font-size: 24px; }
      .rec-icono i { color: inherit; font-size: inherit; }
      .rec-conteo { margin: 12px 0 2px; color: var(--ds-muted, #6b6a85); font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
      .rec-titulo { margin: 0 0 8px; color: var(--ds-ink, #211F3A); font-size: 19px !important; font-weight: 700; }
      .rec-texto { margin: 0 0 14px; color: var(--ds-ink-2, #4a4864); font-size: 14px; line-height: 1.5; letter-spacing: normal; }
      .rec-video { display: inline-block; margin-bottom: 14px; color: var(--ds-accent-ink, #5F3FE0); font-size: 13px; font-weight: 700; letter-spacing: normal; }
      .rec-acciones { display: flex; justify-content: center; gap: 10px; }
      @media (max-width: 480px) { .rec-tarjeta { padding: 24px 16px 18px; } }
    `,
  ],
})
export class RecorridoReportesComponent {
  @Input() abierto = false;
  @Output() cerrado = new EventEmitter<void>();

  readonly pasos: ReadonlyArray<PasoRecorrido> = PASOS_RECORRIDO;
  readonly video = VIDEO_REPORTES_URL;
  indice = 0;

  get paso(): PasoRecorrido { return this.pasos[this.indice]; }
  get esUltimo(): boolean { return this.indice === this.pasos.length - 1; }

  atras(): void { if (this.indice > 0) this.indice--; }
  siguiente(): void { if (this.esUltimo) this.cerrar(); else this.indice++; }
  cerrar(): void { this.indice = 0; this.cerrado.emit(); }
}
