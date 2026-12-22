import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import * as QRCode from 'qrcode';

import { CanalEntrada, EntradaChat, GestionService } from '../../../../../shared/services/messaging/gestion.service';
import { ColaAtencion, LineaDeCola } from '../../../../../shared/services/messaging/messaging.models';

/**
 * Ticket 1675: puntos de entrada (solo administrador). Cada uno es un enlace de WhatsApp con un mensaje inicial y un
 * código de origen; se puede copiar o bajar como código QR. El chat que entra por él guarda su origen (informe de
 * adquisición) y, si el punto tiene cola, va a esa cola.
 */
@Component({
  selector: 'app-bandeja-entradas',
  templateUrl: './bandeja-entradas.component.html',
  styleUrls: ['./bandeja-entradas.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaEntradasComponent implements OnInit {
  @Input() colas: ColaAtencion[] = [];
  @Input() lineas: LineaDeCola[] = [];

  entradas: EntradaChat[] = [];
  cargando = true;
  guardando = false;
  ok = false;
  error = '';
  copiado = '';
  readonly max = 30;

  constructor(
    private readonly gestion: GestionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.gestion.entradas().subscribe({
      next: (r) => {
        this.entradas = r.entradas || [];
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.entradas.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  get colasActivas(): ColaAtencion[] {
    return (this.colas || []).filter((c) => c.activa && c.id);
  }

  get lineasWhatsapp(): LineaDeCola[] {
    return (this.lineas || []).filter((l) => l.canal === 'whatsapp');
  }

  /** Instagram, Facebook y Telegram: el enlace no precarga un mensaje y se elige cuenta en vez de número. */
  esRed(e: EntradaChat): boolean {
    return e.canal === 'instagram' || e.canal === 'facebook' || e.canal === 'telegram';
  }

  admiteMensaje(e: EntradaChat): boolean {
    return !this.esRed(e);
  }

  cambiarCanal(i: number, valor: string): void {
    const canal = (valor || undefined) as CanalEntrada | undefined;
    this.cambiar(i, { canal, lineId: undefined, cuentaId: undefined, enlace: null, motivoSinEnlace: undefined });
  }

  agregar(): void {
    if (this.entradas.length >= this.max) return;
    this.entradas = [...this.entradas, { codigo: '', nombre: '', mensaje: '' }];
    this.tocar();
  }

  quitar(i: number): void {
    this.entradas = this.entradas.filter((_, k) => k !== i);
    this.tocar();
  }

  cambiar(i: number, parte: Partial<EntradaChat>): void {
    this.entradas = this.entradas.map((e, k) => (k === i ? { ...e, ...parte } : e));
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
    const cuerpo: EntradaChat[] = this.entradas.map((e) => ({
      codigo: (e.codigo || '').trim().toLowerCase(),
      nombre: e.nombre,
      mensaje: this.admiteMensaje(e) ? e.mensaje : '',
      ...(e.canal ? { canal: e.canal } : e.lineId ? { lineId: e.lineId } : {}),
      ...(this.esRed(e) && e.cuentaId ? { cuentaId: e.cuentaId } : {}),
      ...(e.colaId ? { colaId: e.colaId } : {}),
    }));
    this.gestion.guardarEntradas(cuerpo).subscribe({
      next: (r) => {
        this.entradas = r.entradas || [];
        this.guardando = false;
        this.ok = true;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : this.traducir.instant('notificaciones.entradas.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }

  async copiar(e: EntradaChat): Promise<void> {
    if (!e.enlace) return;
    try {
      await navigator.clipboard.writeText(e.enlace);
      this.copiado = e.codigo;
    } catch {
      this.copiado = '';
    }
    this.cdr.markForCheck();
  }

  /** Baja el código QR del enlace como imagen PNG (se arma en el navegador; el enlace no sale de aquí). */
  async bajarQr(e: EntradaChat): Promise<void> {
    if (!e.enlace) return;
    const url = await QRCode.toDataURL(e.enlace, { width: 640, margin: 2 });
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${e.codigo}.png`;
    a.click();
  }

  trackIndice(i: number): number {
    return i;
  }
}
