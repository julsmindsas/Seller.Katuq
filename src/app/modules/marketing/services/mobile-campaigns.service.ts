import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { queryString } from '../../../components/plataforma/logica/consulta';
import { SobrePlataforma } from '../../../components/plataforma/plataforma.tipos';
import { BaseService } from '../../../shared/services/base.service';
import { SKIP_LOADER } from '../../../shared/services/interceptor/loader.interceptor';
import { SIN_AVISO_NEGOCIO } from '../../../shared/services/interceptor/sin-aviso-negocio.context';

export const appLabels = { gestion: 'Gestión', delivery: 'Delivery' };
export const systemLabels = { android: 'Android', ios: 'iOS' };
export const categoryLabels = { news: 'Novedades', offers: 'Promociones' };
export const scopeLabels = { company: 'Vinculados a comercios', independent: 'Mensajeros independientes', both: 'Comercios e independientes' };
export const statusLabels = {
  draft: 'Borrador', scheduled: 'Programada', running: 'En curso', completed: 'Finalizada',
  partial: 'Parcial', failed: 'Fallida', cancelled: 'Cancelada',
};

type App = keyof typeof appLabels;
export interface DispatchState { enabled: boolean; revision: string; }
type Platform = keyof typeof systemLabels;

export interface CampaignImage { id: string; alt: string }

export interface CampaignDraft {
  name: string;
  title: string;
  body: string;
  category: keyof typeof categoryLabels;
  apps: App[];
  platforms: Platform[];
  audience: { scope: keyof typeof scopeLabels; companyId?: string; plan?: string; account?: string };
  destinations: Partial<Record<App, 'home' | 'campaign'>>;
  detail?: { text: string; conditions?: string; images: CampaignImage[] };
  scheduledAt: string | null;
}

export interface AudienceOptions {
  companies: { id: string; name: string; plan: string }[];
  plans: string[];
  accounts: { id: string; label: string; app: App }[];
}

export interface Reach {
  accounts: number;
  installations: number;
  groups: {
    app: App; platform: Platform; accounts: number; installations: number;
    available: boolean; excluded: Record<string, number>;
    accepted?: number; failed?: number; unknown?: number; opened?: number; skipped?: number;
  }[];
}

export interface CampaignPreview extends Reach {
  testAvailable?: boolean;
  previewId: string;
  expiresAt: string;
}

export interface MobileCampaign extends CampaignDraft {
  testOnly?: boolean;
  id: string;
  version: number;
  status: keyof typeof statusLabels;
  createdAt: string;
  updatedAt: string;
  results: Reach | null;
  actions?: { action: string; at: string; actor: string }[];
}

@Injectable({ providedIn: 'root' })
export class MobileCampaignsService extends BaseService {
  private readonly endpoint = environment.urlApi + '/v1/platform/mobile-campaigns';

  constructor(http: HttpClient) { super(http); }

  // La pantalla presenta sus propios estados. Un rechazo de plataforma no es un aviso de suscripción.
  private request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, body?: unknown, headers?: Record<string, string>): Observable<T> {
    return this.http.request<SobrePlataforma<T>>(method, this.endpoint + path, {
      body, headers, context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true),
    }).pipe(map(response => {
      if (!response?.ok || !response.datos) throw new Error('Respuesta no disponible.');
      return response.datos;
    }));
  }

  list(filters: Record<string, string>, cursor?: string) {
    return this.request<{ items: MobileCampaign[]; nextCursor: string | null; dispatch?: DispatchState }>('GET', queryString({ ...filters, cursor }));
  }

  setDispatch(enabled: boolean, revision: string) {
    return this.request<{ enabled: boolean }>('PUT', '/dispatch', { enabled, revision });
  }

  options(filters: Record<string, string>) {
    return this.request<AudienceOptions>('GET', '/audience-options' + queryString(filters));
  }

  detail(id: string) {
    return this.request<MobileCampaign>('GET', '/' + encodeURIComponent(id));
  }

  create(draft: CampaignDraft, idempotencyKey: string) {
    return this.request<MobileCampaign>('POST', '', { ...draft, idempotencyKey });
  }

  update(id: string, version: number, draft: CampaignDraft) {
    return this.request<MobileCampaign>('PATCH', '/' + encodeURIComponent(id), { ...draft, version });
  }

  uploadImage(id: string, version: number, file: File) {
    const body = new FormData();
    body.append('archivo', file);
    return this.request<{ id: string; version: number }>('POST', '/' + encodeURIComponent(id) + '/images',
      body, { 'If-Match': String(version) });
  }

  image(id: string, imageId: string): Observable<Blob> {
    const path = '/' + encodeURIComponent(id) + '/images/' + encodeURIComponent(imageId);
    return this.http.get(this.endpoint + path, {
      responseType: 'blob', context: new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true),
    }).pipe(map(file => {
      if (!['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 1024 * 1024) {
        throw new Error('Imagen no disponible.');
      }
      return file;
    }));
  }

  estimate(draft: CampaignDraft) {
    return this.request<Reach>('POST', '/estimate', draft);
  }

  preview(id: string, version: number) {
    return this.request<CampaignPreview>('POST', '/' + encodeURIComponent(id) + '/preview', { version });
  }

  confirm(id: string, version: number, previewId: string, confirmAll: boolean, idempotencyKey: string, testOnly = false) {
    return this.request<MobileCampaign>('POST', '/' + encodeURIComponent(id) + '/confirm', {
      version, previewId, confirmAll, idempotencyKey, ...(testOnly && { testOnly: true }),
    });
  }

  cancel(id: string, version: number, idempotencyKey: string) {
    return this.request<MobileCampaign>('POST', '/' + encodeURIComponent(id) + '/cancel', { version, idempotencyKey });
  }
}
