import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';

import { EstadoAsesor, MiembroEquipo } from '../../services/messaging/messaging.models';

interface OpcionEquipo {
  label: string;
  value: string;
  /** Ticket 1671: estado y chats abiertos, solo si quien aloja los mandó (la lista de «Pasar» de quien coordina). */
  estado?: EstadoAsesor;
  chats?: number;
}

/**
 * Selector de personas del comercio (D-437). Recibe el equipo ya cargado y
 * devuelve emails: varios con `multiple` (p-multiSelect) o uno (p-dropdown).
 * En los dos modos la salida es un arreglo, para usarlo igual con `[(emails)]`.
 *
 * Ticket 1671: si el equipo trae estado o chats abiertos (lista de «Pasar» de quien coordina), cada opción los
 * muestra junto al nombre (modo de uno); si no, la opción es solo el nombre, como siempre.
 *
 * Los paneles se abren sobre `body` con z-index por encima de los modales de
 * ng-bootstrap, así funciona igual dentro de la tarjeta de integraciones.
 */
@Component({
  selector: 'app-selector-equipo',
  templateUrl: './selector-equipo.component.html',
  styleUrls: ['./selector-equipo.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectorEquipoComponent implements OnChanges {
  @Input() equipo: MiembroEquipo[] = [];
  @Input() emails: string[] = [];
  @Input() multiple = false;
  @Input() disabled = false;
  @Input() placeholder = 'Elige una persona';
  /** Emails que no se ofrecen (por ejemplo, el dueño actual al pasar un chat). */
  @Input() excluir: string[] = [];
  @Input() inputId?: string;
  /**
   * Ticket 1670: la opción muestra solo el nombre (quien aloja ya lo resolvió, nunca el correo) y el buscador
   * sigue encontrando también por correo. Sin él, como siempre: «Nombre (correo)».
   */
  @Input() soloNombre = false;

  @Output() emailsChange = new EventEmitter<string[]>();

  opciones: OpcionEquipo[] = [];
  valorMultiple: string[] = [];
  valorUnico: string | null = null;

  readonly overlay = { baseZIndex: 1100 };

  /** Con `soloNombre` el buscador mira el nombre y el correo (el valor de la opción). */
  get campoFiltro(): string {
    return this.soloNombre ? 'label,value' : 'label';
  }

  ngOnChanges(): void {
    const fuera = new Set((this.excluir || []).map((e) => (e || '').toLowerCase()));
    const visibles = (this.equipo || []).filter((m) => m && m.email && !fuera.has(m.email.toLowerCase()));
    // Con `soloNombre`, dos personas con el mismo nombre se distinguen por su correo.
    const repetidos = new Set<string>();
    const vistos = new Set<string>();
    for (const m of visibles) {
      const k = (m.nombre || '').trim().toLowerCase();
      if (k && vistos.has(k)) repetidos.add(k);
      vistos.add(k);
    }
    this.opciones = visibles.map((m) => {
      const unico = !repetidos.has((m.nombre || '').trim().toLowerCase());
      return {
        label: this.soloNombre && m.nombre && unico ? m.nombre : m.nombre ? `${m.nombre} (${m.email})` : m.email,
        value: m.email,
        ...(m.estado === 'disponible' || m.estado === 'ausente' ? { estado: m.estado } : {}),
        ...(typeof m.chatsAbiertos === 'number' && m.chatsAbiertos >= 0 ? { chats: m.chatsAbiertos } : {}),
      };
    });
    const actuales = Array.isArray(this.emails) ? this.emails.filter(Boolean) : [];
    this.valorMultiple = [...actuales];
    this.valorUnico = actuales[0] || null;
  }

  alCambiarVarios(valor: string[] | null): void {
    this.valorMultiple = valor || [];
    this.emailsChange.emit([...this.valorMultiple]);
  }

  alCambiarUno(valor: string | null): void {
    this.valorUnico = valor || null;
    this.emailsChange.emit(this.valorUnico ? [this.valorUnico] : []);
  }
}
