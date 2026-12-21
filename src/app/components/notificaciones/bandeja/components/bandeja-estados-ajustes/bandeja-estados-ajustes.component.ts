import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { AtencionService } from '../../../../../shared/services/messaging/atencion.service';
import { EstadoPropio, MiembroEquipo, TiemposEstados } from '../../../../../shared/services/messaging/messaging.models';
import { CLAVE_ESTADO_BASE } from '../bandeja-shell/estados-asesor.util';

/**
 * Ticket 1303: estados del asesor que define el comercio (cada uno dice si la persona recibe chats nuevos) y el tiempo
 * que cada persona pasó en cada estado en los últimos 7 días. El servidor valida y vuelve a exigir el rol.
 */
@Component({
  selector: 'app-bandeja-estados-ajustes',
  templateUrl: './bandeja-estados-ajustes.component.html',
  styleUrls: ['./bandeja-estados-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaEstadosAjustesComponent implements OnInit {
  @Input() equipo: MiembroEquipo[] = [];

  propios: EstadoPropio[] = [];
  base: EstadoPropio[] = [];
  max = 12;
  cargando = true;
  guardando = false;
  ok = false;
  error = '';
  tiempos: TiemposEstados | null = null;
  errorTiempos = false;
  columnas: Array<{ id: string; nombre: string }> = [];

  constructor(
    private readonly atencion: AtencionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.atencion.estados().subscribe({
      next: (r) => {
        this.propios = (r.propios || []).map((e) => ({ ...e }));
        this.base = r.base || [];
        this.max = r.max || 12;
        this.cargando = false;
        this.cargarTiempos();
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.estados.ajustes.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  nombreBase(id: string): string {
    return this.traducir.instant(CLAVE_ESTADO_BASE[id] || id);
  }

  agregar(): void {
    if (this.propios.length >= this.max) return;
    this.propios = [...this.propios, { nombre: '', recibe: false }];
    this.tocar();
  }

  quitar(i: number): void {
    this.propios = this.propios.filter((_, k) => k !== i);
    this.tocar();
  }

  cambiar(i: number, parte: Partial<EstadoPropio>): void {
    this.propios = this.propios.map((e, k) => (k === i ? { ...e, ...parte } : e));
    this.tocar();
  }

  trackIndice(i: number): number {
    return i;
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.ok = false;
    this.error = '';
    const lista = this.propios.map((e) => ({ ...(e.id ? { id: e.id } : {}), nombre: (e.nombre || '').trim(), recibe: !!e.recibe }));
    this.atencion.guardarEstados(lista).subscribe({
      next: (r) => {
        this.propios = (r.propios || []).map((e) => ({ ...e }));
        this.guardando = false;
        this.ok = true;
        this.cargarTiempos();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.guardando = false;
        this.error = (err && err.error && err.error.message) || this.traducir.instant('notificaciones.estados.ajustes.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }

  /** Nombre de la persona: el del equipo si se conoce, si no su correo. */
  nombreDe(email: string): string {
    return (this.equipo || []).find((m) => m.email === email)?.nombre || email;
  }

  /** «1 h 5 min», «12 min» o «—» si no hay tiempo. */
  duracion(seg: number | undefined): string {
    if (!seg || seg < 60) return seg ? '<1 min' : '—';
    const h = Math.floor(seg / 3600);
    const m = Math.floor((seg % 3600) / 60);
    return h ? `${h} h ${m} min` : `${m} min`;
  }

  private cargarTiempos(): void {
    this.atencion.tiemposDeEstado().subscribe({
      next: (t) => {
        this.tiempos = t;
        this.errorTiempos = false;
        const usados = new Set<string>();
        for (const p of t.personas || []) Object.keys(p.estados || {}).forEach((k) => usados.add(k));
        const todos: Array<{ id: string; nombre: string }> = [
          ...this.base.map((b) => ({ id: b.id as string, nombre: this.nombreBase(b.id as string) })),
          ...this.propios.filter((p) => !!p.id).map((p) => ({ id: p.id as string, nombre: p.nombre })),
        ];
        this.columnas = todos.filter((c) => usados.has(c.id));
        for (const id of usados) if (!this.columnas.some((c) => c.id === id)) this.columnas.push({ id, nombre: id });
        this.cdr.markForCheck();
      },
      error: () => {
        this.errorTiempos = true;
        this.cdr.markForCheck();
      },
    });
  }

  private tocar(): void {
    this.ok = false;
    this.error = '';
    this.cdr.markForCheck();
  }
}
