import { BehaviorSubject } from 'rxjs';
import { KatuqCommerceContext } from './security/katuq-commerce-context.service';
import { OpttiaApprovalService } from './opttia-approval.service';
import { OpttiaApprovalCard, OpttiaApprovalView, parseApprovalCard } from './opttia-approval.types';

/** Estado efímero de la tarjeta de aprobación: el comprobante vive solo aquí, en memoria. */
export class OpttiaApprovalState {
  private readonly subject = new BehaviorSubject<OpttiaApprovalView | null>(null);
  readonly view$ = this.subject.asObservable();
  private card: OpttiaApprovalCard | null = null;
  private scope: string | null = null;
  private generation = 0;
  private enabled = false;
  private expiryTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly approval: Pick<OpttiaApprovalService, 'approve'>,
    private readonly session: () => KatuqCommerceContext | null, private readonly consent: () => boolean) {}

  get submitting(): boolean { return this.subject.value?.status === 'submitting'; }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.card && !this.submitting) this.invalidate('revoked');
  }

  synchronize(session: KatuqCommerceContext | null): void {
    if (this.scope && (!session || this.scope !== this.fingerprint(session))) this.reset();
  }

  receive(input: unknown): void {
    const session = this.session();
    this.synchronize(session);
    if (!session || !this.enabled || !this.consent() || this.submitting) return;
    const card = parseApprovalCard(input);
    if (!card) return;
    this.reset();
    this.scope = this.fingerprint(session);
    this.card = card;
    this.subject.next({ status: 'review', display: card.display, expiresAt: card.expiresAt });
    this.armExpiration();
  }

  /** Una sola aprobación por tarjeta: el estado pasa a «submitting» antes de cualquier espera. */
  async confirm(reason?: string): Promise<void> {
    const current = this.subject.value, card = this.card;
    if (!card || !current || !['review', 'retry', 'uncertain'].includes(current.status)) return;
    const session = this.session();
    if (!session || this.scope !== this.fingerprint(session) || !this.enabled || !this.consent()) {
      this.invalidate('revoked'); return;
    }
    if (Date.parse(card.expiresAt) <= Date.now()) { this.invalidate('expired'); return; }
    const generation = ++this.generation;
    this.subject.next({ ...current, status: 'submitting', message: undefined });
    try {
      const result = await this.approval.approve(card, reason);
      if (generation !== this.generation) return;
      const fresh = this.session();
      if (!fresh || this.scope !== this.fingerprint(fresh) || !this.consent()) { this.reset(); return; }
      this.dropCapability();
      this.subject.next({ ...current, status: result.status === 'aplicado' ? 'done' : 'already', result, message: undefined });
    } catch (error: any) {
      if (generation !== this.generation) return;
      const fresh = this.session();
      if (!fresh || this.scope !== this.fingerprint(fresh) || !this.consent()) { this.reset(); return; }
      const kind = error?.kind;
      if (kind === 'failed') {
        this.dropCapability(); this.generation++;
        this.subject.next({ ...current, status: 'failed', message: error.message });
      } else if (kind === 'revoked') {
        this.invalidate('revoked');
      } else if (kind === 'retry') {
        this.subject.next({ ...current, status: 'retry', message: error.message });
        this.armExpiration();
      } else {
        this.subject.next({ ...current, status: 'uncertain',
          message: 'No pudimos confirmar si el cambio quedó hecho. Puedes volver a intentar: no se aplica dos veces. También puedes revisar el pedido en Katuq.' });
        this.armExpiration();
      }
    }
  }

  cancel(): void {
    const current = this.subject.value;
    if (!current || !['review', 'retry', 'uncertain'].includes(current.status)) return;
    this.dropCapability(); this.generation++;
    this.subject.next({ ...current, status: 'cancelled', message: undefined });
  }

  reset(): void {
    this.dropCapability(); this.generation++; this.scope = null; this.subject.next(null);
  }

  private invalidate(status: 'expired' | 'revoked'): void {
    const current = this.subject.value;
    if (!current) return;
    this.dropCapability(); this.generation++;
    this.subject.next({ ...current, status, message: undefined });
  }

  private armExpiration(): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    if (!this.card) return;
    const remaining = Date.parse(this.card.expiresAt) - Date.now();
    if (remaining <= 0) { this.invalidate('expired'); return; }
    this.expiryTimer = setTimeout(() => {
      if (!this.submitting && this.card) this.invalidate('expired');
    }, remaining);
  }

  private dropCapability(): void {
    this.card = null;
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    this.expiryTimer = undefined;
  }

  private fingerprint(session: KatuqCommerceContext): string {
    return JSON.stringify([session.companyId, session.email || session.userNit, session.token]);
  }
}
