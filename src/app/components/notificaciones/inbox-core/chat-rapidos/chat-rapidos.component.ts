import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';

import { RespuestaRapida } from '../../../../shared/services/messaging/messaging.models';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ChatVentaService } from '../../whatsapp-inbox/adjuntos/chat-venta/chat-venta.service';
import { SecurityService } from '../../../../shared/services/security/security.service';

/** Una opción de la lista: el comando y un resumen del texto. */
export interface OpcionRapida {
  comando: string;
  texto: string;
  /** Ticket 1305: enlace que se agrega al final del texto. */
  enlace?: string;
}

/** Cuántas opciones se ven a la vez. */
const MAX_VISIBLES = 8;

/** Cada lista de la página lleva su propio prefijo: dos chats abiertos no repiten ids. */
let siguienteLista = 0;

/**
 * Respuestas rápidas con comando (D-728). Se coloca dentro del formulario del cuadro de escribir, justo
 * encima del campo. Cuando lo escrito empieza con «/» y es solo un comando a medias (sin espacios), abre
 * la lista filtrada; flechas, Enter, Tab o clic insertan el texto (reemplaza el comando) con `{cliente}`,
 * `{asesor}` y `{comercio}` (ticket 1403) ya resueltos. Nunca envía: solo emite el texto nuevo del cuadro. Quien lo aloja pasa las teclas
 * del campo a `alTecla` y respeta lo que devuelve.
 */
@Component({
  selector: 'app-chat-rapidos',
  templateUrl: './chat-rapidos.component.html',
  styleUrls: ['./chat-rapidos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatRapidosComponent implements OnChanges {
  /** Catálogo del comercio: campo estable de quien aloja. */
  @Input() rapidos: RespuestaRapida[] = [];
  /** Lo que hay escrito en el cuadro. */
  @Input() texto = '';
  /** Nombre del contacto si se conoce; vacío = se quita la variable. */
  @Input() cliente = '';
  /** Nombre de quien escribe. */
  @Input() asesor = '';
  /** Ticket 1305: cola del chat; las respuestas con colas definidas solo salen en esas colas. */
  @Input() colaId: string | null = null;
  /** Ticket 1403: chat actual, para `{pedido}`, `{valor}` y `{estado}` (el pedido vivo más reciente de su cliente). */
  @Input() threadId: string | null = null;
  /** El cuadro no se puede usar (enviando o solo lectura). */
  @Input() deshabilitado = false;

  /** El texto nuevo completo del cuadro. */
  @Output() elegir = new EventEmitter<string>();

  /** Lista ya filtrada; se recalcula solo cuando cambian el texto o el catálogo. */
  opciones: OpcionRapida[] = [];
  abierta = false;
  indice = 0;
  /** Id de la lista (para `aria-controls` del cuadro de escribir). */
  readonly idLista = `rq-lista-${++siguienteLista}`;
  /** Texto con el que se cerró la lista a mano (Esc): no se reabre hasta que cambie. */
  private cerradaPara: string | null = null;

  constructor(
    private cdr: ChangeDetectorRef,
    private security: SecurityService,
    private venta: ChatVentaService,
    private translate: TranslateService,
    private toastr: ToastrService
  ) {}

  ngOnChanges(): void {
    this.recalcular();
  }

  /** `true` si la tecla era de la lista y ya se atendió: quien aloja no debe hacer nada más con ella. */
  alTecla(ev: KeyboardEvent): boolean {
    if (!this.abierta || !this.opciones.length || ev.isComposing) return false;
    switch (ev.key) {
      case 'ArrowDown':
        this.indice = (this.indice + 1) % this.opciones.length;
        break;
      case 'ArrowUp':
        this.indice = (this.indice - 1 + this.opciones.length) % this.opciones.length;
        break;
      case 'Enter':
      case 'Tab':
        if (ev.shiftKey) return false;
        this.insertar(this.opciones[this.indice]);
        break;
      case 'Escape':
        this.cerradaPara = this.texto;
        this.abierta = false;
        break;
      default:
        return false;
    }
    ev.preventDefault();
    // OnPush: la tecla la atiende el padre, así que se repinta a mano (D-728).
    this.cdr.markForCheck();
    return true;
  }

  /** El clic no le quita el foco al cuadro (mousedown). */
  alPulsar(ev: MouseEvent, o: OpcionRapida): void {
    ev.preventDefault();
    this.insertar(o);
  }

  trackOpcion(_: number, o: OpcionRapida): string {
    return o.comando;
  }

  /** Id estable de una opción: sale del comando, así no cambia al filtrar ni al mover la selección. */
  idDe(o: OpcionRapida): string {
    return `${this.idLista}-${o.comando.replace(/[^a-z0-9_]/gi, '').toLowerCase()}`;
  }

  /** Id de la opción marcada mientras la lista está abierta (para `aria-activedescendant`); null si no hay. */
  get idActiva(): string | null {
    const o = this.abierta ? this.opciones[this.indice] : undefined;
    return o ? this.idDe(o) : null;
  }

  private insertar(o: OpcionRapida | undefined): void {
    if (!o) return;
    this.abierta = false;
    this.cdr.markForCheck();
    const emitir = (base: string) => {
      const texto = this.resolver(base);
      // Ticket 1305: el enlace (de pago, archivo, imagen o producto) va en su propia línea.
      this.elegir.emit(o.enlace ? `${texto}\n${o.enlace}` : texto);
    };
    if (!/\{(pedido|valor|estado)\}/i.test(o.texto || '')) {
      emitir(o.texto);
      return;
    }
    // Ticket 1403: con {pedido}/{valor}/{estado} se pregunta al servidor por el pedido vivo del cliente; sin él no se inserta nada.
    const aviso = (clave: string) => this.toastr.warning(this.translate.instant(clave));
    if (!this.threadId) { aviso('notificaciones.rapidos.pedido.sinCliente'); return; }
    this.venta.pedidoVivo(this.threadId).subscribe({
      next: (r) => {
        if (!r.pedido) { aviso(r.motivo === 'sin_cliente' ? 'notificaciones.rapidos.pedido.sinCliente' : 'notificaciones.rapidos.pedido.sinPedido'); return; }
        const p = r.pedido;
        emitir((o.texto || '').replace(/\{pedido\}/gi, () => p.nroPedido).replace(/\{valor\}/gi, () => p.valor).replace(/\{estado\}/gi, () => p.estado));
      },
      error: () => aviso('notificaciones.rapidos.pedido.error'),
    });
  }

  /**
   * `{cliente}`, `{asesor}` y `{comercio}` (nombre comercial de la empresa de la sesión, ticket 1403); sin
   * nombre se quita la variable y se acomodan los espacios.
   */
  private resolver(texto: string): string {
    const poner = (t: string, variable: RegExp, valor: string): string => {
      const v = (valor || '').trim();
      if (v) return t.replace(variable, () => v);
      return t.replace(variable, '').replace(/[ \t]{2,}/g, ' ').replace(/ ([,.;:!?])/g, '$1');
    };
    let r = poner(texto || '', /\{cliente\}/gi, this.cliente);
    r = poner(r, /\{asesor\}/gi, this.asesor);
    r = poner(r, /\{comercio\}/gi, this.security.getCompanyInformationLogged()?.nombreComercio || '');
    return r;
  }

  private recalcular(): void {
    const t = this.texto || '';
    const comando = /^\/[a-z0-9_]*$/i.test(t);
    if (this.deshabilitado || !comando || !(this.rapidos || []).length || this.cerradaPara === t) {
      if (this.cerradaPara !== null && this.cerradaPara !== t) this.cerradaPara = null;
      this.abierta = false;
      this.opciones = [];
      this.indice = 0;
      return;
    }
    this.cerradaPara = null;
    const q = t.slice(1).toLowerCase();
    const previa = this.opciones[this.indice]?.comando;
    this.opciones = this.rapidos
      .filter((r) => !r.colaIds?.length || (!!this.colaId && r.colaIds.includes(this.colaId)))
      .filter((r) => r.comando.toLowerCase().slice(1).includes(q))
      .slice(0, MAX_VISIBLES)
      .map((r) => ({ comando: r.comando, texto: r.texto, ...(r.enlace ? { enlace: r.enlace.url } : {}) }));
    const i = previa ? this.opciones.findIndex((o) => o.comando === previa) : -1;
    this.indice = i >= 0 ? i : 0;
    this.abierta = this.opciones.length > 0;
  }
}
