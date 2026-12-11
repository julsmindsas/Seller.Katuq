import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { CorteConsulta, leerCorteConsulta } from '../model/consulta-corte';
import { HoraDatosMemo, PartesHoraDatos } from '../model/hora-datos';
import { Periodo, PresetPeriodo, periodoDePreset } from '../model/periodos';
import { PorRevisarRespuesta } from '../model/report-spec.interfaces';

type PresetPorRevisar = Extract<PresetPeriodo, 'mes' | 'mes_anterior' | 'ultimos_30' | 'anio' | 'personalizado'>;

/**
 * «Datos por revisar» (D-551 design D8, tarea 6.7, ticket 1346): los pedidos del período que cuentan
 * como venta pero traen valores raros, con su valor guardado, la diferencia y el motivo. Solo lectura.
 *
 * Solo existe con `reportsOfficialMetrics` encendida: apagada, la pantalla no llama al backend (que
 * respondería 403 FEATURE_DISABLED) y dice que no está disponible. La empresa sale del JWT.
 */
@Component({
  selector: 'app-por-revisar',
  templateUrl: './por-revisar.component.html',
  styleUrls: ['./por-revisar.component.scss'],
})
export class PorRevisarComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private cancelar$ = new Subject<void>();
  private readonly horaMemo = new HoraDatosMemo();
  private readonly dinero = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

  /** Las claves van literales para que el verificador de traducciones las encuentre. */
  readonly opciones: ReadonlyArray<{ id: PresetPorRevisar; clave: string }> = [
    { id: 'mes', clave: 'dashboard.porRevisar.periodos.mes' },
    { id: 'mes_anterior', clave: 'dashboard.porRevisar.periodos.mesAnterior' },
    { id: 'ultimos_30', clave: 'dashboard.porRevisar.periodos.ultimos30' },
    { id: 'anio', clave: 'dashboard.porRevisar.periodos.anio' },
    { id: 'personalizado', clave: 'dashboard.porRevisar.periodos.personalizado' },
  ];

  disponible = false;
  preset: PresetPorRevisar = 'mes';
  desde = '';
  hasta = '';

  cargando = false;
  respuesta: PorRevisarRespuesta | null = null;
  /** Período de la respuesta en pantalla. */
  periodoMostrado: Periodo | null = null;
  /** Clave de traducción del error, o null. */
  error: string | null = null;
  /** La consulta pasó el tope de 30 s (408). */
  corte: CorteConsulta | null = null;

  constructor(
    private readonly reports: ReportsService,
    private readonly features: CompanyFeaturesService,
    private readonly router: Router,
    private readonly translate: TranslateService,
  ) {}

  get horaDatos(): PartesHoraDatos | null {
    return this.horaMemo.de(this.respuesta?.calculadoAt, this.translate.currentLang);
  }

  ngOnInit(): void {
    this.disponible = this.features.isEnabled('reportsOfficialMetrics');
    if (!this.disponible) return;
    this.cambiarPreset('mes');
  }

  ngOnDestroy(): void {
    this.cancelar$.next();
    this.destroy$.next();
    this.destroy$.complete();
  }

  volver(): void {
    this.router.navigate(['/dashboards']);
  }

  cambiarPreset(id: PresetPorRevisar): void {
    this.preset = id;
    if (id === 'personalizado') return; // espera a que la persona elija las fechas y toque «Ver»
    const periodo = periodoDePreset(id);
    if (!periodo) return;
    this.desde = periodo.desde;
    this.hasta = periodo.hasta;
    this.consultar();
  }

  consultar(): void {
    if (!this.disponible) return;
    const periodo = periodoDePreset(this.preset, Date.now(), { desde: this.desde, hasta: this.hasta });
    if (!periodo) {
      this.error = 'dashboard.porRevisar.errorPeriodo';
      return;
    }
    this.cancelar$.next();
    this.cargando = true;
    this.error = null;
    this.corte = null;
    this.reports
      .getPorRevisar(periodo.desde, periodo.hasta)
      .pipe(
        takeUntil(this.cancelar$),
        takeUntil(this.destroy$),
        finalize(() => (this.cargando = false)),
      )
      .subscribe({
        next: (r) => {
          this.respuesta = r;
          this.periodoMostrado = periodo;
        },
        error: (err) => {
          this.respuesta = null;
          this.corte = leerCorteConsulta(err);
          if (this.corte) return;
          if (err?.status === 400) this.error = 'dashboard.porRevisar.errorPeriodo';
          else if (err?.status === 403) this.error = 'dashboard.porRevisar.noDisponibleTexto';
          else this.error = 'dashboard.common.queryError';
        },
      });
  }

  valor(v: number | null | undefined): string {
    return typeof v === 'number' && Number.isFinite(v) ? this.dinero.format(v) : '—';
  }
}
