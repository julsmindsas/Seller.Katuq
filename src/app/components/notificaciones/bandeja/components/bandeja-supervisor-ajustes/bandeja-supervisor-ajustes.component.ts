import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { GestionService } from '../../../../../shared/services/messaging/gestion.service';

/**
 * Ticket 1668: ajustes de Opttia supervisor (solo administrador). Apagado hasta que el administrador lo encienda; los
 * chats por día son un tope de costo (la IA sale del cupo mensual de atención). Opttia solo señala y sugiere.
 */
@Component({
  selector: 'app-bandeja-supervisor-ajustes',
  templateUrl: './bandeja-supervisor-ajustes.component.html',
  styleUrls: ['./bandeja-supervisor-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaSupervisorAjustesComponent implements OnInit {
  activo = false;
  cupoDia = 30;
  cargando = true;
  guardando = false;
  ok = false;
  error = '';

  constructor(
    private readonly gestion: GestionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.gestion.supervisorConfig().subscribe({
      next: (c) => {
        this.activo = !!c.activo;
        if (c.cupoDia) this.cupoDia = c.cupoDia;
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.supervisor.ajustes.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  tocar(): void {
    this.ok = false;
    this.error = '';
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.tocar();
    this.gestion.guardarSupervisorConfig({ activo: this.activo, cupoDia: Number(this.cupoDia) }).subscribe({
      next: (c) => {
        this.activo = !!c.activo;
        if (c.cupoDia) this.cupoDia = c.cupoDia;
        this.guardando = false;
        this.ok = true;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : this.traducir.instant('notificaciones.supervisor.ajustes.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }
}
