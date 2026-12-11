import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { OpttiaApprovalView } from '../../services/opttia-approval.types';

@Component({
  selector: 'app-opttia-approval-card', standalone: true, imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './opttia-approval-card.component.html', styleUrls: ['./opttia-approval-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpttiaApprovalCardComponent {
  @Input() view!: OpttiaApprovalView;
  @Input() blocked = false;
  @Output() approveRequested = new EventEmitter<string>();
  @Output() cancelRequested = new EventEmitter<void>();

  /** Motivo opcional que escribe la persona; solo vive en esta tarjeta. */
  reason = '';

  get canAct(): boolean { return ['review', 'retry', 'uncertain'].includes(this.view.status); }
  get showDetails(): boolean { return !['cancelled'].includes(this.view.status); }

  get heading(): string {
    switch (this.view.status) {
      case 'submitting': return 'Aplicando el cambio';
      case 'done': return `${this.view.display.etiqueta} quedó en ${this.view.result?.estadoNuevo || this.view.display.estadoNuevo}`;
      case 'already': return `${this.view.display.etiqueta} ya estaba en ${this.view.result?.estadoNuevo || this.view.display.estadoNuevo}`;
      case 'failed': return 'No se hizo el cambio';
      case 'expired': return 'La aprobación venció';
      case 'revoked': return 'Revisa tu acceso';
      case 'cancelled': return 'Cambio descartado';
      case 'uncertain': return 'Falta comprobar el resultado';
      default: return this.view.display.titulo;
    }
  }

  approve(): void {
    if (!this.canAct || this.blocked) return;
    this.approveRequested.emit(this.reason);
  }
}
