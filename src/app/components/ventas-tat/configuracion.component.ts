import { Component, OnInit } from '@angular/core';
import * as XLSX from 'xlsx';
import { ToastrService } from 'ngx-toastr';
import { VentasTatService, cop } from '../../shared/services/ventas-tat/ventas-tat.service';
import { mensajeDeError, hoyColombia, MODO_RUTA, PERIODO_META, FRECUENCIA_PARADA, nombreDe } from './tat-util';

/** Configurar Ventas TAT (tickets 1554, 1558, 1559, 1560, 1561): aviso legal, reglas, motivos, rutas, plan de visitas y metas. */
@Component({
  selector: 'app-tat-configuracion',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina">
  <header class="cfg-cabeza"><div class="cfg-cabeza__textos"><span class="cfg-eyebrow">Configuración</span><h1 class="cfg-titulo">Configurar rutas</h1>
    <p class="cfg-sub">Aviso legal, reglas, motivos, rutas, plan de visitas y metas de Ventas TAT.</p></div>
    <div class="cfg-acciones"><a class="cfg-btn cfg-btn--sec" routerLink="../ayuda">Ayuda</a></div></header>
  <div class="cfg-aviso cfg-aviso--error" *ngIf="error">{{ error }}</div>
  <div class="tat-pestanas" role="tablist">
    <button *ngFor="let t of tabs" class="tat-pestana" [class.tat-pestana--on]="tab===t.id" type="button" role="tab" (click)="tab=t.id">{{ t.nombre }}</button>
  </div>

  <section class="cfg-card" *ngIf="tab==='legal'">
    <p class="cfg-card__titulo">Aviso legal de ubicación y datos personales</p>
    <div class="cfg-aviso cfg-aviso--warn">Texto en BORRADOR, pendiente de revisión de un abogado. Katuq solo guarda la ubicación del vendedor en cada llegada y salida de una tienda, con su consentimiento; nunca de fondo.</div>
    <p class="tat-nota">Debes tener firmadas las autorizaciones de tratamiento de datos y de ubicación de tus vendedores y repartidores antes de usar Ventas TAT.</p>
    <p class="tat-nota" *ngIf="cfg?.legalAcceptance">Aceptado por {{ cfg.legalAcceptance.by }} el {{ cfg.legalAcceptance.at | date: 'dd/MM/yyyy HH:mm' }} (versión {{ cfg.legalAcceptance.version }}).</p>
    <label class="tat-check"><input type="checkbox" [(ngModel)]="legalOk"> Confirmo que tengo las autorizaciones firmadas</label>
    <button class="cfg-btn" type="button" (click)="aceptar()" [disabled]="!legalOk">Aceptar y activar</button>
  </section>

  <section class="cfg-card" *ngIf="tab==='reglas' && cfg">
    <p class="cfg-card__titulo">Reglas de la operación</p>
    <div class="tat-fila">
      <div class="tat-campo"><label for="r0">Modo por defecto</label><select id="r0" [(ngModel)]="cfg.defaultMode"><option value="presale">Preventa</option><option value="van_sale">Autoventa</option><option value="mixed">Mixto</option></select></div>
      <div class="tat-campo"><label for="r1">Radio de llegada (m)</label><input id="r1" type="number" [(ngModel)]="cfg.rules.arrivalRadiusM"></div>
      <div class="tat-campo"><label for="r2">Pedido mínimo ($)</label><input id="r2" type="number" [(ngModel)]="cfg.rules.minOrderAmount"></div>
      <div class="tat-campo"><label for="r3">Cupo de crédito por defecto ($, 0 = sin tope)</label><input id="r3" type="number" [(ngModel)]="cfg.rules.defaultCreditLimit"></div>
    </div>
    <label class="tat-check"><input type="checkbox" [(ngModel)]="cfg.rules.allowCredit"> Permitir vender a crédito</label>
    <label class="tat-check"><input type="checkbox" [(ngModel)]="cfg.rules.collectOverdueFirst"> Cobrar lo vencido antes de tomar un pedido</label>
    <label class="tat-check"><input type="checkbox" [(ngModel)]="cfg.rules.photoRequired"> Pedir foto de la fachada al salir</label>
    <p class="cfg-card__titulo">Alertas al supervisor</p>
    <div class="tat-fila">
      <label class="tat-check"><input type="checkbox" [(ngModel)]="cfg.alerts.enabled"> Alertas encendidas</label>
      <label class="tat-check"><input type="checkbox" [(ngModel)]="cfg.alerts.bell"> Avisar al supervisor en la campana (solo a tu equipo, nunca a los clientes)</label>
      <div class="tat-campo"><label for="a1">Tienda sin compra en (días)</label><input id="a1" type="number" [(ngModel)]="cfg.alerts.staleDays"></div>
      <div class="tat-campo"><label for="a2">Aviso si va por debajo de (% de la meta)</label><input id="a2" type="number" [(ngModel)]="cfg.alerts.belowGoalPct"></div>
    </div>
    <div class="tat-campo"><label for="tx1">Texto del comprobante</label><textarea id="tx1" rows="2" [(ngModel)]="cfg.templates.receiptText"></textarea></div>
    <button class="cfg-btn" type="button" (click)="guardarReglas()">Guardar</button>
  </section>

  <section class="cfg-card" *ngIf="tab==='motivos' && cfg">
    <p class="cfg-card__titulo">Motivos de no venta y de devolución</p>
    <div class="tat-tabla-caja"><table class="tat-tabla"><thead><tr><th>Tipo</th><th>Motivo</th><th>Producto va a</th><th>Tratamiento</th><th>Pide nota</th><th>Activo</th></tr></thead>
      <tbody><tr *ngFor="let m of cfg.reasons">
        <td>{{ m.type==='no_sale' ? 'No venta' : 'Devolución' }}</td><td><input class="tat-entrada" aria-label="Motivo" [(ngModel)]="m.name"></td>
        <td><select class="tat-entrada" aria-label="Producto va a" *ngIf="m.type==='return'" [(ngModel)]="m.productTo"><option value="sellable">Vendible (vuelve a bodega)</option><option value="waste">Merma</option></select></td>
        <td><select class="tat-entrada" aria-label="Tratamiento" *ngIf="m.type==='return'" [(ngModel)]="m.treatment"><option value="credit_note">Nota crédito</option><option value="exchange">Cambio 1 a 1</option></select></td>
        <td><label class="tat-check"><input type="checkbox" aria-label="Pide nota" [(ngModel)]="m.requiresNote"></label></td><td><label class="tat-check"><input type="checkbox" aria-label="Activo" [(ngModel)]="m.active"></label></td></tr></tbody></table></div>
    <div class="tat-fila"><button class="cfg-btn cfg-btn--sec" type="button" (click)="nuevoMotivo('no_sale')">Agregar motivo de no venta</button>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="nuevoMotivo('return')">Agregar motivo de devolución</button>
      <button class="cfg-btn" type="button" (click)="guardarMotivos()">Guardar motivos</button></div>
  </section>

  <section class="cfg-card" *ngIf="tab==='rutas'">
    <p class="cfg-card__titulo">{{ rf.id ? 'Editar ruta' : 'Nueva ruta' }}</p>
    <div class="tat-fila">
      <div class="tat-campo"><label for="u1">Nombre</label><input id="u1" [(ngModel)]="rf.name"></div>
      <div class="tat-campo"><label for="u2">Zonas o barrios (separados por coma)</label><input id="u2" [(ngModel)]="rf.zonesTxt"></div>
      <div class="tat-campo"><label for="u3">Modo</label><select id="u3" [(ngModel)]="rf.mode"><option value="presale">Preventa</option><option value="van_sale">Autoventa</option><option value="mixed">Mixto</option></select></div>
    </div>
    <div class="tat-fila"><label class="tat-check tat-dia" *ngFor="let d of dias"><input type="checkbox" [checked]="rf.days.includes(d.n)" (change)="alternarDia(d.n)"> {{ d.t }}</label></div>
    <div class="tat-fila">
      <div class="tat-campo"><label for="u4">Vendedor</label><select id="u4" [(ngModel)]="rf.sellerEmail"><option value="">Sin asignar</option><option *ngFor="let u of gente" [value]="u.email">{{ u.name }}</option></select></div>
      <div class="tat-campo"><label for="u5">Repartidor</label><select id="u5" [(ngModel)]="rf.deliveryEmail"><option value="">Sin asignar</option><option *ngFor="let u of gente" [value]="u.email">{{ u.name }}</option></select></div>
      <div class="tat-campo"><label for="u6">Supervisor</label><select id="u6" [(ngModel)]="rf.supervisorEmail"><option value="">Sin asignar</option><option *ngFor="let u of gente" [value]="u.email">{{ u.name }}</option></select></div>
    </div>
    <div class="tat-fila">
      <div class="tat-campo"><label for="u7">Bodega del vehículo</label><select id="u7" [(ngModel)]="rf.warehouseCode"><option value="">Sin vehículo</option><option *ngFor="let w of bodegas" [value]="w.code">{{ w.name }} ({{ w.code }})</option></select></div>
      <div class="tat-campo"><label for="u8">Bodega principal (de donde se carga)</label><select id="u8" [(ngModel)]="rf.sourceWarehouseCode"><option value="">Sin asignar</option><option *ngFor="let w of bodegas" [value]="w.code">{{ w.name }} ({{ w.code }})</option></select></div>
      <div class="tat-campo"><label for="u9">Placa</label><input id="u9" [(ngModel)]="rf.vehiclePlate"></div>
    </div>
    <div class="tat-fila"><button class="cfg-btn" type="button" (click)="guardarRuta()">{{ rf.id ? 'Guardar cambios' : 'Crear ruta' }}</button>
      <button class="cfg-btn cfg-btn--sec" type="button" *ngIf="rf.id" (click)="nuevaRuta()">Cancelar edición</button></div>
    <div class="tat-tabla-caja"><table class="tat-tabla"><thead><tr><th>Ruta</th><th>Modo</th><th>Vendedor</th><th>Tiendas</th><th></th></tr></thead>
      <tbody><tr *ngFor="let r of rutas"><td>{{ r.name }}</td><td>{{ modo(r.mode) }}</td><td>{{ r.sellerName || 'Sin asignar' }}</td><td>{{ r.storeCount }}</td>
        <td><div class="tat-botones"><button class="cfg-btn cfg-btn--sec" type="button" (click)="editar(r)">Editar</button><button class="cfg-btn cfg-btn--sec" type="button" (click)="verPlan(r)">Plan</button></div></td></tr></tbody></table></div>
  </section>

  <section class="cfg-card" *ngIf="tab==='plan'">
    <p class="cfg-card__titulo">Plan de visitas {{ rutaPlan ? '· ' + rutaPlan.name : '' }}</p>
    <div class="tat-fila"><div class="tat-campo"><label for="p1">Ruta</label><select id="p1" [ngModel]="rutaPlan?.id" (ngModelChange)="elegirRuta($event)"><option *ngFor="let r of rutas" [value]="r.id">{{ r.name }}</option></select></div>
      <button class="cfg-btn cfg-btn--sec" type="button" (click)="plantilla()">Descargar plantilla Excel</button>
      <label class="cfg-btn cfg-btn--sec" for="xl">Cargar Excel<input id="xl" type="file" accept=".xlsx,.xls,.csv" style="display:none" (change)="cargarExcel($event)"></label></div>
    <div class="cfg-aviso cfg-aviso--ok" *ngIf="import"> {{ import.dryRun ? 'Simulación: ' : '' }}{{ import.created }} filas buenas, {{ import.errors.length }} con error.
      <button class="cfg-btn cfg-btn--sec" type="button" *ngIf="import.dryRun && import.rows.length" (click)="confirmarImport()">Aplicar</button></div>
    <ul class="tat-lista" *ngIf="import?.errors?.length"><li class="tat-cuadro" *ngFor="let e of import.errors">Fila {{ e.line }}: {{ e.message }}</li></ul>
    <div class="cfg-aviso cfg-aviso--warn" *ngIf="plan?.withoutGps">{{ plan.withoutGps }} tienda(s) sin ubicación: se guardará con la primera visita.</div>
    <div class="tat-fila" *ngIf="plan"><span class="cfg-pill cfg-pill--info" *ngFor="let d of previewDias">{{ d.nombre }}: {{ d.count }}</span></div>
    <div class="tat-tabla-caja" *ngIf="plan"><table class="tat-tabla"><thead><tr><th>#</th><th>Tienda</th><th>Barrio</th><th>Frecuencia</th><th></th></tr></thead>
      <tbody><tr *ngFor="let s of plan.stops"><td>{{ s.sequence }}</td><td>{{ s.store.name }}</td><td>{{ s.store.barrio }}</td><td>{{ frecuencia(s.frequency) }}</td><td><button class="cfg-btn cfg-btn--sec" type="button" (click)="quitarParada(s.id)">Quitar</button></td></tr></tbody></table></div>
  </section>

  <section class="cfg-card" *ngIf="tab==='metas'">
    <p class="cfg-card__titulo">Metas de venta</p>
    <p class="tat-nota">Aquí defines cuánto debe vender cada persona o ruta. Las comisiones se configuran en la pestaña Comisiones.</p>
    <div class="tat-fila">
      <div class="tat-campo"><label for="m1">Vendedor</label><select id="m1" [(ngModel)]="mf.sellerEmail"><option value="">Todos</option><option *ngFor="let u of gente" [value]="u.email">{{ u.name }}</option></select></div>
      <div class="tat-campo"><label for="m2">Ruta</label><select id="m2" [(ngModel)]="mf.routeId"><option value="">Todas</option><option *ngFor="let r of rutas" [value]="r.id">{{ r.name }}</option></select></div>
      <div class="tat-campo"><label for="m3">Período</label><select id="m3" [(ngModel)]="mf.period"><option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option></select></div>
      <div class="tat-campo"><label for="m4">Valor ($)</label><input id="m4" type="number" [(ngModel)]="mf.amount"></div>
      <div class="tat-campo"><label for="m5">Desde</label><input id="m5" type="date" [(ngModel)]="mf.startDate"></div>
      <button class="cfg-btn" type="button" (click)="crearMeta()">Agregar meta</button>
    </div>
    <div class="tat-tabla-caja"><table class="tat-tabla"><thead><tr><th>Vendedor / ruta</th><th>Período</th><th>Valor</th><th>Desde</th><th></th></tr></thead>
      <tbody><tr *ngFor="let t of metas"><td>{{ nombreMeta(t) }}</td><td>{{ periodo(t.period) }}</td><td>{{ cop(t.amount) }}</td><td>{{ t.startDate }}</td><td><button class="cfg-btn cfg-btn--sec" type="button" (click)="borrarMeta(t.id)">Quitar</button></td></tr></tbody></table></div>
  </section>
  <section class="cfg-card" *ngIf="tab==='comisiones' && cfg">
    <p class="cfg-card__titulo">Comisiones</p>
    <p class="tat-nota">Es un cálculo de reporte: no crea movimientos contables ni de nómina. Se descuentan los pedidos anulados y las devoluciones. Si varios esquemas aplican a la misma persona, gana el más específico (vendedor y ruta, luego vendedor, luego ruta, luego todos).</p>
    <div class="tat-campo"><label for="cb">Se calcula sobre</label><select id="cb" [(ngModel)]="cfg.commissions.base"><option value="net">Venta neta (ventas menos devoluciones)</option><option value="collected">Lo recaudado</option></select></div>
    <div class="tat-tarjeta" *ngFor="let m of cfg.commissions.schemes; let i = index">
      <div class="tat-fila">
        <div class="tat-campo"><label [attr.for]="'cm1'+i">Nombre</label><input [id]="'cm1'+i" [(ngModel)]="m.name"></div>
        <div class="tat-campo"><label [attr.for]="'cm2'+i">Tipo</label><select [id]="'cm2'+i" [(ngModel)]="m.type"><option value="percent">Porcentaje fijo</option><option value="scale">Escala por cumplimiento de meta</option></select></div>
        <div class="tat-campo" *ngIf="m.type==='percent'"><label [attr.for]="'cm3'+i">Porcentaje</label><input [id]="'cm3'+i" type="number" min="0" max="100" [(ngModel)]="m.percent"></div>
        <div class="tat-campo" *ngIf="m.type==='scale'"><label [attr.for]="'cm4'+i">Período de la meta</label><select [id]="'cm4'+i" [(ngModel)]="m.period"><option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option></select></div>
      </div>
      <div class="tat-fila">
        <div class="tat-campo"><label [attr.for]="'cm5'+i">Vendedor (opcional)</label><select [id]="'cm5'+i" [(ngModel)]="m.sellerEmail"><option value="">Todos</option><option *ngFor="let u of gente" [value]="u.email">{{ u.name }}</option></select></div>
        <div class="tat-campo"><label [attr.for]="'cm6'+i">Ruta (opcional)</label><select [id]="'cm6'+i" [(ngModel)]="m.routeId"><option value="">Todas</option><option *ngFor="let r of rutas" [value]="r.id">{{ r.name }}</option></select></div>
        <div class="tat-campo" *ngIf="cfg.commissions.base==='net'"><label [attr.for]="'cm7'+i">Categoría (opcional)</label><input [id]="'cm7'+i" [(ngModel)]="m.category" placeholder="Ej.: Ramos"></div>
      </div>
      <div *ngIf="m.type==='scale'" class="tat-col">
        <p class="tat-nota">Tramos: desde qué % de cumplimiento de la meta se paga qué % de comisión.</p>
        <div class="tat-fila" *ngFor="let t of m.scale; let j = index">
          <div class="tat-campo"><label [attr.for]="'ct1'+i+'_'+j">Desde (% de la meta)</label><input [id]="'ct1'+i+'_'+j" type="number" min="0" [(ngModel)]="t.fromPct"></div>
          <div class="tat-campo"><label [attr.for]="'ct2'+i+'_'+j">Paga (% de comisión)</label><input [id]="'ct2'+i+'_'+j" type="number" min="0" max="100" [(ngModel)]="t.percent"></div>
          <button class="cfg-btn cfg-btn--sec" type="button" (click)="m.scale.splice(j,1)">Quitar tramo</button>
        </div>
        <button class="cfg-btn cfg-btn--sec" type="button" (click)="m.scale.push({fromPct: 0, percent: 0})">Agregar tramo</button>
      </div>
      <div class="tat-fila"><label class="tat-check"><input type="checkbox" [(ngModel)]="m.active"> Activo</label>
        <button class="cfg-btn cfg-btn--sec" type="button" (click)="cfg.commissions.schemes.splice(i,1)">Quitar esquema</button></div>
    </div>
    <div class="tat-fila"><button class="cfg-btn cfg-btn--sec" type="button" (click)="nuevoEsquema()">Agregar esquema</button>
      <button class="cfg-btn" type="button" (click)="guardarComisiones()">Guardar comisiones</button></div>
  </section>
</div>`,
})
export class ConfiguracionComponent implements OnInit {
  tabs = [{ id: 'legal', nombre: 'Aviso legal' }, { id: 'reglas', nombre: 'Reglas' }, { id: 'motivos', nombre: 'Motivos' }, { id: 'rutas', nombre: 'Rutas' }, { id: 'plan', nombre: 'Plan de visitas' }, { id: 'metas', nombre: 'Metas' }, { id: 'comisiones', nombre: 'Comisiones' }];
  tab = 'legal'; cfg: any = null; error = ''; legalOk = false; cop = cop;
  rutas: any[] = []; gente: any[] = []; bodegas: any[] = []; metas: any[] = [];
  dias = [{ n: 1, t: 'Lun' }, { n: 2, t: 'Mar' }, { n: 3, t: 'Mié' }, { n: 4, t: 'Jue' }, { n: 5, t: 'Vie' }, { n: 6, t: 'Sáb' }, { n: 7, t: 'Dom' }];
  rf: any = this.rutaVacia(); mf: any = { period: 'month', amount: null, startDate: hoyColombia(), sellerEmail: '', routeId: '' };
  rutaPlan: any = null; plan: any = null; import: any = null; previewDias: any[] = [];
  constructor(private tat: VentasTatService, private toastr: ToastrService) {}

  ngOnInit(): void {
    this.tat.getConfig().subscribe({
      next: (c) => { const com = c.commissions || { base: 'net', schemes: [] };
        this.cfg = { ...c, templates: c.templates || {}, alerts: c.alerts || {}, commissions: { ...com, schemes: (com.schemes || []).map((m: any) => this.esquemaListo(m)) } }; this.tab = c.legalAcceptance ? 'reglas' : 'legal'; this.cargarTodo(); },
      error: (e) => (this.error = mensajeDeError(e)),
    });
  }
  private cargarTodo(): void {
    this.tat.routes().subscribe((r) => (this.rutas = r.routes || []));
    this.tat.people().subscribe((r) => (this.gente = r.users || []), () => {});
    this.tat.warehouses().subscribe((r) => (this.bodegas = r.warehouses || []), () => {});
    this.tat.targets().subscribe((r) => (this.metas = r.targets || []), () => {});
  }
  aceptar(): void { this.tat.acceptLegal(true).subscribe({ next: () => { this.toastr.success('Aviso aceptado'); this.ngOnInit(); }, error: (e) => this.toastr.error(mensajeDeError(e)) }); }
  guardarReglas(): void {
    const { defaultMode, rules, alerts, templates } = this.cfg;
    this.tat.saveConfig({ defaultMode, rules, alerts: { enabled: alerts.enabled, bell: alerts.bell, staleDays: alerts.staleDays, belowGoalPct: alerts.belowGoalPct }, templates: { receiptText: templates.receiptText } }).subscribe({ next: () => this.toastr.success('Guardado'), error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  nuevoMotivo(type: string): void { this.cfg.reasons.push({ name: '', type, active: true, ...(type === 'return' ? { productTo: 'sellable', treatment: 'credit_note' } : {}) }); }
  esquemaListo(m: any): any { return { ...m, sellerEmail: m.sellerEmail || '', routeId: m.routeId || '', category: m.category || '', period: m.period || 'month', percent: m.percent ?? 0, active: m.active !== false, scale: m.scale?.length ? m.scale : [{ fromPct: 0, percent: 0 }] }; }
  nuevoEsquema(): void { this.cfg.commissions.schemes.push(this.esquemaListo({ name: '', type: 'percent' })); }
  modo(c: string): string { return nombreDe(MODO_RUTA, c); }
  periodo(c: string): string { return nombreDe(PERIODO_META, c); }
  frecuencia(c: string): string { return nombreDe(FRECUENCIA_PARADA, c); }
  nombreMeta(t: any): string {
    const u = this.gente.find((x) => x.email === t.sellerEmail); const r = this.rutas.find((x) => x.id === t.routeId);
    return [u ? u.name : t.sellerEmail, r ? r.name : ''].filter(Boolean).join(' · ') || 'Todos';
  }
  guardarComisiones(): void {
    const schemes = this.cfg.commissions.schemes.map((m: any) => {
      const o: any = { id: m.id, name: m.name, type: m.type, active: m.active !== false, sellerEmail: m.sellerEmail || '', routeId: m.routeId || '', category: this.cfg.commissions.base === 'net' ? (m.category || '') : '' };
      if (m.type === 'percent') o.percent = Number(m.percent); else { o.period = m.period; o.scale = (m.scale || []).map((t: any) => ({ fromPct: Number(t.fromPct), percent: Number(t.percent) })); }
      return o;
    });
    this.tat.saveConfig({ commissions: { base: this.cfg.commissions.base, schemes } }).subscribe({ next: (c) => { this.cfg.commissions = { ...c.commissions, schemes: (c.commissions.schemes || []).map((m: any) => this.esquemaListo(m)) }; this.toastr.success('Comisiones guardadas'); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  guardarMotivos(): void { this.tat.saveConfig({ reasons: this.cfg.reasons }).subscribe({ next: (c) => { this.cfg.reasons = c.reasons; this.toastr.success('Motivos guardados'); }, error: (e) => this.toastr.error(mensajeDeError(e)) }); }

  rutaVacia(): any { return { name: '', zonesTxt: '', mode: 'mixed', days: [1, 2, 3, 4, 5], sellerEmail: '', deliveryEmail: '', supervisorEmail: '', warehouseCode: '', sourceWarehouseCode: '', vehiclePlate: '' }; }
  nuevaRuta(): void { this.rf = this.rutaVacia(); }
  alternarDia(n: number): void { this.rf.days = this.rf.days.includes(n) ? this.rf.days.filter((x: number) => x !== n) : [...this.rf.days, n].sort(); }
  editar(r: any): void { this.rf = { ...this.rutaVacia(), ...r, sellerEmail: r.sellerEmail || '', deliveryEmail: r.deliveryEmail || '', supervisorEmail: r.supervisorEmail || '', warehouseCode: r.warehouseCode || '', sourceWarehouseCode: r.sourceWarehouseCode || '', vehiclePlate: r.vehiclePlate || '', zonesTxt: (r.zones || []).join(', '), days: [...(r.days || [])] }; }
  guardarRuta(): void {
    const b = { ...this.rf, zones: String(this.rf.zonesTxt || '').split(',').map((z: string) => z.trim()).filter(Boolean) };
    ['zonesTxt', 'id', 'company', 'storeCount', 'sellerName', 'deliveryName', 'supervisorName', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy'].forEach((k) => delete (b as any)[k]);
    const o = this.rf.id ? this.tat.updateRoute(this.rf.id, b) : this.tat.createRoute(b);
    o.subscribe({ next: () => { this.toastr.success('Ruta guardada'); this.nuevaRuta(); this.cargarTodo(); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  verPlan(r: any): void { this.tab = 'plan'; this.elegirRuta(r.id); }
  elegirRuta(id: string): void {
    this.rutaPlan = this.rutas.find((r) => r.id === id) || null; this.plan = null; this.import = null;
    if (!id) return;
    this.tat.plan(id).subscribe((p) => { this.plan = p; const n = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']; this.previewDias = Object.keys(p.preview).map((k) => ({ nombre: n[Number(k) - 1], count: p.preview[k].count })); });
  }
  quitarParada(id: string): void { this.tat.removeStop(id).subscribe({ next: () => this.elegirRuta(this.rutaPlan.id), error: (e) => this.toastr.error(mensajeDeError(e)) }); }
  plantilla(): void {
    const ws = XLSX.utils.aoa_to_sheet([['ruta', 'documento', 'celular', 'nombre', 'direccion', 'barrio', 'frecuencia', 'dias'], [this.rutaPlan?.name || 'Ruta Norte', '', '3001234567', 'Tienda La Esquina', 'Cra 10 # 20-30', 'Laureles', 'semanal', 'martes']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Plan'); XLSX.writeFile(wb, 'plantilla-plan-de-visitas.xlsx');
  }
  cargarExcel(ev: any): void {
    const f: File | undefined = ev?.target?.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const wb = XLSX.read(rd.result, { type: 'array' });
      const rows: any[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }).map((r: any) => ({ ...r, ruta: r.ruta || this.rutaPlan?.name }));
      this.tat.importStops(rows, true).subscribe({ next: (r) => (this.import = { ...r, dryRun: true, rows }), error: (e) => this.toastr.error(mensajeDeError(e)) });
    };
    rd.readAsArrayBuffer(f);
  }
  confirmarImport(): void {
    this.tat.importStops(this.import.rows, false).subscribe({ next: (r) => { this.import = { ...r, dryRun: false, rows: [] }; this.cargarTodo(); this.elegirRuta(this.rutaPlan?.id); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  crearMeta(): void {
    const b: any = { period: this.mf.period, amount: Number(this.mf.amount), startDate: this.mf.startDate };
    if (this.mf.sellerEmail) b.sellerEmail = this.mf.sellerEmail; if (this.mf.routeId) b.routeId = this.mf.routeId;
    this.tat.createTarget(b).subscribe({ next: () => { this.toastr.success('Meta creada'); this.cargarTodo(); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  borrarMeta(id: string): void { this.tat.deleteTarget(id).subscribe(() => this.cargarTodo()); }
}
