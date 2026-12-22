// @ts-nocheck
// Deshabilita validaciones TypeScript en este archivo debido a complejidad de migración de tipos.

import { SEO_MAX_DESCRIPCION, SEO_MAX_TITULO, seoDeProducto, seoParaGuardar } from "./seo-producto";
import {
  Component,
  ViewEncapsulation,
  OnInit,
  ElementRef,
  ViewChild,
  ChangeDetectorRef,
  SimpleChanges,
  OnChanges,
  OnDestroy,
} from "@angular/core";
import {
  FormGroup,
  FormBuilder,
  Validators,
  FormArray,
  FormControl,
  Form,
} from "@angular/forms";
import { MaestroService } from "../../../shared/services/maestros/maestro.service";
import {
  DropzoneConfig,
  DropzoneModule,
  DropzoneConfigInterface,
} from "ngx-dropzone-wrapper";
import Swal from "sweetalert2";

import { Observable, Subscription, firstValueFrom } from "rxjs";
import { parse, stringify } from "flatted";
import { TreeNode } from "primeng/api";
import { TabView } from "primeng/tabview";
import { Router } from "@angular/router";
import {
  NgbActiveModal,
  NgbModal,
  NgbModalOptions,
} from "@ng-bootstrap/ng-bootstrap";
import { ProductDetailsComponent } from "../product-details/product-details.component";
import { Producto } from "../../../shared/models/productos/Producto";
import ClassicEditor from "@ckeditor/ckeditor5-build-classic";
import { ProcesoConCentroTrabajo } from "../../empresas/model/produccion/procesoconcentrotrabajo";
import { UtilsService } from "../../../shared/services/utils.service";
import { KatuqintelligenceService } from "../../../shared/services/katuqintelligence/katuqintelligence.service";
import { ArchivoSubido, ImagenService } from "../../../shared/utils/image.service";
import { textoPlanoADescripcionHtml } from "../../../shared/utils/texto-plano-descripcion";
import { HttpEventType } from "@angular/common/http";
import { error } from "console";

// Dropshipping imports
import { ProveedoresService } from "../../dropshipping/services/proveedores.service";
import { Proveedor } from "../../dropshipping/interfaces";
import { dropshippingHabilitadoEnLaSesion } from "../../../shared/services/dropshipping-settings.service";

// DANE codes imports
import { DaneCodesService } from "../../../shared/services/dane-codes.service";
import { MunicipioDane } from "../../../shared/data/colombia-dane-codes";

import { AVISO_REFERENCIA_CON_ESPACIOS, limpiarReferencia, referenciaRechazada } from 'src/app/shared/utils/referencia-producto';
import { CompanyFeaturesService } from "../../../shared/services/company-features.service";
import type { CompanyFeatureFlag } from "../../../shared/services/company-features.service";
import { editorDeProducto, fechaHoraColombia } from "../historial-producto/historial-producto.util";
import { FichaDesdeFotoService } from "../../../shared/services/productos/ficha-desde-foto.service";
import { evaluarArchivoEstandar, medirCalidadDeArchivo } from "../../../shared/services/productos/photo-quality-canvas";
import {
  MENSAJE_ESTANDAR_FOTO,
  UMBRALES_CALIDAD_ESTANDAR,
  avisosDeCalidad,
  mensajeDeAviso,
  mensajeDeRechazo,
  textoDeAvisos,
} from "../../../shared/services/productos/photo-quality";
import { CdkDragDrop, moveItemInArray } from "@angular/cdk/drag-drop";
import { duracionDeVideo, MAX_VIDEOS_PRODUCTO, NOMBRE_PROVEEDOR, reconocerVideo, TIPOS_VIDEO_ARCHIVO, VideoProducto } from "../../../shared/utils/videos-producto";
import {
  baseSinIva, cambiarModoEscala, confirmarEscalasNoMasBaratas, enlazarModoEscala, limpiarEscalasParaGuardar, ModoEscala, recalcularFilasPorcentaje, tarifaIva,
} from "../../../shared/utils/escalas-volumen";
// D-495: pestaña «Especificaciones» (bandera categoryAttributes).
import { EspecificacionesProductoComponent, ResultadoEspecificaciones } from "./especificaciones-producto/especificaciones-producto.component";
import {
  DecisionFicha,
  buscarNodoEnArbol,
  camposAAplicar,
  etiquetaDeNodo,
  planificarFicha,
  resumenDeRelleno,
  textoAHtml,
  unirEtiquetas,
} from "../../../shared/services/productos/ficha-desde-foto.mapper";

/** D-501: bandera por comercio de «Uniformar fotos» y del aviso de calidad al subir (nace apagada). */
const BANDERA_FOTOS_UNIFORMES: CompanyFeatureFlag = "productPhotoUniform";

/**
 * D-629 (tickets 1426 y 1427, fase 1): rechazo claro y avisos suaves al subir una foto de producto
 * (más de 15 MB, ilegible, lado menor de 800 px, lejos de 1:1). Nace apagada. El nombre se castea
 * mientras la bandera no esté en el catálogo del front (COMPANY_FEATURE_FLAGS); el servidor ya la tiene.
 */
const BANDERA_FOTOS_ESTANDAR: CompanyFeatureFlag = "fotosEstandar";

@Component({
  selector: "app-crear-productos",
  templateUrl: "./crear-productos.component.html",
  styleUrls: ["./crear-productos.component.scss"],
})
export class CrearProductosComponent implements OnInit, OnChanges, OnDestroy {
  @ViewChild("opcionSeleccionada") opcionSeleccionada: ElementRef;
  @ViewChild("referencia") referencia: ElementRef;
  @ViewChild("codigoBarra") codigoBarra: ElementRef;
  activar: boolean = false;
  crearProducto: any;
  precio: any;
  Dimensiones: any;
  disponibilidad: any;
  preciosPorVolumen: FormArray;
  variablesAgregadas: FormArray;
  public ClassicEditor = ClassicEditor;
  identificacion: any;
  exposicion: any;
  procesoComercial: FormGroup;
  dropshippingConfig: FormGroup;
  marketplace: any;
  ciudad: any;
  ciudades: any;
  formGeneral: any;

  file$: Observable<File>;
  files: File | null = null;
  fileImg: { img: File; tipo: string; preview?: string; }[] = [];
  /** Ticket 1406: la foto pendiente reemplaza la portada (K.A.I.) y va de primera al subir. */
  private portadaPendiente = false;
  filesNames: string[] = [];
  croppedImage: any = "";
  carrouselImg: any[] = [];
  edit: any;
  seoForm: FormGroup;
  readonly seoMaxTitulo = SEO_MAX_TITULO;
  readonly seoMaxDescripcion = SEO_MAX_DESCRIPCION;
  barCodeGen: boolean = false;
  ciudadesOrigen = [
    { value: "Medellin", label: "Medellin" },
    { value: "Bogota", label: "Bogota" },
    { value: "Barranquilla", label: "Barranquilla" },
    { value: "Cali", label: "Cali" },
    { value: "Cartagena", label: "Cartagena" },
  ];
  ciudadesEntrega = [
    { value: "Medellin", label: "Medellin" },
    { value: "Bogota", label: "Bogota" },
    { value: "Barranquilla", label: "Barranquilla" },
    { value: "Cali", label: "Cali" },
    { value: "Cartagena", label: "Cartagena" },
  ];

  // Propiedades para DANE codes
  departamentosDane: string[] = [];
  municipiosDaneOrigen: MunicipioDane[] = [];
  municipiosDaneEntrega: MunicipioDane[] = [];
  searchQueryDaneOrigen: string = '';
  searchQueryDaneEntrega: string = '';
  cargandoDaneOrigen: boolean = false;
  cargandoDaneEntrega: boolean = false;
  usarDaneCiudades: boolean = false;
  departamentoDaneOrigenSeleccionado: string = '';
  departamentoDaneEntregaSeleccionado: string = '';
  ciudadesDaneOrigenSeleccionadas: MunicipioDane[] = [];
  ciudadesDaneEntregaSeleccionadas: MunicipioDane[] = [];

  // Propiedades para Cobertura Nacional
  coberturaNacionalOrigen: boolean = false;
  coberturaNacionalEntrega: boolean = false;

  porcentajesIva: any = [
    { value: "19", label: "19%" },
    { value: "8", label: "8%" },
    { value: "5", label: "5%" },
    { value: "0", label: "0%" },
  ];
  
  tiposMargenDropshipping = [
    { value: 'porcentaje', label: 'Porcentaje (%)' },
    { value: 'fijo', label: 'Valor Fijo ($)' }
  ];
  
  // Variables para integración con proveedores
  proveedoresActivos: Proveedor[] = [];
  loadingProveedores = false;

  mostrarCrear: boolean = true;
  valorBarCode: any;
  formaEntrega: any[] = [];
  tiempoEntrega: any[] = [];
  totalProducts = 0;
  etiquetas: string[] = [];
  generos: any[] = [];
  ocasiones: any[] = [];
  formasPago: any[] = [];
  empresaActual: any;
  categorias: any[];
  variables: TreeNode[];
  categoriasForm: any;
  cd: any;
  // D-501: «Uniformar fotos» del producto guardado y aviso de calidad al subir (bandera productPhotoUniform).
  fotosUniformesIds: string[] | null = null;
  avisoCalidadFoto = "";
  // D-629: avisos suaves del estándar de foto (pequeña, no cuadrada). Una línea por foto y aviso.
  avisosEstandarFoto: { nombre: string; texto: string }[] = [];
  flag: any = [];
  filesPaths: { name: string; pathName: string; tipo: string; url?: string; }[] = [];
  fileUrls: { urls: string; nombreImagen: string; path: string; tipo: string; }[] = [];
  pathParentRoute: any;
  moduloVariable: FormGroup;
  productosArticulos: any[] = [];
  procesosProduccion: ProcesoConCentroTrabajo[] = [];
  procesosProduccionSeleccionados: ProcesoConCentroTrabajo[] = [];
  procesoSeleccionado: any;
  adicionesPreferencias: any[] = [];
  ultimasLetras: string = "";
  kaiForm: FormGroup;
  kaiProductPrompt: any;
  uploadingImages: boolean = false;
  procesandoImagenes: boolean = false;
  saving: boolean = false;
  referenciaError: string = '';
  validandoReferencia: boolean = false;
  private subs = new Subscription();
  
  // Control de tabs y modo dropshipping
  activeTabIndex = 0;
  isDropshippingConfigMode = false;

  /**
   * Referencia al p-tabView para resolver pestañas por NOMBRE.
   *
   * Los índices no se pueden cablear: "Dropshipping", "Pedidos relacionados" e
   * "Historial de cambios" son condicionales, así que el índice de todo lo que
   * viene después cambia según el producto. Ya había dos índices desfasados por
   * esto (`activateDropshippingTab` apuntaba a Identificación, y el retorno de
   * "producto no activado" caía en Dimensiones en vez de Exposición).
   */
  @ViewChild(TabView) private tabView?: TabView;
  /** D-495: existe solo con la bandera y después de abrir la pestaña «Especificaciones». */
  @ViewChild(EspecificacionesProductoComponent) private especificaciones?: EspecificacionesProductoComponent;

  /** Secciones con obligatorios, en el orden en que aparecen en el tabView. */
  private readonly seccionesObligatorias: { tab: string; grupo: () => FormGroup }[] = [
    { tab: 'Datos básicos', grupo: () => this.crearProducto },
    { tab: 'Precio', grupo: () => this.precio },
    { tab: 'Dimensiones', grupo: () => this.Dimensiones },
    { tab: 'Disponibilidad', grupo: () => this.disponibilidad },
    { tab: 'Identificación', grupo: () => this.identificacion },
    { tab: 'Categorías', grupo: () => this.categoriasForm },
  ];

  /**
   * D-491: qué es el ítem. Un servicio no maneja existencias ni pide medidas, peso
   * ni datos de entrega. `itemType` solo se manda si es servicio o si lo era al
   * abrirlo (para poder devolverlo a producto); el resto de productos no cambia.
   */
  tipoItem: 'product' | 'service' = 'product';
  private tipoItemInicial: 'product' | 'service' = 'product';
  servicioForm!: FormGroup;
  readonly modalidadesServicio = [
    { valor: 'onsite', texto: 'En el local' },
    { valor: 'home', texto: 'A domicilio' },
    { valor: 'virtual', texto: 'Virtual' },
  ];

  // Pestaña: Pedidos relacionados
  pedidosRelacionados: any[] = [];
  loadingPedidos = false;
  pedidosCargados = false;
  pedidosPage = 1;
  pedidosPageSize = 10;
  pedidosTotal = 0;
  pedidosTotalPages = 0;

  // Pestaña: Historial de cambios
  historialCambios: any[] = [];
  loadingHistorial = false;
  historialCargado = false;

  getNameControl(control) {
    return control.value.nameMP;
  }

  constructor(
    private modalService: NgbModal,
    private fb: FormBuilder,
    private service: MaestroService,
    private cdr: ChangeDetectorRef,
    public activeModal: NgbActiveModal,
    private router: Router,
    private utilService: UtilsService,
    private kaiService: KatuqintelligenceService,
    private imageService: ImagenService,
    private proveedoresService: ProveedoresService,
    private daneCodesService: DaneCodesService,
    public features: CompanyFeaturesService,
    private fichaService: FichaDesdeFotoService,
  ) {
    this.kaiService.getKatuqPrompt().subscribe((res) => {
      this.kaiProductPrompt = res.promptProduct;
    });

    this.getMaestrosIniciales();

    this.kaiForm = this.fb.group({
      tituloKai: [""],
      textoBase: [""],
      response: [""],
      photoToAnalize: [""],
      isAnalizeImageForPrompt: [true],
      isGenerateImage: [false],
    });

    this.moduloVariable = this.fb.group({
      titulo: ["", Validators.required],
      // unidadMedida: '',
      // cantidadTotal: '',
      cantidadUnitaria: [1, Validators.required],
      // medidaUnitaria: '',
      procesos: this.fb.array([]),
      articuloProduccionAdicion: [false],
      adicion: [{}],
    });

    //chkeditor sin insercion de imagenes
    ClassicEditor.defaultConfig = {
      toolbar: {
        items: [
          "heading",
          "|",
          "bold",
          "italic",
          "link",
          "bulletedList",
          "numberedList",
          "blockQuote",
          "insertTable",
          "undo",
          "redo",
        ],
      },
      language: "es",
      table: {
        contentToolbar: ["tableColumn", "tableRow", "mergeTableCells"],
      },
      image: {
        toolbar: ["imageTextAlternative", "imageStyle:full", "imageStyle:side"],
      },
    };

    this.formGeneral = this.fb.group({
      crearProducto: [[]],
      precio: [[]],
      dimensiones: [[]],
      disponibilidad: [[]],
      identificacion: [[]],
      exposicion: [[]],
      categorias: [],
      procesoComercial: [[]],
      dropshippingConfig: [[]],
      marketplace: [[]],
      ciudades: [[]],
      otrosProcesos: this.fb.group({
        modulosfijos: this.fb.array([]),
        modulosVariables: this.fb.group({
          produccion: [[]],
        }),
        moduloComplementarios: this.fb.array([]),
      }),
      kaiForm: [[]],
    });
    this.crearProducto = this.fb.group({
      titulo: ["", Validators.required],
      descripcion: ["", Validators.required],
      // Las fechas de vigencia NO son obligatorias: la etiqueta no lleva
      // asterisco y su mensaje de error está comentado en el template desde
      // siempre. Con `Validators.required` invalidaban "Datos básicos" en
      // silencio — el usuario llenaba todo lo marcado con * y la sección
      // seguía apareciendo como pendiente sin ningún campo en rojo.
      fechaInicial: [""],
      fechaFinal: [""],
      caracAdicionales: ["", [Validators.required]],
      garantiasProducto: ["", [Validators.required]],
      restriccionesProducto: ["", [Validators.required]],
      cuidadoConsumo: ["", [Validators.required]],
      imagenesPrincipales: [""],
      imagenesSecundarias: [""],
      // Ticket 1405: videos por enlace (YouTube, TikTok, Instagram, Vimeo).
      videos: [[]],
      paraProduccion: [false, [Validators.required]],
    });
    this.seoForm = this.fb.group({
      titulo: ["", Validators.maxLength(SEO_MAX_TITULO)],
      descripcion: ["", Validators.maxLength(SEO_MAX_DESCRIPCION)],
    });
    this.precio = this.fb.group({
      precioUnitarioSinIva: ["0"],
      precioUnitarioIva: ["0"],
      // Ticket 1278: impuesto distinto al IVA por tarifa en la factura electrónica ('' = IVA normal, 'excluido', 'inc' = consumo).
      tipoImpuesto: [""],
      tarifaInc: [null],
      valorIva: ["0"],
      precioUnitarioConIva: ["0"],
      precioPorVolumenSinIva: ["0"],
      precioIvaPorVolumen: ["0"],
      precioTotalVolumenConIva: ["0"],
      preciosVolumen: this.fb.array([]),
    });

    this.Dimensiones = this.fb.group({
      largoProductoCm: ["", [Validators.required]],
      altoProductoCm: ["", Validators.required],
      anchoProductoCm: ["", [Validators.required]],
      pesoUnitarioProductoKg: ["", [Validators.required]],
    });

    this.disponibilidad = this.fb.group({
      tipoEntrega: ["seleccione", [Validators.required]],
      tiempoEntrega: ["seleccione", [Validators.required]],
      // Sin `Validators.required`: el campo se quitó de la UI (ahora es un input
      // hidden — el stock se gestiona desde /inventario/inventario-catalogo) y
      // NADIE lo asigna en el código. Con el validador puesto, el grupo
      // "Disponibilidad" quedaba inválido para siempre y era imposible
      // completar la sección: no hay ningún control donde llenarlo.
      cantidadDisponible: [""],
      cantidadMinVenta: ["", [Validators.required]],
      inventarioSeguridad: ["", [Validators.required]],
      inventariable: [true],
    });

    // D-491: datos propios del servicio (solo se guardan si el ítem es servicio).
    this.servicioForm = this.fb.group({
      durationMinutes: [null],
      mode: ['onsite'],
      requiresAppointment: [false],
    });

    this.service.getTotalProducts().subscribe((x: any) => {
      this.totalProducts = x.totalItems;
      // Solo generar referencias automáticas si no estamos en modo edición
      if (!this.isEditMode()) {
        this.generateAutoReference();
      }
    });

    this.identificacion = this.fb.group({
      referencia: ["", [Validators.required]],
      tipoProducto: ["propio", [Validators.required]], // propio, externo, dropshipping
      tipoReferencia: ["propio"],
      codigoBarras: ["", [Validators.required]],
      marca: ["", [Validators.required]],
    });

    this.identificacion.controls["referencia"].disable();
    this.identificacion.controls["codigoBarras"].disable();
    this.subs.add(
      this.identificacion.get("tipoReferencia").valueChanges.subscribe((tipo) => {
        if (tipo == "propio") {
          if (!this.isEditMode()) {
            this.identificacion.controls["referencia"].disable();
            this.generateAutoReference();
          } else {
            this.identificacion.controls["referencia"].disable();
            const referencia = this.edit.identificacion?.referencia
              ? this.edit.identificacion?.referencia
              : this.ultimasLetras +
              "-" +
              (this.totalProducts + 1).toString().padStart(6, "0");
            this.identificacion.controls["referencia"].setValue(referencia);
            this.generarCodigoBarras();
          }
        } else {
          // `this.edit?` y no `this.edit.`: creando desde cero NO hay producto en
          // sessionStorage, así que `this.edit` es null. Sin el optional chaining
          // esta línea lanzaba TypeError, el subscriber moría acá y nunca llegaba
          // al `enable()` de abajo — por eso al elegir "Manual" en un producto
          // nuevo la caja de Referencia se quedaba bloqueada. Editando sí
          // funcionaba, porque ahí `this.edit` existe.
          if (this.edit?.identificacion?.referencia) {
            this.identificacion.controls["referencia"].setValue(
              this.edit.identificacion.referencia,
            );
          } else {
            this.identificacion.controls["referencia"].setValue("");
          }
          this.identificacion.controls["referencia"].enable();
        }
      })
    );

    this.subs.add(
      this.identificacion.get("tipoProducto").valueChanges.subscribe((tipo) => {
        if (tipo == "propio") {
          if (sessionStorage.getItem("infoForms") == null) {
            this.identificacion.controls["codigoBarras"].disable();
            if (this.identificacion.controls["codigoBarras"].value == "") {
              this.identificacion.controls["codigoBarras"].setValue(
                this.ultimasLetras +
                "-" +
                (this.totalProducts + 1).toString().padStart(6, "0"),
              );
            }
            this.generarCodigoBarras();
          } else {
            this.identificacion.controls["codigoBarras"].disable();
            this.identificacion.controls["codigoBarras"].setValue(
              this.edit.identificacion?.referencia,
            );
            this.generarCodigoBarras();
          }
        } else {
          this.identificacion.controls["codigoBarras"].setValue("");
          this.identificacion.controls["codigoBarras"].enable();
          this.generarCodigoBarras();
        }
      })
    );

    this.categoriasForm = this.fb.group({
      categorias: ["", Validators.required],
      // Ticket 1409: otras categorías donde también aparece el producto.
      adicionales: [[]],
    });
    this.exposicion = this.fb.group({
      activar: [false, [Validators.required]],
      posicion: ["", Validators.required],
      disponible: [false, [Validators.required]],
      recomendado: [false, [Validators.required]],
      destacado: [false, [Validators.required]],
      oferta: [false, [Validators.required]],
      nuevo: [false, [Validators.required]],
      masvendido: [false, [Validators.required]],
      etiquetas: [[], [Validators.required]],
    });
    this.procesoComercial = this.fb.group({
      aceptaOcasion: [false, [Validators.required]],
      ocasion: [[], Validators.required],
      aceptaGenero: [false, [Validators.required]],
      genero: [[], [Validators.required]],
      generoMap: [null, [Validators.required]],
      ocasionesMap: [null, [Validators.required]],
      aceptaComentarios: [false, [Validators.required]],
      aceptaColorDecoracion: [false, [Validators.required]],
      colorDecoracion: [[], [Validators.required]],
      llevaTarjeta: [false, [Validators.required]],
      llevaArchivo: [false, [Validators.required]],
      aceptaVariable: [false, [Validators.required]],
      aceptaAdiciones: [false, [Validators.required]],
      pago: [[], [Validators.required]],
      variablesForm: [""],
      llevaCalendario: [false, [Validators.required]],
      configProcesoComercialActivo: [false, [Validators.required]], // Nuevo campo para guardar el estado de activación
      permitePrecioManual: [false]
    });

    this.subs.add(
      this.precio
        .get("precioUnitarioSinIva")
        .valueChanges.subscribe((precioUnitarioSinIva) => {
          let calculo = 0;
          if (precioUnitarioSinIva) {
            let precioIva = this.precio.get("precioUnitarioIva").value;
            if (isNaN(precioUnitarioSinIva)) {
              precioUnitarioSinIva = precioUnitarioSinIva
                .replace(",", "")
                .replace(".", "");
              precioUnitarioSinIva = parseFloat(precioUnitarioSinIva);
            } else {
              precioUnitarioSinIva = parseFloat(precioUnitarioSinIva);
              precioIva = parseFloat(precioIva);
            }
            calculo = precioUnitarioSinIva * (precioIva / 100);
            this.precio.get("valorIva").setValue(calculo);
            this.precio
              .get("precioUnitarioConIva")
              .setValue(calculo + precioUnitarioSinIva);
          } else {
            this.precio.get("valorIva").setValue("0");
            this.precio.get("precioUnitarioConIva").setValue("0");
          }

          this.initializePreciosPorVolumenIfNeeded(precioUnitarioSinIva, calculo);
        })
    );

    this.subs.add(
      this.precio.get("precioUnitarioIva").valueChanges.subscribe((precioIva) => {
        if (precioIva) {
          const unitPrice = this.precio.get("precioUnitarioSinIva").value;
          const calculo = unitPrice * (precioIva / 100);
          this.precio.get("valorIva").setValue(calculo);
          this.precio.get("precioUnitarioConIva").setValue(calculo + unitPrice);
          
          // Sincronizar el porcentaje de IVA con la primera fila de la tabla
          this.syncIvaPercentageToFirstRow(precioIva);
        } else {
          this.precio.get("valorIva").setValue("");
        }
      })
    );

    this.marketplace = this.fb.group({
      campos: new FormArray([]),
      sellerCenter: [false, [Validators.required]],
      paginaWeb: [false, [Validators.required]],
      puntoDeVenta: [false, [Validators.required]],
    });

    this.ciudades = this.fb.group({
      ciudadesOrigen: [[], [Validators.required]],
      ciudadesEntrega: [[], Validators.required],
      coberturaNacionalOrigen: [false],
      coberturaNacionalEntrega: [false],
    });

    // Inicializar FormGroup para configuración de dropshipping
    this.dropshippingConfig = this.fb.group({
      enabled: [false],
      supplierId: [''],
      supplierName: [''],
      supplierSku: [''],
      supplierProductUrl: [''],
      leadTimeDays: [7, [Validators.min(1)]],
      tipoMargen: ['porcentaje'],
      margenPorcentaje: [0, [Validators.min(0)]],
      margenFijo: [0, [Validators.min(0)]],
      proveedorContacto: [''],
      proveedorTelefono: [''],
      proveedorEmail: ['', [Validators.email]],
      costoProveedor: [0, [Validators.min(0)]],
      monedaProveedor: ['COP'],
      condicionesEspeciales: [''],
      activo: [true]
    });

    // Validación condicional del margen dropshipping
    this.subs.add(
      this.dropshippingConfig.get('tipoMargen')?.valueChanges.subscribe(tipo => {
        const margenPorcentajeControl = this.dropshippingConfig.get('margenPorcentaje');
        const margenFijoControl = this.dropshippingConfig.get('margenFijo');
        
        if (tipo === 'porcentaje') {
          margenPorcentajeControl?.setValidators([Validators.required, Validators.min(0), Validators.max(100)]);
          margenFijoControl?.clearValidators();
        } else {
          margenFijoControl?.setValidators([Validators.required, Validators.min(0)]);
          margenPorcentajeControl?.clearValidators();
        }
        
        margenPorcentajeControl?.updateValueAndValidity();
        margenFijoControl?.updateValueAndValidity();
      })
    );
  }
  getMaestrosIniciales() {
    const context = this;
    this.service.getProcesos().subscribe({
      next(value: any) {
        if ((value as any[]).length > 0) {
          const primerProceso = value[0];
          const nodes = parse(primerProceso.procesos) as TreeNode<ProcesoConCentroTrabajo>[];
          const allChildren = nodes.flatMap(node => node.children ?? []);
          context.procesosProduccion = allChildren.map(child => child.data);
          context.eliminarProcesosDisponiblesRepetidos();
        }
      },
      error(err) {
        // Maestro opcional: los procesos de producción solo alimentan el selector
        // del módulo variable. Si fallan, crear/editar producto sigue funcionando,
        // así que no se bloquea el modal con un Swal en cada apertura.
        context.procesosProduccion = [];
        console.warn(
          `[crear-productos] No se pudieron cargar los procesos de producción (HTTP ${err?.status ?? "?"} en /v1/procesos/all). El formulario continúa sin ellos.`,
          err,
        );
      },
    });

    this.service.getAdiciones().subscribe({
      next(value: any) {
        if ((value as any[]).length > 0) {
          context.adicionesPreferencias = value.filter((p) => p.esPreferencia);
          console.log("adicionesproducto", context.adicionesPreferencias);
        }
      },
      error(err) {
        Swal.fire("Error", "Error al obtener las adiciones", "error");
        console.log(err);
      },
    });
  }
  fileChangeEventForKAI(event: any, tipoImagen: string): void {
    for (let index = 0; index < event.target.files.length; index++) {
      const files = event.target.files && event.target.files[index];

      let fileReader = new FileReader();
      fileReader.readAsDataURL(files);

      fileReader.onload = (event2: any) => {
        this.kaiForm.get("photoToAnalize")!.setValue((event2.target as FileReader).result);
      };
    }
  }

  // ─── Llenar con una foto (bandera productFromPhoto) ───────────────────────

  /**
   * Función nueva: nace APAGADA para los comercios que ya operan y se prende por
   * comercio; con la bandera apagada esta pantalla es idéntica a la de siempre.
   * Esto solo decide qué se MUESTRA; quien manda es el servidor (403 si no está
   * activa). Solo al CREAR: al editar, una sugerencia masiva pisaría lo que la
   * empresa ya corrigió.
   */
  get puedeLlenarConFoto(): boolean {
    return !!this.mostrarCrear && !this.isDropshippingConfigMode && this.features.isEnabled("productFromPhoto");
  }

  /** Leyendo la foto: el botón se bloquea y gira. */
  fichaCargando = false;

  /**
   * Cuenta las veces que esta pantalla dejó de ser "el producto para el que se pidió la
   * lectura": se empieza a guardar o se sale de la pantalla. Una ficha que llega con un
   * número distinto al de cuando se pidió ya no es de lo que hay en pantalla y se
   * descarta; si no, mezclaría datos con el producto que se está guardando o avisaría
   * "Listo" en otra pantalla.
   */
  private generacionFicha = 0;

  /**
   * La persona eligió la foto: un solo paso. Se lee la foto, se pide la ficha y se
   * llena el formulario; si ya había algo escrito se pregunta UNA vez antes de
   * pisarlo. No guarda nada: queda todo en pantalla para revisar.
   */
  async alElegirFotoFicha(event: any): Promise<void> {
    const input = event.target as HTMLInputElement;
    const archivo = input.files && input.files[0];
    // Se limpia para poder volver a elegir la MISMA foto (si no, el navegador no avisa el cambio).
    input.value = "";
    // Guardando, subiendo o preparando imágenes el producto no se toca: lo que llegara de la foto se mezclaría con él.
    if (!archivo || this.fichaCargando || this.saving || this.uploadingImages || this.procesandoImagenes) {
      return;
    }

    const generacion = this.generacionFicha;
    this.fichaCargando = true;
    try {
      const resultado = await this.fichaService.generar(archivo, () => this.fichaVigente(generacion));
      if (resultado && this.fichaVigente(generacion)) {
        await this.aplicarFichaDesdeFoto(resultado.ficha, resultado.foto, generacion);
      }
    } catch (e) {
      console.error("[CrearProductos] No se pudo llenar el formulario con la foto", e);
      if (this.fichaVigente(generacion)) {
        Swal.fire("No se pudo llenar con la foto", "El formulario quedó como estaba. Intente de nuevo.", "error");
      }
    } finally {
      this.fichaCargando = false;
    }
  }

  /** ¿Sigue siendo esta pantalla el producto para el que se pidió la lectura? (y no se está guardando) */
  private fichaVigente(generacion: number): boolean {
    return generacion === this.generacionFicha && !this.saving;
  }

  /**
   * Vuelca la ficha en el formulario con las reglas de `ficha-desde-foto.mapper`
   * (las mismas del formulario rápido): solo campos vacíos; lo que ya tenía algo
   * se pregunta una vez. Nunca toca un precio ni la referencia.
   */
  private async aplicarFichaDesdeFoto(ficha, foto, generacion: number): Promise<void> {
    const plan = planificarFicha(
      {
        titulo: this.crearProducto.get("titulo").value,
        descripcion: this.crearProducto.get("descripcion").value,
        categoria: etiquetaDeNodo(this.categoriasForm.get("categorias").value),
        caracteristicas: this.crearProducto.get("caracAdicionales").value,
        etiquetas: this.etiquetas,
        tieneImagenPrincipal: this.tieneImagenPrincipal(),
      },
      ficha,
    );

    // Tipada: sin esto `decision` es un `string` cualquiera y `camposAAplicar` (que pide 'todo' | 'vacios') no compila.
    let decision: DecisionFicha = "vacios";
    if (plan.conflictos.length) {
      const respuesta = await this.fichaService.preguntarSiPisar(plan.conflictos);
      // Cerró el aviso o canceló: no se toca nada.
      if (!respuesta) {
        return;
      }
      // Mientras la persona contestaba, la pantalla pudo cambiar de producto.
      if (!this.fichaVigente(generacion)) {
        return;
      }
      decision = respuesta;
    }

    const campos = camposAAplicar(plan, decision);
    const aplicados = [];
    const sinAplicar = [];
    for (const campo of campos) {
      ((await this.ponerCampoDeFicha(campo, plan, foto)) ? aplicados : sinAplicar).push(campo);
    }

    // La pantalla se cerró (o se empezó a guardar) mientras se preparaba la imagen: no se avisa nada.
    if (!this.fichaVigente(generacion)) {
      return;
    }

    // El formulario abre en la pestaña de K.A.I.: se lleva a la persona a donde está lo que se llenó.
    if (aplicados.length && this.activeTabIndex === 0) {
      this.irATab("Datos básicos");
    }
    try {
      this.cdr.detectChanges();
    } catch {
      // La pantalla se cerró mientras se leía la foto: no hay nada que refrescar.
    }

    this.fichaService.avisarListo(
      resumenDeRelleno(
        aplicados,
        plan.conflictos.filter((c) => !campos.includes(c)),
        { sinAplicar, sinCategoria: plan.sinCategoria },
      ),
    );
  }

  /** Escribe UN campo de la ficha. Devuelve false si no se pudo (hoy, solo la categoría). */
  private async ponerCampoDeFicha(campo, plan, foto): Promise<boolean> {
    switch (campo) {
      case "titulo":
        this.crearProducto.get("titulo").setValue(plan.valores.titulo);
        return true;
      case "descripcion":
        // El editor de la descripción guarda HTML: el texto va en párrafos y escapado.
        this.crearProducto.get("descripcion").setValue(textoAHtml(plan.valores.descripcion));
        return true;
      case "categoria": {
        // Se marca el MISMO nodo que el selector tiene en sus opciones; si la categoría no
        // existe en el árbol de la empresa, no se inventa.
        const nodo = buscarNodoEnArbol(this.categorias, plan.valores.categoria);
        if (!nodo) {
          return false;
        }
        this.categoriasForm.get("categorias").setValue(nodo);
        return true;
      }
      case "caracteristicas":
        this.crearProducto.get("caracAdicionales").setValue(plan.valores.caracteristicas);
        return true;
      case "etiquetas":
        // Se SUMAN a las que ya hubiera: nunca se quita una etiqueta de la persona.
        this.etiquetas = unirEtiquetas(this.etiquetas, plan.valores.etiquetas);
        this.exposicion.get("etiquetas").setValue(this.etiquetas);
        return true;
      case "imagen":
        await this.usarFotoComoImagenPrincipal(foto);
        return true;
      default:
        return false;
    }
  }

  /**
   * La foto que subió la persona queda como imagen principal: entra a la misma cola
   * de imágenes pendientes que usa la pestaña "Imágenes" (se sube al GUARDAR, igual
   * que siempre). Si ya había una principal (pendiente o ya subida) se reemplaza: solo
   * se llega aquí si la persona lo autorizó o si no había ninguna. Las ya subidas (de un
   * guardado que falló, o la de K.A.I.) dejan de ser la imagen del producto, pero NO se
   * borran del almacenamiento.
   */
  private async usarFotoComoImagenPrincipal(foto): Promise<void> {
    const archivo = await this.convertToWebP(foto.paraProducto);
    for (let i = this.fileImg.length - 1; i >= 0; i--) {
      if (this.fileImg[i].tipo === "principal") {
        this.fileImg.splice(i, 1);
        this.filesNames.splice(i, 1);
      }
    }
    // Ticket 1406: la galería es una sola. Se quita solo la portada actual y la foto
    // nueva entra de primera al subir (`portadaPendiente`); las demás fotos se quedan.
    const subidas = this.crearProducto.get("imagenesPrincipales");
    if (Array.isArray(subidas.value) && subidas.value.length > 0) {
      subidas.setValue(subidas.value.slice(1));
    }
    this.portadaPendiente = true;
    const entrada = { img: archivo, tipo: "principal", preview: undefined };
    this.fileImg.push(entrada);
    this.filesNames.push(this.buildUniqueFileName(archivo.name));
    await this.generatePreviewImage(archivo, entrada);
  }

  // UTILIDAD: Convierte una imagen a formato WebP si no lo está ya
  private convertToWebP(original: File): Promise<File> {
    return new Promise((resolve, reject) => {
      // Si ya es WebP no hacemos nada
      if (original.type === "image/webp") {
        resolve(original);
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d");
          ctx!.drawImage(img, 0, 0);
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                // Fallback: si falla la conversión devolvemos el original
                resolve(original);
                return;
              }
              const newName = original.name.replace(/\.[^.]+$/, "") + ".webp";
              const webpFile = new File([blob], newName, { type: "image/webp" });
              resolve(webpFile);
            },
            "image/webp",
            0.8,
          );
        } catch (error) {
          // En caso de cualquier error continuamos con la imagen original
          resolve(original);
        }
      };
      img.onerror = () => resolve(original);
      img.src = URL.createObjectURL(original);
    });
  }

  async fileChangeEvent(event: any, tipoImagen: string): Promise<void> {
    const selectedFiles: FileList = event.target.files;

    if (!selectedFiles || selectedFiles.length === 0) {
      return;
    }

    const confirmed = await this.confirmImageUpload();
    if (!confirmed) {
      this.resetImageStates(event);
      return;
    }

    this.procesandoImagenes = true;
    try {
      await this.processSelectedFiles(selectedFiles, tipoImagen);
    } finally {
      this.procesandoImagenes = false;
    }
    this.cdr.detectChanges();
  }

  async uploadImgAndSave() {
    if (this.carrouselImg.length <= 0) {
      return;
    }
    this.uploadingImages = true;
    Swal.fire({
      title: "Subiendo...",
      html: `
        <h6>Por favor espere mientras se suben las imagenes</h6>
        <br>
        <div class="progress">
          <div class="progress-bar progress-bar-striped progress-bar-animated" id="progressbar" style="width:0%"></div>
        </div>`,
      showConfirmButton: false,
      allowOutsideClick: false,
    });
    const total = this.fileImg.length;
    for (let index = 0; index < this.fileImg.length; index++) {
      if (!this.filesNames[index]) {
        console.log("Nombre de archivo no definido en el índice:", index);
        continue; // Omite la iteración actual si el nombre es undefined
      }

      try {
        const subida = await this.subirImagenConBarra(
          this.fileImg[index].img,
          this.filesNames[index],
          (pct) => {
            const progressEl = document.getElementById("progressbar");
            if (progressEl) {
              progressEl.style.width = Math.round(((index + pct / 100) / total) * 100) + "%";
            }
          },
        );

        this.filesPaths.push({
          name: this.filesNames[index],
          pathName: subida.path,
          tipo: this.fileImg[index].tipo,
          url: subida.url,
        });
        this.flag.push("success");
      } catch (error) {
        console.error("Error subiendo imagen", error);
        this.flag.push("error");
      }
    }

    this.uploadingImages = false;
    Swal.close();
    this.resultImg();
    this.cdr.detectChanges();
  }

  /**
   * Sube una imagen a través del backend (`/v1/media/upload`) reportando avance.
   * La subida directa a Firebase Storage desde el navegador responde 403 porque
   * la app no tiene sesión de Firebase Auth.
   */
  private subirImagenConBarra(
    file: File,
    nombre: string,
    onProgress: (porcentaje: number) => void,
  ): Promise<ArchivoSubido> {
    return new Promise<ArchivoSubido>((resolve, reject) => {
      this.imageService.subirImagenConProgreso(file, nombre).subscribe({
        next: (event) => {
          const pct = ImagenService.porcentaje(event);
          if (pct !== null) {
            onProgress(pct);
            return;
          }
          if (event.type === HttpEventType.Response) {
            onProgress(100);
            const body = event.body;
            if (!body?.url) {
              reject(new Error("El backend no devolvió la URL de la imagen"));
              return;
            }
            resolve(body);
          }
        },
        error: (error) => reject(error),
      });
    });
  }

  private async uploadPendingImages(): Promise<void> {
    if (this.fileImg.length === 0) return;

    this.uploadingImages = true;
    const total = this.fileImg.length;

    Swal.fire({
      title: 'Subiendo imágenes...',
      html: `<h6>Por favor espere</h6><br>
             <div class="progress">
               <div class="progress-bar progress-bar-striped progress-bar-animated"
                    id="progressbar" style="width:0%"></div>
             </div>`,
      showConfirmButton: false,
      allowOutsideClick: false,
    });

    const nuevosFilesPaths: { name: string; pathName: string; tipo: string; url: string }[] = [];
    // El backend responde con la URL de descarga, no hace falta pedirla aparte.
    const nuevosUrls: { urls: string; nombreImagen: string; path: string; tipo: string }[] = [];

    try {
      for (let i = 0; i < this.fileImg.length; i++) {
        if (!this.filesNames[i]) continue;

        const subida = await this.subirImagenConBarra(
          this.fileImg[i].img,
          this.filesNames[i],
          (pct) => {
            const progreso = ((i + pct / 100) / total) * 100;
            const el = document.getElementById('progressbar');
            if (el) el.style.width = Math.round(progreso) + '%';
          },
        );

        nuevosFilesPaths.push({ name: this.filesNames[i], pathName: subida.path, tipo: this.fileImg[i].tipo, url: subida.url });
        nuevosUrls.push({
          urls: subida.url,
          nombreImagen: this.filesNames[i],
          path: subida.path,
          tipo: this.fileImg[i].tipo,
        });
      }
    } catch (error: any) {
      this.uploadingImages = false;
      Swal.close();
      throw new Error(error?.error?.error || error?.message || 'error desconocido');
    }

    this.filesPaths = [...this.filesPaths, ...nuevosFilesPaths];
    this.fileUrls = [...this.fileUrls, ...nuevosUrls];

    const principales = nuevosUrls.filter(u => u.tipo === 'principal');
    const secundarias = nuevosUrls.filter(u => u.tipo === 'secundaria');

    if (principales.length > 0) {
      const current = this.crearProducto.controls['imagenesPrincipales'].value || [];
      this.crearProducto.controls['imagenesPrincipales'].setValue(
        this.portadaPendiente ? [...principales, ...current] : [...current, ...principales]);
    }
    this.portadaPendiente = false;
    if (secundarias.length > 0) {
      const current = this.crearProducto.controls['imagenesSecundarias'].value || [];
      this.crearProducto.controls['imagenesSecundarias'].setValue([...current, ...secundarias]);
    }

    this.fileImg = [];
    this.filesNames = [];
    this.flag = [];
    this.uploadingImages = false;
    Swal.close();
  }

  isValidUrl(url: string): boolean {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      const parts = url.split("://")[1].split("/");
      if (parts.length > 1 && parts[0] !== "") {
        return true;
      }
    }
    return false;
  }

  // Función para validar imágenes Base64
  isValidBase64Image(data: string): boolean {
    if (data.startsWith("data:image/")) {
      const regex =
        /^data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{2}==)?$/;
      if (regex.test(data)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Ticket 1410 (ALMARA): al pegar texto plano en la descripción, las líneas que
   * empiezan con «- », «• » o «* » quedan como viñetas y las demás como párrafos.
   * Antes todo entraba sin estructura y, pegado dentro de una lista, todas las
   * líneas quedaban con viñeta. Lo pegado desde Word o la web (HTML) sigue igual.
   */
  alListoEditorDescripcion(editor: any): void {
    const documento = editor?.editing?.view?.document;
    if (!documento) return;
    documento.on('clipboardInput', (_evt: any, data: any) => {
      const dt = data?.dataTransfer;
      if (!dt || data.content) return;
      const html = dt.getData('text/html');
      const texto = dt.getData('text/plain');
      if (html || !texto || !/\r?\n/.test(texto)) return;
      data.content = editor.data.htmlProcessor.toView(textoPlanoADescripcionHtml(texto));
    }, { priority: 'high' });
  }

  deleteImg(imgToDelete: string, index: number): void {
    Swal.fire({
      title: "¿Estás seguro?",
      text: `Se eliminará la imágen `,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Si, eliminar",
      cancelButtonText: "No, cancelar",
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      showCloseButton: true,
    }).then(async (result) => {
      if (result.isConfirmed) {
        // Ticket 1413: se espera la respuesta; antes decía «Eliminada» sin saberlo.
        const borrada = await this.imageService.eliminarImagenConResultado(imgToDelete);
        if (borrada) {
          Swal.fire("Eliminada", "La imagen se quitó del producto.", "success");
        } else {
          Swal.fire("Quitada del producto", "La imagen se quitó del producto, pero no pudimos borrar el archivo del almacenamiento.", "info");
        }
        // Por posición: las fotos importadas por URL no tienen `path` y, filtrando
        // por él, borrar una quitaba todas (ticket 1406).
        const values = [...(this.crearProducto.controls["imagenesPrincipales"].value || [])];
        values.splice(index, 1);
        this.crearProducto.controls["imagenesPrincipales"].setValue(values);
      } else if (result.isDismissed) {
        Swal.fire({
          title: "Cancelado",
          text: `La imágen  no se eliminó`,
          icon: "success",
          showCloseButton: true,
        });
        this.cdr.detectChanges();
        return;
      }
    });
  }

  async resultImg() {
    if (this.flag.includes("error")) {
      Swal.fire({
        title: "Atención!",
        text: "Ocurrió un error al subir una imágen, inténtalo nuevamente",
        icon: "warning",
        showConfirmButton: false,
        timer: 3000,
      });
      this.activeModal.close("creado");
      // this.carrouselImg = [];
      this.files = null;
      this.uploadingImages = false;
    } else {
      Swal.fire({
        title: "¡Subida exitosa!",
        text: "Imagenes guardadas en la base de datos",
        icon: "success",
        showConfirmButton: false,
        timer: 3000,
      });
      this.activeModal.close("creado");
      // this.carrouselImg = [];
      this.files = null;
      this.flag = [];

      this.guardarRegistrosEnFirebase();
    }
  }

  // guardarRegistrosEnFirebase() {
  //   throw new Error('Method not implemented.');
  // }

  ngOnChanges(changes: SimpleChanges) {
    if (changes["variables"]) {
      this.variables = [...changes["variables"].currentValue];
    }
  }

  public f: FormGroup;
  public config: DropzoneConfigInterface = {
    url: "",
    maxFiles: 1,
    clickable: true,
    accept: (file: any) => {
      return file.type === "image/jpeg" || file.type === "image/png";
    },
    autoReset: null,
    errorReset: null,
  };

  config2: DropzoneConfigInterface = {
    url: "",
    maxFiles: 1,
    clickable: true,
    accept: (file: any) => {
      return file.type === "image/jpeg" || file.type === "image/png";
    },
    autoReset: null,
    errorReset: null,
  };

  /** Ticket 1236: marca todas las ocasiones del catálogo para el producto. */
  seleccionarTodasOcasiones(): void {
    const control = this.procesoComercial?.controls['ocasion'];
    if (!control) return;
    control.setValue((this.ocasiones || []).map((o: any) => o.id));
    control.markAsDirty();
    control.markAsTouched();
  }

  /** Ticket 1236: quita todas las ocasiones elegidas. */
  quitarTodasOcasiones(): void {
    const control = this.procesoComercial?.controls['ocasion'];
    if (!control) return;
    control.setValue([]);
    control.markAsDirty();
    control.markAsTouched();
  }

  ngOnInit(): void {
    this.initializeCompanyData();
    this.setupFormSubscriptions();
    this.initializeVariables();
    this.loadMasterData();
    this.cargarDepartamentosDane();
    this.handleEditMode();
    this.checkDropshippingMode();
  }

  checkDropshippingMode(): void {
    // Verificar si se debe abrir tab de dropshipping
    const openDropshippingTab = sessionStorage.getItem('openDropshippingTab');
    if (openDropshippingTab === 'true') {
      sessionStorage.removeItem('openDropshippingTab');
      this.isDropshippingConfigMode = true;
      
      // Configurar automáticamente como producto dropshipping
      setTimeout(() => {
        this.identificacion.get('tipoProducto')?.setValue('dropshipping');
        this.onTipoProductoChange();
        this.activateDropshippingTab();
      }, 100);
    }
  }

  activateDropshippingTab(): void {
    this.irATab('Dropshipping');
  }

  // ============== NAVEGACIÓN Y VALIDACIÓN DEL TABVIEW ==============

  /** Índice actual de una pestaña por su header. -1 si no está renderizada. */
  private indiceTab(header: string): number {
    const objetivo = header.trim().toLowerCase();
    const tabs = this.tabView?.tabs || [];
    return tabs.findIndex(
      (t) => (t.header || '').trim().toLowerCase() === objetivo,
    );
  }

  /** Lleva al usuario a la pestaña indicada. No hace nada si no existe. */
  private irATab(header: string): void {
    const i = this.indiceTab(header);
    if (i >= 0) {
      this.activeTabIndex = i;
      this.cdr.detectChanges();
    }
  }

  /**
   * Etiquetas legibles de los campos inválidos de un FormGroup. Se usan para
   * decirle al usuario QUÉ le falta, no solo que "algo" falta.
   */
  private camposInvalidos(grupo: FormGroup): string[] {
    if (!grupo) { return []; }
    return Object.keys(grupo.controls)
      .filter((nombre) => grupo.get(nombre)?.invalid)
      .map((nombre) => this.etiquetaCampo(nombre));
  }

  /** camelCase del formControlName → texto legible ("caracAdicionales" → "Carac adicionales"). */
  private etiquetaCampo(nombre: string): string {
    const legibles: Record<string, string> = {
      titulo: 'Título',
      caracAdicionales: 'Características adicionales',
      precioUnitarioSinIva: 'Precio unitario (sin IVA)',
      precioUnitarioIva: 'Porcentaje IVA',
      imagenesPrincipales: 'Imagen principal',
    };
    if (legibles[nombre]) { return legibles[nombre]; }
    const conEspacios = nombre.replace(/([A-Z])/g, ' $1').toLowerCase().trim();
    return conEspacios.charAt(0).toUpperCase() + conEspacios.slice(1);
  }

  /**
   * True si hay al menos una imagen principal, ya subida o pendiente de subir.
   * Lee el control directo (no `.value` del grupo, que reconstruye el objeto
   * completo) porque esto se evalúa desde el template en cada ciclo.
   */
  private tieneImagenPrincipal(): boolean {
    const yaSubidas = this.crearProducto?.get('imagenesPrincipales')?.value;
    const pendientes = this.fileImg.some((f) => f.tipo === 'principal');
    return (Array.isArray(yaSubidas) && yaSubidas.length > 0) || pendientes;
  }

  /**
   * ¿Falta la referencia del producto?
   *
   * Va por fuera de la validez del formGroup porque `referencia` es un control
   * DESHABILITADO (`disable()` al construir `identificacion`: en modo automático
   * la genera el sistema), y Angular excluye los controles deshabilitados de la
   * validez del grupo. Su `Validators.required` no protege nada — `identificacion`
   * daba válido con la referencia vacía, y el backend recibía `undefined` y
   * reventaba con un 500 al usarla en un `.where()` de Firestore.
   *
   * Se lee con `getRawValue()`, que sí incluye los deshabilitados.
   *
   * Es una lectura PURA a propósito: la llama el template en cada ciclo de
   * detección de cambios, así que no puede tener efectos secundarios. Generar la
   * referencia acá (setValue) provocaría un bucle de detección de cambios.
   */
  private faltaReferencia(): boolean {
    return !this.identificacion?.getRawValue()?.referencia;
  }

  /**
   * Genera la referencia automática si falta. Se llama SOLO desde el guardado,
   * no desde el template, por lo dicho en `faltaReferencia`.
   *
   * Existe para no dejar un obligatorio imposible de llenar: en modo automático
   * el input está deshabilitado y el usuario no tendría dónde escribir nada.
   */
  private asegurarReferencia(): void {
    if (
      this.faltaReferencia() &&
      this.identificacion?.get('tipoReferencia')?.value === 'propio'
    ) {
      this.generateAutoReference();
    }
  }

  /**
   * Prefijo + consecutivo de la referencia automática, en un solo lugar.
   *
   * Antes esta expresión estaba repetida en cuatro sitios y `generateAutoReference`
   * la envolvía en un `if (this.ultimasLetras && ...)` que, cuando el prefijo aún
   * no estaba cargado, NO generaba nada y tampoco avisaba: la referencia quedaba
   * vacía en silencio. Acá el prefijo se resuelve con respaldo, así que siempre
   * devuelve una referencia utilizable.
   *
   * OJO: el consecutivo es `cantidad de productos + 1`, no una secuencia de
   * emisión. Si se borra un producto el contador retrocede y puede repetir una
   * referencia ya usada; en ese caso el backend asigna una aleatoria. Arreglarlo
   * de raíz requiere un contador persistente y va aparte.
   */
  private construirReferenciaAutomatica(): string {
    const prefijo =
      this.ultimasLetras ||
      (JSON.parse(localStorage.getItem('currentCompany') || '{}')?.nomComercial || 'PRD')
        .toString()
        .replace(' ', '')
        .substring(0, 3);
    return `${prefijo}-${(this.totalProducts + 1).toString().padStart(6, '0')}`;
  }

  /**
   * `identificacion` lista para mandar al backend.
   *
   * `referencia` y `codigoBarras` son controles DESHABILITADOS. `getRawValue()`
   * sí los incluye, pero con el valor que tengan — y si ese valor es `undefined`
   * (pasa cuando alguno de los `setValue(this.edit.identificacion?.referencia)`
   * corre sin `edit` cargado, que es el caso de un producto nuevo)
   * `JSON.stringify` BORRA la clave al serializar el POST. El backend recibía el
   * producto sin referencia y respondía 400 MISSING_PRODUCT_REFERENCE aunque la
   * pantalla mostrara la referencia bien puesta.
   *
   * Se notaba como "no guarda al primer click": ese primer intento fallaba, pero
   * de paso poblaba la referencia, así que el segundo click sí pasaba.
   */
  private identificacionParaGuardar(): any {
    const raw = this.identificacion.getRawValue();
    if (!raw.referencia) {
      this.asegurarReferencia();
      raw.referencia =
        this.identificacion.getRawValue()?.referencia || this.construirReferenciaAutomatica();
    }
    if (!raw.codigoBarras) {
      raw.codigoBarras = raw.referencia;
    }
    return raw;
  }

  /**
   * Secciones obligatorias incompletas, en el orden en que aparecen en el
   * tabView. Alimenta la barra de progreso del encabezado, que ahora sí incluye
   * la imagen principal y la referencia: antes contaba solo los 6 formGroup y
   * podía decir "Todo listo para publicar" mientras el guardado fallaba.
   */
  get seccionesPendientes(): string[] {
    const pendientes = this.seccionesObligatorias
      .filter((s) => {
        const grupo = s.grupo();
        return grupo && grupo.invalid;
      })
      .map((s) => s.tab);

    if (!this.tieneImagenPrincipal()) {
      pendientes.push('Imágenes');
    }
    if (this.faltaReferencia() && pendientes.indexOf('Identificación') === -1) {
      pendientes.push('Identificación');
    }

    return pendientes.sort((a, b) => this.indiceTab(a) - this.indiceTab(b));
  }

  /**
   * Total de secciones obligatorias: los formGroup + la imagen principal.
   * La referencia no suma una unidad aparte porque cuenta dentro de
   * "Identificación", que ya está en `seccionesObligatorias`.
   */
  get totalSeccionesObligatorias(): number {
    return this.seccionesObligatorias.length + 1;
  }

  /** Handler del template: salta a una sección pendiente desde el encabezado. */
  irASeccion(header: string): void {
    this.irATab(header);
  }

  /**
   * Valida TODO el formulario de una vez y, si falta algo, lleva al usuario a la
   * sección con problemas listando todas las pendientes.
   *
   * Antes cada validación se hacía suelta y solo mostraba el mensaje: si estabas
   * en "Datos básicos" y faltaba la imagen (sección 3), el error no te decía
   * dónde estaba ni te llevaba — tocaba salir a buscarla a mano.
   *
   * Rigor distinto según el modo, a propósito:
   *
   * - `crear`: bloquea. Un producto nuevo nace completo.
   * - `editar`: avisa y deja decidir. El guardado original NUNCA validó la
   *   validez de los formGroup (solo la imagen), así que hay productos vivos en
   *   la base que no cumplen los obligatorios de hoy. Bloquear al editar los
   *   volvería intocables: no podrías corregirle el precio a un producto viejo
   *   sin antes llenarle campos que no existían cuando se creó.
   *
   * La imagen principal sí bloquea en los dos modos, porque eso ya era así.
   *
   * @returns true si se puede continuar con el guardado.
   */
  private async validarAntesDeGuardar(modo: 'crear' | 'editar'): Promise<boolean> {
    // Última oportunidad de generar la referencia automática antes de decidir
    // si falta. Acá sí se puede: no estamos dentro de la detección de cambios.
    this.asegurarReferencia();

    const pendientes: { tab: string; detalle: string[] }[] = [];

    for (const seccion of this.seccionesObligatorias) {
      const grupo = seccion.grupo();
      if (!grupo || grupo.valid) { continue; }
      // Marca los controles como "touched" para que se pinten los campos y se
      // muestren sus mensajes de error al volver a la sección.
      grupo.markAllAsTouched();
      pendientes.push({ tab: seccion.tab, detalle: this.camposInvalidos(grupo) });
    }

    // La imagen principal no vive en un validador del form: se valida aparte
    // porque puede estar subida o solo encolada en `fileImg`.
    const faltaImagen = !this.tieneImagenPrincipal();
    if (faltaImagen) {
      pendientes.push({ tab: 'Imágenes', detalle: ['Al menos una imagen principal'] });
    }

    // La referencia se valida aparte (ver faltaReferencia). Si falta, se anexa
    // al detalle de "Identificación" en vez de crear una segunda entrada.
    if (this.faltaReferencia()) {
      const yaListada = pendientes.find((p) => p.tab === 'Identificación');
      const detalle = 'Referencia (en modo automático se genera sola; si no aparece, '
        + 'poné Tipo Referencia en "Manual" y escribila)';
      if (yaListada) {
        yaListada.detalle.push(detalle);
      } else {
        pendientes.push({ tab: 'Identificación', detalle: [detalle] });
      }
    }

    if (pendientes.length === 0) { return true; }

    // Se ordenan como aparecen en el tabView para que "la primera pendiente"
    // sea de verdad la primera que el usuario ve.
    pendientes.sort((a, b) => this.indiceTab(a.tab) - this.indiceTab(b.tab));

    const listado = pendientes
      .map(
        (p) =>
          `<li style="margin-bottom:6px"><strong>${p.tab}</strong>` +
          (p.detalle.length ? `<br><span style="color:#8b879f">${p.detalle.join(', ')}</span>` : '') +
          `</li>`,
      )
      .join('');

    const cuerpo = `<ul style="text-align:left;padding-left:20px;margin:0">${listado}</ul>`;
    const bloquea = modo === 'crear' || faltaImagen;

    if (bloquea) {
      const encabezado = faltaImagen && modo === 'editar'
        ? 'Falta la imagen principal'
        : 'No se puede guardar todavía. Revisá estas secciones:';
      await Swal.fire({
        title: 'Faltan datos obligatorios',
        html: `<p style="margin-bottom:10px">${encabezado}</p>${cuerpo}`,
        icon: 'warning',
        confirmButtonText: `Ir a "${pendientes[0].tab}"`,
        confirmButtonColor: '#6a4dfb',
      });
      this.irATab(pendientes[0].tab);
      return false;
    }

    // Modo editar sin problemas de imagen: se avisa pero la decisión es del usuario.
    const respuesta = await Swal.fire({
      title: 'Hay datos obligatorios sin llenar',
      html:
        `<p style="margin-bottom:10px">Podés guardar los cambios igual, o completar estas secciones primero:</p>${cuerpo}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Guardar cambios igual',
      cancelButtonText: `Ir a "${pendientes[0].tab}"`,
      confirmButtonColor: '#6a4dfb',
      cancelButtonColor: '#8b879f',
      reverseButtons: true,
    });

    if (!respuesta.isConfirmed) {
      this.irATab(pendientes[0].tab);
      return false;
    }
    return true;
  }

  getPageTitle(): string {
    if (this.isDropshippingConfigMode) return 'Configurar Dropshipping';
    return this.edit ? 'Editar Producto' : 'Crear Producto';
  }

  getBreadcrumbActiveItem(): string {
    if (this.isDropshippingConfigMode) return 'Configurar Dropshipping';
    return this.edit ? 'Editar Producto' : 'Crear Producto';
  }

  eliminarProcesosDisponiblesRepetidos() {
    if (this.procesoSeleccionado) {
      // Eliminar de procesosProduccion los procesos que ya están en productosArticulos para no repetirlos
      this.procesosProduccion = this.procesosProduccion.filter((p) => {
        return !this.procesoSeleccionado.procesos.some(
          (pa) => pa.nombre == p.nombre,
        );
      });
    }
  }
  construirRuta(objeto, ruta = ""): string {
    if (objeto.parent && objeto.parent.label) {
      let nuevaRuta = objeto.parent.label + (ruta ? " > " : "") + ruta;
      return this.construirRuta(objeto.parent, nuevaRuta);
    } else {
      return ruta;
    }
  }
  onFileSelectedByNode(event: Event, node: any): void {
    const file = (event.target as HTMLInputElement).files?.item(0);

    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        node.data.imagen = reader.result;
      };
      reader.readAsDataURL(file);
    } else {
      node.data.imagen = null;
    }
  }

  getVariablesFormDetails(index: number) {
    const variablesForm = this.procesoComercial.get(
      "variablesForm",
    ) as FormArray;
    return variablesForm.controls[index]["controls"];
  }

  /** Ticket 1407: base del producto tal como está en la pantalla (la misma cuenta del servidor). */
  private get baseEscalas(): { sinIva: number; tarifa: number } {
    const v = this.precio?.getRawValue?.() || {};
    return { sinIva: baseSinIva(v), tarifa: tarifaIva(v.precioUnitarioIva) };
  }

  /** El selector «Precio fijo / % de descuento» solo se ofrece con la función encendida, o si ya hay escalas en %. */
  get puedeElegirModoEscala(): boolean {
    const filas = ((this.precio?.get("preciosVolumen") as FormArray)?.controls) || [];
    return this.features.isEnabled("preciosVolumenPorcentaje") || filas.some((f) => f.get("modo")?.value === "porcentaje");
  }

  avisoConversionEscala = "";

  alCambiarModoEscala(indice: number, modo: ModoEscala): void {
    const fila = (this.precio.get("preciosVolumen") as FormArray).at(indice);
    const r = cambiarModoEscala(fila, modo, this.baseEscalas);
    this.avisoConversionEscala = modo === "porcentaje" && !r.exacto
      ? "El porcentaje no reproduce el precio fijo al centavo: revisa el precio que quedó en la fila antes de guardar."
      : "";
  }

  /** El `precio` del formulario listo para guardar: recalcula las escalas en % con la base de la pantalla y no manda porcentaje en las fijas. */
  private precioParaGuardar(): any {
    const filas = (this.precio.get("preciosVolumen") as FormArray).controls;
    recalcularFilasPorcentaje(filas);
    const valor = { ...this.precio.value };
    if (Array.isArray(valor.preciosVolumen)) valor.preciosVolumen = limpiarEscalasParaGuardar(valor.preciosVolumen);
    return valor;
  }

  crearPreciosPorVolumen(): FormGroup {
    const fbSub = this.fb.group({
      numeroUnidadesInicial: [0, [Validators.required]],
      numeroUnidadesLimite: [0, [Validators.required]],
      valorUnitarioPorVolumenSinIVA: [0, [Validators.required]],
      valorUnitarioPorVolumenIva: [0, [Validators.required]],
      valorIVAPorVolumen: [19, [Validators.required]],
      valorUnitarioPorVolumenConIVA: [0, [Validators.required]],
    });

    fbSub
      .get("valorUnitarioPorVolumenSinIVA")
      .valueChanges.subscribe((precioUnitarioSinIva: any) => {
        if (precioUnitarioSinIva !== null && precioUnitarioSinIva !== undefined && precioUnitarioSinIva !== '') {
          // Convertir a número si es necesario
          let precioSinIvaNum = precioUnitarioSinIva;
          if (typeof precioUnitarioSinIva === 'string') {
            precioSinIvaNum = parseFloat(precioUnitarioSinIva) || 0;
          }
          
          const precioIva = fbSub.get("valorIVAPorVolumen").value;
          // Convertir precioIva a número si es necesario
          let precioIvaNum = precioIva;
          if (typeof precioIva === 'string') {
            precioIvaNum = parseFloat(precioIva) || 0;
          } else if (precioIva === null || precioIva === undefined) {
            precioIvaNum = 0;
          }
          
          // Calcular el IVA
          const calculo = precioSinIvaNum * (precioIvaNum / 100);
          const precioTotalConIva = calculo + precioSinIvaNum;
          
          // Actualizar los valores calculados
          fbSub.get("valorUnitarioPorVolumenIva").setValue(calculo);
          fbSub.get("valorUnitarioPorVolumenConIVA").setValue(precioTotalConIva);
        } else {
          fbSub.get("valorUnitarioPorVolumenIva").setValue(0);
          fbSub.get("valorUnitarioPorVolumenConIVA").setValue(0);
        }
      });

    fbSub.get("valorIVAPorVolumen").valueChanges.subscribe((precioIva: any) => {
      if (precioIva !== null && precioIva !== undefined && precioIva !== '') {
        const unitPrice = fbSub.get("valorUnitarioPorVolumenSinIVA").value;
        
        // Convertir a número si es necesario
        let unitPriceNum = unitPrice;
        if (typeof unitPrice === 'string') {
          unitPriceNum = parseFloat(unitPrice) || 0;
        } else if (unitPrice === null || unitPrice === undefined) {
          unitPriceNum = 0;
        }
        
        // Convertir precioIva a número si es necesario
        let precioIvaNum = precioIva;
        if (typeof precioIva === 'string') {
          precioIvaNum = parseFloat(precioIva) || 0;
        }
        
        // Calcular el IVA
        const calculo = unitPriceNum * (precioIvaNum / 100);
        const precioTotalConIva = calculo + unitPriceNum;
        
        // Actualizar los valores calculados
        fbSub.get("valorUnitarioPorVolumenIva").setValue(calculo);
        fbSub.get("valorUnitarioPorVolumenConIVA").setValue(precioTotalConIva);
      } else {
        fbSub.get("valorUnitarioPorVolumenIva").setValue(0);
        fbSub.get("valorUnitarioPorVolumenConIVA").setValue(0);
      }
    });

    fbSub
      .get("numeroUnidadesInicial")
      .valueChanges.subscribe((valorInicial: any) => {
        // Verificar si es la primera fila (índice 0)
        const preciosPorVolumen = this.precio.get("preciosVolumen") as FormArray;
        const currentIndex = preciosPorVolumen.controls.indexOf(fbSub);
        
        // Si es la primera fila, forzar el valor a 1
        if (currentIndex === 0) {
          if (valorInicial !== 1 && valorInicial !== null && valorInicial !== undefined) {
            fbSub.get("numeroUnidadesInicial").setValue(1, { emitEvent: false });
            return;
          }
        }
        
        const valorLimite = fbSub.get("numeroUnidadesLimite").value;

        if (valorInicial && valorLimite && valorInicial > valorLimite) {
          // Establecer un error en numeroUnidadesInicial si es mayor que numeroUnidadesLimite
          fbSub
            .get("numeroUnidadesInicial")
            .setErrors({ greaterThanLimit: true });
        } else {
          fbSub.get("numeroUnidadesInicial").setErrors(null);
        }
      });

    fbSub
      .get("numeroUnidadesLimite")
      .valueChanges.subscribe((valorLimite: any) => {
        // Verificar si es la primera fila (índice 0)
        const preciosPorVolumen = this.precio.get("preciosVolumen") as FormArray;
        const currentIndex = preciosPorVolumen.controls.indexOf(fbSub);
        
        // Si es la primera fila, forzar el valor a 1
        if (currentIndex === 0) {
          if (valorLimite !== 1 && valorLimite !== null && valorLimite !== undefined) {
            fbSub.get("numeroUnidadesLimite").setValue(1, { emitEvent: false });
            return;
          }
        }
        
        const valorInicial = fbSub.get("numeroUnidadesInicial").value;

        if (valorLimite && valorInicial && valorInicial > valorLimite) {
          // Establecer un error en numeroUnidadesInicial si es mayor que numeroUnidadesLimite
          fbSub
            .get("numeroUnidadesInicial")
            .setErrors({ greaterThanLimit: true });
        } else {
          fbSub.get("numeroUnidadesInicial").setErrors(null);
        }
      });

    // Ticket 1407: modo «Precio fijo» / «% de descuento» y su cálculo en vivo (con la base que hay en pantalla).
    enlazarModoEscala(fbSub, this.fb, () => this.baseEscalas);

    return fbSub;
  }

  crearVariable(): FormGroup {
    const fbSub = this.fb.group({
      titulo: ["", [Validators.required]],
      subtitulo: ["", [Validators.required]],
      imagen: ["", [Validators.required]],
      valorUnitarioPorVolumenSinIVA: [0, [Validators.required]],
      valorUnitarioPorVolumenIva: [0, [Validators.required]],
      valorIVAPorVolumen: [19, [Validators.required]],
      valorUnitarioPorVolumenConIVA: [0, [Validators.required]],
    });

    fbSub
      .get("valorUnitarioPorVolumenSinIVA")
      .valueChanges.subscribe((precioUnitarioSinIva: any) => {
        if (precioUnitarioSinIva) {
          const precioIva = fbSub.get("valorIVAPorVolumen").value;
          const calculo = parseInt(precioUnitarioSinIva) * (precioIva / 100);
          fbSub.get("valorUnitarioPorVolumenIva").setValue(calculo);
          fbSub
            .get("valorUnitarioPorVolumenConIVA")
            .setValue(calculo + precioUnitarioSinIva);
        } else {
          fbSub.get("valorUnitarioPorVolumenIva").setValue(0);
          fbSub.get("valorUnitarioPorVolumenConIVA").setValue(0);
        }
      });

    fbSub.get("valorIVAPorVolumen").valueChanges.subscribe((precioIva: any) => {
      if (precioIva) {
        const unitPrice = fbSub.get("valorUnitarioPorVolumenSinIVA").value;
        const calculo = unitPrice * (precioIva / 100);
        fbSub.get("valorUnitarioPorVolumenIva").setValue(calculo);
        fbSub
          .get("valorUnitarioPorVolumenConIVA")
          .setValue(calculo + unitPrice);
      } else {
        fbSub.get("valorUnitarioPorVolumenIva").setValue(0);
        fbSub.get("valorUnitarioPorVolumenConIVA").setValue(0);
      }
    });

    return fbSub;
  }

  guardarRegistrosEnFirebase() {
    // this.carrouselImg = [];
    // La URL la devuelve el backend al subir; ya no se consulta a Storage.
    this.filesPaths
      .filter((img) => !!img.url)
      .forEach((img) => {
          const media = {
            urls: img.url,
            nombreImagen: img.name,
            path: img.pathName,
            tipo: img.tipo,
          };

          this.fileUrls.push(media);
          // this.carrouselImg.push(url);

          if (this.fileUrls.length == this.filesPaths.length) {
            const ulrPrincipal = this.fileUrls.filter(
              (r) => r.tipo == "principal",
            );
            const ulrSecundaria = this.fileUrls.filter(
              (r) => r.tipo == "secundaria",
            );
            if (ulrPrincipal.length > 0) {
              // Obtener imágenes actuales y nuevas
              const currentPrincipalImages = this.crearProducto.controls["imagenesPrincipales"].value || [];
              const newPrincipalImages = this.fileUrls.filter((r) => r.tipo == "principal");
              // Usar setValue para actualizar correctamente el FormControl
              this.crearProducto.controls["imagenesPrincipales"].setValue([
                ...currentPrincipalImages,
                ...newPrincipalImages
              ]);
            }
            if (ulrSecundaria.length > 0) {
              // Obtener imágenes actuales y nuevas
              const currentSecondaryImages = this.crearProducto.controls["imagenesSecundarias"].value || [];
              const newSecondaryImages = this.fileUrls.filter((r) => r.tipo == "secundaria");
              // Usar setValue para actualizar correctamente el FormControl
              this.crearProducto.controls["imagenesSecundarias"].setValue([
                ...currentSecondaryImages,
                ...newSecondaryImages
              ]);
            }
            this.editarProducto();
          }
      });
  }

  // ── D-491: producto o servicio ─────────────────────────────────────────────

  get esServicio(): boolean {
    return this.tipoItem === 'service';
  }

  async elegirTipoItem(tipo: 'product' | 'service'): Promise<void> {
    if (tipo === this.tipoItem) return;
    if (tipo === 'service' && this.isEditMode() && this.disponibilidad.value?.inventariable) {
      const r = await Swal.fire({
        title: '¿Pasar este producto a servicio?',
        text: 'Sus existencias dejarán de contarse en las ventas. El inventario que ya tiene no se borra.',
        showCancelButton: true,
        confirmButtonText: 'Sí, es un servicio',
        cancelButtonText: 'No',
        confirmButtonColor: '#5F3FE0',
      });
      if (!r.isConfirmed) return;
    }
    this.tipoItem = tipo;
    if (tipo === 'product') this.disponibilidad.patchValue({ inventariable: true });
    this.aplicarReglasDeTipo();
  }

  /** Un servicio no exige medidas, peso, entrega ni inventario de seguridad. */
  private aplicarReglasDeTipo(): void {
    const servicio = this.esServicio;
    const requerido = servicio ? null : Validators.required;
    for (const c of ['largoProductoCm', 'altoProductoCm', 'anchoProductoCm', 'pesoUnitarioProductoKg']) {
      const control = this.Dimensiones.get(c);
      control?.setValidators(requerido);
      control?.updateValueAndValidity({ emitEvent: false });
    }
    for (const c of ['tipoEntrega', 'tiempoEntrega', 'inventarioSeguridad']) {
      const control = this.disponibilidad.get(c);
      control?.setValidators(requerido);
      control?.updateValueAndValidity({ emitEvent: false });
    }
    if (servicio) {
      const patch: any = { inventariable: false };
      if (this.disponibilidad.value?.inventarioSeguridad === '' || this.disponibilidad.value?.inventarioSeguridad == null) {
        patch.inventarioSeguridad = 0;
      }
      this.disponibilidad.patchValue(patch, { emitEvent: false });
    }
  }

  /** Lo que se suma al payload: nada para un producto que siempre lo fue. */
  /** SEO opcional (F5-30, 14.16): solo viaja si hay texto, o si había y se vació. No toca `crearProducto`. */
  private seoParaGuardar(): { seo?: any } {
    return seoParaGuardar(this.seoForm.value, !!(this.edit && this.edit.seo));
  }

  /** Ticket 1409: ruta de un nodo del árbol de categorías (["Navidad", "Anchetas"]). */
  private rutaDeNodo(nodo: any): string[] {
    if (Array.isArray(nodo?.ruta) && nodo.ruta.length) return nodo.ruta.map(String);
    const ruta: string[] = [];
    for (let n = nodo, i = 0; n && i < 8; n = n.parent, i++) {
      const etiqueta = n.label || n.data?.nombre;
      if (etiqueta) ruta.unshift(String(etiqueta));
    }
    return ruta;
  }

  /**
   * Ticket 1409: las categorías adicionales viajan como `{ label, ruta }`. La principal sigue en
   * `categorias` (sin cambios); si la persona marcó la principal también como adicional, se quita.
   */
  private categoriasAdicionalesParaGuardar(): { categoriasAdicionales: { label: string; ruta: string[] }[] } {
    const principal = String(this.categoriasForm.get("categorias")?.value?.label || "").trim().toLowerCase();
    const nodos = this.categoriasForm.get("adicionales")?.value || [];
    const categoriasAdicionales = (Array.isArray(nodos) ? nodos : [])
      .map((n: any) => ({ label: String(n?.label || n?.data?.nombre || "").trim(), ruta: this.rutaDeNodo(n) }))
      .filter((c) => c.label && c.label.toLowerCase() !== principal);
    return { categoriasAdicionales };
  }

  /** Ticket 1409: al abrir un producto, sus adicionales se marcan en el árbol (o quedan como etiqueta si ya no existen). */
  private cargarCategoriasAdicionales(): void {
    const guardadas = Array.isArray((this.edit as any)?.categoriasAdicionales) ? (this.edit as any).categoriasAdicionales : [];
    const nodos = guardadas.map((c: any) => {
      const ruta = Array.isArray(c?.ruta) && c.ruta.length ? c.ruta : [c?.label];
      return buscarNodoEnArbol(this.categorias, { nombre: c?.label, ruta } as any) || { label: c?.label, ruta, key: `adicional-${c?.label}` };
    }).filter((n: any) => n && n.label);
    this.categoriasForm.get("adicionales")?.setValue(nodos, { emitEvent: false });
  }

  private datosDeTipoParaGuardar(): { itemType?: 'product' | 'service'; service?: any } {
    if (this.esServicio) return { itemType: 'service', service: { ...this.servicioForm.value } };
    if (this.tipoItemInicial === 'service') return { itemType: 'product' };
    return {};
  }

  validarReferenciaEnBlur(): void {
    const tipoRef = this.identificacion.get('tipoReferencia')?.value;
    if (tipoRef === 'propio') return;
    const ref = this.identificacion.getRawValue().referencia;
    if (!ref) { this.referenciaError = ''; return; }
    this.validarReferenciaUnica().then(() => {});
  }

  /**
   * Ticket 1411 (ALMARA): si otro producto de la empresa tiene el mismo nombre (sin
   * distinguir mayúsculas, tildes ni espacios), se avisa con cuáles son (nombre, referencia,
   * precio y estado). Es un aviso: «Guardar de todas formas» sigue. Si la consulta falla, se guarda.
   */
  private async confirmarSiHayMismoNombre(): Promise<boolean> {
    const titulo = String(this.crearProducto?.getRawValue?.()?.titulo || '').trim();
    if (!titulo) return true;
    // Al editar, solo si el nombre cambió (si no, el aviso saldría en cada guardado).
    if (this.isEditMode() && titulo === String(this.edit?.crearProducto?.titulo || '').trim()) return true;
    const excludeId = this.isEditMode() ? (this.edit?.cd || this.edit?.id || this.cd) : undefined;
    let mismos: any[] = [];
    try {
      const r: any = await firstValueFrom(this.service.buscarMismoNombre(titulo, excludeId));
      mismos = Array.isArray(r?.mismoNombre) ? r.mismoNombre : [];
    } catch {
      return true;
    }
    if (!mismos.length) return true;
    const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const filas = mismos.map((p) => {
      const precio = p.precio != null ? ` · $${Number(p.precio).toLocaleString('es-CO')}` : '';
      const estado = p.activo ? 'activo' : 'inactivo';
      return `<li><strong>${esc(p.titulo)}</strong> (${esc(p.referencia || 'sin referencia')}${precio} · ${estado})</li>`;
    }).join('');
    const r = await Swal.fire({
      icon: 'warning',
      title: 'Ya existe un producto con este nombre',
      html: `<ul style="text-align:left;margin:0;padding-left:18px">${filas}</ul>` +
        `<p style="margin-top:10px">¿Quieres guardar este de todas formas?</p>`,
      showCancelButton: true,
      confirmButtonText: 'Guardar de todas formas',
      cancelButtonText: 'Volver',
    });
    return !!r.isConfirmed;
  }

  /**
   * Ticket 1407: aviso (no bloqueo) si una escala de precio por volumen queda igual o por
   * encima del precio unitario sin IVA. `getRawValue` incluye la fila base deshabilitada.
   */
  private confirmarEscalasVolumen(): Promise<boolean> {
    const filas = (this.precio.get("preciosVolumen") as FormArray).getRawValue();
    return confirmarEscalasNoMasBaratas(filas, this.precio.get("precioUnitarioSinIva")?.value);
  }

  private validarReferenciaUnica(): Promise<boolean> {
    const tipoRef = this.identificacion.get('tipoReferencia')?.value;
    // Referencias automáticas ('propio') son únicas por diseño — no validar
    if (tipoRef === 'propio') return Promise.resolve(true);

    // Ticket 1113: sin espacios a los lados, y en el medio solo si ya la tenía así.
    const escrita = this.identificacion.getRawValue().referencia;
    const limpia = limpiarReferencia(escrita);
    if (limpia !== escrita) this.identificacion.get('referencia').setValue(limpia, { emitEvent: false });
    if (referenciaRechazada(limpia, this.edit?.identificacion?.referencia)) {
      this.referenciaError = AVISO_REFERENCIA_CON_ESPACIOS;
      return Promise.resolve(false);
    }

    const ref = this.identificacion.getRawValue().referencia;
    if (!ref) return Promise.resolve(true);

    const excludeId = this.isEditMode() ? (this.edit?.cd || this.edit?.id || this.cd) : undefined;

    return new Promise((resolve) => {
      this.validandoReferencia = true;
      this.service.checkReferenciaUnica(ref, excludeId).subscribe({
        next: (response: any) => {
          this.validandoReferencia = false;
          if (response?.exists) {
            const nombreConflicto = response.producto?.crearProducto?.titulo || 'otro producto';
            this.referenciaError = `Esta referencia ya está en uso por: "${nombreConflicto}". Por favor usa una diferente.`;
            resolve(false);
          } else {
            this.referenciaError = '';
            resolve(true);
          }
        },
        error: () => {
          // Si el endpoint aún no existe en backend, permitir guardar (graceful degradation)
          this.validandoReferencia = false;
          this.referenciaError = '';
          resolve(true);
        }
      });
    });
  }

  async guardarProductos() {
    // Evitar múltiples envíos (y no guardar a medio llenar mientras se lee una foto)
    if (this.saving || this.fichaCargando) {
      return;
    }
    this.saving = true;
    // Desde aquí, lo que se lea de una foto ya no es de este producto.
    this.generacionFicha++;
    // Validación de precios por volumen deshabilitada para permitir precios en 0
    // let preciosVolumen = this.precio.get("preciosVolumen") as FormArray;
    // let preciosVolumenSinPrecio = preciosVolumen.controls.filter(
    //   (p) => p.get("valorUnitarioPorVolumenSinIVA").value == 0,
    // );
    // if (preciosVolumenSinPrecio.length > 0) {
    //   Swal.fire(
    //     "Error",
    //     "Todos los precios por volumen deben tener un valor",
    //     "error",
    //   );
    //   this.saving = false;
    //   return;
    // }

    // Valida todas las secciones de una vez y navega a la primera pendiente.
    // Al crear se exige todo: el producto nace completo.
    if (!(await this.validarAntesDeGuardar('crear'))) {
      this.saving = false;
      return;
    }

    // Validar unicidad de referencia (solo referencias manuales)
    const referenciaValida = await this.validarReferenciaUnica();
    if (!referenciaValida) {
      this.saving = false;
      // Hacer scroll al campo de referencia para que el usuario lo vea
      setTimeout(() => {
        this.referencia?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return;
    }

    if (!(await this.confirmarSiHayMismoNombre())) {
      this.saving = false;
      return;
    }

    if (!(await this.confirmarEscalasVolumen())) {
      this.saving = false;
      this.irATab('Precio');
      return;
    }

    // Confirmación no bloqueante si el producto no está activado (spec 023
    // T-09): el usuario puede continuar igual, o volver a activarlo. No se
    // fuerza `activar:true` — hay comercios que precargan catálogo antes de
    // lanzar y sí quieren crear productos inactivos a propósito.
    if (this.exposicion.value.activar !== true) {
      const confirmacion = await Swal.fire({
        title: "Producto no activado",
        text: "Este producto no será visible en el catálogo hasta que lo actives. ¿Deseas continuar de todas formas?",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Continuar sin activar",
        cancelButtonText: "Volver y activar",
        confirmButtonColor: "#3085d6",
        cancelButtonColor: "#d33",
        showCloseButton: true,
      });
      if (!confirmacion.isConfirmed) {
        this.saving = false;
        this.irATab('Exposición');
        return;
      }
    }

    this.procesoComercial.controls["variablesForm"].setValue(
      stringify(this.variables),
    );
    this.formGeneral.controls["crearProducto"].setValue(
      this.crearProducto.value,
    );
    this.formGeneral.controls["precio"].setValue(this.precioParaGuardar());
    this.formGeneral.controls["dimensiones"].setValue(this.Dimensiones.value);
    this.formGeneral.controls["disponibilidad"].setValue(
      this.disponibilidad.value,
    );
    this.formGeneral.controls["identificacion"].setValue(
      this.identificacionParaGuardar(),
    );
    this.formGeneral.controls["exposicion"].setValue(this.exposicion.value);
    this.formGeneral.controls["procesoComercial"].setValue(
      this.procesoComercial.value,
    );
    this.formGeneral.controls["dropshippingConfig"].setValue(this.dropshippingConfig.value);
    this.formGeneral.controls["marketplace"].setValue(this.marketplace.value);
    // Sincronizar cobertura nacional antes de guardar
    this.ciudades.patchValue({
      coberturaNacionalOrigen: this.coberturaNacionalOrigen,
      coberturaNacionalEntrega: this.coberturaNacionalEntrega,
    });
    this.formGeneral.controls["ciudades"].setValue(this.ciudades.value);
    this.formGeneral.controls["categorias"].setValue(
      stringify(this.categoriasForm.controls["categorias"].value),
    );
    this.formGeneral.controls["otrosProcesos"].controls[
      "modulosVariables"
    ].controls["produccion"].setValue(this.productosArticulos);
    this.formGeneral.controls["kaiForm"].setValue(this.kaiForm.value);

    // Subir imágenes pendientes antes de crear el producto
    try {
      await this.uploadPendingImages();
    } catch (e: any) {
      Swal.fire(
        "Error",
        `No se pudieron subir las imágenes: ${e?.message || 'error desconocido'}. Intente de nuevo.`,
        "error",
      );
      this.saving = false;
      return;
    }

    // Sincronizar imagenesPrincipales ya subidas al formGeneral
    this.formGeneral.controls["crearProducto"].setValue(this.crearProducto.value);

    // El payload se arma en el ÚLTIMO momento, después del await de imágenes.
    // En ese hueco corre detección de cambios, y cualquier binding del template
    // con efectos secundarios puede pisar `formGeneral` — es exactamente lo que
    // hacía `getKatuqPrompt()`. Tomar acá la identificación directo del
    // formulario deja el guardado a salvo de eso, aunque aparezca otro caso.
    const payload = {
      ...this.formGeneral.value,
      identificacion: this.identificacionParaGuardar(),
      ...this.datosDeTipoParaGuardar(),
      ...this.seoParaGuardar(),
      ...this.categoriasAdicionalesParaGuardar(),
    };

    const context = this;
    this.service.createProduct(payload).subscribe({
      next(r: any) {
        // Pasamos a modo edición con el objeto retornado
        context.edit = r;
        context.cd = r.cd;
        sessionStorage.setItem("infoForms", JSON.stringify(context.edit));
        context.saving = false;
        console.log(r);
        // D-495: si hay especificaciones por guardar, se guardan aquí (en el next, sin
        // setTimeout) y el aviso espera su resultado. Sin ellas, el aviso de siempre.
        const especificaciones = context.especificacionesPendientes(r.cd);
        if (especificaciones) {
          especificaciones.then((res) => context.avisarEspecificaciones("Guardado!", "Guardado con exito", res));
        } else {
          Swal.fire({
            title: "Guardado!",
            text: "Guardado con exito",
            icon: "success",
            confirmButtonText: "Ok",
          });
        }

        // Cambiar a modo editar solo DESPUÉS de guardar exitosamente
        context.mostrarCrear = false;
      },
      error(error) {
        // Revertir estado para permitir reintento
        context.saving = false;
        // No cambiar mostrarCrear aquí, ya que nunca se cambió antes
        console.error(error);
        Swal.fire({
          title: "Error guardando!",
          text: error.error.msg,
          icon: "error",
          confirmButtonText: "Ok",
        });
      },
    });
  }
  async editarProducto() {
    // Evitar múltiples envíos (mismo guard que guardarProductos)
    if (this.saving) {
      return;
    }
    this.saving = true;

    // Precios por volumen en 0: NO bloquea, igual que al crear.
    //
    // `guardarProductos` tiene esta misma validación comentada a propósito
    // ("permitir precios en 0"), así que un producto nace perfectamente válido
    // con sus precios por volumen en 0. Dejarla viva sólo acá volvía el editar
    // MÁS estricto que el crear: el producto quedaba intocable — no se podía
    // corregir ni un campo de Datos básicos sin antes llenar unos precios por
    // volumen que nunca se pidieron. Es justo lo contrario de la regla acordada
    // (estricto al crear, permisivo al editar).
    //
    // Si algún día los precios por volumen deben ser obligatorios, va en el
    // ALTA y con el campo marcado, no como bloqueo sorpresa al editar.

    // Al editar avisa pero no bloquea (salvo la imagen), para no dejar
    // intocables los productos viejos que no cumplen los obligatorios de hoy.
    if (!(await this.validarAntesDeGuardar('editar'))) {
      this.saving = false;
      return;
    }

    if (!(await this.confirmarSiHayMismoNombre())) {
      this.saving = false;
      return;
    }

    if (!(await this.confirmarEscalasVolumen())) {
      this.saving = false;
      this.irATab('Precio');
      return;
    }

    // Subir imágenes pendientes antes de editar
    try {
      await this.uploadPendingImages();
    } catch (e: any) {
      Swal.fire(
        "Error",
        `No se pudieron subir las imágenes: ${e?.message || 'error desconocido'}. Intente de nuevo.`,
        "error",
      );
      this.saving = false;
      return;
    }

    this.procesoComercial.controls["variablesForm"].setValue(
      stringify(this.variables),
    );
    this.formGeneral.controls["crearProducto"].setValue(
      this.crearProducto.value,
    );
    this.formGeneral.controls["precio"].setValue(this.precioParaGuardar());
    this.formGeneral.controls["dimensiones"].setValue(this.Dimensiones.value);
    this.formGeneral.controls["disponibilidad"].setValue(
      this.disponibilidad.value,
    );
    // Antes acá se inyectaba la referencia a mano sobre `this.identificacion.value`
    // (que excluye los controles deshabilitados). Se reemplaza por el helper, que
    // además cubre el caso `undefined` que borraba la clave al serializar.
    this.formGeneral.controls["identificacion"].setValue(
      this.identificacionParaGuardar(),
    );
    this.formGeneral.controls["exposicion"].setValue(this.exposicion.value);
    this.formGeneral.controls["otrosProcesos"].controls[
      "modulosVariables"
    ].controls["produccion"].setValue(this.productosArticulos);
    let generosArray = this.procesoComercial.value.genero;
    let generosMap = {};
    for (let i = 0; i < generosArray.length; i++) {
      generosMap[generosArray[i]] = true;
    }

    let ocasionesArray = this.procesoComercial.value.ocasion;
    let ocasionesMap = {};
    for (let i = 0; i < ocasionesArray.length; i++) {
      ocasionesMap[ocasionesArray[i]] = true;
    }
    this.procesoComercial.value.generoMap = generosMap;
    this.procesoComercial.value.ocasionesMap = ocasionesMap;
    this.formGeneral.controls["procesoComercial"].setValue(
      this.procesoComercial.value,
    );
    this.formGeneral.controls["dropshippingConfig"].setValue(this.dropshippingConfig.value);
    this.formGeneral.controls["marketplace"].setValue(this.marketplace.value);
    // Sincronizar cobertura nacional antes de editar
    this.ciudades.patchValue({
      coberturaNacionalOrigen: this.coberturaNacionalOrigen,
      coberturaNacionalEntrega: this.coberturaNacionalEntrega,
    });
    this.formGeneral.controls["ciudades"].setValue(this.ciudades.value);
    if (this.categoriasForm.controls["categorias"].value != null) {
      delete this.categoriasForm.controls["categorias"].value[
        "partialSelected"
      ];
    }
    this.formGeneral.controls["categorias"].setValue(
      stringify(this.categoriasForm.controls["categorias"].value),
    );

    const formGeneralEditar = { ...this.formGeneral.value, ...this.datosDeTipoParaGuardar(), ...this.seoParaGuardar(), ...this.categoriasAdicionalesParaGuardar() };
    formGeneralEditar["cd"] = this.cd;

    this.edit = formGeneralEditar;
    sessionStorage.setItem("infoForms", JSON.stringify(this.edit));

    this.service.editProductByReference(formGeneralEditar).subscribe({
      next: (res) => {
        this.saving = false;
        if (res) {
          // D-495: especificaciones pendientes en el next (sin setTimeout); si no hay, como siempre.
          const especificaciones = this.especificacionesPendientes(this.cd);
          if (especificaciones) {
            especificaciones.then((r) => this.avisarEspecificaciones("Editado", "Producto editado correctamente", r));
          } else {
            Swal.fire("Editado", "Producto editado correctamente", "success");
          }
          // Limpiar arrays DESPUÉS de que el servidor confirme éxito
          this.filesPaths = [];
          this.fileUrls = [];
          this.files = null;
          this.fileImg = [];
          this.filesNames = [];
        } else {
          Swal.fire("Error", "Error al editar el producto", "error");
        }
      },
      error: (error) => {
        this.saving = false;
        console.error(error);
        Swal.fire("Error guardando!", error?.error?.error || error?.error?.msg || "No se pudo editar el producto. Intente de nuevo.", "error");
      },
    });
  }
  /**
   * D-495: guarda las especificaciones si la pestaña se abrió y algo cambió (solo con la
   * bandera). `null` = no hay nada que guardar y el aviso es el de siempre.
   */
  private especificacionesPendientes(cd: string): Promise<ResultadoEspecificaciones> | null {
    if (!cd || !this.especificaciones || !this.features.isEnabled("categoryAttributes")) return null;
    return this.especificaciones.hayCambios() ? this.especificaciones.guardar(cd) : null;
  }

  /** D-495: el aviso del guardado dice si las especificaciones no quedaron (y que se puede reintentar). */
  private avisarEspecificaciones(titulo: string, texto: string, r: ResultadoEspecificaciones): void {
    if (r.ok) {
      Swal.fire({
        title: titulo,
        text: r.faltantes.length ? `${texto}. Faltan especificaciones obligatorias: ${r.faltantes.join(", ")}.` : texto,
        icon: r.faltantes.length ? "warning" : "success",
        confirmButtonText: "Ok",
      });
      return;
    }
    Swal.fire({
      title: "El producto se guardó, las especificaciones no",
      text: `${r.mensaje || ""} Revisa la pestaña «Especificaciones» y usa «Reintentar».`.trim(),
      icon: "warning",
      confirmButtonText: "Ok",
    });
  }

  onRadioClick() {
    if (this.opcionSeleccionada.nativeElement.value == "manual") {
      this.identificacion.get("referencia").enable();
    } else {
      this.identificacion.get("referencia").disable();
    }
  }
  generarCodigoBarrasByCodigoBarras() {
    const codigoBarras = this.identificacion.get("codigoBarras").value;
    this.generateBarcode(codigoBarras);
  }
  generarCodigoBarras() {
    let referencia: string;

    if (!this.isEditMode()) {
      // Modo crear: usar referencia actual
      referencia = this.identificacion.get("referencia").value;
    } else {
      // Modo editar: usar referencia existente o generar nueva
      if (this.identificacion.get("tipoReferencia").value === "propio") {
        referencia = this.edit.identificacion?.referencia || 
                    this.ultimasLetras + "-" + (this.totalProducts + 1).toString().padStart(6, "0");
        this.identificacion.controls["referencia"].setValue(referencia);
      } else {
        referencia = this.identificacion.get("referencia").value;
      }
    }

    // Sincronizar código de barras con referencia y generar
    this.identificacion.controls["codigoBarras"].setValue(referencia);
    this.generateBarcode(referencia);
  }

  onFileChange(event) {
    const file: File = event[0];
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      this.file$ = new Observable((observer) => {
        observer.next(reader.result);
        observer.complete();
      });
    };
  }
  public onUploadInit(args: any): void {
    console.log("onUploadInit:", args);
  }

  onParaProduccionChanged(node, event) {
    // node.data.paraProduccion = event.checked;
    // debe aparecer en los articulos a producir
    if (event) {
      this.productosArticulos.push({
        titulo: node.data.titulo,
        cantidadUnitaria: 1,
        procesos: [],
      });
    } else {
      const index = this.productosArticulos.findIndex(
        (p) => p.titulo == node.data.titulo,
      );
      if (index > -1) {
        this.productosArticulos.splice(index, 1);
      }
    }
  }

  getNombreVariable(titulo: string) {
    const variable = this.variables.find(
      (v) => v.children.find(c => c.data.titulo == titulo) !== undefined  
    );
    return variable ?  'Proceso comercial ' + variable.data.titulo + ': ' : "";
  }

  addChild(node: TreeNode) {
    //Aquí podría ir la logica para agregar un hijo a la categoria seleccionada
    if (node.children == undefined) {
      node.children = [];
    }
    const hijo = Object.assign(
      {},
      {
        data: {
          titulo: "",
          tipoImagen: "",
          subtitulo: "",
          imagen: "",
          valorUnitarioSinIva: 0,
          porcentajeIva: 0,
          valorIva: 0,
          precioTotalConIva: 0,
          paraProduccion: false,
        },
      },
    );
    node.children.push(hijo);
    this.cdr.detectChanges();
    this.cdr.markForCheck();
    this.variables = [...this.variables];
  }

  deleteChild(node) {
    //Aquí podría ir la lógica para eliminar un hijo seleccionado
    if (node.parent == null) {
      const index = this.variables.indexOf(node);
      this.variables.splice(index, 1);
    } else if (node.children == undefined) {
      const index = node.parent.children.indexOf(node);
      node.parent.children.splice(index, 1);
    } else {
      const index = node.children.indexOf(node);
      node.children.splice(index, 1);
    }

    this.variables = [...this.variables];

    this.cdr.detectChanges();
    this.cdr.markForCheck();
  }

  paraProduccion: boolean = false;

  producirProducto() {
    // this.paraProduccion = this.paraProduccion ? false : true;
    this.crearProducto.get("paraProduccion").setValue(this.paraProduccion);
  }

  addRow() {
    this.preciosPorVolumen = this.precio.get("preciosVolumen") as FormArray;
    let newItem = this.crearPreciosPorVolumen();
    // Si hay al menos un item en el array
    if (this.preciosPorVolumen.length > 0) {
      let lastItem = this.preciosPorVolumen.at(
        this.preciosPorVolumen.length - 1,
      );
      let lastLimitInit = lastItem.get("numeroUnidadesInicial").value;
      let lastLimitSecond = lastItem.get("numeroUnidadesLimite").value;
      let newValueLimit = lastLimitSecond + 1;
      let newValueLimitSecond =
        newValueLimit + Math.abs(lastLimitInit - lastLimitSecond);
      newItem.get("numeroUnidadesInicial").setValue(newValueLimit);
      newItem.get("numeroUnidadesLimite").setValue(newValueLimitSecond);
    } else {
      newItem.get("numeroUnidadesInicial").setValue(2);
      newItem.get("numeroUnidadesLimite").setValue(10);
      //una validacion para que no deje ingresar el valor 1
      // newItem.get('numeroUnidadesInicial').setValidators([Validators.min(2), Validators.required]);
    }

    this.preciosPorVolumen.push(newItem);
  }
  addVariable() {
    // this.variablesAgregadas = this.procesoComercial.get('variables') as FormArray;
    // this.variablesAgregadas.push(this.crearVariable());
    if (this.variables.length == 0) {
      this.variables = [
        {
          data: {
            titulo: "",
            index: this.variables.length,
            subtitulo: "",
            imagen: "",
            valorUnitarioSinIva: 0,
            porcentajeIva: 0,
            valorIva: 0,
            precioTotalConIva: 0,
            paraProduccion: false,
          },
          children: [],
        },
      ];
    } else {
      this.variables.push({
        data: {
          titulo: "",
          index: this.variables.length + 1,
          subtitulo: "",
          imagen: "",
          valorUnitarioSinIva: 0,
          porcentajeIva: 0,
          valorIva: 0,
          precioTotalConIva: 0,
          paraProduccion: false,
        },
        children: [],
      });
    }
    this.variables = [...this.variables];
    this.cdr.detectChanges();
    this.cdr.markForCheck();
  }

  addSibling(node, rowIndex) {
    const newNode = {
      data: {
        titulo: "",
        subtitulo: "",
        imagen: "",
        valorUnitarioSinIva: 0,
        porcentajeIva: 0,
        valorIva: 0,
        precioTotalConIva: 0,
        paraProduccion: false,
      },
      children: [],
    };

    if (node.parent) {
      // Agrega una nueva fila al mismo nivel que la fila actual (como hermana)
      let parentChildren = node.parent.children;
      let currentIndex = parentChildren.findIndex((child) => child === node);
      parentChildren.splice(currentIndex + 1, 0, newNode);
    } else {
      // En el caso de que la fila actual sea de nivel superior
      const index = this.variables.indexOf(node);
      this.variables.splice(index + 1, 0, newNode);
    }

    this.variables = [...this.variables]; // Actualiza la referencia para que Angular detecte el cambio
    this.cdr.detectChanges();
    this.cdr.markForCheck();
  }

  lessRow(index) {
    this.preciosPorVolumen.removeAt(index);
  }
  lessRowVariable(index) {
    this.variablesAgregadas.removeAt(index);
  }

  activarProcesoComercial() {
    this.activar = !this.activar;
    // Actualizar el valor en el formulario para guardarlo en la BD
    this.procesoComercial.get('configProcesoComercialActivo').setValue(this.activar);
  }

  guardar() {
    Swal.fire({
      title: "Guardado!",
      text: "Guardado con exito",
      icon: "success",
      confirmButtonText: "Ok",
    });
  }

  onEnter(value: string) {
    if (!this.etiquetas.includes(value)) {
      this.etiquetas.push(value);
    }
    this.exposicion.get("etiquetas").setValue(this.etiquetas);
    (document.getElementById("etiqueta") as HTMLInputElement).value = "";
  }

  onValorUnitarioSinIvaChanged(node: any, newValue: number) {
    if (newValue) {
      const porcentajeIva = node.data.porcentajeIva;
      const calculo = newValue * (porcentajeIva / 100);
      node.data.valorIva = calculo;
      node.data.precioTotalConIva = calculo + newValue;
    } else {
      node.data.valorIva = 0;
      node.data.precioTotalConIva = 0;
    }
    this.cdr.detectChanges();
  }

  onPrecioUnitarioIvaChanged(node: any, newValue: number) {
    if (newValue) {
      const unitPrice = node.data.valorUnitarioSinIva;
      const calculo = unitPrice * (newValue / 100);
      node.data.valorIva = calculo;
      node.data.precioTotalConIva = calculo + unitPrice;
    } else {
      node.data.valorIva = 0;
    }
    this.cdr.detectChanges();
  }

  addColor() {
    const colorValue = (
      document.getElementById("colorescogido") as HTMLInputElement
    ).value;
    const colors = this.procesoComercial.get("colorDecoracion");
    const currentColors = colors.value || [];
    if (!currentColors.includes(colorValue)) {
      colors.setValue([...currentColors, colorValue]);
    } else {
      Swal.fire({
        title: "Atención!",
        text: "El color ya fue agregado",
        icon: "warning",
        showConfirmButton: false,
        timer: 3000,
      });
    }
  }

  removeColor(color: string) {
    const colorDecoracion = this.procesoComercial.get(
      "colorDecoracion",
    ) as FormArray;
    const index = colorDecoracion.value.indexOf(color);
    if (index >= 0) {
      colorDecoracion.value.splice(index, 1);
      colorDecoracion.setValue(
        colorDecoracion.value.map((control) => control.value),
      );
    }
  }
  viewProduct() {
    this.procesoComercial.controls["variablesForm"].setValue(
      stringify(this.variables),
    );
    this.formGeneral.controls["crearProducto"].setValue(
      this.crearProducto.value,
    );
    this.formGeneral.controls["precio"].setValue(this.precioParaGuardar());
    this.formGeneral.controls["dimensiones"].setValue(this.Dimensiones.value);
    this.formGeneral.controls["disponibilidad"].setValue(
      this.disponibilidad.value,
    );
    // getRawValue y no `.value`: `.value` deja fuera `referencia` y
    // `codigoBarras` (deshabilitados) y dejaba `formGeneral` sin referencia.
    this.formGeneral.controls["identificacion"].setValue(
      this.identificacion.getRawValue(),
    );
    this.formGeneral.controls["exposicion"].setValue(this.exposicion.value);
    this.formGeneral.controls["procesoComercial"].setValue(
      this.procesoComercial.value,
    );
    this.formGeneral.controls["dropshippingConfig"].setValue(this.dropshippingConfig.value);
    this.formGeneral.controls["marketplace"].setValue(this.marketplace.value);
    this.formGeneral.controls["ciudades"].setValue(this.ciudades.value);
    this.formGeneral.controls["categorias"].setValue(
      stringify(this.categoriasForm.controls["categorias"].value),
    );
    // función que permite ver el producto en una ventana emergente;
    const config: NgbModalOptions = {
      backdrop: "static",
      size: "xl",
      keyboard: true,
      centered: true,
      animation: true,
      fullscreen: true,
      scrollable: true,
      windowClass: "modal-fullscreen",
    };
    const modalRef = this.modalService.open(ProductDetailsComponent, config);
    modalRef.componentInstance.producto = this.formGeneral.value as Producto;
    modalRef.componentInstance.fromProductCreate = true;
    modalRef.componentInstance.isView = true;
  }

  addArticuloOfProduct() {
    const adicionSelected = this.moduloVariable.value.adicion;
    if (adicionSelected && !(typeof adicionSelected === 'object' && Object.keys(adicionSelected).length === 0)) {
      this.moduloVariable.controls["titulo"].setValue(adicionSelected);
    }

    if (!this.moduloVariable.valid) {
      Swal.fire({
        title: "Atención!",
        text: "El campo es requerido",
        icon: "warning",
        showConfirmButton: false,
        timer: 3000,
      });
      return;
    }

    if (this.procesosProduccion && this.procesosProduccion.length > 0) {
      this.productosArticulos.push(this.moduloVariable.value);

      this.moduloVariable.reset();
    } else {
      Swal.fire({
        title: "Atención!",
        text: "No hay procesos de producción disponibles",
        icon: "warning",
        showConfirmButton: false,
        timer: 3000,
      });
    }
  }
  limpiarProcesoProduccion() {
    this.moduloVariable.reset();
  }

  deleteArticuloOfProduct(item) {
    Swal.fire({
      title: "Eliminar artículo",
      text: "¿Está seguro de eliminar el artículo?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí",
      cancelButtonText: "No",
    }).then((result) => {
      if (result.isConfirmed) {
        const index = this.productosArticulos.indexOf(item);

        //devolver los procesos  de item a la lista de procesos disponibles y validar que no se repitan
        this.procesosProduccion = this.procesosProduccion.concat(item.procesos);
        this.productosArticulos.splice(index, 1);
      }
    });
  }

  mostrarAvisoEliminado() {
    Swal.fire("Eliminado", "El artículo ha sido eliminado", "success");
  }

  openModal(content, proceso) {
    this.procesosProduccion = [];
    this.getMaestrosIniciales();
    this.modalService.open(content, {
      size: "xl",
      fullscreen: true,
      scrollable: true,
      windowClass: "modal-fullscreen",
    });
    this.procesoSeleccionado = proceso;
    if (proceso.procesos && proceso.procesos.length > 0) {
      this.procesosProduccionSeleccionados = this.utilService.deepClone(
        proceso.procesos,
      );
    } else {
      this.procesosProduccionSeleccionados = [];
    }
  }

  guardarProcesoParaArticulo() {
    this.procesoSeleccionado.procesos = this.utilService.deepClone(
      this.procesosProduccionSeleccionados,
    );
    this.procesosProduccionSeleccionados = [];
    this.modalService.dismissAll();
  }

  katuqIntelligeceResponse(event: any) {
    console.log(event.respuesta.message);
    console.log(event.respuesta.photo);
    const productWithKatuq = event.respuesta.message;
    productWithKatuq.crearProducto.imagenesPrincipales = [];
    productWithKatuq.crearProducto.imagenesSecundarias = [];

    this.crearProducto.patchValue(productWithKatuq.crearProducto);
    if (event.respuesta.photo) {
      this.crearProducto.controls["imagenesPrincipales"].setValue([
        {
          urls: event.respuesta.photo,
          nombreImagen: "principal",
        },
      ]);
    } 
    this.crearProducto.controls["paraProduccion"].setValue(
      productWithKatuq.crearProducto.paraProduccion,
    );
    // this.paraProduccion = productWithKatuq.crearProducto.paraProduccion;
    const preciosVolumen = this.precio.get("preciosVolumen") as FormArray;
    // this.precio.patchValue(productWithKatuq.precio)
    productWithKatuq.precio.preciosVolumen.forEach((precio, index) => {
      // Usar crearPreciosPorVolumen() para que se configuren los listeners de valueChanges
      const newItem = this.crearPreciosPorVolumen();
      
      // Establecer los valores con emitEvent: false para evitar disparar los listeners durante la carga
      newItem.patchValue({
        numeroUnidadesInicial: index === 0 ? 1 : precio.numeroUnidadesInicial,
        numeroUnidadesLimite: index === 0 ? 1 : precio.numeroUnidadesLimite,
        valorUnitarioPorVolumenSinIVA: precio.valorUnitarioPorVolumenSinIVA,
        valorUnitarioPorVolumenIva: precio.valorUnitarioPorVolumenIva,
        valorIVAPorVolumen: precio.valorIVAPorVolumen,
        valorUnitarioPorVolumenConIVA: precio.valorUnitarioPorVolumenConIVA,
        // Ticket 1407: sin esto, editar un producto con escalas en % las convertiría en fijas al guardar.
        modo: index > 0 && precio.modo === "porcentaje" ? "porcentaje" : "fijo",
        descuentoVolumenPct: index > 0 && precio.modo === "porcentaje" ? precio.descuentoVolumenPct : null,
      }, { emitEvent: false });
      
      // Si es la primera fila, deshabilitar los campos de cantidad
      if (index === 0) {
        newItem.get("numeroUnidadesInicial").disable();
        newItem.get("numeroUnidadesLimite").disable();
      }
      
      preciosVolumen.push(newItem);
    });
    this.preciosPorVolumen = preciosVolumen;
    this.precio.patchValue(productWithKatuq.precio);

    this.Dimensiones.patchValue(productWithKatuq.dimensiones);
    this.disponibilidad.patchValue(productWithKatuq.disponibilidad);
    this.identificacion.patchValue(productWithKatuq.identificacion);
    this.exposicion.patchValue(productWithKatuq.exposicion);
    this.etiquetas = productWithKatuq.exposicion.etiquetas;
    // this.categoriasForm.patchValue({ categorias: productWithKatuq.categorias })
    // this.procesoComercial.patchValue(productWithKatuq.procesoComercial);
    // this.productosArticulos = productWithKatuq?.otrosProcesos?.modulosVariables?.produccion;

    // if (!this.productosArticulos) {
    //   this.productosArticulos = [];
    // }

    // if (productWithKatuq.categorias) {

    //   this.categoriasForm.controls['categorias'].setValue(parse(productWithKatuq.categorias));
    // }

    //TODO: para mas adelante
    // if (productWithKatuq.procesoComercial.variablesForm && productWithKatuq.procesoComercial.variablesForm != '[]')
    //   this.variables = parse(productWithKatuq.procesoComercial.variablesForm);
    // this.variables = [...this.variables];
    // this.marketplace.patchValue(productWithKatuq.marketplace)
    // this.ciudades.patchValue({ ciudadesEntrega: productWithKatuq.ciudades.ciudadesEntrega, ciudadesOrigen: productWithKatuq.ciudades.ciudadesOrigen })
    // console.log(this.ciudades.value);
    if (this.crearProducto.controls["imagenesPrincipales"].value)
      this.carrouselImg = this.crearProducto.controls[
        "imagenesPrincipales"
      ].value.map((p) => {
        return "data:image/jpeg;base64," + p.urls;
      });
    // if (productWithKatuq.crearProducto.imagenesSecundarias)
    //   this.carrouselImg = [...this.carrouselImg, ...productWithKatuq.crearProducto.imagenesSecundarias.map(p => { return p.urls; })];
  }

  /**
   * Arma el prompt de KAI. **No debe tener efectos secundarios**: el template lo
   * invoca con `[katuqIntelligencePrompt]="getKatuqPrompt()"`, o sea que corre
   * en CADA ciclo de detección de cambios, en momentos que nadie controla.
   *
   * Antes volcaba todos los subformularios dentro de `formGeneral` con
   * `setValue`. El daño lo hacía esta línea:
   *
   *     formGeneral.controls['identificacion'].setValue(this.identificacion.value)
   *
   * `.value` EXCLUYE los controles deshabilitados (`referencia`, `codigoBarras`),
   * así que dejaba la identificación sin referencia. Como `guardarProductos`
   * tiene un `await uploadPendingImages()` entre que arma el payload y que lo
   * envía, la detección de cambios corría en ese hueco y borraba la referencia
   * recién puesta → 400 MISSING_PRODUCT_REFERENCE en el primer click. El
   * segundo click funcionaba porque para entonces `referencia` ya había quedado
   * habilitada y `.value` sí la incluía.
   *
   * Ahora arma una copia local y `formGeneral` no se toca.
   */
  getKatuqPrompt() {
    const snapshotProducto = {
      ...this.formGeneral.value,
      crearProducto: this.crearProducto.value,
      precio: this.precio.value,
      dimensiones: this.Dimensiones.value,
      disponibilidad: this.disponibilidad.value,
      // getRawValue: la referencia también le sirve al prompt.
      identificacion: this.identificacion.getRawValue(),
      exposicion: this.exposicion.value,
      procesoComercial: {
        ...this.procesoComercial.value,
        variablesForm: stringify(this.variables),
      },
      dropshippingConfig: this.dropshippingConfig.value,
      marketplace: this.marketplace.value,
      ciudades: this.ciudades.value,
      categorias: stringify(this.categoriasForm.controls["categorias"].value),
    };
    // ${this.kaiForm?.get('photoToAnalize')?.value != '' ? 'DescripcionImagen:' + '{descripcionImagen}' : ''}

    // ${this.kaiForm?.get('photoToAnalize')?.value != '' ? 'Debes generar todo basado en donde dice "DescripcionImagen"' : ''}

    const kaiInput = `
      Entrada:
      Título del Producto: ${this.kaiForm?.get("tituloKai")?.value}
      Texto Base: ${this.kaiForm?.get("textoBase")?.value}
      ${this.kaiForm?.get("photoToAnalize")?.value != "" ? "DescripcionImagen:" + "{descripcionImagen}" : ""}

      Salida esperada: Un texto completo y optimizado que cubra todos los puntos mencionados, diseñado para maximizar la visibilidad en motores de búsqueda, mejorar la experiencia de lectura y convertir a los visitantes en compradores.

      Para los precios deben ser sin puntos ni comas, solo decimales
      y me debes devolver solamente el json con la siguiente estructura llenos:

      ${JSON.stringify(snapshotProducto)}
      `;

    const kaiInstructions = this.kaiProductPrompt?.replace(
      "{entradas}",
      kaiInput,
    );

    return kaiInstructions;
  }

  // ...

  eliminarEtiqueta(index: number) {
    this.etiquetas.splice(index, 1);
  }

  private generateAutoReference() {
    const autoReference = this.construirReferenciaAutomatica();
    this.identificacion.controls["referencia"].setValue(autoReference);
    this.identificacion.controls["codigoBarras"].setValue(autoReference);
    this.generarCodigoBarras();
  }

  private isEditMode(): boolean {
    return sessionStorage.getItem("infoForms") !== null;
  }

  // ---- Pestaña Pedidos relacionados ----
  onTabChange(event: any): void {
    const tabIndex = event.index ?? event;
    // Lazy load cuando se activa la pestaña de pedidos
    const productoId = this.edit?.cd || this.cd;
    if (!productoId) return;

    // Se identifica la pestaña por su header (no por índice: hay pestañas
    // condicionales que corren la numeración). Antes se leía del DOM con
    // querySelectorAll; el tabView ya tiene la lista renderizada.
    const header = (this.tabView?.tabs?.[tabIndex]?.header || '').trim();
    if (header.includes('Pedidos') && !this.pedidosCargados) {
      this.cargarPedidosRelacionados(productoId);
    }
    // D-548: con la bandera, la pestaña nueva se pide sola al abrirse (no usa `cargarHistorial`).
    if (header.includes('Historial') && !this.historialCargado && !this.historialNuevo) {
      this.cargarHistorial(productoId);
    }
  }

  cargarPedidosRelacionados(productoId?: string, page = 1): void {
    const id = productoId || this.edit?.cd || this.cd;
    if (!id) return;
    if (page === 1 && this.pedidosCargados) return; // guard para carga inicial, no para paginación
    this.loadingPedidos = true;
    this.pedidosPage = page;
    this.service.getPedidosByProducto(id, page, this.pedidosPageSize).subscribe({
      next: (response: any) => {
        this.pedidosRelacionados = response?.orders || response?.pedidos || response?.data || [];
        this.pedidosTotal = response?.total || this.pedidosRelacionados.length;
        this.pedidosTotalPages = response?.totalPages || Math.ceil(this.pedidosTotal / this.pedidosPageSize);
        this.loadingPedidos = false;
        this.pedidosCargados = true;
      },
      error: () => {
        this.pedidosRelacionados = [];
        this.loadingPedidos = false;
        this.pedidosCargados = true;
      }
    });
  }

  trackById(index: number, item: any): string {
    return item?.cd || item?.id || item?.referencia || index;
  }

  /** D-548 (F1): ¿esta empresa tiene la pestaña «Historial» nueva? Apagada, la de hoy. */
  get historialNuevo(): boolean {
    return this.features.isEnabled('productHistoryLog');
  }

  /** D-548 (6.1): la última edición en hora de Colombia, como en Listas de precios; vacío si el producto no la tiene. */
  get fechaUltimaEdicion(): string {
    const f = this.edit?.date_edit;
    if (!f) return '';
    const crudo = typeof f === 'object' && typeof f.toDate === 'function' ? f.toDate() : typeof f === 'object' && 'seconds' in f ? new Date(f.seconds * 1000) : f;
    return fechaHoraColombia(crudo);
  }

  /** D-548 (6.1): quién hizo la última edición (correo); vacío si quedó un texto técnico. */
  get editorUltimaEdicion(): string {
    return editorDeProducto(this.edit?.user_edit);
  }

  /** Id del producto para el historial nuevo; vacío si todavía no se ha guardado. */
  get productoIdHistorial(): string {
    return this.edit?.cd || this.cd || '';
  }

  cargarHistorial(productoId?: string): void {
    const id = productoId || this.edit?.cd || this.cd;
    if (!id || this.historialCargado) return;
    this.loadingHistorial = true;
    this.service.getProductoHistorial(id).subscribe({
      next: (response: any) => {
        this.historialCambios = response?.historial || response?.data || [];
        this.loadingHistorial = false;
        this.historialCargado = true;
      },
      error: () => {
        this.historialCambios = [];
        this.loadingHistorial = false;
        this.historialCargado = true;
      }
    });
  }

  private generateBarcode(code: string) {
    if (!code) {
      this.barCodeGen = false;
      return;
    }

    if (code.length < 6) {
      this.barCodeGen = false;
      Swal.fire("Error", "El código debe tener al menos 6 caracteres", "error");
      return;
    }

    this.valorBarCode = code;
    this.barCodeGen = true;
    this.cdr.detectChanges();
  }

  private async confirmImageUpload(): Promise<boolean> {
    const result = await Swal.fire({
      title: "¿Agregar imágenes?",
      text: "Las imágenes se subirán al guardar el producto.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      confirmButtonText: "Sí, agregar",
      cancelButtonText: "Cancelar",
    });
    return result.isConfirmed;
  }

  removePendingImage(index: number) {
    this.fileImg.splice(index, 1);
    this.filesNames.splice(index, 1);
    if (this.fileImg.length === 0) this.portadaPendiente = false;
    this.cdr.detectChanges();
  }

  private resetImageStates(event: any) {
    this.fileImg = [];
    this.filesNames = [];
    event.target.value = "";
  }

  // ---- D-629: estándar de foto de producto (solo con la bandera fotosEstandar) ----

  /** Con la bandera apagada la carga de fotos es la de siempre. */
  get fotosEstandarActiva(): boolean {
    return this.features.isEnabled(BANDERA_FOTOS_ESTANDAR);
  }

  /** El mensaje único del estándar (no anuncia ninguna conversión). */
  readonly mensajeEstandarFoto = MENSAJE_ESTANDAR_FOTO;

  private escaparHtml(texto: string): string {
    return String(texto).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
  }

  // ---- D-501: Uniformar fotos (solo con la bandera productPhotoUniform) ----

  /** El botón aparece con la bandera y un producto ya guardado (con id). */
  get fotosUniformesActiva(): boolean {
    return this.features.isEnabled(BANDERA_FOTOS_UNIFORMES) && !!(this.edit?.cd || this.cd);
  }

  abrirFotosUniformes(): void {
    const id = this.edit?.cd || this.cd;
    if (!this.fotosUniformesActiva || !id) return;
    this.fotosUniformesIds = [String(id)];
  }

  /**
   * Si el lote cambió las fotos en el servidor, se traen las nuevas al formulario: así guardar
   * después no devuelve las fotos viejas. El guardado en sí no cambia.
   */
  cerrarFotosUniformes(evento: { cambio: boolean }): void {
    const id = this.fotosUniformesIds && this.fotosUniformesIds[0];
    this.fotosUniformesIds = null;
    if (!evento || !evento.cambio || !id) {
      this.cdr.detectChanges();
      return;
    }
    this.service.getProductsByIds([id]).subscribe({
      next: (r: any) => {
        const producto = r && Array.isArray(r.products) ? r.products.find((p: any) => p && p.cd === id) : null;
        const fotos = producto?.crearProducto?.imagenesPrincipales;
        if (Array.isArray(fotos)) {
          this.crearProducto.get("imagenesPrincipales").setValue(fotos);
          if (this.edit?.crearProducto) this.edit.crearProducto.imagenesPrincipales = fotos;
        }
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges(),
    });
  }

  /** Aviso informativo de calidad al subir: nunca bloquea ni cambia lo que se sube. */
  private async avisarCalidadDeFoto(archivo: File): Promise<void> {
    const medida = await medirCalidadDeArchivo(archivo);
    // Con fotosEstandar el mínimo es 800 px y «pequeña» lo avisa el estándar; aquí solo queda «borrosa».
    const avisos = medida && this.fotosEstandarActiva
      ? avisosDeCalidad(medida, UMBRALES_CALIDAD_ESTANDAR).filter((a) => a === "blurry")
      : medida?.warnings;
    const texto = medida ? textoDeAvisos(avisos || []) : "";
    if (!texto) return;
    this.avisoCalidadFoto = `${archivo.name}: ${texto}`;
    this.cdr.detectChanges();
  }

  private async processSelectedFiles(selectedFiles: FileList, tipoImagen: string) {
    const estandar = this.fotosEstandarActiva;
    const rechazadas: string[] = [];
    if (estandar) this.avisosEstandarFoto = [];
    for (let i = 0; i < selectedFiles.length; i++) {
      const originalFile = selectedFiles[i];
      // D-629: rechazo claro (pesa más de 15 MB o no se puede leer) y avisos suaves. Una foto
      // rechazada no frena a las demás.
      if (estandar) {
        const evaluacion = await evaluarArchivoEstandar(originalFile);
        if (evaluacion.rechazo) {
          rechazadas.push(`<div><strong>${this.escaparHtml(originalFile.name)}</strong>: ${this.escaparHtml(mensajeDeRechazo(evaluacion.rechazo, originalFile.size))}</div>`);
          continue;
        }
        evaluacion.avisos.forEach((aviso) => this.avisosEstandarFoto.push({ nombre: originalFile.name, texto: mensajeDeAviso(aviso) }));
      }
      // D-501: aviso de calidad (solo con la bandera), en paralelo y sin esperar.
      if (this.features.isEnabled(BANDERA_FOTOS_UNIFORMES)) void this.avisarCalidadDeFoto(originalFile);
      const processedFile = await this.convertToWebP(originalFile);

      const entry = { img: processedFile, tipo: tipoImagen, preview: undefined };
      this.fileImg.push(entry);
      // Nombre único para el path de Storage: dos imágenes con el mismo nombre
      // original (muy común al subir varias fotos de golpe, ej. re-subir todas
      // las imágenes de un producto recién duplicado) pisaban el mismo archivo
      // en Storage y quedaban con el mismo `path` en el array — deleteImg()
      // filtra por `path`, así que no podía distinguir cuál borrar.
      this.filesNames.push(this.buildUniqueFileName(processedFile.name));

      await this.generatePreviewImage(processedFile, entry);
    }
    if (rechazadas.length) {
      await Swal.fire({
        icon: "warning",
        title: rechazadas.length === 1 ? "Una foto no se agregó" : "Algunas fotos no se agregaron",
        html: rechazadas.join(""),
        confirmButtonText: "Entendido",
      });
    }
  }

  private buildUniqueFileName(originalName: string): string {
    const dotIndex = originalName.lastIndexOf('.');
    const base = dotIndex > -1 ? originalName.substring(0, dotIndex) : originalName;
    const ext = dotIndex > -1 ? originalName.substring(dotIndex) : '';
    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    return `${base}-${uniqueSuffix}${ext}`;
  }

  private async generatePreviewImage(
    file: File,
    entry: { img: File; tipo: string; preview?: string },
  ): Promise<void> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev: any) => {
        entry.preview = ev.target.result;
        resolve();
      };
      reader.readAsDataURL(file);
    });
  }

  private initializeCompanyData() {
    this.empresaActual = JSON.parse(localStorage.getItem("currentCompany")!);
    const texto = this.empresaActual?.nomComercial?.toString().replace(" ", "") || "PRD";
    this.ultimasLetras = texto.substring(0, 3);
    this.setupMarketplaceFields();
  }

  private setupFormSubscriptions() {
    this.procesoComercial.valueChanges.subscribe((valor: any) => { });
    this.categoriasForm.valueChanges.subscribe((valor: any) => {
      this.pathParentRoute = this.construirRuta(valor.categorias, valor.categorias.label);
    });
  }

  private setupMarketplaceFields() {
    const campos = this.marketplace?.get("campos") as FormArray;
    this.empresaActual?.marketPlace?.forEach((mp) => {
      if (mp.nombreMP) {
        campos.push(this.fb.group({
          nameMP: [mp.nombreMP],
          activo: [false],
        }));
      }
    });
  }

  private initializeVariables() {
    this.variables = [{
      data: {
        titulo: "",
        subtitulo: "",
        imagen: "",
        valorUnitarioSinIva: 0,
        porcentajeIva: 0,
        valorIva: 0,
        precioTotalConIva: 0,
      },
      children: [],
    }];
  }

  private loadMasterData() {
    this.service.getTipoEntrega().subscribe((r: any) => {
      this.formaEntrega = r as any[];
    });

    this.service.getCategorias().subscribe((r: any) => {
      this.processCategorias(r);
    });

    this.service.getTiempoEntrega().subscribe((r: any) => {
      this.tiempoEntrega = r as any[];
      // El maestro llega DESPUÉS de que el producto ya se volcó al formulario:
      // `ngOnInit` dispara esta llamada async y sigue derecho a `handleEditMode()`.
      // Por eso la traducción se hace acá y no solo en `loadBasicData()` — allá
      // `this.tiempoEntrega` todavía está vacío y nunca resolvía nada.
      this.normalizarTiempoEntregaGuardado();
    });

    this.service.consultarOcasion().subscribe((r: any) => {
      this.ocasiones = r as any[];
    });

    this.service.consultarGenero().subscribe((r: any) => {
      this.generos = r as any[];
    });

    this.service.consultarFormaPago().subscribe((r: any) => {
      this.formasPago = r as any[];
    });
    
    // Cargar proveedores activos para dropshipping
    this.loadProveedoresActivos();
  }

  private loadProveedoresActivos(): void {
    this.loadingProveedores = true;
    this.proveedoresService.getProveedoresActivos().subscribe({
      next: (proveedores) => {
        this.proveedoresActivos = proveedores;
        this.loadingProveedores = false;
      },
      error: (error) => {
        console.error('Error cargando proveedores:', error);
        this.loadingProveedores = false;
      }
    });
  }

  private processCategorias(r: any) {
    this.categorias = parse((r as any[])[0].categoria).map((p) => {
      return {
        label: p.data.nombre,
        data: p.data,
        parent: p.parent,
        children: p.children.map((sub) => {
          return {
            label: sub.data.nombre,
            data: sub.data,
            parent: sub.parent,
            children: sub.children ? sub.children.map((sub2) => {
              return {
                label: sub2.data.nombre,
                data: sub2.data,
                parent: sub2.parent,
                children: sub2.children ? sub2.children.map((sub2) => {
                  return {};
                }) : null,
              };
            }) : null,
          };
        }),
      };
    });
  }

  private handleEditMode() {
    this.edit = JSON.parse(sessionStorage.getItem("infoForms"));
    if (this.edit) {
      this.mostrarCrear = false;
      this.loadEditData();
    }
  }

  private loadEditData() {
    this.cd = this.edit.cd;
    this.loadBasicData();
    this.loadPricingData();
    this.loadProductionData();
    this.loadImageData();
  }

  private loadBasicData() {
    this.crearProducto.patchValue(this.edit.crearProducto);
    this.seoForm.patchValue(seoDeProducto(this.edit));
    this.Dimensiones.patchValue(this.edit.dimensiones);
    this.disponibilidad.patchValue(this.edit.disponibilidad);
    // D-491: servicio marcado (`itemType`) o creado por el onboarding (tipoReferencia "servicio").
    const eraServicio = this.edit.itemType === 'service' ||
      (!this.edit.itemType && this.edit.identificacion?.tipoReferencia === 'servicio');
    this.tipoItem = eraServicio ? 'service' : 'product';
    this.tipoItemInicial = this.tipoItem;
    if (this.edit.service) this.servicioForm.patchValue(this.edit.service);
    this.aplicarReglasDeTipo();
    // La traducción del `tiempoEntrega` legacy vive en `normalizarTiempoEntregaGuardado()`
    // y se dispara cuando responde el maestro. Se llama igual acá por si ya llegó.
    this.normalizarTiempoEntregaGuardado();
    this.identificacion.patchValue(this.edit.identificacion);
    this.exposicion.patchValue(this.edit.exposicion);
    this.etiquetas = this.edit.exposicion.etiquetas;
    this.categoriasForm.patchValue({ categorias: this.edit.categorias });
    this.procesoComercial.patchValue(this.edit.procesoComercial);
    this.activar = this.edit.procesoComercial.configProcesoComercialActivo || false;
    
    // Cargar configuración de dropshipping si existe
    if (this.edit.dropshippingConfig) {
      this.dropshippingConfig.patchValue(this.edit.dropshippingConfig);
    }
  }

  /**
   * Traduce el `tiempoEntrega` guardado al `nombreInterno` que espera el <select>.
   *
   * Los productos viejos guardan un NÚMERO de días ("0", "1", "3"…, a veces
   * numérico y no string) mientras que el <option> se pinta con `nombreInterno`.
   * Al no existir ninguna opción con value "0", el navegador no puede
   * seleccionar nada y el campo se ve VACÍO aunque el dato exista en Firestore.
   * Pasa en la mayoría del catálogo de varias empresas, y el duplicado lo hereda.
   *
   * Orden de resolución — se corta en el primero que resuelva SIN ambigüedad:
   *  1. Ya es un `nombreInterno` del maestro → no se toca.
   *  2. `minDias`, solo si hay UN candidato (ALMARA tiene dos con `minDias: 0`).
   *  3. `posicion`, que en los maestros reales sí refleja los días:
   *     "ENTREGA HOY MISMO" es posicion 0, "Solicítalo con 1 día" es posicion 1
   *     aunque su `minDias` esté cargado en 0.
   *
   * Si nada resuelve, se deja como está: mejor el campo vacío que mostrar un
   * tiempo de entrega que el producto no tiene.
   *
   * Solo cambia lo que se MUESTRA. El valor viejo sigue en Firestore hasta que
   * alguien guarde ese producto.
   */
  private normalizarTiempoEntregaGuardado(): void {
    const control = this.disponibilidad?.get("tiempoEntrega");
    if (!control || !this.tiempoEntrega?.length) return;

    const valor = control.value;
    if (valor === null || valor === undefined || valor === "" || valor === "seleccione") return;
    if (this.tiempoEntrega.some((i) => i.nombreInterno === valor)) return;
    if (isNaN(Number(valor))) return;

    const dias = String(Number(valor));
    const porMinDias = this.tiempoEntrega.filter((i) => String(i.minDias) === dias);
    const match = porMinDias.length === 1
      ? porMinDias[0]
      : this.tiempoEntrega.find((i) => String(i.posicion) === dias);

    if (match) control.setValue(match.nombreInterno);
  }

  private loadPricingData() {
    const preciosVolumen = this.precio.get("preciosVolumen") as FormArray;
    this.edit.precio.preciosVolumen.forEach((precio, index) => {
      // Usar crearPreciosPorVolumen() para que se configuren los listeners de valueChanges
      const newItem = this.crearPreciosPorVolumen();
      
      // Establecer los valores con emitEvent: false para evitar disparar los listeners durante la carga
      newItem.patchValue({
        numeroUnidadesInicial: index === 0 ? 1 : precio.numeroUnidadesInicial,
        numeroUnidadesLimite: index === 0 ? 1 : precio.numeroUnidadesLimite,
        valorUnitarioPorVolumenSinIVA: precio.valorUnitarioPorVolumenSinIVA,
        valorUnitarioPorVolumenIva: precio.valorUnitarioPorVolumenIva,
        valorIVAPorVolumen: precio.valorIVAPorVolumen,
        valorUnitarioPorVolumenConIVA: precio.valorUnitarioPorVolumenConIVA,
        // Ticket 1407: sin esto, editar un producto con escalas en % las convertiría en fijas al guardar.
        modo: index > 0 && precio.modo === "porcentaje" ? "porcentaje" : "fijo",
        descuentoVolumenPct: index > 0 && precio.modo === "porcentaje" ? precio.descuentoVolumenPct : null,
      }, { emitEvent: false });
      
      // Si es la primera fila, deshabilitar los campos de cantidad
      if (index === 0) {
        newItem.get("numeroUnidadesInicial").disable();
        newItem.get("numeroUnidadesLimite").disable();
      }
      
      preciosVolumen.push(newItem);
    });
    this.preciosPorVolumen = preciosVolumen;
    this.precio.patchValue(this.edit.precio);
  }

  private loadProductionData() {
    this.crearProducto.controls["paraProduccion"].setValue(this.edit.crearProducto.paraProduccion);
    this.paraProduccion = this.edit.crearProducto.paraProduccion;
    this.productosArticulos = this.edit?.otrosProcesos?.modulosVariables?.produccion || [];

    if (this.edit.categorias) {
      try {
        const cats = typeof this.edit.categorias === 'string' ? parse(this.edit.categorias) : this.edit.categorias;
        this.categoriasForm.controls["categorias"].setValue(cats);
      } catch (e) {
        this.categoriasForm.controls["categorias"].setValue(this.edit.categorias);
      }
    }
    this.cargarCategoriasAdicionales();

    if (this.edit.procesoComercial?.variablesForm && this.edit.procesoComercial.variablesForm !== "[]") {
      try {
        this.variables = typeof this.edit.procesoComercial.variablesForm === 'string'
          ? parse(this.edit.procesoComercial.variablesForm)
          : this.edit.procesoComercial.variablesForm;
      } catch (e) {
        this.variables = [];
      }
    }
    this.variables = [...this.variables];
    this.marketplace.patchValue(this.edit.marketplace);
    this.ciudades.patchValue({
      ciudadesEntrega: this.edit.ciudades.ciudadesEntrega,
      ciudadesOrigen: this.edit.ciudades.ciudadesOrigen,
    });
    // Cargar cobertura nacional
    this.coberturaNacionalOrigen = this.edit.ciudades?.coberturaNacionalOrigen || false;
    this.coberturaNacionalEntrega = this.edit.ciudades?.coberturaNacionalEntrega || false;
  }

  /**
   * Ticket 1406: una sola galería. Toda va en `imagenesPrincipales`, la portada
   * primero (D-385; es la lista que leen Shopify, WooCommerce y Opttia). Las
   * «secundarias» viejas se suman al final, sin repetir, y al guardar quedan vacías.
   */
  private loadImageData() {
    const principales = Array.isArray(this.edit.crearProducto.imagenesPrincipales)
      ? this.edit.crearProducto.imagenesPrincipales : [];
    const secundarias = Array.isArray(this.edit.crearProducto.imagenesSecundarias)
      ? this.edit.crearProducto.imagenesSecundarias : [];
    const vistas = new Set<string>();
    const galeria = [...principales, ...secundarias].filter((img: any) => {
      const url = typeof img === "string" ? img : img?.urls;
      if (!url || vistas.has(url)) return false;
      vistas.add(url);
      return true;
    });
    this.edit.crearProducto.imagenesPrincipales = galeria;
    this.crearProducto.controls["imagenesPrincipales"].setValue(galeria);
    this.crearProducto.controls["imagenesSecundarias"].setValue([]);
    const videos = Array.isArray((this.edit.crearProducto as any).videos) ? (this.edit.crearProducto as any).videos : [];
    this.crearProducto.controls["videos"].setValue(videos);
    this.cdr.detectChanges();
  }

  // ── Ticket 1405: videos del producto por enlace ─────────────────────────────
  readonly maxVideos = MAX_VIDEOS_PRODUCTO;
  readonly nombreProveedor = NOMBRE_PROVEEDOR;
  enlaceVideo = "";
  errorVideo = "";

  get videosProducto(): VideoProducto[] {
    return this.crearProducto?.controls["videos"]?.value || [];
  }

  agregarVideo(): void {
    this.errorVideo = "";
    const video = reconocerVideo(this.enlaceVideo);
    if (!video) {
      this.errorVideo = "Pega el enlace completo de un video de YouTube, TikTok, Instagram o Vimeo (en TikTok, el que tiene /video/ y un número).";
      return;
    }
    const actuales = this.videosProducto;
    if (actuales.some((v) => v.proveedor === video.proveedor && v.id === video.id)) {
      this.errorVideo = "Ese video ya está en el producto.";
      return;
    }
    if (actuales.length >= this.maxVideos) {
      this.errorVideo = `Máximo ${this.maxVideos} videos por producto.`;
      return;
    }
    this.crearProducto.controls["videos"].setValue([...actuales, video]);
    this.enlaceVideo = "";
  }

  subiendoVideo = false;
  progresoVideo = 0;

  /** Sube un MP4 o WebM corto (tope de tamaño y duración del plan) y lo agrega al producto. */
  async subirVideo(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files && input.files[0];
    input.value = "";
    if (!archivo) return;
    this.errorVideo = "";
    if (!TIPOS_VIDEO_ARCHIVO.includes(archivo.type)) {
      this.errorVideo = "El video tiene que ser MP4 o WebM.";
      return;
    }
    if (this.videosProducto.length >= this.maxVideos) {
      this.errorVideo = `Máximo ${this.maxVideos} videos por producto.`;
      return;
    }
    const segundos = await duracionDeVideo(archivo);
    this.subiendoVideo = true;
    this.progresoVideo = 0;
    try {
      const subido = await this.imageService.subirVideoProducto(archivo, segundos, (p) => { this.progresoVideo = p; this.cdr.detectChanges(); });
      const video: VideoProducto = { tipo: "archivo", proveedor: "katuq", id: subido.path, url: subido.url, path: subido.path };
      this.crearProducto.controls["videos"].setValue([...this.videosProducto, video]);
    } catch (e: any) {
      this.errorVideo = e?.error?.error || e?.message || "No se pudo subir el video.";
    } finally {
      this.subiendoVideo = false;
      this.cdr.detectChanges();
    }
  }

  quitarVideo(index: number): void {
    const videos = [...this.videosProducto];
    videos.splice(index, 1);
    this.crearProducto.controls["videos"].setValue(videos);
  }

  /** Ticket 1406: arrastrar una foto guardada a otra posición. */
  reordenarImagenes(evento: CdkDragDrop<number>): void {
    const desde = evento.previousContainer.data;
    const hasta = evento.container.data;
    if (desde === hasta) return;
    const fotos = [...(this.crearProducto.controls["imagenesPrincipales"].value || [])];
    moveItemInArray(fotos, desde, hasta);
    this.crearProducto.controls["imagenesPrincipales"].setValue(fotos);
  }

  /** Ticket 1406: la foto elegida pasa a ser la portada (primera de la galería). */
  hacerPrincipal(index: number): void {
    if (index <= 0) return;
    const fotos = [...(this.crearProducto.controls["imagenesPrincipales"].value || [])];
    const [foto] = fotos.splice(index, 1);
    fotos.unshift(foto);
    this.crearProducto.controls["imagenesPrincipales"].setValue(fotos);
  }

  /**
   * Sincroniza el porcentaje de IVA de la parte superior con la primera fila de la tabla
   * y recalcula los valores de IVA y total con IVA
   */
  private syncIvaPercentageToFirstRow(precioIva: number) {
    if (!this.preciosPorVolumen) {
      this.preciosPorVolumen = this.precio.get("preciosVolumen") as FormArray;
    }

    // Solo actualizar si existe al menos una fila
    if (this.preciosPorVolumen.length > 0) {
      const firstItem = this.preciosPorVolumen.controls[0];
      let precioUnitarioSinIva = firstItem.get("valorUnitarioPorVolumenSinIVA").value || 0;
      
      // Convertir a número si es necesario
      if (typeof precioUnitarioSinIva === 'string') {
        precioUnitarioSinIva = parseFloat(precioUnitarioSinIva) || 0;
      }
      
      // Convertir precioIva a número si es necesario
      let precioIvaNum = precioIva;
      if (typeof precioIva === 'string') {
        precioIvaNum = parseFloat(precioIva) || 0;
      }
      
      // Actualizar el porcentaje de IVA de la primera fila (sin emitir evento para evitar bucle)
      firstItem.get("valorIVAPorVolumen").setValue(precioIvaNum, { emitEvent: false });
      
      // Recalcular el IVA y el total con IVA
      const calculoIva = precioUnitarioSinIva * (precioIvaNum / 100);
      const precioTotalConIva = calculoIva + precioUnitarioSinIva;
      
      // Actualizar los valores calculados
      firstItem.get("valorUnitarioPorVolumenIva").setValue(calculoIva);
      firstItem.get("valorUnitarioPorVolumenConIVA").setValue(precioTotalConIva);
    }
  }

  private initializePreciosPorVolumenIfNeeded(precioUnitarioSinIva: number, valorIva: number) {
    if (!this.preciosPorVolumen) {
      this.preciosPorVolumen = this.precio.get("preciosVolumen") as FormArray;
    }

    // Solo inicializar si está completamente vacío
    if (this.preciosPorVolumen.length === 0) {
      const newItem = this.crearPreciosPorVolumen();
      newItem.get("numeroUnidadesInicial").setValue(1);
      newItem.get("numeroUnidadesInicial").disable();
      newItem.get("numeroUnidadesLimite").setValue(1);
      newItem.get("numeroUnidadesLimite").disable();
      newItem.get("valorIVAPorVolumen").setValue(this.precio.get("precioUnitarioIva").value || 0);
      newItem.get("valorUnitarioPorVolumenSinIVA").setValue(precioUnitarioSinIva);
      newItem.get("valorUnitarioPorVolumenConIVA").setValue(valorIva + precioUnitarioSinIva);
      this.preciosPorVolumen.push(newItem);
    } else {
      // Actualizar el primer elemento si ya existe
      const firstItem = this.preciosPorVolumen.controls[0];
      const porcentajeIvaTabla = firstItem.get("valorIVAPorVolumen").value || 0;
      
      // Asegurar que la primera fila siempre tenga cantidad inicial y final en 1
      firstItem.get("numeroUnidadesInicial").setValue(1, { emitEvent: false });
      firstItem.get("numeroUnidadesLimite").setValue(1, { emitEvent: false });
      
      // Deshabilitar los campos de cantidad en la primera fila si no están deshabilitados
      if (!firstItem.get("numeroUnidadesInicial").disabled) {
        firstItem.get("numeroUnidadesInicial").disable();
      }
      if (!firstItem.get("numeroUnidadesLimite").disabled) {
        firstItem.get("numeroUnidadesLimite").disable();
      }
      
      // Recalcular el IVA basado en el porcentaje de IVA de la tabla
      const calculoIva = precioUnitarioSinIva * (porcentajeIvaTabla / 100);
      const precioTotalConIva = calculoIva + precioUnitarioSinIva;
      
      // Actualizar todos los campos relacionados
      firstItem.get("valorUnitarioPorVolumenSinIVA").setValue(precioUnitarioSinIva);
      firstItem.get("valorUnitarioPorVolumenIva").setValue(calculoIva);
      firstItem.get("valorUnitarioPorVolumenConIVA").setValue(precioTotalConIva);
    }
  }

  // Funciones para Dropshipping

  /**
   * Verifica si el tipo de producto seleccionado es dropshipping
   */
  isDropshippingTypeSelected(): boolean {
    return this.identificacion?.get('tipoProducto')?.value === 'dropshipping';
  }

  /**
   * Verifica si dropshipping está habilitado para la empresa actual. Lo dice el servidor
   * (D-403), con la misma regla que el menú.
   */
  isDropshippingEnabled(): boolean {
    return dropshippingHabilitadoEnLaSesion();
  }

  /**
   * Calcula el precio de venta basado en el costo del proveedor y el margen configurado
   */
  calcularPrecioVentaDropshipping(): number {
    const costo = this.dropshippingConfig?.get('costoProveedor')?.value || 0;
    const tipoMargen = this.dropshippingConfig?.get('tipoMargen')?.value;
    const margenPorcentaje = this.dropshippingConfig?.get('margenPorcentaje')?.value || 0;
    const margenFijo = this.dropshippingConfig?.get('margenFijo')?.value || 0;

    if (tipoMargen === 'porcentaje') {
      return costo * (1 + margenPorcentaje / 100);
    } else {
      return costo + margenFijo;
    }
  }

  /**
   * Calcula la ganancia estimada del producto dropshipping
   */
  calcularGananciaDropshipping(): number {
    const costo = this.dropshippingConfig?.get('costoProveedor')?.value || 0;
    return this.calcularPrecioVentaDropshipping() - costo;
  }

  // Métodos para manejo de proveedores
  onProveedorSelected(event: any): void {
    const proveedorId = event.value;
    if (proveedorId) {
      const proveedor = this.proveedoresActivos.find(p => p.id === proveedorId);
      if (proveedor) {
        // Auto-poblar campos del formulario con datos del proveedor
        this.dropshippingConfig.patchValue({
          supplierName: proveedor.nombre,
          proveedorContacto: proveedor.contacto,
          proveedorTelefono: proveedor.telefono || '',
          proveedorEmail: proveedor.email,
          leadTimeDays: proveedor.tiempo_procesamiento_dias,
          
          // Nuevos campos de integración
          proveedorComisionPorcentaje: proveedor.comision_porcentaje,
          tipoIntegracion: proveedor.api_config?.tipo_integracion || 'manual',
          configuracionApi: proveedor.api_config || null,
          stockSincronizado: proveedor.api_config?.tipo_integracion === 'api',
          preciosSincronizados: proveedor.api_config?.tipo_integracion === 'api'
        });
        
        // Si existe comisión, usar como margen por defecto
        if (proveedor.comision_porcentaje > 0) {
          this.dropshippingConfig.patchValue({
            tipoMargen: 'porcentaje',
            margenPorcentaje: proveedor.comision_porcentaje
          });
        }
        
        // Mostrar información sobre el tipo de integración
        if (proveedor.api_config?.tipo_integracion === 'api') {
          Swal.fire({
            title: 'Integración API Detectada',
            html: `
              <p>Este proveedor tiene configuración de API.</p>
              <p><strong>Beneficios:</strong></p>
              <ul style="text-align: left; margin: 10px 20px;">
                <li>Sincronización automática de stock</li>
                <li>Actualización automática de precios</li>
                <li>Procesamiento automático de pedidos</li>
              </ul>
            `,
            icon: 'info',
            confirmButtonText: 'Entendido'
          });
        }
      }
    }
  }

  getSelectedProveedor(): Proveedor | null {
    const proveedorId = this.dropshippingConfig?.get('supplierId')?.value;
    if (proveedorId) {
      return this.proveedoresActivos.find(p => p.id === proveedorId) || null;
    }
    return null;
  }

  crearNuevoProveedor(): void {
    // Abrir modal o navegar a la creación de proveedor
    Swal.fire({
      title: 'Crear Nuevo Proveedor',
      html: `
        <p>¿Desea crear un nuevo proveedor de dropshipping?</p>
        <p class="text-muted">Será redirigido al módulo de gestión de proveedores.</p>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, crear proveedor',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        // Abrir en nueva pestaña para no perder el progreso del producto
        window.open('/dropshipping/proveedores/crear', '_blank');
        
        // Mostrar información sobre cómo refrescar la lista
        Swal.fire({
          title: 'Información',
          html: `
            <p>Se ha abierto la creación de proveedor en una nueva pestaña.</p>
            <p>Una vez creado el proveedor, <strong>refresque esta página</strong> para que aparezca en la lista.</p>
          `,
          icon: 'info',
          confirmButtonText: 'Entendido'
        });
      }
    });
  }

  // Validaciones y lógica de negocio para proveedores
  validateProveedorConfiguration(): boolean {
    if (!this.isDropshippingTypeSelected()) {
      return true; // No es dropshipping, no necesita validación de proveedor
    }

    const supplierId = this.dropshippingConfig?.get('supplierId')?.value;
    const costoProveedor = this.dropshippingConfig?.get('costoProveedor')?.value;
    
    if (!supplierId) {
      Swal.fire({
        title: 'Proveedor Requerido',
        text: 'Debe seleccionar un proveedor para productos dropshipping.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return false;
    }

    if (!costoProveedor || costoProveedor <= 0) {
      Swal.fire({
        title: 'Costo del Proveedor Requerido',
        text: 'Debe especificar el costo del proveedor para calcular precios correctamente.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return false;
    }

    return true;
  }

  refreshProveedoresList(): void {
    this.loadProveedoresActivos();
    Swal.fire({
      title: 'Lista Actualizada',
      text: 'La lista de proveedores ha sido actualizada.',
      icon: 'success',
      timer: 2000,
      showConfirmButton: false
    });
  }

  calcularComisionProveedor(): number {
    const proveedor = this.getSelectedProveedor();
    const costoProveedor = this.dropshippingConfig?.get('costoProveedor')?.value || 0;
    
    if (proveedor && costoProveedor > 0) {
      return (costoProveedor * proveedor.comision_porcentaje) / 100;
    }
    return 0;
  }

  /**
   * Maneja el cambio de tipo de producto para configurar validaciones condicionales
   */
  onTipoProductoChange(): void {
    const tipoProducto = this.identificacion?.get('tipoProducto')?.value;
    
    if (tipoProducto === 'dropshipping') {
      // Verificar si dropshipping está habilitado para la empresa
      if (!this.isDropshippingEnabled()) {
        // Si no está habilitado, revertir la selección y mostrar advertencia
        this.identificacion.get('tipoProducto')?.setValue('propio');
        
        Swal.fire({
          title: 'Dropshipping no disponible',
          html: `
            <p>Para crear productos dropshipping, primero debe habilitar el módulo para su empresa.</p>
            <p>¿Desea ir a la configuración ahora?</p>
          `,
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Ir a Configuración',
          cancelButtonText: 'Cancelar'
        }).then((result) => {
          if (result.isConfirmed) {
            window.open('/empresas/modulovariable/dropshipping/configuracion', '_blank');
          }
        });
        return;
      }
      
      // Auto-asignar currentCompany como proveedor
      this.autoAsignarCurrentCompanyComoProveedor();
      
      // Activar validaciones simplificadas para dropshipping
      this.dropshippingConfig.get('costoProveedor')?.setValidators([Validators.required, Validators.min(0.01)]);
      
      // Habilitar la configuración de dropshipping
      this.dropshippingConfig.get('enabled')?.setValue(true);
    } else {
      // Limpiar validaciones cuando no es dropshipping
      this.dropshippingConfig.get('supplierId')?.clearValidators();
      this.dropshippingConfig.get('supplierName')?.clearValidators();
      this.dropshippingConfig.get('costoProveedor')?.clearValidators();
      
      // Deshabilitar la configuración de dropshipping
      this.dropshippingConfig.get('enabled')?.setValue(false);
    }
    
    // Actualizar validaciones
    this.dropshippingConfig.get('supplierId')?.updateValueAndValidity();
    this.dropshippingConfig.get('supplierName')?.updateValueAndValidity();
    this.dropshippingConfig.get('costoProveedor')?.updateValueAndValidity();
  }

  /**
   * Auto-asigna la empresa actual (currentCompany) como proveedor para dropshipping
   * Esto simplifica el proceso eliminando la necesidad de seleccionar proveedores externos
   */
  private autoAsignarCurrentCompanyComoProveedor(): void {
    try {
      const currentCompany = JSON.parse(localStorage.getItem('currentCompany') || '{}');
      
      if (currentCompany && currentCompany.nomComercial) {
        // Auto-poblar campos del formulario con datos de la empresa actual
        this.dropshippingConfig.patchValue({
          supplierId: currentCompany.id || currentCompany._id || 'current-company',
          supplierName: currentCompany.nomComercial,
          proveedorContacto: currentCompany.contactoPrincipal || currentCompany.representanteLegal || 'Empresa',
          proveedorTelefono: currentCompany.telefono || currentCompany.celular || '',
          proveedorEmail: currentCompany.email || currentCompany.correoElectronico || '',
          leadTimeDays: 7, // Tiempo de procesamiento por defecto
          
          // Configuración predeterminada para auto-proveedor
          tipoMargen: 'porcentaje',
          margenPorcentaje: 25, // Margen por defecto del 25%
          monedaProveedor: 'COP',
          activo: true
        });

        console.log('✅ CurrentCompany auto-asignada como proveedor:', currentCompany.nomComercial);
      } else {
        console.warn('⚠️ No se pudo obtener currentCompany para auto-asignar como proveedor');
        
        // Fallback: usar datos genéricos
        this.dropshippingConfig.patchValue({
          supplierId: 'self-provider',
          supplierName: 'Mi Empresa (Dropshipping)',
          proveedorContacto: 'Administrador',
          leadTimeDays: 7,
          tipoMargen: 'porcentaje',
          margenPorcentaje: 25,
          monedaProveedor: 'COP',
          activo: true
        });
      }
    } catch (error) {
      console.error('❌ Error auto-asignando currentCompany como proveedor:', error);
    }
  }

  // ========== MÉTODOS DANE CODES ==========

  /**
   * Carga departamentos DANE
   */
  cargarDepartamentosDane(): void {
    this.daneCodesService.getDepartamentos().subscribe(deptos => {
      this.departamentosDane = deptos;
    });
  }

  /**
   * Cambia departamento y carga municipios DANE para origen
   */
  onDepartamentoDaneOrigenChange(departamento: string): void {
    this.departamentoDaneOrigenSeleccionado = departamento;
    if (!departamento) {
      this.municipiosDaneOrigen = [];
      return;
    }
    this.cargandoDaneOrigen = true;
    this.daneCodesService.getMunicipiosByDepartamento(departamento).subscribe(municipios => {
      this.municipiosDaneOrigen = municipios;
      this.cargandoDaneOrigen = false;
    });
  }

  /**
   * Cambia departamento y carga municipios DANE para entrega
   */
  onDepartamentoDaneEntregaChange(departamento: string): void {
    this.departamentoDaneEntregaSeleccionado = departamento;
    if (!departamento) {
      this.municipiosDaneEntrega = [];
      return;
    }
    this.cargandoDaneEntrega = true;
    this.daneCodesService.getMunicipiosByDepartamento(departamento).subscribe(municipios => {
      this.municipiosDaneEntrega = municipios;
      this.cargandoDaneEntrega = false;
    });
  }

  /**
   * Busca municipios DANE para origen
   */
  buscarMunicipioDaneOrigen(query: string): void {
    if (!query || query.length < 2) {
      if (this.departamentoDaneOrigenSeleccionado) {
        this.onDepartamentoDaneOrigenChange(this.departamentoDaneOrigenSeleccionado);
      } else {
        this.municipiosDaneOrigen = [];
      }
      return;
    }
    this.cargandoDaneOrigen = true;
    this.daneCodesService.searchMunicipios(query, this.departamentoDaneOrigenSeleccionado || undefined).subscribe(resultados => {
      this.municipiosDaneOrigen = resultados;
      this.cargandoDaneOrigen = false;
    });
  }

  /**
   * Busca municipios DANE para entrega
   */
  buscarMunicipioDaneEntrega(query: string): void {
    if (!query || query.length < 2) {
      if (this.departamentoDaneEntregaSeleccionado) {
        this.onDepartamentoDaneEntregaChange(this.departamentoDaneEntregaSeleccionado);
      } else {
        this.municipiosDaneEntrega = [];
      }
      return;
    }
    this.cargandoDaneEntrega = true;
    this.daneCodesService.searchMunicipios(query, this.departamentoDaneEntregaSeleccionado || undefined).subscribe(resultados => {
      this.municipiosDaneEntrega = resultados;
      this.cargandoDaneEntrega = false;
    });
  }

  /**
   * Selecciona un municipio DANE para origen
   */
  seleccionarMunicipioDaneOrigen(municipio: MunicipioDane): void {
    // Evitar duplicados
    if (!this.ciudadesDaneOrigenSeleccionadas.find(m => m.codigo === municipio.codigo)) {
      this.ciudadesDaneOrigenSeleccionadas.push(municipio);
      this.daneCodesService.addMunicipioFrecuente(municipio);
      // Actualizar el formulario
      const ciudadesValue = this.ciudadesDaneOrigenSeleccionadas.map(m => ({ value: m.nombre, label: m.nombre }));
      this.ciudades.patchValue({ ciudadesOrigen: ciudadesValue });
    }
  }

  /**
   * Selecciona un municipio DANE para entrega
   */
  seleccionarMunicipioDaneEntrega(municipio: MunicipioDane): void {
    // Evitar duplicados
    if (!this.ciudadesDaneEntregaSeleccionadas.find(m => m.codigo === municipio.codigo)) {
      this.ciudadesDaneEntregaSeleccionadas.push(municipio);
      this.daneCodesService.addMunicipioFrecuente(municipio);
      // Actualizar el formulario
      const ciudadesValue = this.ciudadesDaneEntregaSeleccionadas.map(m => ({ value: m.nombre, label: m.nombre }));
      this.ciudades.patchValue({ ciudadesEntrega: ciudadesValue });
    }
  }

  /**
   * Elimina un municipio DANE de origen
   */
  eliminarMunicipioDaneOrigen(municipio: MunicipioDane): void {
    this.ciudadesDaneOrigenSeleccionadas = this.ciudadesDaneOrigenSeleccionadas.filter(m => m.codigo !== municipio.codigo);
    const ciudadesValue = this.ciudadesDaneOrigenSeleccionadas.map(m => ({ value: m.nombre, label: m.nombre }));
    this.ciudades.patchValue({ ciudadesOrigen: ciudadesValue });
  }

  /**
   * Elimina un municipio DANE de entrega
   */
  eliminarMunicipioDaneEntrega(municipio: MunicipioDane): void {
    this.ciudadesDaneEntregaSeleccionadas = this.ciudadesDaneEntregaSeleccionadas.filter(m => m.codigo !== municipio.codigo);
    const ciudadesValue = this.ciudadesDaneEntregaSeleccionadas.map(m => ({ value: m.nombre, label: m.nombre }));
    this.ciudades.patchValue({ ciudadesEntrega: ciudadesValue });
  }

  /**
   * Maneja el cambio de cobertura nacional para origen
   */
  onCoberturaNacionalOrigenChange(): void {
    if (this.coberturaNacionalOrigen) {
      // Limpiar ciudades seleccionadas cuando se activa cobertura nacional
      this.ciudadesDaneOrigenSeleccionadas = [];
      this.ciudades.patchValue({ ciudadesOrigen: [] });
    }
  }

  /**
   * Maneja el cambio de cobertura nacional para entrega
   */
  onCoberturaNacionalEntregaChange(): void {
    if (this.coberturaNacionalEntrega) {
      // Limpiar ciudades seleccionadas cuando se activa cobertura nacional
      this.ciudadesDaneEntregaSeleccionadas = [];
      this.ciudades.patchValue({ ciudadesEntrega: [] });
    }
  }

  ngOnDestroy() {
    // Una foto que se esté leyendo ya no es de esta pantalla: su resultado se descarta.
    this.generacionFicha++;
    this.subs.unsubscribe();
  }
}
