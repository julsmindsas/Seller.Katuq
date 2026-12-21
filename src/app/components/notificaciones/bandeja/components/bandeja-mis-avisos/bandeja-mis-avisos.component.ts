import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { GestionService, PreferenciasAvisos, TipoAviso } from '../../../../../shared/services/messaging/gestion.service';

/**
 * Ticket 1674: «Mis avisos» de cada asesor. Qué avisos de chats recibe (chat asignado, mensaje nuevo, sin responder,
 * mención, chat pospuesto) y su horario de silencio, propio de cada persona; opcionalmente, sin avisos mientras está
 * Ausente. Vale para la campana, el aviso del navegador y el celular. Todo encendido hasta que la persona lo cambie.
 */
@Component({
  selector: 'app-bandeja-mis-avisos',
  templateUrl: './bandeja-mis-avisos.component.html',
  styleUrls: ['./bandeja-mis-avisos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaMisAvisosComponent implements OnInit {
  /** Claves completas y literales de cada aviso (así el chequeo de i18n las encuentra). */
  readonly tipos: ReadonlyArray<{ id: TipoAviso; clave: string }> = [
    { id: 'asignado', clave: 'notificaciones.misAvisos.tipo.asignado' },
    { id: 'mensaje', clave: 'notificaciones.misAvisos.tipo.mensaje' },
    { id: 'sinResponder', clave: 'notificaciones.misAvisos.tipo.sinResponder' },
    { id: 'mencion', clave: 'notificaciones.misAvisos.tipo.mencion' },
    { id: 'pospuesto', clave: 'notificaciones.misAvisos.tipo.pospuesto' },
  ];
  apagados = new Set<TipoAviso>();
  silencioAusente = false;
  conHorario = false;
  desde = '22:00';
  hasta = '07:00';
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
    this.gestion.misAvisos().subscribe({
      next: (p) => {
        this.aplicar(p);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.misAvisos.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  private aplicar(p: PreferenciasAvisos): void {
    this.apagados = new Set(Object.keys(p.tipos || {}) as TipoAviso[]);
    this.silencioAusente = p.silencioAusente === true;
    this.conHorario = !!p.silencio;
    if (p.silencio) {
      this.desde = p.silencio.desde;
      this.hasta = p.silencio.hasta;
    }
  }

  recibe(id: TipoAviso): boolean {
    return !this.apagados.has(id);
  }

  alternar(id: TipoAviso, marcado: boolean): void {
    const n = new Set(this.apagados);
    if (marcado) n.delete(id);
    else n.add(id);
    this.apagados = n;
    this.tocar();
  }

  tocar(): void {
    this.ok = false;
    this.error = '';
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.tocar();
    const tipos: Partial<Record<TipoAviso, false>> = {};
    this.apagados.forEach((t) => (tipos[t] = false));
    const cuerpo: PreferenciasAvisos = {
      ...(this.apagados.size ? { tipos } : {}),
      ...(this.silencioAusente ? { silencioAusente: true } : {}),
      ...(this.conHorario ? { silencio: { desde: this.desde, hasta: this.hasta } } : {}),
    };
    this.gestion.guardarMisAvisos(cuerpo).subscribe({
      next: (p) => {
        this.aplicar(p);
        this.guardando = false;
        this.ok = true;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : this.traducir.instant('notificaciones.misAvisos.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }

  trackTipo(_i: number, t: { id: string }): string {
    return t.id;
  }
}
