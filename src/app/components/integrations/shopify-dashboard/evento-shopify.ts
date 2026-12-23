import { TranslateService } from '@ngx-translate/core';

/** Un evento de la actividad de Shopify en palabras: «GCJ2203: se agregaron 3 fotos». */
export function describirEvento(e: any, t: TranslateService): string {
  const referencia = e?.referencia || t.instant('integrations.eventoShopify.sinReferencia');
  const accion = e?.status === 'error' ? 'fallo' : e?.accion === 'cantidad' && e?.anterior == null ? 'cantidadNueva' : e?.accion;
  return `${referencia}: ${t.instant('integrations.eventoShopify.' + (accion || 'actualizado'), { antes: e?.anterior ?? '', ahora: e?.cantidad ?? '' })}`;
}
