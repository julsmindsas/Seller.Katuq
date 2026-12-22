import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { LineaResumen } from '../../../../shared/services/messaging/messaging.models';

/**
 * Número del comercio por el que va un chat (D-437). No pinta nada si el chat
 * es del número compartido de Katuq (`linea` null). No depende del canal.
 */
@Component({
  selector: 'app-linea-chip',
  template: `
    <span class="linea-etiqueta" *ngIf="linea" [class.linea-etiqueta--compacta]="compacta"
          [attr.title]="titulo">
      <i [class]="icono" aria-hidden="true"></i>
      <span class="linea-etiqueta__nombre">{{ linea.displayName || linea.displayPhone }}</span>
      <span class="linea-etiqueta__tel" *ngIf="!compacta && linea.displayName">{{ linea.displayPhone }}</span>
    </span>
  `,
  styles: [`
    :host { display: inline-flex; min-width: 0; max-width: 100%; }
    .linea-etiqueta {
      display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 100%;
      padding: 2px 9px; border-radius: 20px;
      background: #efe9ff; border: 1px solid #ddd3fb; color: #5F3FE0;
      font-size: 11px !important; font-weight: 700; line-height: 1.5; white-space: nowrap;
    }
    .linea-etiqueta i { font-size: 12px; color: #5F3FE0; }
    .linea-etiqueta__nombre,
    .linea-etiqueta__tel {
      overflow: hidden; text-overflow: ellipsis;
      font-size: 11px !important; letter-spacing: normal; color: #5F3FE0 !important;
    }
    .linea-etiqueta__tel { font-weight: 600; color: #8f8bab !important; }
    .linea-etiqueta--compacta { padding: 1px 8px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChipLineaComponent {
  @Input() linea: LineaResumen | null | undefined = null;
  /** Solo el nombre, para filas angostas de la lista. */
  @Input() compacta = false;
  /** Ícono del canal: WhatsApp por defecto; las cuentas de Instagram y Facebook pasan el suyo. */
  @Input() icono = 'fa fa-whatsapp';

  /** Nombre y teléfono del número, sin «null» ni separadores sueltos cuando falta uno. */
  get titulo(): string {
    return [this.linea?.displayName, this.linea?.displayPhone]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' · ');
  }
}
