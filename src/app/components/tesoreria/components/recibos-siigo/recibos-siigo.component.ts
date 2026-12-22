import { Component, OnInit } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ToastrService } from 'ngx-toastr';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';

import { TreasuryService } from '../../../../shared/services/treasury/treasury.service';
import { SiigoLoteFila, SiigoRecibosConfig } from '../../../../shared/services/treasury/treasury.models';

/**
 * Ticket 1458 (D-664 propuesta): recibos de caja de Siigo. Solo el Administrador. Configura el modo (apagado por omisión),
 * empareja las formas de pago con las de Siigo y las cuentas del ajuste, y permite SIMULAR el lote y enviarlo con una
 * confirmación. Nada sale a Siigo sin que una persona lo confirme aquí; el servidor lo vuelve a exigir.
 */
@Component({
  selector: 'app-recibos-siigo',
  templateUrl: './recibos-siigo.component.html',
  styleUrls: ['./recibos-siigo.component.scss'],
})
export class RecibosSiigoComponent implements OnInit {
  cargando = true;
  guardando = false;
  errorCarga = false;
  trabajando = false;

  modo: SiigoRecibosConfig['modo'] = 'apagado';
  desdeFecha = '';
  tipoDocumentoId: number | null = null;
  centroCostoId: number | null = null;
  filas: Array<{ forma: string; paymentTypeId: number | null; noEnviar: boolean }> = [];
  cuentaGasto = '';
  cuentaIngreso = '';

  resumen: { [estado: string]: number } = {};
  simulacion: { candidatos: number; saldrian: number; filas: SiigoLoteFila[]; quedan?: number } | null = null;

  constructor(public activeModal: NgbActiveModal, private treasury: TreasuryService, private toastr: ToastrService, private translate: TranslateService) {}

  ngOnInit(): void {
    this.treasury.getSiigoRecibosConfig().subscribe({
      next: (r) => {
        const c = r.config;
        this.modo = c.modo;
        this.desdeFecha = c.desdeFecha || '';
        this.tipoDocumentoId = c.tipoDocumentoId;
        this.centroCostoId = c.centroCostoId;
        this.filas = Object.entries(c.formasPago || {}).map(([forma, v]) => ({ forma, paymentTypeId: v.paymentTypeId, noEnviar: v.noEnviar }));
        if (!this.filas.length) this.agregarForma();
        this.cuentaGasto = c.ajuste?.cuentaGasto || '';
        this.cuentaIngreso = c.ajuste?.cuentaIngreso || '';
        this.cargando = false;
        this.cargarResumen();
      },
      error: () => { this.cargando = false; this.errorCarga = true; },
    });
  }

  private cargarResumen(): void {
    this.treasury.getSiigoRecibosResumen().subscribe({ next: (r) => (this.resumen = r.porEstado || {}), error: () => undefined });
  }

  agregarForma(): void { this.filas = [...this.filas, { forma: '', paymentTypeId: null, noEnviar: false }]; }
  quitarForma(i: number): void { this.filas = this.filas.filter((_, k) => k !== i); }
  trackPorIndice(i: number): number { return i; }

  private cuentaOk(c: string): boolean { const t = (c || '').trim(); return t === '' || /^\d{4,12}$/.test(t); }

  get valido(): boolean {
    return this.cuentaOk(this.cuentaGasto) && this.cuentaOk(this.cuentaIngreso)
      && this.filas.every((f) => !f.forma.trim() || f.noEnviar || Number(f.paymentTypeId) > 0)
      && (this.modo === 'apagado' || Number(this.tipoDocumentoId) > 0);
  }

  guardar(): void {
    if (!this.valido || this.guardando) return;
    this.guardando = true;
    const formasPago: SiigoRecibosConfig['formasPago'] = {};
    this.filas.filter((f) => f.forma.trim()).forEach((f) => (formasPago[f.forma.trim()] = { paymentTypeId: f.paymentTypeId ? Number(f.paymentTypeId) : null, noEnviar: f.noEnviar }));
    this.treasury.saveSiigoRecibosConfig({
      modo: this.modo,
      desdeFecha: this.desdeFecha || '',
      tipoDocumentoId: this.tipoDocumentoId ? Number(this.tipoDocumentoId) : null,
      centroCostoId: this.centroCostoId ? Number(this.centroCostoId) : null,
      formasPago,
      ajuste: { cuentaGasto: this.cuentaGasto.trim(), cuentaIngreso: this.cuentaIngreso.trim() },
    }).subscribe({
      next: (r) => {
        this.guardando = false;
        this.toastr.success(this.translate.instant('tesoreria.recibosSiigo.guardado'));
        // Si Siigo no respondió, se guardó igual y se le dice a la persona.
        if (r?.validacion && !r.validacion.verificada && r.validacion.mensaje) this.toastr.warning(r.validacion.mensaje);
        this.cargarResumen();
      },
      error: (err) => { this.guardando = false; this.toastr.error(err?.error?.message || this.translate.instant('tesoreria.recibosSiigo.noSePudoGuardar')); },
    });
  }

  simular(): void {
    this.trabajando = true;
    this.treasury.siigoRecibosLote({ simular: true }).subscribe({
      next: (r) => {
        this.trabajando = false;
        this.simulacion = { candidatos: r.candidatos, saldrian: r.saldrian || 0, filas: r.resultados, quedan: r.quedan };
      },
      error: (err) => { this.trabajando = false; this.toastr.error(err?.error?.message || this.translate.instant('tesoreria.recibosSiigo.noSePudoSimular')); },
    });
  }

  enviar(): void {
    const ids = (this.simulacion?.filas || []).filter((f) => f.saldria).map((f) => f.paymentId);
    if (!ids.length) return;
    Swal.fire({
      icon: 'question',
      title: this.translate.instant('tesoreria.recibosSiigo.confirmarTitulo'),
      text: this.translate.instant('tesoreria.recibosSiigo.confirmarTexto', { n: ids.length }),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('tesoreria.recibosSiigo.enviarAhora'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#5F3FE0',
      cancelButtonColor: '#8f8bab',
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.trabajando = true;
      this.treasury.siigoRecibosLote({ simular: false, confirmar: true, ids }).subscribe({
        next: (r) => {
          this.trabajando = false;
          this.simulacion = null;
          this.cargarResumen();
          Swal.fire({ icon: (r.enviados || 0) === r.procesados ? 'success' : 'warning', title: this.translate.instant('tesoreria.recibosSiigo.resultado', { ok: r.enviados || 0, total: r.procesados }), confirmButtonColor: '#5F3FE0' });
        },
        error: (err) => { this.trabajando = false; this.toastr.error(err?.error?.message || this.translate.instant('tesoreria.recibosSiigo.noSePudoEnviar')); },
      });
    });
  }

  estados(): string[] { return Object.keys(this.resumen).filter((k) => this.resumen[k] > 0); }
}
