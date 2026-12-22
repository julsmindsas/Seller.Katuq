import { CanalesCatalogoService } from './canales-catalogo.service';
import { Component, OnInit, OnDestroy, ViewChild } from '@angular/core';
import { DatatableComponent, ColumnMode } from "@swimlane/ngx-datatable";
import { MaestroService } from '../../shared/services/maestros/maestro.service';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbActiveModal, NgbModal, NgbModalOptions } from '@ng-bootstrap/ng-bootstrap';
import { ProductDetailsComponent } from './product-details/product-details.component';
import Swal from 'sweetalert2';
import { ImagenService } from '../../shared/utils/image.service';
import { LazyLoadEvent } from 'primeng/api';
import * as XLSX from 'xlsx';
import { UtilsService } from '../../shared/services/utils.service';
import { ProveedoresService } from '../dropshipping/services/proveedores.service';
import { Proveedor } from '../dropshipping/interfaces';
import { ImportResult } from '../../shared/models/column-mapping.model';
import { FulfillmentService } from '../../shared/services/fulfillment/fulfillment.service';
import { ToastrService } from 'ngx-toastr';
import { IntegrationsService } from '../integrations/integrations.service';
import { Subject } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, takeUntil } from 'rxjs/operators';
import { EMPTY, firstValueFrom, of } from 'rxjs';
import { parse as flatedParse } from 'flatted';
import { LoaderService } from '../../shared/services/loader.service';
import { CompanyFeatureFlag, CompanyFeaturesService } from '../../shared/services/company-features.service';
import { editorDeProducto, fechaHoraColombia } from './historial-producto/historial-producto.util';
import { rutaDeFiltros } from './fotos-uniformes/fotos-uniformes-entradas';
import { TranslateService } from '@ngx-translate/core';
// Hoja «Especificaciones» del export (D-495, ticket 1234, F2-42, F3, tarea 10.5). Solo con la bandera `categoryAttributes`.
import { CatalogAttributesService, EsquemasRespuesta } from '../../shared/services/catalogo/catalog-attributes.service';
import { HOJA_ESPECIFICACIONES, hojaDeExportacion } from '../../shared/services/catalogo/hoja-especificaciones';
import { RutaDePlantilla, rutasParaPlantilla } from '../../shared/services/catalogo/importacion-especificaciones';
// Ticket 1733: filtro y columnas por proveedor de Compras (solo con la bandera `comprasV2`).
import { InventarioService, Proveedor as ProveedorDeCompras } from '../../shared/services/inventarios/inventario.service';

import { escalasVivas } from '../../shared/utils/escalas-porcentaje'; // ticket 1407
const FILTROS_SESSION_KEY = 'productos_filtros';
/** D-501: bandera por comercio de «Uniformar fotos» (nace apagada, D-385). */
const BANDERA_FOTOS_UNIFORMES: CompanyFeatureFlag = 'productPhotoUniform';
/** D-495: bandera por comercio de los atributos por categoría (nace apagada, D-505). */
const BANDERA_ATRIBUTOS: CompanyFeatureFlag = 'categoryAttributes';
/** Ticket 1733: bandera de Compras V2; con ella el listado filtra y exporta por proveedor. */
const BANDERA_COMPRAS: CompanyFeatureFlag = 'comprasV2';

@Component({
  selector: 'app-productos',
  templateUrl: './productos.component.html',
  styleUrls: ['./productos.component.scss']
})
export class ProductosComponent implements OnInit, OnDestroy {
  @ViewChild(DatatableComponent, { static: false }) table: DatatableComponent;
  // Modal de importación: se usa para descargar la plantilla desde el menú
  // "Importar" sin abrirlo. Sin tipar para no acoplar este componente al módulo
  // compartido; sólo se le llama `downloadTemplate()`, con guarda previa.
  @ViewChild('importModal') importModal: any;

  cargando = false;
  rows = [];
  temp: any[] = [];

  // Paginación
  pageSize = 10;
  currentPage = 1;
  // Offset del paginador. Lo posee el COMPONENTE y va bindeado a [first] de la
  // p-table. Antes no estaba bindeado y la tabla se lo guardaba internamente:
  // cualquier recarga que volviera a página 1 (cambiar un filtro del botón Más,
  // buscar, limpiar) dejaba el paginador resaltando la página vieja mientras los
  // datos ya eran los de la página 1. Peor aún, volver a hacer clic en esa misma
  // página NO emite onLazyLoad (PrimeNG ignora el clic sobre la página activa),
  // así que la tabla quedaba trabada mostrando la primera página por más que la
  // numeración dijera otra cosa.
  first = 0;
  totalItems = 0;
  totalPages = 0;
  lastDocId: string | null = null;
  sortField: string | null = null;
  sortOrder: number = 1;

  userRol: any;
  userNit: any;
  NombreUsuario = '';
  Vendedor = 0;
  empresas = [];

  ColumnMode = ColumnMode;

  closeResult: string;
  isMobile = false;
  empresaActual: any;
  ultimasLetras: any;
  /**
   * Habilita el botón "Eliminar Base de Datos". Solo la familia Administrador.
   * Es únicamente para no ofrecer la acción a quien no puede ejecutarla: la
   * autorización real la impone el backend (requireRole en
   * routers/productos.js), porque el localStorage lo edita cualquiera.
   */
  puedeEliminarBaseDatos = false;

  // ---- Sistema de Filtros ----
  filtros = {
    texto: '',
    searchBy: 'referencia',
    estado: '',
    disponibilidad: '',
    tipoProducto: '',
    precioDesde: null as number | null,
    precioHasta: null as number | null,
    // Más filtros
    requiereProduccion: '',
    inventariable: '',
    ultimaEdicion: '',
    completitud: '',
    sinFoto: '',
    // Nuevos filtros
    categoria: '',
    subcategoria: '',
    exposicion: '',          // oferta | nuevo | destacado | recomendado | masvendido
    tipoEntrega: '',
    tiempoEntrega: '',
    canal: '',               // pos | web | shopify
    aceptaAdiciones: '',     // si | no
    aceptaCalendario: '',    // si | no
    permitePrecioManual: '', // si | no
    // Ticket 1733: proveedor de Compras (id) y si se busca solo donde es el principal o en cualquier rol.
    proveedorId: '',
    proveedorRol: 'cualquiera' as 'cualquiera' | 'principal',
  };
  /** Proveedores de Compras para el filtro (solo con `comprasV2`). Aparte de `proveedores`, que es de dropshipping. */
  proveedoresCompras: ProveedorDeCompras[] = [];
  tiposEntrega: any[] = [];
  tiemposEntrega: any[] = [];
  categoriasList: { label: string; children: { label: string }[] }[] = [];
  subcategoriasList: string[] = [];
  masFiltersVisible = false;
  private searchSubject = new Subject<string>();
  private filterSubject = new Subject<void>();
  private destroy$ = new Subject<void>();

  // Saved filter views
  private readonly SAVED_VIEWS_KEY = 'productos_saved_views';
  savedViews: { name: string; filtros: any }[] = [];
  activeViewName = '';

  hasActiveFilters(): boolean {
    return !!(
      this.filtros.texto ||
      this.filtros.estado ||
      this.filtros.disponibilidad ||
      this.filtros.tipoProducto ||
      this.filtros.precioDesde != null ||
      this.filtros.precioHasta != null ||
      this.filtros.requiereProduccion ||
      this.filtros.inventariable ||
      this.filtros.ultimaEdicion ||
      this.filtros.completitud ||
      this.filtros.sinFoto
    );
  }

  async saveCurrentView(): Promise<void> {
    const { value: name } = await Swal.fire({
      title: 'Guardar vista',
      input: 'text',
      inputLabel: 'Nombre de la vista',
      inputPlaceholder: 'Ej: Activos con stock',
      inputValue: this.activeViewName || '',
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      inputValidator: (v) => !v ? 'Escribe un nombre para la vista' : undefined
    });
    if (!name) return;
    const existing = this.savedViews.findIndex(v => v.name === name);
    const snapshot = JSON.parse(JSON.stringify(this.filtros));
    if (existing >= 0) {
      this.savedViews[existing].filtros = snapshot;
    } else {
      this.savedViews.push({ name, filtros: snapshot });
    }
    this.activeViewName = name;
    localStorage.setItem(this.SAVED_VIEWS_KEY, JSON.stringify(this.savedViews));
    this.toastr.success(`Vista "${name}" guardada`, 'Vistas');
  }

  loadView(view: { name: string; filtros: any }): void {
    // Las vistas guardadas antes del filtro por proveedor no lo traen: no deben heredar el que esté puesto.
    this.filtros = { ...this.filtros, proveedorId: '', proveedorRol: 'cualquiera', ...view.filtros };
    this.activeViewName = view.name;
    this.resetPaginacion();
    this.cargarConFiltros();
  }

  async deleteView(view: { name: string; filtros: any }, event: Event): Promise<void> {
    event.stopPropagation();
    const confirmed = await Swal.fire({
      title: `¿Eliminar vista "${view.name}"?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d12b38'
    });
    if (!confirmed.isConfirmed) return;
    this.savedViews = this.savedViews.filter(v => v.name !== view.name);
    if (this.activeViewName === view.name) this.activeViewName = '';
    localStorage.setItem(this.SAVED_VIEWS_KEY, JSON.stringify(this.savedViews));
  }

  private loadSavedViews(): void {
    try {
      const saved = localStorage.getItem(this.SAVED_VIEWS_KEY);
      if (saved) this.savedViews = JSON.parse(saved);
    } catch { /* ignore */ }
  }

  // Filtros de dropshipping (legacy — mantenidos para compatibilidad)
  proveedores: Proveedor[] = [];
  selectedProveedor: string | null = null;
  loadingProveedores = false;
  mostrarSoloDropshipping = false;

  /**
   * Valor centinela del filtro "Sin categoría" (D-148).
   *
   * Va como valor del mismo `<select>` de Categoría en vez de como filtro
   * aparte porque son mutuamente excluyentes: o filtrás por una categoría, o
   * filtrás por las que no tienen. El backend lo reconoce por este mismo
   * string — si cambia acá, cambiarlo en `controllers/productos.js#getAll`.
   */
  static readonly SIN_CATEGORIA = '__SIN_CATEGORIA__';

  // Import modal
  showImportModal: boolean = false;
  /** Ticket 1425: modal «Importar fotos de productos». */
  mostrarImportarFotos = false;
  onboardingReturnUrl = '';
  private onboardingLoaderSuppressed = false;

  // Export dialog
  showExportDialog = false;
  /** Categorías con atributos que se ofrecen en el diálogo (solo con la bandera `categoryAttributes`). */
  exportCategoriasEsp: RutaDePlantilla[] = [];
  /** Ruta elegida para la hoja «Especificaciones»; '' = sin hoja (el export de siempre). */
  exportCategoriaEsp = '';
  private exportEsquemas: EsquemasRespuesta | null = null;
  exportando = false;        // export en progreso (trayendo todas las páginas)
  exportProgress = 0;        // productos traídos hasta ahora
  exportTotal = 0;           // total esperado (según la paginación)
  /**
   * Columnas del export. **Contrato compartido con el importador**
   * (`shared/components/import-modal` → `productConfig.templateColumns`): los
   * encabezados son idénticos a los de la plantilla de importación, para que el
   * ciclo exportar → corregir en Excel → reimportar funcione (el import hace
   * upsert por referencia). Si cambiás un encabezado acá, cambialo allá también.
   *
   * Los encabezados dicen qué se escribe: `(SI/NO)` en los booleanos, la unidad
   * en los numéricos. Sin eso nadie sabe qué poner en la celda.
   *
   * Dos columnas no son simétricas, a propósito:
   *  - `Precio con IVA` es solo de salida (al importar se recalcula).
   *  - `Id Categoria` es solo de entrada (el producto no lo guarda; sirve para
   *    enlazar con SIIGO al crear la categoría).
   *
   * Todas arrancan seleccionadas porque reimportar un export PARCIAL pisa los
   * campos ausentes con los valores por defecto — ver la advertencia del diálogo.
   *
   * Ticket 1733: con la bandera `comprasV2` se suman al final «Proveedor principal» y «Proveedores
   * secundarios» (`soloSalida`: el importador no las lee, así que al reimportar el archivo se
   * ignoran —el importador solo mapea los encabezados de su plantilla— y no cuentan como columnas
   * que falten). Los proveedores se asignan en Compras › Productos y proveedores.
   */
  exportColumnas: { label: string; key: string; selected: boolean; getValue: (r: any) => any; soloSalida?: boolean }[] = [
    { label: 'Referencia (SKU)',                key: 'referencia',         selected: true, getValue: (r: any) => r.identificacion?.referencia || '' },
    { label: 'Código de Barras',                key: 'codigoBarras',       selected: true, getValue: (r: any) => r.identificacion?.codigoBarras || '' },
    { label: 'Título',                          key: 'titulo',             selected: true, getValue: (r: any) => r.crearProducto?.titulo || '' },
    { label: 'Descripción',                     key: 'descripcion',        selected: true, getValue: (r: any) => ProductosComponent.textoDeDescripcion(r.crearProducto?.descripcion) },
    { label: 'Marca',                           key: 'marca',              selected: true, getValue: (r: any) => r.identificacion?.marca || '' },
    { label: 'Fecha Inicial (AAAA-MM-DD)',      key: 'fechaInicial',       selected: true, getValue: (r: any) => r.crearProducto?.fechaInicial || '' },
    { label: 'Fecha Final (AAAA-MM-DD)',        key: 'fechaFinal',         selected: true, getValue: (r: any) => r.crearProducto?.fechaFinal || '' },
    // Los 3 niveles del árbol de categorías. `ruta` la arma `normalizeProducts`;
    // si el producto no la tiene (dato viejo), cae al `label` en el nivel 1 —
    // que es exactamente lo que exportaba esta columna antes.
    { label: 'Categoría',                       key: 'categoria',          selected: true, getValue: (r: any) => r.categorias?.ruta?.[0] || r.categorias?.label || r._categoriaVista?.label || '' },
    { label: 'Subcategoría (Nivel 2)',          key: 'subcategoria',       selected: true, getValue: (r: any) => r.categorias?.ruta?.[1] || r._categoriaVista?.ruta?.[1] || '' },
    { label: 'Sub-subcategoría (Nivel 3)',      key: 'subsubcategoria',    selected: true, getValue: (r: any) => r.categorias?.ruta?.[2] || r._categoriaVista?.ruta?.[2] || '' },
    { label: 'Precio sin IVA',                  key: 'precioSinIva',       selected: true, getValue: (r: any) => r.precio?.precioUnitarioSinIva || 0 },
    { label: 'IVA (%)',                         key: 'porcentajeIva',      selected: true, getValue: (r: any) => r.precio?.precioUnitarioIva || '0' },
    { label: 'Precio con IVA',                  key: 'precioConIva',       selected: true, getValue: (r: any) => r.precio?.precioUnitarioConIva || 0 },
    // `exposicion.activar`, NO `disponibilidad.activar`: ese campo no existe y
    // la columna exportaba "Inactivo" para todos los productos.
    { label: 'Activo (SI/NO)',                  key: 'activo',             selected: true, getValue: (r: any) => (r.exposicion?.activar ? 'SI' : 'NO') },
    { label: 'Disponible (SI/NO)',              key: 'disponible',         selected: true, getValue: (r: any) => (r.exposicion?.disponible ? 'SI' : 'NO') },
    { label: 'Inventariable (SI/NO)',           key: 'inventariable',      selected: true, getValue: (r: any) => (r.disponibilidad?.inventariable ? 'SI' : 'NO') },
    { label: 'Cantidad Mínima de Venta',        key: 'cantidadMinVenta',   selected: true, getValue: (r: any) => r.disponibilidad?.cantidadMinVenta ?? '' },
    { label: 'Inventario de Seguridad',         key: 'inventarioSeguridad',selected: true, getValue: (r: any) => r.disponibilidad?.inventarioSeguridad ?? '' },
    { label: 'Tipo de Entrega',                 key: 'tipoEntrega',        selected: true, getValue: (r: any) => r.disponibilidad?.tipoEntrega || '' },
    { label: 'Tiempo de Entrega (dias)',        key: 'tiempoEntrega',      selected: true, getValue: (r: any) => r.disponibilidad?.tiempoEntrega ?? '' },
    { label: 'Largo (cm)',                      key: 'largo',              selected: true, getValue: (r: any) => r.dimensiones?.largoProductoCm || '' },
    { label: 'Alto (cm)',                       key: 'alto',               selected: true, getValue: (r: any) => r.dimensiones?.altoProductoCm || '' },
    { label: 'Ancho (cm)',                      key: 'ancho',              selected: true, getValue: (r: any) => r.dimensiones?.anchoProductoCm || '' },
    { label: 'Peso (kg)',                       key: 'peso',               selected: true, getValue: (r: any) => r.dimensiones?.pesoUnitarioProductoKg || '' },
    // Las etiquetas viven en `exposicion`, no en `crearProducto`: la columna
    // "Tags" leía un campo inexistente y salía vacía siempre.
    // Deduplicadas: hay productos con la MISMA etiqueta repetida decenas de veces
    // (ALM-3111 tenía 747 etiquetas y solo 126 distintas), lo que inflaba la celda
    // por encima del límite de Excel y disparaba el recorte. Una etiqueta repetida
    // no aporta nada, así que quitarlas no pierde información — a diferencia de
    // truncar, que sí corta contenido real. Ver `recortarParaExcel`.
    { label: 'Etiquetas (separadas por coma)',  key: 'etiquetas',          selected: true, getValue: (r: any) => ProductosComponent.etiquetasUnicas(r.exposicion?.etiquetas).join(', ') },
    { label: 'Garantías',                       key: 'garantias',          selected: true, getValue: (r: any) => r.crearProducto?.garantiasProducto || '' },
    { label: 'Características Adicionales',     key: 'caracAdicionales',   selected: true, getValue: (r: any) => r.crearProducto?.caracAdicionales || '' },
    { label: 'Restricciones',                   key: 'restricciones',      selected: true, getValue: (r: any) => r.crearProducto?.restriccionesProducto || '' },
    { label: 'Cuidado y Consumo',               key: 'cuidadoConsumo',     selected: true, getValue: (r: any) => r.crearProducto?.cuidadoConsumo || '' },
    { label: 'Requiere Producción (SI/NO)',     key: 'requiereProduccion', selected: true, getValue: (r: any) => (r.crearProducto?.paraProduccion ? 'SI' : 'NO') },
    // Estas tres estaban en la plantilla de importación pero no acá, así que
    // reimportar un export las dejaba en blanco (el import escribe el producto
    // completo: lo que no viene en el Excel vuelve al valor por defecto).
    { label: '¿Integra Software Producción? (SI/NO)', key: 'integraProduccion', selected: true, getValue: (r: any) => (r.procesoComercial?.integraConProduccion ? 'SI' : 'NO') },
    { label: 'Tiempo Producción',               key: 'tiempoProduccion',   selected: true, getValue: (r: any) => r.procesoComercial?.tiempoProduccion || '' },
    { label: 'Software Producción',             key: 'softwareProduccion', selected: true, getValue: (r: any) => r.procesoComercial?.softwareProduccion || '' },
    // Exposición, canales y ciudad (D-148). Se exportan SI/NO explícito —
    // nunca celda vacía — porque en la importación una casilla vacía significa
    // "sin chulear", y un export con blancos volvería atrás los chuleados.
    { label: 'Posición',                        key: 'posicion',           selected: true, getValue: (r: any) => r.exposicion?.posicion ?? '' },
    { label: 'En Oferta (SI/NO)',               key: 'oferta',             selected: true, getValue: (r: any) => (r.exposicion?.oferta ? 'SI' : 'NO') },
    { label: 'Recomendado (SI/NO)',             key: 'recomendado',        selected: true, getValue: (r: any) => (r.exposicion?.recomendado ? 'SI' : 'NO') },
    { label: 'Destacado (SI/NO)',               key: 'destacado',          selected: true, getValue: (r: any) => (r.exposicion?.destacado ? 'SI' : 'NO') },
    { label: 'Nuevo (SI/NO)',                   key: 'nuevo',              selected: true, getValue: (r: any) => (r.exposicion?.nuevo ? 'SI' : 'NO') },
    { label: 'Más Vendido (SI/NO)',             key: 'masvendido',         selected: true, getValue: (r: any) => (r.exposicion?.masvendido ? 'SI' : 'NO') },
    { label: 'Seller Center (SI/NO)',           key: 'sellerCenter',       selected: true, getValue: (r: any) => (r.marketplace?.sellerCenter ? 'SI' : 'NO') },
    { label: 'Página Web (SI/NO)',              key: 'paginaWeb',          selected: true, getValue: (r: any) => (r.marketplace?.paginaWeb ? 'SI' : 'NO') },
    { label: 'Punto de Venta (SI/NO)',          key: 'puntoDeVenta',       selected: true, getValue: (r: any) => (r.marketplace?.puntoDeVenta ? 'SI' : 'NO') },
    { label: 'Cobertura Nacional Origen (SI/NO)',  key: 'coberturaNacionalOrigen',  selected: true, getValue: (r: any) => (r.ciudades?.coberturaNacionalOrigen ? 'SI' : 'NO') },
    { label: 'Cobertura Nacional Entrega (SI/NO)', key: 'coberturaNacionalEntrega', selected: true, getValue: (r: any) => (r.ciudades?.coberturaNacionalEntrega ? 'SI' : 'NO') },
    { label: 'Ciudades de Origen (separadas por coma)',  key: 'ciudadesOrigen',  selected: true, getValue: (r: any) => ProductosComponent.nombresCiudades(r.ciudades?.ciudadesOrigen) },
    { label: 'Ciudades de Entrega (separadas por coma)', key: 'ciudadesEntrega', selected: true, getValue: (r: any) => ProductosComponent.nombresCiudades(r.ciudades?.ciudadesEntrega) },
    // Stock: NO va acá. `disponibilidad.cantidadDisponible` es un campo muerto
    // (nadie lo asigna) — el stock real vive en la colección `inventory` por
    // bodega, y se exporta/importa desde Inventario. Exportarlo desde acá
    // devolvía 0 para todo el catálogo, que parece un dato y no lo es.
  ];

  // Column configuration
  private readonly COL_CONFIG_KEY = 'productos_col_config';
  showColConfigDialog = false;
  colConfig: { key: string; label: string; visible: boolean }[] = [
    { key: 'referencia',    label: 'Referencia',      visible: true  },
    { key: 'categoria',     label: 'Categoría',       visible: true  },
    { key: 'canales',       label: 'Canales',         visible: true  },
    { key: 'estado',        label: 'Estado',          visible: true  },
    { key: 'disponibilidad',label: 'Disponibilidad',  visible: true  },
    { key: 'produccion',    label: 'Producción',      visible: true  },
    { key: 'precio',        label: 'Precio (c/IVA)',  visible: true  },
    { key: 'ultimaEdicion', label: 'Última Edición',  visible: true  },
  ];

  isColVisible(key: string): boolean {
    const col = this.colConfig.find(c => c.key === key);
    return col ? col.visible : true;
  }

  // `ordenarProductos` vivía acá para reordenar en el cliente los resultados de
  // quickSearch. Al unificar la carga en /v1/productos/all (D-165) el orden lo
  // resuelve el backend con la misma whitelist (SORTABLE_FIELDS), así que el
  // método quedó sin uso y se eliminó.

  /**
   * Ruta completa de la categoría, de la raíz al nodo elegido.
   *
   * El producto guarda UN nodo (el que el usuario eligió en el árbol), así que
   * si eligió una sub-subcategoría el `label` dice "Camisetas" y se pierde
   * "Ropa > Hombre". Dos formas de recuperarla:
   *  - `ruta`: la escribe el importador (D-148), ya lista.
   *  - cadena de `parent`: la deja el formulario manual al serializar con
   *    flatted. Hay que leerla ACÁ, antes de descartar `parent` para poder
   *    hacer JSON.stringify sin referencias circulares.
   * Sin esto, el export de Subcategoría / Sub-subcategoría saldría vacío para
   * todo lo cargado a mano.
   */
  private static rutaCategoria(nodo: any): string[] {
    if (!nodo) return [];
    if (Array.isArray(nodo.ruta) && nodo.ruta.length) {
      return nodo.ruta.map((r: any) => String(r ?? '')).filter(Boolean);
    }
    const nombres: string[] = [];
    let actual = nodo;
    const vistos = new Set<any>();
    while (actual && !vistos.has(actual)) {
      vistos.add(actual);
      const nombre = actual.label || actual.data?.nombre;
      if (nombre) nombres.unshift(String(nombre));
      actual = actual.parent;
    }
    return nombres;
  }

  private normalizeProducts(products: any[]): any[] {
    return products.map(p => {
      if (p.categorias && typeof p.categorias === 'string') {
        try {
          const parsed = flatedParse(p.categorias);
          const ruta = ProductosComponent.rutaCategoria(parsed);
          // El texto original queda aparte (no enumerable: no viaja al formulario, al JSON ni al Excel) para que la
          // hoja «Especificaciones» del export ubique el producto igual que el servidor, que lee el texto y no
          // este objeto: un nodo sin `parent` queda aquí con `ruta` de un solo nivel aunque no sea una raíz.
          Object.defineProperty(p, '_categoriasTexto', { value: p.categorias, enumerable: false, writable: true, configurable: true });
          // Reconstruir sin referencias circulares (parent) para que JSON.stringify funcione
          p.categorias = {
            label: parsed.label ?? parsed.data?.nombre ?? '',
            data: parsed.data,
            children: (parsed.children || []).map((c: any) => ({ label: c.label, data: c.data })),
            ruta,
          };
        } catch { }
      } else if (Array.isArray(p.categorias)) {
        // Formato legacy (lista de nombres, p. ej. ['EYACULADORES']) que vuelve a escribir la sincronización de
        // Cereza. Solo para MOSTRAR: `categorias` queda intacto porque la fila viaja tal cual al formulario de
        // edición y no debe guardarse un objeto armado aquí.
        const nombres = p.categorias.filter((n: unknown) => typeof n === 'string' && n.trim()).map((n: string) => n.trim());
        if (nombres.length) p._categoriaVista = { label: nombres[0], ruta: nombres };
      }
      return p;
    });
  }

  saveColConfig(): void {
    const saved = this.colConfig.map(c => ({ key: c.key, visible: c.visible }));
    localStorage.setItem(this.COL_CONFIG_KEY, JSON.stringify(saved));
    this.showColConfigDialog = false;
  }

  private loadColConfig(): void {
    try {
      const saved = localStorage.getItem(this.COL_CONFIG_KEY);
      if (saved) {
        const parsed: { key: string; visible: boolean }[] = JSON.parse(saved);
        parsed.forEach(s => {
          const col = this.colConfig.find(c => c.key === s.key);
          if (col) col.visible = s.visible;
        });
      }
    } catch { /* ignore */ }
  }

  moveColUp(index: number): void {
    if (index <= 0) return;
    const tmp = this.colConfig[index - 1];
    this.colConfig[index - 1] = this.colConfig[index];
    this.colConfig[index] = tmp;
  }

  moveColDown(index: number): void {
    if (index >= this.colConfig.length - 1) return;
    const tmp = this.colConfig[index + 1];
    this.colConfig[index + 1] = this.colConfig[index];
    this.colConfig[index] = tmp;
  }

  // Selección múltiple
  selectedProductos: any[] = [];
  private selectedIds = new Set<string>(); // Set para O(1) en isSelected
  ejecutandoAccionMasiva = false;

  // Fulfillment
  fulfillmentEnabled: boolean = false;
  fulfillmentProvider: string = '';
  fulfillmentProviderName: string = '';
  importandoProductosFulfillment: boolean = false;

  // Osmosis
  osmosisEnabled: boolean = false;
  importandoProductosOsmosis: boolean = false;

  // D-501: diálogo «Uniformar fotos» abierto (selección o categoría), o null.
  // TX-37 · 7.12: la categoría viaja como ruta (`categoryPath`) e incluye sus subcategorías.
  fotosUniformes: { productIds: string[]; categoryPath: string[] | null } | null = null;
  // TX-37 · 7.12: los documentos de categorías tal como llegan, solo para traducir la ruta del
  // filtro a los nombres del servidor (rutaDeFiltros). No cambia el filtro.
  private categoriasDocs: unknown[] = [];
  // TX-37 · 7.12: el botón de categoría espera a que lleguen esos documentos (los filtros se
  // restauran de sesión antes); sin ellos la ruta viajaría sin traducir.
  categoriasCargadas = false;


  constructor(
    private service: MaestroService,
    private imageService: ImagenService,
    private router: Router,
    private route: ActivatedRoute,
    private modalService: NgbModal,
    private utilsService: UtilsService,
    private proveedoresService: ProveedoresService,
    private fulfillmentService: FulfillmentService,
    private toastr: ToastrService,
    private integrationsService: IntegrationsService,
    private loaderService: LoaderService,
    private features: CompanyFeaturesService,
    // Solo se usan con la bandera `categoryAttributes` (hoja «Especificaciones» del export).
    private atributos: CatalogAttributesService,
    private translate: TranslateService,
    // Ticket 1733: proveedores de Compras para el filtro y las columnas del Excel.
    private inventarioService: InventarioService,
    private canalesCatalogo: CanalesCatalogoService
  ) { }

  // ---- F5-30: «Traer mi tienda» (solo con la bandera storeMigrationImport) ----
  get traerTiendaActiva(): boolean {
    return this.features.isEnabled('storeMigrationImport');
  }

  traerMiTienda(): void {
    this.router.navigate(['/migrar-tienda']);
  }

  // ---- D-501: Uniformar fotos (solo con la bandera productPhotoUniform) ----
  get fotosUniformesActiva(): boolean {
    return this.features.isEnabled(BANDERA_FOTOS_UNIFORMES);
  }

  /** Una categoría REAL filtrada (no "Sin categoría"), o ''. */
  get categoriaParaFotos(): string {
    const c = this.filtros.categoria;
    return c && c !== ProductosComponent.SIN_CATEGORIA ? c : '';
  }

  abrirFotosUniformesSeleccion(): void {
    const productIds = this.selectedProductos.map(p => this.rowId(p)).filter(Boolean);
    if (!this.fotosUniformesActiva || productIds.length === 0) return;
    this.fotosUniformes = { productIds, categoryPath: null };
  }

  /** TX-37 · 7.12: `[categoria]` o `[categoria, subcategoria]` según los filtros; sin tope de 100 (series). */
  abrirFotosUniformesCategoria(): void {
    if (!this.fotosUniformesActiva || !this.categoriaParaFotos || !this.categoriasCargadas) return;
    const categoryPath = rutaDeFiltros(this.categoriaParaFotos, this.filtros.subcategoria, this.categoriasDocs);
    if (!categoryPath) return;
    this.fotosUniformes = { productIds: [], categoryPath };
  }

  cerrarFotosUniformes(evento: { cambio: boolean }): void {
    this.fotosUniformes = null;
    if (evento && evento.cambio) this.cargarConFiltros();
  }

  // ---- Ticket 1733: filtro y columnas por proveedor (solo con la bandera comprasV2) ----
  get filtroProveedorActivo(): boolean {
    return this.features.isEnabled(BANDERA_COMPRAS);
  }

  /** Nombre del proveedor elegido en el filtro (para el chip). */
  private nombreProveedorFiltrado(): string {
    const p = this.proveedoresCompras.find(x => x.id === this.filtros.proveedorId);
    return p ? p.nombre : 'elegido';
  }

  /** Lista de proveedores de Compras para el filtro. Si falla, el filtro queda vacío y el listado sigue igual. */
  private cargarProveedoresDeCompras(): void {
    if (!this.filtroProveedorActivo) return;
    this.inventarioService.listarProveedores({ incluirInactivos: true }).subscribe({
      next: (r) => {
        this.proveedoresCompras = (r?.proveedores || []).slice().sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
      },
      error: () => { this.proveedoresCompras = []; },
    });
  }

  /** Al cambiar el proveedor del filtro: sin proveedor, el rol vuelve a «cualquiera». */
  onProveedorCompraChange(): void {
    if (!this.filtros.proveedorId) this.filtros.proveedorRol = 'cualquiera';
    this.onFiltroChange();
  }

  ngOnInit(): void {
    // Handshake para abrir el importador real al llegar desde otra pantalla:
    // el onboarding ("Tengo mis productos en Excel") y la creación rápida
    // ("¿Tiene muchos productos?"). El importador vive SOLO acá a propósito —
    // duplicarlo sería un segundo lugar donde mantener el mapeo de columnas y
    // los valores por defecto, y se desincronizarían en silencio.
    //
    // Se consume el parámetro para que cerrar el modal o recargar después no lo
    // abra indefinidamente.
    const pidenImportador =
      this.route.snapshot.queryParamMap.get('onboardingImport') === 'products' ||
      this.route.snapshot.queryParamMap.get('abrirImportador') === 'productos';

    // Si la importación nació en el onboarding, conservar el regreso guiado y
    // evitar que el loader global tape el modal de importación.
    const requestedReturn = this.route.snapshot.queryParamMap.get('onboardingReturn');
    this.onboardingReturnUrl = requestedReturn === '/onboarding' ? requestedReturn : '';
    if (this.onboardingReturnUrl) {
      this.loaderService.suppressGlobalLoader();
      this.onboardingLoaderSuppressed = true;
    }

    if (pidenImportador) {
      this.showImportModal = true;
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { onboardingImport: null, abrirImportador: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }

    // Ticket 1078 (D-356): si `currentCompany` no está, viene dañado o sin
    // nomComercial, esto lanzaba en ngOnInit y la pantalla quedaba en blanco.
    try {
      this.empresaActual = JSON.parse(localStorage.getItem("currentCompany") || "{}") || {};
    } catch {
      this.empresaActual = {};
    }
    const texto = String(this.empresaActual?.nomComercial ?? "");
    this.ultimasLetras = texto.substring(texto.length - 3);
    // Ticket 1536 (P0): borrar toda la base de productos queda solo para el súper administrador de
    // Katuq, mientras se define la zona de peligro. El backend sigue validando su rol.
    this.puedeEliminarBaseDatos = this.esSuperAdministrador();
    this.puedeEdicionRapida = this.calcularPuedeEdicionRapida();

    // Cargar opciones de tipo/tiempo de entrega y categorías para filtros
    this.service.getTipoEntrega().subscribe((r: any) => { this.tiposEntrega = r || []; });
    this.service.getTiempoEntrega().subscribe((r: any) => { this.tiemposEntrega = r || []; });
    this.service.getCategorias().subscribe((r: any) => {
      this.categoriasCargadas = true;
      try {
        this.categoriasDocs = Array.isArray(r) ? r : [];
        const tree = flatedParse((r as any[])[0].categoria);
        this.categoriasList = (tree as any[]).map((p: any) => ({
          label: p.data?.nombre || p.label || '',
          children: (p.children || []).map((c: any) => ({ label: c.data?.nombre || c.label || '' })),
        })).filter(c => c.label);
        // Restaurar subcategorías si hay categoría activa
        if (this.filtros.categoria) this.actualizarSubcategorias(this.filtros.categoria);
      } catch { this.categoriasList = []; }
    }, () => { this.categoriasCargadas = true; });

    // Restaurar filtros de sesión si existen
    const filtrosIniciales = JSON.parse(JSON.stringify(this.filtros));
    this.restaurarFiltros();

    // Llegada desde otra pantalla con un producto puntual (la tarjeta de Opttia): `?buscar=<texto>&por=referencia|titulo`.
    // Se parte de los filtros por defecto para que un filtro guardado no esconda el producto, y se consume el
    // parámetro para que recargar no lo repita.
    const buscar = (this.route.snapshot.queryParamMap.get('buscar') || '').trim().slice(0, 80);
    if (buscar) {
      const por = this.route.snapshot.queryParamMap.get('por') === 'titulo' ? 'titulo' : 'referencia';
      this.filtros = { ...filtrosIniciales, texto: buscar, searchBy: por };
      this.guardarFiltros();
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { buscar: null, por: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }

    // Restaurar configuración de columnas
    this.loadColConfig();

    // Cargar vistas guardadas
    this.loadSavedViews();

    // Debounce para búsqueda de texto con switchMap (cancela request anterior si el usuario sigue escribiendo)
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(texto => {
        this.filtros.texto = texto;
        this.resetPaginacion();
        this.cargando = true;
        this.guardarFiltros();
        // UN SOLO camino (D-165). Antes, con 2+ caracteres se bifurcaba a
        // quickSearch y abajo se reaplicaban en memoria solo 3 de los 18
        // filtros; los otros 15 se caían en silencio. `/v1/productos/all`
        // resuelve texto (por el campo de `searchBy`) y todos los filtros
        // juntos, y devuelve totales reales.
        const request$ = this.service.getProductsFiltered(
          this.filtros, this.pageSize, this.currentPage, undefined,
          this.sortField ?? undefined, this.sortOrder);

        // El error se atrapa DENTRO del switchMap a propósito: si escapa hasta el
        // subscribe, RxJS cierra la suscripción y el Subject queda emitiendo al
        // vacío — el buscador se muere hasta recargar la página. Basta un backend
        // caído o un 500 puntual para dejarlo inservible el resto de la sesión.
        return request$.pipe(catchError(err => {
          console.error('Error en búsqueda:', err);
          this.cargando = false;
          return EMPTY;
        }));
      }),
      takeUntil(this.destroy$)
    ).subscribe({
      next: (response: any) => {
        const normalized = this.normalizeProducts(response.products);
        this.temp = [...normalized];
        this.rows = normalized;
        this.totalItems = response.pagination.totalItems;
        this.totalPages = response.pagination.totalPages;
        this.lastDocId = response.pagination.lastDocId;
        this.cargando = false;
      }
    });

    // Debounce para cambios de filtros de dropdown (400ms, cancela request previo)
    this.filterSubject.pipe(
      debounceTime(400),
      switchMap(() => {
        this.resetPaginacion();
        this.cargando = true;
        this.guardarFiltros();
        // Mismo blindaje que el buscador: el error no puede escapar del switchMap
        // o la tira de filtros deja de responder para el resto de la sesión.
        return this.service.getProductsFiltered(this.filtros, this.pageSize, this.currentPage, undefined, this.sortField ?? undefined, this.sortOrder)
          .pipe(catchError(err => {
            console.error('Error al aplicar filtros:', err);
            this.cargando = false;
            return EMPTY;
          }));
      }),
      takeUntil(this.destroy$)
    ).subscribe({
      next: (response: any) => {
        const normalized = this.normalizeProducts(response.products);
        this.temp = [...normalized];
        this.rows = normalized;
        this.totalItems = response.pagination.totalItems;
        this.totalPages = response.pagination.totalPages;
        this.lastDocId = response.pagination.lastDocId;
        this.cargando = false;
      }
    });

    this.cargarConFiltros();
    this.cargarProveedores();
    this.cargarProveedoresDeCompras();
    this.agregarColumnasDeProveedorAlExport();
    this.checkIntegrationsConfig();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.onboardingLoaderSuppressed) this.loaderService.releaseGlobalLoader();
  }

  // ---- Persistencia de filtros en sesión ----
  private guardarFiltros(): void {
    sessionStorage.setItem(FILTROS_SESSION_KEY, JSON.stringify(this.filtros));
  }

  private restaurarFiltros(): void {
    const saved = sessionStorage.getItem(FILTROS_SESSION_KEY);
    if (saved) {
      try {
        this.filtros = { ...this.filtros, ...JSON.parse(saved) };
      } catch {}
    }
  }

  private resetPaginacion(): void {
    this.currentPage = 1;
    this.first = 0;
    this.lastDocId = null;
  }

  // ---- Chips de filtros activos ----
  get activeChips(): { label: string; key: string }[] {
    const chips = [];
    if (this.filtros.texto) {
      const criteriaLabel: { [key: string]: string } = { referencia: 'Ref', titulo: 'Nombre', marca: 'Marca', codigoBarras: 'C.Barras', categoria: 'Categoría', etiquetas: 'Etiquetas', descripcion: 'Descripción', caracAdicionales: 'Características', garantias: 'Garantías', restricciones: 'Restricciones', cuidadoConsumo: 'Cómo cuidarse' };
      chips.push({ label: `${criteriaLabel[this.filtros.searchBy] || 'Texto'}: "${this.filtros.texto}"`, key: 'texto' });
    }
    if (this.filtros.estado === 'activo') chips.push({ label: 'Activo', key: 'estado' });
    if (this.filtros.estado === 'inactivo') chips.push({ label: 'Inactivo', key: 'estado' });
    if (this.filtros.disponibilidad === 'disponible') chips.push({ label: 'Disponible', key: 'disponibilidad' });
    if (this.filtros.disponibilidad === 'agotado') chips.push({ label: 'Agotado', key: 'disponibilidad' });
    if (this.filtros.tipoProducto) chips.push({ label: `Tipo: ${this.filtros.tipoProducto}`, key: 'tipoProducto' });
    if (this.filtros.precioDesde != null) chips.push({ label: `Desde $${this.filtros.precioDesde}`, key: 'precioDesde' });
    if (this.filtros.precioHasta != null) chips.push({ label: `Hasta $${this.filtros.precioHasta}`, key: 'precioHasta' });
    if (this.filtros.requiereProduccion) chips.push({ label: `Producción: ${this.filtros.requiereProduccion === 'true' ? 'Sí' : 'No'}`, key: 'requiereProduccion' });
    if (this.filtros.inventariable) chips.push({ label: `Inventariable: ${this.filtros.inventariable === 'true' ? 'Sí' : 'No'}`, key: 'inventariable' });
    if (this.filtros.ultimaEdicion) chips.push({ label: `Edición: ${this.filtros.ultimaEdicion}`, key: 'ultimaEdicion' });
    if (this.filtros.completitud === 'completo') chips.push({ label: 'Completos', key: 'completitud' });
    if (this.filtros.completitud === 'parcial') chips.push({ label: 'Parciales', key: 'completitud' });
    if (this.filtros.completitud === 'incompleto') chips.push({ label: 'Incompletos', key: 'completitud' });
    if (this.filtros.sinFoto) chips.push({ label: '📷 Sin foto', key: 'sinFoto' });
    if (this.filtros.categoria) {
      chips.push({
        label: this.filtros.categoria === ProductosComponent.SIN_CATEGORIA
          ? 'Sin categoría'
          : `Cat: ${this.filtros.categoria}`,
        key: 'categoria',
      });
    }
    if (this.filtros.subcategoria) chips.push({ label: `Sub: ${this.filtros.subcategoria}`, key: 'subcategoria' });
    const expMap: any = { oferta: 'Oferta', nuevo: 'Nuevo', destacado: 'Destacado', recomendado: 'Recomendado', masvendido: 'Más vendido' };
    if (this.filtros.exposicion) chips.push({ label: expMap[this.filtros.exposicion] || this.filtros.exposicion, key: 'exposicion' });
    if (this.filtros.tipoEntrega) chips.push({ label: `T.Entrega: ${this.filtros.tipoEntrega}`, key: 'tipoEntrega' });
    if (this.filtros.tiempoEntrega) chips.push({ label: `T.Tiempo: ${this.filtros.tiempoEntrega}`, key: 'tiempoEntrega' });
    const canalMap: any = { pos: 'POS', web: 'Web', shopify: 'Shopify' };
    if (this.filtros.canal) chips.push({ label: `Canal: ${canalMap[this.filtros.canal] || this.filtros.canal}`, key: 'canal' });
    if (this.filtros.aceptaAdiciones) chips.push({ label: `Adiciones: ${this.filtros.aceptaAdiciones === 'si' ? 'Sí' : 'No'}`, key: 'aceptaAdiciones' });
    if (this.filtros.aceptaCalendario) chips.push({ label: `Calendario: ${this.filtros.aceptaCalendario === 'si' ? 'Sí' : 'No'}`, key: 'aceptaCalendario' });
    if (this.filtros.permitePrecioManual) chips.push({ label: `Precio manual: ${this.filtros.permitePrecioManual === 'si' ? 'Sí' : 'No'}`, key: 'permitePrecioManual' });
    if (this.filtros.proveedorId && this.filtroProveedorActivo) {
      chips.push({
        label: `Proveedor: ${this.nombreProveedorFiltrado()}${this.filtros.proveedorRol === 'principal' ? ' (principal)' : ''}`,
        key: 'proveedor',
      });
    }
    return chips;
  }

  get hayFiltrosActivos(): boolean {
    return this.activeChips.length > 0;
  }

  // `activeChips` es un getter: devuelve un array NUEVO con objetos NUEVOS en
  // cada ciclo de detección de cambios. Sin trackBy el *ngFor los ve como items
  // distintos y destruye/recrea todos los <button> en cada tick — el mousedown
  // sobre la × pasa sobre un nodo que ya no existe al soltar el mouse, así que
  // el navegador nunca llega a emitir 'click' y el chip parece no responder.
  trackChip(_index: number, chip: { key: string }): string {
    return chip.key;
  }

  get searchPlaceholder(): string {
    const map: { [key: string]: string } = {
      referencia: 'Buscar por referencia (ej: ALM-804)…',
      titulo: 'Buscar por nombre de producto…',
      marca: 'Buscar por marca…',
      codigoBarras: 'Buscar por código de barras…',
      categoria: 'Buscar por categoría…',
      etiquetas: 'Buscar por etiqueta…',
      descripcion: 'Buscar en descripción…',
      caracAdicionales: 'Buscar en características adicionales…',
      garantias: 'Buscar en garantías…',
      restricciones: 'Buscar en restricciones…',
      cuidadoConsumo: 'Buscar en cómo cuidarse / consumirse…',
    };
    return map[this.filtros.searchBy] || 'Buscar…';
  }

  get masFilterCount(): number {
    let count = 0;
    if (this.filtros.precioDesde != null) count++;
    if (this.filtros.precioHasta != null) count++;
    if (this.filtros.requiereProduccion) count++;
    if (this.filtros.inventariable) count++;
    if (this.filtros.ultimaEdicion) count++;
    if (this.filtros.completitud) count++;
    if (this.filtros.sinFoto) count++;
    if (this.filtros.categoria) count++;
    if (this.filtros.subcategoria) count++;
    if (this.filtros.exposicion) count++;
    if (this.filtros.tipoEntrega) count++;
    if (this.filtros.tiempoEntrega) count++;
    if (this.filtros.canal) count++;
    if (this.filtros.aceptaAdiciones) count++;
    if (this.filtros.aceptaCalendario) count++;
    if (this.filtros.permitePrecioManual) count++;
    if (this.filtros.proveedorId && this.filtroProveedorActivo) count++;
    return count;
  }

  removerChip(key: string): void {
    if (key === 'texto') this.filtros.texto = '';
    else if (key === 'estado') this.filtros.estado = '';
    else if (key === 'disponibilidad') this.filtros.disponibilidad = '';
    else if (key === 'tipoProducto') this.filtros.tipoProducto = '';
    else if (key === 'precioDesde') this.filtros.precioDesde = null;
    else if (key === 'precioHasta') this.filtros.precioHasta = null;
    else if (key === 'requiereProduccion') this.filtros.requiereProduccion = '';
    else if (key === 'inventariable') this.filtros.inventariable = '';
    else if (key === 'ultimaEdicion') this.filtros.ultimaEdicion = '';
    else if (key === 'completitud') this.filtros.completitud = '';
    else if (key === 'sinFoto') this.filtros.sinFoto = '';
    else if (key === 'categoria') { this.filtros.categoria = ''; this.filtros.subcategoria = ''; this.subcategoriasList = []; }
    else if (key === 'subcategoria') this.filtros.subcategoria = '';
    else if (key === 'exposicion') this.filtros.exposicion = '';
    else if (key === 'tipoEntrega') this.filtros.tipoEntrega = '';
    else if (key === 'tiempoEntrega') this.filtros.tiempoEntrega = '';
    else if (key === 'canal') this.filtros.canal = '';
    else if (key === 'aceptaAdiciones') this.filtros.aceptaAdiciones = '';
    else if (key === 'aceptaCalendario') this.filtros.aceptaCalendario = '';
    else if (key === 'permitePrecioManual') this.filtros.permitePrecioManual = '';
    else if (key === 'proveedor') { this.filtros.proveedorId = ''; this.filtros.proveedorRol = 'cualquiera'; }
    this.resetPaginacion();
    this.cargarConFiltros();
  }

  // ---- Completitud del producto ----
  getProductCompleteness(row: any): { score: number; level: 'red' | 'yellow' | 'green'; tooltip: string } {
    const checks = [
      { label: 'Título', ok: !!(row.crearProducto?.titulo?.trim()), weight: 2 },
      { label: 'Descripción', ok: !!(row.crearProducto?.descripcion?.trim()), weight: 2 },
      { label: 'Imagen', ok: (row.crearProducto?.imagenesPrincipales?.length || 0) > 0, weight: 2 },
      { label: 'Precio', ok: (row.precio?.precioUnitarioConIva || 0) > 0, weight: 2 },
      { label: 'Referencia', ok: !!(row.identificacion?.referencia?.trim()), weight: 2 },
      { label: 'Categoría', ok: !!(row.categorias?.label || row._categoriaVista?.label), weight: 1 },
      { label: 'Peso', ok: (row.dimensiones?.pesoUnitarioProductoKg || 0) > 0, weight: 1 },
      { label: 'Garantías', ok: !!(row.crearProducto?.garantiasProducto?.trim()), weight: 1 },
      { label: 'T. Entrega', ok: !!(row.disponibilidad?.tiempoEntrega), weight: 1 },
    ];

    const totalWeight = checks.reduce((s, c) => s + c.weight, 0);
    const filledWeight = checks.filter(c => c.ok).reduce((s, c) => s + c.weight, 0);
    const score = Math.round((filledWeight / totalWeight) * 100);

    const missing = checks.filter(c => !c.ok).map(c => c.label);
    const tooltip = score === 100
      ? '✅ Producto completo'
      : `Faltan: ${missing.join(', ')}`;

    const level: 'red' | 'yellow' | 'green' = score >= 80 ? 'green' : score >= 50 ? 'yellow' : 'red';
    return { score, level, tooltip };
  }

  // ---- Método unificado de carga ----
  cargarConFiltros(): void {
    this.cargando = true;
    this.guardarFiltros();

    // UN SOLO camino (D-165). Antes, con 2+ caracteres en el buscador se
    // bifurcaba a `quickSearchProducts` y sobre esa respuesta se reaplicaban en
    // memoria SOLO estado, disponibilidad y tipo de producto: los otros 15
    // filtros (precio, categoría, subcategoría, producción, inventariable,
    // última edición, completitud, exposición, tipo y tiempo de entrega, canal,
    // adiciones, calendario, precio manual) se caían en silencio con los chips
    // encendidos. Además el total venía del servidor sin esos filtros mientras
    // las filas se recortaban acá, así que el paginador mentía y había
    // resultados válidos que no caían en ninguna página. Y como el endpoint
    // rápido ya excluye inactivos por su cuenta, "texto + Inactivos" daba
    // vacío SIEMPRE.
    //
    // `/v1/productos/all` resuelve texto y los 18 filtros juntos sobre el mismo
    // índice cacheado, hidrata solo la página y devuelve totales reales.
    this.service.getProductsFiltered(this.filtros, this.pageSize, this.currentPage, this.lastDocId ?? undefined, this.sortField ?? undefined, this.sortOrder)
      .subscribe({
        next: (response: any) => {
          const normalized = this.normalizeProducts(response.products);
          this.temp = [...normalized];
          this.rows = normalized;
          this.totalItems = response.pagination.totalItems;
          this.totalPages = response.pagination.totalPages;
          this.lastDocId = response.pagination.lastDocId;
          this.cargando = false;
        },
        error: (err) => {
          console.error('Error al cargar productos:', err);
          this.cargando = false;
        }
      });
  }

  onFiltroChange(): void {
    this.filterSubject.next();
  }

  onCategoriaChange(): void {
    this.filtros.subcategoria = '';
    this.subcategoriasList = [];
    this.actualizarSubcategorias(this.filtros.categoria);
    this.filterSubject.next();
  }

  actualizarSubcategorias(categoriaLabel: string): void {
    const cat = this.categoriasList.find(c => c.label === categoriaLabel);
    this.subcategoriasList = cat ? cat.children.map(c => c.label).filter(Boolean) : [];
  }

  onSearchInput(event: any): void {
    this.searchSubject.next(event.target.value);
  }

  /**
   * Ticket 1414: al volver al listado el buscador conserva la búsqueda anterior
   * (sesión) y lo que se escribía se pegaba detrás («2292ALM-2688»). Al entrar
   * al campo se selecciona el texto, así lo nuevo lo reemplaza.
   */
  seleccionarBusquedaPrevia(event: FocusEvent): void {
    const input = event.target as HTMLInputElement | null;
    if (input?.value) input.select();
  }

  onSearchCriteriaChange(): void {
    if (this.filtros.texto?.trim().length >= 2) {
      this.searchSubject.next(this.filtros.texto);
    }
    this.guardarFiltros();
  }

  limpiarTexto(): void {
    this.filtros.texto = '';
    // Por el mismo buscador: si va directo a cargar, `distinctUntilChanged`
    // recuerda el texto viejo y volver a escribirlo no buscaba nada.
    this.searchSubject.next('');
  }

  onPrecioBlur(): void {
    this.resetPaginacion();
    this.cargarConFiltros();
  }

  // Alias — mantiene compatibilidad con llamadas desde eliminar, importar, duplicar, etc.
  cargarDatos() {
    this.cargarConFiltros();
  }

  // Cargar proveedores para filtro
  cargarProveedores() {
    this.loadingProveedores = true;
    this.proveedoresService.getProveedoresActivos().subscribe({
      next: (proveedores) => {
        this.proveedores = proveedores || [];
        this.loadingProveedores = false;
      },
      error: (error) => {
        console.error('Error cargando proveedores:', error);
        this.loadingProveedores = false;
      }
    });
  }

  // Filtrar por proveedor
  onProveedorChange() {
    this.currentPage = 1;
    this.lastDocId = null;
    this.cargarDatosFiltrados();
  }

  // Filtrar solo productos dropshipping
  onToggleDropshipping() {
    this.currentPage = 1;
    this.lastDocId = null;
    this.selectedProveedor = null; // Limpiar filtro de proveedor
    this.cargarDatosFiltrados();
  }

  // Limpiar filtros — restaura al estado default (sin filtro de estado, muestra activos e inactivos)
  limpiarFiltros() {
    this.filtros = {
      texto: '',
      searchBy: 'referencia',
      estado: '',
      disponibilidad: '',
      tipoProducto: '',
      precioDesde: null,
      precioHasta: null,
      requiereProduccion: '',
      inventariable: '',
      ultimaEdicion: '',
      completitud: '',
      sinFoto: '',
      categoria: '',
      subcategoria: '',
      exposicion: '',
      tipoEntrega: '',
      tiempoEntrega: '',
      canal: '',
      aceptaAdiciones: '',
      aceptaCalendario: '',
      permitePrecioManual: '',
      proveedorId: '',
      proveedorRol: 'cualquiera',
    };
    this.subcategoriasList = [];
    this.selectedProductos = [];
    this.selectedIds.clear();
    this.selectedProveedor = null;
    this.mostrarSoloDropshipping = false;
    this.resetPaginacion();
    this.cargarConFiltros();
  }

  // Cargar datos con filtros aplicados
  cargarDatosFiltrados() {
    this.cargando = true;
    
    if (this.selectedProveedor) {
      // Filtrar por proveedor específico
      this.service.getProductosByProveedor(this.selectedProveedor, this.pageSize, this.currentPage).subscribe((response: any) => {
        const normalized = this.normalizeProducts(response.products);
        this.temp = [...normalized];
        this.rows = normalized;
        this.totalItems = response.pagination.totalItems;
        this.totalPages = response.pagination.totalPages;
        this.cargando = false;
      }, error => {
        console.error("Error al cargar productos por proveedor:", error);
        this.cargando = false;
      });
    } else if (this.mostrarSoloDropshipping) {
      // Filtrar solo productos dropshipping
      this.service.getProductosDropshipping(this.pageSize, this.currentPage).subscribe((response: any) => {
        const normalized = this.normalizeProducts(response.products);
        this.temp = [...normalized];
        this.rows = normalized;
        this.totalItems = response.pagination.totalItems;
        this.totalPages = response.pagination.totalPages;
        this.cargando = false;
      }, error => {
        console.error("Error al cargar productos dropshipping:", error);
        this.cargando = false;
      });
    } else {
      // Sin filtros, cargar todos
      this.cargarDatos();
    }
  }

  // Cambiar página

  onPageChange(event: any) {
    const newPageSize = event.rows || this.pageSize;
    let newFirst = event.first ?? 0;
    let newCurrentPage = Math.floor(newFirst / newPageSize) + 1;
    const newSortField = event.sortField || null;
    const newSortOrder = event.sortOrder === -1 ? -1 : 1;

    const sortChanged = newSortField !== this.sortField || newSortOrder !== this.sortOrder;
    // Al reordenar se vuelve al principio: la página N del orden viejo no tiene
    // nada que ver con la página N del nuevo.
    if (sortChanged) { newCurrentPage = 1; newFirst = 0; }

    if (newPageSize !== this.pageSize || newCurrentPage !== this.currentPage || sortChanged) {
      this.pageSize = newPageSize;
      this.currentPage = newCurrentPage;
      this.first = newFirst;
      this.sortField = newSortField;
      this.sortOrder = newSortOrder;
      this.lastDocId = null;
      this.cargarConFiltros();
    }
  }



  crearProducto() {
    sessionStorage.removeItem('infoForms');
    this.router.navigateByUrl('productos/crearProductos');
  }

  /**
   * Creación rápida: el formulario corto, en blanco.
   *
   * Borra `productoLiteEditar` a propósito. Esa llave es la que pone
   * `editarProductoRapido()`, y si queda de una visita anterior la pantalla
   * abre en modo edición: se vería el producto de antes y guardar lo pisaría
   * en vez de crear uno nuevo.
   */
  crearProductoRapido() {
    sessionStorage.removeItem('productoLiteEditar');
    this.router.navigateByUrl('productos/crear-rapido');
  }

  editarProducto(row) {
    console.log(row);
    sessionStorage.setItem('infoForms', JSON.stringify(row));
    this.router.navigateByUrl('productos/crearProductos');
  }

  /**
   * ¿Esta empresa tiene habilitada la creación/edición rápida?
   *
   * Se mira el MISMO permiso que decide el menú lateral: el array `menus` del
   * rol, que llega a `localStorage.authorizedMenuItems`. Sin esto, la opción
   * del listado aparecería en empresas que no tienen el módulo y el interruptor
   * por empresa quedaría a medias.
   *
   * El rol de administrador NO se compara con `===`: no se llama igual en todas
   * las empresas ("ADMINISTRADOR FULL OH", "Administrador LT"...), y una
   * comparación exacta escondería la opción a administradores reales.
   *
   * NO puede ser un getter: se usa dos veces dentro del `ng-template` de fila
   * de la tabla, así que Angular lo evaluaría por cada fila en CADA ciclo de
   * detección de cambios (y en desarrollo son dos por ciclo). Con 50 filas en
   * pantalla eso son cientos de `JSON.parse` de localStorage por cada tecla,
   * scroll o click, y la tabla se siente trabada. El permiso no cambia
   * mientras la pantalla está abierta, así que se calcula una sola vez.
   */
  puedeEdicionRapida = false;

  private calcularPuedeEdicionRapida(): boolean {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const rol = String(user?.rol || '').toLowerCase();
      if (rol.includes('administrador')) return true;

      const rutas = JSON.parse(localStorage.getItem('authorizedMenuItems') || '[]')
        .map((i: any) => i?.path);
      return rutas.includes('productos/crear-rapido');
    } catch {
      return false;
    }
  }

  /**
   * Edición rápida: los mismos campos del formulario corto (título, precio,
   * IVA, categoría, imagen). Llave propia y no `infoForms`, que es la del
   * formulario completo — compartirla dejaría a una pantalla en el modo de la
   * otra al navegar entre las dos.
   *
   * No borra nada de lo que no muestra: el guardado manda solo las llaves que
   * cambian y el backend fusiona con lo que ya estaba.
   */
  editarProductoRapido(row) {
    sessionStorage.setItem('productoLiteEditar', JSON.stringify(row));
    this.router.navigateByUrl('productos/crear-rapido');
  }

  configurarDropshipping(row) {
    console.log(row);
    sessionStorage.setItem('infoForms', JSON.stringify(row));
    sessionStorage.setItem('openDropshippingTab', 'true');
    this.router.navigateByUrl('productos/crearProductos');
  }

  duplicarProducto(row) {
    console.log('Producto a duplicar:', row);
    
    // Mostrar confirmación antes de duplicar
    Swal.fire({
      title: '¿Duplicar Producto?',
      html: `
        <div style="text-align: left; margin: 20px 0;">
          <p><strong>Producto:</strong> ${row.crearProducto?.titulo || 'Sin título'}</p>
          <p><strong>Referencia actual:</strong> ${row.identificacion?.referencia || 'Sin referencia'}</p>
          <hr>
          <p style="color: #666; font-size: 14px;">
            Se creará una copia del producto con una nueva referencia (formato <strong>${row.identificacion?.referencia || 'REF'}-COPIA-XXXXXX</strong>).<br>
            El sufijo final se genera al confirmar y se mostrará en el siguiente paso.
          </p>
          <p style="color: #b45309; font-size: 14px; background:#fef6e7; border:1px solid #f6dfb4; border-radius:8px; padding:8px 10px;">
            <strong>La copia queda con el precio en $0.</strong> No hereda el precio del original
            (ni el unitario, ni los rangos por volumen, ni los precios por tipo de cliente):
            hay que ponerle su precio antes de activarla.
          </p>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#28a745',
      cancelButtonColor: '#6c757d',
      confirmButtonText: '<i class="fa fa-copy"></i> Sí, duplicar',
      cancelButtonText: '<i class="fa fa-times"></i> Cancelar',
      focusCancel: true,
      customClass: {
        popup: 'swal-wide'
      }
    }).then((result) => {
      if (result.isConfirmed) {
        this.ejecutarDuplicacion(row);
      }
    });
  }

  /**
   * Deja el duplicado SIN precio (todo en cero).
   *
   * Por qué: un duplicado heredaba el precio del original, así que bastaba con
   * que alguien olvidara editarlo y lo activara para vender un producto al
   * precio de otro. El duplicado ya nace inactivo, pero eso no alcanza: se
   * activa con un clic y nadie vuelve a mirar el precio.
   *
   * Se limpian TODAS las fuentes de precio, no solo la base — si quedara una,
   * el cero sería mentira:
   *  - `preciosVolumen`: al vender, el rango de volumen le GANA al precio
   *    unitario (`orderCalculationService.js:41`). Con la base en 0 y un rango
   *    heredado, se cobraría el rango. Es exactamente el caso de ALMARA, donde
   *    el 99,8% de los productos tienen rangos.
   *  - `preciosPorTipoCliente`: el frontend lo aplica ANTES que el precio base
   *    (`payment.service.ts:402`). Es el caso de OH MY STORE y HARMONY LENS,
   *    con 98,9% y 84,7% de sus productos con estos precios.
   *  - `precio.variantesOsmosis`: es el respaldo desde el que Shopify arma sus
   *    listas de precio (`marketPricingService.js:57`), y viene del producto
   *    original — igual que los IDs de integración, que ya se limpian.
   *
   * Lo que SÍ se conserva: el **porcentaje de IVA** (es un atributo tributario
   * del producto, no un precio; ponerlo en 0 convertiría en exento algo que no
   * lo es) y el **costo** (no interviene en lo que se le cobra al cliente y
   * sirve para el margen cuando se ponga el precio nuevo).
   */
  private limpiarPreciosDelDuplicado(producto: any): void {
    if (!producto.precio) producto.precio = {};
    const precio = producto.precio;

    precio.precioUnitarioSinIva = 0;
    precio.precioUnitarioConIva = 0;
    precio.valorIva = 0;

    // Rangos de volumen: se va sin ninguno (es el estado natural de un producto
    // que todavía no tiene precio).
    precio.preciosVolumen = [];

    // Campos derivados del volumen — solo se tocan si el producto los traía,
    // para no inventar claves nuevas en documentos que no las tienen.
    ['precioPorVolumenSinIva', 'precioIvaPorVolumen', 'precioTotalVolumenConIva']
      .forEach(campo => {
        if (precio[campo] !== undefined) precio[campo] = '0';
      });

    // Espejo de precios de Osmosis: pertenece al producto original.
    delete precio.variantesOsmosis;

    // Precios por tipo de cliente (van fuera de `precio`, en la raíz).
    producto.preciosPorTipoCliente = [];
  }

  private async ejecutarDuplicacion(row) {
    // Mostrar loading
    Swal.fire({
      title: 'Duplicando producto...',
      text: 'Creando el producto. Por favor espera.',
      allowOutsideClick: false,
      showConfirmButton: false,
      didOpen: () => { Swal.showLoading(); }
    });

    const timestamp = new Date().getTime().toString().slice(-6);
    const productoDuplicado = this.utilsService.deepClone(row);

    // Quitar IDs para que el backend genere uno nuevo
    delete productoDuplicado.id;
    delete productoDuplicado._id;
    delete productoDuplicado.cd;
    delete productoDuplicado.date_edit;

    // Limpiar IDs de integraciones externas (Shopify, Fulfillment) — no deben heredarse
    if (productoDuplicado.integrations) {
      productoDuplicado.integrations = {};
    }

    // Limpiar stock — el duplicado parte en cero hasta que se configure
    if (productoDuplicado.disponibilidad) {
      productoDuplicado.disponibilidad.cantidadDisponible = 0;
      productoDuplicado.disponibilidad.cantidadDisponibleGlobal = 0;
    }

    // Duplicado queda INACTIVO por defecto hasta que el usuario lo revise y active
    if (productoDuplicado.exposicion) {
      productoDuplicado.exposicion.activar = false;
    }

    // Nueva referencia única
    if (productoDuplicado.identificacion?.referencia) {
      productoDuplicado.identificacion.referencia = `${productoDuplicado.identificacion.referencia}-COPIA-${timestamp}`;
    }

    // Título diferenciado
    if (productoDuplicado.crearProducto?.titulo) {
      productoDuplicado.crearProducto.titulo = `Copia de ${productoDuplicado.crearProducto.titulo}`;
    }

    // Código de barras único
    if (productoDuplicado.identificacion?.codigoBarras) {
      productoDuplicado.identificacion.codigoBarras = `${productoDuplicado.identificacion.codigoBarras}-${timestamp}`;
    }

    // Las imágenes referencian una URL de Storage única por producto: el duplicado
    // no puede heredarlas, debe quedar sin imágenes hasta que el usuario suba las suyas.
    if (productoDuplicado.crearProducto) {
      productoDuplicado.crearProducto.imagenesPrincipales = [];
      productoDuplicado.crearProducto.imagenesSecundarias = [];
    }

    // Precios en CERO — el duplicado nunca hereda el precio del original.
    this.limpiarPreciosDelDuplicado(productoDuplicado);

    this.service.createProduct(productoDuplicado).subscribe({
      next: (response: any) => {
        Swal.close();
        this.cargarDatos();

        // El backend responde el producto guardado directamente (res.send(product)),
        // no envuelto en .product/.data — hay que usar `response` tal cual para
        // reflejar el cd y la referencia REALES (el backend puede renombrar la
        // referencia si detecta colisión, ver controllers/productos.js).
        const productoGuardado = response?.cd ? response : productoDuplicado;
        this.toastr.success(
          `"${productoGuardado.crearProducto?.titulo}" creado como inactivo`,
          'Producto duplicado',
          { timeOut: 5000 }
        );

        Swal.fire({
          title: '¡Producto duplicado!',
          html: `
            <div style="text-align:left; margin: 16px 0;">
              <p><strong>Nuevo título:</strong> ${productoGuardado.crearProducto?.titulo}</p>
              <p><strong>Nueva referencia:</strong> <span style="color:#28a745; font-weight:bold;">${productoGuardado.identificacion?.referencia}</span></p>
              <p class="text-warning"><i class="fa fa-info-circle"></i> El producto quedó <strong>inactivo</strong>. Actívalo después de revisarlo.</p>
              <p class="text-warning"><i class="fa fa-info-circle"></i> El duplicado quedó con <strong>precio en $0</strong>. Ponle su precio antes de activarlo.</p>
              <p class="text-warning"><i class="fa fa-info-circle"></i> El duplicado no incluye imágenes. Súbelas de nuevo antes de activarlo.</p>
            </div>
          `,
          icon: 'success',
          confirmButtonText: 'Perfecto',
          showCancelButton: true,
          cancelButtonText: 'Editar ahora',
          confirmButtonColor: '#28a745',
          cancelButtonColor: '#007bff'
        }).then((result) => {
          if (result.isDismissed && result.dismiss === Swal.DismissReason.cancel) {
            sessionStorage.setItem('infoForms', JSON.stringify(productoGuardado));
            this.router.navigateByUrl('productos/crearProductos');
          }
        });
      },
      error: (error) => {
        // El backend puede retornar error aunque el producto SÍ fue creado
        // (fallo en proceso posterior como sync de integraciones).
        // Estrategia: buscar el producto por la nueva referencia para confirmar.
        Swal.close();

        const nuevaReferencia = productoDuplicado.identificacion?.referencia;
        this.service.getProductsFiltered({ texto: nuevaReferencia || '', estado: '' }, 5, 1).subscribe({
          next: (r: any) => {
            const productos = r?.products || [];
            const encontrado = productos.find((p: any) => p.identificacion?.referencia === nuevaReferencia);

            if (encontrado) {
              // El producto SÍ fue creado a pesar del error (fallo post-proceso)
              this.cargarDatos();
              this.toastr.success(
                `"${productoDuplicado.crearProducto?.titulo}" creado como inactivo`,
                'Producto duplicado',
                { timeOut: 5000 }
              );
              Swal.fire({
                title: '¡Producto duplicado!',
                html: `<div style="text-align:left; margin: 16px 0;">
                  <p><strong>Nuevo título:</strong> ${productoDuplicado.crearProducto?.titulo}</p>
                  <p><strong>Nueva referencia:</strong> <span style="color:#28a745; font-weight:bold;">${nuevaReferencia}</span></p>
                  <p class="text-warning"><i class="fa fa-info-circle"></i> El producto quedó <strong>inactivo</strong>. Actívalo después de revisarlo.</p>
                  <p class="text-warning"><i class="fa fa-info-circle"></i> El duplicado quedó con <strong>precio en $0</strong>. Ponle su precio antes de activarlo.</p>
                </div>`,
                icon: 'success',
                confirmButtonText: 'Perfecto',
                showCancelButton: true,
                cancelButtonText: 'Editar ahora',
                confirmButtonColor: '#28a745',
                cancelButtonColor: '#007bff'
              }).then((result) => {
                if (result.isDismissed && result.dismiss === Swal.DismissReason.cancel) {
                  sessionStorage.setItem('infoForms', JSON.stringify(encontrado));
                  this.router.navigateByUrl('productos/crearProductos');
                }
              });
            } else {
              // El producto NO fue creado — error real
              this.cargarDatos();
              const errorMsg = error?.error?.msg || error?.error?.message || error?.message || 'Error desconocido';
              Swal.fire({
                title: 'Error al duplicar',
                html: `<div style="text-align:left; margin:16px 0;">
                  <p><i class="fa fa-exclamation-triangle" style="color:#dc3545;"></i> Ocurrió un error durante la duplicación.</p>
                  <p><strong>Detalle:</strong> ${errorMsg}</p>
                </div>`,
                icon: 'error',
                confirmButtonText: 'Aceptar',
                confirmButtonColor: '#dc3545'
              });
            }
          },
          error: () => {
            // No se pudo verificar — aviso genérico
            this.cargarDatos();
            Swal.fire({
              title: 'Verifica el listado',
              text: 'Hubo un error en la duplicación. Es posible que el producto sí haya sido creado. Revisa el listado antes de intentar nuevamente.',
              icon: 'warning',
              confirmButtonText: 'Ver listado',
              confirmButtonColor: '#f59e0b'
            });
          }
        });
      }
    });
  }

  // Mantenido por compatibilidad con el HTML — delega al nuevo sistema
  updateFilter(event: any) {
    this.onSearchInput(event);
  }

  toggleEstado(row: any): void {
    const nuevoEstado = !row.exposicion?.activar;
    const accion = nuevoEstado ? 'activar' : 'desactivar';

    Swal.fire({
      title: `¿${nuevoEstado ? 'Activar' : 'Desactivar'} producto?`,
      text: `"${row.crearProducto?.titulo}"`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: nuevoEstado ? 'Sí, activar' : 'Sí, desactivar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: nuevoEstado ? '#28a745' : '#dc3545',
      cancelButtonColor: '#6c757d'
    }).then(result => {
      if (!result.isConfirmed) return;

      // Optimistic update
      const valorAnterior = row.exposicion?.activar;
      if (row.exposicion) row.exposicion.activar = nuevoEstado;
      row._guardandoEstado = true;

      // Solo cambia el estado del producto existente. Antes se mandaba la fila
      // completa a /productos/create, que crea OTRO producto con referencia
      // aleatoria y deja el original igual (tickets 1198 y 1199).
      this.service.bulkPatchProductos([this.rowId(row)], accion).subscribe({
        next: (res: any) => {
          if (res?.success === false) {
            if (row.exposicion) row.exposicion.activar = valorAnterior;
            row._guardandoEstado = false;
            this.toastr.error('No se pudo cambiar el estado', 'Error');
            return;
          }
          row._guardandoEstado = false;
          this.toastr.success(
            `Producto ${nuevoEstado ? 'activado' : 'desactivado'}`,
            row.crearProducto?.titulo,
            { timeOut: 3000 }
          );
        },
        error: () => {
          // Revertir
          if (row.exposicion) row.exposicion.activar = valorAnterior;
          row._guardandoEstado = false;
          this.toastr.error('No se pudo cambiar el estado', 'Error');
        }
      });
    });
  }

  toggleDisponibilidad(row: any): void {
    const nuevaDisp = !row.exposicion?.disponible;

    Swal.fire({
      title: `¿Marcar como ${nuevaDisp ? 'Disponible' : 'Agotado'}?`,
      text: `"${row.crearProducto?.titulo}"`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: nuevaDisp ? 'Sí, disponible' : 'Sí, agotado',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: nuevaDisp ? '#17a2b8' : '#6c757d',
      cancelButtonColor: '#6c757d'
    }).then(result => {
      if (!result.isConfirmed) return;

      const valorAnterior = row.exposicion?.disponible;
      if (row.exposicion) row.exposicion.disponible = nuevaDisp;
      row._guardandoDisp = true;

      this.service.bulkPatchProductos([this.rowId(row)], nuevaDisp ? 'disponible' : 'agotado').subscribe({
        next: (res: any) => {
          if (res?.success === false) {
            if (row.exposicion) row.exposicion.disponible = valorAnterior;
            row._guardandoDisp = false;
            this.toastr.error('No se pudo cambiar la disponibilidad', 'Error');
            return;
          }
          row._guardandoDisp = false;
          this.toastr.success(
            `Marcado como ${nuevaDisp ? 'disponible' : 'agotado'}`,
            row.crearProducto?.titulo,
            { timeOut: 3000 }
          );
        },
        error: () => {
          if (row.exposicion) row.exposicion.disponible = valorAnterior;
          row._guardandoDisp = false;
          this.toastr.error('No se pudo cambiar la disponibilidad', 'Error');
        }
      });
    });
  }

  // ---- Selección múltiple ----
  private rowId(row: any): string {
    return row.cd || row.id || row._id || '';
  }

  get allPageSelected(): boolean {
    return this.rows.length > 0 && this.rows.every(r => this.selectedIds.has(this.rowId(r)));
  }

  isSelected(row: any): boolean {
    return this.selectedIds.has(this.rowId(row));
  }

  toggleSelectAll(): void {
    if (this.allPageSelected) {
      this.rows.forEach(r => this.selectedIds.delete(this.rowId(r)));
      this.selectedProductos = this.selectedProductos.filter(p => !this.rows.some(r => this.rowId(r) === this.rowId(p)));
    } else {
      this.rows.forEach(r => {
        const id = this.rowId(r);
        if (!this.selectedIds.has(id)) {
          this.selectedIds.add(id);
          this.selectedProductos = [...this.selectedProductos, r];
        }
      });
    }
  }

  toggleSelectRow(row: any): void {
    const id = this.rowId(row);
    if (this.selectedIds.has(id)) {
      this.selectedIds.delete(id);
      this.selectedProductos = this.selectedProductos.filter(p => this.rowId(p) !== id);
    } else {
      this.selectedIds.add(id);
      this.selectedProductos = [...this.selectedProductos, row];
    }
  }

  /** Ticket 1389 (E1.16): «Catálogo web» y «Catálogo por link» de los productos seleccionados. */
  async catalogosMasivo(): Promise<void> {
    const n = this.selectedProductos.length;
    if (n === 0) return;
    const ids = this.selectedProductos.map(p => this.rowId(p)).filter(Boolean);
    const canales = await this.canalesCatalogo.editarMasivo(
      { cds: ids }, `${n} producto${n !== 1 ? 's' : ''} seleccionado${n !== 1 ? 's' : ''}.`,
      (ok, texto) => (ok ? this.toastr.success(texto, 'Listo') : this.toastr.error(texto, 'Catálogos')),
    );
    if (!canales) return;
    this.rows = this.rows.map(r => (this.selectedIds.has(this.rowId(r)) ? { ...r, canalesCatalogo: { ...(r.canalesCatalogo || {}), ...canales } } : r));
    this.temp = [...this.rows];
  }

  async accionMasiva(accion: 'activar' | 'desactivar' | 'disponible' | 'agotado' | 'eliminar'): Promise<void> {
    const n = this.selectedProductos.length;
    if (n === 0) return;

    if (accion === 'eliminar') {
      const confirmed = await Swal.fire({
        title: `¿Eliminar ${n} producto${n !== 1 ? 's' : ''}?`,
        text: 'Esta acción no se puede deshacer.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: `Eliminar ${n} producto${n !== 1 ? 's' : ''}`,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#dc3545'
      });
      if (!confirmed.isConfirmed) return;
    }

    this.ejecutandoAccionMasiva = true;
    const ids = this.selectedProductos.map(p => this.rowId(p)).filter(Boolean);

    try {
      const resultado: any = await this.service.bulkPatchProductos(ids, accion).toPromise();

      // Actualizar filas en memoria sin recargar (excepto eliminar)
      if (accion !== 'eliminar') {
        this.rows = this.rows.map(r => {
          if (!this.selectedIds.has(this.rowId(r))) return r;
          const exp = { ...(r.exposicion || {}) };
          if (accion === 'activar')    exp.activar    = true;
          if (accion === 'desactivar') exp.activar    = false;
          if (accion === 'disponible') exp.disponible = true;
          if (accion === 'agotado')    exp.disponible = false;
          return { ...r, exposicion: exp };
        });
        this.temp = [...this.rows];
      }

      // Limpiar selección
      this.selectedProductos = [];
      this.selectedIds.clear();

      if (accion === 'eliminar') this.cargarConFiltros();

      const procesados = resultado?.procesados ?? ids.length;
      const omitidos   = resultado?.omitidos   ?? 0;
      const msgOmit    = omitidos > 0 ? ` (${omitidos} con stock no eliminados)` : '';
      this.toastr.success(
        `${procesados} producto${procesados !== 1 ? 's' : ''} ${accion === 'eliminar' ? 'eliminado' : 'actualizado'}${procesados !== 1 ? 's' : ''}${msgOmit}`,
        'Listo', { timeOut: 4000 }
      );
    } catch (err: any) {
      const msg = err?.error?.message || 'Error al aplicar la acción';
      this.toastr.error(msg, 'Error');
    } finally {
      this.ejecutandoAccionMasiva = false;
    }
  }

  viewProduct(row) {
    const config: NgbModalOptions = {
      backdrop: true,
      size: 'lg',
      keyboard: true,
      centered: true,
      animation: true,
      scrollable: true,
      windowClass: 'product-preview-modal'
    }
    const modalRef = this.modalService.open(ProductDetailsComponent, config);
    modalRef.componentInstance.producto = row;
    modalRef.componentInstance.isView = true;
    modalRef.componentInstance.permiteEdicionRapida = this.puedeEdicionRapida;
    modalRef.result.then((result) => {
      if (result === 'edit-rapido') {
        this.editarProductoRapido(row);
      } else if (result === 'edit') {
        this.editarProducto(row);
      }
    }, () => {});
  }

  eliminarProducto(row) {
    const generalContext = this;
    Swal.fire({
      title: '¿Está seguro de eliminar el producto?',
      text: 'Esta acción no se puede revertir',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        if (Array.isArray(row.crearProducto.imagenesPrincipales) && row.crearProducto.imagenesPrincipales?.length > 0) {
          // this.imageService.eliminarImagen(row.crearProducto.imagenesPrincipales[0].path);
        }
        this.service.deleteProducto(row).subscribe({
          next(value: any) {
            generalContext.cargarDatos();
            Swal.fire({
              title: 'Producto eliminado',
              text: 'El producto se ha eliminado correctamente',
              icon: 'success'
            });
          },
          error(err: any) {
            Swal.fire({
              title: 'Error',
              text: 'No se ha podido eliminar el producto',
              icon: 'error'
            });
          }
        })
      }
    });
  }

  exportToExcel() {
    this.showExportDialog = true;
    if (this.especificacionesActivas) void this.cargarEsquemasParaExport();
  }

  // ── Hoja «Especificaciones» del export (bandera `categoryAttributes`, ticket 1234, F2-42, F3; design.md E10) ──
  //
  // Con la bandera, el diálogo ofrece elegir una categoría y el libro suma la hoja «Especificaciones» con los
  // productos exportados de esa categoría y de sus subcategorías. Los valores salen de los documentos COMPLETOS
  // que el export ya trae (fetchAllProductosParaExport) o de los seleccionados en la tabla: no hay ruta de
  // lectura nueva ni valores del índice. La lógica (qué productos, qué columnas, formato de cada celda) es PURA y
  // vive en services/catalogo/hoja-especificaciones.ts, con el mismo formato de encabezados que la plantilla del
  // importador: la hoja exportada se reimporta tal cual. Apagada, el libro es el de siempre.

  get especificacionesActivas(): boolean {
    return this.features.isEnabled(BANDERA_ATRIBUTOS);
  }

  /** Lee los esquemas de la empresa para ofrecer las categorías. Si falla, no se ofrece nada y el export es el de siempre. */
  async cargarEsquemasParaExport(): Promise<void> {
    if (!this.especificacionesActivas) return;
    try {
      const r = await firstValueFrom(this.atributos.getSchemas());
      this.exportEsquemas = r;
      this.exportCategoriasEsp = this.conCategoriasPadre(rutasParaPlantilla(r && r.schemas, r && r.indice), r && r.indice);
    } catch {
      this.exportEsquemas = null;
      this.exportCategoriasEsp = [];
    }
    if (!this.exportCategoriasEsp.some(c => c.ruta === this.exportCategoriaEsp)) this.exportCategoriaEsp = '';
  }

  /**
   * Además de las categorías con atributos, se ofrecen sus padres aunque no tengan atributos propios: elegir
   * «Electrónica» trae los productos de «Electrónica > Routers» (spec: la categoría o sus subcategorías).
   */
  private conCategoriasPadre(rutas: RutaDePlantilla[], indice: any): RutaDePlantilla[] {
    const nombres: Record<string, string[]> = indice && indice.rutas && typeof indice.rutas === 'object' ? indice.rutas : {};
    const ya = new Set(rutas.map(r => r.ruta));
    const extra: RutaDePlantilla[] = [];
    for (const r of rutas) {
      const partes = r.ruta.split(' > ');
      for (let i = 1; i < partes.length; i++) {
        const padre = partes.slice(0, i).join(' > ');
        if (ya.has(padre) || !Object.prototype.hasOwnProperty.call(nombres, padre)) continue;
        ya.add(padre);
        extra.push({ ruta: padre, etiqueta: (nombres[padre] || []).join(' > ') || padre, atributos: 0, heredados: 0 });
      }
    }
    return [...rutas, ...extra].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
  }

  /**
   * Suma la hoja «Especificaciones» al libro. No hace nada sin bandera, sin categoría elegida o sin esquemas.
   * Si la categoría no tiene productos en lo exportado, el libro sale sin la hoja y se avisa.
   */
  private sumarHojaEspecificaciones(wb: XLSX.WorkBook, source: any[]): void {
    if (!this.especificacionesActivas || !this.exportCategoriaEsp || !this.exportEsquemas) return;
    // Solo lo que lee la ubicación y la hoja, con `categorias` como la lee el servidor (el texto original).
    const docs = source.map(p => ({
      categorias: p && p._categoriasTexto !== undefined ? p._categoriasTexto : p?.categorias,
      exposicion: p?.exposicion,
      identificacion: p?.identificacion,
      attributes: p?.attributes,
    }));
    const hoja = hojaDeExportacion(docs, this.exportCategoriaEsp, this.exportEsquemas.indice, this.exportEsquemas.schemas);
    const sinReferencia = hoja.sinReferencia;
    const sinRuta = hoja.sinRuta;
    const hayHoja = hoja.incluidos > 0 && hoja.columnas.length > 0;
    if (!hayHoja) {
      if (sinReferencia === 0 && sinRuta === 0 && hoja.incluidos === 0) {
        this.toastr.info(this.translate.instant('productos.exportarEspecificaciones.sinProductos'), 'Exportar');
      } else {
        this.toastr.warning(this.translate.instant('productos.exportarEspecificaciones.sinHojaOmitidos', { sinReferencia, sinRuta }), 'Exportar');
      }
      return;
    }
    const ws = XLSX.utils.aoa_to_sheet(hoja.filas);
    ws['!cols'] = hoja.filas[0].map((_, i) => ({ wch: i === 0 ? 20 : 24 }));
    XLSX.utils.book_append_sheet(wb, ws, HOJA_ESPECIFICACIONES);
    // Lo que la hoja deja fuera se avisa: no hay que creer que salió completa.
    if (sinReferencia > 0 || sinRuta > 0) {
      this.toastr.warning(this.translate.instant('productos.exportarEspecificaciones.omitidos', { sinReferencia, sinRuta }), 'Exportar');
    }
    if (hoja.clavesConTipoDistinto.length > 0) {
      this.toastr.warning(
        this.translate.instant('productos.exportarEspecificaciones.tiposDistintos', { claves: hoja.clavesConTipoDistinto.join(', ') }),
        'Exportar',
      );
    }
  }

  /** Quién surte cada producto (nombres), traído solo cuando el archivo lleva las columnas de proveedor. */
  private proveedoresDeExport: Record<string, { principal: string; secundarios: string[] }> = {};

  /** Ticket 1733: suma las dos columnas de proveedor al export, solo con `comprasV2` y una sola vez. */
  private agregarColumnasDeProveedorAlExport(): void {
    if (!this.filtroProveedorActivo || this.exportColumnas.some(c => c.key === 'proveedorPrincipal')) return;
    const de = (r: any) => this.proveedoresDeExport[this.rowId(r)];
    this.exportColumnas.push(
      { label: 'Proveedor principal', key: 'proveedorPrincipal', selected: true, soloSalida: true, getValue: (r: any) => de(r)?.principal || '' },
      { label: 'Proveedores secundarios (separados por coma)', key: 'proveedoresSecundarios', selected: true, soloSalida: true, getValue: (r: any) => (de(r)?.secundarios || []).join(', ') },
    );
  }

  /**
   * Trae quién surte cada producto (una sola consulta) si el archivo lleva columnas de proveedor.
   * Devuelve false si no se pudo: en ese caso NO se exporta, porque un archivo con esas columnas
   * vacías diría «sin proveedor» de productos que sí lo tienen.
   */
  private async prepararProveedoresParaExport(cols: { soloSalida?: boolean }[]): Promise<boolean> {
    if (!cols.some(c => c.soloSalida)) return true;
    try {
      const r = await firstValueFrom(this.inventarioService.resumenProveedoresPorProducto());
      this.proveedoresDeExport = r?.productos || {};
      return true;
    } catch {
      this.toastr.error('No se pudo traer qué proveedor surte cada producto. Intenta de nuevo o desmarca las columnas de proveedor.', 'Exportar');
      return false;
    }
  }

  doExport(): void {
    const cols = this.exportColumnas.filter(c => c.selected);
    if (!cols.length) {
      this.toastr.warning('Selecciona al menos una columna para exportar.', 'Exportar');
      return;
    }

    // Caso 1: hay productos seleccionados → exportar solo esos (ya están en memoria).
    if (this.selectedProductos?.length > 0) {
      this.prepararProveedoresParaExport(cols).then(ok => {
        if (ok) this.generarExcelExport(this.selectedProductos, cols, true);
      });
      return;
    }

    // Caso 2: exportar TODOS los productos que cumplen los filtros actuales.
    // OJO: this.rows es solo la página visible (paginación server-side). Hay que
    // traer todas las páginas antes de exportar, si no solo sale la primera "hoja".
    this.exportando = true;
    this.exportProgress = 0;
    this.exportTotal = this.totalItems || 0;
    this.prepararProveedoresParaExport(cols)
      .then(ok => (ok ? this.fetchAllProductosParaExport() : null))
      .then(todos => {
        this.exportando = false;
        if (todos === null) return;
        if (!todos.length) {
          this.toastr.warning('No hay productos para exportar.', 'Exportar');
          return;
        }
        // Fuera del `.catch` de abajo: un fallo armando el .xlsx no es un fallo
        // trayendo los productos, y reportarlo como tal manda a buscar el
        // problema al lado equivocado (pasó con el límite de 32.767 caracteres
        // de Excel: decía "no se pudieron traer los productos" con las 2.134
        // páginas ya descargadas y en memoria).
        try {
          this.generarExcelExport(todos, cols, false);
        } catch (e: any) {
          console.error('[Export] Error generando el archivo:', e);
          this.toastr.error(
            `No se pudo generar el archivo: ${e?.message || 'error desconocido'}`,
            'Exportar',
          );
        }
      })
      .catch(err => {
        this.exportando = false;
        console.error('[Export] Error trayendo todos los productos:', err);
        this.toastr.error('No se pudieron traer todos los productos. Intenta de nuevo.', 'Exportar');
      });
  }

  /**
   * Trae TODAS las páginas que cumplen los filtros actuales.
   * El backend capa pageSize a 100, así que paginamos; las páginas son
   * independientes (offset), por eso las pedimos en paralelo (batches de 6)
   * para que sea rápido aun con miles de productos.
   */
  private async fetchAllProductosParaExport(): Promise<any[]> {
    const PAGE = 100;        // máx que acepta el backend
    const CONCURRENCY = 6;   // requests en paralelo por batch

    // Página 1: nos da el total de páginas e items reales (con los filtros).
    const first: any = await this.service.getProductsFiltered(this.filtros, PAGE, 1).toPromise();
    const all: any[] = [...(first?.products || [])];
    const totalPages = Math.max(1, first?.pagination?.totalPages || 1);
    this.exportTotal = first?.pagination?.totalItems || all.length;
    this.exportProgress = all.length;

    for (let start = 2; start <= totalPages; start += CONCURRENCY) {
      const batch: Promise<any>[] = [];
      for (let p = start; p < start + CONCURRENCY && p <= totalPages; p++) {
        batch.push(this.service.getProductsFiltered(this.filtros, PAGE, p).toPromise());
      }
      const results = await Promise.all(batch);
      for (const r of results) all.push(...((r as any)?.products || []));
      this.exportProgress = all.length;
    }

    return this.normalizeProducts(all);
  }

  /**
   * Etiquetas sin repetidos, conservando el orden original.
   *
   * `exposicion.etiquetas` puede traer la misma etiqueta muchas veces: en ALMARA
   * hay 6 productos generados por una IA que se trabó en un bucle (747 a 1.055
   * etiquetas, entre 72 y 126 distintas, la última cortada a media frase). El
   * formulario de producto ya deduplica al agregar a mano (`crear-productos`
   * → `onEnter`) y el importador de clientes también; productos era el que
   * faltaba, tanto al exportar como al importar.
   */
  /**
   * "Bogotá, Medellín" a partir de la lista de ciudades del producto.
   *
   * El selector guarda `{value, label}`, pero hay datos viejos con strings
   * planos: se contemplan los dos para no exportar "[object Object]".
   */
  static nombresCiudades(ciudades: any): string {
    if (!Array.isArray(ciudades)) return '';
    const nombres = ciudades
      .map(c => (c && typeof c === 'object' ? (c.label ?? c.value ?? '') : c))
      .map(c => String(c ?? '').trim())
      .filter(Boolean);
    return Array.from(new Set(nombres)).join(', ');
  }

  static etiquetasUnicas(etiquetas: any): string[] {
    if (!Array.isArray(etiquetas)) { return []; }
    return Array.from(new Set(
      etiquetas.map(e => String(e ?? '').trim()).filter(e => e !== '')
    ));
  }

  /**
   * D-533: la descripción se escribe con editor de formato y se guarda como HTML; en el
   * Excel salían las etiquetas (`<p>`, `<ul><li>`…). Sale el texto, con cada párrafo y
   * cada viñeta en su línea. Al reimportar, el servidor conserva la descripción con
   * formato si el texto no cambió (`descripcionConFormato.js`).
   */
  static textoDeDescripcion(html: any): string {
    const valor = String(html ?? '');
    if (!/<\/?[a-z][^>]*>|&[a-z#0-9]+;/i.test(valor)) { return valor; }
    const marcado = valor
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n');
    const texto = new DOMParser().parseFromString(marcado, 'text/html').body.textContent || '';
    return texto
      .replace(/ /g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Tope de caracteres por celda de Excel. No es un límite de la librería: es
   * del formato. Pasarse hace que `json_to_sheet` lance
   * "Text length must not exceed 32767 characters" y se cae TODO el export.
   */
  private static readonly EXCEL_MAX_CELDA = 32767;

  /**
   * Recorta un valor al tope de Excel. Es una RED DE SEGURIDAD, no la solución:
   * sin esto, una sola celda pasada de largo revienta la exportación completa
   * del catálogo y el usuario no tiene forma de saber qué producto la causó.
   *
   * El único caso visto en producción fue la columna de etiquetas repetidas,
   * y ese se ataja antes en `etiquetasUnicas` — recortar pierde contenido,
   * deduplicar no. Si este aviso vuelve a aparecer es por un campo distinto:
   * revisar cuál antes de asumir que es la descripción.
   */
  private recortarParaExcel(valor: any): any {
    if (typeof valor !== 'string' || valor.length <= ProductosComponent.EXCEL_MAX_CELDA) {
      return valor;
    }
    const aviso = '… [texto recortado por exceder el límite de Excel]';
    return valor.slice(0, ProductosComponent.EXCEL_MAX_CELDA - aviso.length) + aviso;
  }

  /** Arma y descarga el .xlsx con las columnas elegidas. */
  private generarExcelExport(source: any[], cols: any[], hasSelected: boolean): void {
    let celdasRecortadas = 0;
    const productosRecortados = new Set<string>();

    const data = source.map(row => {
      const obj: any = {};
      cols.forEach(col => {
        const original = col.getValue(row);
        const recortado = this.recortarParaExcel(original);
        if (recortado !== original) {
          celdasRecortadas++;
          productosRecortados.add(row.identificacion?.referencia || row.cd || '¿?');
        }
        obj[col.label] = recortado;
      });
      return obj;
    });

    if (celdasRecortadas > 0) {
      const refs = [...productosRecortados];
      console.warn('[Export] Celdas recortadas por el límite de Excel en:', refs);
      this.toastr.warning(
        `${celdasRecortadas} ${celdasRecortadas === 1 ? 'celda superaba' : 'celdas superaban'} el máximo que admite Excel y se recortaron ` +
        `(${refs.slice(0, 3).join(', ')}${refs.length > 3 ? ` y ${refs.length - 3} más` : ''}). ` +
        'El archivo se descargó igual. No reimportes estas filas: guardarían el texto recortado.',
        'Exportar',
        { timeOut: 12000 },
      );
    }

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Productos');

    // Segunda hoja: los precios por volumen, una fila por rango (D-148).
    //
    // No caben en la fila del producto porque son N por producto. Van con los
    // MISMOS encabezados que la tabla del formulario y que la hoja de la
    // plantilla de importación, para que exportar → corregir → reimportar
    // conserve los rangos. Sin esta hoja, reimportar un export los borraba:
    // el import escribe el producto completo y lo que no viene vuelve al valor
    // por defecto (`preciosVolumen: []`).
    //
    // "Valor IVA" y "Precio unitario Total (con IVA)" no se exportan: son
    // calculados, y traerlos invitaría a editarlos a mano.
    const filasVolumen: any[] = [];
    source.forEach(row => {
      const rangos = escalasVivas(row.precio); // ticket 1407
      if (!Array.isArray(rangos) || !rangos.length) return;
      const ref = row.identificacion?.referencia || '';
      rangos.forEach((r: any) => {
        filasVolumen.push({
          'Referencia (SKU)': ref,
          'Numero de unidades Inicial': r.numeroUnidadesInicial ?? '',
          'Numero limite de Unidades': r.numeroUnidadesLimite >= 999999999 ? 0 : (r.numeroUnidadesLimite ?? ''),
          'Precio Unitario (sin IVA)': r.valorUnitarioPorVolumenSinIVA ?? '',
          'Porcentaje IVA': r.valorIVAPorVolumen ?? '',
        });
      });
    });
    if (filasVolumen.length > 0) {
      const wsVol = XLSX.utils.json_to_sheet(filasVolumen);
      wsVol['!cols'] = [{ wch: 20 }, { wch: 28 }, { wch: 28 }, { wch: 24 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, wsVol, 'Precios por volumen');
    }

    // Tercera hoja, solo con la bandera `categoryAttributes` y una categoría elegida: las especificaciones.
    this.sumarHojaEspecificaciones(wb, source);

    const hasFilters = Object.values(this.filtros).some(v => v !== '' && v !== null && v !== 'activo');
    const suffix = hasSelected
      ? `_seleccionados(${source.length})`
      : hasFilters ? `_filtrados(${source.length})` : `_todos(${source.length})`;
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `productos${suffix}_${date}.xlsx`);
    this.showExportDialog = false;
  }

  selectAllExportColumns(selected: boolean): void {
    this.exportColumnas.forEach(c => c.selected = selected);
  }

  /**
   * Columnas desmarcadas. Alimenta el aviso del diálogo de exportar, que solo
   * tiene sentido cuando el archivo sale incompleto: reimportar un export
   * parcial pisa los campos ausentes.
   */
  get columnasSinMarcar(): number {
    // Las columnas de solo salida (proveedores) no son del contrato de importación: dejarlas fuera no pierde nada al reimportar.
    return this.exportColumnas.filter(c => !c.selected && !c.soloSalida).length;
  }

  trackById(index: number, item: any): any {
    return item?.key || index;
  }

  // ============== MÉTODOS DE IMPORTACIÓN ==============

  openImportModal(): void {
    this.showImportModal = true;
  }

  /**
   * Descarga la plantilla de ejemplo SIN abrir el importador.
   *
   * Delega en el modal a propósito: la definición de columnas vive en un solo
   * lugar (`import-modal.component.ts` → `productConfig.templateColumns`), así
   * que la plantilla nunca se desincroniza de lo que el importador espera.
   * Funciona con el modal cerrado porque su `config` se arma en el `ngOnInit`
   * del componente, y el componente está siempre presente en el template.
   */
  descargarPlantillaProductos(): void {
    if (typeof this.importModal?.downloadTemplate !== 'function') {
      this.toastr.error(
        'No se pudo generar la plantilla. Recarga la página e intenta de nuevo.',
        'Plantilla',
      );
      return;
    }
    this.importModal.downloadTemplate();
  }

  cerrarImportarFotos(huboCambios: boolean): void {
    this.mostrarImportarFotos = false;
    if (huboCambios) this.cargarDatos();
  }

  async onImportComplete(result: ImportResult): Promise<void> {
    // Ticket 1607: si no se importó nada o alguna fila falló, el modal queda abierto con su pantalla de
    // resultados (errores por fila y descarga de las rechazadas); antes se cerraba y se perdía el detalle.
    if (result.success > 0) this.cargarDatos();
    if (!(result.success > 0) || result.failed > 0) return;
    this.showImportModal = false;
    const dialog = await Swal.fire({
      title: 'Importación Exitosa',
      text: `${result.success} productos importados correctamente`,
      icon: 'success',
      showCancelButton: !!this.onboardingReturnUrl,
      confirmButtonText: this.onboardingReturnUrl ? 'Volver a la configuración' : 'Entendido',
      cancelButtonText: 'Seguir en productos'
    });
    if (dialog.isConfirmed && this.onboardingReturnUrl) {
      await this.returnToOnboarding();
    }
  }

  async returnToOnboarding(): Promise<void> {
    if (!this.onboardingReturnUrl) return;
    await this.router.navigate([this.onboardingReturnUrl]);
  }

  // ============== MÉTODOS DE FULFILLMENT ==============

  /**
   * Una sola llamada a getIntegrations() para detectar fulfillment y Osmosis.
   */
  checkIntegrationsConfig(): void {
    this.integrationsService.getIntegrations().subscribe({
      next: (integrations) => {
        const fulfillmentIntegration = integrations.find(i =>
          i.enabled && (i.provider === 'aliaddo' || i.type === 'aliaddo' ||
                        i.provider === 'aliaddo_fulfillment' || i.type === 'aliaddo_fulfillment')
        );
        if (fulfillmentIntegration) {
          this.fulfillmentEnabled = true;
          this.fulfillmentProvider = fulfillmentIntegration.provider || fulfillmentIntegration.type;
          this.fulfillmentProviderName = this.fulfillmentService.getProviderDisplayName(this.fulfillmentProvider);
        } else {
          this.fulfillmentEnabled = false;
        }

        const osmosisIntegration = integrations.find(i =>
          i.enabled && (i.provider === 'osmosis' || i.type === 'osmosis' || i.id === 'osmosis')
        );
        this.osmosisEnabled = !!osmosisIntegration;
      },
      error: (err) => {
        console.error('[Productos] Error cargando integraciones:', err);
        this.fulfillmentEnabled = false;
        this.osmosisEnabled = false;
      }
    });
  }

  /**
   * Importa productos desde el fulfillment
   */
  importarProductosFulfillment(): void {
    if (!this.fulfillmentEnabled || !this.fulfillmentProvider) {
      this.toastr.warning('No hay proveedor de fulfillment configurado', 'Advertencia');
      return;
    }

    Swal.fire({
      title: `Importar desde ${this.fulfillmentProviderName}`,
      html: `<p>¿Cómo desea importar los productos?</p>`,
      icon: 'question',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: '<i class="pi pi-cloud-download"></i> Importar todos',
      denyButtonText: '<i class="pi pi-search"></i> Por referencia',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#5F3FE0',
      denyButtonColor: '#00e5cc'
    }).then((result) => {
      if (result.isConfirmed) {
        this.ejecutarImportacionFulfillment();
      } else if (result.isDenied) {
        this.importarPorReferencia();
      }
    });
  }

  /**
   * Pide la referencia/código al usuario y ejecuta la importación filtrada
   */
  private importarPorReferencia(): void {
    Swal.fire({
      title: `Importar por referencia`,
      html: `<p>Ingrese el código o referencia del producto en ${this.fulfillmentProviderName}:</p>`,
      input: 'text',
      inputPlaceholder: 'Ej: JCR4021',
      showCancelButton: true,
      confirmButtonText: 'Importar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#5F3FE0',
      inputValidator: (value) => {
        if (!value || !value.trim()) {
          return 'Debe ingresar un código o referencia';
        }
        return null;
      }
    }).then((result) => {
      if (result.isConfirmed && result.value) {
        this.ejecutarImportacionFulfillment(result.value.trim());
      }
    });
  }

  /**
   * Ejecuta la importación de productos desde fulfillment
   * @param filterBySku Si se proporciona, solo importa el producto con ese código
   */
  private ejecutarImportacionFulfillment(filterBySku?: string): void {
    this.importandoProductosFulfillment = true;

    const loadingText = filterBySku
      ? `Buscando producto "${filterBySku}" en ${this.fulfillmentProviderName}...`
      : `Importando todos los productos desde ${this.fulfillmentProviderName}...`;

    Swal.fire({
      title: 'Importando productos...',
      text: loadingText,
      allowOutsideClick: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    });

    const options: any = { fetchStockPerWarehouse: true };
    if (filterBySku) {
      options.filterBySku = filterBySku;
    }

    this.fulfillmentService.importProductsFromFulfillment(this.fulfillmentProvider, options)
      .subscribe({
        next: (res) => {
          this.importandoProductosFulfillment = false;
          if (res.success) {
            this.cargarDatos();
            const data = res.data || res;
            const inventoryInfo = data.inventoryByWarehouse;

            let inventoryHtml = '';
            if (inventoryInfo && inventoryInfo.totalBodegas > 0) {
              inventoryHtml = `<hr><p><strong>Inventario por bodega:</strong></p>
                               <p><i class="fa fa-warehouse"></i> ${inventoryInfo.creados} bodegas con stock</p>
                               ${inventoryInfo.sinMapeo > 0 ? `<p class="text-warning"><i class="fa fa-exclamation-triangle"></i> ${inventoryInfo.sinMapeo} bodegas sin mapear</p>` : ''}`;
            }

            const title = filterBySku
              ? (data.created > 0 ? 'Producto Importado' : 'Producto no encontrado')
              : 'Importación Completada';

            Swal.fire({
              title,
              html: `<p><strong>${data.created || 0}</strong> productos creados</p>
                     <p><strong>${data.skipped || 0}</strong> productos omitidos</p>
                     ${(data.errors || 0) > 0 ? `<p class="text-danger"><strong>${data.errors}</strong> errores</p>` : ''}
                     ${inventoryHtml}
                     ${data.message ? `<p class="text-muted mt-2"><small>${data.message}</small></p>` : ''}`,
              icon: (data.created || 0) > 0 ? 'success' : ((data.errors || 0) > 0 ? 'warning' : 'info')
            });
          } else {
            Swal.fire('Error', res.error || 'Error al importar productos', 'error');
          }
        },
        error: (error) => {
          this.importandoProductosFulfillment = false;
          console.error('Error importando productos:', error);
          Swal.fire('Error', `Error al importar productos desde ${this.fulfillmentProviderName}`, 'error');
        }
      });
  }

  // ============================================================
  // OSMOSIS
  // ============================================================

  /**
   * Importa el catálogo completo desde Osmosis/Guiacereza.
   */
  importarProductosOsmosis(): void {
    if (!this.osmosisEnabled) {
      this.toastr.warning('No hay integración Osmosis configurada', 'Advertencia');
      return;
    }

    Swal.fire({
      title: 'Importar desde Guiacereza (Osmosis)',
      html: '<p>Se importará el catálogo completo de productos desde Osmosis. Los productos existentes se actualizarán.</p>',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: '<i class="pi pi-cloud-download"></i> Importar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#5F3FE0'
    }).then((result) => {
      if (!result.isConfirmed) return;

      this.importandoProductosOsmosis = true;

      Swal.fire({
        title: 'Importando productos...',
        text: 'Sincronizando catálogo desde Osmosis/Guiacereza...',
        allowOutsideClick: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading()
      });

      this.fulfillmentService.importProductsFromOsmosis().subscribe({
        next: (res) => {
          this.importandoProductosOsmosis = false;
          if (res.success) {
            this.cargarDatos();
            const data = res.data || res;
            Swal.fire({
              title: 'Importación completada',
              html: `<p><strong>${data.created || data.imported || 0}</strong> productos creados</p>
                     <p><strong>${data.updated || data.skipped || 0}</strong> productos actualizados/omitidos</p>
                     ${(data.errors || 0) > 0 ? `<p class="text-danger"><strong>${data.errors}</strong> errores</p>` : ''}
                     ${data.message ? `<p class="text-muted mt-2"><small>${data.message}</small></p>` : ''}`,
              icon: (data.created || data.imported || 0) > 0 ? 'success' : 'info'
            });
          } else {
            Swal.fire('Error', res.error || 'Error al importar productos desde Osmosis', 'error');
          }
        },
        error: () => {
          this.importandoProductosOsmosis = false;
          Swal.fire('Error', 'Error al importar productos desde Osmosis/Guiacereza', 'error');
        }
      });
    });
  }

  /**
   * Convierte cualquier formato de fecha a Date para el pipe
   * Maneja: Firestore Timestamp, string ISO, Date, número (epoch)
   */
  toDate(value: any): Date | null {
    if (!value) return null;

    // Si es un Firestore Timestamp (tiene seconds y nanoseconds)
    if (value && typeof value === 'object' && 'seconds' in value) {
      return new Date(value.seconds * 1000);
    }

    // Si es un Firestore Timestamp con toDate()
    if (value && typeof value.toDate === 'function') {
      return value.toDate();
    }

    // Si ya es un Date
    if (value instanceof Date) {
      return value;
    }

    // Si es un string o número, intentar parsear
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  /** D-548: ¿esta empresa tiene el historial nuevo (bandera `productHistoryLog`)? Apagada, la columna es la de siempre. */
  get historialNuevo(): boolean {
    return this.features.isEnabled('productHistoryLog');
  }

  /** D-548 (6.1): la última edición en hora de Colombia («23 oct 2026, 10:54 a. m.»), no el texto ISO ni la hora del navegador. */
  fechaEdicion(row: any): string {
    const fecha = this.toDate(row?.date_edit);
    return fecha ? fechaHoraColombia(fecha) : 'N/A';
  }

  /** D-548 (6.1): quién hizo la última edición; vacío si quedó un texto técnico y no una persona. */
  editorEdicion(row: any): string {
    return editorDeProducto(row?.user_edit);
  }

  // ============== MÉTODOS ADMINISTRATIVOS ==============

  /**
   * True si el rol de la sesión pertenece a la familia Administrador.
   * Mismo criterio que `requireRole` en el backend: se normaliza (sin tildes,
   * minúsculas) y se busca "administrador" como palabra, así entran tanto
   * "Administrador" como "Super Administrador".
   */
  private esSuperAdministrador(): boolean {
    try {
      const usuario = JSON.parse(localStorage.getItem('user') || '{}') || {};
      return String(usuario.rol || '').trim() === 'Super Administrador';
    } catch {
      return false;
    }
  }

  private esRolAdministrador(): boolean {
    try {
      const userString = localStorage.getItem('user');
      if (!userString) { return false; }

      const rol = JSON.parse(userString)?.rol;
      const normalizado = String(rol || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

      return /(^|[^a-z0-9])administrador([^a-z0-9]|$)/.test(normalizado);
    } catch {
      // Sesión ilegible: se niega. Es una acción irreversible, falla cerrada.
      return false;
    }
  }

  /**
   * Elimina FÍSICAMENTE todos los productos del comercio actual
   * ⚠️ OPERACIÓN DESTRUCTIVA - USO ADMINISTRATIVO/DESARROLLO
   */
  limpiarProductosComercio(): void {
    // El botón ya está oculto para no-admins; esto cubre el caso de llegar acá
    // por otra vía (atajo, estado viejo del componente).
    if (!this.esRolAdministrador()) {
      Swal.fire(
        'Acción no permitida',
        'Solo un Administrador puede eliminar la base de datos de productos.',
        'warning',
      );
      return;
    }

    const companyName = this.empresaActual?.nomComercial;

    if (!companyName) {
      Swal.fire('Error', 'No se pudo obtener el nombre del comercio', 'error');
      return;
    }

    Swal.fire({
      title: '⚠️ Eliminación Masiva de Productos',
      html: `
        <div class="text-start">
          <p class="text-danger fw-bold">Esta acción eliminará FÍSICAMENTE todos los productos del comercio:</p>
          <p class="text-primary fw-bold fs-5">"${companyName}"</p>
          <hr>
          <p class="text-muted">Total de productos a eliminar: <strong>${this.totalItems}</strong></p>
          <p class="text-danger"><i class="fa fa-exclamation-triangle"></i> Esta acción NO se puede deshacer.</p>
          <p>Uso recomendado solo para:</p>
          <ul class="text-start">
            <li>Entornos de desarrollo</li>
            <li>Limpieza de datos de prueba</li>
            <li>Reinicio completo del catálogo</li>
          </ul>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d',
      confirmButtonText: '⚠️ Continuar',
      cancelButtonText: 'Cancelar',
      focusCancel: true
    }).then((result) => {
      if (result.isConfirmed) {
        Swal.fire({
          title: 'Confirmación Final',
          html: `
            <p>Para confirmar, escriba el nombre del comercio:</p>
            <p class="fw-bold text-primary">"${companyName}"</p>
          `,
          input: 'text',
          inputPlaceholder: 'Escriba el nombre del comercio',
          inputAttributes: {
            autocapitalize: 'off'
          },
          showCancelButton: true,
          confirmButtonColor: '#dc3545',
          cancelButtonColor: '#6c757d',
          confirmButtonText: '🗑️ Eliminar TODO',
          cancelButtonText: 'Cancelar',
          focusCancel: true,
          inputValidator: (value) => {
            if (!value) {
              return 'Debe escribir el nombre del comercio';
            }
            if (value !== companyName) {
              return 'El nombre no coincide. Intente de nuevo.';
            }
            return null;
          }
        }).then((confirmResult) => {
          if (confirmResult.isConfirmed && confirmResult.value === companyName) {
            this.ejecutarLimpiezaProductos(companyName);
          }
        });
      }
    });
  }

  private ejecutarLimpiezaProductos(companyName: string): void {
    Swal.fire({
      title: 'Eliminando productos...',
      html: 'Por favor espere. Esta operación puede tomar varios minutos dependiendo de la cantidad de productos.',
      allowOutsideClick: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    });

    this.service.deleteAllProductsByCompany(companyName).subscribe({
      next: (response: any) => {
        if (response.success) {
          Swal.fire({
            title: '✅ Limpieza Completada',
            html: `
              <div class="text-start">
                <p><strong>${response.deletedCount}</strong> productos eliminados físicamente.</p>
                <p class="text-muted">Comercio: ${response.company}</p>
                <p class="text-muted small">Timestamp: ${response.timestamp}</p>
              </div>
            `,
            icon: 'success',
            confirmButtonText: 'Entendido'
          });
          this.cargarDatos();
        } else {
          Swal.fire('Error', response.error || 'Error desconocido', 'error');
        }
      },
      error: (error: any) => {
        console.error('Error eliminando productos:', error);
        Swal.fire({
          title: 'Error',
          html: `
            <p>No se pudieron eliminar los productos.</p>
            <p class="text-danger">${error.error?.error || error.message || 'Error desconocido'}</p>
          `,
          icon: 'error'
        });
      }
    });
  }
}
