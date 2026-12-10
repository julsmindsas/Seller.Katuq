import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';

import { AsesorMarcado, AsesoresAtencion, ColaAtencion } from '../../../../../shared/services/messaging/messaging.models';
import {
  ColaDePersona,
  FilaAsesor,
  MAX_ASESORES,
  TOPE_MAX,
  TOPE_MIN,
  asesoresParaGuardar,
  conMarca,
  conTope,
  colasPorPersona,
  cuentaMarcas,
  filasDeAsesores,
  hayTopeInvalido,
  topeDeTexto,
} from './bandeja-asesores.util';

/**
 * Tarjeta «Quién atiende chats» (ticket 1662, solo administrador, en Canales de atención): cada persona del
 * comercio como «No atiende chats», «Asesor» o «Supervisor». Solo decide quién aparece en las listas, el reparto,
 * los avisos y los informes; lo que cada uno puede ver o hacer sigue saliendo de su rol de Katuq.
 * Mismo patrón que las otras tarjetas: copia al recibir mientras no esté «sucia» y no pisa lo elegido.
 */
@Component({
  selector: 'app-bandeja-asesores',
  templateUrl: './bandeja-asesores.component.html',
  styleUrls: ['./bandeja-asesores.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaAsesoresComponent implements OnChanges {
  /** Lo que devolvió el servidor: campo estable de quien aloja. */
  @Input() datos: AsesoresAtencion | null = null;
  @Input() cargando = false;
  /** No se pudo traer la lista. */
  @Input() error = false;
  @Input() guardando = false;
  @Input() guardadoOk = false;
  /** Mensaje del servidor al fallar el guardado; vacío = sin error. */
  @Input() errorServidor = '';
  /** Las colas que ya trae la pantalla: solo para mostrar en cuáles está cada persona (se editan en cada cola). */
  @Input() colas: Array<Partial<ColaAtencion>> = [];

  @Output() guardar = new EventEmitter<AsesorMarcado[]>();
  @Output() reintentar = new EventEmitter<void>();

  readonly maxAsesores = MAX_ASESORES;
  readonly topeMin = TOPE_MIN;
  readonly topeMax = TOPE_MAX;

  filas: FilaAsesor[] = [];
  sucio = false;
  /** Correo → colas donde es asesora. Vacío si el comercio no tiene colas. */
  colasDe = new Map<string, ColaDePersona[]>();

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios['colas']) this.colasDe = colasPorPersona(this.colas);
    if (cambios['guardadoOk'] && this.guardadoOk) this.sucio = false;
    if ((cambios['datos'] || cambios['guardadoOk']) && !this.sucio) {
      this.filas = filasDeAsesores(this.datos?.personas);
    }
  }

  get cuenta(): { asesores: number; supervisores: number } {
    return cuentaMarcas(this.filas);
  }

  get marcados(): number {
    const c = this.cuenta;
    return c.asesores + c.supervisores;
  }

  get demasiados(): boolean {
    return this.marcados > this.maxAsesores;
  }

  /** Alguna persona marcada tiene un «Máx. conversaciones» que no vale: no se puede guardar. */
  get topeInvalido(): boolean {
    return hayTopeInvalido(this.filas);
  }

  /** ¿El tope de esta fila no vale? (para marcar la caja) */
  topeMalo(f: FilaAsesor): boolean {
    return !!f.marca && Number.isNaN(topeDeTexto(f.tope) as number);
  }

  cambiarMarca(f: FilaAsesor, marca: string): void {
    this.filas = conMarca(this.filas, f.email, marca);
    this.sucio = true;
  }

  cambiarTope(f: FilaAsesor, texto: string | number | null): void {
    this.filas = conTope(this.filas, f.email, texto === null || texto === undefined ? '' : String(texto));
    this.sucio = true;
  }

  enviar(): void {
    if (!this.sucio || this.guardando || this.demasiados || this.topeInvalido) return;
    this.guardar.emit(asesoresParaGuardar(this.filas));
  }

  trackFila(_: number, f: FilaAsesor): string {
    return f.email;
  }

  trackCola(_: number, c: ColaDePersona): string {
    return c.nombre;
  }
}
