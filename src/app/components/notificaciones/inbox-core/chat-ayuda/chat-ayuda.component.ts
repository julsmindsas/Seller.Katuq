import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { Subscription, interval } from 'rxjs';

import { AtencionService } from '../../../../shared/services/messaging/atencion.service';
import { AyudaOpttia, CupoAyuda, ResultadoUsoSugerencia, TipoAyudaOpttia } from '../../../../shared/services/messaging/messaging.models';

/** Lo que el chat abierto contestó al intento de usar la sugerencia (`n` distingue intentos repetidos). */
export interface ResultadoUso {
  estado: ResultadoUsoSugerencia;
  n: number;
}

type Fase = 'reposo' | 'pensando' | 'resumen' | 'respuesta' | 'error';

/** Ticket 1671: cada cuánto se mueve la barra de avance mientras Opttia trabaja (unos 10 s). */
const PASO_AVANCE_MS = 400;
/** Constante de tiempo de la barra: a los 10 s va en ~80 % y nunca llega a 100 % hasta que hay respuesta. */
const TAU_AVANCE_MS = 6000;

/**
 * Ticket 1671: avance estimado (0 a 95) a partir del tiempo que lleva. No es el avance real (el servidor no lo
 * informa): crece rápido al principio y se frena, para que se vea que sigue trabajando. Función pura.
 */
export function avanceEstimado(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(95, Math.round(100 * (1 - Math.exp(-ms / TAU_AVANCE_MS))));
}

/** Ticket 1671: texto del paso según el tiempo que lleva y lo que se pidió. Función pura. */
export function pasoDeAvance(ms: number, tipo: TipoAyudaOpttia): string {
  if (ms < 2000) return 'notificaciones.bandeja.ayuda.paso.leyendo';
  if (ms < 9000) return tipo === 'resumen' ? 'notificaciones.bandeja.ayuda.paso.resumiendo' : 'notificaciones.bandeja.ayuda.paso.redactando';
  if (ms < 16000) return 'notificaciones.bandeja.ayuda.paso.casi';
  return 'notificaciones.bandeja.ayuda.paso.tarda';
}
/**
 * Ayuda de Opttia al asesor (D-730): «Resumir chat» y «Sugerir respuesta». Solo presenta: pide al servidor
 * por `AtencionService.ayuda`, que no envía nada al cliente ni guarda nada en el chat. «Usar» solo avisa
 * (`usar`) y quien lo aloja pone el texto en el cuadro de escribir sin enviar; el resultado vuelve por
 * `resultado`. Si el cuadro está bloqueado se muestra el texto para copiarlo. Se reinicia al cambiar de chat.
 * El host es `display: contents`: sus piezas se acomodan en la barra del chat.
 */
@Component({
  selector: 'app-chat-ayuda',
  templateUrl: './chat-ayuda.component.html',
  styleUrls: ['./chat-ayuda.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAyudaComponent implements OnChanges, OnDestroy {
  /** Chat al que pertenece la ayuda: si cambia, todo se descarta. */
  @Input() threadId: string | null = null;
  /** Respuesta de quien aloja al «Usar». */
  @Input() resultado: ResultadoUso | null = null;
  /**
   * Ticket 1670: el chat lo atiende otra persona y el cuadro de escribir está en lectura (lo decide quien aloja,
   * con el mismo criterio del cuadro). «Usar» queda deshabilitado con «Pásate el chat para responder» y se ofrece
   * copiar el texto.
   */
  @Input() soloLectura = false;
  /** Ticket 1671: cupo del mes de la ayuda (lo trae `/atencion/yo`); undefined = no se sabe y no se muestra. */
  @Input() cupo: CupoAyuda | undefined = undefined;

  /** Ticket 1671: la respuesta de Opttia trajo el cupo que queda; quien aloja lo guarda para los demás chats. */
  @Output() cupoChange = new EventEmitter<CupoAyuda>();
  /** El texto que el asesor quiere en el cuadro de escribir (nunca se envía desde aquí). */
  @Output() usar = new EventEmitter<string>();
  /** Se abrió el panel: quien lo aloja cierra los demás (un panel a la vez, ticket 1671). */
  @Output() abrio = new EventEmitter<void>();

  menu = false;
  fase: Fase = 'reposo';
  resumen = '';
  pendiente = '';
  texto = '';
  /** Mensaje del servidor al fallar (cupo, no disponible); vacío = el general. */
  mensajeError = '';
  /** El cuadro no admite escribir: el texto se muestra para copiar. */
  bloqueado = false;
  copiado = false;
  /** Ticket 1671: mientras Opttia trabaja: avance estimado (0-95), segundos que lleva y texto del paso. */
  avance = 0;
  segundos = 0;
  paso = '';

  private sub?: Subscription;
  private relojSub?: Subscription;
  private tipoPedido: TipoAyudaOpttia = 'resumen';
  private seq = 0;

  constructor(private srv: AtencionService, private cdr: ChangeDetectorRef) {}

  ngOnChanges(c: SimpleChanges): void {
    if (c['threadId'] && !c['threadId'].firstChange) this.reiniciar();
    if (c['resultado'] && this.resultado && !c['resultado'].firstChange) this.alResultado(this.resultado);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.pararReloj();
  }

  /** Ticket 1671: se acabó el cupo del mes (con tope): no se ofrece pedir. */
  get sinCupo(): boolean {
    return !!this.cupo && this.cupo.tope !== null && this.cupo.restantes === 0;
  }

  /** Clave del texto del cupo; vacío = no se muestra (no se sabe). */
  get textoCupo(): string {
    if (!this.cupo) return '';
    if (this.cupo.tope === null) return 'notificaciones.bandeja.ayuda.cupoSinTope';
    return this.cupo.restantes === 0 ? 'notificaciones.bandeja.ayuda.cupoAgotado' : 'notificaciones.bandeja.ayuda.cupoQueda';
  }

  get ocupado(): boolean {
    return this.fase === 'pensando';
  }

  alternar(): void {
    if (this.ocupado) return;
    this.menu = !this.menu;
    if (this.menu) this.abrio.emit();
  }

  /**
   * Lo cierra quien lo aloja porque se abrió otro panel; igual que la «✕». Mientras Opttia piensa no se cierra,
   * para no perder una respuesta que ya se pidió.
   */
  cerrarPanel(): void {
    if (this.ocupado || (!this.menu && this.fase === 'reposo')) return;
    this.reiniciar();
  }

  pedir(tipo: TipoAyudaOpttia): void {
    const id = this.threadId;
    if (!id || this.ocupado || this.sinCupo) return;
    this.menu = false;
    this.fase = 'pensando';
    this.tipoPedido = tipo;
    this.arrancarReloj();
    this.bloqueado = false;
    this.copiado = false;
    this.mensajeError = '';
    const mio = ++this.seq;
    this.sub?.unsubscribe();
    this.sub = this.srv.ayuda(id, tipo).subscribe({
      next: (r: AyudaOpttia) => {
        if (mio !== this.seq || this.threadId !== id) return;
        this.pararReloj();
        if (r?.cupo && cupoValido(r.cupo)) this.cupoChange.emit(r.cupo);
        if (r?.tipo === 'resumen' && tipo === 'resumen') {
          this.resumen = r.resumen || '';
          this.pendiente = r.pendiente || '';
          this.fase = 'resumen';
        } else if (r?.tipo === 'respuesta' && tipo === 'respuesta' && r.texto) {
          this.texto = r.texto;
          this.fase = 'respuesta';
        } else {
          this.fase = 'error';
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        if (mio !== this.seq || this.threadId !== id) return;
        this.pararReloj();
        const m = err?.error?.message;
        this.mensajeError = typeof m === 'string' ? m.trim() : '';
        this.fase = 'error';
        this.cdr.markForCheck();
      },
    });
  }

  usarTexto(): void {
    if (this.fase !== 'respuesta' || !this.texto || this.soloLectura) return;
    this.usar.emit(this.texto);
  }

  /** Cierra el bloque en línea: nada se guarda. */
  cerrar(): void {
    this.reiniciar();
  }

  async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.texto);
      this.copiado = true;
    } catch {
      this.copiado = false;
    }
    this.cdr.markForCheck();
  }

  private alResultado(r: ResultadoUso): void {
    if (this.fase !== 'respuesta') return;
    if (r.estado === 'usado') this.reiniciar();
    else if (r.estado === 'bloqueado') this.bloqueado = true;
    this.cdr.markForCheck();
  }

  /** Ticket 1671: la barra de avance corre mientras se espera la respuesta. */
  private arrancarReloj(): void {
    this.pararReloj();
    const inicio = Date.now();
    this.avance = 0;
    this.segundos = 0;
    this.paso = pasoDeAvance(0, this.tipoPedido);
    this.relojSub = interval(PASO_AVANCE_MS).subscribe(() => {
      const ms = Date.now() - inicio;
      this.avance = avanceEstimado(ms);
      this.segundos = Math.floor(ms / 1000);
      this.paso = pasoDeAvance(ms, this.tipoPedido);
      this.cdr.markForCheck();
    });
  }

  private pararReloj(): void {
    this.relojSub?.unsubscribe();
    this.relojSub = undefined;
  }

  private reiniciar(): void {
    this.seq++;
    this.sub?.unsubscribe();
    this.pararReloj();
    this.menu = false;
    this.fase = 'reposo';
    this.resumen = '';
    this.pendiente = '';
    this.texto = '';
    this.mensajeError = '';
    this.bloqueado = false;
    this.copiado = false;
    this.cdr.markForCheck();
  }
}

/** El cupo que manda el servidor tiene la forma esperada (números de 0 en adelante, o null los dos). */
function cupoValido(c: CupoAyuda): boolean {
  const ok = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return ok(c.restantes) && ok(c.tope) && (c.restantes === null) === (c.tope === null);
}
