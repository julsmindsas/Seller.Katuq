import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';

import { GestionService, PrioridadChat, VistaRetomar } from '../../../../shared/services/messaging/gestion.service';
import { WhatsappInboxService } from '../../whatsapp-inbox/whatsapp-inbox.service';

/**
 * Gestión de un chat (ticket 1663): posponer con recordatorio, prioridad, fijar arriba de la lista y, en WhatsApp con
 * la ventana de 24 h cerrada, «Retomar» con la plantilla aprobada. Funciona igual en WhatsApp, Instagram, Facebook y
 * TikTok (excepto «Retomar», que usa plantillas de WhatsApp). Llama al servidor por su cuenta y avisa con `cambio`
 * para que quien la aloja refresque la lista; el servidor decide los permisos.
 */
@Component({
  selector: 'app-chat-gestion',
  templateUrl: './chat-gestion.component.html',
  styleUrls: ['./chat-gestion.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatGestionComponent implements OnChanges {
  @Input() threadId: string | null = null;
  @Input() canal: 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'telegram' | 'web' = 'whatsapp';
  @Input() cerrado = false;
  @Input() pospuestoHasta: string | null = null;
  @Input() pospuestoNota = '';
  @Input() prioridad: PrioridadChat = 'normal';
  @Input() anclado = false;
  /** Solo WhatsApp: para «Retomar». */
  @Input() phoneHash: string | null = null;
  @Input() lineId: string | null = null;
  /** La ventana de 24 h ya cerró (solo entonces sale «Retomar»). */
  @Input() ventanaCerrada = false;

  @Output() cambio = new EventEmitter<void>();
  @Output() abrio = new EventEmitter<void>();

  abierto = false;
  ocupado = false;
  error = '';
  aviso = '';
  hasta = '';
  nota = '';
  retomar: VistaRetomar | null = null;
  retomarConfirmar = false;
  /** Ticket 1404: lo que han costado los mensajes de este chat; null mientras carga o si no aplica. */
  costoChat: { costoCOP: number | null; mensajes: number } | null = null;
  bloquearConfirmar = false;

  constructor(
    private readonly gestion: GestionService,
    private readonly inbox: WhatsappInboxService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(c: SimpleChanges): void {
    if (c['threadId'] && !c['threadId'].firstChange) this.reiniciar();
    if ((c['threadId'] || c['ventanaCerrada']) && this.abierto) this.cargarRetomar();
    if (c['threadId'] && this.abierto) this.cargarCosto();
  }

  /** Mínimo del selector: dentro de 5 minutos, en la hora local del navegador (`AAAA-MM-DDThh:mm`). */
  get minimo(): string {
    return this.aLocal(new Date(Date.now() + 5 * 60 * 1000));
  }

  get esWhatsapp(): boolean {
    return this.canal === 'whatsapp';
  }

  get marca(): number {
    return (this.pospuestoHasta ? 1 : 0) + (this.prioridad !== 'normal' ? 1 : 0) + (this.anclado ? 1 : 0);
  }

  alternar(): void {
    this.abierto = !this.abierto;
    if (!this.abierto) return this.reiniciar();
    this.abrio.emit();
    this.cargarRetomar();
    this.cargarCosto();
  }

  /** Lo cierra quien lo aloja porque se abrió otro panel (no corta una petición en curso). */
  cerrarPanel(): void {
    if (!this.abierto || this.ocupado) return;
    this.reiniciar();
    this.cdr.markForCheck();
  }

  /** Atajos: en 1 hora, mañana a las 9 a. m. */
  atajo(tipo: 'hora' | 'manana'): void {
    const d = new Date();
    if (tipo === 'hora') d.setHours(d.getHours() + 1);
    else {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    }
    this.hasta = this.aLocal(d);
  }

  posponer(): void {
    if (!this.threadId || this.ocupado) return;
    const t = Date.parse(this.hasta);
    if (!Number.isFinite(t) || t <= Date.now()) {
      this.error = this.traducir.instant('notificaciones.gestion.posponer.horaInvalida');
      return;
    }
    this.ejecutar(this.gestion.posponer(this.threadId, new Date(t).toISOString(), this.nota.trim() || undefined), 'notificaciones.gestion.posponer.hecho');
  }

  reactivar(): void {
    if (!this.threadId || this.ocupado) return;
    this.ejecutar(this.gestion.reactivar(this.threadId), 'notificaciones.gestion.posponer.reactivado');
  }

  cambiarPrioridad(valor: string): void {
    if (!this.threadId || this.ocupado || !['alta', 'normal', 'baja'].includes(valor)) return;
    this.ejecutar(this.gestion.prioridad(this.threadId, valor as PrioridadChat), 'notificaciones.gestion.prioridad.hecho');
  }

  alternarAnclado(): void {
    if (!this.threadId || this.ocupado) return;
    this.ejecutar(this.gestion.fijar(this.threadId, !this.anclado), this.anclado ? 'notificaciones.gestion.fijar.suelto' : 'notificaciones.gestion.fijar.hecho');
  }

  /** Ticket 1664: bloquear al contacto (sus mensajes dejan de entrar y el chat se cierra). */
  pedirBloquear(): void {
    this.bloquearConfirmar = true;
    this.error = '';
  }

  bloquear(): void {
    if (!this.threadId || this.ocupado) return;
    const id = this.threadId;
    this.bloquearConfirmar = false;
    this.ocupado = true;
    this.error = '';
    this.aviso = '';
    this.gestion.bloquear(id).subscribe({
      next: (r) => {
        this.ocupado = false;
        this.aviso = this.traducir.instant(r.yaBloqueado ? 'notificaciones.gestion.bloquear.yaEstaba' : 'notificaciones.gestion.bloquear.hecho');
        this.cambio.emit();
        this.cdr.markForCheck();
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado = false;
        this.error = (e && e.error && typeof e.error.message === 'string' && e.error.message) || this.traducir.instant('notificaciones.gestion.error');
        this.cdr.markForCheck();
      },
    });
  }

  pedirRetomar(): void {
    this.retomarConfirmar = true;
    this.error = '';
  }

  /** Envía la plantilla de retomar por la misma ruta de «Enviar plantilla» (no contactar, saldo y dueño del chat). */
  confirmarRetomar(): void {
    const r = this.retomar;
    if (!this.phoneHash || !r || !r.disponible || !r.plantilla || this.ocupado) return;
    this.ocupado = true;
    this.error = '';
    this.inbox.enviarPlantillaAlChat(this.phoneHash, this.lineId, { templateName: r.plantilla, languageCode: r.idioma || 'es', variables: [] }).subscribe({
      next: () => {
        this.ocupado = false;
        this.retomarConfirmar = false;
        this.aviso = this.traducir.instant('notificaciones.gestion.retomar.enviado');
        this.cambio.emit();
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.ocupado = false;
        this.retomarConfirmar = false;
        this.error = this.mensajeRetomar(e);
        this.cdr.markForCheck();
      },
    });
  }

  costoTexto(): string {
    const c = this.retomar?.costoCOP;
    if (c === null || c === undefined) return this.traducir.instant('notificaciones.gestion.retomar.costoNoSe');
    return `$${Math.round(c).toLocaleString('es-CO')} COP`;
  }

  /** Ticket 1404: costo acumulado del chat de WhatsApp (solo lectura; en redes no aplica). */
  private cargarCosto(): void {
    this.costoChat = null;
    if (!this.esWhatsapp || !this.threadId) return;
    const id = this.threadId;
    this.gestion.costoDeChat(id).subscribe({
      next: (r) => {
        if (this.threadId !== id) return;
        this.costoChat = r && r.aplica ? { costoCOP: r.costoCOP, mensajes: r.mensajes } : null;
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  costoChatTexto(): string {
    const c = this.costoChat?.costoCOP;
    return c === null || c === undefined ? '' : `$${Math.round(c).toLocaleString('es-CO')}`;
  }

  private cargarRetomar(): void {
    this.retomar = null;
    this.retomarConfirmar = false;
    if (!this.esWhatsapp || !this.threadId || !this.ventanaCerrada || this.cerrado) return;
    const id = this.threadId;
    this.gestion.retomarVista(id).subscribe({
      next: (v) => {
        if (this.threadId !== id) return;
        this.retomar = v;
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  private ejecutar(obs: import('rxjs').Observable<unknown>, clave: string): void {
    this.ocupado = true;
    this.error = '';
    this.aviso = '';
    obs.subscribe({
      next: () => {
        this.ocupado = false;
        this.aviso = this.traducir.instant(clave);
        this.hasta = '';
        this.nota = '';
        this.cambio.emit();
        this.cdr.markForCheck();
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado = false;
        this.error = (e && e.error && typeof e.error.message === 'string' && e.error.message) || this.traducir.instant('notificaciones.gestion.error');
        this.cdr.markForCheck();
      },
    });
  }

  private mensajeRetomar(e: HttpErrorResponse): string {
    const code = e && e.error && (e.error.error || e.error.code);
    const claves: Record<string, string> = {
      INSUFFICIENT_BALANCE: 'notificaciones.gestion.retomar.sinSaldo',
      opted_out: 'notificaciones.gestion.retomar.noContactar',
      CHAT_CON_DUENO: 'notificaciones.gestion.retomar.conDueno',
    };
    return this.traducir.instant(claves[String(code)] || 'notificaciones.gestion.retomar.error');
  }

  private reiniciar(): void {
    this.abierto = false;
    this.error = '';
    this.aviso = '';
    this.hasta = '';
    this.nota = '';
    this.retomar = null;
    this.retomarConfirmar = false;
    this.bloquearConfirmar = false;
  }

  private aLocal(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
}
