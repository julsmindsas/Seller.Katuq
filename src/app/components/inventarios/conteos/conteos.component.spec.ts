import { ConteosComponent } from './conteos.component';

/**
 * Ticket 1162 (ALMACEN BOMBAS): "Toda la bodega" como criterio de conteo general, y un buscador para
 * encontrar un producto entre cientos de filas. Sin TestBed: solo se necesitan unos pocos campos.
 */
function crearConteos(): any {
  const componente: any = Object.create(ConteosComponent.prototype);
  componente.criterio = 'valor';
  componente.tamano = 25;
  componente.filtro = '';
  componente.criterios = [
    { valor: 'valor', label: 'Lo más valioso' },
    { valor: 'todo', label: 'Toda la bodega' },
  ];
  componente.sesion = {
    id: 'S1',
    lineas: [
      { productoId: 'a1', referencia: 'REF-100', nombre: 'BOMBA SUMERGIBLE 1HP', ubicacion: 'A-01-02', esperado: 3, contado: null },
      { productoId: 'b2', referencia: 'REF-200', nombre: 'TANQUE 500L', ubicacion: 'B-10-01', esperado: 1, contado: null },
      { productoId: 'c3', referencia: 'REF-300', nombre: null, ubicacion: null, esperado: 0, contado: null },
    ],
  };
  return componente;
}

describe('ConteosComponent — conteo general (ticket 1162)', () => {
  it('con un criterio parcial pide cuántos productos y el botón lo dice', () => {
    const componente = crearConteos();

    expect(componente.esConteoGeneral).toBe(false);
    expect(componente.textoBotonArmar).toBe('Armar conteo de 25 productos');
  });

  it('con "Toda la bodega" no hay cantidad que escoger y el botón habla de toda la bodega', () => {
    const componente = crearConteos();
    componente.criterio = 'todo';

    expect(componente.esConteoGeneral).toBe(true);
    expect(componente.textoBotonArmar).toBe('Armar conteo de toda la bodega');
  });

  it('sin texto en el buscador se ven todas las líneas', () => {
    const componente = crearConteos();

    expect(componente.lineasVisibles.length).toBe(3);
  });

  it('el buscador encuentra por nombre, referencia o ubicación, sin importar mayúsculas', () => {
    const componente = crearConteos();

    componente.filtro = 'sumergible';
    expect(componente.lineasVisibles.map((l: any) => l.productoId)).toEqual(['a1']);

    componente.filtro = 'ref-200';
    expect(componente.lineasVisibles.map((l: any) => l.productoId)).toEqual(['b2']);

    componente.filtro = 'b-10';
    expect(componente.lineasVisibles.map((l: any) => l.productoId)).toEqual(['b2']);
  });

  it('filtrar no cambia las líneas del conteo: lo contado en una fila oculta se conserva', () => {
    const componente = crearConteos();
    componente.sesion.lineas[0].contado = 7;

    componente.filtro = 'tanque';
    expect(componente.lineasVisibles.length).toBe(1);
    expect(componente.sesion.lineas.length).toBe(3);
    expect(componente.sesion.lineas[0].contado).toBe(7);
  });

  it('una línea sin nombre ni ubicación no rompe el buscador', () => {
    const componente = crearConteos();
    componente.filtro = 'ref-300';

    expect(componente.lineasVisibles.map((l: any) => l.productoId)).toEqual(['c3']);
  });

  it('el criterio "todo" figura entre las opciones con su etiqueta', () => {
    const componente = crearConteos();

    expect(componente.etiquetaCriterio('todo')).toBe('Toda la bodega');
  });
});

/** Ticket 1690 (ALMACEN BOMBAS): filtrar el conteo por marca, categoría y subcategoría. */
function crearConteoConFamilias(): any {
  const componente = crearConteos();
  componente.filtroMarca = '';
  componente.filtroCategoria = '';
  componente.filtroSubcategoria = '';
  componente.sesion.lineas = [
    { productoId: 'a1', nombre: 'MOTOBOMBA 2"', marca: 'GOULDS', categoria: 'BOMBAS', subcategoria: 'Motobomba', esperado: 1, contado: null },
    { productoId: 'b2', nombre: 'BOMBA SUMERGIBLE', marca: 'Almacen Bombas', categoria: 'BOMBAS', subcategoria: 'Bomba', esperado: 2, contado: null },
    { productoId: 'c3', nombre: 'MOTOR 7.5HP', marca: 'Almacen Bombas', categoria: 'MOTORES', subcategoria: 'Eléctrico TC', esperado: 1, contado: null },
    { productoId: 'd4', nombre: 'IMPULSOR', marca: null, categoria: null, subcategoria: null, esperado: 4, contado: null },
  ];
  return componente;
}

describe('ConteosComponent — filtros por marca y familia (ticket 1690)', () => {
  const ids = (c: any) => c.lineasVisibles.map((l: any) => l.productoId);

  it('las opciones salen de las líneas del conteo, con cuántos productos y una opción para los que no tienen el dato', () => {
    const c = crearConteoConFamilias();

    expect(c.opcionesCategoria.map((o: any) => `${o.etiqueta}:${o.n}`)).toEqual(['BOMBAS:2', 'MOTORES:1', 'Sin categoría:1']);
    expect(c.opcionesMarca.map((o: any) => o.etiqueta)).toEqual(['Almacen Bombas', 'GOULDS', 'Sin marca']);
  });

  it('la subcategoría solo ofrece las de la categoría escogida', () => {
    const c = crearConteoConFamilias();
    expect(c.opcionesSubcategoria).toEqual([]);

    c.filtroCategoria = 'BOMBAS';
    expect(c.opcionesSubcategoria.map((o: any) => o.etiqueta)).toEqual(['Bomba', 'Motobomba']);
  });

  it('filtra por categoría, subcategoría, marca y «sin dato», combinado con el buscador', () => {
    const c = crearConteoConFamilias();

    c.filtroCategoria = 'BOMBAS';
    expect(ids(c)).toEqual(['a1', 'b2']);

    c.filtroSubcategoria = 'Motobomba';
    expect(ids(c)).toEqual(['a1']);

    c.filtroSubcategoria = '';
    c.filtroMarca = 'Almacen Bombas';
    expect(ids(c)).toEqual(['b2']);

    c.limpiarFiltros();
    c.filtroCategoria = c.opcionesCategoria[c.opcionesCategoria.length - 1].valor; // «Sin categoría»
    expect(ids(c)).toEqual(['d4']);

    c.limpiarFiltros();
    c.filtroMarca = 'Almacen Bombas';
    c.filtro = 'motor';
    expect(ids(c)).toEqual(['c3']);
  });

  it('cambiar la categoría limpia la subcategoría y filtrar no toca lo contado', () => {
    const c = crearConteoConFamilias();
    c.sesion.lineas[2].contado = 3;
    c.filtroCategoria = 'BOMBAS';
    c.filtroSubcategoria = 'Bomba';

    c.filtroCategoria = 'MOTORES';
    c.alCambiarCategoria();
    expect(c.filtroSubcategoria).toBe('');
    expect(ids(c)).toEqual(['c3']);
    expect(c.sesion.lineas.length).toBe(4);
    expect(c.sesion.lineas[2].contado).toBe(3);
    expect(c.hayFiltros).toBe(true);

    c.limpiarFiltros();
    expect(c.hayFiltros).toBe(false);
    expect(ids(c).length).toBe(4);
  });
});
