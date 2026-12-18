/**
 * Alistamiento (picking y packing): lógica pura de las pantallas (openspec/changes/alistamiento-flujo-completo).
 *
 * Carga el archivo TypeScript puro `picking-mensajes.ts` (sin Angular) con el mismo truco
 * de tests/opttia-markdown.test.js y lo prueba con Node. Correr desde la raíz del repo:
 *   node --test tests/picking-packing/picking-mensajes.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync('src/app/components/picking-packing/picking-mensajes.ts', 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 },
}).outputText;
const target = { exports: {} };
new Function('require', 'module', 'exports', compiled)(require, target, target.exports);
const {
  LlavesDeIntento,
  claveDeLinea,
  embalajeDelFormulario,
  erroresDeEmbalaje,
  escaparHtml,
  fechaHaceDias,
  marcaDePicking,
  mensajeDeError,
  productosParaCompletar,
  textoEstadoPedido,
} = target.exports;

const lineas = [
  { productoId: 'P1', nombre: 'Rosa roja', cantidad: 2, idBodega: 'BOD-001' },
  { productoId: 'P2', nombre: 'Girasol', cantidad: 1, idBodega: null },
];

test('el estado del pedido sale en palabras del comercio', () => {
  assert.equal(textoEstadoPedido('ParaDespachar'), 'Para despachar');
  assert.equal(textoEstadoPedido('ProducidoTotalmente'), 'Producido totalmente');
  assert.equal(textoEstadoPedido('Otro'), 'Otro');
  assert.equal(textoEstadoPedido(null), '');
});

test('la marca de la lista dice si está en picking o cuántos faltan', () => {
  assert.equal(marcaDePicking(null), null);
  assert.deepEqual(marcaDePicking({ estado: 'iniciado', faltantes: 0 }), { texto: 'En picking', tono: 'info' });
  assert.deepEqual(marcaDePicking({ estado: 'con_faltantes', faltantes: 1 }), { texto: 'Falta 1 producto', tono: 'warn' });
  assert.deepEqual(marcaDePicking({ estado: 'con_faltantes', faltantes: 3 }), { texto: 'Faltan 3 productos', tono: 'warn' });
});

test('completar: todo recogido, sin faltantes', () => {
  const r = productosParaCompletar(lineas, { 'P1|BOD-001': 2, 'P2|': 1 }, {});
  assert.equal(r.faltantes, 0);
  assert.deepEqual(r.sinMotivo, []);
  assert.deepEqual(r.productos, [
    { productoId: 'P1', idBodega: 'BOD-001', cantidadRecolectada: 2, motivo: '' },
    { productoId: 'P2', idBodega: null, cantidadRecolectada: 1, motivo: '' },
  ]);
});

test('completar: lo que falta pide motivo, y lo recogido se recorta entre 0 y lo pedido', () => {
  const r = productosParaCompletar(lineas, { 'P1|BOD-001': 9, 'P2|': -3 }, {});
  assert.deepEqual(r.productos.map((p) => p.cantidadRecolectada), [2, 0]);
  assert.equal(r.faltantes, 1);
  assert.deepEqual(r.sinMotivo, ['Girasol']);
  const conMotivo = productosParaCompletar(lineas, { 'P1|BOD-001': 1 }, { 'P1|BOD-001': '  roto ', 'P2|': 'agotado' });
  assert.equal(conMotivo.faltantes, 2);
  assert.deepEqual(conMotivo.sinMotivo, []);
  assert.equal(conMotivo.productos[0].motivo, 'roto');
});

test('la clave de una línea es producto + bodega', () => {
  assert.equal(claveDeLinea({ productoId: 'P1', idBodega: 'BOD-001' }), 'P1|BOD-001');
  assert.equal(claveDeLinea({ productoId: 'P1' }), 'P1|');
});

test('el empaque pide de 1 a 500 paquetes; peso y medidas son opcionales pero numéricos', () => {
  assert.deepEqual(erroresDeEmbalaje({ cantidadPaquetes: 1 }), []);
  assert.deepEqual(erroresDeEmbalaje({ cantidadPaquetes: '2', peso: '3.5', alto: '', ancho: 10 }), []);
  assert.equal(erroresDeEmbalaje({ cantidadPaquetes: 0 }).length, 1);
  assert.equal(erroresDeEmbalaje({ cantidadPaquetes: 1.5 }).length, 1);
  assert.equal(erroresDeEmbalaje({ cantidadPaquetes: 501 }).length, 1);
  assert.equal(erroresDeEmbalaje({ cantidadPaquetes: 1, peso: -1 }).length, 1);
  assert.equal(erroresDeEmbalaje({ cantidadPaquetes: 1, largo: 'x' }).length, 1);
});

test('el cuerpo del empaque deja en null lo vacío', () => {
  assert.deepEqual(embalajeDelFormulario({ cantidadPaquetes: '2', peso: '', alto: '', ancho: '', largo: '', observaciones: '  ' }), {
    cantidadPaquetes: 2, peso: null, dimensiones: null, observaciones: null,
  });
  assert.deepEqual(embalajeDelFormulario({ cantidadPaquetes: 1, peso: '1.25', alto: '10', observaciones: 'frágil' }), {
    cantidadPaquetes: 1, peso: 1.25, dimensiones: { alto: 10, ancho: null, largo: null }, observaciones: 'frágil',
  });
});

test('los errores del servidor se explican sin jerga', () => {
  assert.match(mensajeDeError({ status: 409, error: { code: 'YA_EMPACADO', error: 'x' } }), /ya está empacado/);
  assert.match(mensajeDeError({ status: 409, error: { code: 'PICKING_CON_FALTANTES' } }), /faltantes/);
  assert.match(mensajeDeError({ status: 403, error: { code: 'PERMISSION_DENIED' } }), /Roles y permisos/);
  assert.match(mensajeDeError({ status: 403, error: { code: 'FEATURE_DISABLED' } }), /no está activo/);
  assert.equal(mensajeDeError({ status: 400, error: { error: 'Di por qué falta: Rosa' } }), 'Di por qué falta: Rosa');
  assert.match(mensajeDeError({ status: 0 }), /conexión/);
  assert.equal(mensajeDeError({ status: 500, error: { error: 'stack feo' } }, 'Genérico'), 'Genérico');
  assert.equal(mensajeDeError(undefined, 'Genérico'), 'Genérico');
});

test('escaparHtml no deja pasar etiquetas', () => {
  assert.equal(escaparHtml('<b>"x"&\'y\''), '&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;');
  assert.equal(escaparHtml(null), '');
});

test('fechaHaceDias da AAAA-MM-DD', () => {
  const hoy = new Date(2026, 11, 18, 10, 0);
  assert.equal(fechaHaceDias(0, hoy), '2026-12-18');
  assert.equal(fechaHaceDias(30, hoy), '2026-11-18');
});

test('la llave de intento se reusa hasta que sale bien', () => {
  let n = 0;
  const llaves = new LlavesDeIntento(() => `g${++n}`);
  const a = llaves.obtener('packing', 'ped1');
  assert.equal(llaves.obtener('packing', 'ped1'), a, 'un reintento usa la misma llave');
  assert.notEqual(llaves.obtener('packing', 'ped2'), a, 'otro pedido, otra llave');
  assert.notEqual(llaves.obtener('picking', 'ped1', 'firma'), a);
  llaves.olvidar('packing', 'ped1');
  assert.notEqual(llaves.obtener('packing', 'ped1'), a, 'después de salir bien, una llave nueva');
});
