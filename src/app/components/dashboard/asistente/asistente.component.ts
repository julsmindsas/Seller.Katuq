import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { ReportResult, ReportSpec, SavedReport, VizType } from '../model/report-spec.interfaces';
import { DIAS_SIN_VENTAS, DIAS_SIN_VENTAS_POR_OMISION, COMO_VER, OpcionMedir, OpcionVer, Pregunta, QUE_MEDIR, buscarPregunta, graficoRecomendado, specDelAsistente } from '../model/preguntas';
import { MODOS_COMPARACION, ModoComparacion, PRESETS_PERIODO, Periodo, PresetPeriodo, periodoDeComparacion, periodoDePreset, textoDelPeriodo } from '../model/periodos';
import { fusionarComparacion } from '../model/comparacion';
import { productosAResultado } from '../model/ventas-productos';
import { sinVentasAResultado } from '../model/clientes';
import { lecturaEnPalabras } from '../model/lectura';
import { camposSumables } from '../model/excel-reporte';

/**
 * «¿Qué quieres saber hoy?» (ticket 1344): una pregunta lista que se responde con un clic (`/dashboards/pregunta/:id`)
 * o el asistente de 3 pasos (`/dashboards/asistente`) con vista previa en vivo. Las dos terminan igual: la
 * respuesta con su gráfico, la lectura en palabras, y «Guardar como reporte» o «Abrir en modo avanzado».
 * Solo lee con los mismos permisos de Reportes: la empresa y el rol salen de la sesión.
 */
@Component({
  selector: 'app-asistente',
  templateUrl: './asistente.component.html',
  styleUrls: ['./asistente.component.scss'],
})
export class AsistenteComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private consulta?: Subscription;
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  readonly queMedir = QUE_MEDIR;
  readonly comoVer = COMO_VER;
  readonly presets = PRESETS_PERIODO.filter((p) => p.id !== 'personalizado');
  readonly comparaciones = MODOS_COMPARACION;

  readonly opcionesDias = DIAS_SIN_VENTAS;
  diasSinVentas = DIAS_SIN_VENTAS_POR_OMISION;
  /** Productos con existencias y sin ventas: la nota de cuántos hay y el valor en costo (solo quien ve costos). */
  notaSinVentas = '';

  modo: 'pregunta' | 'pasos' = 'pasos';
  pregunta: Pregunta | null = null;
  noExiste = false;

  paso = 1;
  medir: OpcionMedir | null = null;
  ver: OpcionVer | null = null;
  periodoId: PresetPeriodo = 'mes';
  comparar: ModoComparacion = 'ninguna';

  viz: VizType = 'table';
  /** El tipo lo eligió la persona: no se vuelve a recomendar. */
  vizElegido = false;
  periodo: Periodo | null = null;

  cargando = false;
  error: string | null = null;
  result: ReportResult | null = null;
  lectura: string[] = [];
  guardando = false;

  constructor(private readonly reports: ReportsService, private readonly route: ActivatedRoute, private readonly router: Router) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      const p = buscarPregunta(id);
      if (!p) { this.noExiste = true; return; }
      this.modo = 'pregunta';
      this.pregunta = p;
      this.periodoId = p.periodo;
      this.comparar = p.comparar;
      this.viz = p.viz;
      if (!p.destino) this.ejecutar();
    } else {
      this.modo = 'pasos';
    }
  }

  ngOnDestroy(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.consulta?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  volver(): void { this.router.navigate(['/dashboards']); }
  irADestino(): void { if (this.pregunta?.destino) this.router.navigate([this.pregunta.destino.ruta]); }

  // ── Pasos ──
  elegirMedir(o: OpcionMedir): void { this.medir = o; this.paso = 2; this.recomendar(); }
  elegirVer(o: OpcionVer | null): void { this.ver = o; this.paso = 3; this.recomendar(); this.programar(); }
  irAPaso(n: number): void { if (n < this.paso || (n === 2 && this.medir) || (n === 3 && this.medir)) this.paso = n; }
  /** Elegir período o comparación: en el asistente actualiza la vista previa; en una pregunta, la responde de nuevo. */
  elegirPeriodo(id: PresetPeriodo): void { this.periodoId = id; this.modo === 'pasos' ? this.programar() : this.ejecutar(); }
  elegirDias(d: number): void { this.diasSinVentas = d; this.ejecutar(); }
  elegirComparacion(m: ModoComparacion): void { this.comparar = m; this.modo === 'pasos' ? this.programar() : this.ejecutar(); }
  cambiarViz(v: VizType): void { this.viz = v; this.vizElegido = true; }

  private recomendar(): void {
    if (this.modo === 'pasos' && !this.vizElegido) this.viz = graficoRecomendado(this.ver);
  }

  /** La vista previa se actualiza sola, sin apurarse: una consulta por cambio, no una por clic. */
  private programar(): void {
    if (this.modo !== 'pasos' || !this.medir || this.paso < 3) return;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.ejecutar(), 350);
  }

  get textoPeriodo(): string { return this.periodo ? textoDelPeriodo(this.periodo) : ''; }
  get textoComparacion(): string | null {
    if (this.comparar === 'ninguna' || !this.periodo) return null;
    const p = periodoDeComparacion(this.comparar, this.periodo);
    return p ? textoDelPeriodo(p) : null;
  }
  get vizOpciones(): Array<{ id: VizType; titulo: string; icono: string }> {
    const base: Array<{ id: VizType; titulo: string; icono: string }> = [{ id: 'table', titulo: 'Tabla', icono: 'fa-table' }];
    const filas = this.result?.rows?.length || 0;
    if (filas === 1 || (this.ver === null && this.modo === 'pasos')) base.unshift({ id: 'kpi', titulo: 'Indicador', icono: 'fa-tachometer' });
    if (filas > 1) base.unshift({ id: 'bar', titulo: 'Barras', icono: 'fa-bar-chart' }, { id: 'line', titulo: 'Línea', icono: 'fa-line-chart' });
    if (this.pregunta?.viz === 'kpi' && filas === 1 && !base.some((b) => b.id === 'kpi')) base.unshift({ id: 'kpi', titulo: 'Indicador', icono: 'fa-tachometer' });
    return base;
  }

  private specActual(): Omit<ReportSpec, 'periodo'> | null {
    if (this.pregunta?.spec) return this.pregunta.spec;
    if (this.modo === 'pasos' && this.medir) return specDelAsistente(this.medir, this.ver);
    return null;
  }

  private ejecutarSinVentas(): void {
    this.consulta?.unsubscribe();
    this.cargando = true;
    this.error = null;
    this.periodo = null;
    this.consulta = this.reports.getProductosSinVentas(this.diasSinVentas).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.mostrar(sinVentasAResultado(r));
        const costo = r.valorEnCosto !== undefined ? ` Quedan ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(r.valorEnCosto)} parados en costo.` : '';
        this.notaSinVentas = `${r.sinMovimiento} de ${r.productosConExistencias} productos con existencias no tuvieron ventas del ${r.desde} al ${r.hasta}.${costo}`;
        this.lectura = [this.notaSinVentas];
      },
      error: (e) => this.fallo(e),
    });
  }

  ejecutar(): void {
    if (this.pregunta?.sinVentas) { this.ejecutarSinVentas(); return; }
    const periodo = periodoDePreset(this.periodoId);
    if (!periodo) return;
    this.periodo = periodo;
    this.consulta?.unsubscribe();
    this.cargando = true;
    this.error = null;
    const comp = this.comparar !== 'ninguna' ? periodoDeComparacion(this.comparar, periodo) : null;

    if (this.pregunta?.productos) {
      this.consulta = forkJoin([this.reports.getVentasPorProducto(periodo.desde, periodo.hasta, !!comp)])
        .pipe(takeUntil(this.destroy$))
        .subscribe({ next: ([r]) => this.mostrar(productosAResultado(r)), error: (e) => this.fallo(e) });
      return;
    }
    const base = this.specActual();
    if (!base) { this.cargando = false; return; }
    const spec = (p: Periodo): ReportSpec => ({ ...base, periodo: { desde: p.desde, hasta: p.hasta, base: 'entrega' }, etiquetasNegocio: true });
    const actual$ = this.reports.runQuery(spec(periodo));
    const previo$ = comp ? this.reports.runQuery(spec(comp)).pipe(catchError(() => of(null))) : of(null);
    this.consulta = forkJoin([actual$, previo$]).pipe(takeUntil(this.destroy$)).subscribe({
      next: ([a, p]) => this.mostrar(p ? fusionarComparacion(a, p, this.comparar === 'anio_pasado' ? 'año_anterior' : 'período_anterior') : a),
      error: (e) => this.fallo(e),
    });
  }

  private mostrar(r: ReportResult): void {
    this.cargando = false;
    this.result = r;
    const valores = this.specActual()?.values || [];
    this.lectura = lecturaEnPalabras(r, { sumables: camposSumables(r.columns, valores.length ? valores : [{ id: 'ingresos', agg: 'sum', alias: 'ingresos' }, { id: 'unidades', agg: 'sum', alias: 'unidades' }, { id: 'pedidos', agg: 'sum', alias: 'pedidos' }]) });
    if (this.viz === 'kpi' && r.rows.length > 1) this.viz = 'bar';
  }

  private fallo(e: HttpErrorResponse): void {
    this.cargando = false;
    this.result = null;
    this.lectura = [];
    const codigo = e?.error?.code;
    if (codigo === 'SOLO_PROPIAS') this.error = 'Esta respuesta suma las ventas de todos y no está disponible cuando ves solo las tuyas.'; // i18n-ignorar: texto nuevo, sin traducir
    else if (e?.status === 408 || codigo === 'CONSULTA_MUY_GRANDE') this.error = 'El período es muy grande y se detuvo a tiempo. Prueba con uno más corto.'; // i18n-ignorar: texto nuevo, sin traducir
    else this.error = 'No se pudo calcular. Vuelve a intentarlo en un momento.'; // i18n-ignorar: texto nuevo, sin traducir
  }

  get titulo(): string {
    if (this.pregunta) return this.pregunta.texto;
    const m = this.medir?.titulo || 'Reporte';
    return this.ver ? `${m} ${this.ver.titulo.toLowerCase()}` : m;
  }

  get sePuedeGuardar(): boolean { return !!this.result && !this.pregunta?.productos && !this.pregunta?.sinVentas && !!this.specActual(); }

  /** Guarda la respuesta como un reporte de la persona (con el mismo cuerpo que el constructor) y, si se pide, lo abre en modo avanzado. */
  guardar(abrirAvanzado: boolean): void {
    const base = this.specActual();
    if (!base || !this.periodo || this.guardando) return;
    let ownerEmail = ''; let ownerCompany = '';
    try { const u = JSON.parse(localStorage.getItem('user') || 'null'); ownerEmail = u?.email || ''; ownerCompany = u?.company || ''; } catch { /* sin sesión */ }
    const reporte: SavedReport = {
      name: this.titulo,
      source: base.source,
      spec: { ...base },
      viz: { type: this.viz, activeTypes: [this.viz] },
      dateFrom: this.periodo.desde,
      dateTo: this.periodo.hasta,
      ownerEmail,
      ownerCompany,
      isPublic: false,
    };
    this.guardando = true;
    this.reports.save(reporte).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.guardando = false;
        if (abrirAvanzado && r.id) { this.router.navigate(['/dashboards/builder', r.id]); return; }
        Swal.fire({ icon: 'success', title: 'Guardado en tus reportes', timer: 1600, showConfirmButton: false }); // i18n-ignorar: texto nuevo, sin traducir
      },
      error: () => {
        this.guardando = false;
        Swal.fire('No se pudo guardar', 'Vuelve a intentarlo en un momento.', 'error'); // i18n-ignorar: texto nuevo, sin traducir
      },
    });
  }
}
