import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

export interface TranscripcionOpttia {
  tipo: 'audio' | 'imagen';
  texto: string;
  por: 'opttia';
}

/** Lo que Opttia transcribió de una nota de voz (o describió de una foto), bajo el archivo y con su marca. Igual en los tres canales (ticket 1311). */
@Component({
  selector: 'app-opttia-transcripcion',
  template: `
    <div class="ot" *ngIf="t && t.texto">
      <span class="ot__marca">{{ (t.tipo === 'imagen' ? 'notificaciones.transcripcion.imagen' : 'notificaciones.transcripcion.audio') | translate }}</span>
      <span class="ot__texto">{{ t.texto }}</span>
    </div>
  `,
  styles: [`
    :host { display: block; max-width: 100%; }
    .ot { display: flex; flex-direction: column; gap: 2px; margin-top: 6px; padding: 8px 10px; border-radius: 11px; background: #f2eeff; color: #211F3A; }
    .ot__marca { font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #5F3FE0; }
    .ot__texto { font-size: 13px; line-height: 1.4; letter-spacing: normal; color: #211F3A; white-space: pre-wrap; overflow-wrap: anywhere; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpttiaTranscripcionComponent {
  @Input() t: TranscripcionOpttia | null | undefined = null;
}
