import { Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { BaseService } from './base.service';
import { OPTTIA_MCP_TRANSPORT } from './interceptor/opttia-mcp.context';
import { OPTTIA_APPROVAL_TOOL, OpttiaApprovalCard, OpttiaApprovalResult, parseApprovalResult } from './opttia-approval.types';

/** 'failed': el servidor dijo que no se cambió nada. 'retry': nada pasó, se puede volver a tocar. 'uncertain': no sabemos. */
export class OpttiaApprovalError extends Error {
  constructor(public readonly kind: 'failed' | 'retry' | 'uncertain' | 'revoked', message: string) { super(message); }
}

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

/** Aprueba el cambio de estado de un pedido con el comprobante de la tarjeta. Lo llama la persona, nunca el modelo. */
@Injectable({ providedIn: 'root' })
export class OpttiaApprovalService extends BaseService {
  constructor(http: HttpClient) { super(http); }

  async approve(card: OpttiaApprovalCard, reason?: string): Promise<OpttiaApprovalResult> {
    try {
      const initialized = await this.request('initialize', { protocolVersion: PROTOCOL_VERSIONS[0],
        capabilities: {}, clientInfo: { name: 'katuq-order-approval', version: '1.0.0' } });
      const version = initialized?.protocolVersion;
      if (!PROTOCOL_VERSIONS.includes(version)) throw new OpttiaApprovalError('uncertain', 'No se pudo preparar la aprobación.');
      await this.request('notifications/initialized', undefined, version, true);
      const motivo = (reason || '').trim().slice(0, 500);
      const response = await this.request('tools/call', {
        name: 'approve_katuq_change', arguments: { herramienta: OPTTIA_APPROVAL_TOOL,
          argumentos: { ...card.argumentos }, comprobante: card.comprobante, ...(motivo ? { motivo } : {}) },
      }, version);
      let payload: any;
      try { payload = JSON.parse(response?.content?.find((part: any) => part.type === 'text')?.text || 'null'); }
      catch { throw new OpttiaApprovalError('uncertain', 'No se pudo comprobar el resultado.'); }
      if (response?.isError === true) {
        if (payload?.code === 'PEDIDO_RATE_LIMIT') {
          throw new OpttiaApprovalError('retry', 'Espera un minuto antes de volver a aprobar. Todavía no se cambió nada.');
        }
        const message = typeof payload?.message === 'string' && payload.message.trim()
          ? payload.message.slice(0, 400) : 'No se cambió nada. Pídele a Opttia que prepare el cambio de nuevo.';
        throw new OpttiaApprovalError('failed', message);
      }
      const result = parseApprovalResult(payload);
      if (!result) throw new OpttiaApprovalError('uncertain', 'No se pudo comprobar el resultado.');
      return result;
    } catch (error: any) {
      if (error instanceof OpttiaApprovalError) throw error;
      throw new OpttiaApprovalError([401, 403, 423].includes(error?.status) ? 'revoked' : 'uncertain',
        'No se pudo comprobar el resultado.');
    }
  }

  private async request(method: string, params?: unknown, version?: string, notification = false): Promise<any> {
    const id = crypto.randomUUID();
    const body = { jsonrpc: '2.0', ...(notification ? {} : { id }), method, ...(params === undefined ? {} : { params }) };
    let headers = new HttpHeaders({ Accept: 'application/json, text/event-stream' });
    if (version) headers = headers.set('MCP-Protocol-Version', version);
    const response = await firstValueFrom(this.postSinLoader<any>('/v1/opttia/mcp', body, {
      context: new HttpContext().set(OPTTIA_MCP_TRANSPORT, true), headers,
    }).pipe(timeout(20000)));
    if (notification) return null;
    if (response?.jsonrpc !== '2.0' || response.id !== id || response.error !== undefined || !response.result) {
      throw new OpttiaApprovalError('uncertain', 'Katuq no devolvió un resultado verificable.');
    }
    return response.result;
  }
}
