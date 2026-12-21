import { Pipe, PipeTransform } from '@angular/core';
import { etiquetaFuentePedido } from '../utils/fuente-pedido';

/** Ticket 1389 (E1.15): `pedido | fuentePedido` → «CATÁLOGO WEB» / «CATÁLOGO LINK», o '' si el pedido no vino de un catálogo. */
@Pipe({ name: 'fuentePedido', standalone: true })
export class FuentePedidoPipe implements PipeTransform {
  transform(pedido: { source?: string } | null | undefined): string {
    return etiquetaFuentePedido(pedido);
  }
}
