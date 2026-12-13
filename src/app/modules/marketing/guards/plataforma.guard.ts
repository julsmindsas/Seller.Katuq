import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { catchError, map, Observable, of } from 'rxjs';
import type { MePlataforma } from '../../../components/plataforma/plataforma.tipos';
import type { PlataformaService } from '../../../components/plataforma/servicios/plataforma.service';

/**
 * Solo el Super Administrador de Julsmind (D-485): la pauta de Katuq no es
 * de ningún comercio. Es una ayuda de navegación; el servidor valida de nuevo
 * con la empresa del token.
 */
export function esPlataformaKatuq(): boolean {
  try {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const empresa = String(user.company || '').trim().toLowerCase();
    return user.rol === 'Super Administrador' && empresa === 'julsmind';
  } catch {
    return false;
  }
}

/** El menú y Marketing solo ofrecen el canal tras confirmar la bandera en plataforma. */
export function mobileCampaignAccess(platform: PlataformaService): Observable<MePlataforma | null> {
  if (!esPlataformaKatuq()) return of(null);
  return platform.me().pipe(
    map(({ ok, datos }) => ok && datos?.esPlataforma === true &&
      datos.banderas?.['mobileCampaignsEnabled'] === true ? datos : null),
    catchError(() => of(null)),
  );
}

@Injectable()
export class PlataformaGuard implements CanActivate {
  constructor(private router: Router) {}

  canActivate(): boolean {
    if (esPlataformaKatuq()) return true;
    this.router.navigate(['/marketing']);
    return false;
  }
}
