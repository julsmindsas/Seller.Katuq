import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { PickingPackingService } from '../../../shared/services/picking-packig/picking-packing.service';
import {
  DetalleAlistamiento,
  LineaAlistamiento,
  LlavesDeIntento,
  claveDeLinea,
  escaparHtml,
  mensajeDeError,
  productosParaCompletar,
  textoEstadoPedido,
} from '../picking-mensajes';

/**
 * Hoja de picking de un pedido: qué recoger, cuánto y dónde está (ordenado por ubicación). El alistador
 * marca lo recogido; lo que falte lleva motivo y el pedido no pasa a empacar hasta resolverlo.
 * El picking no cambia el estado del pedido ni mueve inventario (la venta ya descontó).
 */
@Component({
  selector: 'app-picking-hoja',
  templateUrl: './picking-hoja.component.html',
  styleUrls: ['./picking-hoja.component.scss'],
})
export class PickingHojaComponent implements OnInit, OnDestroy {
  ordenId = '';
  detalle: DetalleAlistamiento | null = null;
  lineas: LineaAlistamiento[] = [];
  recogidas: { [clave: string]: number } = {};
  motivos: { [clave: string]: string } = {};
  /** Líneas en las que ya se contó algo: solo a esas (o al intentar terminar) se les pide el motivo. */
  tocadas = new Set<string>();
  intentoTerminar = false;
  cargando = false;
  guardando = false;
  error = '';
  empacando = false;

  readonly clave = claveDeLinea;
  readonly textoEstado = textoEstadoPedido;
  private llaves = new LlavesDeIntento();
  private destruir$ = new Subject<void>();

  constructor(private servicio: PickingPackingService, private ruta: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.ordenId = this.ruta.snapshot.paramMap.get('ordenId') || '';
    this.cargar();
  }

  ngOnDestroy(): void {
    this.destruir$.next();
    this.destruir$.complete();
  }

  get picking() {
    return this.detalle?.picking || null;
  }

  /** El picking está abierto (en curso o con faltantes): se puede marcar y completar. */
  get abierto(): boolean {
    return !!this.picking && (this.picking.estado === 'iniciado' || this.picking.estado === 'con_faltantes');
  }

  get completo(): boolean {
    return this.picking?.estado === 'completado';
  }

  get totalRecogido(): number {
    return this.lineas.filter((l) => (this.recogidas[this.clave(l)] || 0) >= l.cantidad).length;
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.servicio
      .detalle(this.ordenId)
      .pipe(takeUntil(this.destruir$), finalize(() => (this.cargando = false)))
      .subscribe({
        next: (d) => this.mostrar(d),
        error: (err) => (this.error = mensajeDeError(err, 'No se pudo traer el pedido.')),
      });
  }

  private mostrar(d: DetalleAlistamiento): void {
    this.detalle = d;
    const abierto = d.picking && (d.picking.estado === 'iniciado' || d.picking.estado === 'con_faltantes');
    // Con picking abierto, la hoja es la que guardó el servidor al iniciarlo (con lo ya recogido).
    this.lineas = abierto || d.picking?.estado === 'completado' ? d.picking!.productos : d.lineas;
    this.recogidas = {};
    this.motivos = {};
    this.tocadas = new Set<string>();
    this.intentoTerminar = false;
    for (const l of this.lineas) {
      this.recogidas[this.clave(l)] = Number(l.cantidadRecolectada) || 0;
      if (l.motivo || Number(l.cantidadRecolectada) > 0) this.tocadas.add(this.clave(l));
      this.motivos[this.clave(l)] = l.motivo || '';
    }
  }

  iniciar(): void {
    this.guardando = true;
    this.servicio
      .iniciarPicking(this.ordenId)
      .pipe(finalize(() => (this.guardando = false)))
      .subscribe({
        next: () => this.cargar(),
        error: (err) => Swal.fire('No se pudo iniciar', escaparHtml(mensajeDeError(err)), 'warning'),
      });
  }

  sumar(l: LineaAlistamiento, delta: number): void {
    const k = this.clave(l);
    this.recogidas[k] = Math.max(0, Math.min(l.cantidad, (this.recogidas[k] || 0) + delta));
    this.tocadas.add(k);
  }

  todo(l: LineaAlistamiento): void {
    this.recogidas[this.clave(l)] = l.cantidad;
  }

  marcarTodo(): void {
    for (const l of this.lineas) this.recogidas[this.clave(l)] = l.cantidad;
  }

  falta(l: LineaAlistamiento): boolean {
    return (this.recogidas[this.clave(l)] || 0) < l.cantidad;
  }

  /** El motivo se pide cuando ya se contó la línea y no alcanzó, o al intentar terminar con faltantes. */
  pideMotivo(l: LineaAlistamiento): boolean {
    const k = this.clave(l);
    return this.falta(l) && (this.intentoTerminar || this.tocadas.has(k) || !!this.motivos[k]);
  }

  async completar(): Promise<void> {
    if (!this.picking) return;
    const { productos, sinMotivo, faltantes } = productosParaCompletar(this.lineas, this.recogidas, this.motivos);
    this.intentoTerminar = true;
    if (sinMotivo.length) {
      Swal.fire({
        icon: 'info',
        title: 'Falta decir por qué',
        html: `<p>Escribe por qué no está: ${sinMotivo.map(escaparHtml).join(', ')}.</p>`,
      });
      return;
    }
    if (faltantes > 0) {
      const r = await Swal.fire({
        icon: 'warning',
        title: faltantes === 1 ? 'Falta 1 producto' : `Faltan ${faltantes} productos`,
        html: '<p>El pedido queda con faltantes y no se puede empacar hasta que los consigas. El inventario no cambia.</p>',
        showCancelButton: true,
        confirmButtonText: 'Guardar con faltantes',
        cancelButtonText: 'Volver',
      });
      if (!r.isConfirmed) return;
    }
    const firma = JSON.stringify(productos);
    const llave = this.llaves.obtener('picking', this.picking.id, firma);
    this.guardando = true;
    this.servicio
      .completarPicking(this.picking.id, productos, llave)
      .pipe(finalize(() => (this.guardando = false)))
      .subscribe({
        next: async (r) => {
          this.llaves.olvidar('picking', this.picking!.id, firma);
          if (r.estado === 'completado') {
            const siguiente = await Swal.fire({
              icon: 'success',
              title: 'Picking completo',
              text: '¿Lo empacas ahora?',
              showCancelButton: true,
              confirmButtonText: 'Empacar ahora',
              cancelButtonText: 'Después',
            });
            this.cargar();
            if (siguiente.isConfirmed) this.empacando = true;
          } else {
            Swal.fire('Guardado con faltantes', 'Cuando consigas lo que falta, vuelve a este pedido y completa el picking.', 'info');
            this.cargar();
          }
        },
        error: (err) => Swal.fire('No se guardó', escaparHtml(mensajeDeError(err)), 'warning'),
      });
  }

  async cancelar(): Promise<void> {
    if (!this.picking) return;
    const r = await Swal.fire({
      icon: 'question',
      title: '¿Cancelar este picking?',
      text: 'Lo marcado se pierde y el pedido vuelve a la lista. El pedido y el inventario no cambian.',
      showCancelButton: true,
      confirmButtonText: 'Sí, cancelar',
      cancelButtonText: 'Volver',
    });
    if (!r.isConfirmed) return;
    this.guardando = true;
    this.servicio
      .cancelarPicking(this.picking.id)
      .pipe(finalize(() => (this.guardando = false)))
      .subscribe({
        next: () => this.volver(),
        error: (err) => Swal.fire('No se pudo cancelar', escaparHtml(mensajeDeError(err)), 'warning'),
      });
  }

  alTerminarEmpaque(): void {
    this.empacando = false;
    this.volver();
  }

  volver(): void {
    this.router.navigate(['/picking-packing/picking']);
  }

  trackPorClave = (_: number, l: LineaAlistamiento) => this.clave(l);
}
