import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { ComercioPublico } from '../../shared/services/cobro/cuenta-cliente.service';

/** Marco con la marca del comercio (no la de Katuq): logo o nombre arriba, contacto abajo. */
@Component({
  selector: 'app-marco-comercio',
  template: `
    <div class="mc" [style.--mc-color]="comercio?.color || null">
      <header class="mc-cabeza">
        <img *ngIf="comercio?.logo && !sinLogo; else nombre" class="mc-logo" [src]="comercio!.logo" [alt]="comercio!.nombre" (error)="sinLogo = true">
        <ng-template #nombre><div class="mc-nombre">{{ comercio?.nombre }}</div></ng-template>
        <ng-content select="[marco-accion]"></ng-content>
      </header>
      <main class="mc-cuerpo" [class.mc-angosto]="angosto"><ng-content></ng-content></main>
      <footer class="mc-pie" *ngIf="comercio">
        <a *ngIf="comercio.whatsapp" [href]="'https://wa.me/' + comercio.whatsapp" target="_blank" rel="noopener"><i class="pi pi-whatsapp" aria-hidden="true"></i> {{ 'cuentaCliente.escribeA' | translate:{ comercio: comercio.nombre } }}</a>
        <div>{{ 'cuentaCliente.pie' | translate }}</div>
      </footer>
    </div>`,
  styleUrls: ['./marco-comercio.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarcoComercioComponent {
  @Input() comercio: ComercioPublico | null = null;
  @Input() angosto = false;
  sinLogo = false;
}
