import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { Subscription } from 'rxjs';

import { AtencionService } from '../../../../shared/services/messaging/atencion.service';
import { GestionService, HallazgoSupervisor, SenalSupervisor, TipoSenal } from '../../../../shared/services/messaging/gestion.service';

/**
 * Ticket 1668: lo que Opttia marcó en el chat abierto. El asesor ve la recomendación; quien coordina, además, puede
 * pasar el chat a la persona propuesta (con «Asignar», que ya exige coordinar) y dar la señal por atendida o
 * descartada. Opttia solo señala y sugiere: nada de esto le escribe al cliente. Funciona igual en WhatsApp,
 * Instagram, Facebook y TikTok. Si el supervisor está apagado o no hay señal, no se muestra nada.
 */
@Component({
  selector: 'app-chat-supervision',
  templateUrl: './chat-supervision.component.html',
  styleUrls: ['./chat-supervision.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSupervisionComponent implements OnChanges, OnDestroy {
  @Input() threadId: string | null = null;
  /** Quien coordina ve la propuesta de cambio y los botones de resolver. */
  @Input() coordina = false;
  /** Avisa para refrescar la lista (el chat cambió de dueño). */
  @Output() cambio = new EventEmitter<void>();

  senal: SenalSupervisor | null = null;
  ocupado = false;
  error = false;
  readonly claveTipo: Record<TipoSenal, string> = {
    queja_no_reportada: 'notificaciones.supervisor.tipo.queja',
    inconforme: 'notificaciones.supervisor.tipo.inconforme',
    fraude: 'notificaciones.supervisor.tipo.fraude',
    calidad_informacion: 'notificaciones.supervisor.tipo.calidad',
  };
  private sub?: Subscription;

  constructor(
    private readonly gestion: GestionService,
    private readonly atencion: AtencionService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(c: SimpleChanges): void {
    if (!c['threadId']) return;
    this.senal = null;
    this.error = false;
    this.sub?.unsubscribe();
    if (!this.threadId) return;
    this.sub = this.gestion.supervisorDeChat(this.threadId).subscribe({
      next: (r) => {
        this.senal = r.activo ? r.senal : null;
        this.cdr.markForCheck();
      },
      error: () => undefined, // sin señal el chat funciona igual
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  trackTipo(_i: number, h: HallazgoSupervisor): string {
    return h.tipo;
  }

  pasar(): void {
    const p = this.senal?.propuesta;
    if (!p || !this.threadId || this.ocupado) return;
    this.ocupado = true;
    this.error = false;
    const id = this.threadId;
    this.atencion.asignar(id, p.email).subscribe({
      next: () => this.resolver('atendida', true),
      error: () => {
        this.ocupado = false;
        this.error = true;
        this.cdr.markForCheck();
      },
    });
  }

  resolver(accion: 'atendida' | 'descartada', cambioDueno = false): void {
    if (!this.threadId) return;
    this.ocupado = true;
    this.error = false;
    this.gestion.resolverSenal(this.threadId, accion).subscribe({
      next: () => {
        this.senal = null;
        this.ocupado = false;
        if (cambioDueno) this.cambio.emit();
        this.cdr.markForCheck();
      },
      error: () => {
        this.ocupado = false;
        this.error = true;
        this.cdr.markForCheck();
      },
    });
  }
}
