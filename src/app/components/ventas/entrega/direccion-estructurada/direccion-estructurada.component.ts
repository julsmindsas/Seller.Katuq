import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  ElementRef,
  OnDestroy,
} from "@angular/core";
import { FormBuilder, FormGroup, Validators } from "@angular/forms";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { GeocodingService } from "../../../../shared/services/geocoding.service";
import { debounceTime, distinctUntilChanged, Subscription } from "rxjs";
import {
  ColombiaAddressService,
  BarrioInfo,
} from "../../../../shared/services/colombia-address.service";
import { InfoPaises } from "../../../../../Mock/pais-estado-ciudad";
import { DaneCodesService } from "../../../../shared/services/dane-codes.service";
import { MunicipioDane } from "../../../../shared/data/colombia-dane-codes";
import {
  esPuntoValido,
  FuenteUbicacion,
  leerUbicacion,
  pareceEnlace,
} from "../../../../shared/util/ubicacion-enlace.util";
import { normalizarFuente, textoDireccionRespaldo } from "../../../../shared/utils/client-delivery";
import { revisarPuntoEntrega } from "../../../../shared/util/geocoding-validador.util";

/** D-891 (ticket 1773): punto puesto por una persona que quedó lejos de su área y espera confirmación. */
export interface PuntoPorConfirmar {
  lat: number;
  lng: number;
  fuente: FuenteUbicacion;
  enlace: string;
  distanciaKm: number;
  area: string;
}

/** Tipos de dirección del modal. "ubicacion" = sin nomenclatura (D-417, ticket 1203). */
export type TipoDireccion = "urbana" | "manzana" | "rural" | "ubicacion";

@Component({
  selector: "app-direccion-estructurada",
  templateUrl: "./direccion-estructurada.component.html",
  styleUrls: ["./direccion-estructurada.component.scss"],
})
export class DireccionEstructuradaComponent implements OnInit, OnDestroy {
  @Input() direccionActual: string = "";
  @Input() ciudadActual: string = "";
  // Ticket 1136: el barrio/corregimiento y la zona de cobro entran a la
  // geocodificación y definen el área donde debe caer el punto.
  @Input() barrioActual: string = "";
  @Input() zonaCobroActual: string = "";
  // D-417 (ticket 1203): punto que ya tiene la entrega. Si no salió de la
  // geocodificación (lo marcó, pegó o tomó una persona) se respeta: no se
  // vuelve a geocodificar al abrir y no se borra si la geocodificación falla.
  @Input() coordenadasActuales: string = "";
  @Input() fuenteActual: string = "";
  @Input() enlaceActual: string = "";
  @Output() direccionGenerada = new EventEmitter<string>();

  @ViewChild("mapContainer", { static: false }) mapContainer?: ElementRef;

  // D-891: al aparecer el aviso de punto lejano se trae a la vista (el enlace y el GPS
  // se usan con el formulario desplazado y el aviso queda arriba, junto al mapa).
  @ViewChild("avisoPuntoLejano", { static: false }) set avisoPuntoLejano(el: ElementRef | undefined) {
    el?.nativeElement?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }

  direccionForm: FormGroup;

  // Opciones para los selects - Mejorado para Colombia
  tiposVia: string[] = [
    "Calle",
    "Carrera",
    "Avenida",
    "Diagonal",
    "Carretera",
    "Transversal",
    "Circular",
    "Autopista",
    "Bulevar",
    "Circunvalar",
    "Corregimiento",
    "Vereda",
    "Variante",
    "Vía",
    "Kilometro",
    "Troncal",
    "Variante",
    "Anillo Vial",
  ];

  letras: string[] = [
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "Q",
    "R",
    "S",
    "T",
    "U",
    "V",
    "W",
    "X",
    "Y",
    "Z",
    "AA",
    "AB",
    "AC",
    "AD",
    "AE",
    "AF",
    "AG",
    "AH",
    "BA",
    "BB",
    "BC",
    "BD",
    "BE",
    "BF",
    "BG",
    "BH",
    "CA",
    "CB",
    "CC",
    "CD",
    "CE",
    "CF",
    "CG",
    "CH",
    "DA",
    "DB",
    "DC",
    "DD",
    "DE",
    "DF",
    "DG",
    "DH",
    "EA",
    "EB",
    "EC",
    "ED",
    "EE",
    "EF",
    "EG",
    "EH",
    "FA",
    "FB",
    "FC",
    "FD",
    "FE",
    "FF",
    "FG",
    "FH",
    "GA",
    "GB",
    "GC",
    "GD",
    "GE",
    "GF",
    "GG",
    "GH",
    "HA",
    "HB",
    "HC",
    "HD",
    "HE",
    "HF",
    "HG",
    "HH",
  ];
  complementos: string[] = ["Bis", "Este", "Oeste", "Norte", "Sur"];

  // Para nomenclatura rural
  tiposNomenclaturaRural: string[] = [
    "Vereda",
    "Corregimiento",
    "Finca",
    "Parcela",
    "Predio",
    "Hacienda",
    "Granja",
  ];

  // Nomenclatura por manzana (urbanizaciones y conjuntos): "Manzana 36 Casa 26".
  // Ticket 1027 (OH MY STORE): el modal solo armaba Calle/Carrera o rural, así que
  // estas direcciones no se podían registrar y viajaban mal a Cereza y Fullpi.
  tiposInmuebleManzana: string[] = ["Casa", "Lote", "Apartamento", "Interior", "Local"];

  // Propiedades para el mapa
  map: any;
  marker: any;
  leafletLoaded = false;

  // Vista previa de la dirección
  vistaPrevia: string = "";

  // Estado de geocodificación
  geocodificando = false;
  errorGeocodificacion = false;
  mensajeError = "";
  geocodingQuality = 0;
  urlGoogleMaps = '';

  // Coordenadas geocodificadas
  latitud?: string;
  longitud?: string;

  // D-417: de dónde salió el punto y, si se pegó, el enlace original.
  fuenteUbicacion: FuenteUbicacion = "geocodificada";
  enlaceUbicacion = "";
  textoEnlace = "";
  mensajeUbicacion = "";
  obteniendoGps = false;
  // D-891: el punto lejano no se pone hasta que la persona lo confirme.
  puntoPorConfirmar: PuntoPorConfirmar | null = null;
  /** D-892: ciudad para la que se confirmó el punto lejano; si cambia, se vuelve a preguntar. */
  private ciudadConfirmada = "";

  // Nuevas propiedades para el contexto colombiano
  esDireccionRural = false;
  ciudadSeleccionada: string = "";

  // Validación de ciudad
  ciudadValida = false;
  ciudadInvalida = false;
  sugerenciasCiudad: string[] = [];

  // Datos geográficos de Colombia completos
  departamentos: string[] = [];
  municipios: string[] = [];
  departamentoSeleccionado: string = "";
  municipioSeleccionado: string = "";
  
  // Datos completos de Colombia
  datosColombiaCompletos: any[] = [];

  // Suscripciones para liberar en OnDestroy
  private suscripciones: Subscription[] = [];

  // Propiedades para DANE codes
  municipiosDane: MunicipioDane[] = [];
  departamentosDane: string[] = [];

  constructor(
    private fb: FormBuilder,
    public activeModal: NgbActiveModal,
    private geocodingService: GeocodingService,
    private colombiaAddressService: ColombiaAddressService,
    private infoPaises: InfoPaises,
    private daneCodesService: DaneCodesService
  ) {
    // Inicializar datos de Colombia usando DANE codes
    this.inicializarDatosGeograficos();
  }

  ngOnInit(): void {
    this.inicializarFormulario();
    this.cargarPuntoActual();

    // Si hay una dirección actual, intentar parsearla
    if (this.direccionActual) {
      this.intentarParsearDireccion();
    }

    // Suscribirse a cambios en el formulario para actualizar vista previa
    const subscription = this.direccionForm.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe(() => {
        this.actualizarVistaPrevia();
      });

    this.suscripciones.push(subscription);
  }

  ngAfterViewInit(): void {
    // Inicializar el mapa después de que la vista esté lista
    setTimeout(() => {
      this.initMap();
    }, 200);
  }

  ngOnDestroy(): void {
    // Liberar las suscripciones
    this.suscripciones.forEach((sub) => sub.unsubscribe());

    // Destruir el mapa si existe
    this.destroyMap();
  }

  inicializarFormulario(): void {
    this.direccionForm = this.fb.group({
      // Formulario principal urbano
      tipoVia: ["Calle", Validators.required],
      numeroVia: ["", Validators.required],
      letraVia: [""],
      complementoVia: [""],
      numero: ["", Validators.required],
      letraCruce: [""],
      complementoCruce: [""],
      numeroCasa: ["", Validators.required],

      // Ubicación geográfica
      departamento: [""],
      municipio: [""],

      // Ciudad requerida
      ciudad: [this.ciudadActual || "", Validators.required],

      // Tipo de nomenclatura: "urbana" (Calle/Carrera), "manzana" (Manzana/Casa) o "rural".
      // esRural se mantiene sincronizado para no tocar el contrato de salida del modal.
      tipoNomenclatura: ["urbana"],

      // Formulario por manzana (alternativo)
      manzana: [""],
      tipoInmueble: ["Casa"],
      numeroInmueble: [""],
      etapa: [""],
      urbanizacion: [""],

      // Formulario rural (alternativo)
      esRural: [false],
      tipoNomenclaturaRural: ["Vereda"],
      nombreRural: [""],
      referencias: [""],

      // Coordenadas
      coordenadas: [""],
    });

    // Configurar ciudad inicial
    if (this.ciudadActual) {
      this.ciudadSeleccionada = this.ciudadActual;
    }

    // Suscribirse a cambios en el tipo de dirección (urbana/manzana/rural)
    this.direccionForm.get("tipoNomenclatura")?.valueChanges.subscribe((tipo) => {
      const esRural = tipo === "rural";
      this.esDireccionRural = esRural;
      if (this.direccionForm.get("esRural")?.value !== esRural) {
        this.direccionForm.get("esRural")?.setValue(esRural, { emitEvent: false });
      }
      this.actualizarValidadores();
    });

    // Suscribirse a cambios en la ciudad
    this.suscripciones.push(this.direccionForm.get("ciudad")!.valueChanges.subscribe((ciudad) => {
      this.ciudadSeleccionada = ciudad;
    }));
    // D-891: sin punto todavía, el mapa sigue a la ciudad escrita.
    this.suscripciones.push(this.direccionForm.get("ciudad")!.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => {
        if (!esPuntoValido(this.latitud, this.longitud) && !this.puntoPorConfirmar) {
          this.centrarEnArea();
        }
      }));

    // Actualizar la vista previa inicial
    this.actualizarVistaPrevia();
  }

  // Intenta parsear una dirección existente para llenar el formulario - Mejorado para Colombia
  intentarParsearDireccion(): void {
    if (!this.direccionActual) return;

    try {
      const direccion = this.direccionActual.trim();

      // Detectar si es dirección rural
      const esRural =
        /^(Vereda|Corregimiento|Finca|Parcela|Predio|Hacienda|Granja)\s+/i.test(
          direccion,
        );

      const esManzana = /^(Manzana|Mz\.?)\s*[A-Z0-9]/i.test(direccion);
      const esUrbana = /^(Calle|Carrera|Avenida|Diagonal|Carretera|Transversal|Circular|Autopista|Bulevar|Circunvalar|Variante|V[ií]a|Kil[oó]metro|Troncal|Anillo Vial|Cl|Cra|Kr|Av|Dg|Tv)\b/i.test(direccion);

      // D-417: una entrega con punto protegido y sin nomenclatura reconocible
      // ("Finca El Lago, vía Yumbo" o "Ubicación: 3.58, -76.49") se abre en
      // el modo "Solo ubicación" con su referencia.
      if (this.puntoProtegido() && !esRural && !esManzana && !esUrbana) {
        this.direccionForm.get("tipoNomenclatura")?.setValue("ubicacion");
        if (!/^Ubicaci[oó]n:/i.test(direccion)) {
          this.direccionForm.get("referencias")?.setValue(direccion);
        }
        this.actualizarVistaPrevia();
        return;
      }

      if (esRural) {
        this.parsearDireccionRural(direccion);
      } else if (esManzana) {
        this.parsearDireccionManzana(direccion);
      } else {
        this.parsearDireccionUrbana(direccion);
      }

      // Intentar geocodificar la dirección para obtener las coordenadas.
      // D-417: un punto puesto por una persona no se recalcula al abrir.
      if (!this.puntoProtegido()) {
        this.geocodificarDireccion();
      }
    } catch (error) {
      console.error("Error al parsear la dirección:", error);
    }
  }

  // Parsea una dirección urbana colombiana
  private parsearDireccionUrbana(direccion: string): void {
    // Patrones mejorados para Colombia - más flexibles
    const patronCompleto = /^(Calle|Carrera|Avenida|Diagonal|Transversal|Circular|Autopista|Vía|Kilometro|Troncal|Variante|Anillo Vial)\s+(\d+)(?:\s*([A-Z]{1,2}))?(?:\s+(Bis|Norte|Sur|Este|Oeste))?\s*(?:#\s*)?(\d+)(?:\s*([A-Z]{1,2}))?(?:\s+(Bis|Norte|Sur|Este|Oeste))?\s*(?:-\s*|\s+CASA\s+|\s+)(.+?)(?:\s*,.*)?$/i;
    
    const matchCompleto = direccion.match(patronCompleto);
    
    if (matchCompleto) {
      // Vía principal
      this.direccionForm.get("tipoVia")?.setValue(matchCompleto[1]);
      this.direccionForm.get("numeroVia")?.setValue(matchCompleto[2]);
      
      if (matchCompleto[3]) {
        this.direccionForm.get("letraVia")?.setValue(matchCompleto[3].toUpperCase());
      }
      
      if (matchCompleto[4]) {
        this.direccionForm.get("complementoVia")?.setValue(matchCompleto[4]);
      }
      
      // Cruce
      if (matchCompleto[5]) {
        this.direccionForm.get("numero")?.setValue(matchCompleto[5]);
      }
      
      if (matchCompleto[6]) {
        this.direccionForm.get("letraCruce")?.setValue(matchCompleto[6].toUpperCase());
      }
      
      if (matchCompleto[7]) {
        this.direccionForm.get("complementoCruce")?.setValue(matchCompleto[7]);
      }
      
      // Número de casa - extraer solo números si hay texto adicional
      if (matchCompleto[8]) {
        let numeroCasa = matchCompleto[8].trim();
        // Extraer números del texto (ej: "160 CASA 119" -> "160")
        const soloNumeros = numeroCasa.match(/^\d+/);
        if (soloNumeros) {
          numeroCasa = soloNumeros[0];
        }
        this.direccionForm.get("numeroCasa")?.setValue(numeroCasa);
      }
    } else {
      // Intentar parseo alternativo para casos más complejos
      this.parseoAlternativo(direccion);
    }

    // Establecer valores por defecto si falta información requerida
    this.establecerValoresPorDefecto();
  }

  // Método de parseo alternativo para direcciones complejas
  private parseoAlternativo(direccion: string): void {
    // Buscar elementos básicos por separado
    const tipoVia = direccion.match(/^(Calle|Carrera|Avenida|Diagonal|Transversal|Circular|Autopista|Vía|Kilometro|Troncal|Variante|Anillo Vial)/i);
    const numeroVia = direccion.match(/(?:Calle|Carrera|Avenida|Diagonal|Transversal|Circular|Autopista|Vía|Kilometro|Troncal|Variante|Anillo Vial)\s+(\d+)/i);
    const letraVia = direccion.match(/(?:Calle|Carrera|Avenida|Diagonal|Transversal|Circular|Autopista|Vía|Kilometro|Troncal|Variante|Anillo Vial)\s+\d+\s*([A-Z]{1,2})/i);
    const numeroCruce = direccion.match(/\s(\d+)(?:[A-Z]{0,2})?\s*(?:CASA|\-|$)/i);
    const letraCruce = direccion.match(/\s\d+([A-Z]{1,2})\s*(?:CASA|\-|$)/i);
    const numeroCasa = direccion.match(/(?:CASA\s+|\-\s*)(\d+)/i);

    if (tipoVia) this.direccionForm.get("tipoVia")?.setValue(tipoVia[1]);
    if (numeroVia) {
      this.direccionForm.get("numeroVia")?.setValue(numeroVia[1]);
    } else if (tipoVia && this.viaAdmiteNombre(tipoVia[1])) {
      // Ticket 1144: "Avenida Principal Aguaclara #26-96" → la vía es un nombre:
      // lo que va entre el tipo de vía y el primer número de cruce.
      const nombreVia = direccion.match(
        /^(?:Avenida|Autopista|Vía|Circunvalar|Bulevar|Carretera|Variante|Troncal|Anillo Vial)\s+([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ .'-]*?)\s*(?:#|\s)\s*\d+/i,
      );
      if (nombreVia) this.direccionForm.get("numeroVia")?.setValue(nombreVia[1].trim());
    }
    if (letraVia) this.direccionForm.get("letraVia")?.setValue(letraVia[1].toUpperCase());
    if (numeroCruce) this.direccionForm.get("numero")?.setValue(numeroCruce[1]);
    if (letraCruce) this.direccionForm.get("letraCruce")?.setValue(letraCruce[1].toUpperCase());
    if (numeroCasa) this.direccionForm.get("numeroCasa")?.setValue(numeroCasa[1]);
  }

  // Parsea una dirección por manzana: "Manzana 36 Casa 26 Etapa 2 Urbanización Corales"
  // (también acepta las abreviaturas Mz / Cs / Lt / Apto / Int / Urb con que suelen dictarla).
  private parsearDireccionManzana(direccion: string): void {
    const patron =
      /^(?:Manzana|Mz\.?)\s*([A-Z0-9]+)\s+(Casa|Cs\.?|Lote|Lt\.?|Apartamento|Apto\.?|Interior|Int\.?|Local)\s*([A-Z0-9-]+)(?:\s+Etapa\s+([A-Z0-9]+))?(?:\s+(?:Urbanizaci[oó]n|Urb\.?|Conjunto)\s+(.+?))?\s*$/i;
    const m = direccion.match(patron);
    if (!m) {
      // Empieza por "Manzana" pero no se entiende del todo: al menos abrir el modo
      // correcto para que la asesora complete, en vez de mostrarle Calle/Carrera vacío.
      this.direccionForm.get("tipoNomenclatura")?.setValue("manzana");
      return;
    }

    const inmueble: Record<string, string> = {
      cs: "Casa", lt: "Lote", apto: "Apartamento", int: "Interior",
    };
    const tipoCrudo = m[2].replace(".", "").toLowerCase();
    const tipoInmueble =
      inmueble[tipoCrudo] ||
      this.tiposInmuebleManzana.find((t) => t.toLowerCase() === tipoCrudo) ||
      "Casa";

    this.direccionForm.patchValue({
      tipoNomenclatura: "manzana",
      manzana: m[1].toUpperCase(),
      tipoInmueble,
      numeroInmueble: m[3].toUpperCase(),
      etapa: (m[4] || "").toUpperCase(),
      urbanizacion: (m[5] || "").trim(),
    });
  }

  // Parsea una dirección rural colombiana
  private parsearDireccionRural(direccion: string): void {
    const patronRural =
      /^(Vereda|Corregimiento|Finca|Parcela|Predio|Hacienda|Granja)\s+([^-]+)(?:\s*-\s*(.+))?/i;

    const matchRural = direccion.match(patronRural);
    if (matchRural) {
      this.direccionForm.get("tipoNomenclatura")?.setValue("rural");
      this.direccionForm.get("esRural")?.setValue(true, { emitEvent: false });
      this.direccionForm.get("tipoNomenclaturaRural")?.setValue(matchRural[1]);
      this.direccionForm.get("nombreRural")?.setValue(matchRural[2].trim());

      if (matchRural[3]) {
        this.direccionForm.get("referencias")?.setValue(matchRural[3].trim());
      }
    }
  }

  // Establece valores por defecto para campos requeridos
  private establecerValoresPorDefecto(): void {
    if (!this.direccionForm.get("numeroVia")?.value) {
      this.direccionForm.get("numeroVia")?.setValue("");
    }

    if (!this.direccionForm.get("numero")?.value) {
      this.direccionForm.get("numero")?.setValue("");
    }

    if (!this.direccionForm.get("numeroCasa")?.value) {
      this.direccionForm.get("numeroCasa")?.setValue("");
    }
  }

  // Actualiza la vista previa de la dirección - Mejorado para Colombia
  actualizarVistaPrevia(): void {
    if (!this.direccionForm) return;

    const form = this.direccionForm.value;

    // D-417: solo ubicación → la referencia o "Ubicación: lat, lng".
    if (form.tipoNomenclatura === "ubicacion") {
      this.vistaPrevia =
        textoDireccionRespaldo({ referencias: form.referencias, latitud: this.latitud, longitud: this.longitud }) ||
        "Marca la ubicación de entrega en el mapa";
      return;
    }

    // Si es dirección rural
    if (form.esRural) {
      let direccionRural = "";
      if (form.tipoNomenclaturaRural && form.nombreRural) {
        direccionRural = `${form.tipoNomenclaturaRural} ${form.nombreRural}`;
        if (form.referencias) {
          direccionRural += ` - ${form.referencias}`;
        }
      } else {
        direccionRural = "Completa la información rural para ver la dirección";
      }
      this.vistaPrevia = direccionRural;
      return;
    }

    // Dirección por manzana, en forma canónica: "Manzana 36 Casa 26 Etapa 2 Urbanización Corales"
    if (form.tipoNomenclatura === "manzana") {
      if (!form.manzana || !form.numeroInmueble) {
        this.vistaPrevia = "Completa el formulario para ver la dirección";
        return;
      }
      let direccionManzana =
        `Manzana ${String(form.manzana).trim().toUpperCase()} ` +
        `${form.tipoInmueble || "Casa"} ${String(form.numeroInmueble).trim().toUpperCase()}`;
      if (form.etapa) {
        direccionManzana += ` Etapa ${String(form.etapa).trim().toUpperCase()}`;
      }
      if (form.urbanizacion) {
        direccionManzana += ` Urbanización ${String(form.urbanizacion).trim()}`;
      }
      this.vistaPrevia = direccionManzana;
      return;
    }

    // Validar campos requeridos para dirección urbana
    if (!form.tipoVia || !form.numeroVia || !form.numero || !form.numeroCasa) {
      this.vistaPrevia = "Completa el formulario para ver la dirección";
      return;
    }

    // Construir dirección urbana colombiana en formato canónico: Carrera 41A #30C-56
    let direccion = `${form.tipoVia} ${form.numeroVia}`;

    if (form.letraVia) {
      direccion += form.letraVia; // sin espacio: "Carrera 41A"
    }

    if (form.complementoVia) {
      direccion += ` ${form.complementoVia}`;
    }

    direccion += ` #${form.numero}`; // sin espacio tras #: "#30"

    if (form.letraCruce) {
      direccion += form.letraCruce; // sin espacio: "#30C"
    }

    if (form.complementoCruce) {
      direccion += ` ${form.complementoCruce}`;
    }

    direccion += `-${form.numeroCasa}`; // guion pegado: "#30C-56"

    this.vistaPrevia = direccion;
  }

  // Actualiza validadores según el tipo de dirección (urbana/rural)
  actualizarValidadores(): void {
    const tipo = this.direccionForm.get("tipoNomenclatura")?.value || "urbana";
    const esRural = tipo === "rural";
    const esManzana = tipo === "manzana";
    const esUbicacion = tipo === "ubicacion";

    // Campos de manzana: solo obligatorios en su modo
    const validadoresManzana = esManzana ? [Validators.required] : [];
    this.direccionForm.get("manzana")?.setValidators(validadoresManzana);
    this.direccionForm.get("numeroInmueble")?.setValidators(validadoresManzana);

    if (esUbicacion) {
      // D-417: sin nomenclatura; ciudad y punto se validan aparte.
      ["tipoVia", "numeroVia", "numero", "numeroCasa", "tipoNomenclaturaRural", "nombreRural", "manzana", "numeroInmueble"]
        .forEach((k) => this.direccionForm.get(k)?.clearValidators());
    } else if (esManzana) {
      // Ni urbanos ni rurales aplican
      ["tipoVia", "numeroVia", "numero", "numeroCasa", "tipoNomenclaturaRural", "nombreRural"]
        .forEach((k) => this.direccionForm.get(k)?.clearValidators());
    } else if (esRural) {
      // Validadores para dirección rural
      this.direccionForm
        .get("tipoNomenclaturaRural")
        ?.setValidators([Validators.required]);
      this.direccionForm
        .get("nombreRural")
        ?.setValidators([Validators.required]);

      // Remover validadores urbanos
      this.direccionForm.get("tipoVia")?.clearValidators();
      this.direccionForm.get("numeroVia")?.clearValidators();
      this.direccionForm.get("numero")?.clearValidators();
      this.direccionForm.get("numeroCasa")?.clearValidators();
    } else {
      // Validadores para dirección urbana
      this.direccionForm.get("tipoVia")?.setValidators([Validators.required]);
      this.direccionForm.get("numeroVia")?.setValidators([Validators.required]);
      this.direccionForm.get("numero")?.setValidators([Validators.required]);
      this.direccionForm
        .get("numeroCasa")
        ?.setValidators([Validators.required]);

      // Remover validadores rurales
      this.direccionForm.get("tipoNomenclaturaRural")?.clearValidators();
      this.direccionForm.get("nombreRural")?.clearValidators();
    }

    // Actualizar validez de todos los campos
    Object.keys(this.direccionForm.controls).forEach((key) => {
      this.direccionForm.get(key)?.updateValueAndValidity();
    });
  }

  // Ticket 1144: vías que en Colombia suelen identificarse por nombre y no por número
  // (Avenida El Dorado, Autopista Norte, Vía Las Palmas, Circunvalar...).
  private static readonly VIAS_CON_NOMBRE = [
    "Avenida", "Autopista", "Vía", "Circunvalar", "Bulevar", "Carretera",
    "Variante", "Troncal", "Anillo Vial",
  ];

  viaAdmiteNombre(tipoVia: string): boolean {
    return DireccionEstructuradaComponent.VIAS_CON_NOMBRE.some(
      (v) => v.toLowerCase() === String(tipoVia || "").trim().toLowerCase(),
    );
  }

  // Valida una dirección colombiana específica
  validarDireccionColombiana(): boolean {
    const form = this.direccionForm.value;

    // Validación básica simplificada y más permisiva
    if (form.tipoNomenclatura === "ubicacion") {
      if (!esPuntoValido(this.latitud, this.longitud)) {
        this.mensajeError = "Marca la ubicación en el mapa, pega un enlace de Google Maps o usa tu ubicación";
        return false;
      }
    } else if (form.tipoNomenclatura === "manzana") {
      if (!form.manzana || !form.numeroInmueble) {
        this.mensajeError = "Indica la manzana y el número de casa, lote o apartamento";
        return false;
      }
      if (!/^[A-Z0-9]{1,6}$/i.test(String(form.manzana).trim())) {
        this.mensajeError = "La manzana debe ser un número o código corto (ej: 36, 12A, K)";
        return false;
      }
      if (!/^[A-Z0-9-]{1,8}$/i.test(String(form.numeroInmueble).trim())) {
        this.mensajeError = "El número de casa/lote/apto debe ser un código corto (ej: 26, 26B, 4-2)";
        return false;
      }
      if (form.etapa && !/^[A-Z0-9]{1,6}$/i.test(String(form.etapa).trim())) {
        this.mensajeError = "La etapa debe ser un número o código corto";
        return false;
      }
    } else if (form.esRural) {
      // Validación rural
      if (!form.tipoNomenclaturaRural || !form.nombreRural) {
        this.mensajeError = "Completa el tipo y nombre de la ubicación rural";
        return false;
      }
    } else {
      // Validación urbana
      if (!form.tipoVia || !form.numeroVia || !form.numero || !form.numeroCasa) {
        this.mensajeError = "Completa los campos obligatorios de la dirección urbana";
        return false;
      }

      // Validar que los números sean válidos. Ticket 1144: la vía principal puede
      // tener nombre en vez de número ("Avenida Principal Aguaclara 26-96",
      // "Avenida El Dorado 68-50"); el cruce y la casa siguen siendo numéricos.
      const viaConNombre = this.viaAdmiteNombre(form.tipoVia);
      const numeroViaValido = viaConNombre
        ? /^[A-Z0-9ÁÉÍÓÚÜÑ][A-Z0-9ÁÉÍÓÚÜÑ .'-]{0,49}$/i.test(String(form.numeroVia).trim())
        : /^\d+$/.test(form.numeroVia);
      if (!numeroViaValido) {
        this.mensajeError = viaConNombre
          ? "El nombre o número de la vía solo admite letras, números, espacios, puntos y guiones"
          : "Los números de vía, cruce y casa deben ser valores numéricos";
        return false;
      }
      if (!/^\d+$/.test(form.numero) || !/^\d+$/.test(form.numeroCasa)) {
        this.mensajeError = "Los números de cruce y casa deben ser valores numéricos";
        return false;
      }

      // Validar letras si están presentes (más permisivo)
      if (form.letraVia && !/^[A-Z]{1,2}$/i.test(form.letraVia)) {
        this.mensajeError = "La letra de vía debe ser una o dos letras";
        return false;
      }

      if (form.letraCruce && !/^[A-Z]{1,2}$/i.test(form.letraCruce)) {
        this.mensajeError = "La letra de cruce debe ser una o dos letras";
        return false;
      }
    }

    // Validar ciudad
    if (!form.ciudad || form.ciudad.trim().length < 2) {
      this.mensajeError = "Ingresa una ciudad válida";
      return false;
    }

    return true;
  }

  // Geocodifica la dirección actual. Devuelve una promesa que SIEMPRE resuelve
  // (nunca rechaza). Ticket 1136: va en modo "dirección de entrega": todo
  // resultado se valida contra el barrio/corregimiento y la zona, no hay
  // respaldo al centroide de la ciudad y, si ningún proveedor ubica la
  // dirección con confianza, las coordenadas quedan VACÍAS y se pide marcar el
  // punto en el mapa (generarDireccion() no cierra sin coordenadas).
  geocodificarDireccion(): Promise<void> {
    // Solo geocodificar si el formulario es válido y hay una ciudad.
    // D-417: en "Solo ubicación" no hay dirección que geocodificar.
    if (
      this.tipoNomenclatura === "ubicacion" ||
      !this.direccionForm.valid ||
      !this.direccionForm.get("ciudad")?.value
    ) {
      return Promise.resolve();
    }

    this.geocodificando = true;
    this.errorGeocodificacion = false;

    const direccion = this.vistaPrevia;
    const ciudad = this.direccionForm.get("ciudad")?.value;
    const opciones = {
      barrio: this.barrioActual || "",
      zonaCobro: this.zonaCobroActual || "",
      direccionEntrega: true,
    };

    return new Promise<void>((resolve) => {
      this.geocodingService.geocodeDireccion(direccion, ciudad, opciones).subscribe({
        next: (respuesta) => {
          this.geocodificando = false;
          this.geocodingQuality = respuesta.quality;

          // Guardar coordenadas
          this.latitud = respuesta.latitud;
          this.longitud = respuesta.longitud;
          this.fuenteUbicacion = "geocodificada";
          this.enlaceUbicacion = "";
          this.puntoPorConfirmar = null;

          // Construir URL de verificación en Google Maps
          const ciudad = this.direccionForm.get('ciudad')?.value || '';
          const query = encodeURIComponent(`${this.vistaPrevia}, ${ciudad}, Colombia`);
          this.urlGoogleMaps = `https://www.google.com/maps/search/?api=1&query=${query}`;

          // Actualizar el campo de coordenadas
          this.direccionForm
            .get("coordenadas")
            ?.setValue(`${this.latitud}, ${this.longitud}`);

          // Actualizar el marcador en el mapa
          this.actualizarMarcador();

          if (respuesta.quality < 70) {
            this.errorGeocodificacion = true;
            this.mensajeError =
              "Las coordenadas pueden no ser exactas. Verifica y ajusta la ubicación en el mapa.";
          }
          resolve();
        },
        error: (error) => {
          console.error("Error al geocodificar:", error);
          this.geocodificando = false;
          this.errorGeocodificacion = true;
          // Ticket 1136: sin resultado confiable no se deja ningún punto puesto.
          // Las coordenadas anteriores (si las había) podían ser el error que
          // estamos evitando; el usuario marca el punto en el mapa.
          // D-417: salvo que el punto lo haya puesto una persona: ese se conserva.
          if (!this.puntoProtegido()) {
            this.latitud = "";
            this.longitud = "";
            this.direccionForm.get("coordenadas")?.setValue("");
            // D-891: sin punto, el mapa queda en la ciudad para marcarlo ahí.
            if (!this.puntoPorConfirmar) {
              this.quitarMarcador();
              this.centrarEnArea();
            }
          }
          const code = error?.code;
          this.mensajeError = code === "DIRECCION_INVALIDA"
            ? "Escribe la dirección real antes de ubicarla."
            : code === "SIN_RESULTADO_CONFIABLE"
              ? "No encontramos esta dirección con confianza en el mapa. Haz clic en el mapa sobre el punto exacto de entrega para continuar."
              : "No se pudo obtener la ubicación. Verifica la dirección o márcala en el mapa.";
          const ciudad = this.direccionForm.get('ciudad')?.value || '';
          const query = encodeURIComponent(`${this.vistaPrevia}, ${ciudad}, Colombia`);
          this.urlGoogleMaps = `https://www.google.com/maps/search/?api=1&query=${query}`;
          resolve();
        },
      });
    });
  }

  // Inicializa el mapa de Leaflet
  async initMap() {
    if (this.leafletLoaded) return;
    if (!(window as any).L) {
      await this.loadLeaflet();
    }

    this.leafletLoaded = true;
    const L = (window as any).L;

    if (!this.mapContainer) return;

    // Crear el mapa con una vista inicial de Colombia
    this.map = L.map(this.mapContainer.nativeElement).setView(
      [4.6097, -74.0817],
      6,
    );

    // Añadir la capa de OpenStreetMap
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    }).addTo(this.map);

    // Manejar clics en el mapa para actualizar coordenadas manualmente.
    // D-417: un punto marcado a mano no se vuelve a geocodificar.
    // D-891: si queda lejos de su área, espera confirmación.
    this.map.on("click", (e: any) => {
      const { lat, lng } = e.latlng;
      this.mensajeUbicacion = "";
      this.proponerPunto(lat, lng, "manual", "", false);
    });

    // Si ya hay coordenadas, mostrar el marcador; si no, abrir en la ciudad (D-891)
    if (this.latitud && this.longitud) {
      this.actualizarMarcador();
    } else {
      this.centrarEnArea();
    }
  }

  // ── D-891 (ticket 1773): el punto puesto a mano se revisa contra su área ──

  /** Barrio, zona y ciudad con los que se decide el área esperada de la entrega. */
  private contextoArea(): { barrio: string; zonaCobro: string; ciudad: string } {
    return {
      barrio: this.barrioActual || "",
      zonaCobro: this.zonaCobroActual || "",
      ciudad: this.direccionForm?.get("ciudad")?.value || this.ciudadActual || "",
    };
  }

  /** Centra el mapa en el corregimiento, el municipio o la ciudad. Sin área conocida no se mueve. */
  centrarEnArea(): void {
    if (!this.map) return;
    const { area } = revisarPuntoEntrega(null, null, this.contextoArea());
    if (!area) return;
    this.map.setView([area.lat, area.lng], area.origen === "catalogo" ? 14 : 12);
  }

  /**
   * Toda entrada de un punto puesto por una persona (clic, enlace o GPS) pasa por acá.
   * Dentro del área se pone de una vez; lejos queda en espera con un marcador
   * provisional y el punto anterior (si había) no se toca hasta confirmar.
   */
  private proponerPunto(lat: number, lng: number, fuente: FuenteUbicacion, enlace = "", centrar = true): void {
    const revision = revisarPuntoEntrega(lat, lng, this.contextoArea());
    if (!revision.lejano) {
      this.puntoPorConfirmar = null;
      this.ponerPunto(lat, lng, fuente, enlace, centrar);
      return;
    }
    this.puntoPorConfirmar = {
      lat, lng, fuente, enlace,
      distanciaKm: Math.round(revision.distanciaKm!),
      area: revision.area!.nombre,
    };
    this.moverMarcador(lat, lng, centrar);
  }

  /** "Sí, es aquí": el punto lejano se acepta y queda como «confirmada» para que Despachos lo pinte (D-892). */
  confirmarPuntoLejano(): void {
    const p = this.puntoPorConfirmar;
    if (!p) return;
    this.puntoPorConfirmar = null;
    this.mensajeError = "";
    this.ciudadConfirmada = this.contextoArea().ciudad;
    this.ponerPunto(p.lat, p.lng, "confirmada", p.enlace, false);
  }

  /**
   * D-892: antes de aplicar, el punto de una persona se compara con la ciudad final (pudo cambiar después de
   * marcarlo, o venir lejano de antes). Lejos y sin confirmar para esa ciudad, vuelve a preguntar.
   */
  private faltaConfirmarPunto(): boolean {
    if (!this.puntoProtegido()) return false;
    const confirmada = this.fuenteUbicacion === "confirmada";
    if (confirmada && this.mismoMunicipio(this.ciudadConfirmada, this.contextoArea().ciudad)) return false;
    this.proponerPunto(
      Number(this.latitud), Number(this.longitud),
      confirmada ? "manual" : this.fuenteUbicacion, this.enlaceUbicacion, false,
    );
    return !!this.puntoPorConfirmar;
  }

  /** "Corregir el punto": se descarta; vuelve el punto anterior o, si no había, el mapa va a la ciudad. */
  corregirPuntoLejano(): void {
    this.puntoPorConfirmar = null;
    this.mensajeError = "";
    if (esPuntoValido(this.latitud, this.longitud)) {
      this.actualizarMarcador();
    } else {
      this.quitarMarcador();
      this.centrarEnArea();
    }
  }

  private moverMarcador(lat: number, lng: number, centrar: boolean): void {
    if (!this.map) return;
    const L = (window as any).L;
    if (this.marker) {
      this.marker.setLatLng([lat, lng]);
    } else {
      this.marker = L.marker([lat, lng]).addTo(this.map);
    }
    if (centrar) {
      this.map.setView([lat, lng], 15);
    }
  }

  private quitarMarcador(): void {
    if (this.map && this.marker) {
      this.map.removeLayer(this.marker);
      this.marker = null;
    }
  }

  // Actualiza la posición del marcador en el mapa
  actualizarMarcador(): void {
    if (!this.map || !this.latitud || !this.longitud) return;

    const L = (window as any).L;
    const lat = parseFloat(this.latitud);
    const lng = parseFloat(this.longitud);

    if (this.marker) {
      this.marker.setLatLng([lat, lng]);
    } else {
      this.marker = L.marker([lat, lng]).addTo(this.map);
    }

    // Centrar el mapa en el marcador
    this.map.setView([lat, lng], 15);
  }

  // Limpia recursos del mapa
  destroyMap() {
    if (this.map) {
      this.map.remove();
      this.map = null;
      this.marker = null;
      this.leafletLoaded = false;
    }
  }

  // Carga las bibliotecas de Leaflet
  loadLeaflet(): Promise<void> {
    return new Promise((resolve) => {
      // Cargar CSS de Leaflet
      const leafletCss = document.createElement("link");
      leafletCss.rel = "stylesheet";
      leafletCss.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(leafletCss);

      // Cargar JS de Leaflet
      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = () => resolve();
      document.body.appendChild(script);
    });
  }

  // Genera una dirección estructurada y cierra el modal.
  // Las coordenadas son obligatorias: si el usuario confirma sin haber buscado
  // coordenadas manualmente (botón o clic en el mapa), se geocodifica acá mismo
  // antes de cerrar — así el campo nunca queda vacío/undefined en el backend.
  async generarDireccion(): Promise<void> {
    if (!this.validarDireccionColombiana()) {
      this.mensajeError =
        "Por favor revisa los datos ingresados. Algunos campos contienen información inválida.";
      return;
    }

    this.actualizarVistaPrevia();

    // D-891: un punto lejano sin confirmar no deja cerrar (ni se cierra con el punto anterior).
    if (this.puntoPorConfirmar || this.faltaConfirmarPunto()) {
      this.mensajeError = "Confirma o corrige el punto marcado en el mapa antes de continuar.";
      return;
    }

    if (!this.direccionForm.get("coordenadas")?.value && this.tipoNomenclatura !== "ubicacion") {
      await this.geocodificarDireccion();
    }

    if (!this.direccionForm.get("coordenadas")?.value) {
      this.mensajeError =
        "No se pudieron obtener las coordenadas de la dirección. Intenta buscarlas de nuevo o marca un punto en el mapa antes de confirmar.";
      return;
    }

    // Preparar datos básicos para Colombia
    const datosCompletos = {
      direccion: this.vistaPrevia,
      coordenadas: this.direccionForm.get("coordenadas")?.value,
      esRural: this.direccionForm.get("esRural")?.value,
      ciudad: this.direccionForm.get("ciudad")?.value,
      // Ticket 1046: el departamento ya se resolvía aquí pero no se devolvía.
      departamento: this.departamentoSeleccionado || this.direccionForm.get("departamento")?.value || "",
      referencias: this.direccionForm.get("referencias")?.value,
      // D-417: el punto por separado, su origen y el enlace pegado (si lo hubo).
      latitud: this.latitud || "",
      longitud: this.longitud || "",
      fuenteUbicacion: this.fuenteUbicacion,
      enlaceUbicacion: this.enlaceUbicacion,
      // Datos estructurados para facilitar posteriores usos
      estructura: this.obtenerEstructuraDireccion(),
    };

    this.direccionGenerada.emit(this.vistaPrevia);
    this.activeModal.close(datosCompletos);
  }

  // Obtiene la estructura detallada de la dirección para fácil acceso a sus partes
  private obtenerEstructuraDireccion(): any {
    const form = this.direccionForm.value;

    if (form.tipoNomenclatura === "ubicacion") {
      return { tipo: "ubicacion", referencias: String(form.referencias || "").trim() };
    }

    if (form.tipoNomenclatura === "manzana") {
      return {
        tipo: "manzana",
        manzana: String(form.manzana || "").trim().toUpperCase(),
        tipoInmueble: form.tipoInmueble || "Casa",
        numeroInmueble: String(form.numeroInmueble || "").trim().toUpperCase(),
        etapa: String(form.etapa || "").trim().toUpperCase(),
        urbanizacion: String(form.urbanizacion || "").trim(),
      };
    }

    if (form.esRural) {
      return {
        tipo: "rural",
        nomenclaturaRural: form.tipoNomenclaturaRural,
        nombre: form.nombreRural,
        referencias: form.referencias,
      };
    }

    return {
      tipo: "urbana",
      tipoVia: form.tipoVia,
      numeroVia: form.numeroVia,
      letraVia: form.letraVia,
      complementoVia: form.complementoVia,
      numero: form.numero,
      letraCruce: form.letraCruce,
      complementoCruce: form.complementoCruce,
      numeroCasa: form.numeroCasa,
    };
  }

  // Método para cambiar entre dirección urbana, por manzana y rural
  cambiarTipoDireccion(tipo?: TipoDireccion): void {
    if (tipo) {
      this.direccionForm.get("tipoNomenclatura")?.setValue(tipo);
    }
    const esRural = this.direccionForm.get("tipoNomenclatura")?.value === "rural";
    this.esDireccionRural = esRural;
    this.direccionForm.get("esRural")?.setValue(esRural, { emitEvent: false });
    this.actualizarValidadores();
    this.actualizarVistaPrevia();
  }

  get tipoNomenclatura(): string {
    return this.direccionForm?.get("tipoNomenclatura")?.value || "urbana";
  }

  // Método para limpiar el formulario
  limpiarFormulario(): void {
    this.direccionForm.reset({
      tipoVia: "Calle",
      tipoNomenclatura: "urbana",
      tipoInmueble: "Casa",
      esRural: false,
      tipoNomenclaturaRural: "Vereda",
      ciudad: this.ciudadActual || "",
      departamento: "",
      municipio: ""
    });

    // Limpiar selecciones
    this.departamentoSeleccionado = "";
    this.municipioSeleccionado = "";
    this.ciudadSeleccionada = "";
    this.ciudadValida = false;
    this.ciudadInvalida = false;
    this.sugerenciasCiudad = [];

    this.esDireccionRural = false;
    this.latitud = "";
    this.longitud = "";
    this.fuenteUbicacion = "geocodificada";
    this.enlaceUbicacion = "";
    this.textoEnlace = "";
    this.mensajeUbicacion = "";
    this.puntoPorConfirmar = null;
    this.quitarMarcador();
    this.centrarEnArea();
    this.actualizarValidadores();
    this.actualizarVistaPrevia();

    // Restaurar lista completa de municipios (base DANE ya cargada)
    const todasLasCiudades: string[] = [];
    this.datosColombiaCompletos.forEach((region: any) => {
      todasLasCiudades.push(...region.ciudades);
    });
    this.municipios = [...new Set<string>(todasLasCiudades)]
      .sort((a, b) => a.localeCompare(b));
  }

  // ── D-417 (ticket 1203): ubicación de la entrega ─────────────────────

  /** El punto lo puso una persona (mapa, enlace o GPS): no se recalcula ni se borra. */
  puntoProtegido(): boolean {
    return this.fuenteUbicacion !== "geocodificada" && esPuntoValido(this.latitud, this.longitud);
  }

  /** Carga el punto que ya tenía la entrega. */
  private cargarPuntoActual(): void {
    const punto = leerUbicacion(this.coordenadasActuales);
    if (!punto) return;
    this.latitud = String(punto.lat);
    this.longitud = String(punto.lng);
    this.fuenteUbicacion = normalizarFuente(this.fuenteActual);
    this.enlaceUbicacion = this.enlaceActual || "";
    this.ciudadConfirmada = this.contextoArea().ciudad;
    this.direccionForm.get("coordenadas")?.setValue(`${this.latitud}, ${this.longitud}`, { emitEvent: false });
  }

  /** Pone el punto en el formulario y en el mapa, con su origen. */
  private ponerPunto(lat: number, lng: number, fuente: FuenteUbicacion, enlace = "", centrar = true): void {
    this.latitud = lat.toFixed(7);
    this.longitud = lng.toFixed(7);
    this.fuenteUbicacion = fuente;
    this.enlaceUbicacion = enlace;
    this.errorGeocodificacion = false;
    this.direccionForm.get("coordenadas")?.setValue(`${this.latitud}, ${this.longitud}`);
    // El clic no mueve el mapa (la persona ya está mirando ahí); enlace y GPS sí lo centran.
    if (centrar) {
      this.actualizarMarcador();
    } else {
      this.moverMarcador(lat, lng, false);
    }
    this.actualizarVistaPrevia();
  }

  /** Lee el enlace de Google Maps o las coordenadas pegadas. */
  aplicarEnlace(): void {
    const texto = (this.textoEnlace || "").trim();
    if (!texto) return;
    const punto = leerUbicacion(texto);
    if (!punto) {
      this.mensajeUbicacion = pareceEnlace(texto)
        ? "Ese enlace no trae las coordenadas (pasa con los enlaces cortos maps.app.goo.gl). Ábrelo, copia las coordenadas del punto y pégalas aquí, o marca el punto en el mapa."
        : "No reconocemos coordenadas en Colombia en ese texto. Pega un enlace de Google Maps o algo como 3.5841, -76.4925.";
      return;
    }
    this.mensajeUbicacion = "";
    this.proponerPunto(punto.lat, punto.lng, "enlace", pareceEnlace(texto) ? texto : "");
    this.textoEnlace = "";
  }

  /** Usa la ubicación del dispositivo (útil cuando quien registra está en el sitio). */
  usarMiUbicacion(): void {
    if (!navigator?.geolocation) {
      this.mensajeUbicacion = "Este navegador no permite tomar la ubicación. Marca el punto en el mapa.";
      return;
    }
    this.obteniendoGps = true;
    this.mensajeUbicacion = "";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.obteniendoGps = false;
        const { latitude, longitude } = pos.coords;
        if (!esPuntoValido(latitude, longitude)) {
          this.mensajeUbicacion = "La ubicación del dispositivo no está en Colombia. Marca el punto en el mapa.";
          return;
        }
        this.proponerPunto(latitude, longitude, "gps");
      },
      (err) => {
        this.obteniendoGps = false;
        this.mensajeUbicacion = err?.code === 1
          ? "No diste permiso para usar tu ubicación. Actívalo en el navegador o marca el punto en el mapa."
          : "No se pudo obtener tu ubicación. Marca el punto en el mapa.";
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  // Cierra el modal sin aplicar cambios
  cancelar(): void {
    this.activeModal.dismiss("cancel");
  }

  // Acción del botón para geocodificar
  buscarCoordenadas(): void {
    this.actualizarVistaPrevia();
    this.geocodificarDireccion();
  }

  // Validar ciudad en tiempo real
  validarCiudadEnTiempoReal(event: any): void {
    const ciudad = event.target.value.trim();
    
    if (ciudad.length < 2) {
      this.ciudadValida = false;
      this.ciudadInvalida = false;
      this.sugerenciasCiudad = [];
      return;
    }

    // Buscar coincidencias
    this.sugerenciasCiudad = this.municipios
      .filter(c => c.toLowerCase().includes(ciudad.toLowerCase()))
      .slice(0, 5);

    // Validar si es una ciudad exacta
    const ciudadExacta = this.municipios.find(c => 
      c.toLowerCase() === ciudad.toLowerCase()
    );

    this.ciudadValida = !!ciudadExacta;
    this.ciudadInvalida = ciudad.length >= 3 && !ciudadExacta && this.sugerenciasCiudad.length === 0;
  }

  // Seleccionar ciudad de las sugerencias
  seleccionarCiudad(ciudad: string): void {
    this.direccionForm.get('ciudad')?.setValue(ciudad);
    this.ciudadSeleccionada = ciudad;
    this.ciudadValida = true;
    this.ciudadInvalida = false;
    this.sugerenciasCiudad = [];
    
    // Auto-seleccionar departamento basado en la ciudad
    this.autoSeleccionarDepartamento(ciudad);
  }

  // Manejar cambio de departamento
  onDepartamentoChange(departamento: string): void {
    this.departamentoSeleccionado = departamento;
    this.municipioSeleccionado = '';
    
    // Actualizar lista de municipios para el departamento seleccionado
    const regionSeleccionada = this.datosColombiaCompletos.find(
      region => region.departamento === departamento
    );
    
    if (regionSeleccionada) {
      // Con la lista que ve la persona (Cundinamarca incluye a Bogotá, ticket 1157): la búsqueda
      // directa de ciudad valida y sugiere contra esta misma lista.
      this.municipios = this.getMunicipiosDepartamento();
    }
    
    // Limpiar ciudad seleccionada si no pertenece al nuevo departamento
    if (this.direccionForm.get('ciudad')?.value) {
      this.validarCiudadDepartamento();
    }
  }

  // Manejar cambio de municipio
  onMunicipioChange(municipio: string): void {
    this.municipioSeleccionado = municipio;
    this.direccionForm.get('ciudad')?.setValue(municipio);
    this.ciudadSeleccionada = municipio;
    this.ciudadValida = true;
    this.ciudadInvalida = false;
    this.sugerenciasCiudad = [];

    // Ticket 1157: Bogotá se ofrece dentro de Cundinamarca, pero en el catálogo DANE es su propio
    // departamento ("Bogotá D.C."): se pasa a ese departamento, igual que con la búsqueda directa.
    if (this.departamentoSeleccionado === 'Cundinamarca' && this.esBogota(municipio)) {
      this.autoSeleccionarDepartamento(municipio);
    }
  }

  // Auto-seleccionar departamento basado en la ciudad
  private autoSeleccionarDepartamento(ciudad: string): void {
    const regionEncontrada = this.datosColombiaCompletos.find(
      region => region.ciudades.some((c: string) => this.mismoMunicipio(c, ciudad))
    );
    
    if (regionEncontrada) {
      this.departamentoSeleccionado = regionEncontrada.departamento;
      this.municipioSeleccionado = ciudad;
      
      // Actualizar municipios del departamento
      this.municipios = regionEncontrada.ciudades;
    }
  }

  // Validar que la ciudad pertenezca al departamento seleccionado
  private validarCiudadDepartamento(): void {
    const ciudadActual = this.direccionForm.get('ciudad')?.value;
    
    if (ciudadActual && this.departamentoSeleccionado) {
      const regionSeleccionada = this.datosColombiaCompletos.find(
        region => region.departamento === this.departamentoSeleccionado
      );
      
      if (regionSeleccionada && !regionSeleccionada.ciudades.some(
        (c: string) => this.mismoMunicipio(c, ciudadActual)
      )) {
        // La ciudad no pertenece al departamento, limpiar
        this.direccionForm.get('ciudad')?.setValue('');
        this.ciudadSeleccionada = '';
        this.municipioSeleccionado = '';
        this.ciudadValida = false;
        this.ciudadInvalida = false;
      }
    }
  }

  /**
   * Compara nombres de municipio tolerando tildes y el sufijo "D.C.", para que
   * una dirección guardada con el nombre viejo ("Bogota", "Manati") siga
   * reconociéndose contra la base DANE.
   */
  private mismoMunicipio(a: string, b: string): boolean {
    const norm = (t: string) => (t || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[,.]/g, '')
      .replace(/\s+d\s*c$/, '')
      .trim();
    return !!a && !!b && norm(a) === norm(b);
  }

  // Obtener municipios del departamento seleccionado
  getMunicipiosDepartamento(): string[] {
    if (!this.departamentoSeleccionado) {
      return [];
    }
    
    const regionSeleccionada = this.datosColombiaCompletos.find(
      region => region.departamento === this.departamentoSeleccionado
    );
    
    if (!regionSeleccionada) {
      return [];
    }

    // Ticket 1157: en el catálogo DANE Bogotá es su propio departamento ("Bogotá D.C."), así que no
    // salía al elegir Cundinamarca y quien tomaba un pedido para Bogotá no la encontraba. Se ofrece de
    // primera en esa lista; elegirla pasa el departamento a "Bogotá D.C." (ver onMunicipioChange).
    if (this.departamentoSeleccionado === "Cundinamarca") {
      const bogota = this.nombreBogota();
      if (bogota && !regionSeleccionada.ciudades.includes(bogota)) {
        if (this.municipiosCundinamarcaConBogota?.base !== regionSeleccionada.ciudades) {
          this.municipiosCundinamarcaConBogota = { base: regionSeleccionada.ciudades, lista: [bogota, ...regionSeleccionada.ciudades] };
        }
        return this.municipiosCundinamarcaConBogota.lista;
      }
    }

    return regionSeleccionada.ciudades;
  }

  // La plantilla pide la lista en cada ciclo de detección: se arma una vez por lista base.
  private municipiosCundinamarcaConBogota?: { base: string[]; lista: string[] };

  /** Nombre de Bogotá en el catálogo DANE ("Bogotá D.C."), o "" si el catálogo aún no cargó. */
  private nombreBogota(): string {
    const region = this.datosColombiaCompletos.find((r: any) => r.departamento === "Bogotá D.C.");
    return region?.ciudades?.find((c: string) => this.esBogota(c)) || "";
  }

  private esBogota(municipio: string): boolean {
    return this.mismoMunicipio(municipio, "Bogotá");
  }

  // Inicializar datos geográficos de Colombia usando DANE codes
  private inicializarDatosGeograficos(): void {
    // Cargar departamentos desde DANE codes service
    this.daneCodesService.getDepartamentos().subscribe(deptos => {
      this.departamentosDane = deptos;
      this.departamentos = deptos;
    });

    // Municipios desde la base DANE (1.122 municipios). Antes se usaba el mock
    // InfoPaises, que traía los departamentos sin tildes y con listas
    // incompletas: como el selector de departamento sí venía del DANE, el
    // nombre nunca coincidía ("Atlántico" vs "Atlantico") y el desplegable de
    // municipios quedaba vacío.
    this.daneCodesService.getTodosLosMunicipios().subscribe(todos => {
      const porDepartamento = new Map<string, string[]>();
      todos.forEach(m => {
        const ciudades = porDepartamento.get(m.departamento) || [];
        ciudades.push(m.nombre);
        porDepartamento.set(m.departamento, ciudades);
      });

      this.datosColombiaCompletos = Array.from(porDepartamento.entries())
        .map(([departamento, ciudades]) => ({
          departamento,
          ciudades: ciudades.sort((a, b) => a.localeCompare(b))
        }))
        .sort((a, b) => a.departamento.localeCompare(b.departamento));

      this.municipios = [...new Set(todos.map(m => m.nombre))]
        .sort((a, b) => a.localeCompare(b));
    });

    // Cargar municipios principales como sugerencias
    this.daneCodesService.getMunicipiosPrincipales().subscribe(principales => {
      this.municipiosDane = principales;
    });
  }

  /**
   * Busca municipios usando el servicio DANE
   */
  buscarMunicipioDane(query: string): void {
    if (!query || query.length < 2) {
      this.sugerenciasCiudad = [];
      return;
    }
    this.daneCodesService.searchMunicipios(query).subscribe(resultados => {
      this.municipiosDane = resultados;
      this.sugerenciasCiudad = resultados.map(m => m.nombre);
    });
  }

  /**
   * Carga municipios de un departamento usando DANE codes
   */
  cargarMunicipiosDeDepartamento(departamento: string): void {
    this.daneCodesService.getMunicipiosByDepartamento(departamento).subscribe(municipios => {
      this.municipiosDane = municipios;
      this.municipios = municipios.map(m => m.nombre);
    });
  }
}