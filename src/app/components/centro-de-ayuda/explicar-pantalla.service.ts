import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';
import { CompanyFeaturesService } from '../../shared/services/company-features.service';
import { CentroAyudaService } from './centro-ayuda.service';
import { ExplicacionPantalla } from './centro-ayuda.models';
import { normalizarRuta } from './ayuda-para-pantalla';

/** Escapa el texto antes de armar el HTML del diálogo: nada del servidor se inserta como HTML. */
function esc(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * «¿Cómo funciona esto?» (ticket 1439): botón del encabezado que explica la pantalla abierta con los artículos del
 * centro de ayuda que hablan de ella y lo que la empresa tiene configurado. Solo se ofrece con la bandera
 * `centroDeAyuda`; si el servidor no responde, el diálogo lo dice y ofrece abrir el centro de ayuda.
 */
@Injectable({ providedIn: 'root' })
export class ExplicarPantallaService {
  readonly disponible$ = this.features.isEnabled$('centroDeAyuda');

  constructor(
    private readonly ayuda: CentroAyudaService,
    private readonly router: Router,
    private readonly translate: TranslateService,
    private readonly features: CompanyFeaturesService,
  ) {}

  abrir(): void {
    const ruta = normalizarRuta(this.router.url);
    if (!ruta) return;
    this.ayuda.explicar(ruta).subscribe({
      next: (r) => this.mostrar(r.data),
      error: () => this.mostrar(null),
    });
  }

  private mostrar(d: ExplicacionPantalla | null): void {
    const t = (k: string, p?: object) => esc(this.translate.instant(k, p));
    const partes: string[] = [];
    if (!d) {
      partes.push(`<p>${t('centroAyuda.explicar.error')}</p>`);
    } else {
      if (d.articulos.length) {
        partes.push(`<h3 class="explicar-sub">${t('centroAyuda.explicar.articulos')}</h3><ul class="explicar-lista">` +
          d.articulos.map((a) => `<li><a href="#/centro-de-ayuda/articulo/${encodeURIComponent(a.id)}" data-explicar-ir="${esc(a.id)}">${esc(a.title)}</a>${a.summary ? `<br><small>${esc(a.summary)}</small>` : ''}</li>`).join('') + '</ul>');
      } else {
        partes.push(`<p>${t('centroAyuda.explicar.sinArticulos')}</p>`);
      }
      if (d.configuracion && d.configuracion.total) {
        partes.push(`<h3 class="explicar-sub">${t('centroAyuda.explicar.configuracion', { listos: d.configuracion.listos, total: d.configuracion.total })}</h3><ul class="explicar-lista">` +
          d.configuracion.items.map((i) => `<li>${i.listo ? '✔' : '○'} ${esc(i.titulo)}</li>`).join('') + '</ul>');
      }
    }
    Swal.fire({
      title: this.translate.instant('centroAyuda.explicar.titulo'),
      html: `<div class="explicar-cuerpo">${partes.join('')}</div>`,
      showCancelButton: true,
      confirmButtonText: this.translate.instant('centroAyuda.explicar.abrirCentro'),
      cancelButtonText: this.translate.instant('centroAyuda.explicar.cerrar'),
      confirmButtonColor: '#5F3FE0',
      didOpen: (el) => {
        el.querySelectorAll('a[data-explicar-ir]').forEach((a) => a.addEventListener('click', (ev) => {
          ev.preventDefault();
          Swal.close();
          this.router.navigate(['/centro-de-ayuda/articulo', (a as HTMLElement).getAttribute('data-explicar-ir')]);
        }));
      },
    }).then((r) => { if (r.isConfirmed) this.router.navigate(['/centro-de-ayuda']); });
  }
}
