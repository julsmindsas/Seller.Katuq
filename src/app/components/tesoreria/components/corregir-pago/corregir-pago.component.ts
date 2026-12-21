import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { MaestroService } from '../../../../shared/services/maestros/maestro.service';
import { AlmacenServidorService } from '../../../../shared/services/almacen-servidor.service';
import { subirComprobante } from '../../../../shared/services/treasury/comprobante-lectura';
import { TreasuryService } from '../../../../shared/services/treasury/treasury.service';
import { CorregirPagoPayload, CorregirPagoResponse } from '../../../../shared/services/treasury/treasury.models';

const TIPOS = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const TAMANO_MAXIMO = 10 * 1024 * 1024;

/**
 * Ticket 1738: quien revisa un pago pendiente corrige valor, forma, referencia y fecha, y adjunta soportes sin borrar
 * el comprobante que subió el asesor. El servidor valida todo, exige el rol de Tesorería y deja el historial.
 */
@Component({
  selector: 'app-corregir-pago',
  templateUrl: './corregir-pago.component.html',
  styleUrls: ['./corregir-pago.component.scss'],
})
export class CorregirPagoComponent implements OnInit {
  @Input() pago: any;
  @Input() paymentId = '';
  @Input() nroPedido = '';
  /** Lo que falta por pagar del pedido sin contar este pago: dice cómo quedaría con el valor corregido. */
  @Input() saldoSinEstePago = 0;
  @Output() corregido = new EventEmitter<CorregirPagoResponse>();
  @Output() cancelar = new EventEmitter<void>();

  formasPago: any[] = [];
  valor: number | null = null;
  formaPago = '';
  referencia = '';
  fecha = '';
  motivo = '';
  archivos: { nombre: string; url: string }[] = [];
  subiendo = 0;
  guardando = false;
  error = '';
  readonly hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);

  constructor(
    private treasury: TreasuryService,
    private maestro: MaestroService,
    private storage: AlmacenServidorService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.valor = this.valorActual;
    this.formaPago = this.pago?.formaPago || '';
    this.referencia = this.pago?.numeroComprobante || '';
    this.fecha = this.fechaActual;
    this.maestro.consultarFormaPago().subscribe({
      next: (fp: any) => (this.formasPago = (Array.isArray(fp) ? fp : []).filter((f) => f?.nombre && f?.activo !== false)),
      error: () => (this.formasPago = []),
    });
  }

  get valorActual(): number {
    return Number(this.pago?.valor ?? this.pago?.valorRegistrado) || 0;
  }

  get fechaActual(): string {
    return String(this.pago?.fecha || this.pago?.fechaTransaccion || '').slice(0, 10);
  }

  /** La forma registrada puede no estar en la lista (se inactivó o venía escrita distinto): se muestra igual. */
  get formaFueraDeLista(): boolean {
    return !!this.pago?.formaPago && !this.formasPago.some((f) => f.nombre === this.pago.formaPago);
  }

  private get cambios(): CorregirPagoPayload['cambios'] {
    const c: CorregirPagoPayload['cambios'] = {};
    if (this.valor !== null && Number(this.valor) !== this.valorActual) c.valor = Number(this.valor);
    if (this.formaPago && this.formaPago !== this.pago?.formaPago) {
      const f = this.formasPago.find((x) => x.nombre === this.formaPago);
      c.formaPago = this.formaPago;
      if (f?.cd) c.formaPagoCd = f.cd;
    }
    if (this.referencia.trim() !== String(this.pago?.numeroComprobante || '').trim()) c.referencia = this.referencia.trim();
    if (this.fecha && this.fecha !== this.fechaActual) c.fecha = this.fecha;
    return c;
  }

  get hayCambios(): boolean {
    return Object.keys(this.cambios).length > 0 || this.archivos.length > 0;
  }

  get valido(): boolean {
    return this.hayCambios && Number(this.valor) > 0 && !!this.referencia.trim() && this.motivo.trim().length >= 5 && !this.subiendo;
  }

  /** Lo que quedaría debiendo el pedido con el valor escrito. */
  get faltaria(): number {
    return Math.max(0, this.saldoSinEstePago - (Number(this.valor) || 0));
  }

  async elegirArchivos(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const elegidos = Array.from(input.files || []);
    input.value = '';
    this.error = '';
    for (const file of elegidos) {
      if (!TIPOS.includes(file.type) || file.size > TAMANO_MAXIMO) {
        this.error = this.translate.instant('tesoreria.corregirPago.archivoNoSirve', { nombre: file.name });
        continue;
      }
      this.subiendo++;
      try {
        const url = await subirComprobante(this.storage, this.nroPedido, file);
        this.archivos = [...this.archivos, { nombre: file.name, url }];
      } catch {
        this.error = this.translate.instant('tesoreria.corregirPago.noSubio', { nombre: file.name });
      } finally {
        this.subiendo--;
      }
    }
  }

  quitarArchivo(i: number): void {
    this.archivos = this.archivos.filter((_, k) => k !== i);
  }

  guardar(): void {
    if (!this.valido || this.guardando) return;
    this.guardando = true;
    this.error = '';
    this.treasury.correctPayment(this.paymentId, { cambios: this.cambios, soportes: this.archivos, motivo: this.motivo.trim() }).subscribe({
      next: (res) => {
        this.guardando = false;
        this.corregido.emit(res);
      },
      error: (err) => {
        this.guardando = false;
        const claro = err?.status >= 400 && err?.status < 500 && typeof err?.error?.message === 'string';
        this.error = claro ? err.error.message : this.translate.instant('tesoreria.corregirPago.noSePudo');
      },
    });
  }
}
