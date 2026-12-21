import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import Swal from 'sweetalert2';
import { BaseService } from 'src/app/shared/services/base.service';

export interface RespuestaCanalesCatalogo {
  success: boolean;
  data?: { actualizados?: number; ignorados?: number; productos?: number };
  code?: string;
  message?: string;
}

/** A quién se le aplica: productos elegidos o una categoría (con sus subcategorías). */
export interface ObjetivoCanales { cds?: string[]; categoria?: string; }

/**
 * «Catálogo web» y «Catálogo por link» de los productos (ticket 1389, E1.16). Servicio sobre `BaseService`: el interceptor
 * agrega la sesión y la empresa la fija el servidor. Escribe solo `canalesCatalogo` del producto.
 */
@Injectable({ providedIn: 'root' })
export class CanalesCatalogoService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  guardar(objetivo: ObjetivoCanales, canales: { web?: boolean; link?: boolean }, soloContar = false): Observable<RespuestaCanalesCatalogo> {
    return this.post<RespuestaCanalesCatalogo>('/v1/productos/catalog-channels', { ...objetivo, ...canales, ...(soloContar ? { soloContar: true } : {}) });
  }

  /**
   * Edición masiva: pregunta qué canal y si agregar o quitar, muestra cuántos productos alcanza y aplica.
   * Devuelve lo aplicado (para refrescar la pantalla) o null si la persona cancela o falla.
   */
  async editarMasivo(objetivo: ObjetivoCanales, etiqueta: string, avisar: (ok: boolean, texto: string) => void): Promise<{ web?: boolean; link?: boolean } | null> {
    const html = `
      <p style="text-align:left;margin:0 0 10px;font-size:14px">${etiqueta}</p>
      <label style="display:block;text-align:left;font-size:12px;text-transform:uppercase;color:#6f6a8e;margin-bottom:4px">Canal</label>
      <select id="cc-canal" class="swal2-select" style="width:100%;margin:0 0 12px">
        <option value="web">Catálogo web</option><option value="link">Catálogo por link</option><option value="ambos">Los dos</option>
      </select>
      <label style="display:block;text-align:left;font-size:12px;text-transform:uppercase;color:#6f6a8e;margin-bottom:4px">Qué hacer</label>
      <select id="cc-accion" class="swal2-select" style="width:100%;margin:0">
        <option value="agregar">Agregar al catálogo</option><option value="quitar">Quitar del catálogo</option>
      </select>`;
    const r = await Swal.fire({
      title: 'Catálogos', html, showCancelButton: true, confirmButtonText: 'Aplicar', cancelButtonText: 'Cancelar', confirmButtonColor: '#5F3FE0',
      preConfirm: () => {
        const canal = (document.getElementById('cc-canal') as HTMLSelectElement).value;
        const accion = (document.getElementById('cc-accion') as HTMLSelectElement).value;
        const valor = accion === 'agregar';
        return { ...(canal !== 'link' ? { web: valor } : {}), ...(canal !== 'web' ? { link: valor } : {}) };
      },
    });
    if (!r.isConfirmed || !r.value) return null;
    const canales = r.value as { web?: boolean; link?: boolean };
    try {
      const cuenta = await this.guardar(objetivo, canales, true).toPromise();
      const n = cuenta?.data?.productos ?? 0;
      if (!n) { avisar(false, 'No hay productos para cambiar.'); return null; }
      const ok = await Swal.fire({
        title: `¿Aplicar a ${n} producto${n !== 1 ? 's' : ''}?`, text: 'Solo cambia en qué catálogos aparecen. No cambia precios ni existencias.',
        icon: 'question', showCancelButton: true, confirmButtonText: 'Sí, aplicar', cancelButtonText: 'Cancelar', confirmButtonColor: '#5F3FE0',
      });
      if (!ok.isConfirmed) return null;
      const res = await this.guardar(objetivo, canales).toPromise();
      const a = res?.data?.actualizados ?? 0;
      avisar(true, `${a} producto${a !== 1 ? 's' : ''} actualizado${a !== 1 ? 's' : ''}.`);
      return canales;
    } catch (e: any) {
      avisar(false, String(e?.error?.message || 'No pudimos guardar los catálogos. Intenta de nuevo.'));
      return null;
    }
  }
}
