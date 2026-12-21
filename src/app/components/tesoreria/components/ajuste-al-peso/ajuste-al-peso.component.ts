import { Component, OnInit } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ToastrService } from 'ngx-toastr';
import { TranslateService } from '@ngx-translate/core';

import { TreasuryService } from '../../../../shared/services/treasury/treasury.service';
import { AjusteAlPesoCuentasVista, AjusteAlPesoReporte } from '../../../../shared/services/treasury/treasury.models';

/**
 * Ticket 1452 (bandera `ajusteAlPeso`, D-663 propuesta). Ajuste al peso para el Administrador: activar o apagar la
 * función y fijar, por separado para cuando el cliente paga de menos (faltante) y de más (sobrante), cuánto se
 * perdona en pesos y en porcentaje del total del pedido (aplica el menor). El servidor valida, aplica el techo de
 * seguridad y deja constancia del cambio; esta pantalla solo lo envía.
 */
@Component({
  selector: 'app-ajuste-al-peso',
  templateUrl: './ajuste-al-peso.component.html',
  styleUrls: ['./ajuste-al-peso.component.scss'],
})
export class AjusteAlPesoComponent implements OnInit {
  cargando = true;
  guardando = false;
  errorCarga = false;

  activo = false;
  faltantePesos: number | null = null;
  faltantePorcentaje: number | null = null;
  sobrantePesos: number | null = null;
  sobrantePorcentaje: number | null = null;
  techoPesos = 50000;
  techoPorcentaje = 5;

  // Cuentas contables (1452, 1.8): sin valor por defecto; la recomendada solo se sugiere.
  cuentaFaltante = '';
  cuentaSobrante = '';
  recomendadas: AjusteAlPesoCuentasVista['recomendadas'];

  // Informe mensual (1452, 1.9)
  mes = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 7);
  reporte: AjusteAlPesoReporte | null = null;
  cargandoReporte = false;
  errorReporte = '';

  constructor(
    public activeModal: NgbActiveModal,
    private treasury: TreasuryService,
    private toastr: ToastrService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.treasury.getAjusteAlPesoConfig().subscribe({
      next: (c) => {
        if (!c.habilitada) {
          this.errorCarga = true;
          this.cargando = false;
          return;
        }
        this.activo = c.activo === true;
        this.faltantePesos = c.faltante?.maxPesos ?? null;
        this.faltantePorcentaje = c.faltante?.maxPorcentaje ?? null;
        this.sobrantePesos = c.sobrante?.maxPesos ?? null;
        this.sobrantePorcentaje = c.sobrante?.maxPorcentaje ?? null;
        this.techoPesos = c.techoPesos ?? this.techoPesos;
        this.techoPorcentaje = c.techoPorcentaje ?? this.techoPorcentaje;
        this.cuentaFaltante = c.cuentas?.ajusteFaltante || '';
        this.cuentaSobrante = c.cuentas?.ajusteSobrante || '';
        this.recomendadas = c.cuentas?.recomendadas;
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        this.errorCarga = true;
      },
    });
  }

  /** Vacío es válido (ese límite no cuenta); si hay número, entre 0 y el techo. */
  private limiteValido(valor: number | null, techo: number): boolean {
    if (valor === null || (valor as unknown) === '') return true;
    const n = Number(valor);
    return Number.isFinite(n) && n >= 0 && n <= techo;
  }

  get valido(): boolean {
    return this.limiteValido(this.faltantePesos, this.techoPesos)
      && this.limiteValido(this.sobrantePesos, this.techoPesos)
      && this.limiteValido(this.faltantePorcentaje, this.techoPorcentaje)
      && this.limiteValido(this.sobrantePorcentaje, this.techoPorcentaje)
      && this.cuentaValida(this.cuentaFaltante) && this.cuentaValida(this.cuentaSobrante);
  }

  private cuentaValida(c: string): boolean {
    const t = String(c || '').trim();
    return t === '' || /^\d{4,10}$/.test(t);
  }

  usarRecomendada(cual: 'ajusteFaltante' | 'ajusteSobrante'): void {
    const r = this.recomendadas?.[cual]?.codigo;
    if (!r) return;
    if (cual === 'ajusteFaltante') this.cuentaFaltante = r; else this.cuentaSobrante = r;
  }

  verInforme(): void {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(this.mes)) return;
    this.cargandoReporte = true;
    this.errorReporte = '';
    this.treasury.getAjusteAlPesoReporte(this.mes).subscribe({
      next: (r) => { this.reporte = r; this.cargandoReporte = false; },
      error: (err) => {
        this.reporte = null;
        this.cargandoReporte = false;
        this.errorReporte = err?.error?.message || this.translate.instant('tesoreria.ajusteAlPeso.informe.error');
      },
    });
  }

  /** Descarga el informe del mes como CSV (separador «;», con BOM para que Excel lo abra con tildes). */
  descargarInforme(): void {
    if (!this.reporte) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const cab = ['Fecha', 'Pedido', 'Sentido', 'Valor', 'Origen', 'Usuario', 'Motivo', 'Estado'];
    const filas = [...this.reporte.items, ...this.reporte.anulados.items].map((i) =>
      [i.fecha, i.nroPedido, i.tipo, i.valor, i.origen, i.usuario, i.motivo, i.estado].map(esc).join(';'));
    const csv = '\ufeff' + [cab.map(esc).join(';'), ...filas].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ajuste-al-peso-${this.reporte.mes}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private aLimite(valor: number | null): number | null {
    return valor === null || (valor as unknown) === '' ? null : Number(valor);
  }

  guardar(): void {
    if (!this.valido || this.guardando) return;
    this.guardando = true;
    this.treasury
      .saveAjusteAlPesoConfig({
        activo: this.activo,
        faltante: { maxPesos: this.aLimite(this.faltantePesos), maxPorcentaje: this.aLimite(this.faltantePorcentaje) },
        sobrante: { maxPesos: this.aLimite(this.sobrantePesos), maxPorcentaje: this.aLimite(this.sobrantePorcentaje) },
        cuentas: { ajusteFaltante: this.cuentaFaltante.trim() || null, ajusteSobrante: this.cuentaSobrante.trim() || null },
      })
      .subscribe({
        next: () => {
          this.guardando = false;
          this.toastr.success(this.translate.instant('tesoreria.ajusteAlPeso.guardado'));
          this.activeModal.close({ changed: true });
        },
        error: (err) => {
          this.guardando = false;
          this.toastr.error(err?.error?.message || this.translate.instant('tesoreria.ajusteAlPeso.noSePudoGuardar'));
        },
      });
  }
}
