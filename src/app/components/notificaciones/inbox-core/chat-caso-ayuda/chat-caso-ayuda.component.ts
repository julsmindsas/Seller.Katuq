import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import Swal from 'sweetalert2';
import { MesaAyudaService } from '../../../mesa-de-ayuda/mesa-ayuda.service';

/**
 * «Crear caso de ayuda» desde un chat (ticket 1320, Fase 2). Igual en WhatsApp, Instagram y Facebook: crea un caso de la
 * mesa de ayuda de los clientes de la empresa con el chat de origen. Si ese chat ya tiene un caso abierto, no crea otro.
 * El servidor comprueba que el chat sea de la empresa y qué roles pueden crear casos.
 */
@Component({
  selector: 'app-chat-caso-ayuda',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button *ngIf="visible" type="button" class="cc-boton" (click)="crear()" [disabled]="ocupado" [title]="'mesaAyuda.desdeChat.boton' | translate">
      <i class="pi" [ngClass]="ocupado ? 'pi-spin pi-spinner' : 'pi-ticket'" aria-hidden="true"></i>
      <span class="cc-texto">{{ 'mesaAyuda.desdeChat.boton' | translate }}</span>
    </button>
  `,
  styles: [`
    :host { display: contents; }
    .cc-boton { display: inline-flex; align-items: center; gap: 6px; background: transparent; border: 1px solid var(--ds-line-soft, #E4DDFB); border-radius: 11px; padding: 6px 12px; font: inherit; font-size: 13px; font-weight: 700; color: var(--ds-accent-ink, #5F3FE0); cursor: pointer; letter-spacing: normal; }
    .cc-texto { color: inherit; font-size: inherit; }
    .cc-boton:focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 2px; }
    .cc-boton:disabled { opacity: .6; cursor: default; }
  `],
})
export class ChatCasoAyudaComponent {
  @Input() threadId: string | null = null;
  @Input() canal: string | null = null;
  ocupado = false;

  constructor(
    private readonly servicio: MesaAyudaService, private readonly translate: TranslateService,
    private readonly toastr: ToastrService, private readonly cdr: ChangeDetectorRef,
  ) {}

  /** Solo los canales de conversación con la mesa de ayuda (no TikTok) y con hilo propio. */
  get visible(): boolean { return !!this.threadId && ['whatsapp', 'instagram', 'facebook'].includes(String(this.canal)); }

  async crear(): Promise<void> {
    if (!this.threadId || !this.canal || this.ocupado) return;
    const t = (k: string) => this.translate.instant(k);
    const r = await Swal.fire({
      title: t('mesaAyuda.desdeChat.titulo'), input: 'text', inputLabel: t('mesaAyuda.asunto'),
      inputAttributes: { maxlength: '140', autocomplete: 'off' }, showCancelButton: true, confirmButtonColor: '#5F3FE0',
      confirmButtonText: t('mesaAyuda.desdeChat.crear'), cancelButtonText: t('mesaAyuda.cancelar'),
      inputValidator: (v: string) => ((v || '').trim().length >= 3 ? null : t('mesaAyuda.desdeChat.asuntoCorto')),
    });
    if (!r.isConfirmed) return;
    this.ocupado = true;
    this.servicio.desdeChat(this.canal, this.threadId, { asunto: String(r.value).trim() }).subscribe({
      next: (res) => {
        this.ocupado = false;
        this.toastr.success(this.translate.instant(res.existente ? 'mesaAyuda.desdeChat.yaExiste' : 'mesaAyuda.desdeChat.creado', { nro: res.data?.nro }));
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.ocupado = false;
        this.toastr.error((typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('mesaAyuda.errorCrear'));
        this.cdr.markForCheck();
      },
    });
  }
}
