import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { OpttiaVotosService, VotoOpttia } from './opttia-votos.service';

/** Pulgar arriba o abajo del asesor sobre una respuesta automática (ticket 1311); abajo admite un motivo. Igual en WhatsApp, Instagram y Facebook. */
@Component({
  selector: 'app-opttia-voto',
  templateUrl: './opttia-voto.component.html',
  styleUrls: ['./opttia-voto.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpttiaVotoComponent implements OnChanges, OnDestroy {
  @Input() threadId: string | null = null;
  @Input() mensajeId = '';
  voto: VotoOpttia | null = null;
  pidiendoMotivo = false;
  motivo = '';
  error = false;
  private sub?: Subscription;

  constructor(private readonly srv: OpttiaVotosService, private readonly cdr: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.sub?.unsubscribe();
    if (!this.threadId || !this.mensajeId) return;
    this.sub = this.srv.votos(this.threadId).subscribe((v) => { this.voto = v[this.mensajeId] || null; this.cdr.markForCheck(); });
  }
  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  arriba(): void { this.pidiendoMotivo = false; this.enviar('arriba'); }
  abajo(): void { this.pidiendoMotivo = true; this.cdr.markForCheck(); }
  confirmarAbajo(): void { this.pidiendoMotivo = false; this.enviar('abajo', this.motivo.trim()); }

  private enviar(v: VotoOpttia, motivo?: string): void {
    if (!this.threadId) return;
    this.error = false;
    this.srv.calificar(this.threadId, this.mensajeId, v, motivo).subscribe({ error: () => { this.error = true; this.cdr.markForCheck(); } });
  }
}
