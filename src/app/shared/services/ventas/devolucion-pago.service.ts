import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { AlmacenServidorService } from '../almacen-servidor.service';
import { BaseService } from '../base.service';
import { CompanyFeaturesService } from '../company-features.service';
import { DevolucionPagoVista } from '../../utils/devolucion-pago';

/** D-811: comprobante de la devolución ya subido al almacén. */
export interface ComprobanteDevolucion {
  url: string;
  nombre?: string;
  hash?: string;
}

export interface DatosDevolucion {
  referencia: string;
  fechaDevolucion?: string;
  observacion?: string;
  comprobante: ComprobanteDevolucion;
}

/** Tipos y tamaño que se aceptan como comprobante (D-811). */
export const COMPROBANTE_TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const COMPROBANTE_MAX_BYTES = 10 * 1024 * 1024;

/** Un aviso de pago de una pasarela, ya traducido (D-804). */
export interface AvisoPago {
  id: string;
  fecha: string | null;
  pasarela: string | null;
  evento: string | null;
  estadoReportado: string | null;
  transaccion: string | null;
  referencia: string | null;
  monto: number | null;
  medio: string | null;
  firma: 'valida' | 'invalida' | 'sin_revisar';
  accion: string;
  tipo: 'aplicado' | 'ignorado' | 'rechazado' | 'fallo';
}

export interface AvisosDePedido {
  pedido: { id: string; nroPedido: string | null };
  avisos: AvisoPago[];
  resumen: { total: number; aplicados: number; ignorados: number; rechazados: number; fallidos: number };
}

/** Fila del tablero de devoluciones de Tesorería (D-803). */
export interface FilaDevolucion {
  id: string;
  nroPedido: string | null;
  cliente: string | null;
  estado: 'por_devolver' | 'devuelto';
  valor: number;
  pasarela: string | null;
  transaccion: string | null;
  fechaCancelacion: string | null;
  motivoCancelacion: string | null;
  canceladoPor: string | null;
  facturaSinNotaCredito: boolean;
  diasEsperando?: number;
  atrasada?: boolean;
  referencia?: string | null;
  fechaDevolucion?: string | null;
  observacion?: string | null;
  marcadoPor?: string | null;
  marcadoEn?: string | null;
  /** D-811: null en las devoluciones marcadas antes de pedir comprobante. */
  comprobante?: { url: string; nombre: string | null } | null;
}

export interface TableroDevoluciones {
  desde: string | null;
  diasAviso: number;
  resumen: {
    porDevolver: { cantidad: number; valor: number; atrasadas: number };
    devueltos: { cantidad: number; valor: number };
    facturasSinNotaCredito: number;
  };
  filas: FilaDevolucion[];
}

/**
 * Devoluciones de pagos de pasarela, a mano (D-802).
 *  - `desde()`: fecha desde la que el comercio marca devoluciones (null = función apagada o sin
 *    fecha). Solo se pide con la bandera `paymentRefundTracking` encendida: apagada, el servidor
 *    responde 403 y no hay nada que mostrar.
 *  - `marcarDevuelto()`: POST que valida rol, empresa y que el pedido siga por devolver.
 */
@Injectable({ providedIn: 'root' })
export class DevolucionPagoService extends BaseService {
  private features = inject(CompanyFeaturesService);
  private storage = inject(AlmacenServidorService);
  private desde$?: Observable<string | null>;
  private desdeCargado: string | null = null;

  get activa(): boolean {
    return this.features.isEnabled('paymentRefundTracking');
  }

  /** Última fecha cargada (para las plantillas, sin suscribirse). */
  get desdeActual(): string | null {
    return this.desdeCargado;
  }

  desde(): Observable<string | null> {
    if (!this.activa) return of(null);
    if (!this.desde$) {
      this.desde$ = this.getSinLoader<any>('/v1/orders/devolucion-pago/config').pipe(
        map((r) => (r && r.data && r.data.desde) || null),
        map((d) => (this.desdeCargado = d)),
        catchError(() => of(null)),
        shareReplay(1),
      );
    }
    return this.desde$;
  }

  /** D-803: tablero de Tesorería (Administrador y Tesorería). Fechas AAAA-MM-DD para los devueltos. */
  listar(filtro: { estado?: string; desde?: string; hasta?: string } = {}): Observable<TableroDevoluciones> {
    const q = Object.entries(filtro)
      .filter(([, v]) => !!v)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&');
    return this.getSinLoader<any>(`/v1/orders/devolucion-pago/lista${q ? '?' + q : ''}`).pipe(map((r) => r.data as TableroDevoluciones));
  }

  /** D-804: historial de avisos de pago del pedido (solo lectura). */
  avisos(orderId: string): Observable<AvisosDePedido> {
    return this.getSinLoader<any>(`/v1/orders/${encodeURIComponent(orderId)}/avisos-pago`).pipe(map((r) => r.data as AvisosDePedido));
  }

  /**
   * D-811: sube el comprobante a la misma carpeta de los comprobantes de pago y devuelve su dirección
   * y huella SHA-256. El servidor solo acepta direcciones del almacén (nuevo o de Google) dentro de esa carpeta.
   */
  async subirComprobante(nroPedido: string, archivo: File): Promise<ComprobanteDevolucion> {
    const limpio = (archivo.name || 'comprobante').replace(/[^\w.\-]+/g, '_').slice(-80);
    const carpeta = String(nroPedido || 'sin-pedido').replace(/[^\w\-]+/g, '_');
    const ruta = `comprobatensPago/${carpeta}/devolucion_${Date.now()}_${limpio}`;
    // Si el servidor no responde, a los 60 s se corta la espera y la ventana muestra el error en vez de
    // quedarse cargando. La dirección es la que devuelve el servidor (el nombre final lo decide él).
    const subida = this.storage.upload(ruta, archivo, { contentType: archivo.type });
    let reloj: any;
    const limite = new Promise<never>((_, rechazar) => {
      reloj = setTimeout(() => rechazar(new Error('TIEMPO_AGOTADO')), 60000);
    });
    let url: string;
    try {
      const guardado = await Promise.race([subida.then((g) => g), limite]);
      url = guardado.url;
    } finally {
      clearTimeout(reloj);
    }
    let hash = '';
    try {
      const digest = await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer());
      hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      hash = '';
    }
    return { url, nombre: archivo.name, hash };
  }

  marcarDevuelto(orderId: string, datos: DatosDevolucion): Observable<DevolucionPagoVista> {
    return this.post<any>(`/v1/orders/${encodeURIComponent(orderId)}/devolucion-pago`, datos).pipe(
      map((r) => r.data as DevolucionPagoVista),
    );
  }

  /** D-807: link nuevo de Bold cuando el anterior ya no sirve (el servidor lo comprueba con Bold). */
  nuevoLinkBold(orderId: string): Observable<{ linkPago: string; linkId: string; venceEn: string; monto: number; nroPedido: string }> {
    return this.postSinLoader<any>(`/v1/orders/${encodeURIComponent(orderId)}/bold/nuevo-link`, {}).pipe(map((r) => r.data));
  }
}
