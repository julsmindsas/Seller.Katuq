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
  styleUrls: ['./recorrido-reportes.component.scss'],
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
