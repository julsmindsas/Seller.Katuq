import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { BaseService } from 'src/app/shared/services/base.service';

export type VotoOpttia = 'arriba' | 'abajo';

/** Ticket 1311: pulgar del asesor sobre una respuesta automática de Opttia. Un solo pedido de votos por chat. */
@Injectable({ providedIn: 'root' })
export class OpttiaVotosService extends BaseService {
  private readonly porChat = new Map<string, BehaviorSubject<Record<string, VotoOpttia>>>();
  constructor(http: HttpClient) { super(http); }

  private ruta(threadId: string): string {
    return `/v1/messaging/atencion/threads/${encodeURIComponent(threadId)}/opttia`;
  }

  votos(threadId: string): Observable<Record<string, VotoOpttia>> {
    let s = this.porChat.get(threadId);
    if (!s) {
      s = new BehaviorSubject<Record<string, VotoOpttia>>({});
      this.porChat.set(threadId, s);
      this.get<{ votos: Record<string, VotoOpttia> }>(`${this.ruta(threadId)}/calificaciones`).subscribe({ next: (r) => s!.next(r?.votos || {}), error: () => undefined });
    }
    return s.asObservable();
  }

  calificar(threadId: string, mensajeId: string, voto: VotoOpttia, motivo?: string): Observable<{ ok: boolean }> {
    const obs = this.post<{ ok: boolean }>(`${this.ruta(threadId)}/calificar`, { mensajeId, voto, motivo: motivo || undefined });
    obs.subscribe({ next: () => { const s = this.porChat.get(threadId); if (s) s.next({ ...s.value, [mensajeId]: voto }); }, error: () => undefined });
    return obs;
  }
}
