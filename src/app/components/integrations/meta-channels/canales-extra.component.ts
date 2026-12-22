import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { esFamiliaAdministrador } from 'src/app/shared/utils/roles';
import {
  CanalesExtraService,
  ChatWebAjustes,
  ChatWebEstado,
  CostosLineas,
  DestinoWebhook,
  EntregaWebhook,
  SaludProveedor,
  TelegramEstado,
} from './canales-extra.service';

/**
 * Lo que se suma a la pantalla de canales: Telegram, chat web para los sitios, avisos a sistemas del comercio
 * (webhooks de salida), salud de los canales y costo de las líneas de WhatsApp (tickets 1673, 1666, 1400, 1667).
 * Todo es de los administradores: el servidor lo exige igual.
 */
@Component({
  selector: 'app-canales-extra',
  templateUrl: './canales-extra.component.html',
  styleUrls: ['./canales-extra.component.scss'],
})
export class CanalesExtraComponent implements OnInit, OnDestroy {
  readonly esAdministrador: boolean = (() => {
    try {
      return esFamiliaAdministrador(JSON.parse(localStorage.getItem('user') || '{}')?.rol);
    } catch {
      return false;
    }
  })();

  private destroy$ = new Subject<void>();
  aviso: string | null = null;
  ocupado: string | null = null;

  telegram: TelegramEstado = { estado: 'sin_conectar', cuentaNombre: null };
  tokenTelegram = '';

  chatWeb: ChatWebEstado | null = null;
  ajustes: ChatWebAjustes = { nombre: 'Chat', saludo: '', color: '#5F3FE0', pedirContacto: true, dominios: [], opttia: false };
  dominiosTexto = '';
  copiado = false;

  destinos: DestinoWebhook[] = [];
  eventosDisponibles: string[] = [];
  maximoDestinos = 5;
  nuevo = { url: '', eventos: {} as Record<string, boolean>, incluirTexto: false };
  secretoNuevo: { id: string; secreto: string } | null = null;
  entregas: EntregaWebhook[] = [];
  resultadoPrueba: Record<string, string> = {};

  salud: SaludProveedor[] = [];
  costos: CostosLineas | null = null;

  constructor(private servicio: CanalesExtraService, private translate: TranslateService) {}

  ngOnInit(): void {
    if (!this.esAdministrador) return;
    this.cargarTodo();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private t(clave: string, params?: any): string {
    return this.translate.instant(clave, params);
  }

  cargarTodo(): void {
    this.servicio.estadoTelegram().pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        const t = r?.data?.telegram;
        if (t) this.telegram = { estado: t.estado || 'sin_conectar', cuentaNombre: t.cuentaNombre ?? null };
      },
      () => undefined,
    );
    this.cargarChatWeb();
    this.cargarWebhooks();
    this.servicio.salud().pipe(takeUntil(this.destroy$)).subscribe((r) => (this.salud = r?.data?.webhooks || []), () => undefined);
    this.servicio.costosLineas().pipe(takeUntil(this.destroy$)).subscribe((r) => (this.costos = r), () => (this.costos = null));
  }

  // ── Telegram ──
  conectarTelegram(): void {
    const token = this.tokenTelegram.trim();
    if (!token || this.ocupado) return;
    this.ocupado = 'telegram';
    this.aviso = null;
    this.servicio.conectarTelegram(token).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.ocupado = null;
        this.tokenTelegram = '';
        const t = r?.data?.telegram;
        if (t) this.telegram = { estado: t.estado, cuentaNombre: t.cuentaNombre ?? null };
      },
      (e) => {
        this.ocupado = null;
        this.aviso = e?.error?.message || this.t('integrations.canalesExtra.errorGuardar');
      },
    );
  }

  async desconectarTelegram(): Promise<void> {
    const r = await Swal.fire({
      title: this.t('integrations.canalesExtra.telegramDesconectarTitulo'),
      text: this.t('integrations.canalesExtra.telegramDesconectarTexto'),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: this.t('integrations.messagingLines.desconectar'),
      cancelButtonText: this.t('comun.cancelar'),
      confirmButtonColor: '#D64545',
      reverseButtons: true,
    });
    if (!r.isConfirmed) return;
    this.servicio.desconectarTelegram().pipe(takeUntil(this.destroy$)).subscribe(() => (this.telegram = { estado: 'sin_conectar', cuentaNombre: null }));
  }

  // ── Chat web ──
  private cargarChatWeb(): void {
    this.servicio.estadoChatWeb().pipe(takeUntil(this.destroy$)).subscribe(
      (r) => this.aplicarChatWeb(r?.data),
      () => undefined,
    );
  }

  private aplicarChatWeb(d: ChatWebEstado | undefined): void {
    if (!d) return;
    this.chatWeb = d;
    if (d.config) {
      this.ajustes = { ...d.config, opttia: d.config.opttia === true };
      this.dominiosTexto = (d.config.dominios || []).join(', ');
    }
  }

  guardarChatWeb(): void {
    if (this.ocupado) return;
    this.ocupado = 'web';
    this.aviso = null;
    const dominios = this.dominiosTexto.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
    this.servicio.guardarChatWeb({ ...this.ajustes, opttia: this.ajustes.opttia === true, dominios }).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.ocupado = null;
        this.aplicarChatWeb(r?.data);
      },
      (e) => {
        this.ocupado = null;
        this.aviso = e?.error?.message || this.t('integrations.canalesExtra.errorGuardar');
      },
    );
  }

  apagarChatWeb(): void {
    this.servicio.apagarChatWeb().pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.chatWeb = null;
      this.cargarChatWeb();
    });
  }

  copiarSnippet(): void {
    const s = this.chatWeb?.snippet;
    if (!s) return;
    navigator.clipboard?.writeText(s).then(() => {
      this.copiado = true;
      setTimeout(() => (this.copiado = false), 2000);
    });
  }

  // ── Webhooks de salida ──
  private cargarWebhooks(): void {
    this.servicio.listarWebhooks().pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.destinos = r?.data?.destinos || [];
        this.eventosDisponibles = r?.data?.eventos || [];
        this.maximoDestinos = r?.data?.maximo || 5;
        if (!Object.keys(this.nuevo.eventos).length) this.eventosDisponibles.forEach((e) => (this.nuevo.eventos[e] = true));
      },
      () => undefined,
    );
    this.servicio.entregasWebhook().pipe(takeUntil(this.destroy$)).subscribe((r) => (this.entregas = r?.data?.entregas || []), () => undefined);
  }

  crearWebhook(): void {
    if (this.ocupado || !this.nuevo.url.trim()) return;
    this.ocupado = 'webhook';
    this.aviso = null;
    const eventos = Object.keys(this.nuevo.eventos).filter((e) => this.nuevo.eventos[e]);
    this.servicio.crearWebhook({ url: this.nuevo.url.trim(), eventos, incluirTexto: this.nuevo.incluirTexto }).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.ocupado = null;
        if (r?.data?.secreto) this.secretoNuevo = { id: r.data.id, secreto: r.data.secreto };
        this.nuevo.url = '';
        this.cargarWebhooks();
      },
      (e) => {
        this.ocupado = null;
        this.aviso = e?.error?.message || this.t('integrations.canalesExtra.errorGuardar');
      },
    );
  }

  alternarWebhook(d: DestinoWebhook): void {
    this.servicio.actualizarWebhook(d.id, { activo: !d.activo }).pipe(takeUntil(this.destroy$)).subscribe(() => this.cargarWebhooks());
  }

  probarWebhook(d: DestinoWebhook): void {
    this.resultadoPrueba[d.id] = this.t('integrations.canalesExtra.probando');
    this.servicio.probarWebhook(d.id).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => (this.resultadoPrueba[d.id] = r?.data?.ok ? this.t('integrations.canalesExtra.pruebaOk') : this.t('integrations.canalesExtra.pruebaFallo', { estado: r?.data?.status || r?.data?.motivo || '—' })),
      () => (this.resultadoPrueba[d.id] = this.t('integrations.canalesExtra.pruebaFallo', { estado: '—' })),
    );
  }

  async borrarWebhook(d: DestinoWebhook): Promise<void> {
    const r = await Swal.fire({
      title: this.t('integrations.canalesExtra.webhookBorrarTitulo'),
      text: d.url,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: this.t('comun.eliminar'),
      cancelButtonText: this.t('comun.cancelar'),
      confirmButtonColor: '#D64545',
      reverseButtons: true,
    });
    if (!r.isConfirmed) return;
    this.servicio.borrarWebhook(d.id).pipe(takeUntil(this.destroy$)).subscribe(() => this.cargarWebhooks());
  }

  nombreEvento(e: string): string {
    return this.t('integrations.canalesExtra.evento.' + e);
  }

  nombreProveedor(p: string): string {
    const k = 'integrations.canalesExtra.proveedor.' + p;
    const v = this.t(k);
    return v === k ? p : v;
  }

  get tieneDestinoLleno(): boolean {
    return this.destinos.length >= this.maximoDestinos;
  }
}
