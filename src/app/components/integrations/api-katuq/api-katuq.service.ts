import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseService } from '../../../shared/services/base.service';

export type EstadoLlave = 'active' | 'revoked' | 'expired';

export interface LlaveApi {
  keyId: string;
  name: string;
  hint: string;
  scopes: string[];
  status: EstadoLlave;
  createdAt: unknown;
  expiresAt: unknown;
  lastUsedAt: unknown;
  createdBy?: string;
}

export interface LimitesLlaves {
  maxActive: number;
  days: number[];
  defaultDays: number;
}

export interface RespuestaListaLlaves {
  success: boolean;
  items: LlaveApi[];
  scopes: string[];
  limits: LimitesLlaves;
}

export interface RespuestaCrearLlave {
  success: boolean;
  /** La llave completa: llega solo en esta respuesta. No se guarda en ningún servicio. */
  key: string;
  item: LlaveApi;
}

export interface RespuestaRevocarLlave {
  success: boolean;
  item: LlaveApi;
}

/** Llaves de la API pública de Katuq que administra el comercio (`/v1/public-api-keys`). */
@Injectable({ providedIn: 'root' })
export class ApiKatuqService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  listar(): Observable<RespuestaListaLlaves> {
    return this.get<RespuestaListaLlaves>('/v1/public-api-keys');
  }

  crear(cuerpo: { name: string; scopes: string[]; days: number }): Observable<RespuestaCrearLlave> {
    return this.post<RespuestaCrearLlave>('/v1/public-api-keys', cuerpo);
  }

  revocar(keyId: string): Observable<RespuestaRevocarLlave> {
    return this.post<RespuestaRevocarLlave>(`/v1/public-api-keys/${encodeURIComponent(keyId)}/revoke`, {});
  }
}
