import { Component, Input, Output, EventEmitter, OnInit, OnDestroy } from '@angular/core';
import { Subscription, defer, Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';
import { DianInvoiceService } from './dian-invoice.service';
import { IntegrationsService } from '../../integrations/integrations.service';
import { FacturaDelComercio, MembresiaCambios, MembresiaPendiente, PAYMENT_METHODS, SiguienteCobro } from './invoice-composer.models';

type Panel = 'editar' | 'descartar' | 'yaFacturada' | 'programar';
const T = 'facturacionElectronica.membresias.';
const dia = (d: Date) => new Date(d.getTime() - 5 * 3600000).toISOString().slice(0, 10);

/**
 * «Membresías por enviar» (D-711, tickets 1726 y 1727): editar, enviar una o varias, elegir el día, descartar o marcar como ya facturada.
 * Solo la ve el Super Administrador; el servidor lo vuelve a exigir en cada llamada.
 */
@Component({selector: 'app-invoice-membresias', templateUrl: './invoice-membresias.component.html', styleUrls: ['./invoice-composer.component.scss', './invoice-membresias.component.scss']})
export class InvoiceMembresiasComponent implements OnInit, OnDestroy {
  @Input() companyId = '';
  @Input() disabled = false;
  /** Pide abrir la revisión existente de esa solicitud (con su confirmación y su huella). */
  @Output() opened = new EventEmitter<string>();
  items: MembresiaPendiente[] = [];
  automatico = false;
  loading = false;
  saving = false;
  error = '';
  message = '';
  buscar = '';
  mes = '';
  elegidas = new Set<string>();
  /** La cuenta abierta y qué se está haciendo con ella. */
  abierta = '';
  panel: Panel | '' = '';
  form = {valor: 0, desde: '', hasta: '', plan: '', formaPago: 'credito' as 'contado' | 'credito', medioPago: '47', vencimiento: '', descripcion: '', observaciones: ''};
  descarte: {motivo: string; tipo: SiguienteCobro['tipo']; fecha: string} = {motivo: '', tipo: 'seguir', fecha: ''};
  facturas: FacturaDelComercio[] | null = null;
  facturaId = '';
  fechaEnvio = '';
  readonly methods = PAYMENT_METHODS;
  readonly today = dia(new Date());
  readonly manana = dia(new Date(Date.now() + 86400000));
  private request?: Subscription;
  constructor(private invoices: DianInvoiceService, private integrations: IntegrationsService, private translate: TranslateService) {}

  get isSuperAdmin(): boolean {
    try { return JSON.parse(localStorage.getItem('user') || 'null')?.rol === 'Super Administrador'; } catch (_) { return false; }
  }
  ngOnInit(): void { this.load(); }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
  private sameCompany(): boolean { try { return !!this.companyId && this.integrations.getActiveCompanyId() === this.companyId; } catch (_) { return false; } }
  private t(clave: string, datos?: any): string { return this.translate.instant(T + clave, datos); }

  load(): void {
    if (!this.isSuperAdmin || this.loading || !this.sameCompany()) return;
    this.loading = true; this.error = '';
    this.request = defer(() => this.invoices.membresiasPendientes()).pipe(finalize(() => this.loading = false)).subscribe({
      next: data => {
        if (!this.sameCompany()) return;
        this.items = data.items; this.automatico = data.automatico === true;
        this.elegidas = new Set([...this.elegidas].filter(id => data.items.some(i => i.cuentaId === id)));
      },
      // Para quien no es de Julsmind el servidor responde 403: la sección simplemente no aparece.
      error: e => { this.items = []; if (e?.status !== 403) this.error = this.t('errorConsulta'); },
    });
  }

  get visibles(): MembresiaPendiente[] {
    const q = this.buscar.trim().toLowerCase();
    return this.items.filter(i => (!q || [i.comercio, i.nroPedido].some(x => String(x || '').toLowerCase().includes(q))) && (!this.mes || this.mesDe(i) === this.mes));
  }
  /** Mes que se factura: el del final del período. */
  mesDe(i: MembresiaPendiente): string { return String(i.periodoVentas.hasta || i.corte || '').slice(0, 7); }
  get meses(): string[] { return Array.from(new Set(this.items.map(i => this.mesDe(i)).filter(Boolean))).sort().reverse(); }
  nombreMes(m: string): string {
    const texto = new Intl.DateTimeFormat(this.translate.currentLang || 'es', {month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(m + '-15T00:00:00Z'));
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }
  methodLabel(code: string | null): string { return this.methods.find(m => m.code === code)?.label || ''; }

  // ── Elegir varias ─────────────────────────────────────────────
  alternar(i: MembresiaPendiente): void { if (!this.elegidas.delete(i.cuentaId)) this.elegidas.add(i.cuentaId); }
  get todas(): boolean { return this.visibles.length > 0 && this.visibles.every(i => this.elegidas.has(i.cuentaId)); }
  alternarTodas(): void { const quitar = this.todas; this.visibles.forEach(i => quitar ? this.elegidas.delete(i.cuentaId) : this.elegidas.add(i.cuentaId)); }
  get marcadas(): MembresiaPendiente[] { return this.visibles.filter(i => this.elegidas.has(i.cuentaId)); }
  get totalMarcado(): number { return this.marcadas.reduce((s, i) => s + i.montoCOP, 0); }

  async enviarElegidas(): Promise<void> {
    const lista = this.marcadas;
    if (!lista.length || this.saving) return;
    const r = await Swal.fire({
      icon: 'question', title: this.t('confirmarEnvio', {n: lista.length}),
      text: this.t('confirmarEnvioTexto', {valor: new Intl.NumberFormat('es-CO', {style: 'currency', currency: 'COP', maximumFractionDigits: 0}).format(this.totalMarcado)}),
      showCancelButton: true, confirmButtonText: this.t('enviarAhora'), cancelButtonText: this.translate.instant('comun.cancelar'), confirmButtonColor: '#5F3FE0', reverseButtons: true,
    });
    if (!r.isConfirmed) return;
    this.hacer(this.invoices.enviarMembresias(lista.map(i => i.cuentaId)), d => {
      const malas = d.resultados.filter(x => x.estado !== 'accepted');
      this.elegidas = new Set(malas.map(x => x.cuentaId));
      if (!malas.length) return this.t('enviadas', {n: d.enviadas});
      const nombre = (id: string) => lista.find(i => i.cuentaId === id)?.comercio || id;
      this.error = malas.map(x => `${nombre(x.cuentaId)}: ${x.mensaje}`).join(' · ');
      return d.enviadas ? this.t('enviadas', {n: d.enviadas}) : '';
    });
  }

  async cambiarAutomatico(): Promise<void> {
    const prender = !this.automatico;
    if (prender) {
      const r = await Swal.fire({icon: 'warning', title: this.t('automaticoTitulo'), text: this.t('automaticoTexto'), showCancelButton: true, confirmButtonText: this.t('automaticoPrender'), cancelButtonText: this.translate.instant('comun.cancelar'), confirmButtonColor: '#5F3FE0', reverseButtons: true});
      if (!r.isConfirmed) return;
    }
    this.hacer(this.invoices.automaticoMembresias(prender), d => { this.automatico = d.automatico; return this.t(d.automatico ? 'automaticoSi' : 'automaticoNo'); });
  }

  // ── Una cuenta ────────────────────────────────────────────────
  abrir(i: MembresiaPendiente, panel: Panel): void {
    this.message = ''; this.error = '';
    if (this.abierta === i.cuentaId && this.panel === panel) { this.cerrar(); return; }
    this.abierta = i.cuentaId; this.panel = panel;
    this.form = {
      valor: i.montoCOP, desde: i.periodoVentas.desde || '', hasta: i.periodoVentas.hasta || '', plan: i.plan || '',
      formaPago: i.formaPago || 'credito', medioPago: i.medioPago && i.medioPago !== '10' ? i.medioPago : '47',
      vencimiento: i.vencimiento || '', descripcion: i.descripcion || '', observaciones: i.observaciones || '',
    };
    this.descarte = {motivo: '', tipo: 'seguir', fecha: ''};
    this.fechaEnvio = i.programada || this.manana;
    if (panel === 'yaFacturada') {
      this.facturas = null; this.facturaId = '';
      this.invoices.facturasDeMembresia(i.cuentaId).subscribe({
        next: d => { this.facturas = d.facturas; this.facturaId = d.facturas.find(f => Math.abs(f.total - i.montoCOP) <= 1)?.id || ''; },
        error: e => { this.facturas = []; this.error = e?.error?.message || this.t('errorConsulta'); },
      });
    }
  }
  cerrar(): void { this.abierta = ''; this.panel = ''; }

  /** Elegir un mes pone el período completo de ese mes. */
  elegirMes(mes: string): void {
    if (!/^\d{4}-\d{2}$/.test(mes)) return;
    const [a, m] = mes.split('-').map(Number);
    this.form.desde = mes + '-01';
    this.form.hasta = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  }
  /** Solo aviso (no bloquea): la forma de pago elegida no cuadra con el estado de la cuenta. */
  aviso(i: MembresiaPendiente): string {
    const pagada = i.estadoCuenta === 'paid';
    if (this.form.formaPago === 'contado' && !pagada) return this.t('avisoContadoSinPago');
    if (this.form.formaPago === 'credito' && pagada) return this.t('avisoCreditoPagada');
    return '';
  }
  get formularioMal(): string {
    const f = this.form;
    if (!(Number.isInteger(Number(f.valor)) && Number(f.valor) >= 1000)) return this.t('valorMal');
    if (!f.desde || !f.hasta || f.hasta < f.desde) return this.t('periodoMal');
    if (f.plan.trim().length < 2) return this.t('planMal');
    if (f.formaPago === 'credito' && (!f.vencimiento || f.vencimiento < this.today)) return this.t('vencimientoNoPasado');
    if (f.descripcion.trim().length < 3) return this.t('descripcionCorta');
    return '';
  }
  guardar(i: MembresiaPendiente): void {
    if (this.saving || this.formularioMal) return;
    const f = this.form;
    const cambioPeriodo = f.desde !== i.periodoVentas.desde || f.hasta !== i.periodoVentas.hasta;
    const cambioPlan = f.plan.trim() !== (i.plan || '');
    const cambios: MembresiaCambios = {
      formaPago: f.formaPago, ...(f.formaPago === 'contado' ? {medioPago: f.medioPago} : {vencimiento: f.vencimiento}), observaciones: f.observaciones,
      ...(Number(f.valor) !== i.montoCOP ? {valor: Number(f.valor)} : {}), ...(cambioPeriodo ? {desde: f.desde, hasta: f.hasta} : {}), ...(cambioPlan ? {plan: f.plan.trim()} : {}),
      // Si solo cambió el período o el plan, el servidor vuelve a escribir el concepto con los datos nuevos.
      ...((cambioPeriodo || cambioPlan) && f.descripcion === i.descripcion ? {} : {descripcion: f.descripcion}),
    };
    this.hacer(this.invoices.editarMembresia(i.cuentaId, cambios), () => this.t('guardado'));
  }
  descartar(i: MembresiaPendiente): void {
    const d = this.descarte;
    if (this.saving || d.motivo.trim().length < 5 || (d.tipo === 'desde' && d.fecha < this.manana)) return;
    this.hacer(this.invoices.descartarMembresia(i.cuentaId, d.motivo.trim(), {tipo: d.tipo, ...(d.tipo === 'desde' ? {fecha: d.fecha} : {})}),
      r => r.proximoCobro ? this.t('descartadaSigue', {comercio: i.comercio, fecha: r.proximoCobro.split('-').reverse().join('/')}) : this.t('descartada', {comercio: i.comercio}));
  }
  yaFacturada(i: MembresiaPendiente): void {
    if (!this.facturaId || this.saving) return;
    this.hacer(this.invoices.membresiaYaFacturada(i.cuentaId, this.facturaId), r => this.t(r.cerrada ? 'enlazadaPagada' : 'enlazada', {factura: r.factura, comercio: i.comercio}));
  }
  programar(i: MembresiaPendiente, fecha: string | null): void {
    if (this.saving || (fecha !== null && fecha < this.manana)) return;
    this.hacer(this.invoices.programarMembresia(i.cuentaId, fecha), r => r.programada ? this.t('programadaListo', {fecha: r.programada.split('-').reverse().join('/')}) : this.t('programadaQuitada'));
  }
  send(i: MembresiaPendiente): void { if (!this.disabled && i.requestId && !this.saving) this.opened.emit(i.requestId); }

  /** Una acción a la vez: al terminar cierra el panel, dice qué pasó y vuelve a pedir la lista. */
  private hacer<R>(accion: Observable<R>, listo: (r: R) => string): void {
    this.saving = true; this.error = ''; this.message = '';
    this.request = accion.pipe(finalize(() => this.saving = false)).subscribe({
      next: r => { this.message = listo(r); const error = this.error; this.cerrar(); this.load(); this.error = error; },
      error: e => this.error = e?.error?.message || this.t('errorGuardar'),
    });
  }
}
