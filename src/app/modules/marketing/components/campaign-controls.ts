import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import Swal from 'sweetalert2';

// Controles de presentación compartidos. Cada canal conserva sus propias consultas y permisos.
@Component({
  selector: 'kt-campaign-channels', standalone: true, imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="canales" aria-label="Canal de la campaña" *ngIf="email || mobile">
      <ng-container *ngIf="channel !== 'app'; else commercial">
        <button type="button" [attr.aria-pressed]="channel === 'whatsapp'" (click)="select.emit('whatsapp')"><i class="fa fa-whatsapp" aria-hidden="true"></i> WhatsApp</button>
        <button type="button" *ngIf="email" [attr.aria-pressed]="channel === 'correo'" (click)="select.emit('correo')"><i class="pi pi-envelope" aria-hidden="true"></i> Correo</button>
      </ng-container>
      <ng-template #commercial>
        <a routerLink="/marketing/campanas"><i class="pi pi-arrow-left" aria-hidden="true"></i> Otros canales</a>
      </ng-template>
      <a *ngIf="mobile" routerLink="/marketing/campanas/app" [attr.aria-current]="channel === 'app' ? 'page' : null"><i class="pi pi-mobile" aria-hidden="true"></i> App</a>
    </nav>
  `,
  styles: [`
    :host:empty { display:none }
    .canales { display:inline-flex; flex-wrap:wrap; gap:4px; padding:4px; border-radius:12px; background:var(--ds-tile) }
    button, a { border:0; background:transparent; padding:8px 12px; border-radius:9px; font-size:13px; font-weight:700; color:var(--ds-body); cursor:pointer; text-decoration:none }
    [aria-pressed=true], [aria-current] { background:var(--ds-surface); color:var(--ds-accent-ink); box-shadow:var(--ds-shadow-panel) }
    :focus-visible { outline:3px solid var(--ds-focus) !important }
  `],
})
export class CampaignChannelsComponent {
  @Input() channel: 'whatsapp' | 'correo' | 'app';
  @Input() email = false;
  @Input() mobile = false;
  @Output() select = new EventEmitter<'whatsapp' | 'correo'>();
}

@Component({
  selector: 'kt-campaign-list', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="loading" class="panel-loading" role="status"><i class="pi pi-spin pi-spinner" aria-hidden="true"></i> Cargando campañas…</div>
    <div *ngIf="!loading && empty" class="panel-empty"><ng-content select="[emptyState]"></ng-content></div>
    <ng-content></ng-content>
  `,
  styles: [`
    :host { display:block }
    .panel-loading, .panel-empty { color:var(--ds-body); font-size:.85rem; padding:1.5rem 0; text-align:center }
  `],
})
export class CampaignListComponent {
  @Input() loading = false;
  @Input() empty = false;
}

@Component({
  selector: 'kt-campaign-steps', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="cc__pasos" aria-label="Pasos de la campaña">
      <button *ngFor="let name of steps; index as i" type="button" class="cc__paso"
              [attr.aria-current]="step === i + 1 ? 'step' : null" [class.is-hecho]="step > i + 1"
              [disabled]="busy || i + 1 > until" (click)="go.emit(i + 1)">
        <span class="cc__paso-n">{{ i + 1 }}</span> {{ name }}
      </button>
    </nav>
  `,
  styles: [`
    .cc__pasos { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:14px }
    .cc__paso { display:inline-flex; align-items:center; gap:8px; border:1px solid var(--ds-line-strong); background:var(--ds-surface); color:var(--ds-body); border-radius:99px; padding:7px 14px 7px 8px; font-size:13px; font-weight:700; cursor:pointer }
    button:disabled { opacity:.8; cursor:not-allowed }
    button[aria-current] { color:var(--ds-accent-ink); border-color:var(--ds-accent-ink); background:var(--ds-accent-soft) }
    button.is-hecho { color:var(--ds-ok) }
    .cc__paso-n { width:22px; height:22px; border-radius:50%; display:inline-grid; place-items:center; background:var(--ds-tile); font-size:11.5px; font-weight:800; color:inherit }
    button:focus-visible { outline:3px solid var(--ds-focus) !important }
  `],
})
export class CampaignStepsComponent {
  readonly steps = ['A quién', 'Qué dice', 'Revisar y enviar'];
  @Input() step: number;
  @Input() until: number;
  @Input() busy = false;
  @Output() go = new EventEmitter<number>();
}

@Component({
  selector: 'kt-campaign-schedule', standalone: true, imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset [disabled]="busy">
      <legend>Cuándo</legend>
      <label><input type="radio" name="cuando" value="ya" [ngModel]="mode" (ngModelChange)="modeChange.emit($event)"> {{ nowLabel }}</label>
      <label><input type="radio" name="cuando" value="programar" [ngModel]="mode" (ngModelChange)="modeChange.emit($event)"> Programar</label>
      <input *ngIf="mode === 'programar'" type="datetime-local" aria-label="Fecha y hora de envío" [ngModel]="date" (ngModelChange)="dateChange.emit($event)">
      <ng-content></ng-content>
    </fieldset>
  `,
  styles: [`
    fieldset { margin:0; padding:0; border:0; color:var(--ds-body) }
    legend { float:none; margin:0; color:var(--ds-body); font-size:11px; font-weight:800; text-transform:uppercase }
    label { margin:6px 0 0; font-size:13px; color:var(--ds-ink); display:block }
    input { accent-color:var(--ds-accent) }
    input[type=datetime-local] { margin-top:8px; width:100%; min-width:0; border:1px solid var(--ds-control-border); border-radius:11px; background:var(--ds-chip-bg); color:var(--ds-ink); padding:8px 10px; font-family:inherit }
    input:focus-visible { outline:3px solid var(--ds-focus) !important }
  `],
})
export class CampaignScheduleComponent {
  @Input() nowLabel = 'Ahora';
  @Input() mode: 'ya' | 'programar';
  @Input() date: string;
  @Input() busy = false;
  @Output() modeChange = new EventEmitter<'ya' | 'programar'>();
  @Output() dateChange = new EventEmitter<string>();
}

export function confirmCampaignCancellation() {
  return Swal.fire({
    icon: 'warning',
    title: '¿Cancelar la campaña?',
    text: 'Lo que ya salió no se recupera; lo pendiente no se envía.',
    showCancelButton: true,
    confirmButtonText: 'Sí, cancelar',
    cancelButtonText: 'No',
    focusCancel: true,
  });
}
