import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { ClientConfigService, ClientTag } from '../../../ventas/clientes/services/client-config.service';
import {
  CasillaCliente,
  MarcaCliente,
  MAX_ETIQUETAS_CLIENTE,
  casillasDeCliente,
  marcasDeCliente,
} from './chat-etiquetas-cliente.util';

/**
 * Etiquetas de contacto del cliente (las de su ficha en Clientes) dentro de la ficha del chat, WhatsApp y
 * redes (ticket 1664). Las muestra y, con `editable`, deja ponerlas y quitarlas con las del catálogo de Clientes
 * (`ClientConfigService`). No llama al servidor: avisa con `guardar` la lista completa y quien lo aloja la
 * guarda con su servicio y le pasa `ocupado` y `error` (como las etiquetas del chat, D-728).
 */
@Component({
  selector: 'app-chat-etiquetas-cliente',
  templateUrl: './chat-etiquetas-cliente.component.html',
  styleUrls: ['./chat-etiquetas-cliente.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEtiquetasClienteComponent implements OnChanges, OnDestroy {
  @Input() etiquetas: string[] | null | undefined = [];
  /** El chat tiene ficha de cliente: se muestra «Editar». */
  @Input() editable = false;
  /** Chat al que pertenece: si cambia, se cierra el editor sin guardar. */
  @Input() contexto: string | null = null;
  @Input() ocupado = false;
  @Input() error = '';

  /** Lista completa que el asesor dejó marcada. */
  @Output() guardar = new EventEmitter<string[]>();

  readonly max = MAX_ETIQUETAS_CLIENTE;
  marcas: MarcaCliente[] = [];
  abierto = false;
  cargandoCatalogo = false;
  casillas: CasillaCliente[] = [];
  marcadas = 0;
  sucio = false;
  /** El aviso de error que quedó de una vez anterior no se muestra al volver a abrir. */
  errorOculto = false;

  private sub: Subscription | null = null;
  private subCatalogo: Subscription | null = null;

  constructor(private clientConfig: ClientConfigService, private cdr: ChangeDetectorRef) {}

  ngOnChanges(changes: SimpleChanges): void {
    // Un aviso nuevo se muestra; uno de antes de cerrar el editor, no.
    if (changes['error'] || changes['ocupado']) this.errorOculto = false;
    if (changes['contexto'] && !changes['contexto'].firstChange) this.cerrar();
    // Terminó de guardar sin error: el editor se cierra y vuelve a seguir a la ficha.
    if (changes['ocupado'] && !this.ocupado && this.abierto && this.sucio && !this.error) this.cerrar();
    if (changes['editable'] && !this.editable) this.cerrar();
    if (!changes['etiquetas']) return;
    const catalogo = this.clientConfig.getClientTags();
    this.marcas = marcasDeCliente(this.etiquetas, catalogo);
    if (this.marcas.length === 0 || catalogo.length > 0) return;
    this.sub?.unsubscribe();
    this.sub = this.clientConfig.loadClientTags().subscribe((tags) => {
      this.marcas = marcasDeCliente(this.etiquetas, tags);
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.subCatalogo?.unsubscribe();
  }

  /** Abre el editor con el catálogo recién leído (pudo cambiar en Clientes). */
  abrir(): void {
    if (this.abierto || !this.editable) return;
    this.abierto = true;
    this.sucio = false;
    this.cargandoCatalogo = true;
    this.armar(this.clientConfig.getClientTags());
    this.subCatalogo?.unsubscribe();
    this.subCatalogo = this.clientConfig.loadClientTags().subscribe((tags) => {
      this.cargandoCatalogo = false;
      this.marcas = marcasDeCliente(this.etiquetas, tags);
      if (!this.sucio) this.armar(tags);
      this.cdr.markForCheck();
    });
  }

  cancelar(): void {
    if (this.ocupado) return;
    this.cerrar();
  }

  alMarcar(c: CasillaCliente, marcada: boolean): void {
    if (marcada && !c.marcada && this.marcadas >= this.max) return;
    this.casillas = this.casillas.map((x) => (x.valor === c.valor ? { ...x, marcada } : x));
    this.marcadas = this.casillas.filter((x) => x.marcada).length;
    this.sucio = true;
  }

  bloqueada(c: CasillaCliente): boolean {
    return !c.marcada && this.marcadas >= this.max;
  }

  enviar(): void {
    if (!this.sucio || this.ocupado) return;
    this.guardar.emit(this.casillas.filter((c) => c.marcada).map((c) => c.valor));
  }

  trackMarca(_: number, m: MarcaCliente): string {
    return m.nombre;
  }

  trackCasilla(_: number, c: CasillaCliente): string {
    return c.valor;
  }

  private armar(catalogo: ClientTag[]): void {
    this.casillas = casillasDeCliente(this.etiquetas, catalogo);
    this.marcadas = this.casillas.filter((c) => c.marcada).length;
  }

  private cerrar(): void {
    this.errorOculto = true;
    this.abierto = false;
    this.sucio = false;
    this.cargandoCatalogo = false;
    this.subCatalogo?.unsubscribe();
    this.subCatalogo = null;
  }
}
