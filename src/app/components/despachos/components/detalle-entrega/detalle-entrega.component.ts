import { Component, EventEmitter, Input, OnInit, Output, OnChanges, SimpleChanges } from '@angular/core';
import { PedidoEntrega } from '../../interfaces/pedido-entrega.interface';
import { enlaceMaps } from '../../../../shared/util/ubicacion-enlace.util';

@Component({
  selector: 'app-detalle-entrega',
  templateUrl: './detalle-entrega.component.html',
  styleUrls: ['./detalle-entrega.component.scss']
})
export class DetalleEntregaComponent implements OnInit, OnChanges {
  @Input() pedido: PedidoEntrega;
  @Output() onClose = new EventEmitter<void>();
  @Output() onImageClick = new EventEmitter<string>();
  
  // Visor de imágenes (app-visor-imagen)
  imageViewerVisible = false;
  /** Copia fija de las fotos al abrir: `imagenesEvidencia` es un getter y crea un arreglo nuevo en cada ciclo. */
  visorImagenes: string[] = [];
  visorIndice = 0;

  constructor() { }

  ngOnInit(): void {
    console.log('DetalleEntregaComponent - ngOnInit:', this.pedido);
  }
  
  ngOnChanges(changes: SimpleChanges): void {
    console.log('DetalleEntregaComponent - ngOnChanges:', changes);
    if (changes['pedido']) {
      console.log('Pedido changed:', changes['pedido'].currentValue);
    }
  }
  
  /** D-417: enlace de Google Maps al punto de entrega, si el pedido lo tiene. */
  get enlaceMapa(): string {
    const envio: any = this.pedido?.envio;
    if (!envio) return '';
    let lat = envio.latitud;
    let lng = envio.longitud;
    if ((!lat || !lng) && typeof envio.coordenadas === 'string' && envio.coordenadas.includes(',')) {
      [lat, lng] = envio.coordenadas.split(',').map((c: string) => c.trim());
    }
    return enlaceMaps(lat, lng);
  }

  isArray(value: any): boolean {
    return Array.isArray(value);
  }
  
  closeModal(): void {
    this.onClose.emit();
  }
  
  openFullImage(imageUrl: string): void {
    this.onImageClick.emit(imageUrl);
  }
  
  /** Abre el visor con una sola imagen (p. ej. la firma). */
  showImageViewer(imageUrl: string): void {
    if (!imageUrl) { return; }
    this.abrirVisor([imageUrl], 0);
  }

  /** Abre el visor sobre la galería de evidencias, en la foto clickeada. */
  verEvidencia(indice: number): void {
    this.abrirVisor(this.imagenesEvidencia, indice);
  }

  hideImageViewer(): void {
    this.imageViewerVisible = false;
    this.visorImagenes = [];
    this.visorIndice = 0;
  }

  private abrirVisor(imagenes: string[], indice: number): void {
    this.visorImagenes = [...imagenes];
    this.visorIndice = indice;
    this.imageViewerVisible = true;
  }

  // ---------------------------------------------------------------------------
  // Evidencia y notas de Guía Cereza (Osmosis)
  // ---------------------------------------------------------------------------
  // Cuando el fulfillment lo hace Cereza (no el mensajero propio), la evidencia
  // y las notas llegan por webhook y se guardan en campos distintos:
  //   - integrations.osmosis.evidenciasEntrega (canónica EN) / integraciones... (compat ES)
  //   - notasPedido.notasOsmosis
  // Son fuentes independientes de fotosEvidencia/notasEntregaMensajero (mensajero),
  // así que pueden coexistir sin pisarse.

  get cerezaEvidencias(): any[] {
    const o: any = this.pedido || {};
    return (o.integrations?.osmosis?.evidenciasEntrega
         || o.integraciones?.osmosis?.evidenciasEntrega
         || []);
  }

  get cerezaNotas(): any[] {
    const o: any = this.pedido || {};
    return o.notasPedido?.notasOsmosis || [];
  }

  /** ¿La evidencia es imagen? Usa contentType; si viene null, infiere por la extensión de la URL. */
  isImagenEvidencia(ev: any): boolean {
    if (!ev) { return false; }
    const ct = String(ev.contentType || '').toLowerCase();
    if (ct.startsWith('image/')) { return true; }
    if (ct) { return false; } // contentType presente y NO es imagen
    return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(ev.url || '');
  }

  /** ¿La evidencia es un PDF (ej. la guía)? */
  esPdfEvidencia(ev: any): boolean {
    const ct = String(ev?.contentType || '').toLowerCase();
    return ct.includes('pdf') || /\.pdf(\?|$)/i.test(ev?.url || '');
  }

  /** URL utilizable: prefiere url; si solo hay base64, arma un data URI. */
  evidenciaUrl(ev: any): string {
    if (ev?.url) { return ev.url; }
    if (ev?.base64) {
      const ct = ev.contentType || 'application/octet-stream';
      return `data:${ct};base64,${ev.base64}`;
    }
    return '';
  }

  /** Etiqueta para evidencias no-imagen (PDF/otros). */
  nombreEvidencia(ev: any): string {
    return ev?.filename || ev?.nota || (this.esPdfEvidencia(ev) ? 'Guía (PDF)' : 'Archivo');
  }

  /**
   * Ticket 1568: motivo que quedó al rechazar la entrega. Solo se muestra si el
   * pedido sigue Rechazado: si luego se volvió a despachar, el motivo viejo no aplica.
   */
  get motivoRechazo(): string {
    const p = this.pedido;
    return p?.estadoProceso === 'Rechazado' && p?.motivoRechazo ? String(p.motivoRechazo) : '';
  }

  /**
   * Fecha que se muestra como "Fecha y Hora de Entrega".
   *
   * Ticket 1022: se venía pintando `fechaEntrega`, que es la fecha PACTADA con el
   * cliente y siempre viene a medianoche; con formato `HH:mm` toda entrega salía a
   * las 00:00 aunque la hora real estuviera guardada. El momento en que el mensajero
   * cerró la entrega vive en `fechaEntregaReal` (lo escriben la app del mensajero y
   * el webhook de Enviame). Si no hay hora real todavía, se cae a la pactada y la
   * plantilla lo rotula como tal para no hacer pasar una por la otra.
   */
  get fechaEntregaMostrada(): string | null {
    const o: any = this.pedido || {};
    return o.fechaEntregaReal || o.fechaEntrega || null;
  }

  /**
   * Todas las imágenes de evidencia en una sola galería: las del mensajero propio
   * (fotosEvidencia/fotoEvidencia) + las de Cereza (evidenciasEntrega que sean imagen).
   * Un pedido normalmente se entrega por un solo canal, pero si tuviera ambos se
   * muestran juntas sin pisarse.
   */
  get imagenesEvidencia(): string[] {
    const o: any = this.pedido || {};
    const urls: string[] = [];
    if (Array.isArray(o.fotosEvidencia)) {
      for (const u of o.fotosEvidencia) { if (u) { urls.push(u); } }
    }
    if (o.fotoEvidencia) { urls.push(o.fotoEvidencia); }
    for (const ev of this.cerezaEvidencias) {
      if (this.isImagenEvidencia(ev)) {
        const u = this.evidenciaUrl(ev);
        if (u) { urls.push(u); }
      }
    }
    return urls;
  }

  /** Evidencias de Cereza que NO son imagen (PDF de la guía, etc.) — se muestran como archivos. */
  get archivosEvidencia(): any[] {
    return this.cerezaEvidencias.filter((ev: any) => !this.isImagenEvidencia(ev));
  }
}