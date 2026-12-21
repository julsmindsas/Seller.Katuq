import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { puntosDeTendencia } from '../../../shared/report-viz/kpi-calculo';
import { ReportesFijadosComponent } from '../fijados/reportes-fijados.component';
import { AvisosRespuesta } from '../model/envios';
import { puedeVerRentabilidad } from '../model/rentabilidad';
import * as XLSX from 'xlsx';
import { ClientesRespuesta, lecturaDeClientes } from '../model/clientes';
import { ENCABEZADOS_METAS, EJEMPLO_METAS, FilaMetaExcel, ImportacionMetas, filasDeHoja, resumenDeImportacion } from '../model/metas-excel';
import {
  KpiTablero, MetaMes, PERIODOS_RAPIDOS, PeriodoRapido, TableroRespuesta,
  armarMetas, lecturaDelTablero, rangoDePeriodo, variacionEnPalabras,
} from '../model/tablero';

/**
 * Tablero gerencial (ticket 1343): ventas, pedidos, ticket promedio y venta neta del período contra el anterior,
 * lo que se debe cobrar (solo administración y tesorería) y el avance contra la meta del mes. Una sola pantalla,
 * con un filtro de período y canal que vale para todo. Solo lectura, salvo las metas, que cambia administración.
 */
@Component({
  selector: 'app-tablero',
  templateUrl: './tablero.component.html',
  styleUrls: ['./tablero.component.scss'],
})
export class TableroComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private readonly dinero = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  readonly periodos = PERIODOS_RAPIDOS;

  periodo: PeriodoRapido = 'mes';
  canal = '';
  cargando = false;
  error: string | null = null;
  tablero: TableroRespuesta | null = null;
  lectura = '';

  puedeVerRentabilidad = puedeVerRentabilidad(this.rolActual());
  puedeEditarMetas = /administrador|super|gerente|gerencia|direcci[oó]n/i.test(this.rolActual());
  editandoMetas = false;
  metaTotal = '';
  metaVendedores: Array<{ clave: string; meta: string }> = [];
  metaCanales: Array<{ clave: string; meta: string }> = [];
  metaSedes: Array<{ clave: string; meta: string }> = [];
  metaCategorias: Array<{ clave: string; meta: string }> = [];
  metasError: string | null = null;
  guardandoMetas = false;

  /** Ronda 2 de 1343: clientes nuevos, recurrentes y perdidos (se piden aparte para no frenar el tablero). */
  clientes: ClientesRespuesta | null = null;
  clientesLectura = '';
  clientesNoDisponible = false;

  /** Ronda 2 de 1343: «abrir el tablero al entrar», una preferencia de cada persona. */
  abrirAlEntrar = false;
  guardandoPreferencia = false;

  /** Ronda 2 de 1343: carga de metas por Excel (vista previa con error por fila antes de guardar). */
  cargaExcel = false;
  excelNombre = '';
  excelFilas: FilaMetaExcel[] = [];
  excelVista: ImportacionMetas | null = null;
  excelError: string | null = null;
  excelTrabajando = false;
  readonly excelResumen = resumenDeImportacion;

  /** Ticket 1341: lo que hay para atender hoy (alertas según el rol) y los avisos que llegaron «en Katuq». */
  avisos: AvisosRespuesta | null = null;
  @ViewChild(ReportesFijadosComponent) fijados?: ReportesFijadosComponent;

  constructor(private readonly reports: ReportsService, private readonly router: Router) {}

  ngOnInit(): void {
    this.cargar();
    this.reports.getAvisos().pipe(takeUntil(this.destroy$)).subscribe((a) => (this.avisos = a));
    this.reports.getPreferencias().pipe(takeUntil(this.destroy$)).subscribe({ next: (p) => (this.abrirAlEntrar = !!p?.abrirTablero), error: () => (this.abrirAlEntrar = false) });
  }

  cambiarPreferencia(valor: boolean): void {
    this.guardandoPreferencia = true;
    this.reports.putPreferencias(valor).pipe(takeUntil(this.destroy$), finalize(() => (this.guardandoPreferencia = false))).subscribe({
      next: (p) => (this.abrirAlEntrar = !!p?.abrirTablero),
      error: () => (this.abrirAlEntrar = !valor),
    });
  }

  private cargarClientes(desde: string, hasta: string): void {
    this.clientes = null;
    this.clientesLectura = '';
    this.clientesNoDisponible = false;
    this.reports.getClientes(desde, hasta).pipe(takeUntil(this.destroy$)).subscribe({
      next: (c) => { this.clientes = c; this.clientesLectura = lecturaDeClientes(c, (n) => this.pesos(n)); },
      // 403: quien ve solo lo suyo no ve a todos los clientes. Otros errores: la tarjeta no se muestra, el tablero sigue.
      error: () => (this.clientesNoDisponible = true),
    });
  }

  irA(enlace?: string): void {
    if (enlace && enlace.startsWith('/')) this.router.navigateByUrl(enlace);
  }

  get hayAvisos(): boolean {
    return !!this.avisos && (this.avisos.alertas.length > 0 || this.avisos.bandeja.length > 0);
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

  pesos(n: number | undefined | null): string {
    return this.dinero.format(Number(n) || 0);
  }

  valor(k: KpiTablero): string {
    return k.formato === 'currency' ? this.pesos(k.valor) : new Intl.NumberFormat('es-CO').format(k.valor);
  }

  variacion(k: KpiTablero) {
    return variacionEnPalabras(k);
  }

  puntos(k: KpiTablero): string {
    return puntosDeTendencia(k.serie, 100, 28, 2);
  }

  elegirPeriodo(id: PeriodoRapido): void {
    this.periodo = id;
    this.cargar();
  }

  cargar(): void {
    const { desde, hasta } = rangoDePeriodo(this.periodo);
    this.cargando = true;
    this.error = null;
    this.reports
      .getTablero(desde, hasta, this.canal.trim() || undefined, this.puedeVerRentabilidad)
      .pipe(takeUntil(this.destroy$), finalize(() => (this.cargando = false)))
      .subscribe({
        next: (t) => {
          this.tablero = t;
          this.lectura = lecturaDelTablero(t, (n) => this.pesos(n));
          if (!this.canal.trim()) this.cargarClientes(t.periodo.desde, t.periodo.hasta);
          else this.clientes = null;
        },
        error: (e: HttpErrorResponse) => {
          this.tablero = null;
          this.error = e?.status === 408 || e?.error?.code === 'CONSULTA_MUY_GRANDE'
            ? 'El período es muy grande y se detuvo a tiempo. Prueba con uno más corto.' // i18n-ignorar: texto nuevo, sin traducir
            : 'No se pudo armar el tablero. Vuelve a intentarlo en un momento.'; // i18n-ignorar: texto nuevo, sin traducir
        },
      });
  }

  abrirMetas(): void {
    const mes = (this.tablero?.periodo.hasta || '').slice(0, 7);
    this.metasError = null;
    this.reports.getMetas(mes).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        const m: MetaMes = r.meta || {};
        this.metaTotal = m.total ? String(m.total) : '';
        this.metaVendedores = (m.vendedor || []).map((v) => ({ clave: v.clave, meta: String(v.meta) }));
        this.metaCanales = (m.canal || []).map((v) => ({ clave: v.clave, meta: String(v.meta) }));
        this.metaSedes = (m.sede || []).map((v) => ({ clave: v.clave, meta: String(v.meta) }));
        this.metaCategorias = (m.categoria || []).map((v) => ({ clave: v.clave, meta: String(v.meta) }));
        this.cargaExcel = false;
        this.editandoMetas = true;
      },
      error: () => (this.metasError = 'No se pudieron leer las metas.'), // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  agregarFila(lista: Array<{ clave: string; meta: string }>): void {
    if (lista.length < 100) lista.push({ clave: '', meta: '' });
  }

  quitarFila(lista: Array<{ clave: string; meta: string }>, i: number): void {
    lista.splice(i, 1);
  }

  guardarMetas(): void {
    const r = armarMetas(this.metaTotal, this.metaVendedores, this.metaCanales, this.metaSedes, this.metaCategorias);
    if (!r.meta) { this.metasError = r.error || 'Revisa las metas.'; return; } // i18n-ignorar: texto nuevo, sin traducir
    this.metasError = null;
    this.guardandoMetas = true;
    const mes = (this.tablero?.periodo.hasta || '').slice(0, 7);
    this.reports.putMetas(mes, r.meta).pipe(takeUntil(this.destroy$), finalize(() => (this.guardandoMetas = false))).subscribe({
      next: () => { this.editandoMetas = false; this.cargar(); },
      error: (e: HttpErrorResponse) => (this.metasError = e?.error?.error || 'No se pudieron guardar las metas.'), // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  // ── Carga de metas por Excel ──
  abrirCargaExcel(): void {
    this.editandoMetas = false;
    this.cargaExcel = true;
    this.excelNombre = '';
    this.excelFilas = [];
    this.excelVista = null;
    this.excelError = null;
  }

  descargarPlantillaMetas(): void {
    const hoja = XLSX.utils.aoa_to_sheet([[...ENCABEZADOS_METAS], ...EJEMPLO_METAS]);
    hoja['!cols'] = [{ wch: 10 }, { wch: 12 }, { wch: 30 }, { wch: 16 }];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Metas');
    XLSX.writeFile(libro, 'plantilla-metas.xlsx');
  }

  elegirArchivoMetas(ev: Event): void {
    const archivo = (ev.target as HTMLInputElement).files?.[0];
    this.excelVista = null;
    this.excelError = null;
    if (!archivo) return;
    if (archivo.size > 2 * 1024 * 1024) { this.excelError = 'El archivo es muy grande (máximo 2 MB).'; return; } // i18n-ignorar: texto nuevo, sin traducir
    this.excelNombre = archivo.name;
    const lector = new FileReader();
    lector.onload = () => {
      try {
        const libro = XLSX.read(lector.result, { type: 'array', cellDates: true });
        const hoja = libro.Sheets[libro.SheetNames[0]];
        const r = filasDeHoja(XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: '' }));
        if (r.error) { this.excelError = r.error; this.excelFilas = []; return; }
        this.excelFilas = r.filas;
        this.revisarExcel();
      } catch {
        this.excelError = 'No se pudo leer el archivo. Usa un Excel (.xlsx) como el de la plantilla.'; // i18n-ignorar: texto nuevo, sin traducir
      }
    };
    lector.readAsArrayBuffer(archivo);
  }

  /** Vista previa: el servidor revisa cada fila y no guarda nada. */
  private revisarExcel(): void {
    this.excelTrabajando = true;
    this.reports.importarMetas(this.excelFilas, false).pipe(takeUntil(this.destroy$), finalize(() => (this.excelTrabajando = false))).subscribe({
      next: (v) => (this.excelVista = v),
      error: (e: HttpErrorResponse) => (this.excelError = e?.error?.error || 'No se pudo revisar el archivo.'), // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  guardarExcel(omitirErrores: boolean): void {
    this.excelTrabajando = true;
    this.excelError = null;
    this.reports.importarMetas(this.excelFilas, true, omitirErrores).pipe(takeUntil(this.destroy$), finalize(() => (this.excelTrabajando = false))).subscribe({
      next: () => { this.cargaExcel = false; this.cargar(); },
      error: (e: HttpErrorResponse) => { this.excelError = e?.error?.error || 'No se pudieron guardar las metas.'; if (e?.error?.filas) this.excelVista = e.error; }, // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  abrirReporte(): void {
    this.router.navigate(['/dashboards']);
  }
}
