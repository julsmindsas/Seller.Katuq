import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { ConfigInformes, GestionService } from '../../../../../shared/services/messaging/gestion.service';
import { MiembroEquipo } from '../../../../../shared/services/messaging/messaging.models';

/**
 * Ticket 1695: ajustes de los informes de atención (solo administrador). La fecha desde la que cuentan los chats
 * deja fuera la carga inicial; el envío semanal manda un resumen por correo a quienes se elijan del equipo.
 * Todo apagado hasta que el administrador lo configure; el servidor valida y vuelve a exigir el rol.
 */
@Component({
  selector: 'app-bandeja-informes-ajustes',
  templateUrl: './bandeja-informes-ajustes.component.html',
  styleUrls: ['./bandeja-informes-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaInformesAjustesComponent implements OnInit {
  /** Equipo del comercio (para elegir destinatarios). */
  @Input() equipo: MiembroEquipo[] = [];

  corte = '';
  envioActivo = false;
  destinatarios: string[] = [];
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
    this.gestion.configInformes().subscribe({
      next: (c) => {
        this.aplicar(c);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.informes3.ajustes.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  private aplicar(c: ConfigInformes): void {
    this.corte = c.excluirAntesDe || '';
    this.envioActivo = !!c.envio?.activo;
    this.destinatarios = [...(c.envio?.destinatarios || [])];
  }

  esDestinatario(email: string): boolean {
    return this.destinatarios.includes(email);
  }

  alternar(email: string, marcado: boolean): void {
    this.destinatarios = marcado ? [...new Set([...this.destinatarios, email])] : this.destinatarios.filter((e) => e !== email);
    this.limpiarAviso();
  }

  tocar(): void {
    this.limpiarAviso();
  }

  private limpiarAviso(): void {
    this.ok = false;
    this.error = '';
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.limpiarAviso();
    this.gestion
      .guardarConfigInformes({ excluirAntesDe: this.corte || null, envio: { activo: this.envioActivo, destinatarios: this.destinatarios } })
      .subscribe({
        next: (c) => {
          this.aplicar(c);
          this.guardando = false;
          this.ok = true;
          this.cdr.markForCheck();
        },
        error: (e) => {
          this.guardando = false;
          this.error = e?.status === 422 && e?.error?.message ? e.error.message : this.traducir.instant('notificaciones.informes3.ajustes.errorGuardar');
          this.cdr.markForCheck();
        },
      });
  }

  trackEmail(_i: number, m: MiembroEquipo): string {
    return m.email;
  }
}
