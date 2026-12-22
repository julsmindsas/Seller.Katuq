import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from 'src/app/shared/services/base.service';

export interface TelegramEstado {
  estado: 'conectado' | 'reconectar' | 'sin_conectar';
  cuentaNombre: string | null;
}

export interface ChatWebAjustes {
  nombre: string;
  saludo: string;
  color: string;
  pedirContacto: boolean;
  dominios: string[];
  /** Ticket 1666: Opttia contesta a los visitantes (apagado por defecto). */
  opttia?: boolean;
}

export interface ChatWebEstado {
  estado: 'conectado' | 'reconectar' | 'sin_conectar';
  clave: string | null;
  snippet: string | null;
  config: ChatWebAjustes | null;
}

export interface DestinoWebhook {
  id: string;
  url: string;
  eventos: string[];
  activo: boolean;
  incluirTexto: boolean;
  ultimoEstado: string | null;
  ultimoEn: string | null;
  /** Solo viene al crear: se muestra una vez. */
  secreto?: string;
}

export interface EntregaWebhook {
  evento: string | null;
  destinoId: string | null;
  estado: 'ok' | 'fallido' | 'pendiente';
  intentos: number;
  status: number | null;
  error: string | null;
  creadoEn: string | null;
}

export interface SaludProveedor {
  provider: string;
  ultimoEvento: string | null;
  recibidos24h: number;
  pendientes: number;
  fallidos24h: number;
}

export interface LineaConCosto {
  id: string;
  nombre: string;
  estado: string;
  incluidaEnPlan: boolean;
  adicional: boolean;
  costoMensualCOP: number | null;
  chatsActivos30d: number;
}

export interface CostosLineas {
  resumen: {
    plan: string;
    lineasConectadas: number;
    incluidas: number;
    adicionales: number;
    valorMensualCOP: number | null;
    costoMensualEstimadoCOP: number | null;
    topePorComercio: number;
    porDefinir: boolean;
  };
  lineas: LineaConCosto[];
  periodoDias: number;
}

/** Canales nuevos (Telegram, chat web), webhooks de salida, salud de canales y costo de líneas. Todo con la sesión del comercio. */
@Injectable({ providedIn: 'root' })
export class CanalesExtraService extends BaseService {
  estadoTelegram(): Observable<{ success: boolean; data: any }> {
    return this.get('/v1/meta/connections');
  }
  conectarTelegram(token: string): Observable<any> {
    return this.post('/v1/meta/connections/telegram', { token });
  }
  desconectarTelegram(): Observable<any> {
    return this.delete('/v1/meta/connections/telegram');
  }

  estadoChatWeb(): Observable<{ success: boolean; data: ChatWebEstado }> {
    return this.get('/v1/meta/connections/web');
  }
  guardarChatWeb(a: ChatWebAjustes): Observable<{ success: boolean; data: ChatWebEstado }> {
    return this.put('/v1/meta/connections/web', a);
  }
  apagarChatWeb(): Observable<any> {
    return this.delete('/v1/meta/connections/web');
  }

  listarWebhooks(): Observable<{ success: boolean; data: { destinos: DestinoWebhook[]; eventos: string[]; maximo: number } }> {
    return this.get('/v1/meta/webhooks-salientes');
  }
  crearWebhook(d: { url: string; eventos: string[]; incluirTexto: boolean }): Observable<{ success: boolean; data: DestinoWebhook }> {
    return this.post('/v1/meta/webhooks-salientes', d);
  }
  actualizarWebhook(id: string, d: Partial<DestinoWebhook>): Observable<any> {
    return this.put(`/v1/meta/webhooks-salientes/${encodeURIComponent(id)}`, d);
  }
  borrarWebhook(id: string): Observable<any> {
    return this.delete(`/v1/meta/webhooks-salientes/${encodeURIComponent(id)}`);
  }
  probarWebhook(id: string): Observable<{ success: boolean; data: { ok: boolean; status: number; motivo: string | null } }> {
    return this.post(`/v1/meta/webhooks-salientes/${encodeURIComponent(id)}/probar`, {});
  }
  entregasWebhook(): Observable<{ success: boolean; data: { entregas: EntregaWebhook[] } }> {
    return this.get('/v1/meta/webhooks-salientes-entregas');
  }

  salud(): Observable<{ success: boolean; data: { canales: { canal: string; estado: string; cuentas: number }[]; webhooks: SaludProveedor[] } }> {
    return this.get('/v1/meta/salud');
  }

  costosLineas(): Observable<CostosLineas> {
    return this.get('/v1/messaging/lines/costos');
  }
}
