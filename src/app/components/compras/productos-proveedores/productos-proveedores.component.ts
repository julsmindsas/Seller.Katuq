import { Component, OnInit } from '@angular/core';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import {
  AccionAsignacion,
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

const TEXTO_ACCION: Record<AccionAsignacion, string> = {
  agregar: 'Se agrega',
  agregar_principal: 'Se agrega como principal',
  cambiar_principal: 'Pasa a principal',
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
  estado: '' | 'activos' | 'inactivos' = '';
  proveedorFiltro = '';
  rolFiltro: 'cualquiera' | 'principal' = 'cualquiera';
  sinProveedor = false;
  offset = 0;
  readonly limite = 50;

  // Selección y asignación masiva
  seleccion = new Set<string>();
  proveedorMasivo = '';
  rolMasivo: 'principal' | 'secundario' = 'principal';

  // Fila donde se está agregando un proveedor
  agregandoEn: string | null = null;
  proveedorParaAgregar = '';

  // Importación
  importacion: { archivo: string; filas: FilaAsignacionProveedor[]; filaExcel: number[]; resultado: ResultadoAsignacionMasiva } | null = null;

  inicial = inicialDe;
  colorAvatar = colorDeAvatar;
  textoAccion = TEXTO_ACCION;

  constructor(
    private inventarioService: InventarioService,
    private features: CompanyFeaturesService,
    private costosService: ProductCostsService,
  ) {}

  ngOnInit(): void {
    this.v2 = this.features.isEnabled('comprasV2');
    if (!this.v2) return;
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

  irA(pagina: number): void {
    if (pagina < 1 || pagina > this.paginas) return;
    this.offset = (pagina - 1) * this.limite;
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
    this.inventarioService.asignarProveedoresMasivo(filas, true).subscribe({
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
    this.inventarioService.asignarProveedoresMasivo(filas, false).subscribe({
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
        const ws = XLSX.utils.json_to_sheet(datos, { header: [COL_REFERENCIA, COL_PRODUCTO, COL_PRINCIPAL, COL_SECUNDARIOS] });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Productos y proveedores');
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
        const hoja = libro.Sheets[libro.SheetNames[0]];
        const registros = XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: '' });
        const { filas, filaExcel } = this.filasDelExcel(registros);
        if (filas.length === 0) {
          Swal.fire({
            icon: 'warning',
            title: 'El archivo no trae proveedores para asignar',
            text: `Usa las columnas «${COL_REFERENCIA}», «${COL_PRINCIPAL}» y «${COL_SECUNDARIOS}» (la exportación sirve de plantilla).`,
            confirmButtonColor: '#5F3FE0',
          });
          return;
        }
        this.trabajando = true;
        this.inventarioService.asignarProveedoresMasivo(filas, true).subscribe({
          next: (resultado) => {
            this.trabajando = false;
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
  private filasDelExcel(registros: Record<string, unknown>[]): { filas: FilaAsignacionProveedor[]; filaExcel: number[] } {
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

  /** La fila del archivo de donde salió un paso del plan. */
  filaDelArchivo(paso: PasoAsignacion): number | string {
    return this.importacion?.filaExcel[paso.fila - 1] ?? paso.fila;
  }

  get pasosVisibles(): PasoAsignacion[] {
    return (this.importacion?.resultado.plan || []).filter((p) => p.accion !== 'ya_estaba');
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
