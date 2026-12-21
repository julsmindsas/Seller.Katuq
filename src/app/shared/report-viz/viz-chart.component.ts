import { Component, EventEmitter, Input, Output } from '@angular/core';
import { EChartsOption } from 'echarts';
import { ReportColumn, ReportResult, VizType } from '../../components/dashboard/model/report-spec.interfaces';
import {
  abarcaVariosAnios,
  COLOR_OTROS,
  ejeDeMedida,
  etiquetaDeFecha,
  PALETA_GRAFICOS,
  porcentajesQueSuman100,
  textoPorcentaje,
  valorDeMedida,
} from './formato-grafico';
import { OpcionTop, topConOtros, TOP_TORTA } from './top-con-otros';

/** Texto de ejes y etiquetas: el cuerpo del sistema de diseño, legible sobre el lienzo blanco. */
const COLOR_TEXTO = '#5b5878';
/** Más barras que esto y las etiquetas de valor se montan unas sobre otras. */
const MAX_BARRAS_CON_ETIQUETA = 15;
/** Tope de etiquetas de valor en todo el gráfico (barras × series). */
const MAX_ETIQUETAS = 30;

const aNumero = (v: unknown): number => Number(Array.isArray(v) ? v[0] : v);

@Component({
  selector: 'app-viz-chart',
  template: `
    <div *ngIf="chartOption" echarts [options]="chartOption" (chartClick)="alClic($event)" class="chart-host" [style.height.px]="altura || null" [style.border-radius.px]="radio ?? null"></div>
    <div *ngIf="!chartOption" class="chart-empty">Sin datos suficientes para graficar</div>
  `,
  styles: [
    `
      .chart-host {
        height: 480px;
        background: #fff;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        padding: 12px;
      }
      .chart-empty {
        text-align: center;
        padding: 64px;
        color: #9ca3af;
      }
    `,
  ],
})
export class VizChartComponent {
  private _result: ReportResult | null = null;
  private _chartType: VizType = 'bar';
  private _colors: string[] | null = null;
  private _compacta = false;
  private _ajustes: EChartsOption | null = null;
  private _top: OpcionTop = null;
  private _nombreOtros = 'Otros';
  chartOption: EChartsOption | null = null;

  /** Ronda 2 de 1345 (drill-down): un clic en una barra, punto o porción avisa con el valor de la primera dimensión. */
  @Output() abrir = new EventEmitter<{ campo: string; valor: unknown }>();
  private _campoX = '';
  private _etiquetaARaw = new Map<string, string>();

  alClic(e: { name?: string }): void {
    const raw = e && e.name !== undefined ? this._etiquetaARaw.get(String(e.name)) : undefined;
    if (raw !== undefined && this._campoX) this.abrir.emit({ campo: this._campoX, valor: raw });
  }

  @Input() set result(r: ReportResult | null) {
    this._result = r;
    this.compute();
  }

  @Input() set chartType(t: VizType) {
    this._chartType = t;
    this.compute();
  }

  /** Paleta propia del consumidor; sin ella, la del sistema de diseño (`PALETA_GRAFICOS`). */
  @Input() set colors(c: string[] | null | undefined) {
    this._colors = c && c.length ? c : null;
    this.compute();
  }

  /**
   * Torta compacta para tarjetas angostas (D-483): leyenda abajo y sin etiquetas alrededor,
   * que en menos de ~600 px se montan sobre la leyenda. Sin ella, igual que antes.
   */
  @Input() set compacta(v: boolean) {
    this._compacta = !!v;
    this.compute();
  }

  /** Alto del lienzo en px. Sin él no se escribe estilo en línea: manda la hoja (480 px) o la del consumidor. */
  @Input() altura: number | null = null;

  /** Radio de las esquinas en px. Sin él no se escribe estilo en línea: manda la hoja (8 px) o la del consumidor. */
  @Input() radio: number | null = null;

  /**
   * Opciones de ECharts que se mezclan al final sobre las que arma el componente (por ejemplo para
   * dibujar series con huecos o punteadas). Sin ellas, el gráfico queda como siempre.
   */
  @Input() set ajustes(o: EChartsOption | null | undefined) {
    this._ajustes = o || null;
    this.compute();
  }

  /**
   * D-551 7.2: «Top N + Otros», apagado por omisión (null: el gráfico queda como siempre). Con un número, las
   * barras van de mayor a menor con las N mayores y «Otros»; con 'todas', solo ordenadas. La torta queda en
   * 5 porciones más «Otros». No aplica a líneas ni a barras con eje de fechas (manda el orden del tiempo).
   */
  @Input() set top(v: OpcionTop | undefined) {
    this._top = v ?? null;
    this.compute();
  }

  /** Nombre de la barra o porción que agrupa al resto (traducido por el consumidor). */
  @Input() set nombreOtros(v: string | null | undefined) {
    this._nombreOtros = v || 'Otros';
    this.compute();
  }

  private compute(): void {
    if (!this._result || this._result.rows.length === 0) {
      this.chartOption = null;
      return;
    }
    this.buildOption();
    if (this.chartOption) {
      // D-551 7.1: sin paleta del consumidor, la del sistema de diseño (acento primero), no la de ECharts.
      this.chartOption = { ...this.chartOption, color: this._colors || [...PALETA_GRAFICOS] };
    }
    if (this.chartOption && this._ajustes) {
      this.chartOption = { ...this.chartOption, ...this._ajustes };
    }
  }

  private buildOption(): void {
    if (!this._result) return;
    const cols = this._result.columns;
    const hasAxis = cols.some((c) => !!c.axis);
    const rowDims = hasAxis
      ? cols.filter((c) => c.axis === 'row')
      : cols.filter((c) => c.type === 'dimension');
    const colDims = hasAxis ? cols.filter((c) => c.axis === 'col') : [];
    const measures = cols.filter((c) => c.type === 'measure');

    if (rowDims.length === 0 && colDims.length === 0) {
      this.chartOption = null;
      return;
    }
    if (measures.length === 0) {
      this.chartOption = null;
      return;
    }

    // X-axis = primera row-dim. Si no hay row-dims (solo cols), usar la primera col-dim.
    const xDim = rowDims[0] || colDims[0];
    const isPivot = colDims.length > 0 && rowDims.length > 0;

    // Fechas en español: los días llevan el año solo si el gráfico abarca más de uno.
    const clavesFecha = this._result.rows.map((r) => String(r[xDim.field] ?? ''));
    const conAnio = abarcaVariosAnios(clavesFecha);

    // Labels del eje X: valores únicos de xDim, en orden de aparición.
    const labelMap = new Map<string, string>();
    for (const r of this._result.rows) {
      const raw = String(r[xDim.field] ?? '');
      if (!labelMap.has(raw)) {
        labelMap.set(raw, this.formatLabel(raw, xDim, conAnio));
      }
    }
    const xKeys = Array.from(labelMap.keys());
    this._campoX = xDim.field;
    this._etiquetaARaw = new Map(Array.from(labelMap.entries()).map(([raw, etq]) => [etq, raw]));
    let labels = xKeys.map((k) => labelMap.get(k)!);

    if (this._chartType === 'pie') {
      // Pie: simple — primera measure agrupada por xDim (ignora pivot).
      const m = measures[0];
      const agg = new Map<string, number>();
      for (const r of this._result.rows) {
        const k = String(r[xDim.field] ?? '');
        agg.set(k, (agg.get(k) || 0) + (Number(r[m.field]) || 0));
      }
      const compacta = this._compacta;
      let porciones: { name: string; value: number; itemStyle?: { color: string } }[] = Array.from(agg.entries()).map(([k, v]) => ({ name: this.formatLabel(k, xDim, conAnio), value: v }));
      if (this._top !== null) {
        // D-551 7.2: 6 porciones como máximo (5 más «Otros»), de mayor a menor; el total no cambia.
        porciones = topConOtros(porciones.map((p) => ({ clave: p.name, nombre: p.name, valores: [p.value] })), TOP_TORTA, this._nombreOtros)
          .map((f) => ({ name: f.nombre, value: f.valores[0], ...(f.esOtros ? { itemStyle: { color: COLOR_OTROS } } : {}) }));
      }
      // Porcentaje visible de cada porción; suman exactamente 100.
      const pcts = porcentajesQueSuman100(porciones.map((p) => p.value));
      this.chartOption = {
        tooltip: { trigger: 'item' },
        // Sin etiquetas alrededor (compacta) la leyenda dice qué es cada porción; con etiquetas sobra.
        legend: compacta ? { bottom: 0, left: 'center' } : { show: false },
        series: [
          {
            name: m.label,
            type: 'pie',
            radius: compacta ? ['42%', '68%'] : ['40%', '70%'],
            ...(compacta
              ? { center: ['50%', '44%'], label: { show: false }, labelLine: { show: false } }
              : { label: { show: true, formatter: (p: { name: string; dataIndex: number }) => `${p.name}\n${textoPorcentaje(pcts[p.dataIndex])}`, color: COLOR_TEXTO, fontSize: 12 } }),
            tooltip: { valueFormatter: (v: unknown, i: number) => `${valorDeMedida(aNumero(v), m.format)} (${textoPorcentaje(pcts[i])})` },
            data: porciones,
          },
        ] as EChartsOption['series'],
      };
      return;
    }

    // Bar/line — si hay col-dims, una serie por combinación de col-values × measure.
    // Si no hay col-dims, una serie por measure (comportamiento legacy).
    let series: { name: string; data: number[]; medida: ReportColumn }[] = [];
    /** Posición de la barra «Otros» (D-551 7.2), o -1. */
    let posOtros = -1;
    if (isPivot) {
      // Combinaciones únicas de col-values en orden.
      const seenCombos = new Set<string>();
      const combos: string[][] = [];
      for (const r of this._result.rows) {
        const vals = colDims.map((d) => String(r[d.field] ?? ''));
        const key = vals.join('||');
        if (!seenCombos.has(key)) {
          seenCombos.add(key);
          combos.push(vals);
        }
      }
      combos.sort((a, b) => a.join('||').localeCompare(b.join('||')));

      for (const combo of combos) {
        const comboLabel = combo.map((v, i) => this.formatLabel(v, colDims[i], true)).join(' / ');
        for (const m of measures) {
          const seriesName = measures.length > 1 ? `${comboLabel} · ${m.label}` : comboLabel;
          const data = xKeys.map((xKey) => {
            // Buscar la fila que matchea xKey + combo
            const match = this._result!.rows.find((r) => {
              if (String(r[xDim.field] ?? '') !== xKey) return false;
              for (let i = 0; i < colDims.length; i++) {
                if (String(r[colDims[i].field] ?? '') !== combo[i]) return false;
              }
              return true;
            });
            return match ? Number(match[m.field]) || 0 : 0;
          });
          series.push({ name: seriesName, data, medida: m });
        }
      }
    } else {
      series = measures.map((m) => ({
        name: m.label,
        medida: m,
        data: xKeys.map((xKey) => {
          // Sumar todas las filas con este xKey (por si hay duplicados).
          let total = 0;
          for (const r of this._result!.rows) {
            if (String(r[xDim.field] ?? '') === xKey) total += Number(r[m.field]) || 0;
          }
          return total;
        }),
      }));
    }

    // D-551 7.2: barras de mayor a menor con «Top N + Otros» si el consumidor lo pide. Nunca en líneas ni con
    // eje de fechas, donde manda el orden del tiempo.
    if (this._top !== null && this._chartType === 'bar' && xDim.dataType !== 'date') {
      const n = this._top === 'todas' ? null : this._top;
      const filas = topConOtros(
        labels.map((nombre, i) => ({ clave: xKeys[i], nombre, valores: series.map((s) => s.data[i]) })),
        n,
        this._nombreOtros,
      );
      labels = filas.map((f) => f.nombre);
      posOtros = filas.findIndex((f) => f.esOtros);
      series = series.map((s, si) => ({ ...s, data: filas.map((f) => f.valores[si]) }));
    }

    // El eje usa el formato de las medidas solo si todas comparten el mismo (pesos, % o número).
    const formatos = new Set(series.map((s) => s.medida.format || 'number'));
    const formatoEje = formatos.size === 1 ? series[0]?.medida.format : 'number';
    // Etiquetas de valor solo en barras y cuando caben: ni en compacta ni con muchas categorías o series.
    const conEtiquetas = this._chartType === 'bar' && !this._compacta && labels.length <= MAX_BARRAS_CON_ETIQUETA && labels.length * series.length <= MAX_ETIQUETAS;

    this.chartOption = {
      tooltip: { trigger: 'axis' },
      // Leyenda solo con más de una serie.
      legend: { type: 'scroll', show: series.length > 1 },
      grid: { left: '3%', right: '3%', bottom: '8%', containLabel: true },
      xAxis: { type: 'category', data: labels, axisLabel: { rotate: labels.length > 8 ? 30 : 0, color: COLOR_TEXTO } },
      yAxis: { type: 'value', axisLabel: { color: COLOR_TEXTO, formatter: (v: number) => ejeDeMedida(v, formatoEje) } },
      series: series.map((s) => ({
        name: s.name,
        type: this._chartType,
        // Con una sola serie, «Otros» va en gris para que no compita con las demás barras.
        data: posOtros >= 0 && series.length === 1
          ? s.data.map((v, i) => (i === posOtros ? { value: v, itemStyle: { color: COLOR_OTROS } } : v))
          : s.data,
        smooth: this._chartType === 'line',
        tooltip: { valueFormatter: (v: unknown) => valorDeMedida(aNumero(v), s.medida.format) },
        ...(conEtiquetas
          ? {
              label: { show: true, position: 'top', color: COLOR_TEXTO, fontSize: 11, formatter: (p: { value: unknown }) => valorDeMedida(aNumero(p.value), s.medida.format) },
              labelLayout: { hideOverlap: true },
            }
          : {}),
      })) as EChartsOption['series'],
    };
  }

  private formatLabel(raw: string, dim: { dataType: string }, conAnio: boolean): string {
    return dim.dataType === 'date' ? etiquetaDeFecha(raw, conAnio) : raw;
  }
}
