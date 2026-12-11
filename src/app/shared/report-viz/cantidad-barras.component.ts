import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ReportResult } from '../../components/dashboard/model/report-spec.interfaces';
import { admiteTopEnBarras, OPCIONES_TOP_BARRAS, OpcionTop } from './top-con-otros';

/**
 * D-551 7.2 (ticket 1345): «Mostrar 10 / 20 / Todas» para las barras de Reportes. Solo se ve si el eje no
 * es de fechas y hay más categorías que las del Top; no sale en los PNG ni PDF (`data-html2canvas-ignore`).
 * Los textos llegan traducidos del consumidor.
 */
@Component({
  selector: 'app-cantidad-barras',
  template: `
    <div *ngIf="admite" class="cantidad-barras" role="group" [attr.aria-label]="textoMostrar" data-html2canvas-ignore>
      <span class="cantidad-barras__texto">{{ textoMostrar }}</span>
      <button
        type="button"
        *ngFor="let o of opciones"
        class="cantidad-barras__opcion"
        [class.is-active]="o === valor"
        [attr.aria-pressed]="o === valor"
        (click)="elegir(o)"
      >{{ o === 'todas' ? textoTodas : o }}</button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      :host(:empty) {
        display: none;
      }
      .cantidad-barras {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
        padding: 3px;
        margin: 0 0 8px;
        background: var(--ds-chip-bg, #f5f4fa);
        border: 1px solid var(--ds-control-border, #e9e7f3);
        border-radius: 10px;
        max-width: 100%;
      }
      .cantidad-barras__texto {
        color: var(--ds-muted, #8f8bab);
        font-size: 11px;
        font-weight: 700;
        letter-spacing: normal;
        text-transform: uppercase;
        padding: 0 6px;
      }
      .cantidad-barras__opcion {
        border: 0;
        background: transparent;
        color: var(--ds-body, #5b5878);
        font-size: 12.5px;
        font-weight: 700;
        line-height: 1;
        padding: 7px 12px;
        border-radius: 8px;
        cursor: pointer;
      }
      .cantidad-barras__opcion.is-active {
        background: var(--ds-surface, #ffffff);
        color: var(--ds-accent-ink, #5f3fe0);
        box-shadow: 0 1px 4px rgba(95, 63, 224, 0.16);
      }
      .cantidad-barras__opcion:focus-visible {
        outline: 3px solid #7c5cff !important;
        outline-offset: 1px;
      }
    `,
  ],
})
export class CantidadBarrasComponent {
  readonly opciones = OPCIONES_TOP_BARRAS;
  admite = false;

  @Input() set result(r: ReportResult | null | undefined) {
    this.admite = admiteTopEnBarras(r);
  }

  @Input() valor: OpcionTop = OPCIONES_TOP_BARRAS[0];
  @Output() valorChange = new EventEmitter<OpcionTop>();

  @Input() textoMostrar = 'Mostrar';
  @Input() textoTodas = 'Todas';

  elegir(o: OpcionTop): void {
    this.valor = o;
    this.valorChange.emit(o);
  }
}
