import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { finalize } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { PickingPackingService } from '../../../shared/services/picking-packig/picking-packing.service';
import {
  LlavesDeIntento,
  embalajeDelFormulario,
  erroresDeEmbalaje,
  escaparHtml,
  mensajeDeError,
} from '../picking-mensajes';

/**
 * Formulario de empaque: cuántos paquetes, peso y, si se quiere, medidas y una observación. Al guardar,
 * el servidor anota el empaque y deja el pedido «Empacado» (el mismo estado del botón «Empacar» de
 * Despachos). Se usa como ventana (lista, hoja de picking, Despachos) o dentro de una página.
 */
@Component({
  selector: 'app-packing-formulario',
  templateUrl: './packing-formulario.component.html',
  styleUrls: ['./packing-formulario.component.scss'],
})
export class PackingFormularioComponent implements OnInit {
  @Input() ordenId = '';
  @Input() nroPedido: string | null = null;
  @Input() enVentana = false;
  /** El pedido quedó «Empacado». */
  @Output() terminado = new EventEmitter<{ ordenId: string; packingId: string }>();
  /** Se cerró sin empacar. */
  @Output() cerrado = new EventEmitter<void>();

  form = { cantidadPaquetes: 1 as any, peso: '' as any, alto: '' as any, ancho: '' as any, largo: '' as any, observaciones: '' };
  verMedidas = false;
  guardando = false;
  errores: string[] = [];
  errorServidor = '';
  visible = true;

  private llaves = new LlavesDeIntento();

  constructor(private servicio: PickingPackingService) {}

  ngOnInit(): void {
    this.visible = true;
  }

  guardar(): void {
    this.errores = erroresDeEmbalaje(this.form);
    this.errorServidor = '';
    if (this.errores.length) return;
    const embalaje = embalajeDelFormulario(this.form);
    // La llave es del pedido: dos clics o un reintento del mismo empaque no empacan dos veces.
    const llave = this.llaves.obtener('packing', this.ordenId);
    this.guardando = true;
    this.servicio
      .completarPacking(this.ordenId, embalaje, llave)
      .pipe(finalize(() => (this.guardando = false)))
      .subscribe({
        next: (r) => {
          this.llaves.olvidar('packing', this.ordenId);
          Swal.fire({
            icon: 'success',
            title: 'Pedido empacado',
            html: `<p>${escaparHtml(this.nroPedido || 'El pedido')} quedó «Empacado».</p>`,
            timer: 1800,
            showConfirmButton: false,
          });
          this.visible = false;
          this.terminado.emit({ ordenId: this.ordenId, packingId: r.packingId });
        },
        error: (err) => {
          this.errorServidor = mensajeDeError(err, 'No se pudo empacar. Inténtalo de nuevo.');
          // Un rechazo definitivo (ya empacado, faltantes) no se reintenta con la misma llave.
          const codigo = err?.error?.code;
          if (codigo && codigo !== 'PEDIDO_CAMBIO' && codigo !== 'NO_SE_EMPACO') this.llaves.olvidar('packing', this.ordenId);
        },
      });
  }

  cerrar(): void {
    if (this.guardando) return;
    this.visible = false;
    this.cerrado.emit();
  }
}
