import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { FormGroup, FormBuilder, FormControl, Validators, FormArray } from '@angular/forms';
import Swal from 'sweetalert2'
import { MaestroService } from '../../../../shared/services/maestros/maestro.service';
import { InfoPaises } from '../../../../../Mock/pais-estado-ciudad'
import { InfoIndicativos } from '../../../../../Mock/indicativosPais'
import { finalize, take } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { AlmacenServidorService } from '../../../../shared/services/almacen-servidor.service';
import { DataStoreService } from '../../../../shared/services/dataStoreService';
import { DaneCodesService } from '../../../../shared/services/dane-codes.service';
import { CompaniesService } from '../../../../services/companies.service';
import { MunicipioDane } from '../../../../shared/data/colombia-dane-codes';
import { TranslateService } from '@ngx-translate/core';
@Component({
  selector: 'app-crear-empresa',
  templateUrl: './crear-empresa.component.html',
  styleUrls: ['./crear-empresa.component.scss']
})

export class CrearEmpresaComponent implements OnInit {
  @ViewChild('paisSede') paisSede: ElementRef
  @ViewChild('nombreSede') nombreSede: ElementRef

  @ViewChild('direccionSede') direccionSede: ElementRef
  @ViewChild('dptoSede') dptoSede: ElementRef
  @ViewChild('ciudadSede') ciudadSede: ElementRef
  @ViewChild('rotuloDireccionSede') rotuloDireccionSede: ElementRef
  @ViewChild('comoLlegarSede') comoLlegarSede: ElementRef
  @ViewChild('codigoPostalSede') codigoPostalSede: ElementRef

  @ViewChild('nomCompletoContacto') nomCompletoContacto: ElementRef
  @ViewChild('indicativoTelContacto') indicativoTelContacto: ElementRef
  @ViewChild('telContacto') telContacto: ElementRef
  @ViewChild('indicativoFijoContacto') indicativoFijoContacto: ElementRef
  @ViewChild('fijoContacto') fijoContacto: ElementRef
  @ViewChild('extensionFijoContacto') extensionFijoContacto: ElementRef
  @ViewChild('telefonoLogisticaContacto') telefonoLogisticaContacto: ElementRef
  @ViewChild('emailContacto') emailContacto: ElementRef
  @ViewChild('cargoContacto') cargoContacto: ElementRef
  @ViewChild('linkGoogleMapsSede') linkGoogleMapsSede: ElementRef
  @ViewChild('barrio') barrio: ElementRef

  public f: FormGroup
  paises: string[];
  departamentos: any;
  ciudades: string[];
  paises1: string[];

  // Propiedades para DANE codes
  departamentosDane: string[] = [];
  municipiosDane: MunicipioDane[] = [];
  municipiosFiltradosDane: MunicipioDane[] = [];
  searchQueryCiudad: string = '';
  cargandoCiudades: boolean = false;

  horarioPV: FormArray<any>;
  marketPlaces: FormArray<any>;
  redesSociales: FormArray<any>;
  canalesComunicacion: FormArray<any>;
  ciudadesOrigen = [
    {
      "value": "Medellín",
      "label": "Medellín"
    },
    {
      "value": "Bello",
      "label": "Bello"
    },
    {
      "value": "Itagüí",
      "label": "Itagüí"
    },
    {
      "value": "Envigado",
      "label": "Envigado"
    },
    {
      "value": "Sabaneta",
      "label": "Sabaneta"
    },
    {
      "value": "La Estrella",
      "label": "La Estrella"
    },
    {
      "value": "Caldas",
      "label": "Caldas"
    },
    {
      "value": "Copacabana",
      "label": "Copacabana"
    },
    {
      "value": "Girardota",
      "label": "Girardota"
    },
    {
      "value": "Barbosa",
      "label": "Barbosa"
    },
    {
      "value": "Guarne",
      "label": "Guarne"
    }
  ]

  ciudadesEntrega = [
    {
      "value": "Medellín",
      "label": "Medellín"
    },
    {
      "value": "Bello",
      "label": "Bello"
    },
    {
      "value": "Itagüí",
      "label": "Itagüí"
    },
    {
      "value": "Envigado",
      "label": "Envigado"
    },
    {
      "value": "Sabaneta",
      "label": "Sabaneta"
    },
    {
      "value": "La Estrella",
      "label": "La Estrella"
    },
    {
      "value": "Caldas",
      "label": "Caldas"
    },
    {
      "value": "Copacabana",
      "label": "Copacabana"
    },
    {
      "value": "Girardota",
      "label": "Girardota"
    },
    {
      "value": "Barbosa",
      "label": "Barbosa"
    },
    {
      "value": "Rionegro",
      "label": "Rionegro"
    },
    {
      "value": "Marinilla",
      "label": "Marinilla"
    },
    {
      "value": "La Ceja",
      "label": "La Ceja"
    },
    {
      "value": "Guarne",
      "label": "Guarne"
    },
    {
      "value": "Santuario",
      "label": "Santuario"
    },
    {
      "value": "Guarne",
      "label": "Guarne"
    },
    {
      "value": "El Retiro",
      "label": "El Retiro"
    },
    {
      "value": "Resto de Antioquia",
      "label": "Resto de Antioquia"
    },
    {
      "value": "Resto del País",
      "label": "Resto del País"
    },

  ]

  ciudadess: any;

  indicativos: { nombre: string; name: string; nom: string; iso2: string; iso3: string; phone_code: string; }[];
  indicativosLocales: any[];
  edit: any;
  mostrarCrear: boolean;

  /**
   * docId de la empresa que se está editando, tomado de la RUTA
   * (`empresas/editar/:id`). En blanco cuando se está creando.
   */
  empresaId: string | null = null;
  cargandoEmpresa = false;
  errorCarga = '';
  guardando = false;
  sedess: { nombreSede: string; direccionSede: string; paisSede: string; dptoSede: string; ciudadSede: string; codigoPostalSede: string; rotuloDireccionSede: string; comoLlegarSede: string; linkGoogleMaps: string; barrio: string }[] = [];
  contactos: { nomCompletoContacto: any; indicativoTelContacto: any; telContacto: any; indicativoFijoContacto: any; fijoContacto: any; extensionFijoContacto: any; telefonoLogisticaContacto: any; emailContacto: any; cargoContacto: any }[] = [];
  ciudadesss: any;
  frmPersonificaTuMarca: FormGroup
  archivos: any[];
  uploadedFiles: { name: string; url: string }[] = [];
  brandDocuments: { id: string; name: string; status: string; message: string }[] = [];
  brandDocumentsBusy = false;
  brandDocumentsError = '';

  loadBrandDocuments(): void {
    if (!this.empresaId || this.brandDocumentsBusy) return;
    this.brandDocumentsBusy = true;
    this.brandDocumentsError = '';
    this.companiesService.getBrandDocumentStatus(this.empresaId).subscribe({
      next: documents => { this.brandDocuments = documents; this.brandDocumentsBusy = false; },
      error: () => {
        this.brandDocumentsBusy = false;
        this.brandDocumentsError = this.translate.instant('empresas.crearEmpresa.noSePudoConsultarMarca');
      }
    });
  }

  indexBrandDocument(id: string): void {
    if (!this.empresaId || this.brandDocumentsBusy) return;
    this.brandDocumentsBusy = true;
    this.brandDocumentsError = '';
    this.companiesService.indexBrandDocument(this.empresaId, id).subscribe({
      next: () => { this.brandDocumentsBusy = false; this.loadBrandDocuments(); },
      error: () => {
        this.brandDocumentsBusy = false;
        this.brandDocumentsError = this.translate.instant('empresas.crearEmpresa.noSePudoPrepararArchivo');
      }
    });
  }
  // Objetos para seguir el progreso y almacenar URLs por tipo
  uploadProgress: { [key: string]: number } = {};
  downloadURLs: { [key: string]: string } = {};


  handleFilesUploaded(files: { name: string; url: string }[]): void {
    this.uploadedFiles = Array.from(new Map([...(this.uploadedFiles || []), ...files]
      .map(file => [file.url, file])).values());
  }


  constructor(
    private fb: FormBuilder,
    private storage: AlmacenServidorService,
    private service: MaestroService,
    private inforPaises: InfoPaises,
    private infoIndicativo: InfoIndicativos,
    private router: Router,
    private route: ActivatedRoute,
    private companiesService: CompaniesService,
    private dataStoreService: DataStoreService,
    private daneCodesService: DaneCodesService,
    private translate: TranslateService
  ) {

    this.f = fb.group({
      nombre: ['', Validators.required],
      nomComercial: ['', Validators.required],
      nit: ['', Validators.required],
      digitoVerificacion: ['', Validators.required],
      indicativoFijoLocal: ['Código Area', Validators.required],
      fijo: ['', Validators.required],
      extensionFijo: ['', Validators.required],

      indicativoCel: ['Código País', Validators.required],
      cel: ['', Validators.required],
      emailFactuElec: ['', Validators.required],
      // Ticket 1235: tamaño del rótulo de despacho ('completo' 10×10 cm | 'compacto' 5×5 cm).
      formatoRotulo: ['completo'],
      //campos Auxiliares

      nomCompletoContacto: [''],
      indicativoTelContacto: [''],
      telContacto: [''],
      indicativoFijoContacto: [''],
      fijoContacto: [''],
      extensionFijoContacto: [''],
      telefonoLogisticaContacto: [''],
      emailContacto: [''],
      cargoContacto: [''],

      nombreSede: [''],
      direccionSede: [''],
      paisSede: [''],
      dptoSede: [''],
      ciudadSede: [''],
      codigoPostalSede: [''],
      rotuloDireccionSede: [''],
      comoLlegarSede: [''],

      //termina campos Auxiliares

      emailContactoGeneral: ['', Validators.required],
      emailNotificacionesSistema: ['', Validators.required],
      direccion: ['', Validators.required],
      barrio: ['', Validators.required],
      pais: ['País', Validators.required],
      departamento: ['Departamento', Validators.required],
      ciudad: ['Ciudad', Validators.required],
      codPostal: ['', Validators.required],
      terminosYCondiciones: [false, Validators.required],
      tratamientoDeDatosPersonales: [false, Validators.required],
      logo: ['', Validators.required],
      apeturaSac: [[], Validators.required],
      cierreSac: [[], Validators.required],
      horarioPV: fb.array([]),
      aperturaPagweb: [[], Validators.required],
      cierrePagweb: [[], Validators.required],
      ciudadess: [[], Validators.required],
      contactos: [[], Validators.required],
      sedes: [[], Validators.required],
      marketPlace: fb.array([this.crearMP()]),
      redesSociales: fb.array([this.crearRS()]),
      canalesComunicacion: fb.array([this.crearCC()]),
      banner: [null],
      imageEmail: this.fb.group({
        encabezado: [null],
        piepagina: [null]
      }),
      //KAI
      personalidadMarca: [{}],
      canalInscripcion: ['Consultiva', Validators.required],
      planPago: ["Mensual", Validators.required],
      nombrePlan: ["Freemium", Validators.required],
      timeRestToExpirePlan: [0, Validators.required],
    });

    this.ciudadess = this.fb.group({
      ciudadesOrigen: [[], [Validators.required]],
      ciudadesEntrega: [[], Validators.required]
    });

    this.frmPersonificaTuMarca = this.fb.group({
      marcaProyeccion: ['', Validators.required],
      marcaHabla: ['', Validators.required],
      colaboradoresHablan: ['', Validators.required],
      tonoMarca: ['', Validators.required],
      frasesKai: ['', Validators.required],
      manejoQuejas: ['', Validators.required],
      terminosEvitar: ['', Validators.required]
    });

  }

  crearMP(): FormGroup {
    return this.fb.group({
      logoMP: ['', [Validators.required]],
      nombreMP: ['', [Validators.required]],
      linkMP: ['', [Validators.required]],
      activoMp: [false, [Validators.required]],
    });
  }
  crearCC() {
    return this.fb.group({
      logoCC: ['', [Validators.required]],
      nombreCC: ['', [Validators.required]],
      linkCC: ['', [Validators.required]],
      activoCc: [false, [Validators.required]],
    });
  }
  crearRS() {
    return this.fb.group({
      logoRS: ['', [Validators.required]],
      nombreRS: ['', [Validators.required]],
      linkRS: ['', [Validators.required]],
      activoRs: [false, [Validators.required]],
    });
  }
  horariosPV() {
    return this.fb.group({
      nombrePV: [this.sedess[this.sedess.length - 1].nombreSede, [Validators.required]],
      aperturaPv: ['', [Validators.required]],
      cierrePv: ['', [Validators.required]],
    });
  }
  addRow() {
    const sede = {
      nombreSede: this.nombreSede.nativeElement.value,
      direccionSede: this.direccionSede.nativeElement.value,
      paisSede: this.paisSede.nativeElement.value,
      dptoSede: this.dptoSede.nativeElement.value,
      ciudadSede: this.ciudadSede.nativeElement.value,
      codigoPostalSede: this.codigoPostalSede.nativeElement.value,
      rotuloDireccionSede: this.rotuloDireccionSede.nativeElement.value,
      comoLlegarSede: this.comoLlegarSede.nativeElement.value,
      linkGoogleMaps: this.linkGoogleMapsSede.nativeElement.value,
      barrio: this.barrio.nativeElement.value


    }
    this.sedess.push(sede)
    this.horarioPV = this.f.get('horarioPV') as FormArray;
    this.horarioPV.push(this.horariosPV());


  }

  onFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files) {
      const archivosSeleciconados = Array.from(input.files).map((archivo) => {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const archivoBase64 = reader.result as string;
            resolve({
              name: archivo.name,
              base64: archivoBase64
            });
          };
          reader.onerror = reject;
          reader.readAsDataURL(archivo);
        });
      });

      Promise.all(archivosSeleciconados).then((archivos) => {
        this.archivos = archivos;
      }).catch((error) => {
        console.error('Error al obtener los archivos en base64:', error);
      });
    }
  }




  get sedes(): FormArray {
    return this.f.get('sedes') as FormArray;
  }

  addRowContact() {
    if (!Array.isArray(this.contactos)) {
      this.contactos = [];
    }
    const contacto = {
      nomCompletoContacto: this.nomCompletoContacto.nativeElement.value,
      indicativoTelContacto: this.indicativoTelContacto.nativeElement.value,
      telContacto: this.telContacto.nativeElement.value,
      indicativoFijoContacto: this.indicativoFijoContacto.nativeElement.value,
      fijoContacto: this.fijoContacto.nativeElement.value,
      extensionFijoContacto: this.extensionFijoContacto.nativeElement.value,
      telefonoLogisticaContacto: this.telefonoLogisticaContacto.nativeElement.value,
      emailContacto: this.emailContacto.nativeElement.value,
      cargoContacto: this.cargoContacto.nativeElement.value

    }
    this.contactos.push(contacto)

  };

  addRowMP() {
    this.marketPlaces = this.f.get('marketPlace') as FormArray;
    this.marketPlaces.push(this.crearMP());


  }
  addRowRS() {
    this.redesSociales = this.f.get('redesSociales') as FormArray;
    this.redesSociales.push(this.crearRS());

  }
  addRowCC() {
    this.canalesComunicacion = this.f.get('canalesComunicacion') as FormArray;
    this.canalesComunicacion.push(this.crearCC());


  }
  redirectToPostalCode() {
    window.open('https://visor.codigopostal.gov.co/472/visor', '_blank');
  }
  deleteItemContact(i) {
    this.contactos.splice(i, 1);
  }
  deleteItem(i) {
    this.sedess.splice(i, 1);
    this.horarioPV.removeAt(i)

  }
  lessRowMP(i) {
    this.marketPlaces.removeAt(i);
  }
  lessRowRS(i) {
    this.redesSociales.removeAt(i);
  }
  lessRowCC(i) {
    this.canalesComunicacion.removeAt(i);
  }

  /**
   * El modo lo dice la RUTA: `empresas/editar/:id` edita, `empresas/crearEmpresa`
   * crea. Antes viajaba en IndexedDB (`infoFormsCompany`) y eso costaba caro:
   * no se podía compartir ni recargar el enlace de una edición, "Crear" tenía
   * que borrar el borrador anterior para no abrir con datos ajenos, y si el
   * almacén del navegador fallaba el botón quedaba mudo sin decir nada.
   */
  ngAfterContentInit() {
    this.empresaId = this.route.snapshot.paramMap.get('id');
    this.mostrarCrear = !this.empresaId;

    if (!this.empresaId) return;

    // Editando: la empresa se pide COMPLETA al backend. La fila de la tabla es
    // una proyección de ~15 campos, y el formulario también persiste `sedes`,
    // `contactos`, `horarioPV` y `canalesComunicacion`: abrirlo con la fila los
    // borraba al guardar.
    this.cargandoEmpresa = true;
    this.companiesService.getCompanyById(this.empresaId).subscribe({
      next: (empresa) => {
        this.cargandoEmpresa = false;
        this.volcarEmpresaEnFormulario(empresa);
      },
      error: () => {
        this.cargandoEmpresa = false;
        this.errorCarga = this.translate.instant('empresas.crearEmpresa.noSePudieronCargarDatosEmpresa');
      },
    });
  }

  /** Vuelca la empresa recibida del backend en el formulario. */
  private volcarEmpresaEnFormulario(data: any): void {
    this.edit = data;
    if (this.edit != null) {

        this.contactos = Array.isArray(this.edit.contactos) ? this.edit.contactos : []
        this.sedess = Array.isArray(this.edit.sedes) ? this.edit.sedes : []
        this.horarioPV = this.edit.horarioPV
        this.f.value.canalesComunicacion = this.edit.canalesComunicacion
        this.edit.horarioPV?.map(x => {
          this.horarioPV = this.f.get('horarioPV') as FormArray;
          this.horarioPV.push(this.horariosPV());
        })
        this.edit.canalesComunicacion?.map(x => {
          this.addRowCC()
        })
        this.edit.marketPlace?.map(x => {
          this.addRowMP()
        })
        this.edit.redesSociales?.map(x => {
          this.addRowRS()
        })
        this.f.patchValue(this.edit)
        this.f.controls['cel'].setValue(this.edit?.celular)
        this.f.controls['emailContactoGeneral'].setValue(this.edit?.correo)
        this.frmPersonificaTuMarca.patchValue(this.edit?.personalidadMarca);
        this.uploadedFiles = this.edit.personalidadMarca?.archivos;
        this.ciudadess.patchValue(this.edit?.ciudadess)
        // this.ciudadesss.patchValue(this.edit.ciudadess.ciudadesOrigen)

        this.identificarDepto()

        this.identificarCiu()
    }
  }


  handleFileDeleted(fileUrl: string): void {
    this.uploadedFiles = this.uploadedFiles.filter(file => file.url !== fileUrl);
  }

  removeFile(file: any): void {
    if (confirm(`¿Estás seguro de que deseas eliminar el archivo "${file.name}"?`)) {
      this.uploadedFiles = this.uploadedFiles.filter(f => f.url !== file.url);
    }
  }
  ngOnInit(): void {
    this.indicativos = this.infoIndicativo.datos
    this.indicativosLocales = this.infoIndicativo.indicativosLocales
    this.paises = this.inforPaises.paises.map(x => {
      return x.Pais
    })
    this.paises1 = this.paises

    // Cargar departamentos DANE para Colombia
    this.daneCodesService.getDepartamentos().subscribe(deptos => {
      this.departamentosDane = deptos;
    });

    // Cargar municipios principales como sugerencias iniciales
    this.daneCodesService.getMunicipiosPrincipales().subscribe(principales => {
      this.municipiosFiltradosDane = principales;
    });
  }

  // ========== MÉTODOS DANE CODES ==========

  /**
   * Cambia departamento y carga sus municipios usando DANE codes
   */
  onDepartamentoDaneChange(departamento: string): void {
    if (!departamento) {
      this.municipiosFiltradosDane = [];
      return;
    }
    this.cargandoCiudades = true;
    this.daneCodesService.getMunicipiosByDepartamento(departamento).subscribe(municipios => {
      this.municipiosFiltradosDane = municipios;
      this.cargandoCiudades = false;
    });
  }

  /**
   * Busca municipios por texto (nombre o código DANE)
   */
  buscarMunicipioDane(query: string): void {
    if (!query || query.length < 2) {
      this.municipiosFiltradosDane = [];
      return;
    }
    this.cargandoCiudades = true;
    this.daneCodesService.searchMunicipios(query).subscribe(resultados => {
      this.municipiosFiltradosDane = resultados;
      this.cargandoCiudades = false;
    });
  }

  /**
   * Selecciona un municipio DANE y actualiza el formulario
   */
  seleccionarMunicipioDane(municipio: MunicipioDane): void {
    this.f.patchValue({
      departamento: municipio.departamento,
      ciudad: municipio.nombre
    });
    // También actualizar las ciudades de origen/entrega si es necesario
    this.ciudadesOrigen = this.municipiosFiltradosDane.map(m => ({
      value: m.nombre,
      label: `${m.nombre} - ${m.departamento}`
    }));
    this.ciudadesEntrega = [...this.ciudadesOrigen];
    // Agregar el municipio a frecuentes
    this.daneCodesService.addMunicipioFrecuente(municipio);
  }

  /**
   * Formatea un municipio para mostrar en select
   */
  formatMunicipioDane(municipio: MunicipioDane): string {
    return this.daneCodesService.formatMunicipioLabel(municipio);
  }
  /**
   * CREAR una empresa. Va contra `POST /companies/create`, que rechaza un NIT
   * repetido con un 400 claro.
   *
   * Antes llamaba a `editCompany`, que solo crea cuando el NIT está libre: si el
   * NIT ya existía, "Guardar" **sobreescribía en silencio la empresa de ese NIT**
   * en vez de avisar que estaba repetido.
   */
  guardar() {
    if (this.guardando) return;
    if (!this.prepareBrandProfile()) return;

    this.f.controls['ciudadess'].setValue(this.ciudadess.value)
    this.f.controls['contactos'].setValue(this.contactos)
    this.f.controls['sedes'].setValue(this.sedess)

    this.guardando = true;
    this.service.createCompany(this.f.value).subscribe({
      next: () => {
        this.guardando = false;
        Swal.fire({
          title: this.translate.instant('empresas.crearEmpresa.guardado'),
          text: this.translate.instant('empresas.crearEmpresa.guardadoConExito'),
          icon: 'success',
          confirmButtonText: this.translate.instant('empresas.crearEmpresa.ok')
        }).then(() => {
          // Volver al listado
          this.volverAlListado();
        });
      },
      error: (err) => {
        this.guardando = false;
        Swal.fire({
          title: this.translate.instant('empresas.crearEmpresa.noSePudoGuardar'),
          text: err?.error?.error || this.translate.instant('empresas.crearEmpresa.noSePudoCrearLa'),
          icon: 'error',
          confirmButtonText: this.translate.instant('empresas.crearEmpresa.ok')
        });
      },
    });
  }
  editar() {
    if (!this.prepareBrandProfile()) return;

    this.f.controls['ciudadess'].setValue(this.ciudadess.value)
    this.f.controls['contactos'].setValue(this.contactos)
    this.f.controls['sedes'].setValue(this.sedess)

    // Se guarda por docId. El endpoint viejo identificaba la empresa por el NIT
    // del cuerpo: si no calzaba con ninguna, creaba una empresa NUEVA en vez de
    // editar la que estaba en pantalla.
    if (!this.empresaId) {
      Swal.fire({
        title: this.translate.instant('empresas.crearEmpresa.noSePudoEditar'),
        text: this.translate.instant('empresas.crearEmpresa.noSeSabeQueEmpresa'),
        icon: 'error',
        confirmButtonText: this.translate.instant('empresas.crearEmpresa.ok')
      });
      return;
    }

    if (this.guardando) return;
    this.guardando = true;

    this.companiesService.updateCompanyById(this.empresaId, this.f.value).subscribe({
      next: () => {
        this.guardando = false;
        this.sincronizarFormatoRotuloEnSesion();
        Swal.fire({
          title: this.translate.instant('empresas.crearEmpresa.editado'),
          text: this.translate.instant('empresas.crearEmpresa.editadoConExito'),
          icon: 'success',
          confirmButtonText: this.translate.instant('empresas.crearEmpresa.ok')
        }).then(() => {
          // Volver al listado
          this.volverAlListado();
        });
      },
      error: (err) => {
        this.guardando = false;
        Swal.fire({
          title: this.translate.instant('empresas.crearEmpresa.noSePudoEditar'),
          text: err?.error?.error || this.translate.instant('empresas.crearEmpresa.noSePudieronGuardarLos'),
          icon: 'error',
          confirmButtonText: this.translate.instant('empresas.crearEmpresa.ok')
        });
      },
    });
  }

  /**
   * Ticket 1235: Despachos lee el formato del rótulo de `currentCompany`, que solo se
   * carga al iniciar sesión. Si la empresa editada es la de la sesión, se actualiza ahí
   * para que el cambio aplique sin volver a entrar.
   */
  private sincronizarFormatoRotuloEnSesion(): void {
    try {
      const actual = JSON.parse(localStorage.getItem('currentCompany') || '{}') || {};
      const editada = this.f.value || {};
      const esLaMisma = (actual.nit && actual.nit === editada.nit)
        || (actual.nomComercial && actual.nomComercial === editada.nomComercial);
      if (!esLaMisma) return;
      actual.formatoRotulo = editada.formatoRotulo || 'completo';
      localStorage.setItem('currentCompany', JSON.stringify(actual));
    } catch { /* noop: el cambio igual aplica al volver a iniciar sesión */ }
  }

  volverAlListado(): void {
    this.router.navigateByUrl('empresas');
  }

  private prepareBrandProfile(): boolean {
    const values = this.frmPersonificaTuMarca.getRawValue();
    const hasProfile = Object.values(values).some(value => typeof value === 'string' && value.trim());
    if (hasProfile && !this.frmPersonificaTuMarca.valid) {
      this.frmPersonificaTuMarca.markAllAsTouched();
      Swal.fire(this.translate.instant('empresas.crearEmpresa.revisaLaPersonalidadDeMarca'), this.translate.instant('empresas.crearEmpresa.completaLosCamposDePersonifica'), 'warning');
      return false;
    }
    this.f.controls['personalidadMarca'].setValue({
      ...(this.edit?.personalidadMarca || {}), ...values, archivos: this.uploadedFiles || []
    });
    return true;
  }

  identificarDepto() {
    this.inforPaises?.paises.map(x => {
      if (x.Pais == this.f.controls.pais.value) {
        this.departamentos = x.Regiones.map(c => {
          return c.departamento
        })
      }
    })

  }
  identificarCiu() {
    this.inforPaises?.paises.map(x => {
      if (x.Pais == this.f.controls.pais.value) {
        x.Regiones.map(y => {
          if (y.departamento == this.f.controls.departamento.value) {
            this.ciudades = y.ciudades.map(c => {
              return c
            })
            this.ciudadesOrigen = this.ciudades.map(city => ({
              value: city, label: city
            }))

          }
        })

      }
    })
  }
  identificarDepto1() {
    this.inforPaises.paises.map(x => {
      if (x.Pais == this.paisSede.nativeElement.value) {
        this.departamentos = x.Regiones.map(c => {
          return c.departamento
        })
      }
    })

  }
  identificarCiu1() {
    this.inforPaises.paises.map(x => {
      if (x.Pais == this.paisSede.nativeElement.value) {
        x.Regiones.map(y => {
          if (y.departamento == this.dptoSede.nativeElement.value) {
            this.ciudades = y.ciudades.map(c => {
              return c
            })
          }
        })

      }
    })
  }


  /**
   * Maneja la selección de archivos y sube la imagen a Firebase Storage.
   * Se genera la ruta en función del tipo de imagen:
   * - Para logo: /Empresa/{nombreEmpresa}/Imagenes/Logo/
   * - Para banners: /Empresa/{nombreEmpresa}/Imagenes/Banner/
   * - Para email (encabezado o pie): /Empresa/{nombreEmpresa}/Imagenes/Email/
   */
  onFileSelected(event: Event, type: string): void {
    Swal.fire({
      title: this.translate.instant('empresas.crearEmpresa.subirImagen'),
      text: this.translate.instant('empresas.crearEmpresa.estasSeguroDeQueDeseas'),
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: this.translate.instant('empresas.crearEmpresa.siSubirImagen'),
      cancelButtonText: this.translate.instant('empresas.crearEmpresa.noCancelar'),
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
    }).then((result) => {
      if (result.isConfirmed) {

        const input = event.target as HTMLInputElement;
        if (input.files && input.files[0]) {
          const file = input.files[0];
          // Se obtiene el nombre de la empresa del formulario
          const nombreEmpresa: string = this.f.get('nomComercial')?.value;
          if (!nombreEmpresa) {
            console.error('El nombre de la empresa es requerido para definir la ruta de la imagen.');
            return;
          }

          let folderPath = '';
          // Para los campos de imagen de email se utiliza la misma carpeta
          if (type === 'logo') {
            folderPath = `Empresas/${nombreEmpresa}/Imagenes/Logo/`;
          } else if (type === 'banner') {
            folderPath = `Empresas/${nombreEmpresa}/Imagenes/Banner/`;
          } else if (type === 'imageEmail.encabezado' || type === 'imageEmail.piepagina') {
            folderPath = `Empresas/${nombreEmpresa}/Imagenes/Email/`;
          } else {
            folderPath = `Empresas/${nombreEmpresa}/Imagenes/Otros/`;
          }

          const filePath = `${folderPath}${new Date().getTime()}_${file.name}`;
          const task = this.storage.upload(filePath, file);
          // Abrir modal con progress bar usando SweetAlert2
          Swal.fire({
            title: this.translate.instant('empresas.crearEmpresa.subiendoImagen'),
            html: `<div class="progress" style="height: 25px;">
                 <div id="upload-progress" class="progress-bar progress-bar-striped progress-bar-animated" role="progressbar"
                   style="width: 0%;" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100">0%</div>
               </div>`,
            allowOutsideClick: false,
            showConfirmButton: false,
            willOpen: () => {
              Swal.showLoading();
            }
          });


          // Seguimiento del porcentaje de subida
          task.percentageChanges().subscribe(percent => {
            if (percent !== undefined) {
              const percentRounded = Math.round(percent);
              this.uploadProgress[type] = percentRounded;
              const progressBar = document.getElementById('upload-progress');
              if (progressBar) {
                progressBar.style.width = percentRounded + '%';
                progressBar.setAttribute('aria-valuenow', percentRounded.toString());
                progressBar.innerHTML = percentRounded + '%';
              }
            }
          });

          // Al finalizar la subida, se obtiene la URL y se actualiza el control del formulario
          task.then((guardado) => {
            const url = guardado.url;
            if (url) {
              // Si el control es anidado (contiene punto)
              if (type.includes('.')) {
                const [groupName, controlName] = type.split('.');
                const group = this.f.get(groupName) as FormGroup;
                group.patchValue({ [controlName]: url });
              } else {
                this.f.patchValue({ [type]: url });
              }
              // Cerrar el modal de carga y mostrar mensaje de éxito
              Swal.close();
              Swal.fire({
                icon: 'success',
                title: this.translate.instant('comun.exito'),
                text: this.translate.instant('empresas.crearEmpresa.imagenSubidaCorrectamente')
              });
            }
          }, (error: any) => {
            Swal.close();
            Swal.fire({
              icon: 'error',
              title: this.translate.instant('comun.error'),
              text: this.storage.mensajeDe(error)
            });
          });
        }
      }
    });
  }
}
