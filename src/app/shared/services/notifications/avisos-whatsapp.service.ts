import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from '../base.service';

export interface LineaAvisos {
  id: string;
  nombre: string;
  telefono: string | null;
  /** Conectada directo con Meta: Meta cobra la tarifa al comercio y Katuq no descuenta saldo. */
  metaDirecto: boolean;
}

export interface EstadoAvisosWhatsapp {
  canalEncendido: boolean;
  terminosAceptados: boolean;
  lineaAvisos: string | null;
  lineas: LineaAvisos[];
  costos: {
    katuq: { cobra: boolean; precioCOP: number };
    propia: { cobra: boolean };
    sms: { cobra: boolean };
    cobro: 'recarga';
  };
  efectivo: { origen: 'katuq' | 'propia'; cobraKatuq: boolean; precioCOP: number };
}

/** Ticket 1669: línea de envío y costos de los avisos de pedidos por WhatsApp (empresa de la sesión). */
@Injectable({ providedIn: 'root' })
export class AvisosWhatsappService extends BaseService {
  private readonly base = '/v1/notification-preferences/avisos-whatsapp';

  constructor(http: HttpClient) {
    super(http);
  }

  estado(): Observable<EstadoAvisosWhatsapp> {
    return this.get<EstadoAvisosWhatsapp>(this.base);
  }

  /** `null` = número de Katuq. */
  elegirLinea(lineId: string | null): Observable<{ success: boolean; lineaAvisos: string | null }> {
    return this.put(`${this.base}/linea`, { lineId });
  }
}
