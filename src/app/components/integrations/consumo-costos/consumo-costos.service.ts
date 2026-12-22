import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from 'src/app/shared/services/base.service';

export type Agrupar = 'hora' | 'dia' | 'semana' | 'mes';
export type Corte = 'linea' | 'cola' | 'asesor' | 'origen' | 'tipo';

export interface FilaConsumo {
  clave: string;
  nombre?: string;
  enviados: number;
  recibidos: number;
  costoCOP: number;
  costoEstimadoMetaCOP: number | null;
}

export interface Consumo {
  periodo: { desde: string; hasta: string; dias: number; agrupar: Agrupar };
  corte: Corte;
  totales: {
    mensajesEnviados: number;
    mensajesRecibidos: number;
    chatsRecibidos: number;
    chatsIniciados: number;
    chatsAtendidos: number;
    costoCOP: number;
    costoEstimadoMetaCOP: number | null;
    costoPorMensajeCOP: number | null;
    mensajesSinTarifa: number;
  };
  anterior: { desde: string; hasta: string; mensajesEnviados: number; mensajesRecibidos: number; chats: number; costoCOP: number };
  porPeriodo: FilaConsumo[];
  porCorte: FilaConsumo[];
  porTipo: FilaConsumo[];
  tarifa: { desde: string; moneda: string } | null;
  porDefinir: boolean;
  saldo: { saldoCOP: number; totalConsumidoCOP: number; estado: string | null } | null;
  proyeccion: { diasRestantes: number | null; gastoDiarioCOP: number } | null;
  truncado: boolean;
  nota: string;
}

export interface Calculadora {
  vigente: { desde: string; moneda: string } | null;
  total: number | null;
  porDefinir: boolean;
  detalle: Record<string, { cantidad: number; tarifa: number | null; subtotal: number | null }>;
  buenasPracticas: string[];
}

export interface CostoEstimado {
  categoria: string;
  costoCOP: number | null;
  porDefinir: boolean;
  vigente: { desde: string; moneda: string } | null;
}

/** Consumo y costos de WhatsApp, calculadora de tarifas de Meta y costo por mensaje (ticket 1404). Solo lectura. */
@Injectable({ providedIn: 'root' })
export class ConsumoCostosService extends BaseService {
  consumo(p: { desde?: string; hasta?: string; agrupar?: Agrupar; corte?: Corte }): Observable<Consumo> {
    const q = Object.entries(p)
      .filter(([, v]) => !!v)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&');
    return this.get<Consumo>(`/v1/messaging/lines/consumo${q ? '?' + q : ''}`);
  }

  calculadora(c: { marketing: number; utilidad: number; autenticacion: number; servicio: number }): Observable<Calculadora> {
    const q = Object.entries(c).map(([k, v]) => `${k}=${Math.max(0, Math.floor(Number(v) || 0))}`).join('&');
    return this.get<Calculadora>(`/v1/messaging/lines/calculadora?${q}`);
  }

  costoEstimado(categoria: string): Observable<CostoEstimado> {
    return this.get<CostoEstimado>(`/v1/messaging/lines/costo-estimado?categoria=${encodeURIComponent(categoria)}`);
  }

  /** Solo la plataforma (Super Administrador): el servidor lo exige igual. */
  guardarTarifa(t: { desde: string; marketing: number; utilidad: number; autenticacion: number; servicio: number }): Observable<{ vigencias: any[] }> {
    return this.put('/v1/messaging/lines/tarifas', t);
  }

  costoDeChat(threadId: string): Observable<{ costoCOP: number | null; mensajes: number; aplica: boolean }> {
    return this.get(`/v1/messaging/atencion/threads/${encodeURIComponent(threadId)}/costo`);
  }
}
