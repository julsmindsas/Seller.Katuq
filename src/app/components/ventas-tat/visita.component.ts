import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import Swal from 'sweetalert2';
import { ToastrService } from 'ngx-toastr';
import { VentasTatService, ubicacionAhora, llaveNueva, cop } from '../../shared/services/ventas-tat/ventas-tat.service';
import { MEDIOS_PAGO, mensajeDeError } from './tat-util';
import { AlmacenServidorService } from '../../shared/services/almacen-servidor.service';
import { VentasTatOfflineService } from '../../shared/services/ventas-tat/ventas-tat-offline.service';

/** Visita a una tienda (ticket 1563): vender, no venta con motivo, cobrar cartera, devoluciones, comprobante y salir. */
@Component({
  selector: 'app-tat-visita',
  styleUrls: ['./ventas-tat.scss'],
  template: `
<div class="cfg-pagina" *ngIf="v">
  <header class="cfg-cabeza">
    <div class="cfg-cabeza__textos">
      <span class="cfg-eyebrow">Visita</span>
      <h1 class="cfg-titulo">{{ v.store.name }}</h1>
      <p class="cfg-sub">{{ v.store.address }} {{ v.store.barrio }}</p>
    </div>
    <div class="cfg-acciones"><a class="cfg-btn cfg-btn--sec" routerLink="/ventas/ruta-tat">Mi ruta</a></div>
  </header>

  <div class="cfg-aviso cfg-aviso--warn" *ngIf="v.visit.arrival?.outOfRadius">Llegaste a {{ v.visit.arrival.distanceM }} m de la tienda (más de lo permitido). Queda anotado para el supervisor.</div>
  <div class="cfg-aviso cfg-aviso--warn" *ngIf="v.visit.arrival?.noLocation">No se tomó tu ubicación al llegar. Queda anotado.</div>
  <div class="cfg-aviso cfg-aviso--warn" *ngIf="!v.store.hasGps">Esta tienda no tiene ubicación guardada. <button class="cfg-btn cfg-btn--sec" type="button" (click)="guardarUbicacion()">Guardar ubicación de la tienda aquí</button></div>
  <div class="cfg-aviso cfg-aviso--error" *ngIf="error">{{ error }}</div>
  <div class="cfg-aviso cfg-aviso--warn" *ngIf="sinSenal || v.offlineData">Sin señal: lo que hagas aquí queda guardado en el teléfono y se envía solo al volver la conexión. La deuda de la tienda se ve al tener señal.</div>

  <div class="cfg-stats">
    <div class="cfg-stat"><span class="cfg-stat__label">Debe</span><span class="cfg-stat__valor">{{ cop(v.cartera.total) }}</span></div>
    <div class="cfg-stat"><span class="cfg-stat__label">Vencido</span><span class="cfg-stat__valor" [class.tat-texto-mal]="v.cartera.overdue>0">{{ cop(v.cartera.overdue) }}</span></div>
    <div class="cfg-stat" *ngIf="v.credit.limit"><span class="cfg-stat__label">Cupo disponible</span><span class="cfg-stat__valor">{{ cop(v.credit.available) }}</span></div>
    <div class="cfg-stat" *ngIf="v.lastPurchase"><span class="cfg-stat__label">Última compra</span><span class="cfg-stat__valor">{{ cop(v.lastPurchase.total) }}</span></div>
  </div>

  <section class="cfg-card">
    <p class="cfg-card__titulo">Qué hacer</p>
    <div class="tat-col">
      <div class="tat-campo" *ngIf="modoMixto"><label for="mod">Tipo de venta</label>
        <select id="mod" [(ngModel)]="modo"><option value="presale">Preventa (se entrega después)</option><option value="van_sale">Autoventa (sale del vehículo)</option></select></div>
      <button class="cfg-btn tat-btn-grande" type="button" (click)="vender()" [disabled]="v.visit.status!=='in_progress'">Tomar pedido</button>
      <button class="cfg-btn cfg-btn--sec tat-btn-grande" type="button" (click)="abrir='cobro'" [disabled]="v.visit.status!=='in_progress'">Cobrar cartera</button>
      <button class="cfg-btn cfg-btn--sec tat-btn-grande" type="button" (click)="abrirDevolucion()" [disabled]="v.visit.status!=='in_progress'">Devolución o cambio</button>
      <button class="cfg-btn cfg-btn--sec tat-btn-grande" type="button" (click)="abrir='nosale'" [disabled]="v.visit.status!=='in_progress'">No hubo venta</button>
      <button class="cfg-btn cfg-btn--sec tat-btn-grande" type="button" (click)="comprobante()">Comprobante para la tienda</button>
    </div>
  </section>

  <section class="cfg-card" *ngIf="v.visit.orderIds?.length || v.visit.collections?.length || v.visit.noSale">
    <p class="cfg-card__titulo">En esta visita</p>
    <ul class="tat-lista">
      <li class="tat-cuadro" *ngIf="v.visit.orderIds?.length">Pedidos tomados: {{ v.visit.orderIds.length }}</li>
      <li class="tat-cuadro" *ngFor="let c of v.visit.collections">Cobro {{ c.method }}: {{ cop(c.applied || c.amount) }} <span class="cfg-pill cfg-pill--ok" *ngIf="c.status==='done'">listo</span></li>
      <li class="tat-cuadro" *ngIf="v.visit.noSale">Sin venta: {{ v.visit.noSale.reasonName }}</li>
      <li class="tat-cuadro" *ngFor="let r of v.visit.returnRefs">{{ r.treatment==='exchange' ? 'Cambio' : 'Devolución' }}: {{ r.reasonName }} {{ r.value ? cop(r.value) : '' }}</li>
    </ul>
  </section>

  <section class="cfg-card" *ngIf="v.visit.status==='in_progress'">
    <p class="cfg-card__titulo">Salir de la tienda</p>
    <div class="tat-campo" *ngIf="reglas?.photoRequired"><label for="fo">Foto de la fachada (obligatoria en esta ruta)</label>
      <input id="fo" type="file" accept="image/*" capture="environment" (change)="foto($event)"></div>
    <button class="cfg-btn tat-btn-grande" type="button" (click)="salir()" [disabled]="ocupado">Salí de la tienda</button>
  </section>
  <div class="cfg-aviso cfg-aviso--ok" *ngIf="v.visit.status!=='in_progress'">Visita cerrada · {{ v.visit.status==='effective' ? 'con venta' : 'sin venta' }}.</div>
</div>

<div class="tat-dialogo" *ngIf="abrir" (click)="abrir=''">
  <div class="tat-dialogo__caja" (click)="$event.stopPropagation()" role="dialog">
    <ng-container [ngSwitch]="abrir">
      <ng-container *ngSwitchCase="'nosale'">
        <p class="cfg-card__titulo">¿Por qué no hubo venta?</p>
        <div class="tat-campo"><label for="m1">Motivo</label><select id="m1" [(ngModel)]="motivo"><option *ngFor="let r of motivosNoVenta" [value]="r.id">{{ r.name }}</option></select></div>
        <div class="tat-campo"><label for="m2">Nota {{ motivoPideNota() ? '(obligatoria)' : '(opcional)' }}</label><textarea id="m2" rows="2" [(ngModel)]="nota"></textarea></div>
        <button class="cfg-btn" type="button" (click)="guardarNoVenta()" [disabled]="ocupado">Guardar</button>
      </ng-container>
      <ng-container *ngSwitchCase="'cobro'">
        <p class="cfg-card__titulo">Cobrar cartera</p>
        <p class="tat-nota">Debe {{ cop(v.cartera.total) }}. El abono pasa por Tesorería como siempre.</p>
        <div class="tat-campo"><label for="c1">Medio de pago</label><select id="c1" [(ngModel)]="medio"><option *ngFor="let m of medios" [value]="m">{{ m }}</option></select></div>
        <div class="tat-campo"><label for="c2">Valor recibido</label><input id="c2" type="number" inputmode="numeric" min="1" [(ngModel)]="valor"></div>
        <div class="tat-fila"><button class="cfg-btn" type="button" (click)="cobrar()" [disabled]="ocupado">Registrar cobro</button>
          <button class="cfg-btn cfg-btn--sec" type="button" (click)="sinPago()" [disabled]="ocupado">La tienda no pagó</button></div>
      </ng-container>
      <ng-container *ngSwitchCase="'devolucion'">
        <p class="cfg-card__titulo">Devolución o cambio</p>
        <div class="tat-campo"><label for="d2">Motivo</label><select id="d2" [(ngModel)]="devMotivo"><option *ngFor="let r of motivosDev" [value]="r.id">{{ r.name }}{{ r.treatment==='exchange' ? ' (cambio 1 a 1)' : '' }}</option></select></div>
        <div class="tat-campo" *ngIf="opciones.length"><label for="d1">Pedido entregado</label>
          <select id="d1" [(ngModel)]="devPedido" (ngModelChange)="devProducto=''"><option value="">Escoge el pedido…</option><option *ngFor="let o of opciones" [value]="o.orderId">{{ o.nroPedido }}</option></select></div>
        <div class="tat-campo" *ngIf="devPedido"><label for="d3">Producto del pedido</label>
          <select id="d3" [(ngModel)]="devProducto"><option value="">Escoge el producto…</option>
            <option *ngFor="let l of lineasDelPedido()" [value]="l.productoId" [disabled]="!l.available">{{ l.nombre }} · quedan {{ l.available }} de {{ l.ordered }}</option></select></div>
        <div class="tat-campo" *ngIf="esCambio() && !devPedido"><label for="d5">O busca el producto en el catálogo</label>
          <input id="d5" type="search" placeholder="Nombre del producto" [(ngModel)]="devBusca" (input)="buscarCatalogo()">
          <ul class="tat-lista"><li *ngFor="let c of catalogo"><button class="cfg-btn cfg-btn--sec" type="button" (click)="escogerCatalogo(c)">{{ c.crearProducto?.titulo }} <span class="tat-nota">{{ c.identificacion?.referencia }}</span></button></li></ul></div>
        <p class="tat-nota" *ngIf="devProducto">Producto escogido: <strong>{{ nombreEscogido() }}</strong></p>
        <div class="tat-campo"><label for="d4">Cantidad</label><input id="d4" type="number" min="1" [(ngModel)]="devCantidad"></div>
        <button class="cfg-btn" type="button" (click)="devolver()" [disabled]="ocupado || !devProducto || !devMotivo">Registrar</button>
      </ng-container>
    </ng-container>
    <button class="cfg-btn cfg-btn--sec" type="button" (click)="abrir=''">Cerrar</button>
  </div>
</div>`,
})
export class VisitaComponent implements OnInit {
  id = ''; v: any = null; error = ''; ocupado = false; abrir = '';
  config: any = null; reglas: any = null; modoMixto = false; modo: 'presale' | 'van_sale' = 'presale';
  motivosNoVenta: any[] = []; motivosDev: any[] = []; motivo = ''; nota = '';
  medios = MEDIOS_PAGO; medio = 'Efectivo'; valor: number | null = null;
  pedidosVisita: string[] = []; devPedido = ''; devMotivo = ''; devProducto = ''; devCantidad = 1;
  opciones: any[] = []; devBusca = ''; catalogo: any[] = []; devNombreCatalogo = ''; private tBusca: any;
  fotoPath = '';
  cop = cop;
  constructor(private ruta: ActivatedRoute, private router: Router, private tat: VentasTatService, private toastr: ToastrService, private almacen: AlmacenServidorService, private off: VentasTatOfflineService) {}
  sinSenal = false;

  ngOnInit(): void { this.id = this.ruta.snapshot.paramMap.get('id') || ''; this.cargar(); }

  private pintar(r: any): void {
    this.v = r; this.pedidosVisita = r.visit.orderIds || []; this.devPedido = this.pedidosVisita[0] || '';
    // Tickets 1558 y 1564: el modo de venta y las reglas son los de la ruta de esta visita; los de la
    // empresa solo se usan si el servidor aún no los manda (visita guardada antes en el teléfono).
    const aplicar = (c: any) => { this.config = c; this.reglas = r.route?.rules || c.rules;
      this.motivosNoVenta = (c.reasons || []).filter((x: any) => x.type === 'no_sale' && x.active !== false);
      this.motivosDev = (c.reasons || []).filter((x: any) => x.type === 'return' && x.active !== false);
      this.motivo = this.motivo || this.motivosNoVenta[0]?.id || ''; this.devMotivo = this.devMotivo || this.motivosDev[0]?.id || '';
      const modoRuta = r.route?.mode || c.defaultMode;
      this.modoMixto = modoRuta === 'mixed';
      if (!this.modoMixto) this.modo = modoRuta === 'van_sale' ? 'van_sale' : 'presale'; };
    this.tat.getConfig().subscribe((c) => { this.off.guardar('config', c); aplicar(c); }, () => { const c = this.off.leerGuardado('config'); if (c) aplicar(c); });
  }
  cargar(): void {
    if (this.off.esLocal(this.id) && this.off.idReal(this.id) === this.id) {
      const g = this.off.leerGuardado(`visita:${this.id}`);
      if (g) { this.sinSenal = true; this.pintar(g); } else this.error = 'Esta visita no está guardada en el teléfono.';
      return;
    }
    this.id = this.off.idReal(this.id);
    this.tat.visit(this.id).subscribe({
      next: (r) => { this.sinSenal = false; this.off.guardar(`visita:${this.id}`, r); this.pintar(r); },
      error: (e) => {
        if (this.off.sinSenal(e)) { const g = this.off.leerGuardado(`visita:${this.id}`); if (g) { this.sinSenal = true; this.pintar(g); return; } }
        this.error = mensajeDeError(e);
      },
    });
  }
  /** Sin señal: la operación queda en la cola del teléfono y la visita guardada se actualiza para seguir trabajando. */
  private enCola(tipo: any, etiqueta: string, body: any, mutar: (snap: any) => void): void {
    this.off.encolar(tipo, `${etiqueta} · ${this.v?.store?.name || 'tienda'}`, this.id, body);
    const snap = this.off.leerGuardado(`visita:${this.id}`) || this.v;
    mutar(snap);
    this.off.guardar(`visita:${this.id}`, snap); this.sinSenal = true; this.pintar(snap);
    this.toastr.warning('Sin señal: quedó guardado y se envía al volver la conexión.');
  }
  motivoPideNota(): boolean { return !!this.motivosNoVenta.find((r) => r.id === this.motivo)?.requiresNote; }

  /** Deja el contexto de la visita para que la Venta asistida mande `routeSale` al crear el pedido (lo valida el servidor). */
  vender(): void {
    this.tat.myDay().subscribe((d) => {
      const veh = d?.route?.warehouseCode || '';
      if (this.modo === 'van_sale' && !veh) { Swal.fire('Sin vehículo', 'Esta ruta no tiene bodega de vehículo: usa preventa.', 'info'); return; }
      sessionStorage.setItem('routeSaleCtx', JSON.stringify({ visitId: this.id, mode: this.modo, vehicleCode: veh, documento: this.v.store.document }));
      this.router.navigate(['/ventas/venta-asistida'], { queryParams: { documento: this.v.store.document } });
    });
  }
  async guardarUbicacion(): Promise<void> {
    const loc = await ubicacionAhora();
    if (loc.lat === undefined) { this.toastr.warning('No se pudo tomar tu ubicación. Activa el permiso de ubicación.'); return; }
    this.tat.fixLocation(this.v.store.clientId, loc.lat as number, loc.lng as number).subscribe({ next: () => { this.toastr.success('Ubicación guardada'); this.cargar(); }, error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  guardarNoVenta(): void {
    this.ocupado = true;
    const nombre = this.motivosNoVenta.find((r) => r.id === this.motivo)?.name || '';
    this.tat.noSale(this.id, this.motivo, this.nota).subscribe({
      next: () => { this.ocupado = false; this.abrir = ''; this.nota = ''; this.cargar(); },
      error: (e) => {
        this.ocupado = false;
        if (this.off.sinSenal(e)) { this.abrir = ''; this.enCola('noSale', 'Sin venta', { reasonId: this.motivo, note: this.nota }, (sn) => (sn.visit.noSale = { reasonName: nombre })); this.nota = ''; return; }
        this.toastr.error(mensajeDeError(e));
      },
    });
  }
  cobrar(): void {
    this.ocupado = true;
    const body = { method: this.medio, amount: Number(this.valor), operationKey: this.llave('cobro') };
    this.tat.collect(this.id, body).subscribe({
      next: () => { this.ocupado = false; this.abrir = ''; this.valor = null; this.llaves = {}; this.toastr.success('Cobro registrado'); this.cargar(); },
      error: (e) => {
        this.ocupado = false;
        if (this.off.sinSenal(e)) { this.abrir = ''; this.valor = null; this.llaves = {}; this.enCola('collect', `Cobro ${body.method} $${body.amount}`, body, (sn) => sn.visit.collections.push({ method: body.method, amount: body.amount, status: 'queued' })); return; }
        this.toastr.error(mensajeDeError(e));
      },
    });
  }
  sinPago(): void { this.tat.noPayment(this.id).subscribe({ next: () => { this.abrir = ''; this.cargar(); }, error: (e) => this.toastr.error(mensajeDeError(e)) }); }
  abrirDevolucion(): void {
    this.abrir = 'devolucion'; this.devPedido = ''; this.devProducto = ''; this.devCantidad = 1; this.devBusca = ''; this.catalogo = [];
    this.tat.returnOptions(this.id).subscribe({ next: (r) => (this.opciones = r.orders || []), error: (e) => this.toastr.error(mensajeDeError(e)) });
  }
  lineasDelPedido(): any[] { return (this.opciones.find((o) => o.orderId === this.devPedido) || { lines: [] }).lines; }
  esCambio(): boolean { return this.motivosDev.find((r) => r.id === this.devMotivo)?.treatment === 'exchange'; }
  nombreEscogido(): string { return this.lineasDelPedido().find((l) => l.productoId === this.devProducto)?.nombre || this.devNombreCatalogo || this.devProducto; }
  buscarCatalogo(): void {
    clearTimeout(this.tBusca);
    this.tBusca = setTimeout(() => {
      if (this.devBusca.trim().length < 2) { this.catalogo = []; return; }
      this.tat.searchCatalog(this.devBusca.trim()).subscribe((r) => (this.catalogo = r.products || []), () => (this.catalogo = []));
    }, 300);
  }
  escogerCatalogo(c: any): void { this.devProducto = c.cd; this.devNombreCatalogo = c.crearProducto?.titulo || c.cd; this.catalogo = []; this.devBusca = ''; }
  devolver(): void {
    this.ocupado = true;
    const lines = [{ productoId: this.devProducto, qty: Number(this.devCantidad) }];
    this.tat.registerReturn(this.id, { reasonId: this.devMotivo, ...(this.devPedido ? { orderId: this.devPedido } : {}), lines, operationKey: this.llave('dev') }).subscribe({
      next: (r) => { this.ocupado = false; this.abrir = ''; this.llaves = {};
        this.toastr.success(r?.return?.creditNote?.requiresCreditNote ? 'Devolución registrada. Requiere nota crédito en su sistema de facturación.' : 'Devolución registrada'); this.cargar(); },
      error: (e) => { this.ocupado = false; this.toastr.error(mensajeDeError(e)); },
    });
  }
  comprobante(): void {
    this.tat.receipt(this.id).subscribe({
      next: (r) => Swal.fire({ title: 'Comprobante', html: `<pre style="text-align:left;white-space:pre-wrap;font-size:13px">${(r.text || '').replace(/</g, '&lt;')}</pre>`, showCancelButton: true, confirmButtonText: r.whatsappUrl ? 'Enviar por WhatsApp' : 'Cerrar', cancelButtonText: 'Cerrar', showConfirmButton: !!r.whatsappUrl })
        .then((x) => { if (x.isConfirmed && r.whatsappUrl) window.open(r.whatsappUrl, '_blank', 'noopener'); }),
      error: (e) => this.toastr.error(mensajeDeError(e)),
    });
  }
  foto(ev: any): void {
    const f: File | undefined = ev?.target?.files?.[0];
    if (!f) return;
    this.ocupado = true;
    // La foto va al almacén por el servidor (carpeta VentasTAT); a la visita solo viaja la ruta que devuelve.
    Promise.resolve(this.almacen.upload(`VentasTAT/${this.id}/${Date.now()}_${f.name.replace(/[^A-Za-z0-9._-]/g, '_')}`, f))
      .then((r: any) => { this.fotoPath = r.path; this.ocupado = false; this.toastr.success('Foto lista'); })
      .catch(() => { this.ocupado = false; this.fotoPath = ''; this.toastr.error('No se pudo subir la foto. Intenta de nuevo.'); });
  }
  async salir(): Promise<void> {
    this.ocupado = true;
    const loc = await ubicacionAhora();
    const body = { ...loc, ...(this.fotoPath ? { photoPath: this.fotoPath } : {}) };
    this.tat.closeVisit(this.id, body).subscribe({
      next: () => { this.ocupado = false; this.limpiarContexto(); this.router.navigate(['/ventas/ruta-tat']); },
      error: (e) => {
        this.ocupado = false;
        if (this.off.sinSenal(e)) {
          this.off.encolar('closeVisit', `Salida · ${this.v?.store?.name || 'tienda'}`, this.id, body);
          const dia: any = this.off.leerGuardado('dia');
          const st = dia && (dia.stops || []).find((x: any) => x.visitId === this.id);
          if (st) st.status = this.v.visit.noSale ? 'not_effective' : 'effective';
          if (dia) { dia.activeVisit = null; this.off.guardar('dia', dia); }
          this.limpiarContexto();
          this.toastr.warning('Sin señal: la salida se enviará al volver la conexión.');
          this.router.navigate(['/ventas/ruta-tat']);
          return;
        }
        this.toastr.error(mensajeDeError(e));
      },
    });
  }
  /** Al salir de la tienda se devuelve la bodega que el vendedor tenía antes de la autoventa. */
  private limpiarContexto(): void {
    sessionStorage.removeItem('routeSaleCtx');
    const prev = sessionStorage.getItem('routeSalePrevWarehouse');
    if (prev !== null) { if (prev) localStorage.setItem('warehouse', prev); else localStorage.removeItem('warehouse'); sessionStorage.removeItem('routeSalePrevWarehouse'); }
  }
  private llaves: Record<string, string> = {};
  /** La misma llave mientras no se confirme: si se repite el toque, el servidor no cobra dos veces. */
  private llave(k: string): string { return (this.llaves[k] = this.llaves[k] || llaveNueva(k)); }
}
