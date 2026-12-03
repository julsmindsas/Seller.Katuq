import { ClaveGrafico, ImagenesGraficos } from './informe-ventas-excel';
import { FilaDesglose, Informe } from './informe-ventas.util';

/**
 * Ticket 1691 (D-752): los gráficos del informe de ventas como imágenes PNG. `exceljs` no crea
 * gráficos nativos de Excel, así que se dibujan con `echarts` (ya está en el Seller) en un
 * contenedor fuera de pantalla. `echarts` se carga solo al exportar. Si un gráfico falla, se omite:
 * el informe sale igual con sus tablas.
 */

const ANCHO = 1720;
const ALTO = 640;
const COLOR_ACENTO = '#5F3FE0';
const COLOR_TINTA = '#211F3A';
const COLOR_MUTED = '#6B6890';

const TITULOS: Record<ClaveGrafico, string> = {
  semana: 'Ventas por semana (IVA incluido)',
  diaSemana: 'Ventas por día de la semana (IVA incluido)',
  asesor: 'Ventas por asesor (IVA incluido)',
  ciudad: 'Ventas por ciudad (IVA incluido)',
  diario: 'Ventas diarias (IVA incluido)',
};

const pesosCortos = (v: number): string => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3).toLocaleString('es-CO')} mil`;
  return `$${Math.round(n).toLocaleString('es-CO')}`;
};

/** Opción de echarts para una sección. Exportada para pruebas. */
export function opcionGrafico(clave: ClaveGrafico, filas: FilaDesglose[]): any {
  const horizontal = clave === 'asesor' || clave === 'ciudad';
  const linea = clave === 'diario';
  // En barras horizontales el mayor va arriba: echarts dibuja la primera categoría abajo.
  const datos = horizontal ? [...filas].reverse() : filas;
  const categorias = datos.map((f) => f.etiqueta);
  const valores = datos.map((f) => Math.round(f.total));
  const ejeCategorias = {
    type: 'category',
    data: categorias,
    axisLabel: { color: COLOR_TINTA, fontSize: 18, interval: 0, rotate: !horizontal && categorias.length > 12 ? 45 : 0 },
    axisLine: { lineStyle: { color: '#E4DFF7' } },
    axisTick: { show: false },
  };
  const ejeValores = {
    type: 'value',
    axisLabel: { color: COLOR_MUTED, fontSize: 16, formatter: (v: number) => pesosCortos(v) },
    splitLine: { lineStyle: { color: '#EEEAFB' } },
  };
  return {
    animation: false,
    backgroundColor: '#FFFFFF',
    title: { text: TITULOS[clave], left: 16, top: 12, textStyle: { color: COLOR_TINTA, fontSize: 24, fontWeight: 'bold' } },
    grid: { left: horizontal ? 340 : 120, right: 140, top: 80, bottom: !horizontal && categorias.length > 12 ? 120 : 60 },
    xAxis: horizontal ? ejeValores : ejeCategorias,
    yAxis: horizontal ? ejeCategorias : ejeValores,
    series: [
      {
        type: linea ? 'line' : 'bar',
        data: valores,
        smooth: linea,
        symbolSize: 8,
        barMaxWidth: 56,
        itemStyle: { color: COLOR_ACENTO, borderRadius: horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0] },
        lineStyle: { width: 4, color: COLOR_ACENTO },
        areaStyle: linea ? { color: 'rgba(95, 63, 224, 0.12)' } : undefined,
        label: {
          show: !linea || categorias.length <= 16,
          position: horizontal ? 'right' : 'top',
          color: COLOR_TINTA,
          fontSize: 16,
          formatter: (p: any) => pesosCortos(p.value),
        },
      },
    ],
  };
}

/** Dibuja los gráficos de las secciones que llevan uno. Nunca lanza: lo que falle, no sale. */
export async function dibujarGraficos(informe: Informe): Promise<ImagenesGraficos> {
  const imagenes: ImagenesGraficos = {};
  let echarts: any;
  try {
    echarts = await import('echarts');
  } catch {
    return imagenes;
  }
  for (const s of informe.secciones) {
    if (!s.grafico || !s.desglose.filas.length) continue;
    const div = document.createElement('div');
    let chart: any = null;
    try {
      chart = echarts.init(div, undefined, { renderer: 'canvas', width: ANCHO, height: ALTO });
      chart.setOption(opcionGrafico(s.grafico, s.desglose.filas));
      imagenes[s.grafico] = chart.getDataURL({ type: 'png', pixelRatio: 1, backgroundColor: '#FFFFFF' });
    } catch {
      /* sin este gráfico */
    } finally {
      try {
        chart?.dispose();
      } catch {
        /* ignore */
      }
    }
  }
  return imagenes;
}
