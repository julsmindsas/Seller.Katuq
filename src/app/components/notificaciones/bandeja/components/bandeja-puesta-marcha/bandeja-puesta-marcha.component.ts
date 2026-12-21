import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import {
  AjustesAtencion,
  AsesoresAtencion,
  CatalogosAtencion,
  ColaAtencion,
  EtiquetaChat,
  RespuestaRapida,
} from '../../../../../shared/services/messaging/messaging.models';
import {
  AvancePuestaMarcha,
  PasoPuestaMarcha,
  SeccionAtencion,
  TEXTOS_ESTADO,
  TEXTOS_PASO,
  avancePuestaMarcha,
  etiquetasSugeridas,
  puedeCargarSugeridas,
  rapidosSugeridos,
} from './bandeja-puesta-marcha.util';

type ClaveSugeridas = 'rapidos' | 'etiquetas';

/**
 * Ticket 1661: «Puesta en marcha», la lista de pasos para dejar operando la atención de chats, con su avance.
 * Sale en Integraciones › Canales de atención › Atención si algún paso obligatorio está pendiente (no mientras
 * cargan los datos ni si alguno falló). Solo presenta: el avance sale de lo que ya cargó la configuración y cada botón lleva a su sección. «Cargar sugeridas» solo se
 * ofrece con la lista vacía, al administrador y con confirmación; quien aloja vuelve a leer el catálogo antes de
 * guardar para no pisar nada.
 */
@Component({
  selector: 'app-bandeja-puesta-marcha',
  templateUrl: './bandeja-puesta-marcha.component.html',
  styleUrls: ['./bandeja-puesta-marcha.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaPuestaMarchaComponent implements OnChanges {
  @Input() esAdmin = false;
  @Input() asesores: AsesoresAtencion | null = null;
  /** `null` = las colas aún no llegan del servidor (o fallaron): sus pasos quedan «sin revisar», no «falta». */
  @Input() colas: ColaAtencion[] | null = null;
  @Input() ajustes: AjustesAtencion | null = null;
  @Input() motivosCierre: string[] = [];
  @Input() etiquetas: EtiquetaChat[] = [];
  @Input() rapidos: RespuestaRapida[] = [];
  /** Tarjeta de catálogo que está guardando; vacío = ninguna. */
  @Input() guardandoCat = '';
  @Input() errorCatClave = '';
  @Input() errorCatMensaje = '';

  /** Sección de la configuración que hay que abrir. */
  @Output() irSeccion = new EventEmitter<SeccionAtencion>();
  /** Sugeridas confirmadas: quien aloja revisa que la lista siga vacía y guarda. */
  @Output() cargarSugeridas = new EventEmitter<{ clave: ClaveSugeridas; parcial: Partial<CatalogosAtencion> }>();
  /** Ordenar el arrastre: abre la Bandeja con las acciones en bloque sobre los chats viejos sin asignar. */
  @Output() ordenarArrastre = new EventEmitter<void>();

  avance: AvancePuestaMarcha = avancePuestaMarcha({
    asesores: null, colas: null, ajustes: null, motivosCierre: [], etiquetas: [], rapidos: [],
  });
  /** Claves de traducción de cada paso y estado (completas, para el chequeo de idiomas). */
  readonly textosPaso = TEXTOS_PASO;
  readonly textosEstado = TEXTOS_ESTADO;
  /** Porcentaje para la barra (campo estable, no getter). */
  porcentaje = 0;
  /** La persona puede plegar la lista; no se guarda en ningún lado. */
  plegada = false;
  /** Paso que pide confirmar la carga de sugeridas. */
  confirmando: ClaveSugeridas | null = null;
  /** Última carga pedida desde aquí, para mostrar su error. */
  private pedida: ClaveSugeridas | null = null;

  constructor(private readonly translate: TranslateService) {}

  ngOnChanges(_: SimpleChanges): void {
    this.avance = avancePuestaMarcha({
      asesores: this.asesores,
      colas: this.colas,
      ajustes: this.ajustes,
      motivosCierre: this.motivosCierre,
      etiquetas: this.etiquetas,
      rapidos: this.rapidos,
    });
    this.porcentaje = this.avance.total ? Math.round((this.avance.hechos / this.avance.total) * 100) : 0;
    // Si la lista dejó de estar vacía (otra pestaña, otra persona o la carga terminó), no hay nada que confirmar.
    if (this.confirmando && !this.puedeSugerir(this.confirmando)) this.confirmando = null;
  }

  /** Quien no administra solo puede abrir las colas (las demás secciones no se le muestran). */
  puedeIr(p: PasoPuestaMarcha): boolean {
    return this.esAdmin || p.seccion === 'colas';
  }

  puedeSugerir(id: string): boolean {
    if (!this.esAdmin || (id !== 'rapidos' && id !== 'etiquetas')) return false;
    const actual = id === 'rapidos' ? this.rapidos : this.etiquetas;
    return puedeCargarSugeridas(actual, (this.motivosCierre || []).length > 0);
  }

  get ocupado(): boolean {
    return !!this.guardandoCat;
  }

  /** Error de la última carga de sugeridas pedida desde la guía. */
  errorDe(id: string): string {
    return this.pedida === id && this.errorCatClave === id ? this.errorCatMensaje : '';
  }

  /** Nombres de las etiquetas sugeridas para el texto de confirmación. */
  get nombresEtiquetas(): string {
    return etiquetasSugeridas((c) => this.texto(c))
      .map((e) => e.nombre)
      .join(', ');
  }

  ir(p: PasoPuestaMarcha): void {
    if (this.puedeIr(p)) this.irSeccion.emit(p.seccion);
  }

  pedirConfirmacion(id: string): void {
    if (id === 'rapidos' || id === 'etiquetas') this.confirmando = id;
  }

  cancelar(): void {
    this.confirmando = null;
  }

  confirmar(): void {
    const clave = this.confirmando;
    this.confirmando = null;
    if (!clave || this.ocupado || !this.puedeSugerir(clave)) return;
    const parcial: Partial<CatalogosAtencion> =
      clave === 'rapidos'
        ? { rapidos: rapidosSugeridos((c) => this.texto(c)) }
        : { etiquetas: etiquetasSugeridas((c) => this.texto(c)) };
    const items = (clave === 'rapidos' ? parcial.rapidos : parcial.etiquetas) || [];
    if (!items.length) return;
    this.pedida = clave;
    this.cargarSugeridas.emit({ clave, parcial });
  }

  ordenar(): void {
    if (this.esAdmin) this.ordenarArrastre.emit();
  }

  alternar(): void {
    this.plegada = !this.plegada;
  }

  trackPaso(_: number, p: PasoPuestaMarcha): string {
    return p.id;
  }

  /** Traducción; vacía si falta la clave (nunca se guarda la clave como texto). */
  private texto(clave: string): string {
    const t = this.translate.instant(clave);
    return typeof t === 'string' && t !== clave ? t : '';
  }
}
