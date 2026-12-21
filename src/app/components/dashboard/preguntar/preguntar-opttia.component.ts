import { Component, EventEmitter, OnDestroy, Output } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { ReportResult, SavedReport, VizType } from '../model/report-spec.interfaces';
import { Interpretacion, ejemplosDePregunta, rentabilidadAResultado, revisarPregunta } from '../model/preguntar';
import { puedeVerRentabilidad } from '../model/rentabilidad';
import { lecturaEnPalabras } from '../model/lectura';
import { camposSumables } from '../model/excel-reporte';

/**
 * «Pregúntale a Opttia» (ticket 1341): una caja para preguntar con palabras normales. Opttia solo traduce la pregunta;
 * lo que se ve lo calcula el motor de Reportes con los permisos de siempre (empresa y rol de la sesión). Si la pregunta
 * se puede entender de varias formas, se muestran 2 o 3 y la persona elige. La respuesta se puede guardar como reporte
 * o fijar en el tablero.
 */
@Component({
  selector: 'app-preguntar-opttia',
  templateUrl: './preguntar-opttia.component.html',
  styleUrls: ['./preguntar-opttia.component.scss'],
})
export class PreguntarOpttiaComponent implements OnDestroy {
  private destroy$ = new Subject<void>();
  private consulta?: Subscription;
  /** Avisa cuando se fija o se guarda algo, para que el tablero actualice sus reportes fijados. */
  @Output() fijado = new EventEmitter<void>();

  pregunta = '';
  pensando = false;
  error: string | null = null;
  aclaracion = '';
  interpretaciones: Interpretacion[] = [];
  elegida: Interpretacion | null = null;

  cargando = false;
  result: ReportResult | null = null;
  viz: VizType = 'table';
  lectura: string[] = [];
  guardando = false;
  guardadoId: string | null = null;

  readonly ejemplos = ejemplosDePregunta(puedeVerRentabilidad(this.rolActual()));

  constructor(private readonly reports: ReportsService, private readonly router: Router) {}

  ngOnDestroy(): void {
    this.consulta?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private rolActual(): string {
    try { const u = JSON.parse(localStorage.getItem('user') || '{}'); return String(u?.rol || u?.role || ''); } catch { return ''; }
  }

  usarEjemplo(t: string): void { this.pregunta = t; this.preguntar(); }

  preguntar(): void {
    const r = revisarPregunta(this.pregunta);
    if (!r.ok) { this.error = r.motivo; return; }
    this.reiniciar();
    this.pensando = true;
    this.reports.preguntar(r.texto).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res) => {
        this.pensando = false;
        this.aclaracion = res.aclaracion || '';
        this.interpretaciones = res.interpretaciones || [];
        if (this.interpretaciones.length === 1) this.elegir(this.interpretaciones[0]);
      },
      error: (e: HttpErrorResponse) => {
        this.pensando = false;
        this.error = e?.error?.code === 'OPTTIA_NO_DISPONIBLE' || e?.status === 503
          ? 'Opttia no está disponible en este momento. Intenta de nuevo en un rato.' // i18n-ignorar: texto nuevo, sin traducir
          : e?.status === 400 && e?.error?.error ? String(e.error.error) : 'No se pudo responder. Vuelve a intentarlo en un momento.'; // i18n-ignorar: texto nuevo, sin traducir
      },
    });
  }

  private reiniciar(): void {
    this.consulta?.unsubscribe();
    this.error = null; this.aclaracion = ''; this.interpretaciones = []; this.elegida = null;
    this.result = null; this.lectura = []; this.guardadoId = null; this.cargando = false;
  }

  /** Corre la interpretación elegida por el motor oficial: `/query` o, para rentabilidad, `/rentabilidad`. */
  elegir(i: Interpretacion): void {
    this.elegida = i; this.result = null; this.lectura = []; this.guardadoId = null; this.error = null;
    this.cargando = true;
    this.consulta?.unsubscribe();
    const fin = (r: ReportResult, sumables: Set<string>) => {
      this.cargando = false;
      this.result = r;
      this.viz = i.tipo === 'consulta' && r.rows.length === 1 ? 'kpi' : r.rows.length > 1 ? 'bar' : 'table';
      this.lectura = lecturaEnPalabras(r, { sumables });
    };
    const falla = (e: HttpErrorResponse) => {
      this.cargando = false;
      const c = e?.error?.code;
      this.error = c === 'SOLO_PROPIAS' || c === 'FUENTE_NO_DISPONIBLE' || e?.status === 403
        ? 'Con tu rol no puedes ver esta respuesta.' // i18n-ignorar: texto nuevo, sin traducir
        : e?.status === 408 || c === 'CONSULTA_MUY_GRANDE' ? 'El período es muy grande y se detuvo a tiempo. Prueba con uno más corto.' // i18n-ignorar: texto nuevo, sin traducir
        : 'No se pudo calcular. Vuelve a intentarlo en un momento.'; // i18n-ignorar: texto nuevo, sin traducir
    };
    if (i.tipo === 'rentabilidad') {
      const r = i.rentabilidad;
      this.consulta = this.reports.getRentabilidad(r.desde, r.hasta, r.agrupar, r.orden, r.filtro).pipe(takeUntil(this.destroy$)).subscribe({
        next: (x) => fin(rentabilidadAResultado(x), new Set(['ventaNeta', 'costo', 'utilidad'])), error: falla,
      });
      return;
    }
    const spec = { ...i.spec, etiquetasNegocio: true };
    this.consulta = this.reports.runQuery(spec).pipe(takeUntil(this.destroy$)).subscribe({
      next: (x) => fin(x, camposSumables(x.columns, spec.values || [])), error: falla,
    });
  }

  get sePuedeGuardar(): boolean { return !!this.result && this.elegida?.tipo === 'consulta'; }

  /** Guarda la respuesta como reporte de la persona; si `fijar`, además la deja en su tablero. */
  guardar(fijar: boolean): void {
    const i = this.elegida;
    if (!i || i.tipo !== 'consulta' || this.guardando) return;
    const persistir = (id: string) => {
      if (!fijar) { this.guardando = false; this.guardadoId = id; Swal.fire({ icon: 'success', title: 'Guardado en tus reportes', timer: 1600, showConfirmButton: false }); return; } // i18n-ignorar: texto nuevo, sin traducir
      this.reports.setFijado(id, true).pipe(takeUntil(this.destroy$)).subscribe({
        next: () => { this.guardando = false; this.guardadoId = id; this.fijado.emit(); Swal.fire({ icon: 'success', title: 'Fijado en tu tablero', timer: 1600, showConfirmButton: false }); }, // i18n-ignorar: texto nuevo, sin traducir
        error: (e: HttpErrorResponse) => { this.guardando = false; Swal.fire(e?.error?.code === 'DEMASIADOS_FIJADOS' ? 'Ya tienes 6 fijados' : 'No se pudo fijar', e?.error?.code === 'DEMASIADOS_FIJADOS' ? 'Quita uno del tablero para fijar otro.' : 'Vuelve a intentarlo en un momento.', 'warning'); }, // i18n-ignorar: texto nuevo, sin traducir
      });
    };
    this.guardando = true;
    if (this.guardadoId) { persistir(this.guardadoId); return; }
    let ownerEmail = ''; let ownerCompany = '';
    try { const u = JSON.parse(localStorage.getItem('user') || 'null'); ownerEmail = u?.email || ''; ownerCompany = u?.company || ''; } catch { /* sin sesión */ }
    const p = i.spec.periodo;
    const reporte: SavedReport = {
      name: i.titulo.slice(0, 120), source: i.spec.source, spec: { ...i.spec, periodo: undefined } as any,
      viz: { type: this.viz, activeTypes: [this.viz] }, dateFrom: p?.desde, dateTo: p?.hasta, ownerEmail, ownerCompany, isPublic: false,
    };
    this.reports.save(reporte).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => (r.id ? persistir(r.id) : (this.guardando = false)),
      error: () => { this.guardando = false; Swal.fire('No se pudo guardar', 'Vuelve a intentarlo en un momento.', 'error'); }, // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  abrirAvanzado(): void { if (this.guardadoId) this.router.navigate(['/dashboards/builder', this.guardadoId]); }
}
