import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { Subscription } from 'rxjs';

import { CampoChat, GestionService } from '../../../../shared/services/messaging/gestion.service';

/**
 * Ticket 1675: campos personalizados del chat (los que el comercio definió para la cola de este chat). El asesor los
 * llena durante la atención; el servidor valida (cédula, NIT, correo, celular, número de pedido o lista) y exige los
 * obligatorios al cerrar a mano. Funciona igual en WhatsApp, Instagram, Facebook y TikTok. Sin campos definidos no se
 * muestra nada.
 */
@Component({
  selector: 'app-chat-campos',
  templateUrl: './chat-campos.component.html',
  styleUrls: ['./chat-campos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCamposComponent implements OnChanges, OnDestroy {
  @Input() threadId: string | null = null;

  campos: CampoChat[] = [];
  valores: Record<string, string> = {};
  borrador: Record<string, string> = {};
  abierto = false;
  guardando = false;
  error = '';
  ok = false;
  private sub?: Subscription;

  constructor(
    private readonly gestion: GestionService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(c: SimpleChanges): void {
    if (!c['threadId']) return;
    this.campos = [];
    this.valores = {};
    this.borrador = {};
    this.error = '';
    this.ok = false;
    this.sub?.unsubscribe();
    if (!this.threadId) return;
    this.sub = this.gestion.camposDeChat(this.threadId).subscribe({
      next: (r) => this.aplicar(r),
      error: () => undefined, // sin campos el chat funciona igual
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private aplicar(r: { campos: CampoChat[]; valores: Record<string, string> }): void {
    this.campos = r.campos || [];
    this.valores = r.valores || {};
    this.borrador = { ...this.valores };
    this.cdr.markForCheck();
  }

  get faltan(): number {
    return this.campos.filter((c) => c.obligatorioAlCerrar && !this.valores[c.id as string]).length;
  }

  alternar(): void {
    this.abierto = !this.abierto;
  }

  cambiar(id: string, v: string): void {
    this.borrador = { ...this.borrador, [id]: v };
    this.ok = false;
    this.error = '';
  }

  guardar(): void {
    if (!this.threadId || this.guardando) return;
    const cambios: Record<string, string | null> = {};
    for (const c of this.campos) {
      const id = c.id as string;
      const nuevo = (this.borrador[id] || '').trim();
      const viejo = this.valores[id] || '';
      if (nuevo !== viejo) cambios[id] = nuevo === '' ? null : nuevo;
    }
    if (!Object.keys(cambios).length) {
      this.ok = true;
      return;
    }
    this.guardando = true;
    this.error = '';
    this.gestion.guardarCamposDeChat(this.threadId, cambios).subscribe({
      next: (r) => {
        this.guardando = false;
        this.ok = true;
        this.aplicar(r);
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : 'notificaciones.campos.errorGuardar';
        this.cdr.markForCheck();
      },
    });
  }

  trackCampo(_i: number, c: CampoChat): string {
    return c.id as string;
  }
}
