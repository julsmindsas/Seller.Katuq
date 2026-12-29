import { Component, EventEmitter, Input, OnChanges, OnInit, Optional, Output, SimpleChanges } from "@angular/core";
import { FormGroup, FormBuilder, Validators } from "@angular/forms";
import { NgbActiveModal, NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { map } from "rxjs/operators";
import { throwError } from "rxjs";
import { MaestroService } from "../../../../shared/services/maestros/maestro.service";
import { CorporateClientsService } from "../services/corporate-clients.service";
import { CrmService } from "../../../crm/services/crm.service";
import { ClientConfigService, ClientTag } from "../services/client-config.service";
import { InfoIndicativos } from "../../../../../Mock/indicativosPais";
import { DireccionEstructuradaComponent } from "../../entrega/direccion-estructurada/direccion-estructurada.component";
import { DaneCodesService } from "../../../../shared/services/dane-codes.service";
import { alMenosUnTelefono, celularSegunIndicativo, LARGO_CELULAR_OTRO_PAIS, PATRON_TELEFONO_FIJO } from "../cliente-telefonos.validator";
import { EntregaCliente, esEntregaCompleta, normalizarEntrega, normalizarEntregas, resumenEntrega } from "../../../../shared/utils/client-delivery";
import { normalizeZonasCobro, zonaCubreCiudad } from "../../../../shared/util/zona-cobro.util";
import Swal from "sweetalert2";
import { ContactoCliente } from "../../modelo/pedido";
import { mayusculaInicial } from '../../../../shared/utils/mayuscula-inicial';
import { TranslateService } from '@ngx-translate/core';
import { CarteraService } from '../../../../shared/services/cartera/cartera.service';
import { TipoRelacion } from '../../../../shared/services/cartera/cartera.models';
import { CompanyFeaturesService } from '../../../../shared/services/company-features.service';
import { claveDocumento, digitoNit } from '../../../../shared/utils/clave-documento';
import { ClientesListaService } from '../services/clientes-lista.service';

/** Resultado que el formulario entrega a quien lo abrió (modal: `close()`, inline: `guardado`). */
export interface ResultadoFormularioCliente {
  cliente: any;
  action: 'created' | 'updated' | 'existing_found' | 'draft';
}

/** Perfil de facturación electrónica (`clients.datosFacturacionElectronica[]`). */
export interface PerfilFacturacion {
  alias: string;
  nombres: string;
  tipoDocumento: string;
  documento: string;
  correo: string;
  direccion?: string;
  ciudad?: string;
  predeterminado?: boolean;
  [extra: string]: any;
}

/** Nota del cliente (`clients.notas[]`). */
export interface NotaCliente {
  fecha: string;
  nota: string;
  usuario?: string;
}

/**
 * Ticket 1166: nombre de usuario de WhatsApp, sin `@`. Ticket 1206 (ALMACEN
 * BOMBAS): muchos comercios guardan aquí el nombre del contacto como aparece en
 * WhatsApp ("María Fernanda Ríos"), así que se aceptan espacios y tildes.
 */
const PATRON_WHATSAPP_USERNAME = /^[\p{L}\p{N}][\p{L}\p{N} ._'-]{1,59}$/u;

@Component({
  selector: "app-crear-cliente-modal",
  templateUrl: "./crear-cliente-modal.component.html",
  styleUrls: ["./crear-cliente-modal.component.scss"],
})
export class CrearClienteModalComponent implements OnInit, OnChanges {
  @Input() clienteData: any;
  @Input() isEdit: boolean = false;
  @Input() documentoPrellenado: string = "";
  /**
   * Datos iniciales al CREAR (en edición se usa `clienteData`). Pensado para
   * promover un lead del CRM a cliente: se precarga lo que ya se sabe y el
   * usuario solo completa lo que falte (D-111). Acepta la forma cliente.
   */
  @Input() prefill: any = null;
  /**
   * `false` → el modal NO guarda: valida y devuelve el valor con
   * `action: 'draft'`, y el caller decide. Lo usa la cotización de un lead
   * (D-111): su cliente es una COPIA embebida que aún no existe en `clients`,
   * así que editarla no debe crear ni actualizar nada.
   */
  @Input() persist: boolean = true;
  /** Optional caller guard: do not save into a different commerce after a session change. */
  @Input() canPersist: () => boolean = () => true;
  /**
   * Destino de persistencia. 'client' (default) usa la colección de clientes
   * habituales; 'corporate' persiste vía CRM (corporate_clients + crm_pipeline,
   * spec 011). El formulario es idéntico en ambos casos (D-110).
   */
  @Input() target: 'client' | 'corporate' = 'client';
  /** Encabezado del modal. Por defecto habla de "Cliente". */
  @Input() title: string = "";
  /** Textos opcionales del correo; conserva el mismo campo persistido en Clientes. */
  @Input() emailLabel: string = "ventas.crearClienteModal.correoElectronico";
  @Input() emailHint: string = "";
  /**
   * Catálogo de etiquetas a mostrar. Si el caller no lo pasa, se cargan las de
   * clientes. Corporativos tiene catálogo PROPIO y lo inyecta por aquí, para no
   * mezclar los dos catálogos (spec 011).
   */
  @Input() tagsCatalog: ClientTag[] | null = null;
  /**
   * D-406: el mismo formulario sirve dentro de un modal (`NgbModal.open`, como
   * hasta ahora) o incrustado en una pantalla (`<app-crear-cliente-modal
   * modo="inline">`). En inline no hay `NgbActiveModal`: el resultado sale por
   * `guardado` y "cancelar" por `cancelado`.
   */
  @Input() modo: 'modal' | 'inline' = 'modal';
  @Output() guardado = new EventEmitter<ResultadoFormularioCliente>();
  @Output() cancelado = new EventEmitter<void>();

  formulario: FormGroup;
  indicativos: any[] = [];
  /** "Cliente" | "Corporativo" — solo afecta textos, no los campos. */
  get entityLabel(): string {
    return this.target === 'corporate' ? 'Corporativo' : 'Cliente';
  }
  clientTypes: { label: string; value: string }[] = [];
  clientTagsCatalog: ClientTag[] = [];
  etiquetasSeleccionadas: string[] = [];
  tipoDocSeleccionado: string = 'CC';

  // ── Pestañas (D-406) ────────────────────────────────────────────────
  /** Índice de la pestaña activa: 0 Contacto, 1 Contactos, 2 Entrega, 3 Facturación, 4 Notas. */
  pestana = 0;

  /**
   * D-890: abre una pestaña del formulario desde fuera (la ficha del cliente de la pantalla «Nuevo cliente»
   * tiene Notas, Facturación y Entrega solo para consultar). Con `permiteExtras` el orden es
   * Datos del cliente (0), Contactos (1), Entrega (2), Facturación (3), Notas (4).
   */
  abrirPestana(nombre: 'entrega' | 'facturacion' | 'notas'): boolean {
    if (!this.permiteExtras) return false;
    this.pestana = ({ entrega: 2, facturacion: 3, notas: 4 } as Record<string, number>)[nombre];
    return true;
  }
  /** Las pestañas extra solo aplican a clientes habituales que se guardan (corporativos van por CRM; el borrador no persiste). */
  get permiteExtras(): boolean {
    return this.target === 'client' && this.persist;
  }
  /** Compatibilidad con la plantilla anterior (ticket 1046). */
  get permiteDireccion(): boolean {
    return this.permiteExtras;
  }

  // ── Entrega (varias direcciones) ────────────────────────────────────
  entregas: EntregaCliente[] = [];
  /** Dirección que se está escribiendo o editando. Null = ninguna abierta. */
  entregaEditando: EntregaCliente | null = null;
  /** Índice en `entregas` si se edita una existente; -1 si es nueva. */
  entregaIndex = -1;
  /** Zonas de cobro de la empresa, cargadas la primera vez que se abre Entrega. */
  private zonasCobro: any[] | null = null;
  zonasParaCiudad: any[] = [];

  // ── Facturación (varios perfiles) ───────────────────────────────────
  perfiles: PerfilFacturacion[] = [];
  perfilEditando: PerfilFacturacion | null = null;
  perfilIndex = -1;

  // ── Contactos (varias personas, ticket 1327) ────────────────────────
  contactos: ContactoCliente[] = [];
  contactoEditando: ContactoCliente | null = null;
  contactoIndex = -1;

  // ── Notas ───────────────────────────────────────────────────────────
  notas: NotaCliente[] = [];
  notaNueva = '';

  /**
   * Qué arreglos tocó el usuario. `clients/edit` hace un merge superficial, así
   * que al editar solo se envía el arreglo que cambió: si la pantalla que abrió
   * el formulario trajo el cliente sin alguno de ellos, no se borra por omisión.
   */
  private tocado = { entrega: false, facturacion: false, notas: false, contactos: false };

  readonly tipoDocOptions = [
    { label: 'ventas.crearClienteModal.tipoDocCC', value: 'CC' },
    { label: 'ventas.crearClienteModal.tipoDocNIT', value: 'NIT' },
    { label: 'ventas.crearClienteModal.tipoDocTI', value: 'TI' },
    { label: 'ventas.crearClienteModal.tipoDocRC', value: 'RC' },
    { label: 'ventas.crearClienteModal.tipoDocCE', value: 'CE' },
    { label: 'ventas.crearClienteModal.tipoDocTE', value: 'TE' },
    { label: 'ventas.crearClienteModal.tipoDocPA', value: 'PA' },
    { label: 'ventas.crearClienteModal.tipoDocDIE', value: 'DIE' },
    { label: 'ventas.crearClienteModal.tipoDocPEP', value: 'PEP' },
    { label: 'ventas.crearClienteModal.tipoDocPPT', value: 'PPT' },
    { label: 'ventas.crearClienteModal.tipoDocNITEXT', value: 'NIT_EXT' },
    { label: 'ventas.crearClienteModal.tipoDocNUIP', value: 'NUIP' },
  ];

  constructor(
    private fb: FormBuilder,
    private maestroService: MaestroService,
    private corpService: CorporateClientsService,
    private crmService: CrmService,
    @Optional() public activeModal: NgbActiveModal | null,
    private infoIndicativos: InfoIndicativos,
    private clientConfig: ClientConfigService,
    private modalService: NgbModal,
    private daneCodes: DaneCodesService,
    private translate: TranslateService,
    private carteraService: CarteraService,
    public features: CompanyFeaturesService,
    private listaService: ClientesListaService,
  ) {
    this.initForm();
  }

  // ── Tipo de relación del cliente (cartera interna, ticket 1461) ────────────
  /** Cliente, Empleado, Socio o Empresa propia. Se guarda aparte del resto de la ficha, por Tesorería. */
  relationType: TipoRelacion = 'customer';
  guardandoRelacion = false;
  readonly relacionOpciones: { value: TipoRelacion; clave: string }[] = [
    { value: 'customer', clave: 'cartera.interna.cliente' },
    { value: 'employee', clave: 'cartera.interna.empleado' },
    { value: 'partner', clave: 'cartera.interna.socio' },
    { value: 'company', clave: 'cartera.interna.empresaPropia' },
  ];

  /**
   * El campo solo se ve al EDITAR un cliente (necesita su documento), con la cartera interna encendida en la
   * empresa y para los roles de Tesorería (el servidor lo vuelve a exigir). Sin la bandera, la ficha es la de siempre.
   */
  get puedeMarcarRelacion(): boolean {
    if (!(this.isEdit && this.persist && this.target === 'client' && this.clienteData?.documento)) return false;
    if (!this.features.isEnabled('carteraInterna')) return false;
    try {
      const rol = JSON.parse(localStorage.getItem('user') || '{}').rol;
      return ['Tesorero', 'Tesoreria', 'Tesorería', 'Administrador', 'Super Administrador'].includes(rol);
    } catch {
      return false;
    }
  }

  /**
   * Ticket 1582: corregir el tipo de documento de un cliente existente (empresas guardadas como CC).
   * La llave del cliente es su `cd` y su `documento`; el tipo solo no la cambia. Ticket 1606: también con la
   * bandera `calidadDatosClientes`, porque el servidor ya no reescribe el número cuando solo cambia el tipo
   * (antes lo pasaba a «base-dv» y por eso el campo quedaba bloqueado con la bandera).
   * Solo Administrador y Super Administrador; el cliente corporativo no entra.
   */
  get tipoDocEditable(): boolean {
    return this.esClienteGuardado && this.esAdministrador;
  }

  /**
   * Ticket 1635: el tipo está bloqueado solo por el rol. La ficha le dice a la persona quién lo puede
   * cambiar, en vez de dejar el campo gris sin explicación.
   */
  get tipoDocSoloAdministrador(): boolean {
    return this.esClienteGuardado && !this.esAdministrador;
  }

  /** Un cliente que ya existe y se guarda desde esta ficha (el corporativo no entra). */
  private get esClienteGuardado(): boolean {
    return this.isEdit && this.target === 'client' && this.persist && !!(this.clienteData?.cd || this.clienteData?.id);
  }

  private get esAdministrador(): boolean {
    try {
      const rol = JSON.parse(localStorage.getItem('user') || '{}').rol;
      return ['Administrador', 'Super Administrador'].includes(rol);
    } catch {
      return false;
    }
  }

  cambiarRelacion(valor: TipoRelacion): void {
    const anterior = this.relationType;
    if (valor === anterior || this.guardandoRelacion) return;
    this.relationType = valor;
    this.guardandoRelacion = true;
    this.carteraService.marcarRelacion(String(this.clienteData?.documento || ''), valor).subscribe({
      next: () => {
        this.guardandoRelacion = false;
        if (this.clienteData) this.clienteData = { ...this.clienteData, relationType: valor === 'customer' ? undefined : valor };
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: this.translate.instant('cartera.interna.guardado'), showConfirmButton: false, timer: 1800 });
      },
      error: (err: any) => {
        this.guardandoRelacion = false;
        this.relationType = anterior;
        // Solo un 404 es «no se encontró la ficha»; un 403 (función apagada) o un 500 piden intentar de nuevo.
        const sinFicha = err?.status === 404;
        Swal.fire({ icon: 'error', title: this.translate.instant('cartera.interna.noSePudoGuardar'), text: this.translate.instant(sinFicha ? 'cartera.interna.sinFicha' : 'cartera.carteraClientes.intentaDeNuevoEnUn') });
      },
    });
  }

  ngOnInit(): void {
    this.indicativos = this.infoIndicativos.datos;
    this.cargarArreglos(this.isEdit ? this.clienteData : this.prefill);
    if (this.tagsCatalog) {
      this.clientTagsCatalog = this.tagsCatalog;
    } else {
      this.clientConfig.loadClientTags().subscribe((tags) => {
        this.clientTagsCatalog = tags;
      });
    }
    this.maestroService.consultarTiposClienteActivos().subscribe({
      next: (tipos: any) => {
        this.clientTypes = Array.isArray(tipos)
          ? tipos.filter((t: any) => t.active !== false).map((t: any) => ({ label: t.nombre, value: t.nombre }))
          : [];
        // Preseleccionar el tipo de cliente actual UNA VEZ cargadas las opciones
        // (evita el race con el setTimeout de abajo, que corre antes de esta
        // respuesta HTTP). El tipo puede venir en `tipoCliente` (string) o, en
        // clientes legacy, en `categoria.nombre`.
        const origen = this.isEdit ? this.clienteData : this.prefill;
        if (origen) {
          const tipoActual = origen.tipoCliente || origen.categoria?.nombre || '';
          if (tipoActual) {
            this.formulario.controls['tipoCliente'].setValue(tipoActual);
          }
        }
      },
      error: () => { this.clientTypes = []; }
    });

    // Diferir al siguiente tick para que el template (y los [options] del p-dropdown)
    // estén renderizados antes de intentar setear el valor seleccionado
    setTimeout(() => {
      if (this.clienteData && this.isEdit) {
        this.cargarEnFormulario(this.clienteData);
      } else {
        this.reiniciarParaCrear();
      }
    });
  }

  /**
   * En modo inline la pantalla puede cambiar `clienteData` / `isEdit` con el
   * componente ya creado (elegir otro resultado del buscador, pasar de crear a
   * editar). Se recarga igual que al abrir; el modal no pasa por aquí porque
   * recibe sus entradas antes del primer ciclo.
   */
  ngOnChanges(changes: SimpleChanges): void {
    // Documento buscado que no existe: se precarga para crearlo (solo al crear).
    const doc = changes['documentoPrellenado'];
    if (doc && !doc.firstChange && this.formulario && !this.isEdit && this.documentoPrellenado) {
      this.formulario.controls['documento'].setValue(this.documentoPrellenado);
    }
    const cambio = changes['clienteData'] || changes['isEdit'];
    if (!cambio || cambio.firstChange || !this.formulario) return;
    this.cargarArreglos(this.isEdit ? this.clienteData : this.prefill);
    if (this.clienteData && this.isEdit) {
      this.cargarEnFormulario(this.clienteData);
    } else {
      this.reiniciarParaCrear();
    }
  }

  /** Carga un cliente existente en el formulario (edición o "ya existe"). */
  private cargarEnFormulario(cliente: any): void {
    // D-890: el aviso «Ya existe un cliente con este documento» se calcula al CREAR; al pasar a editar esa
    // misma ficha (después de guardarla, o al elegir otra) quedaba pegado con «Usar este cliente».
    this.documentoExistente = null;
    this.clienteDelDocumento = null;
    this.documentoRevisado = '';
    this.formulario.patchValue(cliente);
    this.relationType = ['employee', 'partner', 'company'].includes(cliente?.relationType) ? cliente.relationType : 'customer';

    // Legacy: algunos clientes guardan el nombre completo en `nombres_completos`
    // con `apellidos_completos` vacío. Separar para que cada campo muestre lo suyo.
    // Ticket 1083: una empresa (NIT) no se parte: su razón social va entera en nombres.
    const tipoGuardado = this.normalizeTipoDoc(cliente.tipo_documento_comprador);
    const split = tipoGuardado === 'NIT' || tipoGuardado === 'NIT_EXT'
      ? { nombres: String(cliente.nombres_completos || '').trim(), apellidos: String(cliente.apellidos_completos || '').trim() }
      : this.splitNombreApellido(cliente.nombres_completos, cliente.apellidos_completos);
    this.formulario.controls['nombres_completos'].setValue(split.nombres);
    this.formulario.controls['apellidos_completos'].setValue(split.apellidos);

    this.etiquetasSeleccionadas = this.sinEtiquetasRepetidas(Array.isArray(cliente.etiquetas)
      ? [...cliente.etiquetas]
      : []);
    this.formulario.controls['etiquetas'].setValue([...this.etiquetasSeleccionadas]);

    // tipo_documento: normaliza el valor guardado (puede venir legacy como
    // "CC-NIT" o texto completo "Cédula de ciudadanía") al código real del
    // catálogo, para que el <select> muestre el tipo correcto del cliente.
    const tipoDoc = this.normalizeTipoDoc(cliente.tipo_documento_comprador);
    this.tipoDocSeleccionado = tipoDoc;
    this.formulario.controls['tipo_documento_comprador'].setValue(tipoDoc);
    // En edición el tipo de documento queda bloqueado (el guardado usa getRawValue(), así que el valor se conserva).
    // Ticket 1582: Administrador y Super Administrador lo pueden corregir (p. ej. CC -> NIT) cuando el cambio no
    // toca la llave del cliente (ver `tipoDocEditable`).
    if (this.tipoDocEditable) this.formulario.controls['tipo_documento_comprador'].enable({ emitEvent: false });
    else this.formulario.controls['tipo_documento_comprador'].disable({ emitEvent: false });
    this.partirNitGuardado();
    this.formulario.controls['documento'].markAsUntouched();

    // Normalizar indicativos a string (pueden venir como número desde Firestore)
    this.formulario.controls['indicativo_celular_comprador'].setValue(
      cliente.indicativo_celular_comprador != null ? String(cliente.indicativo_celular_comprador) : '57'
    );
    this.formulario.controls['indicativo_celular_whatsapp'].setValue(
      cliente.indicativo_celular_whatsapp != null ? String(cliente.indicativo_celular_whatsapp) : '57'
    );

    // Coercionar números de celular a string
    if (cliente.numero_celular_comprador != null) {
      this.formulario.controls['numero_celular_comprador'].setValue(String(cliente.numero_celular_comprador));
    }
    if (cliente.telefono_fijo != null) {
      this.formulario.controls['telefono_fijo'].setValue(String(cliente.telefono_fijo));
    }
    if (cliente.numero_celular_whatsapp != null) {
      this.formulario.controls['numero_celular_whatsapp'].setValue(String(cliente.numero_celular_whatsapp));
    }
    this.formulario.controls['whatsappUsername'].setValue(this.limpiarUsername(cliente.whatsappUsername));

    if (!cliente.indicativo_celular_whatsapp && !cliente.numero_celular_whatsapp) {
      this.replicarWhatsApp({ target: { checked: true } });
    }
  }

  /** Valores por defecto para crear (más la precarga D-111 si la hay). */
  private reiniciarParaCrear(): void {
    this.documentoGuardadoCompleto = null;
    this.tipoDocSeleccionado = 'CC';
    this.formulario.reset();
    this.formulario.controls['tipo_documento_comprador'].enable({ emitEvent: false });
    this.formulario.patchValue({
      tipo_documento_comprador: "CC",
      documento: this.documentoPrellenado || "",
      indicativo_celular_comprador: "57",
      indicativo_celular_whatsapp: "57",
      estado: "activo",
      creditLimit: 0,
      payTermDays: 0,
      whatsappUsername: "",
    });
    this.etiquetasSeleccionadas = [];
    this.formulario.controls['etiquetas'].setValue([]);

    // Precarga al crear (D-111): sobre los defaults, sin pisarlos con vacíos.
    if (this.prefill) {
      const limpio: any = {};
      Object.entries(this.prefill).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== "" && this.formulario.get(k)) limpio[k] = v;
      });
      this.formulario.patchValue(limpio);

      const tipoDoc = this.normalizeTipoDoc(this.prefill.tipo_documento_comprador);
      this.tipoDocSeleccionado = tipoDoc;
      this.formulario.controls['tipo_documento_comprador'].setValue(tipoDoc);

      this.etiquetasSeleccionadas = this.sinEtiquetasRepetidas(Array.isArray(this.prefill.etiquetas)
        ? [...this.prefill.etiquetas]
        : []);
      this.formulario.controls['etiquetas'].setValue([...this.etiquetasSeleccionadas]);

      // Marca los campos faltantes para que el usuario vea de una qué debe
      // completar, en vez de descubrirlo al presionar Guardar.
      this.marcarControlesComoTocados();
    }
  }

  /** Entregas, perfiles de facturación y notas tal como vienen del cliente (o de la precarga). */
  private cargarArreglos(origen: any): void {
    this.entregas = normalizarEntregas(origen?.datosEntrega);
    this.perfiles = Array.isArray(origen?.datosFacturacionElectronica)
      ? origen.datosFacturacionElectronica.filter((p: any) => p && typeof p === 'object').map((p: any) => ({ ...p }))
      : [];
    this.notas = Array.isArray(origen?.notas)
      ? origen.notas.filter((n: any) => n && typeof n === 'object').map((n: any) => ({ ...n }))
      : [];
    this.contactos = Array.isArray(origen?.contactos)
      ? origen.contactos.filter((c: any) => c && typeof c === 'object').map((c: any) => ({ ...c }))
      : [];
    this.ordenarNotas();
    this.entregaEditando = null;
    this.perfilEditando = null;
    this.contactoEditando = null;
    this.notaNueva = '';
    this.tocado = { entrega: false, facturacion: false, notas: false, contactos: false };
    this.pestana = 0;
  }

  /**
   * Modo inline: vuelve a dejar el formulario como recién abierto para crear
   * otro cliente (el botón "Limpiar" / "Nuevo cliente" de las pantallas).
   */
  limpiar(): void {
    this.isEdit = false;
    this.clienteData = null;
    this.cargarArreglos(this.prefill);
    this.reiniciarParaCrear();
  }

  onTipoDocChange(value: string): void {
    this.tipoDocSeleccionado = value;
    this.formulario.controls['tipo_documento_comprador'].setValue(value);
  }

  /** Ticket 1083: con NIT (persona jurídica) no hay apellidos, solo razón social. */
  get esPersonaJuridica(): boolean {
    const tipo = this.formulario?.getRawValue?.()?.tipo_documento_comprador;
    return tipo === 'NIT' || tipo === 'NIT_EXT';
  }

  // ── NIT y dígito de verificación separados (ticket 1462, D-667) ───────────────────────────────
  /** Calidad de datos de clientes: solo con la bandera y para clientes (no corporativos). Apagada, la ficha es la de siempre. */
  get calidadActiva(): boolean {
    return this.target !== 'corporate' && this.features.isEnabled('calidadDatosClientes');
  }

  /** El campo DV se ve solo con la bandera y tipo NIT. */
  get mostrarDv(): boolean {
    return this.calidadActiva && this.formulario?.getRawValue?.()?.tipo_documento_comprador === 'NIT';
  }

  /** NIT «base-dv» tal como está guardado, si se partió para mostrarlo (ver `partirNitGuardado`); si no, `null`. */
  private documentoGuardadoCompleto: string | null = null;

  /**
   * Al EDITAR una ficha NIT guardada como «890905047-1» (así guarda el servidor, junto con el campo `dv`),
   * el formulario la muestra partida: número en NIT y dígito en DV. Solo con la bandera y si el dígito del
   * guion es el que corresponde a ese número; si no, se muestra tal cual. No marca el campo como tocado:
   * sin cambios, al guardar no viaja el documento (ver `guardarCliente`).
   */
  private partirNitGuardado(): void {
    this.documentoGuardadoCompleto = null;
    if (!this.isEdit || !this.mostrarDv) return;
    const control = this.formulario.controls['documento'];
    const raw = String(control.value ?? '').trim();
    const guion = raw.match(/^([\d.\s]+)-\s*(\d)$/);
    if (!guion) return;
    const base = guion[1].replace(/\D/g, '');
    if (!base || digitoNit(base) !== guion[2]) return;
    this.documentoGuardadoCompleto = raw;
    control.setValue(base, { emitEvent: false });
    this.formulario.controls['dv'].setValue(guion[2], { emitEvent: false });
  }

  /** Base del NIT escrito: sin puntos ni espacios y sin el «-dígito» si viene separado por guion. */
  private baseNitEscrito(valor: unknown): string {
    const raw = String(valor ?? '').trim();
    const guion = raw.match(/^([\d.\s]+)-\s*(\d)$/);
    return (guion ? guion[1] : raw).replace(/\D/g, '');
  }

  /** El dígito se calcula solo (módulo 11 de la DIAN); no se escribe a mano. */
  private recalcularDv(): void {
    const dv = this.formulario?.controls?.['dv'];
    if (!dv) return;
    if (!this.mostrarDv) {
      if (dv.value) dv.setValue('', { emitEvent: false });
      return;
    }
    const base = this.baseNitEscrito(this.formulario.controls['documento'].value);
    const calculado = base.length >= 6 ? digitoNit(base) : '';
    if (dv.value !== calculado) dv.setValue(calculado, { emitEvent: false });
  }

  /**
   * Al salir del campo (y al guardar un documento que la persona tocó): el número queda en dígitos, sin
   * puntos ni el «-dígito», y el DV se calcula. Un número pegado de 10 dígitos cuyo último dígito es el
   * correcto se separa igual que en el servidor. Solo con la bandera y tipo NIT.
   */
  normalizarNit(): void {
    if (!this.mostrarDv) return;
    const control = this.formulario.controls['documento'];
    const raw = String(control.value ?? '').trim();
    if (!raw || /[^\d.\s-]/.test(raw)) return;
    // «890905046-1» con un dígito que no es el de ese número: NO se corrige en silencio. Se deja lo escrito
    // y el servidor responde `NIT_DV_INCORRECTO` con el dígito correcto, que la persona ve y confirma.
    const conGuion = raw.match(/^([\d.\s]+)-\s*(\d)$/);
    if (conGuion && digitoNit(conGuion[1].replace(/\D/g, '')) !== conGuion[2]) return;
    let base = this.baseNitEscrito(raw);
    if (!/-/.test(raw) && base.length === 10 && digitoNit(base.slice(0, 9)) === base[9]) base = base.slice(0, 9);
    if (base && control.value !== base) control.setValue(base);
    this.recalcularDv();
  }

  /**
   * Ticket 1650 (D-724): al salir del documento, si ya hay un cliente de la empresa con ese documento se
   * avisa en ese momento con su nombre (antes se sabía recién al guardar). `'*'` = varias fichas. Solo al
   * crear un cliente; el guardado y su aviso no cambian.
   */
  documentoExistente: string | null = null;
  private documentoRevisado = '';
  /** Ticket 1762: la ficha que ya tiene ese documento, para usarla sin salir de la pantalla. */
  clienteDelDocumento: any = null;

  usarClienteDelDocumento(): void {
    const ficha = this.clienteDelDocumento;
    if (ficha?.cd) this.entregarExistente(ficha);
  }

  /** Entrega una ficha que ya existía, como si se hubiera elegido en la búsqueda. */
  private entregarExistente(ficha: any): void {
    this.documentoExistente = null;
    this.clienteDelDocumento = null;
    if (this.modo === 'inline') {
      // En la pantalla el formulario sigue abierto: pasa a editar el existente.
      this.isEdit = true;
      this.clienteData = ficha;
      this.cargarArreglos(ficha);
      this.cargarEnFormulario(ficha);
    }
    this.emitirResultado({ cliente: ficha, action: 'existing_found' });
  }

  avisarSiDocumentoExiste(): void {
    if (this.isEdit || this.target === 'corporate') return;
    const doc = String(this.formulario?.controls?.['documento']?.value ?? '').trim();
    const clave = claveDocumento(doc);
    if (!clave || clave.length < 5) {
      this.documentoExistente = null;
      this.clienteDelDocumento = null;
      this.documentoRevisado = '';
      return;
    }
    if (clave === this.documentoRevisado) return;
    this.documentoRevisado = clave;
    this.documentoExistente = null;
    this.clienteDelDocumento = null;
    this.maestroService.getClientByDocument({ documento: doc }, true).subscribe({
      next: (res: any) => {
        if (claveDocumento(this.formulario.controls['documento'].value) !== clave) return;
        const nombre = res && !Array.isArray(res) && res.cd
          ? [res.nombres_completos, res.apellidos_completos].map((v: any) => String(v || '').trim()).filter(Boolean).join(' ')
          : '';
        this.documentoExistente = nombre || null;
        this.clienteDelDocumento = nombre ? res : null;
      },
      error: (err: any) => {
        if (claveDocumento(this.formulario.controls['documento'].value) !== clave) return;
        this.documentoExistente = err?.status === 409 ? '*' : null;
      },
    });
  }

  /** Ticket 1083: "Apellidos" es obligatorio solo para persona natural. */
  private ajustarApellidosSegunTipoDoc(): void {
    const apellidos = this.formulario?.controls?.['apellidos_completos'];
    if (!apellidos) return;
    apellidos.setValidators(this.esPersonaJuridica ? null : Validators.required);
    apellidos.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Separa nombre completo en nombres + apellidos cuando los apellidos vienen
   * vacíos (datos legacy). Si ya hay apellidos, NO toca nada.
   * Heurística Colombia: 2 palabras → 1 nombre + 1 apellido; 3+ → 2 apellidos al final.
   */
  private splitNombreApellido(nombresRaw: any, apellidosRaw: any): { nombres: string; apellidos: string } {
    const nombres = String(nombresRaw || '').trim().replace(/\s+/g, ' ');
    const apellidos = String(apellidosRaw || '').trim();
    if (apellidos) return { nombres, apellidos }; // ya separados → respetar
    const words = nombres ? nombres.split(' ') : [];
    if (words.length <= 1) return { nombres, apellidos: '' };
    const nApellidos = words.length === 2 ? 1 : 2;
    return {
      nombres: words.slice(0, words.length - nApellidos).join(' '),
      apellidos: words.slice(words.length - nApellidos).join(' '),
    };
  }

  /**
   * Convierte el valor guardado (que puede ser un código válido, un combinado
   * legacy "CC-NIT" o el texto completo "Cédula de ciudadanía") al código del
   * catálogo. Cae a 'CC' solo cuando no se puede determinar.
   */
  private normalizeTipoDoc(raw: any): string {
    if (raw === null || raw === undefined || raw === '') return 'CC';
    const v = String(raw).trim();
    // Ya es un código válido del catálogo
    if (this.tipoDocOptions.some(o => o.value === v)) return v;
    // Combinado legacy → cédula por defecto
    if (v.toUpperCase() === 'CC-NIT') return 'CC';
    // Variantes en texto completo
    const lower = v.toLowerCase();
    if (lower.includes('extranjer')) {
      return (lower.includes('cédula') || lower.includes('cedula')) ? 'CE' : 'DIE';
    }
    if (lower.includes('cédula de ciudad') || lower.includes('cedula de ciudad')) return 'CC';
    if (lower.includes('tarjeta de identidad')) return 'TI';
    if (lower.includes('registro civil')) return 'RC';
    if (lower.includes('pasaporte')) return 'PA';
    if (lower.includes('permiso especial')) return 'PEP';
    if (lower.includes('protección temporal') || lower.includes('proteccion temporal')) return 'PPT';
    if (lower.includes('nit')) return 'NIT';
    if (lower.includes('cédula') || lower.includes('cedula')) return 'CC';
    return 'CC';
  }

  initForm() {
    this.formulario = this.fb.group({
      tipo_documento_comprador: ["CC", Validators.required],
      documento: ["", Validators.required],
      // Ticket 1462 (D-667): dígito de verificación del NIT. Se calcula solo y solo viaja con la bandera
      // `calidadDatosClientes` y tipo NIT (ver `guardarCliente`); en cualquier otro caso se quita del envío.
      dv: [""],
      nombres_completos: ["", Validators.required],
      apellidos_completos: ["", Validators.required],
      indicativo_celular_comprador: ["57", Validators.required],
      // Ticket 1050: celular o fijo, al menos uno (validador del grupo).
      // Ticket 1359: 10 dígitos para +57; con otro indicativo, de 6 a 14.
      numero_celular_comprador: ["", [celularSegunIndicativo]],
      telefono_fijo: ["", [Validators.pattern(PATRON_TELEFONO_FIJO)]],
      correo_electronico_comprador: ["", [Validators.required, Validators.email]],
      indicativo_celular_whatsapp: ["57"],
      numero_celular_whatsapp: [""],
      whatsappSameAsPhone: [false],
      // Ticket 1166: usuario de WhatsApp (sin @). Opcional.
      whatsappUsername: ["", [Validators.pattern(PATRON_WHATSAPP_USERNAME)]],
      tipoCliente: [""],
      fechaCumpleanos: [""],
      comoNosConocio: [""],
      etiquetas: [[]],
      estado: ["activo"],
      // Spec 014 (CxC): cupo de crédito en COP (0 = sin cupo) y plazo de pago
      // en días (0 = contado). Los usa el aging de Cartera (payDueDate =
      // fechaEntrega + payTermDays).
      creditLimit: [0, [Validators.min(0)]],
      payTermDays: [0, [Validators.min(0)]],
    }, { validators: alMenosUnTelefono });

    // Ticket 1083: con NIT, "Apellidos" deja de ser obligatorio.
    this.formulario.controls['tipo_documento_comprador'].valueChanges.subscribe(() => this.ajustarApellidosSegunTipoDoc());
    // Ticket 1462: el dígito de verificación sigue al número y al tipo (solo con la bandera y tipo NIT).
    this.formulario.controls['tipo_documento_comprador'].valueChanges.subscribe(() => this.recalcularDv());
    this.formulario.controls['documento'].valueChanges.subscribe(() => this.recalcularDv());
    // Ticket 1359: el largo válido del celular depende del indicativo.
    this.formulario.controls['indicativo_celular_comprador'].valueChanges.subscribe(() =>
      this.formulario.controls['numero_celular_comprador'].updateValueAndValidity());
  }

  /** Ticket 1359: Colombia (+57) usa 10 dígitos; los demás países, hasta 14. */
  get esCelularColombia(): boolean {
    return String(this.formulario?.get('indicativo_celular_comprador')?.value ?? '57') === '57';
  }

  readonly largoCelularOtroPais = LARGO_CELULAR_OTRO_PAIS;

  validarSoloNumeros(event: any) {
    const pattern = /[0-9]/;
    if (!pattern.test(String.fromCharCode(event.charCode))) {
      event.preventDefault();
    }
  }

  replicarWhatsApp(event: any) {
    if (event.target.checked) {
      this.formulario.patchValue({
        indicativo_celular_whatsapp: this.formulario.get("indicativo_celular_comprador")?.value,
        numero_celular_whatsapp: this.formulario.get("numero_celular_comprador")?.value,
      });
      this.formulario.get("indicativo_celular_whatsapp")?.disable();
      this.formulario.get("numero_celular_whatsapp")?.disable();
    } else {
      this.formulario.get("indicativo_celular_whatsapp")?.enable();
      this.formulario.get("numero_celular_whatsapp")?.enable();
    }
  }

  /** Ticket 1166: el usuario se guarda sin `@` ni espacios alrededor (ticket 1206: ni espacios repetidos). */
  private limpiarUsername(raw: any): string {
    return String(raw || '').trim().replace(/^@+/, '').replace(/\s+/g, ' ');
  }

  onUsernameBlur(): void {
    const c = this.formulario.controls['whatsappUsername'];
    c.setValue(this.limpiarUsername(c.value));
  }

  // Ticket 1100: el catálogo trae "CONTADO" y el cliente guarda "Contado" (se
  // guarda en formato título). Comparar exacto hacía que la etiqueta nunca se
  // viera marcada, que marcarla la repitiera y que desmarcarla no la quitara.
  private normalizarEtiqueta(nombre: any): string {
    return String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  }

  private sinEtiquetasRepetidas(etiquetas: string[]): string[] {
    const vistas = new Set<string>();
    return etiquetas.filter((e) => {
      const clave = this.normalizarEtiqueta(e);
      if (!clave || vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    });
  }

  toggleEtiqueta(nombre: string): void {
    const clave = this.normalizarEtiqueta(nombre);
    if (this.tieneEtiqueta(nombre)) {
      this.etiquetasSeleccionadas = this.etiquetasSeleccionadas.filter((e) => this.normalizarEtiqueta(e) !== clave);
    } else {
      this.etiquetasSeleccionadas.push(nombre);
    }
    this.formulario.controls['etiquetas'].setValue([...this.etiquetasSeleccionadas]);
  }

  tieneEtiqueta(nombre: string): boolean {
    const clave = this.normalizarEtiqueta(nombre);
    return this.etiquetasSeleccionadas.some((e) => this.normalizarEtiqueta(e) === clave);
  }

  getTagColor(tag: ClientTag): string {
    const map: Record<string, string> = {
      violet: '#ede9fe', green: '#e9f8ef', blue: '#e8f0fe',
      amber: '#fdf3e3', red: '#fdeaea', gray: '#f1eef9',
    };
    return map[tag.color] || '#f1eef9';
  }

  getTagTextColor(tag: ClientTag): string {
    const map: Record<string, string> = {
      violet: '#5b21b6', green: '#15803d', blue: '#1E6FD9',
      amber: '#b45309', red: '#b91c1c', gray: '#5a5470',
    };
    return map[tag.color] || '#5a5470';
  }

  private toTitleCase(str: string): string {
    return mayusculaInicial(str); // Ticket 1340: respeta las tildes («Gómez», no «GóMez»)
  }

  private getCamposFaltantes(): string[] {
    const labels: Record<string, string> = {
      tipo_documento_comprador:      this.translate.instant('ventas.clientes.colTipoDocumento'),
      documento:                     this.translate.instant('ventas.crearClienteModal.numeroDocumento'),
      nombres_completos:             this.translate.instant('ventas.crearClienteModal.nombresCompletos'),
      apellidos_completos:           this.translate.instant('ventas.crearClienteModal.apellidosCompletos'),
      indicativo_celular_comprador:  this.translate.instant('ventas.crearClienteModal.indicativoCelular'),
      numero_celular_comprador:      this.translate.instant('ventas.crearClienteModal.telefonoCelular'),
      telefono_fijo:                 this.translate.instant('ventas.crearClienteModal.faltaTelefonoFijo'),
      correo_electronico_comprador:  this.translate.instant(this.emailLabel),
      whatsappUsername:              this.translate.instant('ventas.crearClienteModal.faltaUsuarioWhatsapp'),
    };
    const faltantes = Object.entries(labels)
      .filter(([key]) => this.formulario.get(key)?.invalid)
      .map(([, label]) => label);
    if (this.formulario.hasError('sinTelefono')) faltantes.push(this.translate.instant('ventas.crearClienteModal.faltaUnTelefono'));
    return faltantes;
  }

  // ── Pestañas: contadores y estado de error ─────────────────────────
  get totalEntregas(): number { return this.entregas.length; }
  get totalPerfiles(): number { return this.perfiles.length; }
  get totalNotas(): number { return this.notas.length; }
  get totalContactos(): number { return this.contactos.length; }

  /** Hay un contacto a medio escribir. */
  get contactoPendiente(): boolean {
    return !!this.contactoEditando && !this.contactoCompleto(this.contactoEditando);
  }

  /** Hay una dirección a medio escribir (bloquea el guardado hasta completarla o descartarla). */
  get entregaPendiente(): boolean {
    return !!this.entregaEditando && !esEntregaCompleta(this.entregaEditando);
  }
  /** Hay un perfil a medio escribir. */
  get perfilPendiente(): boolean {
    return !!this.perfilEditando && !this.perfilCompleto(this.perfilEditando);
  }

  // ── Entrega: varias direcciones (D-406, reemplaza el campo único del ticket 1046) ──
  resumenEntrega(e: any): string { return resumenEntrega(e); }

  nuevaEntrega(): void {
    const fv = this.formulario.getRawValue();
    this.entregaIndex = -1;
    this.entregaEditando = normalizarEntrega({
      nombres: this.toTitleCase(fv.nombres_completos || ''),
      apellidos: this.toTitleCase(fv.apellidos_completos || ''),
      indicativoCel: String(fv.indicativo_celular_comprador || '57'),
      celular: String(fv.numero_celular_comprador || ''),
    });
    this.zonasParaCiudad = [];
  }

  /** Ticket 1209: quien recibe coincide con el contacto del cliente (nombres, apellidos, celular). */
  get entregaIgualCliente(): boolean {
    const e = this.entregaEditando;
    if (!e) return false;
    const fv = this.formulario.getRawValue();
    const igual = (a: any, b: any) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    return !!String(e.nombres || '').trim()
      && igual(e.nombres, fv.nombres_completos)
      && igual(e.apellidos, fv.apellidos_completos)
      && igual(e.celular, fv.numero_celular_comprador);
  }

  /** Marcar copia el contacto del cliente en quien recibe; desmarcar lo deja en blanco para escribir otro. */
  usarDatosClienteEnEntrega(usar: boolean): void {
    if (!this.entregaEditando) return;
    const fv = this.formulario.getRawValue();
    Object.assign(this.entregaEditando, usar
      ? {
          nombres: this.toTitleCase(fv.nombres_completos || ''),
          apellidos: this.toTitleCase(fv.apellidos_completos || ''),
          indicativoCel: String(fv.indicativo_celular_comprador || '57'),
          celular: String(fv.numero_celular_comprador || ''),
        }
      : { nombres: '', apellidos: '', celular: '' });
  }

  editarEntrega(i: number): void {
    this.entregaIndex = i;
    this.entregaEditando = normalizarEntrega(this.entregas[i]);
    this.filtrarZonas();
  }

  eliminarEntrega(i: number): void {
    this.entregas.splice(i, 1);
    this.tocado.entrega = true;
    if (this.entregaIndex === i) this.descartarEntrega();
  }

  descartarEntrega(): void {
    this.entregaEditando = null;
    this.entregaIndex = -1;
  }

  confirmarEntrega(): void {
    if (!this.entregaEditando) return;
    if (!esEntregaCompleta(this.entregaEditando)) {
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.faltaDireccion'),
        text: this.translate.instant('ventas.crearClienteModal.faltaDireccionTexto'),
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    const lista = normalizarEntrega(this.entregaEditando);
    if (this.entregaIndex >= 0) this.entregas[this.entregaIndex] = lista;
    else this.entregas.push(lista);
    this.tocado.entrega = true;
    this.descartarEntrega();
  }

  abrirModalDireccion(): void {
    if (!this.entregaEditando) this.nuevaEntrega();
    const actual = this.entregaEditando as EntregaCliente;
    const ref = this.modalService.open(DireccionEstructuradaComponent, {
      size: 'xl',
      backdrop: 'static',
      keyboard: false,
    });
    ref.componentInstance.direccionActual = actual.direccionEntrega || '';
    ref.componentInstance.ciudadActual = actual.ciudad || '';
    // D-417: el punto actual y su origen, para no perder un punto puesto a mano.
    ref.componentInstance.coordenadasActuales = actual.coordenadas || (actual.latitud && actual.longitud ? `${actual.latitud}, ${actual.longitud}` : '');
    ref.componentInstance.fuenteActual = actual.fuenteUbicacion || '';
    ref.componentInstance.enlaceActual = actual.enlaceUbicacion || '';
    ref.result.then(
      (r: any) => {
        if (!r || !this.entregaEditando) return;
        if (typeof r === 'string') {
          this.entregaEditando.direccionEntrega = r;
          return;
        }
        const [lat, lng] = String(r.coordenadas || '').split(',').map((c: string) => c.trim());
        this.entregaEditando = normalizarEntrega({
          ...this.entregaEditando,
          direccionEntrega: r.direccion || '',
          ciudad: r.ciudad || this.entregaEditando.ciudad || '',
          departamento: r.departamento || '',
          pais: 'Colombia',
          coordenadas: r.coordenadas || '',
          latitud: r.latitud || lat || '',
          longitud: r.longitud || lng || '',
          fuenteUbicacion: r.fuenteUbicacion,
          enlaceUbicacion: r.enlaceUbicacion || '',
          especificacionesInternas: r.referencias || this.entregaEditando.especificacionesInternas || '',
        });
        if (!this.entregaEditando.departamento && this.entregaEditando.ciudad) {
          this.completarDepartamento(this.entregaEditando.ciudad);
        }
        this.filtrarZonas();
      },
      () => {},
    );
  }

  /** Solo llena el departamento cuando la ciudad corresponde a UN único departamento. */
  private completarDepartamento(ciudad: string): void {
    const clave = (t: any) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
    this.daneCodes.searchMunicipios(ciudad).subscribe((municipios: any[]) => {
      const exactos = (municipios || []).filter((m: any) => clave(m.nombre) === clave(ciudad));
      const departamentos = Array.from(new Set(exactos.map((m: any) => m.departamento)));
      if (departamentos.length === 1 && this.entregaEditando && !this.entregaEditando.departamento) {
        this.entregaEditando.departamento = departamentos[0];
      }
    });
  }

  /** Zonas de cobro que cubren la ciudad de la dirección en edición (spec 011 v2). */
  private filtrarZonas(): void {
    const ciudad = this.entregaEditando?.ciudad || '';
    const aplicar = () => {
      this.zonasParaCiudad = (this.zonasCobro || []).filter((z) => zonaCubreCiudad(z, ciudad));
      if (this.entregaEditando?.zonaCobro && !this.zonasParaCiudad.some((z) => z.nombreZonaCobro === this.entregaEditando?.zonaCobro)) {
        // La zona guardada ya no cubre la ciudad: se deja ver pero sin valor.
        this.zonasParaCiudad = [{ nombreZonaCobro: this.entregaEditando.zonaCobro, valorZonaCobro: this.entregaEditando.valorZonaCobro }, ...this.zonasParaCiudad];
      }
    };
    if (this.zonasCobro) { aplicar(); return; }
    if (!this.permiteExtras) { this.zonasCobro = []; aplicar(); return; }
    this.maestroService.getBillingZone().subscribe({
      next: (zonas: any) => { this.zonasCobro = normalizeZonasCobro(zonas); aplicar(); },
      error: () => { this.zonasCobro = []; aplicar(); },
    });
  }

  onZonaCobroChange(): void {
    if (!this.entregaEditando) return;
    const zona = this.zonasParaCiudad.find((z) => z.nombreZonaCobro === this.entregaEditando?.zonaCobro);
    this.entregaEditando.valorZonaCobro = zona ? zona.valorZonaCobro : '';
  }

  // ── Facturación: varios perfiles ───────────────────────────────────
  perfilCompleto(p: any): boolean {
    return !!(p && String(p.nombres || '').trim() && String(p.tipoDocumento || '').trim() && String(p.documento || '').trim());
  }

  nuevoPerfil(): void {
    this.perfilIndex = -1;
    this.perfilEditando = { alias: '', nombres: '', tipoDocumento: 'NIT', documento: '', correo: '', direccion: '', ciudad: '', predeterminado: this.perfiles.length === 0 };
  }

  /** Copia nombre, tipo y número de documento y correo desde Contacto. */
  usarDatosDelCliente(): void {
    if (!this.perfilEditando) this.nuevoPerfil();
    const fv = this.formulario.getRawValue();
    const p = this.perfilEditando as PerfilFacturacion;
    p.nombres = [fv.nombres_completos, this.esPersonaJuridica ? '' : fv.apellidos_completos].filter(Boolean).join(' ').trim();
    p.tipoDocumento = fv.tipo_documento_comprador || 'CC';
    p.documento = String(fv.documento || '');
    p.correo = fv.correo_electronico_comprador || '';
  }

  editarPerfil(i: number): void {
    this.perfilIndex = i;
    this.perfilEditando = { ...this.perfiles[i] };
  }

  eliminarPerfil(i: number): void {
    const eraPredeterminado = !!this.perfiles[i]?.predeterminado;
    this.perfiles.splice(i, 1);
    if (eraPredeterminado && this.perfiles.length) this.perfiles[0].predeterminado = true;
    this.tocado.facturacion = true;
    if (this.perfilIndex === i) this.descartarPerfil();
  }

  descartarPerfil(): void {
    this.perfilEditando = null;
    this.perfilIndex = -1;
  }

  confirmarPerfil(): void {
    if (!this.perfilEditando) return;
    if (!this.perfilCompleto(this.perfilEditando)) {
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.faltaPerfil'),
        text: this.translate.instant('ventas.crearClienteModal.faltaPerfilTexto'),
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    const p: PerfilFacturacion = {
      ...this.perfilEditando,
      alias: String(this.perfilEditando.alias || '').trim(),
      nombres: String(this.perfilEditando.nombres || '').trim(),
      documento: String(this.perfilEditando.documento || '').trim(),
      correo: String(this.perfilEditando.correo || '').trim(),
    };
    if (this.perfilIndex >= 0) this.perfiles[this.perfilIndex] = p;
    else this.perfiles.push(p);
    if (p.predeterminado) this.marcarPredeterminado(this.perfilIndex >= 0 ? this.perfilIndex : this.perfiles.length - 1);
    this.tocado.facturacion = true;
    this.descartarPerfil();
  }

  marcarPredeterminado(i: number): void {
    this.perfiles.forEach((p, idx) => { p.predeterminado = idx === i; });
    this.tocado.facturacion = true;
  }

  // ── Contactos: varias personas (ticket 1327) ──────────────────────
  contactoCompleto(c: any): boolean {
    return !!(c && String(c.nombre || '').trim() && (String(c.correo || '').trim() || String(c.celular || '').trim()));
  }

  nuevoContacto(): void {
    this.contactoIndex = -1;
    this.contactoEditando = { id: this.idContacto(), nombre: '', cargo: '', correo: '', celular: '', principal: this.contactos.length === 0 };
  }

  editarContacto(i: number): void {
    this.contactoIndex = i;
    this.contactoEditando = { ...this.contactos[i] };
  }

  eliminarContacto(i: number): void {
    const eraPrincipal = !!this.contactos[i]?.principal;
    this.contactos.splice(i, 1);
    if (eraPrincipal && this.contactos.length) this.contactos[0].principal = true;
    this.tocado.contactos = true;
    if (this.contactoIndex === i) this.descartarContacto();
  }

  descartarContacto(): void {
    this.contactoEditando = null;
    this.contactoIndex = -1;
  }

  confirmarContacto(): void {
    if (!this.contactoEditando) return;
    if (!this.contactoCompleto(this.contactoEditando)) {
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.faltaContacto'),
        text: this.translate.instant('ventas.crearClienteModal.faltaContactoTexto'),
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    const c: ContactoCliente = {
      ...this.contactoEditando,
      id: this.contactoEditando.id || this.idContacto(),
      nombre: this.toTitleCase(String(this.contactoEditando.nombre || '').trim()),
      cargo: String(this.contactoEditando.cargo || '').trim(),
      correo: String(this.contactoEditando.correo || '').trim().toLowerCase(),
      celular: String(this.contactoEditando.celular || '').replace(/\s+/g, ''),
    };
    if (this.contactoIndex >= 0) this.contactos[this.contactoIndex] = c;
    else this.contactos.push(c);
    if (c.principal) this.marcarPrincipal(this.contactoIndex >= 0 ? this.contactoIndex : this.contactos.length - 1);
    if (!this.contactos.some((x) => x.principal)) this.contactos[0].principal = true;
    this.tocado.contactos = true;
    this.descartarContacto();
  }

  marcarPrincipal(i: number): void {
    this.contactos.forEach((c, idx) => { c.principal = idx === i; });
    this.tocado.contactos = true;
  }

  private idContacto(): string {
    return `ct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  // ── Notas ──────────────────────────────────────────────────────────
  private usuarioActual(): string {
    try {
      const u = JSON.parse(localStorage.getItem('user') || '{}');
      return u?.email || u?.correo || '';
    } catch { return ''; }
  }

  private ordenarNotas(): void {
    this.notas.sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  }

  agregarNota(): void {
    const texto = String(this.notaNueva || '').trim();
    if (!texto) return;
    const hoy = new Date();
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    this.notas.unshift({ fecha, nota: texto, usuario: this.usuarioActual() });
    this.notaNueva = '';
    this.tocado.notas = true;
  }

  eliminarNota(i: number): void {
    this.notas.splice(i, 1);
    this.tocado.notas = true;
  }

  // ── Guardar ────────────────────────────────────────────────────────
  guardarCliente() {
    if (!this.canPersist()) {
      Swal.fire(this.translate.instant('ventas.crearClienteModal.comercioCambiado'), this.translate.instant('ventas.crearClienteModal.comercioCambiadoTexto'), 'warning');
      return;
    }
    this.onUsernameBlur();
    if (this.formulario.invalid) {
      this.pestana = 0;
      this.marcarControlesComoTocados();
      const faltantes = this.getCamposFaltantes();
      const lista = faltantes.map(f => `• ${f}`).join('<br>');
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.camposIncompletos'),
        html: `${this.translate.instant('ventas.crearClienteModal.camposIncompletosTexto')}<br><br>${lista}`,
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }

    if (this.permiteExtras && this.contactoPendiente) {
      this.pestana = 1;
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.contactoPendiente'),
        text: this.translate.instant('ventas.crearClienteModal.contactoPendienteTexto'),
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    if (this.permiteExtras && this.entregaPendiente) {
      this.pestana = 2;
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.direccionPendiente'),
        text: this.translate.instant('ventas.crearClienteModal.direccionPendienteTexto'),
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    if (this.permiteExtras && this.perfilPendiente) {
      this.pestana = 3;
      Swal.fire({
        title: this.translate.instant('ventas.crearClienteModal.perfilPendiente'),
        text: this.translate.instant('ventas.crearClienteModal.perfilPendienteTexto'),
        icon: 'warning',
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return;
    }
    // Una dirección o un perfil completos pero sin confirmar se toman como confirmados.
    if (this.permiteExtras && this.entregaEditando) this.confirmarEntrega();
    if (this.permiteExtras && this.perfilEditando) this.confirmarPerfil();
    if (this.permiteExtras && this.contactoEditando) this.confirmarContacto();
    if (this.permiteExtras && String(this.notaNueva || '').trim()) this.agregarNota();

    const formValue = this.formulario.getRawValue();
    const clienteData: any = {
      ...formValue,
      nombres_completos: this.toTitleCase(formValue.nombres_completos),
      apellidos_completos: this.toTitleCase(formValue.apellidos_completos),
      etiquetas: Array.isArray(formValue.etiquetas)
        ? this.sinEtiquetasRepetidas(formValue.etiquetas.map((e: string) => this.toTitleCase(e)))
        : formValue.etiquetas,
      numero_celular_comprador: formValue.numero_celular_comprador
        ? Number(formValue.numero_celular_comprador)
        : null,
      telefono_fijo: String(formValue.telefono_fijo || '').trim(),
      numero_celular_whatsapp: formValue.numero_celular_whatsapp
        ? Number(formValue.numero_celular_whatsapp)
        : null,
      whatsappUsername: this.limpiarUsername(formValue.whatsappUsername),
    };

    // Ticket 1462: con la bandera y tipo NIT el documento viaja en número + dígito aparte y el servidor lo guarda
    // «base-dv» (solo si lo tocó la persona o al crear; una ficha vieja con «890905047-1» no se reescribe por editar otro campo). En cualquier otro
    // caso `dv` no viaja y el envío es el de siempre.
    if (this.mostrarDv && (!this.isEdit || this.formulario.get('documento')?.dirty)) {
      this.normalizarNit();
      const normal = this.formulario.getRawValue();
      clienteData.documento = String(normal.documento ?? '').trim();
      clienteData.dv = String(normal.dv ?? '').trim();
    } else {
      delete clienteData.dv;
      // Ficha NIT mostrada partida y sin tocar el documento: el documento sigue siendo el guardado («base-dv»).
      if (this.isEdit && this.documentoGuardadoCompleto !== null) clienteData.documento = this.documentoGuardadoCompleto;
    }

    if (this.permiteExtras) {
      // Al crear van los tres arreglos (vacíos si no hay nada). Al editar solo
      // los que el usuario tocó: `clients/edit` es un merge superficial y así
      // no se pisa lo que la pantalla no trajo (ver `tocado`).
      if (!this.isEdit || this.tocado.entrega) clienteData.datosEntrega = this.entregas.map(normalizarEntrega);
      if (!this.isEdit || this.tocado.facturacion) clienteData.datosFacturacionElectronica = this.perfiles.map((p) => ({ ...p }));
      if (!this.isEdit || this.tocado.notas) clienteData.notas = this.notas.map((n) => ({ ...n }));
      if (!this.isEdit || this.tocado.contactos) clienteData.contactos = this.contactos.map((c) => ({ ...c }));
    }

    // Modo borrador: sin persistencia, el caller se queda con el valor.
    if (!this.persist) {
      this.emitirResultado({ cliente: clienteData, action: 'draft' });
      return;
    }

    if (this.isEdit) {
      this.ejecutarEdicion(clienteData);
    } else {
      this.verificarYCrearCliente(clienteData);
    }
  }

  /** Cierra el modal o emite el resultado, según el modo (D-406). */
  private emitirResultado(resultado: ResultadoFormularioCliente): void {
    if (this.modo === 'modal' && this.activeModal) {
      this.activeModal.close(resultado);
      return;
    }
    this.guardado.emit(resultado);
  }

  /** Botón Cancelar / cerrar: cierra el modal o avisa a la pantalla. */
  /** El enlace a «Tipos de cliente» navega por routerLink; aquí solo se cierra el modal para no dejarlo encima. */
  cerrarParaTiposCliente(): void {
    if (this.modo === 'modal' && this.activeModal) {
      this.activeModal.dismiss();
    }
  }

  cerrar(): void {
    if (this.modo === 'modal' && this.activeModal) {
      this.activeModal.dismiss();
      return;
    }
    this.cancelado.emit();
  }

  // ── Persistencia según target (client | corporate) ──────────────────
  //
  // Corporativos NO usa /v1/corporate-clients/create: esa ruta solo escribe la
  // entidad, y el corporativo quedaría sin su doc en `crm_pipeline` (tarjeta
  // huérfana en el kanban). Persiste vía CRM con forceCorporate, que escribe
  // ambos. La búsqueda por documento sí usa corpService (es solo lectura).
  private lookupByDocument(documento: string) {
    return this.target === 'corporate'
      ? this.corpService.getByDocument(documento)
      : this.maestroService.getClientByDocument({ documento });
  }

  /**
   * CrmService atrapa los errores HTTP y emite `{success:false}` por el canal de
   * éxito. Sin esto, un fallo mostraría "¡Cliente creado!" y cerraría el modal.
   */
  private failOnCrmError<T>(source: any) {
    return source.pipe(
      map((res: any) => {
        if (res && res.success === false) {
          throw Object.assign(new Error(res.error || 'crm_persist_failed'), { code: res.code || null });
        }
        return res as T;
      }),
    );
  }

  private persistCreate(clienteData: any) {
    if (!this.canPersist()) return throwError(() => new Error('El comercio activo cambió. Vuelve a abrir el formulario.'));
    if (this.target !== 'corporate') return this.maestroService.createClient(clienteData);
    return this.failOnCrmError<any>(this.crmService.createLead(clienteData, true)).pipe(
      // Normaliza la respuesta del CRM ({success, data:{entityId}}) a la forma
      // que espera crearCliente().
      map((res: any) => ({ cliente: { ...clienteData, cd: res?.data?.entityId } })),
    );
  }

  private persistEdit(payload: any) {
    if (!this.canPersist()) return throwError(() => new Error('El comercio activo cambió. Vuelve a abrir el formulario.'));
    if (this.target !== 'corporate') return this.maestroService.editClient(payload);
    return this.failOnCrmError<any>(this.crmService.updateLead(payload.cd, payload, true));
  }

  /**
   * Ticket 1416: el número de documento de un cliente se puede corregir. Antes
   * de guardar se confirma, porque los pedidos ya creados guardan su propia
   * copia y conservan el documento anterior. El backend rechaza uno repetido.
   *
   * El documento solo viaja si el usuario lo cambió: la ficha puede venir de
   * la copia de un pedido o cotización viejos, y reenviar ese documento
   * revertiría una corrección hecha después.
   */
  private ejecutarEdicion(clienteData: any) {
    const anterior = String(this.clienteData?.documento ?? '').trim();
    const escrito = String(clienteData.documento ?? '').trim();
    // Con la bandera el documento viaja partido (número + `dv`); el servidor lo guarda «base-dv». Se compara y se
    // muestra completo, para no avisar de un cambio de documento cuando solo se tocó el campo sin cambiarlo.
    const nuevo = clienteData.dv && !/-/.test(escrito) ? `${escrito}-${String(clienteData.dv).trim()}` : escrito;
    const cambiado = this.documentoEditable && !!this.formulario.get('documento')?.dirty && nuevo !== anterior && escrito !== anterior;
    if (!cambiado) {
      this.guardarEdicion(clienteData, false);
      return;
    }
    Swal.fire({
      icon: 'warning',
      title: this.translate.instant('ventas.crearClienteModal.cambiarDocumento'),
      html: `<p>${this.translate.instant('ventas.crearClienteModal.cambiarDocumentoDeA', { anterior: this.escaparHtml(anterior || this.translate.instant('ventas.crearClienteModal.sinDocumento')), nuevo: this.escaparHtml(nuevo) })}</p>
             <p>${this.translate.instant('ventas.crearClienteModal.cambiarDocumentoTexto')}</p>`,
      showCancelButton: true,
      confirmButtonText: this.translate.instant('ventas.crearClienteModal.siCambiarlo'),
      cancelButtonText: this.translate.instant('comun.volver'),
      reverseButtons: true,
    }).then((r) => {
      if (r.isConfirmed) this.guardarEdicion(clienteData, true);
    });
  }

  /** Ticket 1416: el documento se corrige solo en clientes con ficha identificada. */
  get documentoEditable(): boolean {
    return this.isEdit && this.target !== 'corporate' && !!(this.clienteData?.cd || this.clienteData?.id);
  }

  private escaparHtml(texto: string): string {
    return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
  }

  private guardarEdicion(clienteData: any, enviarDocumento: boolean, confirmar = false) {
    const payload = { ...clienteData, cd: this.clienteData.cd || this.clienteData.id };
    const enviado = { ...payload };
    if (!enviarDocumento && this.target !== 'corporate') { delete enviado.documento; delete enviado.dv; }
    // `confirmar` como booleano le dice al servidor que esta pantalla sabe mostrar sus avisos (400/409).
    if (this.calidadActiva) enviado.confirmar = confirmar;
    this.persistEdit(enviado).subscribe({
      next: () => {
        this.lookupByDocument(payload.documento).subscribe({
          next: (resultadoLookup: any) => {
            const clienteActualizado = Array.isArray(resultadoLookup)
              ? (resultadoLookup[0] || payload)
              : (resultadoLookup || payload);
            Swal.fire({
              title: this.translate.instant(this.target === 'corporate' ? 'ventas.crearClienteModal.corporativoActualizado' : 'ventas.crearClienteModal.clienteActualizado'),
              text: this.translate.instant('ventas.crearClienteModal.actualizadoTexto', { nombre: `${clienteActualizado.nombres_completos} ${clienteActualizado.apellidos_completos || ''}` }),
              icon: 'success',
              timer: 2500,
              timerProgressBar: true,
              showConfirmButton: false,
              toast: true,
              position: 'top-end'
            });
            this.tocado = { entrega: false, facturacion: false, notas: false, contactos: false };
            this.emitirResultado({ cliente: clienteActualizado, action: 'updated' });
          },
          error: () => {
            this.emitirResultado({ cliente: payload, action: 'updated' });
          }
        });
      },
      error: (err: any) => {
        if (this.manejarErrorCalidad(err, () => this.guardarEdicion(clienteData, enviarDocumento, true))) return;
        if (err?.error?.code === 'DOCUMENT_IN_USE') {
          Swal.fire({
            icon: 'warning',
            title: this.translate.instant('ventas.crearClienteModal.documentoEnUso'),
            text: this.translate.instant('ventas.crearClienteModal.documentoEnUsoTexto', { documento: payload.documento }),
            confirmButtonText: this.translate.instant('comun.entendido'),
          });
          return;
        }
        Swal.fire(this.translate.instant('comun.error'), this.translate.instant(this.target === 'corporate' ? 'ventas.crearClienteModal.errorActualizarCorporativo' : 'ventas.crearClienteModal.errorActualizarCliente'), "error");
      },
    });
  }

  private verificarYCrearCliente(clienteData: any) {
    this.lookupByDocument(clienteData.documento).subscribe({
      next: (res: any) => {
        const esArrayVacio = Array.isArray(res) && res.length === 0;
        if (res && !esArrayVacio) {
          const clienteEncontrado = Array.isArray(res) ? res[0] : res;
          const traeExtras = (clienteData.datosEntrega?.length || 0) + (clienteData.datosFacturacionElectronica?.length || 0) + (clienteData.notas?.length || 0) + (clienteData.contactos?.length || 0) > 0;
          Swal.fire({
            title: this.translate.instant(this.target === 'corporate' ? 'ventas.crearClienteModal.corporativoYaRegistrado' : 'ventas.crearClienteModal.clienteYaRegistrado'),
            html: `<p>${this.translate.instant('ventas.crearClienteModal.documentoYaRegistrado', { documento: clienteData.documento })}</p>
                   <p><strong>${this.translate.instant(this.target === 'corporate' ? 'ventas.crearClienteModal.corporativoDosPuntos' : 'ventas.crearClienteModal.clienteDosPuntos')}</strong> ${clienteEncontrado.nombres_completos} ${clienteEncontrado.apellidos_completos || ""}</p>
                   ${traeExtras ? '<p class="text-muted" style="font-size:0.9em;">' + this.translate.instant('ventas.crearClienteModal.extrasNoGuardados') + '</p>' : ''}`,
            icon: "info",
            confirmButtonText: this.translate.instant('comun.entendido'),
          }).then(() => {
            if (this.modo === 'inline') {
              // En la pantalla el formulario sigue abierto: pasa a editar el existente.
              this.isEdit = true;
              this.clienteData = clienteEncontrado;
              this.cargarArreglos(clienteEncontrado);
              this.cargarEnFormulario(clienteEncontrado);
            }
            this.emitirResultado({ cliente: clienteEncontrado, action: 'existing_found' });
          });
        } else {
          this.crearCliente(clienteData);
        }
      },
      error: () => this.crearCliente(clienteData),
    });
  }

  private crearCliente(clienteData: any, confirmar = false) {
    this.persistCreate(this.calidadActiva ? { ...clienteData, confirmar } : clienteData).subscribe({
      next: (response: any) => {
        // Con la bandera `calidadDatosClientes` el servidor responde también el `cd` de la ficha nueva.
        const soloCd = response && !response.cliente && response.msg === 'added' && response.cd ? { cd: response.cd } : null;
        const clienteCreado = response.cliente || soloCd || response || clienteData;
        Swal.fire({
          title: this.translate.instant(this.target === 'corporate' ? 'ventas.crearClienteModal.corporativoCreado' : 'ventas.crearClienteModal.clienteCreado'),
          text: this.translate.instant('ventas.crearClienteModal.guardadoTexto', { nombre: clienteCreado.nombres_completos || clienteData.nombres_completos }),
          icon: 'success',
          timer: 2500,
          timerProgressBar: true,
          showConfirmButton: false,
          toast: true,
          position: 'top-end'
        });
        const base = { ...clienteData, ...clienteCreado };
        // D-890: si la respuesta trae el documento vacío, no pisa el que se escribió (el formulario pasaba a
        // «Editar cliente» con el documento en blanco y «Campo obligatorio»).
        if (!String(base.documento ?? '').trim()) base.documento = clienteData.documento;
        // Con la bandera el servidor responde solo el `cd`: la ficha completa (categoría y lista de precios del
        // tipo de cliente, empresa, fecha) se relee por documento, igual que sin la bandera.
        if ((base.cd && !soloCd) || this.target === 'corporate') {
          this.emitirResultado({ cliente: base, action: 'created' });
          return;
        }
        // D-406: `clients/create` responde solo {msg:'added'}, sin el id. Se relee
        // por documento para entregar el cliente con su `cd` (venta asistida lo
        // necesita para editarlo después sin crear un duplicado).
        this.lookupByDocument(clienteData.documento).subscribe({
          next: (res: any) => {
            const guardado = Array.isArray(res) ? res[0] : res;
            this.emitirResultado({ cliente: guardado && guardado.documento ? { ...base, ...guardado, documento: String(guardado.documento).trim() || base.documento } : base, action: 'created' });
          },
          error: () => this.emitirResultado({ cliente: base, action: 'created' }),
        });
      },
      error: (err: any) => {
        if (this.manejarErrorCalidad(err, () => this.crearCliente(clienteData, true))) return;
        if (err?.code === 'EXISTE_OTRO_COMERCIAL') {
          Swal.fire({
            icon: 'warning',
            title: this.translate.instant('ventas.crearClienteModal.clienteYaExiste'),
            text: this.translate.instant('ventas.crearClienteModal.clienteDeOtroComercial', { nombre: clienteData.nombres_completos || this.translate.instant('ventas.crearClienteModal.esteCliente') }),
            confirmButtonText: this.translate.instant('comun.entendido'),
          });
          return;
        }
        Swal.fire(this.translate.instant('comun.error'), this.translate.instant(this.target === 'corporate' ? 'ventas.crearClienteModal.errorCrearCorporativo' : 'ventas.crearClienteModal.errorCrearCliente'), "error");
      },
    });
  }

  // ── Avisos del servidor de calidad de datos (ticket 1462, D-667) ───────────────────────────────
  /** Texto de un error o aviso del servidor, en el idioma de la persona; si falta la traducción, el del servidor. */
  private mensajeCalidad(item: { code?: string; mensaje?: string; dvCorrecto?: string; dvCalculado?: string }): string {
    const claves: Record<string, string> = {
      DOCUMENTO_LETRAS: 'calidadDocLetras',
      DOCUMENTO_LONGITUD: 'calidadDocLongitud',
      NIT_DV_INCORRECTO: 'calidadNitDvIncorrecto',
      PARECE_CELULAR: 'calidadPareceCelular',
      NIT_SIN_DV: 'calidadNitSinDv',
      NOMBRE_REPETIDO: 'calidadNombreRepetido',
    };
    const clave = item?.code ? claves[item.code] : '';
    if (!clave) return item?.mensaje || '';
    const completa = `ventas.crearClienteModal.${clave}`;
    const texto = this.translate.instant(completa, { dv: item.dvCorrecto || item.dvCalculado || '' });
    return texto && texto !== completa ? texto : (item.mensaje || '');
  }

  private listaCalidad(items: any[]): string {
    return `<ul class="text-start mb-0">${(items || []).map((i) => `<li>${this.escaparHtml(this.mensajeCalidad(i))}</li>`).join('')}</ul>`;
  }

  /**
   * Respuestas de calidad de datos del servidor (solo con la bandera): documento inválido (400), avisos que se
   * confirman (409 CONFIRMAR, se repite con `confirmar`) y «Este cliente ya existe» (409 CLIENT_EXISTS, con
   * «Usar el existente»). Devuelve true si la respuesta era una de esas y ya se explicó a la persona.
   */
  private manejarErrorCalidad(err: any, reintentarConfirmando: () => void): boolean {
    if (!this.calidadActiva) return false;
    const cuerpo = err?.error;
    const codigo = cuerpo?.code;
    if (codigo === 'DOCUMENTO_INVALIDO') {
      Swal.fire({
        icon: 'error',
        title: this.translate.instant('ventas.crearClienteModal.calidadDocumentoInvalidoTitulo'),
        html: this.listaCalidad(cuerpo.errores),
        confirmButtonText: this.translate.instant('comun.entendido'),
        confirmButtonColor: '#5F3FE0',
      });
      return true;
    }
    if (codigo === 'CONFIRMAR') {
      Swal.fire({
        icon: 'warning',
        title: this.translate.instant('ventas.crearClienteModal.calidadConfirmarTitulo'),
        html: this.listaCalidad(cuerpo.avisos),
        showCancelButton: true,
        confirmButtonText: this.translate.instant('ventas.crearClienteModal.calidadGuardarDeTodosModos'),
        cancelButtonText: this.translate.instant('comun.volver'),
        confirmButtonColor: '#5F3FE0',
        reverseButtons: true,
      }).then((r) => { if (r.isConfirmed) reintentarConfirmando(); });
      return true;
    }
    if (codigo === 'CLIENT_EXISTS' && cuerpo?.cd) {
      Swal.fire({
        icon: 'info',
        title: this.translate.instant('ventas.crearClienteModal.calidadYaExisteTitulo'),
        html: `<p>${this.translate.instant('ventas.crearClienteModal.calidadYaExisteTexto', { nombre: this.escaparHtml(String(cuerpo.nombre || '')) })}</p>`,
        showCancelButton: true,
        confirmButtonText: this.translate.instant('ventas.crearClienteModal.calidadUsarExistente'),
        cancelButtonText: this.translate.instant('comun.volver'),
        confirmButtonColor: '#5F3FE0',
        reverseButtons: true,
      }).then((r) => { if (r.isConfirmed) this.usarClienteExistente(String(cuerpo.cd)); });
      return true;
    }
    return false;
  }

  /** «Usar el existente»: trae la ficha completa y la entrega como si la búsqueda por documento la hubiera encontrado. */
  private usarClienteExistente(cd: string): void {
    this.listaService.obtenerFicha(cd).subscribe({
      next: (ficha: any) => {
        if (!ficha) return;
        this.entregarExistente(ficha);
      },
      error: () => {
        Swal.fire(this.translate.instant('comun.error'), this.translate.instant('ventas.crearClienteModal.calidadNoSePudoAbrir'), 'error');
      },
    });
  }

  private marcarControlesComoTocados() {
    Object.values(this.formulario.controls).forEach(c => c.markAsTouched());
  }
}
