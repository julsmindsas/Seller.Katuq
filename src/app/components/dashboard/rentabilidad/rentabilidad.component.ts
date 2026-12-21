import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { PERIODOS_RAPIDOS, PeriodoRapido, rangoDePeriodo } from '../model/tablero';
import { AgruparPor, RentabilidadRespuesta, VISTAS_RENTABILIDAD, VistaRentabilidad, avisoDeComision, etiquetaDeAgrupacion, lecturaDeRentabilidad, puedeVerRentabilidad } from '../model/rentabilidad';

/**
 * Rentabilidad (ticket 1342): cuánto deja cada producto, canal, vendedor o cliente, no solo cuánto vende. Solo la
 * ven los roles que ya ven costos y márgenes (el servidor responde 403 al resto). Solo lectura: completar los
 * costos se hace en Lista de precios › Costos.
 */
@Component({
  selector: 'app-rentabilidad',
  templateUrl: './rentabilidad.component.html',
  styleUrls: ['./rentabilidad.component.scss'],
})
export class RentabilidadComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private readonly dinero = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  readonly vistas = VISTAS_RENTABILIDAD;
  readonly periodos = PERIODOS_RAPIDOS;

  puede = puedeVerRentabilidad(this.rolActual());
  vista: VistaRentabilidad = VISTAS_RENTABILIDAD[0];
  periodo: PeriodoRapido = 'mesPasado';
  cargando = false;
  error: string | null = null;
  datos: RentabilidadRespuesta | null = null;
  lectura = '';

  constructor(private readonly reports: ReportsService, private readonly router: Router) {}

  ngOnInit(): void {
    if (this.puede) this.cargar();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private rolActual(): string {
    try { const u = JSON.parse(localStorage.getItem('user') || '{}'); return String(u?.rol || u?.role || ''); } catch { return ''; }
  }

  volver(): void {
    this.router.navigate(['/dashboards']);
  }

  completarCostos(): void {
    this.router.navigate(['/lista-precios/costos']);
  }

  etiquetaAgrupar(a: AgruparPor): string { return etiquetaDeAgrupacion(a); }

  avisoComision(r: RentabilidadRespuesta): string | null { return avisoDeComision(r.comisionPasarela, (n) => this.pesos(n)); }

  pesos(n: number | null | undefined): string {
    return this.dinero.format(Number(n) || 0);
  }

  porcentaje(n: number | null | undefined): string {
    return n === null || n === undefined ? 'Sin costo' : `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`; // i18n-ignorar: texto nuevo, sin traducir
  }

  elegirVista(v: VistaRentabilidad): void {
    this.vista = v;
    this.cargar();
  }

  elegirPeriodo(p: PeriodoRapido): void {
    this.periodo = p;
    this.cargar();
  }

  cargar(): void {
    const { desde, hasta } = rangoDePeriodo(this.periodo);
    this.cargando = true;
    this.error = null;
    this.reports
      .getRentabilidad(desde, hasta, this.vista.agrupar, this.vista.orden, this.vista.filtro)
      .pipe(takeUntil(this.destroy$), finalize(() => (this.cargando = false)))
      .subscribe({
        next: (r) => {
          this.datos = r;
          this.lectura = lecturaDeRentabilidad(r, (n) => this.pesos(n));
        },
        error: (e: HttpErrorResponse) => {
          this.datos = null;
          if (e?.status === 403) this.puede = false;
          else if (e?.status === 408 || e?.error?.code === 'CONSULTA_MUY_GRANDE') this.error = 'El período es muy grande y se detuvo a tiempo. Prueba con uno más corto.'; // i18n-ignorar: texto nuevo, sin traducir
          else this.error = 'No se pudo calcular la rentabilidad. Vuelve a intentarlo en un momento.'; // i18n-ignorar: texto nuevo, sin traducir
        },
      });
  }
}
