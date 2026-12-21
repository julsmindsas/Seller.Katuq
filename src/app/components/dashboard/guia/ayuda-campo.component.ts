import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * «¿Qué es esto?» (ticket 1347, D-551 6.6): un ícono de ayuda junto a un campo o una zona de Reportes que,
 * al hacer clic o con el teclado, explica en una frase qué es. Solo presentación.
 */
@Component({
  selector: 'app-ayuda-campo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="ayuda-campo" data-html2canvas-ignore
      [ngbPopover]="texto" container="body" placement="bottom-start bottom-end top-start top-end" autoClose="outside"
      aria-label="¿Qué es esto?" title="¿Qué es esto?" (click)="$event.stopPropagation()"> <!-- i18n-ignorar: texto nuevo, sin traducir -->
      <i class="fa fa-question-circle" aria-hidden="true"></i>
    </button>
  `,
  styles: [
    `
      :host { display: inline-flex; vertical-align: middle; }
      .ayuda-campo {
        display: inline-flex; align-items: center; justify-content: center;
        padding: 0 2px; border: 0; background: transparent; color: var(--ds-muted, #6b6a85);
        font-size: 14px; line-height: 1; cursor: pointer; letter-spacing: normal;
      }
      .ayuda-campo:hover { color: var(--ds-accent-ink, #5F3FE0); }
      .ayuda-campo:focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 1px; border-radius: 4px; }
      .ayuda-campo i { color: inherit; font-size: inherit; }
    `,
  ],
})
export class AyudaCampoComponent {
  @Input() texto = '';
}
