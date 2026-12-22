import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { from } from 'rxjs';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import {
  AccionAsignacion,
  CondicionesProveedor,
  FilaAsignacionProveedor,
  FilaProductoProveedores,
  FiltrosProductosProveedores,
  InventarioService,
  PasoAsignacion,
  Proveedor,
  ProveedorDeProducto,
  ResultadoAsignacionMasiva,
} from '../../../shared/services/inventarios/inventario.service';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { ProductCostsService } from '../../../shared/services/lista-precios/product-costs.service';
import { colorDeAvatar, inicialDe } from '../compras-avatar';

/** Columnas del Excel: las mismas para exportar e importar. */
const COL_REFERENCIA = 'Referencia';
const COL_PRODUCTO = 'Producto';
const COL_PRINCIPAL = 'Proveedor principal';
const COL_SECUNDARIOS = 'Proveedores secundarios';

/** Segunda hoja (D-876): una fila por producto y proveedor, con sus condiciones. */
const HOJA_CONDICIONES = 'Costos y condiciones';
const COL_PROVEEDOR = 'Proveedor';
const COL_ROL = 'Principal';
const COL_REF_PROVEEDOR = 'Referencia del proveedor';
const COL_COSTO = 'Costo sin IVA';
const COL_MONEDA = 'Moneda';
const COL_TASA = 'Tasa de cambio';
const COL_IVA = 'IVA %';
const COL_MINIMO = 'Cantidad mínima';
const COL_DIAS = 'Días de entrega';
const COL_FECHA = 'Fecha del último costo';
/** Productos por envío al importar: el servidor los guarda uno por uno. */
const PRODUCTOS_POR_TANDA = 100;

const TEXTO_ACCION: Record<AccionAsignacion, string> = {
  agregar: 'Se agrega',
  agregar_principal: 'Se agrega como principal',
  cambiar_principal: 'Pasa a principal',
  actualizar: 'Se actualizan sus condiciones',
  ya_estaba: 'Ya estaba así',
  error: 'No se puede',
};

const TEXTO_ERROR: Record<string, string> = {
  PRODUCTO_NO_EXISTE: 'No hay un producto con esa referencia',
  REFERENCIA_REPETIDA: 'Hay varios productos con esa referencia',
  FALTA_PRODUCTO: 'Falta la referencia',
  PROVEEDOR_NO_EXISTE: 'Ese proveedor no está en Compras › Proveedores',
  PROVEEDOR_REPETIDO: 'Hay dos proveedores que se llaman así; use el NIT',
  PROVEEDOR_INACTIVO: 'El proveedor está inactivo',
  FALTA_PROVEEDOR: 'Falta el proveedor',
};

/**
 * Productos y proveedores (D-826, ticket 1707).
 *
 * Quién surte cada producto: un principal y, si hace falta, secundarios. Vive sobre la
 * relación producto–proveedor de Compras V2 (D-626), la misma que usa «Qué comprar» para
 * saber a quién pedirle; no toca el producto, su costo ni su inventario.
 */
@Component({
  selector: 'app-productos-proveedores',
  templateUrl: './productos-proveedores.component.html',
  styleUrls: ['./productos-proveedores.component.scss'],
})
export class ProductosProveedoresComponent implements OnInit {
  v2 = false;
  cargando = false;
  trabajando = false;
  error: string | null = null;

  proveedores: Proveedor[] = [];
  filas: FilaProductoProveedores[] = [];
  total = 0;
  /** Ticket 1733: solo quien puede ver costos recibe el costo de compra y se le ofrece pasarlo al producto. */
  puedeVerCostos = false;

  // Filtros
  busqueda = '';
  categoria = '';
  marca = '';
  marcas: string[] = [];
  estado: '' | 'activos' | 'inactivos' = '';
  proveedorFiltro = '';
  rolFiltro: 'cualquiera' | 'principal' = 'cualquiera';
  sinProveedor = false;
  offset = 0;
  readonly tamanos = [10, 25, 50];
  limite = 10;

  // Selección y asignación masiva
  seleccion = new Set<string>();
  proveedorMasivo = '';
  rolMasivo: 'principal' | 'secundario' = 'principal';

  // Fila donde se está agregando un proveedor
  agregandoEn: string | null = null;
  proveedorParaAgregar = '';

  /** Producto con la comparación de proveedores abierta (D-876). */
  comparando: string | null = null;

  // Importación
  importacion: { archivo: string; filas: FilaAsignacionProveedor[]; filaExcel: (number | string)[]; resultado: ResultadoAsignacionMasiva } | null = null;

  inicial = inicialDe;
  colorAvatar = colorDeAvatar;
  textoAccion = TEXTO_ACCION;

  constructor(
    private inventarioService: InventarioService,
    private features: CompanyFeaturesService,
    private costosService: ProductCostsService,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    this.v2 = this.features.isEnabled('comprasV2');
    if (!this.v2) return;
    // Desde la ficha del proveedor: «Ver productos».
    this.proveedorFiltro = this.route.snapshot.queryParamMap.get('proveedor') || '';
    this.inventarioService.listarProveedores().subscribe({
      next: (r) => { this.proveedores = r.proveedores || []; },
      error: () => { this.proveedores = []; },
    });
    this.cargar();
  }

  private filtros(extra: Partial<FiltrosProductosProveedores> = {}): FiltrosProductosProveedores {
    return {
      q: this.busqueda.trim(),
      categoria: this.categoria.trim(),
      marca: this.marca,
      estado: this.estado,
      proveedorId: this.sinProveedor ? '' : this.proveedorFiltro,
      rol: this.rolFiltro,
      sinProveedor: this.sinProveedor,
      offset: this.offset,
      limite: this.limite,
      ...extra,
    };
  }

  cargar(): void {
    this.cargando = true;
    this.error = null;
    this.inventarioService.productosConProveedores(this.filtros()).subscribe({
      next: (r) => {
        this.filas = r.filas || [];
        this.total = r.total || 0;
        this.marcas = r.marcas || this.marcas;
        this.puedeVerCostos = r.puedeVerCostos === true;
        this.cargando = false;
      },
      error: (err) => {
        this.error = err?.error?.error === 'FEATURE_DISABLED'
          ? 'Esta pantalla necesita Compras V2. Escríbenos por soporte para activarla.'
          : err?.error?.message || 'No se pudieron cargar los productos.';
        this.cargando = false;
      },
    });
  }

  buscar(): void {
    this.offset = 0;
    this.seleccion.clear();
    this.cargar();
  }

  limpiarFiltros(): void {
    this.busqueda = '';
    this.categoria = '';
    this.marca = '';
    this.estado = '';
    this.proveedorFiltro = '';
    this.rolFiltro = 'cualquiera';
    this.sinProveedor = false;
    this.buscar();
  }

  get paginaActual(): number {
    return Math.floor(this.offset / this.limite) + 1;
  }

  get paginas(): number {
    return Math.max(1, Math.ceil(this.total / this.limite));
  }

  /** Números que se pintan: la primera, la última y las vecinas de la actual. 0 = puntos suspensivos. */
  numeros(actual: number, total: number): number[] {
    const visibles = Array.from({ length: total }, (_, i) => i + 1).filter((n) => n === 1 || n === total || Math.abs(n - actual) <= 1);
    return visibles.reduce<number[]>((a, n) => (a.length && n - a[a.length - 1] > 1 ? [...a, 0, n] : [...a, n]), []);
  }

  cambiarTamano(): void {
    this.offset = 0;
    this.comparando = null;
    this.cargar();
  }

  irA(pagina: number): void {
    if (pagina < 1 || pagina > this.paginas) return;
    this.offset = (pagina - 1) * this.limite;
    this.comparando = null;
    this.cargar();
  }

  // ---------- selección ----------

  alternar(fila: FilaProductoProveedores): void {
    if (this.seleccion.has(fila.productoId)) this.seleccion.delete(fila.productoId);
    else this.seleccion.add(fila.productoId);
  }

  get todaLaPaginaElegida(): boolean {
    return this.filas.length > 0 && this.filas.every((f) => this.seleccion.has(f.productoId));
  }

  alternarPagina(): void {
    const marcar = !this.todaLaPaginaElegida;
    this.filas.forEach((f) => (marcar ? this.seleccion.add(f.productoId) : this.seleccion.delete(f.productoId)));
  }

  // ---------- acciones por fila ----------

  /** Las marcas vienen en minúsculas del índice de búsqueda. */
  enTitulo(t: string): string {
    return t.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  }

  porProducto(_: number, fila: FilaProductoProveedores): string { return fila.productoId; }

  comparar(fila: FilaProductoProveedores): void {
    this.comparando = this.comparando === fila.productoId ? null : fila.productoId;
  }

  abrirAgregar(fila: FilaProductoProveedores): void {
    this.agregandoEn = fila.productoId;
    this.proveedorParaAgregar = '';
  }

  /** Proveedores que la fila todavía no tiene. */
  disponiblesPara(fila: FilaProductoProveedores): Proveedor[] {
    const tiene = new Set([fila.principal, ...fila.secundarios].filter(Boolean).map((p) => (p as ProveedorDeProducto).proveedorId));
    return this.proveedores.filter((p) => !tiene.has(p.id));
  }

  agregar(fila: FilaProductoProveedores): void {
    if (!this.proveedorParaAgregar) return;
    this.trabajando = true;
    this.inventarioService
      .asignarProveedorAProducto({ productoId: fila.productoId, proveedorId: this.proveedorParaAgregar })
      .subscribe({
        next: () => {
          this.trabajando = false;
          this.agregandoEn = null;
          this.cargar();
        },
        error: (err) => this.fallo(err, 'No se pudo agregar el proveedor.'),
      });
  }

  /** Cuánto cuesta comprarle al proveedor, si se le puede ofrecer al producto: hay permiso de costos y el proveedor tiene uno. */
  private costoParaOfrecer(proveedor: ProveedorDeProducto): number | null {
    const costo = Number(proveedor.costoCompra);
    return this.puedeVerCostos && Number.isFinite(costo) && costo > 0 ? costo : null;
  }

  private pesos(valor: number): string {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(valor);
  }

  private esc(texto: string | null | undefined): string {
    return String(texto ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  }

  /**
   * Cambia el proveedor principal. Si el nuevo tiene costo de compra y quien lo hace puede ver costos, pregunta
   * antes si el costo del producto pasa a ser ese (ticket 1733). Son dos pasos: primero el principal y después el
   * costo, que va por la misma ruta de siempre (Lista de precios › Costos), con su historial. Si el segundo falla,
   * el principal ya quedó cambiado y se le dice claro al comercio.
   */
  async hacerPrincipal(fila: FilaProductoProveedores, proveedor: ProveedorDeProducto): Promise<void> {
    const costo = this.costoParaOfrecer(proveedor);
    const anterior = this.esc(fila.principal?.proveedorNombre || 'El actual');
    const nuevo = this.esc(proveedor.proveedorNombre);
    const sinCostoNuevo = this.puedeVerCostos && costo === null;
    const r = await Swal.fire({
      title: `¿${nuevo} pasa a ser el principal?`,
      html: costo !== null
        ? `<p style="margin:0 0 8px">${anterior} queda como secundario.</p>` +
          `<p style="margin:0 0 8px">El costo de compra de ${nuevo} es <b>${this.pesos(costo)}</b>.</p>` +
          '<p style="margin:0">¿Quieres que ese sea también el costo del producto?</p>'
        : `<p style="margin:0 0 8px">${anterior} queda como secundario.</p>` +
          `<p style="margin:0">${sinCostoNuevo ? `${nuevo} no tiene costo de compra registrado, así que el` : 'El'} costo del producto no cambia.</p>`,
      icon: 'question',
      showCancelButton: true,
      showDenyButton: costo !== null,
      confirmButtonText: costo !== null ? 'Sí, y cambiar el costo' : 'Sí, hacerlo principal',
      denyButtonText: 'Solo el principal',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#5F3FE0',
      denyButtonColor: '#6B6788',
    });
    if (r.isDismissed) return;
    const cambiarCosto = costo !== null && r.isConfirmed;
    this.trabajando = true;
    this.inventarioService.marcarProveedorPrincipal(fila.productoId, proveedor.proveedorId).subscribe({
      next: () => {
        if (!cambiarCosto || costo === null) { this.trabajando = false; this.cargar(); return; }
        this.costosService.updateProductCost(fila.productoId, { costoUnitario: costo, fuente: 'proveedor_principal' }).subscribe({
          next: (res) => {
            this.trabajando = false;
            this.cargar();
            Swal.fire({
              toast: true,
              position: 'top-end',
              icon: 'success',
              title: res.delta === 0
                ? `Listo. El costo del producto ya era ${this.pesos(costo)}.`
                : `Listo. El costo del producto pasó de ${this.pesos(res.costoAnterior)} a ${this.pesos(res.costoNuevo)}.`,
              showConfirmButton: false,
              timer: 4500,
            });
          },
          error: () => {
            this.trabajando = false;
            this.cargar();
            Swal.fire({
              icon: 'warning',
              title: 'El principal cambió, pero el costo no',
              text: `${proveedor.proveedorNombre} ya es el proveedor principal, pero no se pudo cambiar el costo del producto. Puedes cambiarlo en Lista de precios, pestaña Costos.`,
              confirmButtonColor: '#5F3FE0',
            });
          },
        });
      },
      error: (err) => this.fallo(err, 'No se pudo cambiar el principal.'),
    });
  }

  async quitar(fila: FilaProductoProveedores, proveedor: ProveedorDeProducto): Promise<void> {
    if (proveedor.esPrincipal && fila.secundarios.length > 0) {
      await Swal.fire({
        icon: 'info',
        title: 'Primero elige otro principal',
        text: 'Un producto con proveedores siempre tiene uno principal. Marca otro como principal y luego quita este.',
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    const r = await Swal.fire({
      title: `¿Quitar a ${proveedor.proveedorNombre} de este producto?`,
      text: 'Solo se quita la relación; el proveedor y el producto siguen igual.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Quitar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d33',
    });
    if (!r.isConfirmed) return;
    this.trabajando = true;
    this.inventarioService.quitarProveedorDeProducto(fila.productoId, proveedor.proveedorId).subscribe({
      next: () => { this.trabajando = false; this.cargar(); },
      error: (err) => this.fallo(err, 'No se pudo quitar el proveedor.'),
    });
  }

  // ---------- asignación masiva ----------

  asignarSeleccion(): void {
    if (!this.proveedorMasivo || this.seleccion.size === 0) return;
    const filas: FilaAsignacionProveedor[] = [...this.seleccion].map((productoId) => ({
      productoId,
      proveedorId: this.proveedorMasivo,
      rol: this.rolMasivo,
    }));
    this.simularYConfirmar(filas, `${this.seleccion.size} producto(s) elegidos`, () => this.seleccion.clear());
  }

  private simularYConfirmar(filas: FilaAsignacionProveedor[], origen: string, alTerminar?: () => void): void {
    this.trabajando = true;
    from(this.enviarPorTandas(filas, true)).subscribe({
      next: async (sim) => {
        this.trabajando = false;
        const cambios = sim.plan.filter((p) => p.accion !== 'ya_estaba' && p.accion !== 'error').length;
        const r = await Swal.fire({
          title: cambios ? `Se van a cambiar ${sim.productos} producto(s)` : 'No hay nada que cambiar',
          html: this.resumenHtml(sim, origen),
          icon: cambios ? 'question' : 'info',
          showCancelButton: cambios > 0,
          confirmButtonText: cambios ? 'Aplicar' : 'Entendido',
          cancelButtonText: 'Cancelar',
          confirmButtonColor: '#5F3FE0',
        });
        if (!cambios || !r.isConfirmed) return;
        this.aplicar(filas, alTerminar);
      },
      error: (err) => this.fallo(err, 'No se pudo revisar la asignación.'),
    });
  }

  private aplicar(filas: FilaAsignacionProveedor[], alTerminar?: () => void): void {
    this.trabajando = true;
    from(this.enviarPorTandas(filas, false)).subscribe({
      next: (res) => {
        this.trabajando = false;
        this.importacion = null;
        alTerminar?.();
        Swal.fire({
          icon: res.fallidos ? 'warning' : 'success',
          title: res.fallidos ? `Listo, con ${res.fallidos} fila(s) que no se pudieron aplicar` : 'Proveedores asignados',
          confirmButtonColor: '#5F3FE0',
        });
        this.cargar();
      },
      error: (err) => this.fallo(err, 'No se pudo aplicar la asignación.'),
    });
  }

  /**
   * Envía la asignación en tandas de productos y junta los resultados, para que un archivo con todo el
   * catálogo no pase del tope del servidor. Las filas de un mismo producto van siempre en la misma tanda.
   */
  private async enviarPorTandas(filas: FilaAsignacionProveedor[], simular: boolean): Promise<ResultadoAsignacionMasiva> {
    const porProducto = new Map<string, number[]>();
    filas.forEach((f, i) => {
      const clave = f.productoId || String(f.referencia || '').trim().toLowerCase();
      porProducto.set(clave, [...(porProducto.get(clave) || []), i]);
    });
    const grupos = [...porProducto.values()];
    const total: ResultadoAsignacionMasiva = {
      simulado: simular, productos: 0, fallidos: 0, plan: [],
      resumen: { agregar: 0, agregar_principal: 0, cambiar_principal: 0, actualizar: 0, ya_estaba: 0, error: 0 },
    };
    for (let g = 0; g < grupos.length; g += PRODUCTOS_POR_TANDA) {
      const indices = grupos.slice(g, g + PRODUCTOS_POR_TANDA).reduce((a, b) => a.concat(b), []);
      const enviar = this.inventarioService.asignarProveedoresMasivo(indices.map((i) => filas[i]), simular);
      let r: ResultadoAsignacionMasiva;
      try {
        r = await enviar.toPromise() as ResultadoAsignacionMasiva;
      } catch (err: any) {
        // Lo de las tandas anteriores ya quedó guardado: se dice cuánto, y repetir el archivo es seguro.
        if (!simular && g > 0) {
          this.cargar();
          throw { error: { message: `Se guardaron ${g} de ${grupos.length} productos y luego falló. Vuelve a importar el mismo archivo para completar el resto.` } };
        }
        throw err;
      }
      total.productos += r.productos;
      total.fallidos = (total.fallidos || 0) + (r.fallidos || 0);
      (Object.keys(total.resumen) as AccionAsignacion[]).forEach((k) => { total.resumen[k] += r.resumen[k] || 0; });
      total.plan.push(...r.plan.map((p) => ({ ...p, fila: indices[p.fila - 1] + 1 })));
    }
    total.plan.sort((a, b) => a.fila - b.fila);
    return total;
  }

  private resumenHtml(sim: ResultadoAsignacionMasiva, origen: string): string {
    const r = sim.resumen;
    const linea = (n: number, texto: string) => (n ? `<li><b>${n}</b> ${texto}</li>` : '');
    return `<p style="margin:0 0 8px">${origen}</p><ul style="text-align:left;margin:0;padding-left:18px">` +
      linea(r.agregar, 'proveedor(es) se agregan') +
      linea(r.agregar_principal, 'se agregan como principal') +
      linea(r.cambiar_principal, 'pasan a principal') +
      linea(r.ya_estaba, 'ya estaban así') +
      linea(r.error, 'fila(s) con error (no se aplican)') +
      '</ul><p style="margin:10px 0 0;font-size:12px;color:#777">Nada se quita y el costo de los productos no cambia.</p>';
  }

  // ---------- Excel ----------

  exportar(): void {
    this.trabajando = true;
    this.inventarioService.productosConProveedores(this.filtros({ offset: 0, limite: 5000 })).subscribe({
      next: (r) => {
        this.trabajando = false;
        const datos = (r.filas || []).map((f) => ({
          [COL_REFERENCIA]: f.referencia || '',
          [COL_PRODUCTO]: f.nombre || '',
          [COL_PRINCIPAL]: f.principal?.proveedorNombre || '',
          [COL_SECUNDARIOS]: f.secundarios.map((s) => s.proveedorNombre).filter(Boolean).join('; '),
        }));
        const condiciones = this.hojaDeCondiciones(r.filas || [], r.puedeVerCostos === true);
        const ws = XLSX.utils.json_to_sheet(datos, { header: [COL_REFERENCIA, COL_PRODUCTO, COL_PRINCIPAL, COL_SECUNDARIOS] });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Productos y proveedores');
        XLSX.utils.book_append_sheet(wb, condiciones, HOJA_CONDICIONES);
        XLSX.writeFile(wb, `productos-y-proveedores-${new Date().toISOString().slice(0, 10)}.xlsx`);
        if (r.total > (r.filas || []).length) {
          Swal.fire({ icon: 'info', title: `Se exportaron ${r.filas.length} de ${r.total}`, text: 'Filtra la lista para exportar el resto.', confirmButtonColor: '#5F3FE0' });
        }
      },
      error: (err) => this.fallo(err, 'No se pudo exportar.'),
    });
  }

  /** Lee el Excel (mismas columnas que la exportación) y muestra qué cambiaría, sin escribir. */
  importar(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files && input.files[0];
    input.value = '';
    if (!archivo) return;
    // Un CSV se lee como texto UTF-8: leído como binario, «Guía» llega como «GuÃ­a» y el proveedor no casa.
    const esCsv = /\.csv$/i.test(archivo.name);
    const lector = new FileReader();
    lector.onload = () => {
      try {
        const libro = esCsv
          ? XLSX.read(String(lector.result || '').replace(/^﻿/, ''), { type: 'string' })
          : XLSX.read(lector.result, { type: 'array' });
        const leer = (nombre: string) => XLSX.utils.sheet_to_json<Record<string, unknown>>(libro.Sheets[nombre], { defval: '' });
        const hojaCondiciones = libro.SheetNames.find((n) => n.trim().toLowerCase() === HOJA_CONDICIONES.toLowerCase());
        const principales = libro.SheetNames[0] === hojaCondiciones ? { filas: [], filaExcel: [] } : this.filasDelExcel(leer(libro.SheetNames[0]));
        // Las condiciones van después: primero queda quién es el principal y luego su costo.
        const condiciones = hojaCondiciones ? this.filasDeCondiciones(leer(hojaCondiciones)) : { filas: [], filaExcel: [] };
        const filas = [...principales.filas, ...condiciones.filas];
        const filaExcel = [...principales.filaExcel, ...condiciones.filaExcel];
        if (filas.length === 0) {
          Swal.fire({
            icon: 'warning',
            title: 'El archivo no trae proveedores para asignar',
            text: `Usa las columnas «${COL_REFERENCIA}», «${COL_PRINCIPAL}» y «${COL_SECUNDARIOS}», o la hoja «${HOJA_CONDICIONES}» (la exportación sirve de plantilla).`,
            confirmButtonColor: '#5F3FE0',
          });
          return;
        }
        this.trabajando = true;
        from(this.enviarPorTandas(filas, true)).subscribe({
          next: (resultado) => {
            this.trabajando = false;
            this.paginaRevision = 1;
            this.importacion = { archivo: archivo.name, filas, filaExcel, resultado };
          },
          error: (err) => this.fallo(err, 'No se pudo revisar el archivo.'),
        });
      } catch {
        Swal.fire({ icon: 'error', title: 'No se pudo leer el archivo', text: 'Debe ser un Excel (.xlsx) o un CSV.', confirmButtonColor: '#5F3FE0' });
      }
    };
    if (esCsv) lector.readAsText(archivo, 'utf-8');
    else lector.readAsArrayBuffer(archivo);
  }

  /**
   * Una fila de asignación por proveedor: el principal primero; los secundarios separados por «;» o «,».
   * `filaExcel[i]` es la fila del archivo de donde salió la asignación i (la 1 es el encabezado).
   */
  private filasDelExcel(registros: Record<string, unknown>[]): { filas: FilaAsignacionProveedor[]; filaExcel: (number | string)[] } {
    const valor = (r: Record<string, unknown>, columna: string): string => {
      const clave = Object.keys(r).find((k) => k.trim().toLowerCase() === columna.toLowerCase());
      return clave ? String(r[clave] ?? '').trim() : '';
    };
    const filas: FilaAsignacionProveedor[] = [];
    const filaExcel: number[] = [];
    registros.forEach((r, i) => {
      const referencia = valor(r, COL_REFERENCIA);
      if (!referencia) return;
      const agregar = (fila: FilaAsignacionProveedor) => { filas.push(fila); filaExcel.push(i + 2); };
      const principal = valor(r, COL_PRINCIPAL);
      if (principal) agregar({ referencia, proveedor: principal, rol: 'principal' });
      valor(r, COL_SECUNDARIOS)
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((proveedor) => agregar({ referencia, proveedor, rol: 'secundario' }));
    });
    return { filas, filaExcel };
  }

  /** Hoja 2 del Excel: lo que cobra cada proveedor. Los costos solo salen si la sesión puede verlos. */
  private hojaDeCondiciones(filas: FilaProductoProveedores[], conCostos: boolean): XLSX.WorkSheet {
    const columnas = [COL_REFERENCIA, COL_PRODUCTO, COL_PROVEEDOR, COL_ROL, COL_REF_PROVEEDOR,
      ...(conCostos ? [COL_COSTO, COL_MONEDA, COL_TASA] : []), COL_IVA, COL_MINIMO, COL_DIAS, ...(conCostos ? [COL_FECHA] : [])];
    const datos: Record<string, unknown>[] = [];
    for (const f of filas) {
      for (const p of [f.principal, ...f.secundarios]) {
        if (!p) continue;
        datos.push({
          [COL_REFERENCIA]: f.referencia || '',
          [COL_PRODUCTO]: f.nombre || '',
          [COL_PROVEEDOR]: p.proveedorNombre || '',
          [COL_ROL]: p.esPrincipal ? 'Sí' : 'No',
          [COL_REF_PROVEEDOR]: p.referenciaProveedor || '',
          [COL_IVA]: p.ivaCompra ?? '',
          [COL_MINIMO]: p.pedidoMinimo || '',
          [COL_DIAS]: p.diasEntrega ?? '',
          ...(conCostos ? {
            [COL_COSTO]: (p.moneda === 'USD' ? p.costoMoneda : p.costoCompra) || '',
            [COL_MONEDA]: p.moneda || 'COP',
            [COL_TASA]: p.tasaCambio ?? '',
            [COL_FECHA]: p.costoActualizadoEn ? p.costoActualizadoEn.slice(0, 10) : '',
          } : {}),
        });
      }
    }
    return XLSX.utils.json_to_sheet(datos, { header: columnas });
  }

  /**
   * Lee la hoja de condiciones. Las celdas vacías no cambian nada. «Principal» y la fecha son solo para leer:
   * el principal se cambia en la primera hoja y la fecha la pone Katuq.
   */
  private filasDeCondiciones(registros: Record<string, unknown>[]): { filas: FilaAsignacionProveedor[]; filaExcel: string[] } {
    const filas: FilaAsignacionProveedor[] = [];
    const filaExcel: string[] = [];
    registros.forEach((r, i) => {
      const crudo = (columna: string): unknown => {
        const clave = Object.keys(r).find((k) => k.trim().toLowerCase() === columna.toLowerCase());
        return clave ? r[clave] : '';
      };
      const texto = (columna: string) => String(crudo(columna) ?? '').trim();
      // Un número de Excel llega como número; uno escrito como texto, «1.250.000,50» o «19 %».
      const numero = (columna: string): number | undefined => {
        const v = crudo(columna);
        if (typeof v === 'number') return v;
        const t = String(v ?? '').replace(/[^\d.,-]/g, '');
        if (!t) return String(v ?? '').trim() ? NaN : undefined;
        if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
        return Number(/^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
      };
      const referencia = texto(COL_REFERENCIA);
      const proveedor = texto(COL_PROVEEDOR);
      if (!referencia || !proveedor) return;
      const costo = numero(COL_COSTO);
      const datos: CondicionesProveedor = {};
      if (texto(COL_REF_PROVEEDOR)) datos.referenciaProveedor = texto(COL_REF_PROVEEDOR);
      if (costo !== undefined) {
        const moneda = texto(COL_MONEDA).toUpperCase() || 'COP';
        if (moneda === 'USD') Object.assign(datos, { moneda, costoMoneda: costo, tasaCambio: numero(COL_TASA) });
        else Object.assign(datos, { moneda, costoCompra: costo });
      }
      if (numero(COL_IVA) !== undefined) datos.ivaCompra = numero(COL_IVA);
      if (numero(COL_MINIMO) !== undefined) datos.pedidoMinimo = numero(COL_MINIMO);
      if (numero(COL_DIAS) !== undefined) datos.diasEntrega = numero(COL_DIAS);
      filas.push({ referencia, proveedor, rol: 'secundario', ...(Object.keys(datos).length ? { datos: this.sinNaN(datos) } : {}) });
      filaExcel.push(`${i + 2} (costos)`);
    });
    return { filas, filaExcel };
  }

  /** Un número mal escrito viaja como texto para que el servidor lo rechace y la fila salga con su error. */
  private sinNaN(datos: CondicionesProveedor): CondicionesProveedor {
    return Object.entries(datos).reduce((a, [k, v]) => ({ ...a, [k]: typeof v === 'number' && isNaN(v) ? 'no es un número' : v }), {});
  }

  /** Productos cuyo costo cambiaría al importar, porque el archivo trae otro costo para su proveedor principal. */
  get costosQueCambian(): number {
    return new Set((this.importacion?.resultado.plan || []).filter((p) => p.cambiaCosto && p.quedaPrincipal && p.accion !== 'error').map((p) => p.productoId)).size;
  }

  /** La fila del archivo de donde salió un paso del plan. */
  filaDelArchivo(paso: PasoAsignacion): number | string {
    return this.importacion?.filaExcel[paso.fila - 1] ?? paso.fila;
  }

  get pasosVisibles(): PasoAsignacion[] {
    return (this.importacion?.resultado.plan || []).filter((p) => p.accion !== 'ya_estaba');
  }

  readonly porRevision = 10;
  paginaRevision = 1;

  /** Los errores primero: son lo que hay que mirar. */
  get pasosDePagina(): PasoAsignacion[] {
    const pasos = this.pasosVisibles;
    const orden = [...pasos.filter((p) => p.accion === 'error'), ...pasos.filter((p) => p.accion !== 'error')];
    return orden.slice((this.paginaRevision - 1) * this.porRevision, this.paginaRevision * this.porRevision);
  }

  get paginasRevision(): number {
    return Math.max(1, Math.ceil(this.pasosVisibles.length / this.porRevision));
  }

  irARevision(pagina: number): void {
    if (pagina >= 1 && pagina <= this.paginasRevision) this.paginaRevision = pagina;
  }

  get cambiosImportacion(): number {
    return (this.importacion?.resultado.plan || []).filter((p) => p.accion !== 'ya_estaba' && p.accion !== 'error').length;
  }

  aplicarImportacion(): void {
    if (!this.importacion) return;
    this.aplicar(this.importacion.filas);
  }

  textoError(paso: PasoAsignacion): string {
    return (paso.error && TEXTO_ERROR[paso.error]) || paso.mensaje || '';
  }

  private fallo(err: any, porDefecto: string): void {
    this.trabajando = false;
    Swal.fire({ icon: 'error', title: err?.error?.message || porDefecto, confirmButtonColor: '#5F3FE0' });
  }
}
