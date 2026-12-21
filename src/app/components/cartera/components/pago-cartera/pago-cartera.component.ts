import { Component, Input, OnInit } from '@angular/core';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateService } from '@ngx-translate/core';

import { AlmacenServidorService } from '../../../../shared/services/almacen-servidor.service';
import { CarteraService } from '../../../../shared/services/cartera/cartera.service';
import { AnticipoCliente, AplicacionPago, OperacionPagoResponse, TipoRetencion } from '../../../../shared/services/cartera/cartera.models';
import { MaestroService } from '../../../../shared/services/maestros/maestro.service';
import { subirComprobante } from '../../../../shared/services/treasury/comprobante-lectura';

/** Una deuda del cliente que se puede pagar: un pedido o una factura sin pedido. */
export interface DocumentoPorPagar {
  id: string;
  nroPedido: string;
  factura: string;
  saldo: number;
  diasVencido: number;
}

interface FilaPago extends DocumentoPorPagar {
  marcada: boolean;
  valor: number | null;
  conRetencion: boolean;
  reteFuente: number | null;
  reteIva: number | null;
  reteIca: number | null;
}

const TIPOS: TipoRetencion[] = ['reteFuente', 'reteIva', 'reteIca'];
const FORMATOS = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const redondear = (n: any) => Math.round((Number(n) || 0) * 100) / 100;

/** Ver un PDF que solo sale con la sesión. */
export function abrirPdf(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Tickets 1730 y 1280: registrar un pago del cliente que cubre una o varias facturas y pedidos, con las retenciones que
 * practicó y, si sobra, un anticipo. También cruza un anticipo que ya había dejado. Todo termina en un recibo de caja.
 * El servidor recalcula saldos y vuelve a exigir el rol de Tesorería.
 */
@Component({
  selector: 'app-pago-cartera',
  templateUrl: './pago-cartera.component.html',
  styleUrls: ['./pago-cartera.component.scss'],
})
export class PagoCarteraComponent implements OnInit {
  @Input() documento = '';
  @Input() nombre = '';
  @Input() documentos: DocumentoPorPagar[] = [];
  /** Id del documento que se marca de entrada (cuando se paga desde la lista de facturas). */
  @Input() elegido = '';

  filas: FilaPago[] = [];
  formas: any[] = [];
  anticipos: AnticipoCliente[] = [];
  /** '' = plata nueva; si no, el anticipo que se va a usar. */
  anticipoUsado = '';
  valor: number | null = null;
  formaPago = '';
  readonly hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  fecha = this.hoy;
  referencia = '';
  notas = '';
  dejarAnticipo = false;
  archivo: { nombre: string; url: string } | null = null;
  subiendo = false;
  guardando = false;
  error = '';
  hecho: OperacionPagoResponse | null = null;
  readonly tipos = TIPOS;
  private readonly llave = `cartera-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

  constructor(
    public activeModal: NgbActiveModal,
    private cartera: CarteraService,
    private maestro: MaestroService,
    private almacen: AlmacenServidorService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.filas = [...this.documentos]
      .sort((a, b) => b.diasVencido - a.diasVencido)
      .map((d) => ({ ...d, saldo: redondear(d.saldo), marcada: d.id === this.elegido, valor: d.id === this.elegido ? redondear(d.saldo) : null, conRetencion: false, reteFuente: null, reteIva: null, reteIca: null }));
    if (this.elegido) this.valor = this.aplicado;
    this.maestro.consultarFormaPago().subscribe({
      next: (f: any) => (this.formas = (Array.isArray(f) ? f : []).filter((x) => x?.nombre && x?.activo !== false)),
      error: () => (this.formas = []),
    });
    this.cartera.getAnticipos(this.documento).subscribe({ next: (r) => (this.anticipos = r?.anticipos || []), error: () => (this.anticipos = []) });
  }

  get anticipo(): AnticipoCliente | null {
    return this.anticipos.find((a) => a.paymentId === this.anticipoUsado) || null;
  }

  get marcadas(): FilaPago[] {
    return this.filas.filter((f) => f.marcada);
  }

  retenido(f: FilaPago): number {
    return f.conRetencion && !this.anticipoUsado ? redondear(TIPOS.reduce((s, t) => s + (Number(f[t]) || 0), 0)) : 0;
  }

  quedaDebiendo(f: FilaPago): number {
    return redondear(f.saldo - (Number(f.valor) || 0) - this.retenido(f));
  }

  get aplicado(): number {
    return redondear(this.marcadas.reduce((s, f) => s + (Number(f.valor) || 0), 0));
  }

  get totalRetenido(): number {
    return redondear(this.marcadas.reduce((s, f) => s + this.retenido(f), 0));
  }

  get recibido(): number {
    return this.anticipo ? this.anticipo.disponible : redondear(this.valor);
  }

  get diferencia(): number {
    return redondear(this.recibido - this.aplicado);
  }

  get sobrepasada(): boolean {
    return this.marcadas.some((f) => this.quedaDebiendo(f) <= -1);
  }

  get valido(): boolean {
    if (this.guardando || this.subiendo || this.sobrepasada) return false;
    if (this.marcadas.some((f) => !(Number(f.valor) > 0) && !this.retenido(f))) return false;
    if (this.anticipo) return this.marcadas.length > 0 && this.aplicado > 0 && this.diferencia >= 0;
    if (!this.marcadas.length && !(this.dejarAnticipo && this.diferencia > 0)) return false;
    const cuadra = Math.abs(this.diferencia) < 0.01 || (this.dejarAnticipo && this.diferencia > 0);
    return cuadra && (this.recibido === 0 || !!this.formaPago) && !!this.fecha && this.fecha <= this.hoy;
  }

  alternar(f: FilaPago): void {
    f.marcada = !f.marcada;
    if (!f.marcada) {
      f.valor = null;
      f.conRetencion = false;
      return;
    }
    const libre = this.recibido > 0 ? Math.max(0, this.diferencia) : f.saldo;
    f.valor = redondear(Math.min(f.saldo, libre || f.saldo));
  }

  /** Reparte lo recibido del más vencido al menos vencido. */
  repartir(): void {
    let resta = this.recibido;
    for (const f of this.filas) {
      const v = redondear(Math.min(Math.max(0, f.saldo - this.retenido(f)), resta));
      f.marcada = v > 0;
      f.valor = v > 0 ? v : null;
      if (!f.marcada) f.conRetencion = false;
      resta = redondear(resta - v);
    }
  }

  /** Al escribir una retención, lo que se aplica en plata baja lo mismo: el cliente pagó el neto. */
  alCambiarRetencion(f: FilaPago): void {
    f.valor = redondear(Math.max(0, f.saldo - this.retenido(f)));
  }

  quitarRetencion(f: FilaPago): void {
    f.conRetencion = false;
    f.reteFuente = f.reteIva = f.reteIca = null;
    f.valor = f.saldo;
  }

  async elegirArchivo(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error = '';
    if (!FORMATOS.includes(file.type) || file.size > 10 * 1024 * 1024) {
      this.error = this.translate.instant('tesoreria.corregirPago.archivoNoSirve', { nombre: file.name });
      return;
    }
    this.subiendo = true;
    try {
      const url = await subirComprobante(this.almacen, `cartera_${this.documento.replace(/[^\w-]/g, '')}`, file);
      this.archivo = { nombre: file.name, url };
    } catch {
      this.error = this.translate.instant('tesoreria.corregirPago.noSubio', { nombre: file.name });
    } finally {
      this.subiendo = false;
    }
  }

  private get aplicar(): AplicacionPago[] {
    return this.marcadas.map((f) => {
      const retenciones = f.conRetencion && !this.anticipoUsado ? TIPOS.filter((t) => Number(f[t]) > 0).map((tipo) => ({ tipo, valor: redondear(f[tipo]) })) : [];
      return { id: f.id, valor: redondear(f.valor), ...(retenciones.length ? { retenciones } : {}) };
    });
  }

  guardar(): void {
    if (!this.valido) return;
    this.guardando = true;
    this.error = '';
    const pedido$ = this.anticipo
      ? this.cartera.cruzarAnticipo(this.anticipo.paymentId, this.aplicar, this.llave)
      : this.cartera.registrarOperacion({
          documento: this.documento, nombre: this.nombre, valor: this.recibido, formaPago: this.formaPago, fecha: this.fecha, referencia: this.referencia.trim(),
          archivo: this.archivo?.url || '', notas: this.notas.trim(), anticipo: this.dejarAnticipo ? Math.max(0, this.diferencia) : 0, aplicar: this.aplicar, idempotencyKey: this.llave,
        });
    pedido$.subscribe({
      next: (r) => {
        this.guardando = false;
        this.hecho = r;
      },
      error: (err) => {
        this.guardando = false;
        const claro = err?.status >= 400 && err?.status < 500 && typeof err?.error?.message === 'string';
        this.error = claro ? err.error.message : this.translate.instant('cartera.pago.noSePudo');
      },
    });
  }

  verRecibo(): void {
    if (!this.hecho) return;
    this.cartera.reciboPdf(this.hecho.paymentId).subscribe({ next: abrirPdf, error: () => (this.error = this.translate.instant('cartera.pago.reciboNoSale')) });
  }

  cerrar(): void {
    if (this.hecho) this.activeModal.close(true);
    else this.activeModal.dismiss();
  }
}

/** Abre la ventana. Se resuelve en `true` si quedó un pago registrado. */
export function abrirPagoCartera(modal: NgbModal, datos: { documento: string; nombre: string; documentos: DocumentoPorPagar[]; elegido?: string }): Promise<boolean> {
  const ref = modal.open(PagoCarteraComponent, { size: 'lg', centered: true, scrollable: true, backdrop: 'static' });
  Object.assign(ref.componentInstance, datos);
  return ref.result.then((r) => r === true, () => false);
}
