import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { ConfigSeguimientos, GestionService } from '../../../../../shared/services/messaging/gestion.service';
import { ColaAtencion } from '../../../../../shared/services/messaging/messaging.models';

/**
 * Ticket 1305: seguimientos al cliente que no responde. Automático (regla del comercio, opcional por cola), programado
 * (lo agenda el asesor en el chat) e interpretado por Opttia (solo propone: el asesor aprueba). Todo apagado por
 * defecto, con tope por chat y por mes. El comercio paga cada mensaje, así que antes de encender el automático se
 * muestra el costo estimado del peor mes y hay que confirmarlo.
 */
@Component({
  selector: 'app-bandeja-seguimientos-ajustes',
  templateUrl: './bandeja-seguimientos-ajustes.component.html',
  styleUrls: ['./bandeja-seguimientos-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaSeguimientosAjustesComponent implements OnInit {
  @Input() colas: ColaAtencion[] = [];

  cfg: ConfigSeguimientos | null = null;
  activo = false;
  horas = 2;
  texto = '';
  colasSel: string[] = [];
  topeChat = 1;
  topeMes = 100;
  costo: number | null = null;
  opttia = false;
  cupoDia = 20;
  confirmo = false;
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
    this.gestion.configSeguimientos().subscribe({
      next: (c) => {
        this.aplicar(c);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.seguimientos.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  private aplicar(c: ConfigSeguimientos): void {
    this.cfg = c;
    this.activo = c.automatico.activo;
    this.horas = c.automatico.horas;
    this.texto = c.automatico.texto;
    this.colasSel = [...(c.automatico.colas || [])];
    this.topeChat = c.topeChat;
    this.topeMes = c.topeMes;
    this.costo = c.costoMensaje ?? null;
    this.opttia = c.opttia.activo;
    this.cupoDia = c.opttia.cupoDia;
    this.confirmo = false;
  }

  get colasActivas(): ColaAtencion[] {
    return (this.colas || []).filter((c) => c.activa && c.id);
  }

  /** Costo del peor mes con lo que hay escrito en pantalla (el servidor lo vuelve a calcular al guardar). */
  get costoEstimado(): number | null {
    return this.costo === null || this.costo === undefined || (this.costo as unknown) === '' ? null : Math.round(Number(this.topeMes) * Number(this.costo));
  }

  /** Hay que confirmar el costo solo al pasar el automático de apagado a encendido. */
  get pideConfirmar(): boolean {
    return this.activo && !this.cfg?.automatico.activo;
  }

  alternarCola(id: string, marcada: boolean): void {
    this.colasSel = marcada ? [...new Set([...this.colasSel, id])] : this.colasSel.filter((c) => c !== id);
    this.tocar();
  }

  tocar(): void {
    this.ok = false;
    this.error = '';
    this.cdr.markForCheck();
  }

  guardar(): void {
    if (this.guardando) return;
    if (this.pideConfirmar && !this.confirmo) {
      this.error = this.traducir.instant('notificaciones.seguimientos.confirmaPrimero');
      return;
    }
    this.guardando = true;
    this.ok = false;
    this.error = '';
    this.gestion
      .guardarConfigSeguimientos({
        topeChat: Number(this.topeChat),
        topeMes: Number(this.topeMes),
        costoMensaje: this.costo === null || (this.costo as unknown) === '' ? null : Number(this.costo),
        automatico: { activo: this.activo, texto: this.texto, horas: Number(this.horas), colas: this.colasSel },
        opttia: { activo: this.opttia, cupoDia: Number(this.cupoDia) },
        ...(this.pideConfirmar ? { confirmoCosto: true } : {}),
      })
      .subscribe({
        next: (c) => {
          this.aplicar(c);
          this.guardando = false;
          this.ok = true;
          this.cdr.markForCheck();
        },
        error: (e) => {
          this.guardando = false;
          this.error = e?.error?.message || this.traducir.instant('notificaciones.seguimientos.errorGuardar');
          this.cdr.markForCheck();
        },
      });
  }
}
