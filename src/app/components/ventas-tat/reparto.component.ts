import { Component, OnInit } from '@angular/core';
import Swal from 'sweetalert2';
import { ToastrService } from 'ngx-toastr';
import { VentasTatService, ubicacionAhora, llaveNueva, cop } from '../../shared/services/ventas-tat/ventas-tat.service';
import { MEDIOS_PAGO, mensajeDeError } from './tat-util';

/** Reparto de la preventa (ticket 1568): lo que el repartidor entrega hoy, con evidencia. */
@Component({
  selector: 'app-tat-reparto',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina">
  <header class="cfg-cabeza">
    <div class="cfg-cabeza__textos"><span class="cfg-eyebrow">Ventas TAT</span><h1 class="cfg-titulo">Reparto de ruta</h1>
      <p class="cfg-sub">{{ r?.pending || 0 }} por entregar · {{ fecha }}</p></div>
    <div class="cfg-acciones"><div class="tat-campo"><label for="f1">Fecha</label><input id="f1" type="date" [(ngModel)]="fecha" (change)="cargar()"></div></div>
  </header>
  <div class="cfg-aviso cfg-aviso--error" *ngIf="error">{{ error }}</div>
  <div class="cfg-vacio" *ngIf="r && !r.orders.length"><p class="cfg-vacio__titulo">No hay pedidos para entregar</p><p class="cfg-vacio__texto">Cuando un vendedor tome pedidos de preventa de tu ruta, aparecen aquí.</p></div>
  <ul class="tat-lista">
    <li class="tat-tarjeta" *ngFor="let o of r?.orders">
      <div class="tat-fila tat-fila--entre"><p class="tat-tarjeta__nombre">{{ o.store?.name }}</p>
        <span class="cfg-pill" [ngClass]="o.delivered ? 'cfg-pill--ok' : (o.failed ? 'cfg-pill--warn' : 'cfg-pill--neutro')">{{ o.delivered ? 'Entregado' : (o.failed ? 'No se pudo' : 'Por entregar') }}</span></div>
      <p class="tat-tarjeta__linea">{{ o.store?.address }} {{ o.store?.barrio }} · Pedido {{ o.nroPedido }}</p>
      <p class="tat-tarjeta__linea">Total <strong>{{ cop(o.total) }}</strong> · Saldo <strong>{{ cop(o.saldo) }}</strong></p>
      <p class="tat-tarjeta__linea" *ngIf="o.failReason">Motivo: {{ o.failReason }}</p>
      <div class="tat-fila" *ngIf="!o.delivered">
        <button class="cfg-btn" type="button" (click)="entregar(o)">Entregué</button>
        <button class="cfg-btn cfg-btn--sec" type="button" (click)="cobrar(o)" *ngIf="o.saldo > 0">Cobrar</button>
        <button class="cfg-btn cfg-btn--sec" type="button" (click)="devolucion(o)">Devolución</button>
        <button class="cfg-btn cfg-btn--sec" type="button" (click)="fallida(o)">No se pudo entregar</button>
      </div>
    </li>
  </ul>
</div>`,
})
export class RepartoComponent implements OnInit {
  r: any = null; error = ''; fecha = new Date().toISOString().slice(0, 10); cop = cop;
  constructor(private tat: VentasTatService, private toastr: ToastrService) {}
  ngOnInit(): void { this.cargar(); }
  cargar(): void { this.tat.delivery(this.fecha).subscribe({ next: (r) => { this.r = r; this.error = ''; }, error: (e) => (this.error = mensajeDeError(e)) }); }
  async entregar(o: any): Promise<void> {
    const x = await Swal.fire({ title: 'Entregar pedido ' + o.nroPedido, input: 'text', inputLabel: '¿Quién recibió?', inputValidator: (v) => (v ? null : 'Escribe quién recibió'), showCancelButton: true, confirmButtonText: 'Entregar' });
    if (!x.isConfirmed) return;
    const loc = await ubicacionAhora();
    this.tat.delivered(o.orderId, { receivedBy: x.value, ...loc }).subscribe({ next: () => { this.toastr.success('Entregado'); this.cargar(); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  async fallida(o: any): Promise<void> {
    const x = await Swal.fire({ title: '¿Por qué no se pudo entregar?', input: 'text', inputValidator: (v) => (v && v.length >= 3 ? null : 'Escribe el motivo'), showCancelButton: true, confirmButtonText: 'Guardar' });
    if (!x.isConfirmed) return;
    const loc = await ubicacionAhora();
    this.tat.deliveryFailed(o.orderId, { reason: x.value, ...loc }).subscribe({ next: () => { this.cargar(); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  /** Devolución al entregar: el producto se escoge de las líneas del pedido, no se escribe. */
  async devolucion(o: any): Promise<void> {
    const cfg: any = await this.tat.getConfig().toPromise();
    const motivos = (cfg.reasons || []).filter((x: any) => x.type === 'return' && x.active !== false);
    if (!motivos.length) { this.toastr.warning('No hay motivos de devolución configurados'); return; }
    const x = await Swal.fire({
      title: 'Devolución del pedido ' + o.nroPedido,
      html: `<select id="dm" class="swal2-select">${motivos.map((m: any) => `<option value="${m.id}">${String(m.name).replace(/</g, '&lt;')}</option>`).join('')}</select>
             <select id="dp" class="swal2-select">${(o.items || []).map((i: any) => `<option value="${i.productoId}">${String(i.name || i.productoId).replace(/</g, '&lt;')} (pedido: ${i.qty})</option>`).join('')}</select>
             <input id="dq" class="swal2-input" type="number" min="1" value="1" placeholder="Cantidad">`,
      showCancelButton: true, confirmButtonText: 'Registrar',
      preConfirm: () => ({ reasonId: (document.getElementById('dm') as HTMLSelectElement).value, productoId: (document.getElementById('dp') as HTMLSelectElement).value, qty: Number((document.getElementById('dq') as HTMLInputElement).value) }),
    });
    if (!x.isConfirmed) return;
    this.tat.deliveryReturn(o.orderId, { reasonId: x.value.reasonId, lines: [{ productoId: x.value.productoId, qty: x.value.qty }], operationKey: llaveNueva('dev') }).subscribe({
      next: (r: any) => { this.toastr.success(r?.return?.creditNote?.requiresCreditNote ? 'Devolución registrada. Requiere nota crédito en su sistema de facturación.' : 'Devolución registrada'); this.cargar(); },
      error: (e) => this.toastr.error(mensajeDeError(e)),
    });
  }
  async cobrar(o: any): Promise<void> {
    const x = await Swal.fire({ title: 'Cobrar al entregar', html: `<select id="mp" class="swal2-select">${MEDIOS_PAGO.map((m) => `<option>${m}</option>`).join('')}</select><input id="vl" class="swal2-input" type="number" placeholder="Valor" value="${o.saldo}">`, showCancelButton: true, confirmButtonText: 'Registrar',
      preConfirm: () => ({ method: (document.getElementById('mp') as HTMLSelectElement).value, amount: Number((document.getElementById('vl') as HTMLInputElement).value) }) });
    if (!x.isConfirmed) return;
    this.tat.deliveryCollect(o.orderId, { ...x.value, operationKey: llaveNueva('ent') }).subscribe({ next: () => { this.toastr.success('Cobro registrado'); this.cargar(); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
}
