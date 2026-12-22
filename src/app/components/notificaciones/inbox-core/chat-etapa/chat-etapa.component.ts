import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { CrmService } from '../../../crm/services/crm.service';
import { CrmStage } from '../../../crm/models/crm.models';

/**
 * Oportunidad del cliente en CRM › Pipeline, desde el chat (ticket 1664): mover de etapa la que ya existe o, si el
 * cliente tiene ficha pero ninguna oportunidad, crearla en «Nuevo». Usa las rutas del CRM (con su alcance por
 * comercial); no guarda nada propio. Igual en WhatsApp y en redes.
 */
@Component({
  selector: 'app-chat-etapa',
  templateUrl: './chat-etapa.component.html',
  styleUrls: ['./chat-etapa.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEtapaComponent implements OnChanges {
  /** Oportunidad existente (id del lead = id de la ficha). */
  @Input() leadId: string | null = null;
  /** Etapa actual, por su nombre o su clave. */
  @Input() etapa: string | null = null;
  /** Ficha del cliente (para crear la oportunidad si aún no hay). */
  @Input() clienteId: string | null = null;
  /** `leadId` o `clienteId` + etapa nueva elegida. */
  @Output() cambio = new EventEmitter<{ leadId: string; etapa: string }>();

  etapas: CrmStage[] = [];
  actual = '';
  ocupado = false;
  error = '';
  cargado = false;

  constructor(private readonly crm: CrmService, private readonly traducir: TranslateService, private readonly cdr: ChangeDetectorRef) {}

  get puedeCrear(): boolean {
    return !this.leadId && !!this.clienteId;
  }

  get visible(): boolean {
    return !!this.leadId || !!this.clienteId;
  }

  ngOnChanges(c: SimpleChanges): void {
    if (c['leadId'] || c['clienteId']) this.error = '';
    if (!this.cargado && this.visible) this.cargar();
    this.actual = this.claveDe(this.etapa);
  }

  alElegir(clave: string): void {
    const id = this.leadId || this.clienteId;
    if (!id || !clave || this.ocupado) return;
    this.ocupado = true;
    this.error = '';
    this.crm.updatePipeline(id, { stage: clave }).subscribe((r) => {
      this.ocupado = false;
      if (r && r.success !== false && !r.blocked) {
        this.actual = clave;
        this.cambio.emit({ leadId: id, etapa: this.etiquetaDe(clave) });
      } else {
        this.actual = this.claveDe(this.etapa);
        this.error = this.traducir.instant(r && r.blocked ? 'notificaciones.etapa.errorGanado' : 'notificaciones.etapa.error');
      }
      this.cdr.markForCheck();
    });
  }

  crear(): void {
    this.alElegir('nuevo');
  }

  private cargar(): void {
    this.cargado = true;
    this.crm.getStages().subscribe((r) => {
      this.etapas = (r.stages || []).filter((s) => s.active !== false);
      this.actual = this.claveDe(this.etapa);
      this.cdr.markForCheck();
    });
  }

  private claveDe(valor: string | null): string {
    const v = String(valor || '').trim().toLowerCase();
    if (!v) return '';
    const s = this.etapas.find((e) => e.key.toLowerCase() === v || (e.label || '').toLowerCase() === v);
    return s ? s.key : '';
  }

  private etiquetaDe(clave: string): string {
    return this.etapas.find((e) => e.key === clave)?.label || clave;
  }
}
