/**
 * Ticket 1691 (OH MY STORE, D-752): el informe de ventas que sale de «Exportar» en Pedidos.
 *
 * Todo es puro (sin Angular): recibe los pedidos ya procesados por `exportarExcel` de la lista
 * (bruto, descuento, envío, subtotal, IVA, total, anticipo y saldo calculados igual que en
 * pantalla), los pasa a una fila plana y arma el resumen y los desgloses. Ningún número se
 * calcula distinto que en el listado.
 *
 * Ventas válidas = pedidos que no están caídos (estado de pago Cancelado, Anulado, Rechazado o
 * Precancelado, la misma lista de `ventas/list`). Los caídos se reportan aparte y sí cuentan en
 * los desgloses de estado de pago y de proceso.
 */

export const ESTADOS_CAIDOS = ['Cancelado', 'Anulado', 'Rechazado', 'Precancelado'];
const ESTADOS_DESPACHADO = ['Despachado', 'Enviado', 'Entregado'];
export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Desfase de Colombia (UTC-5, sin horario de verano): el día del pedido es el de aquí. */
const MS_COLOMBIA = -5 * 60 * 60 * 1000;
const MS_DIA = 24 * 60 * 60 * 1000;

export interface FilaInforme {
  nroPedido: string;
  /** Día del pedido en Colombia, YYYY-MM-DD. */
  dia: string;
  fechaEntrega: string;
  semana: number;
  diaSemana: string;
  canal: string;
  asesor: string;
  ciudad: string;
  formaEntrega: string;
  zona: string;
  formaPago: string;
  estadoPago: string;
  estadoProceso: string;
  transportador: string;
  clienteClave: string;
  clienteNombre: string;
  documento: string;
  telefono: string;
  email: string;
  direccion: string;
  horarioEntrega: string;
  validacion: boolean;
  bruto: number;
  descuento: number;
  envio: number;
  subtotal: number;
  iva: number;
  total: number;
  anticipo: number;
  saldo: number;
  caido: boolean;
  despachado: boolean;
  conFactura: boolean;
  conGuia: boolean;
  nroFactura: string;
  nroGuia: string;
  empacador: string;
  despachador: string;
  notas: string;
}

export interface Totales {
  pedidos: number;
  bruto: number;
  descuento: number;
  envio: number;
  subtotal: number;
  iva: number;
  total: number;
  anticipo: number;
  saldo: number;
}

export interface FilaDesglose extends Totales {
  clave: string;
  etiqueta: string;
  /** Texto extra de la fila (p. ej. las fechas de la semana). */
  detalle?: string;
  pctPedidos: number;
  pctVentas: number;
  ticket: number;
}

export interface Desglose {
  filas: FilaDesglose[];
  total: FilaDesglose;
}

const num = (v: any): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const texto = (v: any): string => (v === null || v === undefined ? '' : String(v)).trim();

/** YYYY-MM-DD del instante en hora de Colombia; '' si no se puede leer. */
export function diaColombia(valor: any): string {
  if (!valor) return '';
  let ms: number;
  if (typeof valor === 'object' && valor !== null && typeof valor._seconds === 'number') ms = valor._seconds * 1000;
  else if (typeof valor === 'object' && valor !== null && typeof valor.seconds === 'number') ms = valor.seconds * 1000;
  else ms = new Date(valor).getTime();
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + MS_COLOMBIA).toISOString().slice(0, 10);
}

/** Días entre dos fechas YYYY-MM-DD (b − a). */
function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / MS_DIA);
}

function sumarDias(dia: string, n: number): string {
  return new Date(Date.parse(dia + 'T00:00:00Z') + n * MS_DIA).toISOString().slice(0, 10);
}

/** dd/mm/aaaa de un YYYY-MM-DD. */
export function fechaCorta(dia: string): string {
  return dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : '';
}

export function diaDeLaSemana(dia: string): string {
  if (!dia) return '';
  const d = new Date(dia + 'T00:00:00Z').getUTCDay(); // 0 = domingo
  return DIAS_SEMANA[(d + 6) % 7];
}

/**
 * Canal del pedido: «Shopify» si llegó por el flujo de Shopify (cliente creado por el webhook o
 * referencia SH-), el nombre del canal si el pedido lo trae, «POS» en el punto de venta y
 * «Venta asistida» para el resto.
 */
export function canalDe(p: any): string {
  if (p?.routeSale) return 'Venta TAT';
  const nombreCanal = texto(p?.channel?.name);
  const deShopify =
    p?.cliente?.user_add === 'shopify-webhook' ||
    p?.user_add === 'shopify-webhook' ||
    /^SH-/i.test(texto(p?.nroPedidoReferencia)) ||
    /shopify/i.test(nombreCanal);
  if (deShopify) return 'Shopify';
  if (nombreCanal && !/^regular$/i.test(nombreCanal)) return nombreCanal;
  if (/^pos$/i.test(texto(p?.typeOrder))) return 'POS';
  return 'Venta asistida';
}

function nombreCliente(p: any): string {
  const c = p?.cliente || {};
  const completo = [texto(c.nombres_completos), texto(c.apellidos_completos)].filter(Boolean).join(' ');
  return completo || texto(c.razonSocial) || texto(c.nombre) || 'Sin nombre';
}

function transportadorDe(p: any): string {
  const t = p?.transportador;
  if (!t) return '';
  return typeof t === 'string' ? texto(t) : texto(t.nombre || t.name);
}

/** Pasa un pedido ya procesado por la lista a la fila del informe. */
export function filaInforme(p: any, desde: string): FilaInforme {
  const dia = diaColombia(p?.fechaCreacion);
  const semana = dia && desde ? Math.max(1, Math.floor(diasEntre(desde, dia) / 7) + 1) : 1;
  const estadoPago = texto(p?.estadoPago) || 'Sin estado';
  const estadoProceso = texto(p?.estadoProceso) || 'Sin estado';
  const documento = texto(p?.cliente?.documento);
  const clienteNombre = nombreCliente(p);
  const nroFactura = texto(p?.nroFactura) || texto(p?.facturacionElectronica?.invoiceNumber);
  const nroGuia = texto(p?.nroShippingOrder);
  return {
    nroPedido: texto(p?.nroPedido),
    dia,
    fechaEntrega: diaColombia(p?.fechaEntrega),
    semana,
    diaSemana: diaDeLaSemana(dia),
    canal: canalDe(p),
    asesor: texto(p?.asesorAsignado?.name) || 'Sin asesor',
    ciudad: texto(p?.envio?.ciudad) || 'Sin ciudad',
    formaEntrega: texto(p?.formaEntrega) || 'Sin forma de entrega',
    zona: texto(p?.envio?.zonaCobro) || 'Sin zona',
    formaPago: texto(p?.formaDePago) || 'Sin forma de pago',
    estadoPago,
    estadoProceso,
    transportador: transportadorDe(p) || 'Sin transportador',
    clienteClave: documento || clienteNombre.toLowerCase(),
    clienteNombre,
    documento,
    telefono: texto(p?.cliente?.numero_celular_comprador),
    email: texto(p?.cliente?.correo_electronico_comprador),
    direccion: texto(p?.envio?.direccionEntrega),
    horarioEntrega: texto(p?.horarioEntrega),
    validacion: !!p?.validacion,
    bruto: num(p?.totalPedidoSinDescuento),
    descuento: num(p?.totalDescuento),
    envio: num(p?.totalEnvio),
    subtotal: num(p?.subtotal),
    iva: num(p?.totalImpuesto),
    total: num(p?.totalPedididoConDescuento),
    anticipo: num(p?.anticipo),
    saldo: num(p?.faltaPorPagar),
    caido: ESTADOS_CAIDOS.includes(estadoPago),
    despachado: ESTADOS_DESPACHADO.includes(estadoProceso),
    conFactura: !!nroFactura,
    conGuia: !!nroGuia,
    nroFactura,
    nroGuia,
    empacador: texto(typeof p?.empacador === 'string' ? p.empacador : p?.empacador?.name),
    despachador: texto(p?.despachador?.name),
    notas: texto(p?.notasPedido?.notasCliente?.[0]?.nota),
  };
}

function totalesVacios(): Totales {
  return { pedidos: 0, bruto: 0, descuento: 0, envio: 0, subtotal: 0, iva: 0, total: 0, anticipo: 0, saldo: 0 };
}

function sumar(t: Totales, f: FilaInforme): void {
  t.pedidos += 1;
  t.bruto += f.bruto;
  t.descuento += f.descuento;
  t.envio += f.envio;
  t.subtotal += f.subtotal;
  t.iva += f.iva;
  t.total += f.total;
  t.anticipo += f.anticipo;
  t.saldo += f.saldo;
}

export function totalesDe(filas: FilaInforme[]): Totales {
  const t = totalesVacios();
  filas.forEach((f) => sumar(t, f));
  return t;
}

const pct = (a: number, b: number): number => (b > 0 ? a / b : 0);

function completar(clave: string, etiqueta: string, t: Totales, base: Totales, detalle?: string): FilaDesglose {
  return {
    clave,
    etiqueta,
    detalle,
    ...t,
    pctPedidos: pct(t.pedidos, base.pedidos),
    pctVentas: pct(t.total, base.total),
    ticket: t.pedidos > 0 ? t.total / t.pedidos : 0,
  };
}

export interface OpcionesDesglose {
  /** Cómo se ordenan las filas: por total (mayor primero) o por clave (natural). */
  orden?: 'total' | 'clave';
  /** Orden fijo de claves (p. ej. los días de la semana); las demás van al final. */
  ordenFijo?: string[];
  /** Deja las primeras N filas y junta el resto en «Otras». */
  top?: number;
  etiquetaOtras?: string;
  etiqueta?: (clave: string, filas: FilaInforme[]) => string;
  detalle?: (clave: string) => string;
}

/** Tabla por una clave: pedidos, % pedidos, valores, % ventas, ticket, anticipo y saldo, más total. */
export function desglose(filas: FilaInforme[], claveDe: (f: FilaInforme) => string, op: OpcionesDesglose = {}): Desglose {
  const grupos = new Map<string, FilaInforme[]>();
  for (const f of filas) {
    const k = claveDe(f);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(f);
  }
  const base = totalesDe(filas);
  let lista = [...grupos.entries()].map(([k, fs]) =>
    completar(k, op.etiqueta ? op.etiqueta(k, fs) : k, totalesDe(fs), base, op.detalle ? op.detalle(k) : undefined),
  );
  if (op.ordenFijo) {
    const pos = (k: string) => {
      const i = op.ordenFijo!.indexOf(k);
      return i < 0 ? op.ordenFijo!.length : i;
    };
    lista.sort((a, b) => pos(a.clave) - pos(b.clave) || a.clave.localeCompare(b.clave, 'es'));
  } else if (op.orden === 'clave') {
    lista.sort((a, b) => a.clave.localeCompare(b.clave, 'es', { numeric: true }));
  } else {
    lista.sort((a, b) => b.total - a.total || b.pedidos - a.pedidos || a.clave.localeCompare(b.clave, 'es'));
  }
  if (op.top && lista.length > op.top) {
    const resto = lista.slice(op.top);
    const t = totalesVacios();
    for (const r of resto) {
      t.pedidos += r.pedidos;
      t.bruto += r.bruto;
      t.descuento += r.descuento;
      t.envio += r.envio;
      t.subtotal += r.subtotal;
      t.iva += r.iva;
      t.total += r.total;
      t.anticipo += r.anticipo;
      t.saldo += r.saldo;
    }
    lista = [...lista.slice(0, op.top), completar('__otras__', op.etiquetaOtras || 'Otras', t, base)];
  }
  return { filas: lista, total: completar('__total__', 'Total', base, base) };
}

export interface IndicadorResumen {
  indicador: string;
  valor: number | null;
  formato: 'entero' | 'pesos' | 'porcentaje' | 'decimal';
  detalle: string;
  destacado?: boolean;
}

/** Sección 1 del informe: resumen ejecutivo. */
export function resumenEjecutivo(todas: FilaInforme[]): IndicadorResumen[] {
  const validas = todas.filter((f) => !f.caido);
  const caidas = todas.filter((f) => f.caido);
  const t = totalesDe(validas);
  const clientes = new Set(validas.map((f) => f.clienteClave)).size;
  const dias = new Set(validas.map((f) => f.dia).filter(Boolean)).size;
  const conDescuento = validas.filter((f) => f.descuento > 0).length;
  const despachados = validas.filter((f) => f.despachado).length;
  const conFactura = validas.filter((f) => f.conFactura).length;
  const conGuia = validas.filter((f) => f.conGuia).length;
  const n = validas.length;
  return [
    { indicador: 'Pedidos registrados', valor: todas.length, formato: 'entero', detalle: 'Todos los estados' },
    { indicador: 'Pedidos caídos', valor: caidas.length, formato: 'entero', detalle: 'Estado de pago Cancelado, Anulado, Rechazado o Precancelado' },
    { indicador: 'Pedidos válidos', valor: n, formato: 'entero', detalle: 'Base del informe', destacado: true },
    { indicador: 'Tasa de caídos', valor: pct(caidas.length, todas.length), formato: 'porcentaje', detalle: 'Caídos / registrados' },
    { indicador: 'Valor bruto (antes de IVA)', valor: t.bruto, formato: 'pesos', detalle: 'Productos, pedidos válidos' },
    { indicador: 'Descuentos otorgados', valor: t.descuento, formato: 'pesos', detalle: '' },
    { indicador: 'Ingresos por envío', valor: t.envio, formato: 'pesos', detalle: '' },
    { indicador: 'Subtotal (sin IVA)', valor: t.subtotal, formato: 'pesos', detalle: 'Bruto − descuento + envío' },
    { indicador: 'IVA', valor: t.iva, formato: 'pesos', detalle: '' },
    { indicador: 'Total ventas (IVA incluido)', valor: t.total, formato: 'pesos', detalle: 'Indicador principal', destacado: true },
    { indicador: 'Valor de pedidos caídos', valor: totalesDe(caidas).total, formato: 'pesos', detalle: 'Venta perdida' },
    { indicador: 'Ticket promedio (IVA incluido)', valor: n ? t.total / n : 0, formato: 'pesos', detalle: 'Total / pedidos válidos' },
    { indicador: 'Ticket promedio (sin IVA)', valor: n ? t.subtotal / n : 0, formato: 'pesos', detalle: 'Subtotal / pedidos válidos' },
    { indicador: 'Clientes únicos', valor: clientes, formato: 'entero', detalle: 'Por documento' },
    { indicador: 'Pedidos por cliente', valor: clientes ? n / clientes : 0, formato: 'decimal', detalle: 'Frecuencia de compra' },
    { indicador: 'Días con ventas', valor: dias, formato: 'entero', detalle: 'Días con al menos un pedido válido' },
    { indicador: 'Venta promedio por día con ventas', valor: dias ? t.total / dias : 0, formato: 'pesos', detalle: '' },
    { indicador: 'Descuento sobre valor bruto', valor: pct(t.descuento, t.bruto), formato: 'porcentaje', detalle: '' },
    { indicador: 'Pedidos con descuento', valor: conDescuento, formato: 'entero', detalle: '' },
    { indicador: 'Anticipos recibidos', valor: t.anticipo, formato: 'pesos', detalle: 'Pagos no rechazados' },
    { indicador: 'Saldo por pagar (cartera)', valor: t.saldo, formato: 'pesos', detalle: 'Columna «Falta por pagar»' },
    { indicador: '% de ventas pendiente de pago', valor: pct(t.saldo, t.total), formato: 'porcentaje', detalle: '' },
    { indicador: 'Pedidos despachados', valor: despachados, formato: 'entero', detalle: 'Estado de proceso Despachado, Enviado o Entregado' },
    { indicador: '% despachado', valor: pct(despachados, n), formato: 'porcentaje', detalle: '' },
    { indicador: 'Pedidos con factura', valor: conFactura, formato: 'entero', detalle: 'Con número de factura' },
    { indicador: '% facturado', valor: pct(conFactura, n), formato: 'porcentaje', detalle: '' },
    { indicador: 'Pedidos con guía de transporte', valor: conGuia, formato: 'entero', detalle: 'Con número de guía' },
    { indicador: '% con guía', valor: pct(conGuia, n), formato: 'porcentaje', detalle: '' },
  ];
}

export interface SeccionInforme {
  titulo: string;
  columnaClave: string;
  desglose: Desglose;
  /** Muestra la columna «Período» (semanas). */
  conDetalle?: boolean;
  /** Si lleva gráfico, cuál (para buscar su imagen). */
  grafico?: 'semana' | 'diaSemana' | 'asesor' | 'ciudad' | 'diario';
}

export interface Informe {
  empresa: string;
  desde: string;
  hasta: string;
  filas: FilaInforme[];
  validas: FilaInforme[];
  resumen: IndicadorResumen[];
  secciones: SeccionInforme[];
}

/** Arma todo el informe del rango [desde, hasta] (YYYY-MM-DD) con los pedidos ya procesados. */
export function armarInforme(pedidos: any[], empresa: string, desde: string, hasta: string): Informe {
  const filas = (pedidos || []).map((p) => filaInforme(p, desde)).sort((a, b) => a.dia.localeCompare(b.dia) || a.nroPedido.localeCompare(b.nroPedido));
  const validas = filas.filter((f) => !f.caido);
  const periodoSemana = (k: string) => {
    const n = Number(k);
    const ini = sumarDias(desde, (n - 1) * 7);
    let fin = sumarDias(ini, 6);
    if (hasta && fin > hasta) fin = hasta;
    return `${fechaCorta(ini)} a ${fechaCorta(fin)}`;
  };
  const secciones: SeccionInforme[] = [
    {
      titulo: '2. Evolución semanal',
      columnaClave: 'Semana',
      desglose: desglose(validas, (f) => String(f.semana), { orden: 'clave', etiqueta: (k) => `Sem ${k}`, detalle: periodoSemana }),
      conDetalle: true,
      grafico: 'semana',
    },
    {
      titulo: '3. Ventas por día de la semana',
      columnaClave: 'Día',
      desglose: desglose(validas, (f) => f.diaSemana, { ordenFijo: DIAS_SEMANA }),
      grafico: 'diaSemana',
    },
    { titulo: '4. Ventas por canal', columnaClave: 'Canal', desglose: desglose(validas, (f) => f.canal) },
    { titulo: '5. Desempeño por asesor', columnaClave: 'Asesor', desglose: desglose(validas, (f) => f.asesor), grafico: 'asesor' },
    {
      titulo: '6. Top 10 ciudades',
      columnaClave: 'Ciudad',
      desglose: desglose(validas, (f) => f.ciudad, { top: 10, etiquetaOtras: 'Otras ciudades' }),
      grafico: 'ciudad',
    },
    { titulo: '7. Forma de entrega', columnaClave: 'Forma de entrega', desglose: desglose(validas, (f) => f.formaEntrega) },
    { titulo: '8. Zona de entrega', columnaClave: 'Zona', desglose: desglose(validas, (f) => f.zona) },
    { titulo: '9. Forma de pago', columnaClave: 'Forma de pago', desglose: desglose(validas, (f) => f.formaPago) },
    { titulo: '10. Estado de pago (todos los pedidos)', columnaClave: 'Estado de pago', desglose: desglose(filas, (f) => f.estadoPago) },
    { titulo: '11. Estado de proceso (todos los pedidos)', columnaClave: 'Estado de proceso', desglose: desglose(filas, (f) => f.estadoProceso) },
    { titulo: '12. Transportador', columnaClave: 'Transportador', desglose: desglose(validas, (f) => f.transportador) },
    {
      titulo: '13. Top 10 clientes',
      columnaClave: 'Cliente',
      desglose: desglose(validas, (f) => f.clienteClave, {
        top: 10,
        etiquetaOtras: 'Otros clientes',
        etiqueta: (_k, fs) => (fs[0].documento ? `${fs[0].clienteNombre} (${fs[0].documento})` : fs[0].clienteNombre),
      }),
    },
    {
      titulo: '14. Ventas diarias',
      columnaClave: 'Fecha',
      desglose: desglose(validas, (f) => f.dia, { orden: 'clave', etiqueta: (k) => fechaCorta(k) }),
      grafico: 'diario',
    },
  ];
  return { empresa, desde, hasta, filas, validas, resumen: resumenEjecutivo(filas), secciones };
}

/** Nombre de archivo sin caracteres raros: «Informe_ventas_OH-MY-STORE_2026-11-01_2026-11-30». */
export function nombreArchivo(prefijo: string, empresa: string, desde: string, hasta: string): string {
  const limpio = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  return [prefijo, limpio(empresa), desde, hasta].filter(Boolean).join('_');
}
