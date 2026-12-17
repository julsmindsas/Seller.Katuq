import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { BaseService } from './base.service';

/**
 * Trae una imagen remota como data URL (base64) a través del servidor (ticket 1740, ALMARA).
 *
 * El bucket de Google donde vive casi todo el catálogo no manda la cabecera CORS, así que el navegador
 * no la puede leer para dibujarla en un canvas (PDF con html2canvas): salía en blanco. El servidor sí
 * la puede leer. Usa el mismo proxy con candados de las cotizaciones (`/v1/cotizaciones/image-proxy`:
 * solo hosts conocidos o públicos validados, tope de tamaño y de tiempo, solo imágenes).
 */
@Injectable({ providedIn: 'root' })
export class ImagenProxyService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  /** Data URL de la imagen, o '' si no se pudo (nunca lanza). */
  async aDataUrl(url: string): Promise<string> {
    if (!url || url.startsWith('data:')) return url || '';
    try {
      const res = await firstValueFrom(
        this.getSinLoader<{ success: boolean; dataUrl?: string }>(`/v1/cotizaciones/image-proxy?url=${encodeURIComponent(url)}`),
      );
      return (res && res.dataUrl) || '';
    } catch {
      return '';
    }
  }
}
