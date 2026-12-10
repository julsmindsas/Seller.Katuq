import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { Subscription } from 'rxjs';

import { ClientConfigService } from '../../../ventas/clientes/services/client-config.service';
import { MarcaCliente, marcasDeCliente } from './chat-etiquetas-cliente.util';

/**
 * Etiquetas de contacto del cliente (las de su ficha en Clientes) dentro de la ficha del chat, WhatsApp y
 * redes (ticket 1664). Solo las muestra: se ponen y se quitan en Clientes. El catálogo de colores es el
 * mismo de Clientes y se pide una sola vez por sesión.
 */
@Component({
  selector: 'app-chat-etiquetas-cliente',
  templateUrl: './chat-etiquetas-cliente.component.html',
  styleUrls: ['./chat-etiquetas-cliente.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatEtiquetasClienteComponent implements OnChanges, OnDestroy {
  @Input() etiquetas: string[] | null | undefined = [];

  marcas: MarcaCliente[] = [];

  private sub: Subscription | null = null;

  constructor(private clientConfig: ClientConfigService, private cdr: ChangeDetectorRef) {}

  ngOnChanges(changes: SimpleChanges): void {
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
  }

  trackMarca(_: number, m: MarcaCliente): string {
    return m.nombre;
  }
}
