import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { CarteraService } from '../../../../shared/services/cartera/cartera.service';

/** Copia el enlace del cliente: el de una factura o, sin factura, la entrada a su cuenta (ticket 1282). */
export function copiarEnlaceCliente(cartera: CarteraService, toastr: ToastrService, translate: TranslateService, documento: string, factura = ''): void {
  cartera.enlaceCliente(documento, factura).subscribe({
    next: async (r) => {
      try { await navigator.clipboard.writeText(r.url); } catch { window.prompt(translate.instant('cartera.portal.copiar'), r.url); return; }
      if (!factura && !r.contactos) toastr.warning(translate.instant('cartera.portal.copiadoSinCorreo'), '', { timeOut: 8000 });
      else toastr.success(translate.instant('cartera.portal.copiado'));
    },
    error: (e) => toastr.error(e?.error?.message || translate.instant('cartera.portal.noGuardo')),
  });
}
