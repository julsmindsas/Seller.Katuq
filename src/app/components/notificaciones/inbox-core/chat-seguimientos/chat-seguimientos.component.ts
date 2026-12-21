import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { Subscription } from 'rxjs';

import { GestionService, SeguimientoChat } from '../../../../shared/services/messaging/gestion.service';

/**
 * Ticket 1305: seguimientos del chat y consentimiento del cliente (Ley 1581). El asesor agenda un seguimiento con fecha,
 * hora y texto; ve los que Opttia propone y los aprueba o descarta; y anota si el cliente aceptó el tratamiento de sus
 * datos o pidió la baja. Funciona igual en WhatsApp, Instagram, Facebook y TikTok. El servidor valida todo (fecha futura,
 * tope de pendientes, chat abierto y sin baja).
 */
@Component({
  selector: 'app-chat-seguimientos',
  templateUrl: './chat-seguimientos.component.html',
  styleUrls: ['./chat-seguimientos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSeguimientosComponent implements OnChanges, OnDestroy {
  @Input() threadId: string | null = null;

  seguimientos: SeguimientoChat[] = [];
  abierto = false;
  cuando = '';
  texto = '';
  guardando = false;
  error = '';
  ok = '';
  /** Estado de consentimiento anotado en esta sesión (el listado completo está en Ajustes). */
  consentimiento: '' | 'acepta' | 'baja' = '';
  private sub?: Subscription;

  /** Claves literales de cada estado (así el chequeo de i18n las encuentra). */
  readonly claveEstado: Readonly<Record<string, string>> = {
    pendiente: 'notificaciones.seguimientos.estado.pendiente',
    propuesto: 'notificaciones.seguimientos.estado.propuesto',
    enviado: 'notificaciones.seguimientos.estado.enviado',
    cancelado: 'notificaciones.seguimientos.estado.cancelado',
    sin_ventana: 'notificaciones.seguimientos.estado.sinVentana',
    descartado: 'notificaciones.seguimientos.estado.descartado',
  };

  constructor(
    private readonly gestion: GestionService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(c: SimpleChanges): void {
    if (!c['threadId']) return;
    this.seguimientos = [];
    this.error = '';
    this.ok = '';
    this.consentimiento = '';
    this.sub?.unsubscribe();
    if (!this.threadId) return;
    this.cargar();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private cargar(): void {
    if (!this.threadId) return;
    this.sub?.unsubscribe();
    this.sub = this.gestion.seguimientosDeChat(this.threadId).subscribe({
      next: (r) => {
        this.seguimientos = r.seguimientos || [];
        this.cdr.markForCheck();
      },
      error: () => undefined, // sin seguimientos el chat funciona igual
    });
  }

  get propuestas(): number {
    return this.seguimientos.filter((s) => s.estado === 'propuesto').length;
  }

  alternar(): void {
    this.abierto = !this.abierto;
  }

  /** Mínimo del selector de fecha: ahora, en la hora local, como pide `datetime-local`. */
  get minimo(): string {
    const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }

  agendar(): void {
    if (!this.threadId || this.guardando) return;
    const fecha = this.cuando ? new Date(this.cuando) : null;
    if (!fecha || Number.isNaN(fecha.getTime())) {
      this.error = 'notificaciones.seguimientos.chat.errorFecha';
      return;
    }
    this.guardando = true;
    this.error = '';
    this.ok = '';
    this.gestion.agendarSeguimiento(this.threadId, fecha.toISOString(), this.texto).subscribe({
      next: () => {
        this.guardando = false;
        this.texto = '';
        this.cuando = '';
        this.ok = 'notificaciones.seguimientos.chat.agendado';
        this.cargar();
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : 'notificaciones.seguimientos.chat.errorAgendar';
        this.cdr.markForCheck();
      },
    });
  }

  accion(s: SeguimientoChat, accion: 'cancelar' | 'aprobar' | 'descartar'): void {
    if (!this.threadId) return;
    this.error = '';
    this.gestion.accionSeguimiento(this.threadId, s.id, accion).subscribe({
      next: () => this.cargar(),
      error: (e) => {
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : 'notificaciones.seguimientos.chat.errorAccion';
        this.cdr.markForCheck();
      },
    });
  }

  anotar(estado: 'acepta' | 'baja'): void {
    if (!this.threadId) return;
    this.error = '';
    this.ok = '';
    this.gestion.registrarConsentimiento(this.threadId, estado).subscribe({
      next: () => {
        this.consentimiento = estado;
        this.ok = estado === 'acepta' ? 'notificaciones.consentimiento.chat.anotoAcepta' : 'notificaciones.consentimiento.chat.anotoBaja';
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : 'notificaciones.consentimiento.chat.error';
        this.cdr.markForCheck();
      },
    });
  }

  trackSeg(_i: number, s: SeguimientoChat): string {
    return s.id;
  }
}
