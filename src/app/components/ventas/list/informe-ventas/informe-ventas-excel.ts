import { FilaInforme, Informe, IndicadorResumen, SeccionInforme, fechaCorta } from './informe-ventas.util';

/**
 * Ticket 1691 (D-752): el libro de Excel del informe de ventas y del listado de pedidos con formato.
 * Puro (sin Angular): recibe la librería de Excel por parámetro para cargarla bajo demanda, como
 * `cartera-excel.util.ts`. Las fechas son fechas reales, el dinero va con formato de pesos y el
 * documento y el teléfono van como texto (no pierden ceros ni se vuelven números).
 */

// Colores del sistema de diseño (los mismos del Excel de Cartera).
const COLOR_ACENTO = 'FF5F3FE0';
const COLOR_TINTA = 'FF211F3A';
const COLOR_MUTED = 'FF6B6890';
const COLOR_LILA = 'FFF3F0FF';
const COLOR_BORDE = 'FFE4DFF7';
const COLOR_DESTACADO = 'FFFFF4D6';

const FMT_PESOS = '"$" #,##0';
const FMT_FECHA = 'dd/mm/yyyy';
const FMT_PORCENTAJE = '0.0%';
const FMT_ENTERO = '#,##0';
const FMT_DECIMAL = '0.00';

export type ClaveGrafico = 'semana' | 'diaSemana' | 'asesor' | 'ciudad' | 'diario';
/** Imágenes PNG de los gráficos en base64 (dataURL), por clave. Las que falten no salen. */
export type ImagenesGraficos = Partial<Record<ClaveGrafico, string>>;

export interface DatosLibroVentas {
  informe: Informe;
  /** Quién descarga (nombre o correo de la sesión). */
  usuario: string;
  ahora: Date;
  graficos?: ImagenesGraficos;
}

const redondear = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const fechaExcel = (dia: string): Date | null => (dia ? new Date(dia + 'T00:00:00Z') : null);

function bordeInferior(cell: any): void {
  cell.border = { bottom: { style: 'thin', color: { argb: COLOR_BORDE } } };
}

function encabezado(cell: any, derecha = false): void {
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_ACENTO } };
  cell.alignment = { vertical: 'middle', horizontal: derecha ? 'right' : 'left', wrapText: true };
}

// ── Hoja «Informe» ──────────────────────────────────────────────────────────

const COLS_DESGLOSE: { nombre: string; campo: string; fmt: string; ancho: number }[] = [
  // La columna C también lleva el «Valor» del resumen: ancha para los montos grandes.
  { nombre: 'Pedidos', campo: 'pedidos', fmt: FMT_ENTERO, ancho: 17 },
  { nombre: '% Pedidos', campo: 'pctPedidos', fmt: FMT_PORCENTAJE, ancho: 10 },
  { nombre: 'Valor bruto', campo: 'bruto', fmt: FMT_PESOS, ancho: 15 },
  { nombre: 'Descuento', campo: 'descuento', fmt: FMT_PESOS, ancho: 13 },
  { nombre: 'Envío / domicilio', campo: 'envio', fmt: FMT_PESOS, ancho: 13 },
  { nombre: 'Subtotal (sin IVA)', campo: 'subtotal', fmt: FMT_PESOS, ancho: 15 },
  { nombre: 'IVA', campo: 'iva', fmt: FMT_PESOS, ancho: 13 },
  { nombre: 'Total (IVA incl.)', campo: 'total', fmt: FMT_PESOS, ancho: 15 },
  { nombre: '% Ventas', campo: 'pctVentas', fmt: FMT_PORCENTAJE, ancho: 10 },
  { nombre: 'Ticket prom.', campo: 'ticket', fmt: FMT_PESOS, ancho: 13 },
  { nombre: 'Anticipo', campo: 'anticipo', fmt: FMT_PESOS, ancho: 14 },
  { nombre: 'Saldo por pagar', campo: 'saldo', fmt: FMT_PESOS, ancho: 15 },
];

/** Columna B es la etiqueta; desde la C, las de COLS_DESGLOSE. La A queda de margen. */
const COL_ETIQUETA = 2;

function tituloSeccion(ws: any, fila: number, texto: string): void {
  const c = ws.getCell(fila, COL_ETIQUETA);
  c.value = texto;
  c.font = { bold: true, color: { argb: COLOR_ACENTO }, size: 12 };
}

function escribirResumen(ws: any, fila: number, resumen: IndicadorResumen[]): number {
  tituloSeccion(ws, fila, '1. Resumen ejecutivo');
  fila += 1;
  ['Indicador', 'Valor', 'Detalle'].forEach((t, i) => {
    const cell = ws.getCell(fila, COL_ETIQUETA + i);
    cell.value = t;
    encabezado(cell, i === 1);
  });
  ws.mergeCells(fila, COL_ETIQUETA + 2, fila, COL_ETIQUETA + 6);
  fila += 1;
  for (const r of resumen) {
    const cEtiqueta = ws.getCell(fila, COL_ETIQUETA);
    const cValor = ws.getCell(fila, COL_ETIQUETA + 1);
    const cDetalle = ws.getCell(fila, COL_ETIQUETA + 2);
    cEtiqueta.value = r.indicador;
    cValor.value = r.valor === null ? null : r.formato === 'pesos' ? Math.round(r.valor) : r.valor;
    cValor.numFmt = r.formato === 'pesos' ? FMT_PESOS : r.formato === 'porcentaje' ? FMT_PORCENTAJE : r.formato === 'decimal' ? FMT_DECIMAL : FMT_ENTERO;
    cValor.alignment = { horizontal: 'right' };
    cDetalle.value = r.detalle || '';
    cDetalle.font = { italic: true, color: { argb: COLOR_MUTED }, size: 9 };
    cEtiqueta.font = { color: { argb: COLOR_TINTA }, size: 10, bold: !!r.destacado };
    cValor.font = { color: { argb: COLOR_TINTA }, size: 10, bold: !!r.destacado };
    ws.mergeCells(fila, COL_ETIQUETA + 2, fila, COL_ETIQUETA + 6);
    for (let c = COL_ETIQUETA; c <= COL_ETIQUETA + 1; c++) {
      bordeInferior(ws.getCell(fila, c));
      if (r.destacado) ws.getCell(fila, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_DESTACADO } };
    }
    fila += 1;
  }
  return fila;
}

function escribirDesglose(ws: any, fila: number, s: SeccionInforme): number {
  tituloSeccion(ws, fila, s.titulo);
  fila += 1;
  const columnas = [s.columnaClave, ...COLS_DESGLOSE.map((c) => c.nombre), ...(s.conDetalle ? ['Período'] : [])];
  columnas.forEach((t, i) => {
    const cell = ws.getCell(fila, COL_ETIQUETA + i);
    cell.value = t;
    encabezado(cell, i > 0 && t !== 'Período');
  });
  ws.getRow(fila).height = 28;
  fila += 1;
  const escribirFila = (f: any, esTotal: boolean) => {
    const cEtiqueta = ws.getCell(fila, COL_ETIQUETA);
    cEtiqueta.value = f.etiqueta;
    cEtiqueta.font = { color: { argb: COLOR_TINTA }, size: 10, bold: esTotal };
    COLS_DESGLOSE.forEach((c, i) => {
      const cell = ws.getCell(fila, COL_ETIQUETA + 1 + i);
      const v = Number(f[c.campo]) || 0;
      cell.value = c.fmt === FMT_PESOS ? Math.round(v) : v;
      cell.numFmt = c.fmt;
      cell.alignment = { horizontal: 'right' };
      cell.font = { color: { argb: COLOR_TINTA }, size: 10, bold: esTotal };
    });
    if (s.conDetalle) {
      const cell = ws.getCell(fila, COL_ETIQUETA + 1 + COLS_DESGLOSE.length);
      cell.value = f.detalle || '';
      cell.font = { color: { argb: COLOR_MUTED }, size: 9 };
    }
    for (let c = COL_ETIQUETA; c < COL_ETIQUETA + columnas.length; c++) {
      const cell = ws.getCell(fila, c);
      if (esTotal) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_LILA } };
        cell.border = { top: { style: 'thin', color: { argb: COLOR_TINTA } } };
      } else {
        bordeInferior(cell);
      }
    }
    fila += 1;
  };
  s.desglose.filas.forEach((f) => escribirFila(f, false));
  if (!s.desglose.filas.length) {
    ws.getCell(fila, COL_ETIQUETA).value = 'Sin pedidos';
    ws.getCell(fila, COL_ETIQUETA).font = { italic: true, color: { argb: COLOR_MUTED }, size: 10 };
    fila += 1;
  }
  escribirFila(s.desglose.total, true);
  return fila;
}

function insertarGrafico(wb: any, ws: any, fila: number, imagen: string | undefined): number {
  if (!imagen) return fila;
  const base64 = imagen.replace(/^data:image\/\w+;base64,/, '');
  const id = wb.addImage({ base64, extension: 'png' });
  ws.addImage(id, { tl: { col: COL_ETIQUETA - 1, row: fila }, ext: { width: 860, height: 320 }, editAs: 'oneCell' });
  return fila + 17;
}

function hojaInforme(wb: any, d: DatosLibroVentas): void {
  const inf = d.informe;
  const ws = wb.addWorksheet('Informe', { views: [{ showGridLines: false }], properties: { tabColor: { argb: COLOR_ACENTO } } });
  ws.getColumn(1).width = 2;
  ws.getColumn(COL_ETIQUETA).width = 42;
  COLS_DESGLOSE.forEach((c, i) => (ws.getColumn(COL_ETIQUETA + 1 + i).width = c.ancho));
  ws.getColumn(COL_ETIQUETA + 1 + COLS_DESGLOSE.length).width = 26;

  const titulo = ws.getCell(2, COL_ETIQUETA);
  titulo.value = `Informe de ventas — ${fechaCorta(inf.desde)} a ${fechaCorta(inf.hasta)}`;
  titulo.font = { bold: true, color: { argb: COLOR_TINTA }, size: 16 };
  const fuente = ws.getCell(3, COL_ETIQUETA);
  fuente.value =
    `${inf.empresa} · ${inf.filas.length} pedidos creados del ${fechaCorta(inf.desde)} al ${fechaCorta(inf.hasta)} (todos los pedidos de esas fechas). ` +
    'Ventas válidas = pedidos que no están caídos (estado de pago Cancelado, Anulado, Rechazado o Precancelado). Valores en pesos.';
  fuente.font = { italic: true, color: { argb: COLOR_MUTED }, size: 9 };
  const genero = ws.getCell(4, COL_ETIQUETA);
  genero.value = `Generado por ${d.usuario || '—'} el ${d.ahora.toLocaleString('es-CO')}`;
  genero.font = { color: { argb: COLOR_MUTED }, size: 9 };

  let fila = escribirResumen(ws, 6, inf.resumen) + 2;
  for (const s of inf.secciones) {
    fila = escribirDesglose(ws, fila, s) + 1;
    if (s.grafico) fila = insertarGrafico(wb, ws, fila, d.graficos?.[s.grafico]);
    fila += 1;
  }
}

// ── Hoja «Pedidos» ──────────────────────────────────────────────────────────

interface ColPedidos {
  nombre: string;
  ancho: number;
  valor: (f: FilaInforme) => any;
  fmt?: string;
  texto?: boolean;
}

const COLS_PEDIDOS: ColPedidos[] = [
  { nombre: 'Nro pedido', ancho: 13, valor: (f) => f.nroPedido },
  { nombre: 'Fecha creación', ancho: 12, valor: (f) => fechaExcel(f.dia), fmt: FMT_FECHA },
  { nombre: 'Semana', ancho: 8, valor: (f) => `Sem ${f.semana}` },
  { nombre: 'Día de la semana', ancho: 11, valor: (f) => f.diaSemana },
  { nombre: 'Fecha entrega', ancho: 12, valor: (f) => fechaExcel(f.fechaEntrega), fmt: FMT_FECHA },
  { nombre: 'Cliente', ancho: 28, valor: (f) => f.clienteNombre },
  { nombre: 'Documento', ancho: 14, valor: (f) => f.documento, texto: true },
  { nombre: 'Teléfono', ancho: 14, valor: (f) => f.telefono, texto: true },
  { nombre: 'Email', ancho: 26, valor: (f) => f.email },
  { nombre: 'Ciudad', ancho: 15, valor: (f) => f.ciudad },
  { nombre: 'Dirección', ancho: 30, valor: (f) => f.direccion },
  { nombre: 'Zona', ancho: 16, valor: (f) => f.zona },
  { nombre: 'Forma de entrega', ancho: 15, valor: (f) => f.formaEntrega },
  { nombre: 'Horario de entrega', ancho: 16, valor: (f) => f.horarioEntrega },
  { nombre: 'Canal', ancho: 14, valor: (f) => f.canal },
  { nombre: 'Estado de pago', ancho: 13, valor: (f) => f.estadoPago },
  { nombre: 'Estado de proceso', ancho: 14, valor: (f) => f.estadoProceso },
  { nombre: 'Estado de la venta', ancho: 12, valor: (f) => (f.caido ? 'Caída' : 'Válida') },
  { nombre: 'Validación', ancho: 10, valor: (f) => (f.validacion ? 'Sí' : 'No') },
  { nombre: 'Valor bruto', ancho: 14, valor: (f) => redondear(f.bruto), fmt: FMT_PESOS },
  { nombre: 'Descuento', ancho: 12, valor: (f) => redondear(f.descuento), fmt: FMT_PESOS },
  { nombre: 'Envío', ancho: 12, valor: (f) => redondear(f.envio), fmt: FMT_PESOS },
  { nombre: 'Subtotal (sin IVA)', ancho: 14, valor: (f) => redondear(f.subtotal), fmt: FMT_PESOS },
  { nombre: 'IVA', ancho: 12, valor: (f) => redondear(f.iva), fmt: FMT_PESOS },
  { nombre: 'Total', ancho: 14, valor: (f) => redondear(f.total), fmt: FMT_PESOS },
  { nombre: 'Anticipo', ancho: 13, valor: (f) => redondear(f.anticipo), fmt: FMT_PESOS },
  { nombre: 'Falta por pagar', ancho: 14, valor: (f) => redondear(f.saldo), fmt: FMT_PESOS },
  { nombre: 'Forma de pago', ancho: 16, valor: (f) => f.formaPago },
  { nombre: 'Asesor', ancho: 22, valor: (f) => f.asesor },
  { nombre: 'Empacador', ancho: 15, valor: (f) => f.empacador },
  { nombre: 'Despachador', ancho: 15, valor: (f) => f.despachador },
  { nombre: 'Transportador', ancho: 16, valor: (f) => f.transportador },
  { nombre: 'Nro factura', ancho: 12, valor: (f) => f.nroFactura, texto: true },
  { nombre: 'Nro guía', ancho: 14, valor: (f) => f.nroGuia, texto: true },
  { nombre: 'Notas', ancho: 36, valor: (f) => f.notas },
];

function hojaPedidos(wb: any, filas: FilaInforme[]): void {
  const ws = wb.addWorksheet('Pedidos', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
  COLS_PEDIDOS.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.ancho;
    const cell = ws.getCell(1, i + 1);
    cell.value = c.nombre;
    encabezado(cell, !!c.fmt && c.fmt !== FMT_FECHA);
  });
  ws.getRow(1).height = 30;
  filas.forEach((f, r) => {
    const fila = ws.getRow(r + 2);
    COLS_PEDIDOS.forEach((c, i) => {
      const cell = fila.getCell(i + 1);
      const v = c.valor(f);
      cell.value = c.texto ? String(v ?? '') : v;
      if (c.fmt) cell.numFmt = c.fmt;
      if (c.texto) cell.numFmt = '@';
      if (f.caido) cell.font = { color: { argb: COLOR_MUTED }, size: 10 };
    });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, filas.length + 1), column: COLS_PEDIDOS.length } };
}

/** Libro del informe de ventas: hojas «Informe» y «Pedidos». */
export function construirLibroInformeVentas(ExcelJS: any, d: DatosLibroVentas): any {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Katuq';
  wb.created = d.ahora;
  hojaInforme(wb, d);
  hojaPedidos(wb, d.informe.filas);
  return wb;
}

/** Libro del listado de pedidos con formato (solo la hoja «Pedidos»). */
export function construirLibroPedidos(ExcelJS: any, informe: Informe, ahora: Date): any {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Katuq';
  wb.created = ahora;
  hojaPedidos(wb, informe.filas);
  return wb;
}

/** Para pruebas: las columnas de la hoja «Pedidos» y de los desgloses. */
export const _columnas = { pedidos: COLS_PEDIDOS.map((c) => c.nombre), desglose: COLS_DESGLOSE.map((c) => c.nombre) };
