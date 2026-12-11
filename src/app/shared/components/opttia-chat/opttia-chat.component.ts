import {
  AfterViewChecked,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
  ViewChild
} from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { OpttiaApprovalView } from '../../services/opttia-approval.types';
import { OpttiaSupportView } from '../../services/opttia-support.types';
import {
  OpttiaChatMessage,
  OpttiaChatService,
  OpttiaInterrupt
} from '../../services/opttia-chat.service';
import { preguntaComoFunciona, sugerenciasDeOpttia } from '../../services/opttia-pantalla';
import {
  fechaCorta, formatearPesos, OpttiaTarjetaPedido, OpttiaTarjetaProducto, rutaDePedido, rutaDeProducto
} from '../../services/opttia-tarjetas';

@Component({
  selector: 'app-opttia-chat',
  templateUrl: './opttia-chat.component.html',
  styleUrls: ['./opttia-chat.component.scss']
})
export class OpttiaChatComponent implements OnInit, OnDestroy, AfterViewChecked {
  @ViewChild('messagesContainer') private messagesContainer?: ElementRef<HTMLElement>;
  @Output() closeRequested = new EventEmitter<void>();

  messages: OpttiaChatMessage[] = [];
  pendingInterrupt: OpttiaInterrupt | null = null;
  draft = '';
  isSending = false;
  errorMessage: string | null = null;
  hasConsent = false;
  supportView: OpttiaSupportView | null = null;
  approvalView: OpttiaApprovalView | null = null;
  replyingToSupport = false;

  get suggestions(): string[] {
    // Cambian según la pantalla donde está la persona; sin zona conocida, las cuatro de siempre.
    return sugerenciasDeOpttia(window.location.pathname, tool => this.opttia.hasTool(tool));
  }

  private shouldScroll = false;
  private readonly destroy$ = new Subject<void>();

  constructor(
    public readonly opttia: OpttiaChatService,
    private readonly cdr: ChangeDetectorRef,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    this.opttia.prepareForCurrentSession();
    this.hasConsent = localStorage.getItem(this.consentKey) === 'accepted';

    // Pregunta que dejó una pantalla al abrir el chat (o mientras ya estaba abierto).
    const pending = this.opttia.takePendingDraft();
    if (pending) this.draft = pending;
    this.opttia.openRequested$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        const draft = this.opttia.takePendingDraft();
        if (draft) this.draft = draft;
        this.cdr.markForCheck();
      });

    this.opttia.messages$
      .pipe(takeUntil(this.destroy$))
      .subscribe(messages => {
        this.messages = messages;
        this.shouldScroll = true;
        this.cdr.markForCheck();
      });

    this.opttia.sending$
      .pipe(takeUntil(this.destroy$))
      .subscribe(isSending => {
        this.isSending = isSending;
        this.shouldScroll = true;
        this.cdr.markForCheck();
      });

    this.opttia.error$
      .pipe(takeUntil(this.destroy$))
      .subscribe(error => {
        this.errorMessage = error;
        this.cdr.markForCheck();
      });

    this.opttia.interrupt$
      .pipe(takeUntil(this.destroy$))
      .subscribe(interrupt => {
        this.pendingInterrupt = interrupt;
        this.shouldScroll = true;
        this.cdr.markForCheck();
      });
    this.opttia.approval$.pipe(takeUntil(this.destroy$)).subscribe(view => {
      this.approvalView = view;
      this.shouldScroll = true;
      this.cdr.markForCheck();
    });
    this.opttia.support$.pipe(takeUntil(this.destroy$)).subscribe(view => {
      this.supportView = view;
      if (!view || view.status !== 'draft') this.replyingToSupport = false;
      this.shouldScroll = true;
      this.cdr.markForCheck();
    });
  }

  ngAfterViewChecked(): void {
    if (!this.shouldScroll || !this.messagesContainer) return;
    const element = this.messagesContainer.nativeElement;
    element.scrollTop = element.scrollHeight;
    this.shouldScroll = false;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  acceptConsent(): void {
    localStorage.setItem(this.consentKey, 'accepted');
    this.hasConsent = true;
  }

  declineConsent(): void {
    this.closeRequested.emit();
  }

  withdrawConsent(): void {
    this.opttia.clear();
    localStorage.removeItem(this.consentKey);
    this.hasConsent = false;
  }

  async send(): Promise<void> {
    const text = this.draft.trim();
    if (!text || this.isSending || !this.hasConsent || !this.opttia.canSend) return;
    this.draft = '';
    const continueReport = this.replyingToSupport;
    this.replyingToSupport = false;
    await this.opttia.sendMessage(text, continueReport);
    if (this.errorMessage) this.draft = text;
  }

  /**
   * "Crear mi tienda con IA": solo si la herramienta le llegó a esta persona (bandera de la empresa y
   * administrador; el servidor decide). No se manda solo: llena el
   * cuadro con una frase que la persona completa, para que el nombre y lo que vende viajen JUNTOS con la intención.
   */
  get canSuggestStore(): boolean {
    return this.opttia.hasTool('get_single_step_store_link');
  }

  fillStoreDraft(): void {
    this.draft = 'Quiero crear mi tienda con IA. Mi negocio se llama … y vendo …';
  }

  fillSupportDraft(): void {
    this.replyingToSupport = false;
    this.draft = 'Necesito reportar un problema de Katuq: ';
  }

  completeSupportReport(): void {
    this.replyingToSupport = true;
    this.draft = '';
  }

  /** «¿Cómo funciona esto?» (ticket 1439): solo si a esta persona le llegó el centro de ayuda (bandera e interruptor los decide el servidor). */
  get canExplainScreen(): boolean {
    return this.opttia.hasTool('search_help_center');
  }

  explainScreen(): void {
    this.useSuggestion(preguntaComoFunciona(window.location.pathname));
  }

  useSuggestion(suggestion: string): void {
    this.draft = suggestion;
    void this.send();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void this.send();
    }
  }

  clearConversation(): void {
    this.opttia.clear();
  }

  respond(interrupt: OpttiaInterrupt, action: string): void {
    void this.opttia.respondToInterrupt(interrupt, action);
  }

  readonly pesos = formatearPesos;
  readonly fecha = (iso: string | null) => fechaCorta(iso);

  /** Navega a la pantalla real y deja el chat abierto. */
  abrirProducto(tarjeta: OpttiaTarjetaProducto): void {
    const ruta = rutaDeProducto(tarjeta);
    void this.router.navigate(ruta.commands, { queryParams: ruta.queryParams });
  }

  abrirPedido(tarjeta: OpttiaTarjetaPedido): void {
    const ruta = rutaDePedido(tarjeta);
    void this.router.navigate(ruta.commands, { queryParams: ruta.queryParams });
  }

  trackTarjeta(_: number, tarjeta: { id: string }): string {
    return tarjeta.id;
  }

  trackMessage(_: number, message: OpttiaChatMessage): string {
    return message.id;
  }

  private get consentKey(): string {
    return this.opttia.consentStorageKey;
  }
}
