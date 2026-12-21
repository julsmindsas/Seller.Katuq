import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';

import { CatalogosAtencion, ColaAtencion, RespuestaRapida, TipoEnlaceRapido } from '../../../../../shared/services/messaging/messaging.models';
import { MAX_RAPIDOS, MAX_TEXTO_RAPIDO, REGEX_COMANDO } from '../../bandeja.catalogos';

/** Una respuesta rápida en edición. `id` solo existe si ya estaba guardada. */
export interface FilaRapida {
  k: number;
  id?: string;
  comando: string;
  texto: string;
  /** Ticket 1305: colas donde se ofrece (vacío = todas). */
  colaIds: string[];
  /** Ticket 1305: enlace opcional (pago, archivo, imagen o producto). */
  enlaceTipo: TipoEnlaceRapido;
  enlaceUrl: string;
}

/** `Pagos` y `/Pagos` quedan como `/pagos`: el comando siempre empieza con «/» y va en minúsculas. */
export function normalizarComando(valor: string): string {
  const v = (valor || '').trim().toLowerCase();
  return v && !v.startsWith('/') ? `/${v}` : v;
}

/**
 * Tarjeta «Respuestas rápidas» de la pestaña Equipo (D-728, solo administrador): comando y texto de cada una,
 * con ayuda de las variables {cliente}, {asesor} y {comercio} (ticket 1403). Mismo patrón que las demás tarjetas de catálogo.
 */
@Component({
  selector: 'app-bandeja-rapidos',
  templateUrl: './bandeja-rapidos.component.html',
  styleUrls: ['./bandeja-rapidos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaRapidosComponent implements OnChanges {
  /** Catálogo: campo estable de quien aloja. */
  @Input() rapidos: RespuestaRapida[] = [];
  @Input() guardando = false;
  @Input() guardadoOk = false;
  @Input() errorServidor = '';
  /** Ticket 1305: las colas del comercio, para limitar dónde se ofrece cada respuesta. */
  @Input() colas: ColaAtencion[] = [];

  /** Claves literales de cada tipo de enlace (así el chequeo de i18n las encuentra). */
  readonly tiposEnlace: ReadonlyArray<{ id: TipoEnlaceRapido; clave: string }> = [
    { id: 'pago', clave: 'notificaciones.rapidos.enlace.pago' },
    { id: 'archivo', clave: 'notificaciones.rapidos.enlace.archivo' },
    { id: 'imagen', clave: 'notificaciones.rapidos.enlace.imagen' },
    { id: 'producto', clave: 'notificaciones.rapidos.enlace.producto' },
  ];

  @Output() guardar = new EventEmitter<Pick<CatalogosAtencion, 'rapidos'>>();

  readonly maxRapidos = MAX_RAPIDOS;
  readonly maxTexto = MAX_TEXTO_RAPIDO;

  filas: FilaRapida[] = [];
  sucio = false;
  intentado = false;
  private siguiente = 0;

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios['guardadoOk'] && this.guardadoOk) this.sucio = false;
    if ((cambios['rapidos'] || cambios['guardadoOk']) && !this.sucio) {
      this.filas = (this.rapidos || []).map((r) => ({ k: this.siguiente++, id: r.id, comando: r.comando, texto: r.texto, colaIds: [...(r.colaIds || [])], enlaceTipo: r.enlace?.tipo || 'pago', enlaceUrl: r.enlace?.url || '' }));
      this.intentado = false;
    }
  }

  get puedeAgregar(): boolean {
    return this.filas.length < this.maxRapidos;
  }

  agregar(): void {
    if (!this.puedeAgregar) return;
    this.filas = [...this.filas, { k: this.siguiente++, comando: '/', texto: '', colaIds: [], enlaceTipo: 'pago', enlaceUrl: '' }];
    this.sucio = true;
  }

  quitar(f: FilaRapida): void {
    this.filas = this.filas.filter((x) => x.k !== f.k);
    this.sucio = true;
  }

  cambiarComando(f: FilaRapida, valor: string): void {
    this.filas = this.filas.map((x) => (x.k === f.k ? { ...x, comando: valor || '' } : x));
    this.sucio = true;
  }

  cambiarTexto(f: FilaRapida, valor: string): void {
    this.filas = this.filas.map((x) => (x.k === f.k ? { ...x, texto: (valor || '').slice(0, this.maxTexto) } : x));
    this.sucio = true;
  }

  get colasActivas(): ColaAtencion[] {
    return (this.colas || []).filter((c) => c.activa && c.id);
  }

  cambiarEnlace(f: FilaRapida, parte: Partial<Pick<FilaRapida, 'enlaceTipo' | 'enlaceUrl'>>): void {
    this.filas = this.filas.map((x) => (x.k === f.k ? { ...x, ...parte } : x));
    this.sucio = true;
  }

  alternarCola(f: FilaRapida, colaId: string, marcada: boolean): void {
    this.filas = this.filas.map((x) => (x.k === f.k ? { ...x, colaIds: marcada ? [...new Set([...x.colaIds, colaId])] : x.colaIds.filter((c) => c !== colaId) } : x));
    this.sucio = true;
  }

  get errores(): string[] {
    const e: string[] = [];
    const comandos = this.filas.map((f) => normalizarComando(f.comando));
    if (comandos.some((c) => !REGEX_COMANDO.test(c))) e.push('notificaciones.bandeja.catalogos.rapidos.err.comando');
    const vistos = new Set<string>();
    if (comandos.some((c) => c && (vistos.has(c) || !vistos.add(c)))) e.push('notificaciones.bandeja.catalogos.rapidos.err.repetido');
    if (this.filas.some((f) => !f.texto.trim() || f.texto.length > this.maxTexto)) e.push('notificaciones.bandeja.catalogos.rapidos.err.texto');
    if (this.filas.some((f) => f.enlaceUrl.trim() && !/^https:\/\/[^\s/]+\.[^\s/]+/i.test(f.enlaceUrl.trim()))) e.push('notificaciones.rapidos.enlace.err');
    return e;
  }

  enviar(): void {
    this.intentado = true;
    if (this.errores.length || this.guardando) return;
    this.guardar.emit({
      rapidos: this.filas.map((f) => ({
        ...(f.id ? { id: f.id } : {}),
        comando: normalizarComando(f.comando),
        texto: f.texto.trim(),
        ...(f.colaIds.length ? { colaIds: f.colaIds } : {}),
        ...(f.enlaceUrl.trim() ? { enlace: { tipo: f.enlaceTipo, url: f.enlaceUrl.trim() } } : {}),
      })),
    });
  }

  trackFila(_: number, f: FilaRapida): number {
    return f.k;
  }
}
