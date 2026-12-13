import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { catchError, firstValueFrom, map, of, startWith, Subject, switchMap, tap } from 'rxjs';
import Swal from 'sweetalert2';
import type { DispatchState } from '../../services/mobile-campaigns.service';
import { MePlataforma } from '../../../../components/plataforma/plataforma.tipos';
import { CampaignChannelsComponent, CampaignListComponent } from '../campaign-controls';
import { appLabels, categoryLabels, MobileCampaignsService, Reach, statusLabels, systemLabels } from '../../services/mobile-campaigns.service';

@Component({
  standalone: true, imports: [CommonModule, RouterModule, ReactiveFormsModule, CampaignChannelsComponent, CampaignListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mobile-campaigns.component.html',
  styleUrls: ['./mobile-campaigns.component.scss'],
})
export class MobileCampaignsComponent {
  readonly apps = appLabels;
  readonly systems = systemLabels;
  readonly categories = categoryLabels;
  readonly states = statusLabels;
  readonly access: MePlataforma | null = this.route.snapshot.data['access'];
  readonly filters = this.fb.nonNullable.group({ q: '', date: '', category: '', status: '', app: '', platform: '' });
  readonly reload = new Subject<void>();
  changingDispatch = false;
  dispatchMessage = '';
  readonly page$ = this.route.queryParams.pipe(
    tap(params => this.filters.reset(params)),
    switchMap(params => this.reload.pipe(
      startWith(undefined),
      switchMap(() => this.service.list(this.filters.getRawValue(), params['cursor']).pipe(
        tap(data => this.syncDispatch(data.dispatch?.enabled === true)),
        map(data => ({
          ...data, loading: false, error: '',
          items: data.items.map(c => ({
            ...c, accepted: sum(c.results, 'accepted'), opened: sum(c.results, 'opened'),
          })),
        })),
        catchError(e => of({ items: [], nextCursor: null, dispatch: null, loading: false, error: e.status === 403
          ? 'No tienes acceso a estas campañas.' : 'No se pudo consultar el historial.' })),
        startWith({ items: [], nextCursor: null, dispatch: null, loading: true, error: '' }),
      )),
    )),
  );

  constructor(public readonly route: ActivatedRoute, private router: Router, private fb: FormBuilder,
              private service: MobileCampaignsService, private cd: ChangeDetectorRef) {}

  private syncDispatch(enabled: boolean): void {
    if (this.access?.esOperador && this.access.banderas) this.access.banderas['mobileCampaignsDispatchEnabled'] = enabled;
  }

  async changeDispatch(state: DispatchState): Promise<void> {
    if (!this.access?.esOperador || this.changingDispatch) return;
    this.changingDispatch = true;
    this.dispatchMessage = '';
    const action = state.enabled ? 'Pausar envíos' : 'Activar envíos';
    try {
      const result = await Swal.fire({
        title: action + ' de campañas de la app',
        text: state.enabled
          ? 'Las campañas pendientes no se reanudarán. Los avisos ya enviados al proveedor no se pueden retirar.'
          : 'Activar no envía avisos. Solo saldrán las campañas que confirmes después, con el permiso de cada persona.',
        showCancelButton: true, cancelButtonText: 'Cancelar', confirmButtonText: action, focusCancel: true,
      });
      if (!result.isConfirmed) return;
      const saved = await firstValueFrom(this.service.setDispatch(!state.enabled, state.revision));
      this.syncDispatch(saved.enabled);
      this.dispatchMessage = saved.enabled ? 'Envíos activados. No se envió ninguna campaña al activar.' : 'Envíos pausados.';
      this.reload.next();
    } catch (error) {
      this.dispatchMessage = (error as { status?: number })?.status === 409 ? 'El estado cambió. Revisa el valor actual.' : 'No pudimos confirmar el cambio. Revisa el estado.';
      this.reload.next();
    } finally {
      this.changingDispatch = false;
      this.cd.markForCheck();
    }
  }

  search(cursor?: string): void {
    const queryParams = { ...this.filters.getRawValue(), cursor };
    Object.keys(queryParams).forEach(key => { if (!queryParams[key]) delete queryParams[key]; });
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }
}

// Sin medición en un grupo habilitado no se presenta un total parcial como si fuera definitivo.
function sum(results: Reach | null, field: 'accepted' | 'opened'): number | string {
  const groups = results?.groups.filter(g => g.available);
  if (!groups?.length || groups.some(g => g[field] == null)) return 'Sin datos';
  return groups.reduce((n, group) => n + group[field], 0);
}
