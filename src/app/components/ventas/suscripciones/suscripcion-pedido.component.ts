import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import {
  CuerpoSuscripcion, FrecuenciaSuscripcion, SuscripcionesService, VistaPreviaSuscripcion,
} from './suscripciones.service';

type Modo = 'rango' | 'cantidad' | 'fechas';

/** Mensaje en español para un error del servidor (el texto ya viene redactado para el comercio). */
export function mensajeDeError(e: any, porDefecto: string): { codigo: string; mensaje: string } {
  const cuerpo = e && e.error ? e.error : {};
  return { codigo: String(cuerpo.code || ''), mensaje: String(cuerpo.message || porDefecto) };
}

/**
 * Programar un pedido ya creado como suscripción (tickets 1230 y 1235). El comercio escoge cada cuánto, desde cuándo y hasta
 * cuándo (o cuántas entregas, o las fechas exactas); la vista previa trae las fechas y el valor de cada entrega que calcula el
 * servidor. Nada se calcula aquí. Clases con prefijo `sus-` (ninguna lleva «p-»: AGENTS.md, trampas de CSS global).
 */
/** «2027-03-17» → «17 mar 2027» (sin pasar por Date: evita correr el día por la zona horaria). */
export function fechaCorta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${parseInt(m[3], 10)} ${meses[parseInt(m[2], 10) - 1]} ${m[1]}`;
}

@Component({
  selector: 'app-suscripcion-pedido',
  templateUrl: './suscripcion-pedido.component.html',
  styleUrls: ['./suscripcion-pedido.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuscripcionPedidoComponent {
  fecha = fechaCorta;
  /** El pedido de la fila (solo se lee su id y su número). */
  @Input() pedido: any = null;

  readonly frecuencias: { id: FrecuenciaSuscripcion; texto: string }[] = [
    { id: 'semanal', texto: 'Cada semana' },
    { id: 'quincenal', texto: 'Cada dos semanas' },
    { id: 'mensual', texto: 'Cada mes' },
    { id: 'bimestral', texto: 'Cada dos meses' },
    { id: 'fechas', texto: 'En fechas que yo elija' },
  ];
  readonly formasManuales = ['Efectivo', 'Transferencia', 'Nequi', 'Daviplata', 'Datáfono'];

  frecuencia: FrecuenciaSuscripcion = 'mensual';
  modo: Modo = 'cantidad';
  desde = '';
  hasta = '';
  entregas = 4;
  fechasTexto = '';
  formaDePago = '';
  bodegaId = '';
  pedirFormaDePago = false;
  pedirBodega = false;

  vista: VistaPreviaSuscripcion | null = null;
  calculando = false;
  guardando = false;
  error = '';

  constructor(
    public activeModal: NgbActiveModal,
    private servicio: SuscripcionesService,
    private cdr: ChangeDetectorRef,
  ) {
    this.desde = this.manana();
  }

  get numeroPedido(): string { return String(this.pedido?.nroPedido || ''); }
  get conFechasExactas(): boolean { return this.frecuencia === 'fechas'; }

  /** Mañana en AAAA-MM-DD (la primera entrega nunca es hoy ni antes). */
  private manana(): string {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${dia}`;
  }

  cambiar(): void {
    this.vista = null;
    this.error = '';
    this.cdr.markForCheck();
  }

  private cuerpo(): CuerpoSuscripcion {
    const c: CuerpoSuscripcion = { pedidoId: String(this.pedido?._id || this.pedido?.id || ''), frecuencia: this.frecuencia };
    if (this.conFechasExactas) {
      c.fechas = this.fechasTexto.split(/[\s,;]+/).map(f => f.trim()).filter(Boolean);
    } else {
      c.desde = this.desde;
      if (this.modo === 'rango') c.hasta = this.hasta;
      else c.entregas = Number(this.entregas) || 0;
    }
    if (this.formaDePago) c.formaDePago = this.formaDePago;
    if (this.bodegaId.trim()) c.bodegaId = this.bodegaId.trim();
    return c;
  }

  calcular(): void {
    this.error = '';
    this.vista = null;
    this.calculando = true;
    this.servicio.vistaPrevia(this.cuerpo()).subscribe({
      next: (r) => {
        this.calculando = false;
        this.vista = r.data;
        this.cdr.markForCheck();
      },
      error: (e) => this.alFallar(e, 'No pudimos calcular las entregas.'),
    });
  }

  confirmar(): void {
    if (!this.vista || this.guardando) return;
    this.guardando = true;
    this.error = '';
    this.servicio.crear(this.cuerpo()).subscribe({
      next: (r) => {
        this.guardando = false;
        this.activeModal.close({ creada: true, suscripcion: r.data });
      },
      error: (e) => this.alFallar(e, 'No pudimos crear la suscripción.'),
    });
  }

  private alFallar(e: any, porDefecto: string): void {
    const { codigo, mensaje } = mensajeDeError(e, porDefecto);
    // El servidor pide lo que falta: el pedido se pagó por pasarela o nació en una tienda que sincroniza su bodega.
    if (codigo === 'FORMA_DE_PAGO_REQUERIDA') this.pedirFormaDePago = true;
    if (codigo === 'BODEGA_REQUERIDA') this.pedirBodega = true;
    this.error = mensaje;
    this.calculando = false;
    this.guardando = false;
    this.cdr.markForCheck();
  }

  cerrar(): void {
    if (!this.guardando) this.activeModal.dismiss('cerrar');
  }

  pesos(n: number): string {
    return '$' + (Number(n) || 0).toLocaleString('es-CO');
  }

  trackFecha(_i: number, x: { n: number }): number { return x.n; }
}
