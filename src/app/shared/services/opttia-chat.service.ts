import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { OpttiaSupportConfirmationService } from './opttia-support-confirmation.service';
import { OpttiaSupportState } from './opttia-support-state';
import { OpttiaSupportView } from './opttia-support.types';
import { OpttiaApprovalService } from './opttia-approval.service';
import { OpttiaApprovalState } from './opttia-approval-state';
import { OPTTIA_APPROVAL_EVENT, OPTTIA_APPROVAL_TOOL, OpttiaApprovalView } from './opttia-approval.types';
import { contextoDeConversacion, pantallaParaOpttia } from './opttia-pantalla';
import { Observable } from 'rxjs';
import { hayReferencias, hayTarjetas, limpiarReferencias, OpttiaTarjetas, validarTarjetas } from './opttia-tarjetas';
import {
  KatuqCommerceContext,
  KatuqCommerceContextService
} from './security/katuq-commerce-context.service';

export type OpttiaMessageRole = 'user' | 'assistant';

export interface OpttiaAccess {
  allowed: boolean;
  plan: string;
  remaining: number;
  limit: number;
  resetTime: string | null;
  tools: string[];
  message?: string;
  supportTicketCreation?: boolean;
}

export interface OpttiaChatMessage {
  id: string;
  role: OpttiaMessageRole;
  content: string;
  createdAt: Date;
  remoteId?: string;
  includeInContext?: boolean;
  /** Productos y pedidos que el texto menciona, armados por código con los datos del comercio. */
  tarjetas?: OpttiaTarjetas;
}

export interface OpttiaInterruptAction {
  id: string;
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
}

export interface OpttiaInterrupt {
  id: string;
  title: string;
  message: string;
  resumeToken?: string;
  actions: OpttiaInterruptAction[];
}

interface OpttiaSseEvent {
  proposal?: unknown;
  approval?: unknown;
  value?: unknown;
  draft?: unknown;
  result?: unknown;
  access?: OpttiaAccess;
  type?: string;
  customType?: string;
  threadId?: string;
  session_id?: string;
  messageId?: string;
  delta?: unknown;
  message?: string;
  details?: string;
  id?: string;
  interruptId?: string;
  title?: string;
  resumeToken?: string;
  actions?: OpttiaInterruptAction[];
  productos?: unknown;
  pedidos?: unknown;
}

/**
 * Cliente web de Opttia (SupplyKai) para el botón flotante global.
 *
 * Se usa `fetch` porque Angular 14/HttpClient no expone el cuerpo incremental
 * de una respuesta POST SSE. Por la misma razón, los encabezados que normalmente
 * añade HttpInterceptor2 se construyen aquí, dentro del servicio y nunca en el
 * componente.
 */
@Injectable({ providedIn: 'root' })
export class OpttiaChatService implements OnDestroy {
  private readonly accessEndpoint = (environment as typeof environment & { opttiaAccessApi?: string }).opttiaAccessApi
    // Ticket 1373: sin la dirección fija de producción; la copia migrada
    // (app.katuq.com) mandaba su token al servidor de producción.
    || `${environment.urlApi}/v1/opttia/access`;
  private readonly accessSubject = new BehaviorSubject<OpttiaAccess | null>(null);
  readonly access$ = this.accessSubject.asObservable();
  accessLoading = false;

  get canSend(): boolean {
    const access = this.accessSubject.value;
    return !!access && access.allowed && (access.remaining === -1 || access.remaining > 0) && !this.supportSubmitting && !this.approvalSubmitting;
  }

  hasTool(name: string): boolean {
    return this.accessSubject.value?.tools.includes(name) === true;
  }

  // Una pantalla (p. ej. la Central de Abastecimiento, D-401) puede pedir que se abra
  // el chat con una pregunta ya escrita. La pregunta queda en la caja de texto y la
  // persona la envía: así se respetan el consentimiento y el cupo del plan.
  private readonly openRequestSubject = new Subject<string>();
  readonly openRequested$ = this.openRequestSubject.asObservable();
  private pendingDraft: string | null = null;

  askFromScreen(question: string): void {
    const text = (question || '').trim();
    if (!text) return;
    this.pendingDraft = text;
    this.openRequestSubject.next(text);
  }

  // Ticket 1340: Opttia se abre desde el encabezado (ya no hay botón flotante). El componente
  // flotante (menú y chat) avisa si está montado; el encabezado solo muestra el botón entonces.
  private readonly menuToggleSubject = new Subject<void>();
  readonly menuToggleRequested$ = this.menuToggleSubject.asObservable();
  private readonly launcherSubject = new BehaviorSubject<boolean>(false);
  readonly launcherDisponible$ = this.launcherSubject.asObservable();

  toggleMenuFromHeader(): void {
    this.menuToggleSubject.next();
  }

  setLauncherDisponible(disponible: boolean): void {
    this.launcherSubject.next(disponible);
  }

  /** El chat la toma al abrirse; después se borra para no repetirla. */
  takePendingDraft(): string | null {
    const draft = this.pendingDraft;
    this.pendingDraft = null;
    return draft;
  }

  async refreshAccess(): Promise<void> {
    const session = this.readSession();
    this.accessSubject.next(null);
    if (!session) return;
    this.accessLoading = true;
    try {
      const response = await fetch(this.accessEndpoint, { headers: this.buildHeaders(session, 'application/json') });
      if (!response.ok) throw new Error(await this.readHttpError(response));
      const access = await response.json() as OpttiaAccess;
      const current = this.readSession();
      if (current?.token !== session.token || current?.companyId !== session.companyId) return;
      if (typeof access.allowed !== 'boolean' || !Number.isFinite(access.remaining) || !Array.isArray(access.tools)) {
        throw new Error('Katuq no devolvió una autorización válida para Opttia.');
      }
      this.accessSubject.next(access);
      this.support.setEnabled(access.supportTicketCreation === true);
      this.approval.setEnabled(access.tools.includes(OPTTIA_APPROVAL_TOOL));
    } catch (error: any) {
      if (this.readSession()?.token === session.token) this.errorSubject.next(error.message || 'No se pudo verificar el cupo.');
    } finally {
      this.accessLoading = false;
    }
  }
  private readonly endpoint = (environment as typeof environment & { opttiaBasicApi?: string }).opttiaBasicApi || `${(
    (environment as typeof environment & { opttiaApi?: string }).opttiaApi
    || (environment as typeof environment & { adkBackendApi?: string }).adkBackendApi
    || `${environment.urlApi}/adk`
  ).replace(/\/$/, '')}/agui/basic/v1`;
  private readonly initialMessage: OpttiaChatMessage = {
    id: 'opttia-welcome',
    role: 'assistant',
    content: '¡Hola! Soy Opttia. Puedo ayudarte con la información de Katuq que tu rol tenga autorizada. ¿Qué quieres saber?',
    createdAt: new Date(),
    includeInContext: false
  };

  private readonly messagesSubject = new BehaviorSubject<OpttiaChatMessage[]>([
    this.initialMessage
  ]);
  private readonly sendingSubject = new BehaviorSubject<boolean>(false);
  private readonly errorSubject = new BehaviorSubject<string | null>(null);
  private readonly interruptSubject = new BehaviorSubject<OpttiaInterrupt | null>(null);

  readonly messages$ = this.messagesSubject.asObservable();
  readonly sending$ = this.sendingSubject.asObservable();
  readonly error$ = this.errorSubject.asObservable();
  readonly interrupt$ = this.interruptSubject.asObservable();

  private abortController: AbortController | null = null;
  private sessionId: string | null = null;
  private activeSessionScope: string | null = null;
  /** Sube con cada clear(): las tarjetas que llegan de una conversación anterior se ignoran. */
  private conversationEpoch = 0;
  private readonly tarjetasEndpoint = `${environment.urlApi}/v1/opttia/tarjetas`;
  private readonly support: OpttiaSupportState;
  readonly support$: Observable<OpttiaSupportView | null>;
  private readonly approval: OpttiaApprovalState;
  readonly approval$: Observable<OpttiaApprovalView | null>;
  get approvalSubmitting(): boolean { return this.approval?.submitting === true; }
  get supportSubmitting(): boolean { return this.support?.submitting === true; }
  private readonly sessionChanged = () => {
    this.support.synchronize(this.commerceContext.resolve());
    this.approval.synchronize(this.commerceContext.resolve());
    if (localStorage.getItem(this.consentStorageKey) !== 'accepted') { this.support.reset(); this.approval.reset(); }
  };

  get isSending(): boolean {
    return this.sendingSubject.value;
  }

  get companyId(): string | null {
    return this.readSession()?.companyId || null;
  }

  get commerceName(): string {
    return this.readSession()?.displayName || 'Datos de Katuq';
  }

  get consentStorageKey(): string {
    const session = this.readSession();
    const scope = session
      ? [session.companyId, session.email || session.userNit || 'user'].map(encodeURIComponent).join('.')
      : 'unknown';
    return `opttia.aiDataSharingConsent.v1.${scope}`;
  }

  constructor(
    private readonly ngZone: NgZone,
    private readonly commerceContext: KatuqCommerceContextService,
    confirmation: OpttiaSupportConfirmationService,
    approval: OpttiaApprovalService
  ) {
    this.support = new OpttiaSupportState(confirmation, () => this.commerceContext.resolve(),
      () => localStorage.getItem(this.consentStorageKey) === 'accepted');
    this.support$ = this.support.view$;
    this.approval = new OpttiaApprovalState(approval, () => this.commerceContext.resolve(),
      () => localStorage.getItem(this.consentStorageKey) === 'accepted');
    this.approval$ = this.approval.view$;
    window.addEventListener('storage', this.sessionChanged);
    window.addEventListener('focus', this.sessionChanged);
  }

  confirmSupport(): Promise<void> { return this.support.confirm(); }
  cancelSupport(): void { this.support.cancel(); }
  confirmApproval(reason?: string): Promise<void> { return this.approval.confirm(reason); }
  cancelApproval(): void { this.approval.cancel(); }

  /** Evita mostrar por un instante la conversación de otra sesión del navegador. */
  prepareForCurrentSession(): void {
    const session = this.readSession();
    if (session) this.ensureSessionScope(session);
    void this.refreshAccess();
  }

  async sendMessage(content: string, continueSupportReport = false): Promise<void> {
    const text = content.trim();
    if (!text || this.isSending) return;
    if (!this.canSend) {
      this.errorSubject.next('Verifica tu cupo y permisos antes de enviar otro mensaje.');
      return;
    }

    const session = this.readSession();
    if (!session) {
      this.errorSubject.next('Tu sesión de Katuq no está disponible. Vuelve a iniciar sesión.');
      return;
    }
    this.ensureSessionScope(session);
    const supportDraft = this.support.takeDraft(continueSupportReport);
    this.errorSubject.next(null);
    this.interruptSubject.next(null);

    // Memoria corta: los últimos mensajes de esta conversación viajan con la pregunta para que
    // Opttia entienda «¿y ayer?». El servidor no guarda nada y vuelve a consultar los datos.
    const anteriores = contextoDeConversacion(this.messagesSubject.value);
    const screen = pantallaParaOpttia(window.location.pathname);

    this.addMessage({
      id: this.generateId('user'),
      role: 'user',
      content: text,
      createdAt: new Date()
    });

    const body = {
      company: session.companyId,
      messages: [...anteriores, { role: 'user' as const, content: text }],
      ...(screen ? { screen } : {}),
      ...(supportDraft ? { supportDraft } : {})
    };

    const requestController = new AbortController();
    this.abortController = requestController;
    this.sendingSubject.next(true);

    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: this.buildHeaders(session, 'text/event-stream'),
        body: JSON.stringify(body),
        signal: requestController.signal
      });

      if (!response.ok) {
        throw new Error(await this.readHttpError(response));
      }

      if (!response.body) {
        throw new Error('Opttia respondió sin contenido. Intenta nuevamente.');
      }

      await this.consumeEventStream(response.body, () => this.abortController === requestController && !requestController.signal.aborted
        && this.readSession()?.token === session.token && this.readSession()?.companyId === session.companyId);
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        this.errorSubject.next(
          error?.message || 'No fue posible conectar con Opttia. Intenta nuevamente.'
        );
      }
    } finally {
      // Si el usuario canceló y ya inició otra pregunta, este request anterior
      // no puede apagar ni soltar el controlador de la conversación nueva.
      if (this.abortController === requestController) {
        this.sendingSubject.next(false);
        this.abortController = null;
        void this.refreshAccess();
      }
    }
  }

  async respondToInterrupt(interrupt: OpttiaInterrupt, action: string): Promise<void> {
    if (!interrupt.resumeToken || !this.sessionId) {
      this.errorSubject.next('Esta acción debe confirmarse desde la aplicación web de Opttia.');
      return;
    }

    const session = this.readSession();
    if (!session) {
      this.errorSubject.next('Tu sesión de Katuq no está disponible. Vuelve a iniciar sesión.');
      return;
    }
    this.ensureSessionScope(session);
    this.sendingSubject.next(true);
    this.errorSubject.next(null);

    try {
      const response = await fetch(`${this.endpoint}/interrupt`, {
        method: 'POST',
        headers: this.buildHeaders(session, 'application/json'),
        body: JSON.stringify({
          company: session.companyId,
          session_id: this.sessionId,
          interrupt_id: interrupt.id,
          resume_token: interrupt.resumeToken,
          action
        })
      });

      if (!response.ok) {
        throw new Error(await this.readHttpError(response));
      }

      this.interruptSubject.next(null);
      if (response.headers.get('content-type')?.includes('text/event-stream') && response.body) {
        await this.consumeEventStream(response.body);
        return;
      }
      this.addMessage({
        id: this.generateId('assistant'),
        role: 'assistant',
        content: action === 'reject'
          ? 'Acción cancelada. No hice cambios en Katuq.'
          : 'Confirmación enviada. Opttia continuará con la acción autorizada.',
        createdAt: new Date(),
        includeInContext: false
      });
    } catch (error: any) {
      this.errorSubject.next(error?.message || 'No fue posible enviar la confirmación.');
    } finally {
      this.sendingSubject.next(false);
    }
  }

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
    this.sendingSubject.next(false);
  }

  clear(): void {
    this.support.reset();
    this.approval.reset();
    this.cancel();
    this.conversationEpoch++;
    this.sessionId = null;
    this.interruptSubject.next(null);
    this.errorSubject.next(null);
    this.messagesSubject.next([{ ...this.initialMessage, createdAt: new Date() }]);
  }

  dismissError(): void {
    this.errorSubject.next(null);
  }

  ngOnDestroy(): void {
    this.cancel();
    this.support.reset();
    this.approval.reset();
    window.removeEventListener('storage', this.sessionChanged);
    window.removeEventListener('focus', this.sessionChanged);
  }

  private async consumeEventStream(stream: ReadableStream<Uint8Array>, isCurrent = () => true): Promise<void> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

      const lines = buffer.split(/\r?\n/);
      buffer = done ? '' : (lines.pop() || '');

      for (const line of lines) {
        if (isCurrent()) this.processSseLine(line);
      }

      if (done) {
        if (buffer.trim() && isCurrent()) this.processSseLine(buffer);
        break;
      }
    }
  }

  private processSseLine(line: string): void {
    if (!line.startsWith('data:')) return;

    const raw = line.slice(5).trim();
    if (!raw || raw === '[DONE]') return;

    try {
      this.ngZone.run(() => this.handleEvent(JSON.parse(raw) as OpttiaSseEvent));
    } catch {
      // Un evento parcial o no textual no debe derribar toda la conversación.
    }
  }

  private handleEvent(event: OpttiaSseEvent): void {
    if (event.type === 'katuq:ACCESS' && event.access) {
      this.accessSubject.next(event.access);
      this.support.setEnabled(event.access.supportTicketCreation === true);
      this.approval.setEnabled(Array.isArray(event.access.tools) && event.access.tools.includes(OPTTIA_APPROVAL_TOOL));
      return;
    }
    const type = event.customType || event.type;

    switch (type) {
      case OPTTIA_APPROVAL_EVENT:
        // Tolerante: si el evento no llega o viene raro, no pasa nada.
        this.approval.setEnabled(this.hasTool(OPTTIA_APPROVAL_TOOL));
        this.approval.receive(event.proposal || event.approval || event.value);
        break;
      case 'katuq:SUPPORT_PROPOSAL':
      case 'katuq:SUPPORT_DRAFT':
      case 'katuq:SUPPORT_RESULT':
        this.support.setEnabled(this.accessSubject.value?.supportTicketCreation === true);
        this.support.receive(type, event.proposal || event.draft || event.result);
        break;
      case 'RUN_STARTED':
        this.sessionId = event.threadId || event.session_id || this.sessionId;
        break;

      case 'TEXT_MESSAGE_START':
        if (event.messageId) this.startAssistantMessage(event.messageId);
        break;

      case 'TEXT_MESSAGE_CONTENT':
        if (event.messageId && typeof event.delta === 'string') {
          this.appendAssistantText(event.messageId, event.delta);
        }
        break;

      case 'TEXT_MESSAGE_END':
        this.removeEmptyAssistantMessage(event.messageId);
        break;

      case 'katuq:REFERENCES':
        void this.loadCards(event);
        break;

      case 'katuq:FINAL_RESPONSE':
        if (event.message && !this.hasAssistantText(event.message)) {
          this.addMessage({
            id: event.messageId || this.generateId('assistant'),
            role: 'assistant',
            content: event.message,
            createdAt: new Date(),
            remoteId: event.messageId
          });
        }
        break;

      case 'INTERRUPT':
        this.handleInterrupt(event);
        break;

      case 'RUN_ERROR':
        this.errorSubject.next(
          event.message || event.details || 'Opttia no pudo completar la consulta.'
        );
        break;
    }
  }

  /** Pide los datos de las tarjetas. Si falla no se muestra nada: el texto ya llegó. */
  private async loadCards(event: OpttiaSseEvent): Promise<void> {
    const remoteId = event.messageId;
    const refs = limpiarReferencias(event);
    const session = this.readSession();
    if (!remoteId || !session || !hayReferencias(refs)) return;
    const epoch = this.conversationEpoch;
    const params: string[] = [];
    if (refs.productos.length) params.push(`productos=${refs.productos.map(encodeURIComponent).join(',')}`);
    if (refs.pedidos.length) params.push(`pedidos=${refs.pedidos.map(encodeURIComponent).join(',')}`);
    try {
      const response = await fetch(`${this.tarjetasEndpoint}?${params.join('&')}`, {
        headers: this.buildHeaders(session, 'application/json')
      });
      if (!response.ok) return;
      const tarjetas = validarTarjetas(await response.json());
      const current = this.readSession();
      if (epoch !== this.conversationEpoch
        || current?.token !== session.token || current?.companyId !== session.companyId) return;
      if (!hayTarjetas(tarjetas)) return;
      const messages = [...this.messagesSubject.value];
      const index = messages.findIndex(message => message.remoteId === remoteId);
      if (index < 0) return;
      messages[index] = { ...messages[index], tarjetas };
      this.ngZone.run(() => this.messagesSubject.next(messages));
    } catch {
      // Sin tarjetas: la respuesta en texto ya está completa.
    }
  }

  private handleInterrupt(event: OpttiaSseEvent): void {
    const actions = Array.isArray(event.actions) && event.actions.length
      ? event.actions
      : [
          { id: 'approve', label: 'Confirmar', variant: 'primary' as const },
          { id: 'reject', label: 'Cancelar', variant: 'secondary' as const }
        ];

    this.interruptSubject.next({
      id: event.interruptId || event.id || this.generateId('interrupt'),
      title: event.title || 'Confirmación requerida',
      message: event.message || event.details || 'Opttia necesita tu autorización para continuar.',
      resumeToken: event.resumeToken,
      actions
    });
  }

  private startAssistantMessage(remoteId: string): void {
    if (this.messagesSubject.value.some(message => message.remoteId === remoteId)) return;

    this.addMessage({
      id: this.generateId('assistant'),
      role: 'assistant',
      content: '',
      createdAt: new Date(),
      remoteId
    });
  }

  private appendAssistantText(remoteId: string, delta: string): void {
    const messages = [...this.messagesSubject.value];
    let index = messages.findIndex(message => message.remoteId === remoteId);

    if (index < 0) {
      this.startAssistantMessage(remoteId);
      index = this.messagesSubject.value.findIndex(message => message.remoteId === remoteId);
      if (index < 0) return;
      messages.splice(0, messages.length, ...this.messagesSubject.value);
    }

    messages[index] = {
      ...messages[index],
      content: `${messages[index].content}${delta}`
    };
    this.messagesSubject.next(messages);
  }

  private removeEmptyAssistantMessage(remoteId?: string): void {
    if (!remoteId) return;
    const messages = this.messagesSubject.value.filter(message =>
      message.remoteId !== remoteId || message.content.trim().length > 0
    );
    this.messagesSubject.next(messages);
  }

  private hasAssistantText(content: string): boolean {
    return this.messagesSubject.value.some(message =>
      message.role === 'assistant' && message.content.trim() === content.trim()
    );
  }

  private addMessage(message: OpttiaChatMessage): void {
    this.messagesSubject.next([...this.messagesSubject.value, message]);
  }

  private ensureSessionScope(session: KatuqCommerceContext): void {
    const scope = `${session.companyId}|${session.email || session.userNit || 'user'}`;
    if (this.activeSessionScope && this.activeSessionScope !== scope) {
      this.clear();
    }
    this.activeSessionScope = scope;
  }

  private readSession(): KatuqCommerceContext | null {
    const session = this.commerceContext.resolve();
    this.support?.synchronize(session);
    return session;
  }

  private buildHeaders(session: KatuqCommerceContext, accept: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': accept,
      'Authorization': `Bearer ${session.token}`,
      'company': session.companyId
    };

    if (session.userNit) headers['user'] = session.userNit;
    if (session.usageCode) headers['usage-code'] = session.usageCode;
    if (session.email) headers['email'] = session.email;
    return headers;
  }

  private async readHttpError(response: Response): Promise<string> {
    let message = '';
    try {
      const body = (await response.json()) as { message?: string; error?: string; detail?: string };
      message = body.message || body.error || body.detail || '';
    } catch {
      // El status conserva un diagnóstico útil si el backend no devuelve JSON.
    }

    if (response.status === 401) {
      return message || 'Opttia no aceptó la sesión actual. Vuelve a iniciar sesión.';
    }
    if (response.status === 403) {
      return message || 'Tu usuario no tiene permiso para usar esta función de Opttia.';
    }
    return message || `Opttia no está disponible en este momento (HTTP ${response.status}).`;
  }

  private generateId(prefix: string): string {
    const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${random}`;
  }
}
