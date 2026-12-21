import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { ClaveAutomatico, ConfigAutomaticos, GestionService, InterruptorAutomatico, MensajeAutomatico } from '../../../../../shared/services/messaging/gestion.service';

/** Una fila editable: un mensaje automático nuevo. */
interface FilaAuto {
  id: ClaveAutomatico;
  clave: string;
  ayuda: string;
  conMinutos: boolean;
  activo: boolean;
  texto: string;
  minutos: number | null;
}

/**
 * Ticket 1305: mensajes automáticos de la conversación. Todos vienen apagados: cada uno se enciende por separado y lleva
 * sus variables ({cliente}, {asesor}, {comercio}). Aquí también están el interruptor de los mensajes que ya existían
 * (bienvenida, fuera de horario y cierre: apagar no borra el texto) y el texto de cierre según el motivo.
 */
@Component({
  selector: 'app-bandeja-automaticos-ajustes',
  templateUrl: './bandeja-automaticos-ajustes.component.html',
  styleUrls: ['./bandeja-automaticos-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaAutomaticosAjustesComponent implements OnInit {
  filas: FilaAuto[] = [];
  /** Interruptores de los mensajes que ya existían: true = encendido. */
  interruptores: Array<{ id: InterruptorAutomatico; clave: string; encendido: boolean }> = [];
  porMotivo: Array<{ motivo: string; texto: string }> = [];
  motivos: string[] = [];
  cargando = true;
  guardando = false;
  ok = false;
  error = '';

  /** Claves literales (así el chequeo de i18n las encuentra). */
  private static readonly DEFINICION: ReadonlyArray<Pick<FilaAuto, 'id' | 'clave' | 'ayuda' | 'conMinutos'>> = [
    { id: 'agenteAsignado', clave: 'notificaciones.automaticos.agenteAsignado', ayuda: 'notificaciones.automaticos.agenteAsignadoAyuda', conMinutos: false },
    { id: 'sinAgentes', clave: 'notificaciones.automaticos.sinAgentes', ayuda: 'notificaciones.automaticos.sinAgentesAyuda', conMinutos: false },
    { id: 'enEspera', clave: 'notificaciones.automaticos.enEspera', ayuda: 'notificaciones.automaticos.enEsperaAyuda', conMinutos: true },
    { id: 'inactividad', clave: 'notificaciones.automaticos.inactividad', ayuda: 'notificaciones.automaticos.inactividadAyuda', conMinutos: true },
    { id: 'volverConAsesor', clave: 'notificaciones.automaticos.volverConAsesor', ayuda: 'notificaciones.automaticos.volverConAsesorAyuda', conMinutos: false },
    { id: 'cierreAuto', clave: 'notificaciones.automaticos.cierreAuto', ayuda: 'notificaciones.automaticos.cierreAutoAyuda', conMinutos: false },
  ];
  private static readonly SWITCHES: ReadonlyArray<{ id: InterruptorAutomatico; clave: string }> = [
    { id: 'bienvenida', clave: 'notificaciones.automaticos.sw.bienvenida' },
    { id: 'fueraHorario', clave: 'notificaciones.automaticos.sw.fueraHorario' },
    { id: 'cierre', clave: 'notificaciones.automaticos.sw.cierre' },
  ];

  constructor(
    private readonly gestion: GestionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.gestion.automaticos().subscribe({
      next: (c) => {
        this.aplicar(c);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.automaticos.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  private aplicar(c: ConfigAutomaticos): void {
    this.filas = BandejaAutomaticosAjustesComponent.DEFINICION.map((d) => {
      const m: MensajeAutomatico | undefined = c.mensajes[d.id];
      return { ...d, activo: !!m?.activo, texto: m?.texto || '', minutos: m?.minutos ?? null };
    });
    this.interruptores = BandejaAutomaticosAjustesComponent.SWITCHES.map((s) => ({ ...s, encendido: !c.apagados.includes(s.id) }));
    this.porMotivo = (c.cierrePorMotivo || []).map((r) => ({ ...r }));
    this.motivos = c.motivos || [];
  }

  cambiar(i: number, parte: Partial<FilaAuto>): void {
    this.filas = this.filas.map((f, k) => (k === i ? { ...f, ...parte } : f));
    this.tocar();
  }

  cambiarInterruptor(i: number, v: boolean): void {
    this.interruptores = this.interruptores.map((s, k) => (k === i ? { ...s, encendido: !!v } : s));
    this.tocar();
  }

  agregarMotivo(): void {
    const libre = this.motivos.find((m) => !this.porMotivo.some((r) => r.motivo === m));
    if (!libre) return;
    this.porMotivo = [...this.porMotivo, { motivo: libre, texto: '' }];
    this.tocar();
  }

  cambiarMotivo(i: number, parte: Partial<{ motivo: string; texto: string }>): void {
    this.porMotivo = this.porMotivo.map((r, k) => (k === i ? { ...r, ...parte } : r));
    this.tocar();
  }

  quitarMotivo(i: number): void {
    this.porMotivo = this.porMotivo.filter((_, k) => k !== i);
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
    const mensajes: Partial<Record<ClaveAutomatico, MensajeAutomatico | null>> = {};
    for (const f of this.filas) {
      const texto = f.texto.trim();
      mensajes[f.id] = texto ? { activo: f.activo, texto, ...(f.conMinutos && f.minutos ? { minutos: Number(f.minutos) } : {}) } : null;
    }
    this.gestion
      .guardarAutomaticos({
        mensajes,
        apagados: this.interruptores.filter((s) => !s.encendido).map((s) => s.id),
        cierrePorMotivo: this.porMotivo.filter((r) => r.texto.trim()).map((r) => ({ motivo: r.motivo, texto: r.texto.trim() })),
      })
      .subscribe({
        next: (c) => {
          this.aplicar({ ...c, motivos: this.motivos });
          this.guardando = false;
          this.ok = true;
          this.cdr.markForCheck();
        },
        error: (e) => {
          this.guardando = false;
          this.error = e?.error?.message || this.traducir.instant('notificaciones.automaticos.errorGuardar');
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
