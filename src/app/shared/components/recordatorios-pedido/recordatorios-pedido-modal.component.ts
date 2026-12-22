import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { CarteraService } from '../../services/cartera/cartera.service';
import { EventoRecordatorio } from '../../services/cartera/cartera.models';

/**
 * Ticket 1385: «Recordatorios de cobro» en el detalle del pedido. Solo LEE el historial que ya existe
 * (`GET /v1/treasury/cobro/recordatorio/historial?orderId=`): cuándo se le recordó el pago al cliente, por qué canal,
 * quién lo envió y si salió o falló. Para enviar uno nuevo se usa «Recordar pago» de Cartera o de «Sin pago».
 */
import { CopMonedaPipe } from '../../pipes/cop-moneda.pipe';

@Component({
  selector: 'app-recordatorios-pedido-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule, CopMonedaPipe],
  template: `
    <div class="modal-header">
      <h5 class="modal-title"><i class="pi pi-send me-2" aria-hidden="true"></i>{{ 'cartera.recordatorio.pedidoTitulo' | translate }}<span class="rp-pedido" *ngIf="nroPedido"> · {{ nroPedido }}</span></h5>
      <button type="button" class="btn-close" [attr.aria-label]="'comun.cerrar' | translate" (click)="activeModal.dismiss()"></button>
    </div>
    <div class="modal-body">
      <div class="rp-estado" *ngIf="cargando" role="status"><i class="pi pi-spin pi-spinner" aria-hidden="true"></i> {{ 'comun.cargando' | translate }}</div>
      <div class="rp-estado rp-estado-error" *ngIf="error" role="alert">{{ error }}</div>
      <div class="rp-vacio" *ngIf="!cargando && !error && !eventos.length">
        <i class="pi pi-inbox" aria-hidden="true"></i>
        <strong>{{ 'cartera.recordatorio.pedidoVacioTitulo' | translate }}</strong>
        <span>{{ 'cartera.recordatorio.historialVacio' | translate }}</span>
      </div>
      <ul class="rp-lista" *ngIf="eventos.length">
        <li *ngFor="let e of eventos" class="rp-fila">
          <span class="rp-chip" [ngClass]="e.resultado === 'enviado' ? 'rp-chip-ok' : 'rp-chip-mal'">{{ (e.resultado === 'enviado' ? 'cartera.recordatorio.estado_enviado' : 'cartera.recordatorio.estado_fallido') | translate }}</span>
          <span class="rp-dato"><strong>{{ e.fecha | date:'dd/MM/yyyy HH:mm' }}</strong> · {{ (e.canal === 'whatsapp' ? 'cartera.recordatorio.canalWhatsapp' : 'cartera.recordatorio.canalCorreo') | translate }}</span>
          <span class="rp-sub">{{ e.por }}<ng-container *ngIf="e.destino"> · {{ e.destino }}</ng-container></span>
          <span class="rp-monto">{{ e.saldo | copMoneda }}</span>
        </li>
      </ul>
    </div>
    <div class="modal-footer">
      <button type="button" class="rp-cerrar" (click)="activeModal.dismiss()">{{ 'comun.cerrar' | translate }}</button>
    </div>
  `,
  styles: [`
    .rp-pedido { color: #6b6785; font-weight: 600; }
    .rp-estado { padding: 0.6rem 0.8rem; border-radius: 11px; background: #EFEBFF; color: #5F3FE0; font-size: 13px; font-weight: 600; letter-spacing: normal; }
    .rp-estado-error { background: #fdecec; color: #b3261e; }
    .rp-vacio { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; padding: 1.4rem 1rem; text-align: center; color: #6b6785; font-size: 13px; letter-spacing: normal; }
    .rp-vacio i { font-size: 1.6rem; color: #5F3FE0; }
    .rp-vacio strong { color: #211F3A; font-size: 14px; }
    .rp-lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .rp-fila { display: grid; grid-template-columns: auto 1fr auto; gap: 0.1rem 0.7rem; align-items: center; padding: 0.6rem 0.8rem; border: 1px solid #E4DEF7; border-radius: 11px; background: #fff; font-size: 13px; color: #211F3A; letter-spacing: normal; }
    .rp-chip { grid-row: 1 / span 2; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
    .rp-chip-ok { background: #e3f6ec; color: #11713f; }
    .rp-chip-mal { background: #fdecec; color: #b3261e; }
    .rp-sub { grid-column: 2; color: #6b6785; font-size: 12px; overflow-wrap: anywhere; }
    .rp-monto { grid-column: 3; grid-row: 1 / span 2; font-weight: 700; }
    .rp-cerrar { background: #fff; border: 1px solid #E4DEF7; border-radius: 11px; padding: 0.45rem 1rem; font-weight: 600; color: #211F3A; letter-spacing: normal; }
    .rp-cerrar:focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 2px; }
  `],
})
export class RecordatoriosPedidoModalComponent implements OnInit {
  @Input() orderId = '';
  @Input() nroPedido = '';
  eventos: EventoRecordatorio[] = [];
  cargando = true;
  error = '';

  constructor(public activeModal: NgbActiveModal, private cartera: CarteraService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.cartera.recordatorioHistorialDePedido(this.orderId).subscribe({
      next: (r) => { this.eventos = r.eventos || []; this.cargando = false; this.cdr.markForCheck(); },
      error: (err) => { this.cargando = false; this.error = err?.error?.message || 'No se pudo cargar el historial.'; this.cdr.markForCheck(); },
    });
  }
}

export function abrirRecordatoriosPedido(modal: NgbModal, orderId: string, nroPedido: string): void {
  const ref = modal.open(RecordatoriosPedidoModalComponent, { size: 'lg', centered: true, scrollable: true });
  const i = ref.componentInstance as RecordatoriosPedidoModalComponent;
  i.orderId = orderId;
  i.nroPedido = nroPedido;
}
