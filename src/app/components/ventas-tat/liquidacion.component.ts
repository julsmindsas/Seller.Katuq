import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { VentasTatService, llaveNueva, cop } from '../../shared/services/ventas-tat/ventas-tat.service';
import { mensajeDeError } from './tat-util';

/** Vehículo y liquidación de la jornada (tickets 1570 y 1545): cargue, merma, sobrante, cuadre y aprobación del supervisor. */
@Component({
  selector: 'app-tat-liquidacion',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina" *ngIf="d">
  <header class="cfg-cabeza">
    <div class="cfg-cabeza__textos">
      <span class="cfg-eyebrow">Liquidación</span>
      <h1 class="cfg-titulo">{{ d.route.name }} · {{ d.settlement.date }}</h1>
      <p class="cfg-sub">Estado: <span class="cfg-pill" [ngClass]="clase()">{{ texto() }}</span></p>
    </div>
    <div class="cfg-acciones"><a class="cfg-btn cfg-btn--sec" routerLink="/ventas/ruta-tat">Volver</a></div>
  </header>
  <div class="cfg-aviso cfg-aviso--error" *ngIf="error">{{ error }}</div>

  <div class="cfg-stats">
    <div class="cfg-stat"><span class="cfg-stat__label">Visitas</span><span class="cfg-stat__valor">{{ d.visits.done }} / {{ d.visits.planned }}</span></div>
    <div class="cfg-stat"><span class="cfg-stat__label">Ventas</span><span class="cfg-stat__valor">{{ cop(d.sales.total) }}</span></div>
    <div class="cfg-stat"><span class="cfg-stat__label">Efectivo esperado</span><span class="cfg-stat__valor">{{ cop(d.money.expectedCash) }}</span></div>
    <div class="cfg-stat"><span class="cfg-stat__label">Transferencias por revisar</span><span class="cfg-stat__valor">{{ cop(d.money.transfersInReview) }}</span></div>
  </div>

  <section class="cfg-card" *ngIf="d.settlement.vehicleCode && editable">
    <p class="cfg-card__titulo">Cargue del vehículo {{ d.settlement.vehicleCode }}</p>
    <div class="tat-fila">
      <div class="tat-campo"><label for="l1">Código del producto</label><input id="l1" [(ngModel)]="lProd"></div>
      <div class="tat-campo"><label for="l2">Cantidad</label><input id="l2" type="number" min="1" [(ngModel)]="lQty"></div>
      <button class="cfg-btn" type="button" (click)="mover('load')" [disabled]="ocupado">Cargar</button>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="mover('back')" [disabled]="ocupado">Devolver sobrante a la principal</button>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="merma()" [disabled]="ocupado">Registrar merma</button>
    </div>
    <p class="tat-nota">Cargas desde la bodega principal de la ruta. Si repites el toque, no se carga dos veces.</p>
  </section>

  <section class="cfg-card" *ngIf="d.money.rejectedPayments?.length">
    <p class="cfg-card__titulo">Pagos rechazados por Tesorería</p>
    <div class="cfg-aviso cfg-aviso--warn">Estos pagos no cuentan como dinero recibido: {{ cop(d.money.rejectedCash + d.money.rejectedTransfers) }}. El supervisor debe anotar quién los repone antes de aprobar.</div>
    <ul class="tat-lista"><li class="tat-cuadro" *ngFor="let x of d.money.rejectedPayments">{{ x.method }} · {{ cop(x.value) }} · {{ x.state }}</li></ul>
  </section>

  <section class="cfg-card" *ngIf="d.product">
    <p class="cfg-card__titulo">Producto del vehículo</p>
    <div class="tat-tabla-caja"><table class="tat-tabla">
      <thead><tr><th>Producto</th><th>Abrió</th><th>Cargó</th><th>Vendió</th><th>Devuelto</th><th>Merma</th><th>Sobra (libro)</th><th>Contado</th><th>Diferencia</th></tr></thead>
      <tbody><tr *ngFor="let r of d.product.rows">
        <td>{{ r.nombre }}</td><td>{{ r.opening }}</td><td>{{ r.loaded }}</td><td>{{ r.sold }}</td><td>{{ r.returnedSellable }}</td><td>{{ r.waste }}</td><td>{{ r.expected }}</td>
        <td><input *ngIf="editable" type="number" min="0" style="width:70px" [(ngModel)]="conteo[r.productoId]"><span *ngIf="!editable">{{ r.counted ?? '—' }}</span></td>
        <td [class.tat-texto-mal]="r.difference">{{ r.difference ?? '—' }}</td></tr></tbody>
    </table></div>
  </section>

  <section class="cfg-card" *ngIf="editable">
    <p class="cfg-card__titulo">Efectivo entregado en caja</p>
    <div class="tat-fila"><div class="tat-campo"><label for="e1">Valor entregado</label><input id="e1" type="number" min="0" [(ngModel)]="efectivo"></div>
      <button class="cfg-btn" type="button" (click)="guardarConteo()" [disabled]="ocupado">Guardar conteo</button></div>
    <p class="tat-nota" *ngIf="d.money.cashDifference !== null">Diferencia de efectivo: <strong [class.tat-texto-mal]="d.money.cashDifference">{{ cop(d.money.cashDifference) }}</strong></p>
  </section>

  <section class="cfg-card" *ngIf="d.returns?.length">
    <p class="cfg-card__titulo">Devoluciones y cambios</p>
    <ul class="tat-lista"><li class="tat-cuadro" *ngFor="let r of d.returns">{{ r.reason }} · {{ r.treatment==='exchange' ? 'cambio 1 a 1' : 'devolución ' + cop(r.value) }}
      <span class="cfg-pill cfg-pill--warn" *ngIf="r.requiresCreditNote">Requiere nota crédito en su sistema{{ r.invoice ? ' · factura ' + r.invoice : '' }}</span>
      <span class="cfg-pill cfg-pill--ok" *ngIf="r.creditNote==='issued'">Nota crédito emitida</span></li></ul>
    <p class="tat-nota" *ngIf="d.creditNotesPending">{{ d.creditNotesPending }} devolución(es) necesitan la nota crédito en el sistema de facturación del comercio: Katuq no la emite con ese proveedor.</p>
  </section>

  <section class="cfg-card" *ngIf="supervisa && (d.settlement.status==='pending_approval' || d.settlement.status==='with_differences')">
    <p class="cfg-card__titulo">Aprobación del supervisor</p>
    <div class="cfg-aviso cfg-aviso--warn" *ngIf="d.hasDifferences">Hay diferencias. Escribe la nota y quién responde antes de aprobar.</div>
    <div class="tat-campo" *ngIf="d.hasDifferences"><label for="n1">Nota de la diferencia</label><textarea id="n1" rows="2" [(ngModel)]="nota"></textarea></div>
    <button class="cfg-btn" type="button" (click)="aprobar()" [disabled]="ocupado || d.settlement.status==='with_differences' || d.settlement.status==='approved'">Aprobar liquidación</button>
  </section>
</div>`,
})
export class LiquidacionComponent implements OnInit {
  id = ''; d: any = null; error = ''; ocupado = false; editable = false; supervisa = false;
  lProd = ''; lQty = 1; conteo: Record<string, number> = {}; efectivo: number | null = null; nota = '';
  cop = cop;
  private llaves: Record<string, string> = {};
  constructor(private ruta: ActivatedRoute, private tat: VentasTatService, private toastr: ToastrService) {}
  ngOnInit(): void { this.id = this.ruta.snapshot.paramMap.get('id') || ''; this.tat.me().subscribe((m) => (this.supervisa = !!(m.profile.admin || m.profile.supervisor))); this.cargar(); }
  cargar(): void {
    this.tat.settlement(this.id).subscribe({
      next: (r) => { this.d = r; this.editable = ['open', 'pending_approval'].includes(r.settlement.status);
        (r.product?.rows || []).forEach((x: any) => { if (this.conteo[x.productoId] === undefined) this.conteo[x.productoId] = x.counted ?? x.expected; });
        if (r.money.cashDelivered !== null && this.efectivo === null) this.efectivo = r.money.cashDelivered; },
      error: (e) => (this.error = mensajeDeError(e)),
    });
  }
  texto(): string { return ({ open: 'Abierta', pending_approval: 'Por aprobar', approved: 'Aprobada', with_differences: 'Aprobada con diferencias' } as any)[this.d.settlement.status] || this.d.settlement.status; }
  clase(): string { return ({ open: 'cfg-pill--info', pending_approval: 'cfg-pill--warn', approved: 'cfg-pill--ok', with_differences: 'cfg-pill--warn' } as any)[this.d.settlement.status] || 'cfg-pill--neutro'; }
  private llave(k: string): string { return (this.llaves[k] = this.llaves[k] || llaveNueva(k)); }
  mover(dir: 'load' | 'back'): void {
    if (!this.lProd || !(this.lQty > 0)) { this.toastr.warning('Escribe el producto y la cantidad'); return; }
    this.ocupado = true;
    const lines = [{ productoId: this.lProd.trim(), qty: Number(this.lQty) }];
    const o = dir === 'load' ? this.tat.load(this.id, lines, this.llave('carga')) : this.tat.leftovers(this.id, lines, this.llave('sobrante'));
    o.subscribe({
      next: (r) => { this.ocupado = false; this.llaves = {}; r.ok ? this.toastr.success('Listo') : this.toastr.error(r.results?.find((x: any) => x.error)?.error || 'No se pudo mover'); this.cargar(); },
      error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  merma(): void {
    if (!this.lProd || !(this.lQty > 0)) { this.toastr.warning('Escribe el producto y la cantidad'); return; }
    this.ocupado = true;
    this.tat.waste(this.id, [{ productoId: this.lProd.trim(), qty: Number(this.lQty) }], 'merma del día', this.llave('merma')).subscribe({
      next: () => { this.ocupado = false; this.llaves = {}; this.cargar(); }, error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  guardarConteo(): void {
    this.ocupado = true;
    const counted = Object.entries(this.conteo).map(([productoId, qty]) => ({ productoId, qty: Number(qty) }));
    this.tat.counts(this.id, { ...(this.d.product ? { counted } : {}), ...(this.efectivo !== null ? { cashDelivered: Number(this.efectivo) } : {}) }).subscribe({
      next: (r) => { this.ocupado = false; this.d = r; this.toastr.success('Conteo guardado'); }, error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  aprobar(): void {
    this.ocupado = true;
    this.tat.approve(this.id, { note: this.nota }).subscribe({
      next: (r) => { this.ocupado = false; this.d = r; this.editable = false; this.toastr.success('Liquidación aprobada'); }, error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
}
