import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';

import { ColaBasica, DuenoChat, MiembroEquipo } from '../../../../shared/services/messaging/messaging.models';
import { equipoConNombres, nombreDeAsesor } from './nombre-asesor';

/** Contador para ids únicos de la ayuda de cada franja (accesibilidad). */
let contadorFranjas = 0;

/**
 * Franja de "quién atiende" el chat (D-437). Solo presentación: emite Tomar,
 * Soltar y Pasar y el buzón del canal llama al servidor, que es quien decide.
 *
 * - Sin dueño: "Sin asignar" y Tomar.
 * - Dueño propio: Soltar.
 * - Quien coordina (administrador o supervisor): Pasar a otra persona y quitarle el dueño.
 * - Con `puedePasar`, el dueño también pasa su chat; con `conNota`, con una nota opcional.
 * - Si el chat es de otra persona, dice por qué no se puede escribir.
 */
@Component({
  selector: 'app-chat-dueno',
  templateUrl: './chat-dueno.component.html',
  styleUrls: ['./chat-dueno.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDuenoComponent implements OnChanges {
  @Input() dueno: DuenoChat | null = null;
  /** Email de la sesión. */
  @Input() miEmail = '';
  /** Familia Administrador (se conserva para el buzón de WhatsApp actual). */
  @Input() esAdministrador = false;
  /** Quien coordina (administrador o supervisor, D-725): pasa el chat y quita el dueño. */
  @Input() coordina = false;
  /** El dueño o quien coordina puede pasar el chat. Sin él, solo pasa quien coordina. */
  @Input() puedePasar = false;
  /** Pide una nota opcional al pasar y emite `{ email, nota }` en vez del correo. */
  @Input() conNota = false;
  @Input() equipo: MiembroEquipo[] = [];
  /**
   * Ticket 1671: el equipo con estado (disponible o ausente) y chats abiertos de cada uno, para la lista de «Pasar».
   * Solo lo llena quien coordina; vacío = la lista usa `equipo` (solo nombres).
   */
  @Input() equipoPasar: MiembroEquipo[] = [];
  @Input() ocupado = false;
  /** [D-727] Colas activas a las que se puede pasar el chat. Debe ser un campo estable, no un getter. */
  @Input() colas: ColaBasica[] = [];
  /** [D-727] Cola actual del chat: no se ofrece como destino. */
  @Input() colaActualId: string | null = null;

  @Output() tomar = new EventEmitter<void>();
  @Output() soltar = new EventEmitter<void>();
  /** `Transferencia` ({ email? | colaId?, nota }) con `conNota`; el correo solo (string) si no, como hoy. */
  @Output() pasar = new EventEmitter<any>();
  /** Ticket 1671: se abrió «Pasar» (quien aloja puede traer el estado y la carga del equipo). */
  @Output() abrioPasar = new EventEmitter<void>();

  /** Id del texto de ayuda (aria-describedby), único por franja. Solo vista. */
  readonly idMotivo = `dueno-motivo-${++contadorFranjas}`;

  modoPasar = false;
  destino: string[] = [];
  nota = '';
  /** [D-727] A quién se pasa: una persona o una cola. */
  destinoTipo: 'persona' | 'cola' = 'persona';
  colaDestino = '';
  /** Colas ofrecidas (sin la actual): se arma al cambiar las entradas, no en cada revisión. */
  opcionesCola: ColaBasica[] = [];
  /** Los destinos de estos dos tipos son los que se ofrecen en el selector «Persona / Cola». */
  excluirDueno: string[] = [];
  /** Nombre de quien atiende: el del equipo, nunca el correo si se conoce su nombre. */
  nombreDueno = '';
  /** Equipo para «Pasar»: cada persona con su nombre (ticket 1670), nunca el correo como nombre. */
  equipoVista: MiembroEquipo[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['equipo'] || changes['equipoPasar']) {
      // Los nombres se resuelven con el equipo completo; el estado y la carga vienen de `equipoPasar` si llegó.
      const base = equipoConNombres(this.equipo);
      const extra = new Map((this.equipoPasar || []).map((m) => [(m.email || '').toLowerCase(), m]));
      this.equipoVista = extra.size
        ? base.map((m) => {
            const e = extra.get((m.email || '').toLowerCase());
            return e ? { ...m, estado: e.estado, chatsAbiertos: e.chatsAbiertos } : m;
          })
        : base;
    }
    if (changes['dueno'] || changes['equipo']) {
      this.nombreDueno = this.dueno ? nombreDeAsesor(this.dueno.email, this.dueno.nombre, this.equipo) : '';
    }
    if (changes['colas'] || changes['colaActualId']) {
      this.opcionesCola = (this.colas || []).filter((c) => c.activa && c.id !== this.colaActualId);
      if (this.colaDestino && !this.opcionesCola.some((c) => c.id === this.colaDestino)) this.colaDestino = '';
    }
    if (changes['dueno']) this.excluirDueno = this.dueno?.email ? [this.dueno.email] : [];
    if (changes['dueno']) {
      this.modoPasar = false;
      this.destino = [];
      this.nota = '';
    }
  }

  /** Quien coordina: la entrada nueva o el alias de administrador. */
  get coordinador(): boolean {
    return this.coordina || this.esAdministrador;
  }

  /** Se puede elegir entre persona y cola solo con nota (bandeja única) y colas activas. */
  get puedeCola(): boolean {
    return this.conNota && this.opcionesCola.length > 0;
  }

  get puedeConfirmar(): boolean {
    if (this.ocupado) return false;
    return this.destinoTipo === 'cola' ? !!this.colaDestino : !!this.destino[0];
  }

  elegirTipo(tipo: 'persona' | 'cola'): void {
    this.destinoTipo = tipo;
  }

  get mostrarPasar(): boolean {
    return this.coordinador || this.puedePasar;
  }

  get esMio(): boolean {
    return !!this.dueno && !!this.miEmail &&
      this.dueno.email.toLowerCase() === this.miEmail.toLowerCase();
  }

  get titulo(): string {
    if (!this.dueno) return 'notificaciones.owner.unassigned';
    return this.esMio ? 'notificaciones.owner.mine' : 'notificaciones.owner.other';
  }

  /** Texto del chip de estado: «Sin asignar», «Atiende: Ana» o «Lo atiendes tú». Solo vista. */
  get tituloChip(): string {
    return this.esMio ? 'notificaciones.owner.mineChip' : this.titulo;
  }

  /** Ayuda de una línea que se ve solo en pantallas anchas; el texto completo va en `motivo` (title y lector). */
  get ayudaCorta(): string {
    if (!this.dueno) return 'notificaciones.owner.takeHintShort';
    if (this.esMio) return '';
    return 'notificaciones.owner.onlyOwnerShort';
  }

  /** Por qué no se puede escribir, o qué hacer para que nadie más responda. */
  get motivo(): string {
    if (!this.dueno) return 'notificaciones.owner.takeHint';
    if (this.esMio) return '';
    return this.coordinador
      ? 'notificaciones.owner.onlyOwnerAdmin'
      : 'notificaciones.owner.onlyOwner';
  }

  abrirPasar(): void {
    this.modoPasar = true;
    this.destino = [];
    this.nota = '';
    this.destinoTipo = 'persona';
    this.colaDestino = '';
    this.abrioPasar.emit();
  }

  cancelarPasar(): void {
    this.modoPasar = false;
    this.destino = [];
    this.nota = '';
    this.colaDestino = '';
  }

  confirmarPasar(): void {
    if (!this.puedeConfirmar) return;
    const nota = (this.nota || '').trim().slice(0, 300);
    this.modoPasar = false;
    if (this.conNota && this.destinoTipo === 'cola') {
      this.pasar.emit({ colaId: this.colaDestino, nota });
    } else if (this.conNota) {
      this.pasar.emit({ email: this.destino[0], nota });
    } else {
      this.pasar.emit(this.destino[0]);
    }
    this.nota = '';
  }
}
