import { Component, OnInit } from '@angular/core';
import * as XLSX from 'xlsx';
import { VentasTatService, cop } from '../../shared/services/ventas-tat/ventas-tat.service';
import { mensajeDeError, hoyColombia } from './tat-util';

/** Tablero del supervisor (tickets 1566 y 1544): cómo van las rutas, alertas, motivos y liquidaciones por aprobar. */
@Component({
  selector: 'app-tat-tablero',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina">
  <header class="cfg-cabeza">
    <div class="cfg-cabeza__textos"><span class="cfg-eyebrow">Ventas TAT</span><h1 class="cfg-titulo">Tablero de rutas</h1>
      <p class="cfg-sub">Visitas, efectividad, ventas, recaudo y metas de tus vendedores.</p></div>
    <div class="cfg-acciones"><button class="cfg-btn cfg-btn--sec" type="button" (click)="excel()">Descargar Excel</button>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="cargar()">Actualizar</button></div>
  </header>
  <div class="tat-fila">
    <div class="tat-campo"><label for="t1">Desde</label><input id="t1" type="date" [(ngModel)]="desde" (change)="cargar()"></div>
    <div class="tat-campo"><label for="t2">Hasta</label><input id="t2" type="date" [(ngModel)]="hasta" (change)="cargar()"></div>
  </div>
  <div class="cfg-aviso cfg-aviso--error" *ngIf="error">{{ error }}</div>

  <ng-container *ngIf="b">
    <div class="cfg-stats">
      <div class="cfg-stat"><span class="cfg-stat__label">Visitas</span><span class="cfg-stat__valor">{{ b.totals.visited }} / {{ b.totals.planned }}</span></div>
      <div class="cfg-stat"><span class="cfg-stat__label">Con venta</span><span class="cfg-stat__valor">{{ b.totals.effective }}</span></div>
      <div class="cfg-stat"><span class="cfg-stat__label">Vendido</span><span class="cfg-stat__valor">{{ cop(b.totals.sold) }}</span></div>
      <div class="cfg-stat"><span class="cfg-stat__label">Recaudado</span><span class="cfg-stat__valor">{{ cop(b.totals.collected) }}</span></div>
      <div class="cfg-stat"><span class="cfg-stat__label">Liquidaciones por aprobar</span><span class="cfg-stat__valor">{{ b.totals.settlementsPending }}</span></div>
    </div>

    <section class="cfg-card" *ngIf="al?.alerts?.length">
      <p class="cfg-card__titulo">Alertas</p>
      <div class="cfg-aviso" [ngClass]="a.severity==='warning' ? 'cfg-aviso--warn' : 'cfg-aviso--ok'" *ngFor="let a of al.alerts">{{ a.message }}</div>
    </section>

    <section class="cfg-card"><p class="cfg-card__titulo">Rutas y vendedores</p>
      <div class="tat-tabla-caja"><table class="tat-tabla">
        <thead><tr><th>Ruta</th><th>Vendedor</th><th>Cumpl.</th><th>Efect.</th><th>Vendido</th><th>Recaudo</th><th>Min/visita</th><th>Meta</th><th>Fuera de radio</th></tr></thead>
        <tbody><tr *ngFor="let r of b.routes">
          <td>{{ r.routeName }}</td><td>{{ r.sellerName || 'Sin asignar' }}</td>
          <td>{{ r.compliancePct ?? '—' }}<span *ngIf="r.compliancePct!==null">%</span></td><td>{{ r.effectivenessPct ?? '—' }}<span *ngIf="r.effectivenessPct!==null">%</span></td>
          <td>{{ cop(r.sold) }}</td><td>{{ cop(r.collected) }}</td><td>{{ r.avgMinutes ?? '—' }}</td>
          <td><span *ngFor="let g of r.goals">{{ g.pct }}% </span><span *ngIf="!r.goals.length">Sin meta</span></td><td>{{ r.outOfRadius }}</td></tr></tbody>
      </table></div>
      <p class="tat-nota" *ngIf="!b.routes.length">Todavía no hay rutas en tu alcance.</p>
    </section>

    <section class="cfg-card" *ngIf="rep">
      <p class="cfg-card__titulo">Motivos de no venta</p>
      <ul class="tat-lista"><li class="tat-cuadro" *ngFor="let m of rep.noSaleReasons">{{ m.reason }}: <strong>{{ m.count }}</strong></li></ul>
      <p class="tat-nota" *ngIf="!rep.noSaleReasons.length">Sin visitas «no venta» en el rango.</p>
    </section>

    <section class="cfg-card" *ngIf="com">
      <div class="tat-fila tat-fila--entre"><p class="cfg-card__titulo">Comisiones del período</p>
        <button class="cfg-btn cfg-btn--sec" type="button" (click)="excelComisiones()">Descargar Excel de comisiones</button></div>
      <p class="tat-nota" *ngIf="!com.hasSchemes">Todavía no hay esquemas de comisión. El administrador los crea en Configurar rutas → Comisiones.</p>
      <p class="tat-nota">Es un cálculo de reporte (base: {{ com.base === 'collected' ? 'lo recaudado' : 'venta neta' }}); no genera movimientos contables ni de nómina.</p>
      <div class="tat-tabla-caja"><table class="tat-tabla"><thead><tr><th>Vendedor</th><th>Ventas</th><th>Devoluciones</th><th>Venta neta</th><th>Recaudado</th><th>Comisión</th></tr></thead>
        <tbody><tr *ngFor="let c of com.sellers"><td>{{ c.sellerName }}</td><td>{{ cop(c.sales) }}</td><td>{{ cop(c.returns) }}</td><td>{{ cop(c.net) }}</td><td>{{ cop(c.collected) }}</td><td><strong>{{ cop(c.commission) }}</strong></td></tr>
          <tr *ngIf="com.sellers.length"><td><strong>Total</strong></td><td>{{ cop(com.totals.sales) }}</td><td>{{ cop(com.totals.returns) }}</td><td>{{ cop(com.totals.net) }}</td><td>{{ cop(com.totals.collected) }}</td><td><strong>{{ cop(com.totals.commission) }}</strong></td></tr></tbody></table></div>
    </section>

    <section class="cfg-card"><p class="cfg-card__titulo">Liquidaciones</p>
      <div class="tat-tabla-caja"><table class="tat-tabla"><thead><tr><th>Fecha</th><th>Ruta</th><th>Vendedor</th><th>Estado</th><th></th></tr></thead>
        <tbody><tr *ngFor="let s of liqs"><td>{{ s.date }}</td><td>{{ s.routeName }}</td><td>{{ s.sellerName || 'Sin asignar' }}</td><td>{{ estado(s.status) }}</td>
          <td><a class="cfg-btn cfg-btn--sec" [routerLink]="['../liquidacion', s.id]">Abrir</a></td></tr></tbody></table></div>
    </section>
  </ng-container>
</div>`,
})
export class TableroComponent implements OnInit {
  com: any = null; b: any = null; al: any = null; rep: any = null; liqs: any[] = []; error = '';
  hasta = hoyColombia(); desde = this.hasta; cop = cop;
  constructor(private tat: VentasTatService) {}
  ngOnInit(): void { this.cargar(); }
  estado(s: string): string { return ({ open: 'Abierta', pending_approval: 'Por aprobar', approved: 'Aprobada', with_differences: 'Con diferencias' } as any)[s] || s; }
  cargar(): void {
    const q = { from: this.desde, to: this.hasta };
    this.error = '';
    this.tat.board(q).subscribe({ next: (r) => (this.b = r), error: (e) => (this.error = mensajeDeError(e)) });
    this.tat.alerts().subscribe((r) => (this.al = r));
    this.tat.reports(q).subscribe((r) => (this.rep = r));
    this.tat.commissions(q).subscribe((r) => (this.com = r), () => (this.com = null));
    this.tat.settlements(q).subscribe((r) => (this.liqs = r.settlements || []));
  }
  excelComisiones(): void {
    this.tat.commissionsExport({ from: this.desde, to: this.hasta }).subscribe({
      next: (r) => {
        const wb = XLSX.utils.book_new();
        for (const h of r.sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([h.columns, ...h.rows]), String(h.name).slice(0, 31));
        XLSX.writeFile(wb, `comisiones-${this.desde}-${this.hasta}.xlsx`);
      },
      error: (e) => (this.error = mensajeDeError(e)),
    });
  }
  excel(): void {
    this.tat.boardExport({ from: this.desde, to: this.hasta }).subscribe({
      next: (r) => {
        const wb = XLSX.utils.book_new();
        for (const h of r.sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([h.columns, ...h.rows]), String(h.name).slice(0, 31));
        XLSX.writeFile(wb, `ventas-tat-${this.desde}-${this.hasta}.xlsx`);
      },
      error: (e) => (this.error = mensajeDeError(e)),
    });
  }
}
