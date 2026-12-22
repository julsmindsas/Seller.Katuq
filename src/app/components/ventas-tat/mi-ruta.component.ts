import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { VentasTatService, ubicacionAhora, cop } from '../../shared/services/ventas-tat/ventas-tat.service';
import { ESTADO_PARADA, mensajeDeError } from './tat-util';
import { VentasTatOfflineService } from '../../shared/services/ventas-tat/ventas-tat-offline.service';

/** Mi ruta (ticket 1562): el día del vendedor en el teléfono. Primero móvil. */
@Component({
  selector: 'app-tat-mi-ruta',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina">
  <header class="cfg-cabeza">
    <div class="cfg-cabeza__textos">
      <span class="cfg-eyebrow">Ventas TAT</span>
      <h1 class="cfg-titulo">Mi ruta</h1>
      <p class="cfg-sub" *ngIf="dia?.route">{{ dia.route.name }} · {{ dia.date }}</p>
    </div>
    <div class="cfg-acciones">
      <a class="cfg-btn cfg-btn--sec" routerLink="ayuda">Ayuda</a>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="cargar()">Actualizar</button>
    </div>
  </header>

  <div class="cfg-aviso cfg-aviso--warn" *ngIf="sinSenal">Sin señal: ves tu ruta guardada y lo que hagas se enviará al volver la conexión.</div>
  <section class="cfg-card" *ngIf="(off.cola$ | async) && (pend.length || fall.length)">
    <p class="cfg-card__titulo">Pendiente de enviar</p>
    <p class="tat-nota" *ngIf="pend.length">{{ pend.length }} operación(es) esperan señal: {{ resumenCola() }}.</p>
    <button class="cfg-btn cfg-btn--sec" type="button" *ngIf="pend.length" (click)="enviarCola()">Enviar ahora</button>
    <div class="cfg-aviso cfg-aviso--error" *ngFor="let f of fall">«{{ f.etiqueta }}» no se pudo enviar: {{ f.error }}
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="off.reintentar(f.id)">Reintentar</button>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="off.descartar(f.id)">Descartar</button></div>
  </section>
  <div class="cfg-aviso cfg-aviso--warn" *ngIf="legalPendiente">
    El administrador debe aceptar primero el aviso legal de ubicación y datos personales (Configurar rutas). Mientras tanto no se puede visitar.
  </div>
  <div class="cfg-aviso cfg-aviso--error" *ngIf="error">{{ error }}</div>

  <div class="cfg-vacio" *ngIf="listo && !legalPendiente && !dia?.route">
    <p class="cfg-vacio__titulo">No tienes una ruta asignada</p>
    <p class="cfg-vacio__texto">Pídele al administrador que te asigne una ruta.</p>
  </div>

  <ng-container *ngIf="dia?.route">
    <div class="tat-fila" *ngIf="dia.routes.length > 1">
      <div class="tat-campo"><label for="rutaSel">Ruta</label>
        <select id="rutaSel" [ngModel]="dia.route.id" (ngModelChange)="cambiarRuta($event)">
          <option *ngFor="let r of dia.routes" [value]="r.id">{{ r.name }}</option>
        </select></div>
    </div>

    <section class="cfg-card" *ngIf="!dia.settlement">
      <p class="cfg-card__titulo">Empieza tu jornada</p>
      <p class="tat-nota">Al empezar se guarda tu ubicación una sola vez y se abre la liquidación del día.<span *ngIf="dia.route.warehouseCode"> Tu vehículo es la bodega {{ dia.route.warehouseCode }}.</span></p>
      <button class="cfg-btn tat-btn-grande" type="button" (click)="iniciar()" [disabled]="ocupado">Iniciar jornada</button>
    </section>

    <ng-container *ngIf="dia.settlement">
      <div class="cfg-stats">
        <div class="cfg-stat"><span class="cfg-stat__label">Visitadas</span><span class="cfg-stat__valor">{{ dia.progress.done }} / {{ dia.progress.planned }}</span></div>
        <div class="cfg-stat"><span class="cfg-stat__label">Efectividad</span><span class="cfg-stat__valor">{{ dia.progress.effectivenessPct }}%</span></div>
        <div class="cfg-stat"><span class="cfg-stat__label">Vendido</span><span class="cfg-stat__valor">{{ cop(dia.progress.sold) }}</span></div>
        <div class="cfg-stat"><span class="cfg-stat__label">Recaudado</span><span class="cfg-stat__valor">{{ cop(dia.progress.collected) }}</span></div>
      </div>
      <section class="cfg-card" *ngIf="llevo?.mine">
        <p class="cfg-card__titulo">Lo que llevo este mes</p>
        <div class="cfg-stats">
          <div class="cfg-stat"><span class="cfg-stat__label">Venta neta</span><span class="cfg-stat__valor">{{ cop(llevo.mine.net) }}</span></div>
          <div class="cfg-stat"><span class="cfg-stat__label">Recaudado</span><span class="cfg-stat__valor">{{ cop(llevo.mine.collected) }}</span></div>
          <div class="cfg-stat" *ngIf="llevo.hasSchemes"><span class="cfg-stat__label">Mi comisión</span><span class="cfg-stat__valor">{{ cop(llevo.mine.commission) }}</span></div>
        </div>
        <p class="tat-nota">Cálculo de reporte con las devoluciones descontadas; la comisión final la confirma tu empresa.</p>
      </section>
      <section class="cfg-card" *ngIf="dia.progress.goals?.length">
        <p class="cfg-card__titulo">Mis metas</p>
        <div *ngFor="let g of dia.progress.goals" class="tat-col">
          <div class="tat-fila tat-fila--entre"><span class="tat-nota">{{ nombrePeriodo(g.period) }}: {{ cop(g.sold) }} de {{ cop(g.amount) }}</span><strong>{{ g.pct }}%</strong></div>
          <div class="tat-barra"><div class="tat-barra__lleno" [style.width.%]="min100(g.pct)"></div></div>
        </div>
      </section>

      <section class="cfg-card" *ngIf="dia.activeVisit">
        <p class="cfg-card__titulo">Tienes una visita abierta</p>
        <button class="cfg-btn tat-btn-grande" type="button" (click)="abrirVisita(dia.activeVisit.id)">Volver a la visita</button>
      </section>

      <section class="cfg-card" *ngIf="dia.next && !dia.activeVisit">
        <p class="cfg-card__titulo">Siguiente tienda</p>
        <p class="tat-tarjeta__nombre">{{ dia.next.store.name }}</p>
        <p class="tat-tarjeta__linea">{{ dia.next.store.address }} {{ dia.next.store.barrio }}</p>
        <p class="tat-tarjeta__linea" *ngIf="dia.next.cartera > 0">Debe <strong>{{ cop(dia.next.cartera) }}</strong><span *ngIf="dia.next.overdue > 0" class="tat-texto-mal"> · vencido {{ cop(dia.next.overdue) }}</span></p>
        <p class="tat-tarjeta__linea" *ngIf="dia.next.lastPurchase">Última compra: {{ dia.next.lastPurchase.nroPedido }}</p>
        <button class="cfg-btn tat-btn-grande" type="button" (click)="llegar(dia.next.store.clientId)" [disabled]="ocupado">Llegué a esta tienda</button>
      </section>

      <section class="cfg-card">
        <div class="tat-fila tat-fila--entre"><p class="cfg-card__titulo">Tiendas de hoy</p>
          <button class="cfg-btn cfg-btn--sec" type="button" (click)="nuevaTienda = true">Nueva tienda</button></div>
        <ul class="tat-lista">
          <li class="tat-tarjeta" *ngFor="let s of dia.stops" [class.tat-tarjeta--activa]="s.status==='in_visit'">
            <div class="tat-fila tat-fila--entre">
              <p class="tat-tarjeta__nombre">{{ s.sequence ? s.sequence + '. ' : '' }}{{ s.store.name }}</p>
              <span class="cfg-pill" [ngClass]="estado(s.status).clase">{{ estado(s.status).texto }}</span>
            </div>
            <p class="tat-tarjeta__linea">{{ s.store.address }} {{ s.store.barrio }}<span *ngIf="!s.store.hasGps" class="tat-texto-mal"> · sin ubicación</span></p>
            <div class="tat-fila">
              <button class="cfg-btn cfg-btn--sec" type="button" *ngIf="s.status==='pending' && !dia.activeVisit" (click)="llegar(s.store.clientId)" [disabled]="ocupado">Llegué</button>
              <button class="cfg-btn cfg-btn--sec" type="button" *ngIf="s.visitId" (click)="abrirVisita(s.visitId)">Ver visita</button>
              <span class="tat-nota" *ngIf="s.sold">Vendido {{ cop(s.sold) }}</span>
            </div>
          </li>
        </ul>
        <p class="tat-nota" *ngIf="!dia.stops.length">Hoy no tienes tiendas en el plan.</p>
        <div class="tat-fila"><label class="tat-check"><input type="checkbox" [(ngModel)]="fueraDePlan"> Visitar una tienda fuera de plan (búscala abajo)</label></div>
        <div class="tat-campo" *ngIf="fueraDePlan"><label for="busq">Buscar tienda</label>
          <input id="busq" type="search" placeholder="Nombre o documento" [(ngModel)]="busqueda" (input)="buscar()">
        </div>
        <ul class="tat-lista" *ngIf="fueraDePlan">
          <li class="tat-fila tat-fila--entre" *ngFor="let t of resultados"><span>{{ t.name }} <span class="tat-nota">{{ t.address }}</span></span>
            <button class="cfg-btn cfg-btn--sec" type="button" (click)="llegar(t.clientId, true)">Llegué</button></li>
        </ul>
      </section>

      <section class="cfg-card" *ngIf="dia.route.warehouseCode || dia.settlement.status !== 'open'">
        <p class="cfg-card__titulo">Vehículo y liquidación</p>
        <a class="cfg-btn cfg-btn--sec" [routerLink]="['liquidacion', dia.settlement.id]">Cargue, sobrante y liquidación</a>
      </section>
      <section class="cfg-card" *ngIf="dia.settlement.status === 'open'">
        <p class="cfg-card__titulo">Terminar el día</p>
        <p class="tat-nota">Antes de terminar, cierra la visita abierta. Si usas vehículo, cuenta el sobrante en la liquidación.</p>
        <button class="cfg-btn tat-btn-grande" type="button" (click)="terminar()" [disabled]="ocupado">Terminar jornada</button>
      </section>
      <div class="cfg-aviso cfg-aviso--ok" *ngIf="dia.settlement.status !== 'open'">Jornada cerrada. Estado de la liquidación: {{ dia.settlement.status === 'pending_approval' ? 'por aprobar' : 'aprobada' }}.</div>
    </ng-container>
  </ng-container>
</div>

<div class="tat-dialogo" *ngIf="nuevaTienda" (click)="nuevaTienda = false">
  <div class="tat-dialogo__caja" (click)="$event.stopPropagation()" role="dialog" aria-label="Nueva tienda">
    <p class="cfg-card__titulo">Nueva tienda</p>
    <div class="tat-campo"><label for="nt1">Nombre de la tienda *</label><input id="nt1" [(ngModel)]="nt.name"></div>
    <div class="tat-campo"><label for="nt2">Celular *</label><input id="nt2" inputmode="tel" [(ngModel)]="nt.phone"></div>
    <div class="tat-campo"><label for="nt3">NIT o documento (opcional)</label><input id="nt3" [(ngModel)]="nt.document"></div>
    <div class="tat-campo"><label for="nt4">Dirección</label><input id="nt4" [(ngModel)]="nt.address"></div>
    <div class="tat-campo"><label for="nt5">Barrio</label><input id="nt5" [(ngModel)]="nt.barrio"></div>
    <label class="tat-check"><input type="checkbox" [(ngModel)]="nt.buys"> Compra hoy (si no, queda como prospecto en el CRM)</label>
    <p class="tat-nota">Se guarda tu ubicación de este momento como la ubicación de la tienda.</p>
    <div class="cfg-aviso cfg-aviso--warn" *ngIf="duplicados">{{ duplicados }} <button class="cfg-btn cfg-btn--sec" type="button" (click)="guardarTienda(true)">Guardar de todos modos</button></div>
    <div class="tat-fila"><button class="cfg-btn" type="button" (click)="guardarTienda(false)" [disabled]="ocupado">Guardar</button>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="nuevaTienda = false">Cancelar</button></div>
  </div>
</div>`,
})
export class MiRutaComponent implements OnInit {
  llevo: any = null; dia: any = null; listo = false; error = ''; legalPendiente = false; ocupado = false;
  fueraDePlan = false; busqueda = ''; resultados: any[] = [];
  nuevaTienda = false; duplicados = '';
  nt: any = { name: '', phone: '', document: '', address: '', barrio: '', buys: true };
  cop = cop;
  private temporizador: any;
  sinSenal = false; pend: any[] = []; fall: any[] = [];
  constructor(private tat: VentasTatService, private router: Router, private toastr: ToastrService, public off: VentasTatOfflineService) {
    this.off.cola$.subscribe(() => { this.pend = this.off.pendientes(); this.fall = this.off.fallidos(); });
  }
  ngOnInit(): void { this.off.sincronizar().then(() => this.cargar()); }
  resumenCola(): string { const n: any = { arrive: 'llegadas', noSale: 'sin venta', collect: 'cobros', closeVisit: 'salidas', order: 'pedidos' }; const c: any = {}; this.pend.forEach((i) => (c[i.tipo] = (c[i.tipo] || 0) + 1)); return Object.keys(c).map((k) => `${c[k]} ${n[k]}`).join(', '); }
  async enviarCola(): Promise<void> { const r = await this.off.sincronizar(); if (r.enviados) this.toastr.success(`${r.enviados} enviada(s)`); if (r.pendientes && !navigator.onLine) this.toastr.warning('Todavía no hay señal'); this.cargar(this.dia?.route?.id); }
  estado(s: string) { return ESTADO_PARADA[s] || ESTADO_PARADA['pending']; }
  min100(n: number) { return Math.min(100, Math.max(0, n || 0)); }
  nombrePeriodo(p: string) { return p === 'day' ? 'Hoy' : p === 'week' ? 'Esta semana' : 'Este mes'; }

  cargar(routeId?: string): void {
    this.error = ''; this.legalPendiente = false;
    this.tat.myDay(routeId).subscribe({
      next: (d) => { this.sinSenal = false; this.dia = d; this.listo = true; this.off.guardar('dia', d); this.tat.commissionsMine().subscribe((r) => (this.llevo = r), () => (this.llevo = null)); },
      error: (e) => {
        this.listo = true;
        if (this.off.sinSenal(e)) { this.sinSenal = true; const g = this.off.leerGuardado('dia'); if (g) { this.dia = g; return; } this.error = 'Sin señal y todavía no hay una ruta guardada en este teléfono.'; return; }
        if (e?.error?.code === 'LEGAL_PENDING') this.legalPendiente = true; else this.error = mensajeDeError(e);
      },
    });
  }
  cambiarRuta(id: string): void { this.cargar(id); }

  async iniciar(): Promise<void> {
    this.ocupado = true;
    const loc = await ubicacionAhora();
    this.tat.startDay(this.dia.route.id, loc).subscribe({
      next: () => { this.ocupado = false; this.cargar(this.dia.route.id); },
      error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  async llegar(clientId: string, fuera = false): Promise<void> {
    this.ocupado = true;
    const loc = await ubicacionAhora();
    const body = { routeId: this.dia.route.id, clientId, outOfPlan: fuera || undefined, ...loc };
    const sinConexion = () => {
      // Sin señal: la visita se abre en el teléfono y la llegada se envía después con la hora real.
      const stop = (this.dia.stops || []).find((x: any) => x.store.clientId === clientId);
      const tienda = stop ? stop.store : (this.resultados.find((t) => t.clientId === clientId) || { clientId, name: 'Tienda' });
      const snap = this.off.nuevaVisitaLocal(this.dia.route.id, tienda, body);
      this.off.encolar('arrive', `Llegada a ${tienda.name}`, snap.visit.id, body);
      if (stop) { stop.status = 'in_visit'; stop.visitId = snap.visit.id; }
      this.dia.activeVisit = { id: snap.visit.id };
      this.off.guardar('dia', this.dia);
      this.ocupado = false; this.abrirVisita(snap.visit.id);
    };
    if (!navigator.onLine) { sinConexion(); return; }
    this.tat.arrive(body).subscribe({
      next: (r) => { this.ocupado = false; this.abrirVisita(r.visit.id); },
      error: (e) => { if (this.off.sinSenal(e)) { sinConexion(); return; } this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  abrirVisita(id: string): void { this.router.navigate(['/ventas/ruta-tat/visita', id]); }
  terminar(): void {
    this.ocupado = true;
    this.tat.closeDay(this.dia.route.id).subscribe({
      next: () => { this.ocupado = false; this.toastr.success('Jornada cerrada'); this.cargar(this.dia.route.id); },
      error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  buscar(): void {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => {
      if (this.busqueda.trim().length < 2) { this.resultados = []; return; }
      this.tat.searchStores(this.busqueda.trim()).subscribe((r) => (this.resultados = r.stores || []));
    }, 300);
  }
  async guardarTienda(confirmar: boolean): Promise<void> {
    this.ocupado = true; this.duplicados = '';
    const loc = await ubicacionAhora();
    this.tat.newStore({ ...this.nt, ...loc, routeId: this.dia.route.id, frequency: 'weekly', confirm: confirmar || undefined }).subscribe({
      next: (r) => { this.ocupado = false; this.nuevaTienda = false; this.nt = { name: '', phone: '', document: '', address: '', barrio: '', buys: true };
        this.toastr.success(r.type === 'prospect' ? 'Guardada como prospecto' : 'Tienda creada y agregada a tu ruta'); this.cargar(this.dia.route.id); },
      error: (e) => { this.ocupado = false; if (e?.error?.code === 'CONFIRMAR') this.duplicados = mensajeDeError(e); else this.toastr.error(mensajeDeError(e)); },
    });
  }
}
