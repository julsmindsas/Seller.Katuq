import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { PickingPackingService } from '../../../shared/services/picking-packig/picking-packing.service';
import {
  PedidoAlistamiento,
  fechaHaceDias,
  marcaDePicking,
  mensajeDeError,
  textoEstadoPedido,
} from '../picking-mensajes';

/**
 * «Para alistar»: pedidos en Producido totalmente o Para despachar, del más viejo al más nuevo, de a 25.
 * La misma lista sirve a Picking y a Packing (`data.modo` de la ruta): cambia la acción principal.
 */
@Component({
  selector: 'app-alistamiento-lista',
  templateUrl: './alistamiento-lista.component.html',
  styleUrls: ['./alistamiento-lista.component.scss'],
})
export class AlistamientoListaComponent implements OnInit, OnDestroy {
  modo: 'picking' | 'packing' = 'picking';
  pedidos: PedidoAlistamiento[] = [];
  pagina = 1;
  hayMas = false;
  cargando = false;
  error = '';
  desde = fechaHaceDias(30);
  hasta = fechaHaceDias(0);
  buscar = '';
  /** Pedido al que se le abrió el formulario de empaque (ventana). */
  empacando: PedidoAlistamiento | null = null;

  readonly textoEstado = textoEstadoPedido;
  readonly marca = marcaDePicking;
  private destruir$ = new Subject<void>();

  constructor(private servicio: PickingPackingService, private ruta: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.modo = this.ruta.snapshot.data['modo'] === 'packing' ? 'packing' : 'picking';
    this.cargar(1);
  }

  ngOnDestroy(): void {
    this.destruir$.next();
    this.destruir$.complete();
  }

  get titulo(): string {
    return this.modo === 'packing' ? 'Empacar pedidos' : 'Alistar pedidos';
  }

  cargar(pagina: number): void {
    this.cargando = true;
    this.error = '';
    const termino = this.buscar.trim();
    this.servicio
      .pendientes(termino ? { buscar: termino } : { desde: this.desde, hasta: this.hasta, pagina })
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (r) => {
          this.pedidos = r.pedidos || [];
          this.pagina = r.pagina || 1;
          this.hayMas = !!r.hayMas;
          this.cargando = false;
        },
        error: (err) => {
          this.pedidos = [];
          this.cargando = false;
          this.error = mensajeDeError(err, 'No se pudieron traer los pedidos. Inténtalo de nuevo.');
        },
      });
  }

  limpiarBusqueda(): void {
    this.buscar = '';
    this.cargar(1);
  }

  alistar(p: PedidoAlistamiento): void {
    this.router.navigate(['/picking-packing/picking', p.id]);
  }

  empacar(p: PedidoAlistamiento): void {
    this.empacando = p;
  }

  alTerminarEmpaque(): void {
    this.empacando = null;
    this.cargar(this.pagina);
  }

  trackPorId(_: number, p: PedidoAlistamiento): string {
    return p.id;
  }
}
