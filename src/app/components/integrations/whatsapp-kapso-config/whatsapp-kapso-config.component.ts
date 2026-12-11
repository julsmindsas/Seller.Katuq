import { Component, OnInit, OnDestroy } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';

import {
  WhatsappIntegrationConfig,
  WhatsappIntegrationConfigService,
  WhatsappNotificationType,
} from '../../../shared/services/notifications/whatsapp-integration-config.service';
import { SecurityService } from '../../../shared/services/security/security.service';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { MessagingLinesService } from '../../../shared/services/messaging/messaging-lines.service';
import { MessagingLine, MiembroEquipo } from '../../../shared/services/messaging/messaging.models';
import {
  consolaWhatsappActiva,
  puedeAdministrarNumeros,
} from '../../../shared/services/messaging/consola-whatsapp-acceso';

import { TranslateService } from '@ngx-translate/core';
interface NotificationTypeOption {
  id: WhatsappNotificationType;
  label: string;
  description: string;
}

@Component({
  selector: 'app-whatsapp-kapso-config',
  templateUrl: './whatsapp-kapso-config.component.html',
  styleUrls: ['./whatsapp-kapso-config.component.scss'],
})
export class WhatsappKapsoConfigComponent implements OnInit, OnDestroy {
  form!: FormGroup;

  loading = false;
  saving = false;
  testing = false;
  acceptingOptIn = false;
  /** [fase 2] "Probar conexión" en curso. */
  verifying = false;
  loadError: string | null = null;

  currentConfig: WhatsappIntegrationConfig | null = null;
  currentCompanyName = '';

  showAdvancedCredentials = false;
  hasStoredApiKey = false;

  // ── [D-707] Pantalla nueva de WhatsApp (solo con la bandera `whatsappConsola`) ──
  /** Con la bandera, la tarjeta se ve como pantalla `cfg-pagina`; sin ella, la vista de siempre. */
  readonly consola: boolean;
  /** Sección plegada «Avanzado: conexión por Kapso» (los mismos campos y el mismo formulario de siempre). */
  avanzadoAbierto = false;
  puedeAdministrar = false;
  lineas: MessagingLine[] = [];
  equipo: MiembroEquipo[] = [];
  metaDirecto = { habilitada: false, modoCelular: false };
  cargandoLineas = false;
  errorLineas = false;
  asistenteAbierto = false;

  // ── Vista de un solo camino (solo presentación) ──
  /** Bandera de varios números (D-437): con ella, la lista de números es `<app-messaging-lines>`. */
  readonly multiNumero: boolean;
  /** «Conectar número» por el camino de siempre (clave e identificador): muestra esos campos en «Tus números». */
  conexionAbierta = false;

  readonly notificationTypeOptions: NotificationTypeOption[] = [
    {
      id: 'ORDER_CREATED',
      label: 'Pedido creado',
      description: 'Se envía cuando el comercio recibe un nuevo pedido.',
    },
    {
      id: 'PAYMENT_APPROVED',
      label: 'Pago aprobado',
      description: 'Confirmación de pago exitoso al cliente.',
    },
    {
      id: 'PRODUCTION_COMPLETED',
      label: 'Producción terminada',
      description: 'El pedido está listo para despachar.',
    },
    {
      id: 'ORDER_DISPATCHED',
      label: 'Pedido despachado',
      description: 'El pedido salió a ruta de entrega.',
    },
    {
      id: 'ORDER_DELIVERED',
      label: 'Pedido entregado',
      description: 'Confirmación de entrega al cliente.',
    },
    {
      id: 'ORDER_PROCESS_REJECTED',
      label: 'Proceso rechazado',
      description: 'Alerta de rechazo en el flujo del pedido.',
    },
  ];

  private destroy$ = new Subject<void>();

  constructor(
    private fb: FormBuilder,
    private configService: WhatsappIntegrationConfigService,
    private toastr: ToastrService,
    private security: SecurityService,
    private translate: TranslateService,
    features: CompanyFeaturesService,
    private lineasService: MessagingLinesService,
    private router: Router,
    private modal: NgbModal
  ) {
    this.consola = consolaWhatsappActiva(features);
    this.multiNumero = features.isEnabled('whatsappMultiNumero');
    this.puedeAdministrar = puedeAdministrarNumeros();
  }

  ngOnInit(): void {
    this.resolveCurrentCompanyName();
    this.buildForm();
    this.loadConfig();
    if (this.consola) this.cargarLineas();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ============================================================
  // [D-707] Resumen de números y entrada a la consola (solo presentación)
  // ============================================================

  /** Números del comercio para el resumen. Si falla, el resumen lo dice y el resto de la pantalla sigue igual. */
  cargarLineas(): void {
    this.cargandoLineas = true;
    this.errorLineas = false;
    this.lineasService
      .listar()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.cargandoLineas = false))
      )
      .subscribe({
        next: (res) => {
          this.puedeAdministrar = res.puedeAdministrar;
          this.lineas = res.lines;
          this.equipo = res.equipo;
          this.metaDirecto = res.metaDirecto;
        },
        error: () => {
          this.errorLineas = true;
        },
      });
  }

  get lineasConectadas(): MessagingLine[] {
    return this.lineas.filter((l) => l.status === 'connected');
  }

  esDirectaMeta(linea: MessagingLine): boolean {
    return linea.provider === 'meta';
  }

  conectarNumero(): void {
    if (!this.puedeAdministrar || !this.metaDirecto.habilitada) return;
    this.asistenteAbierto = true;
  }

  alCrearseLinea(linea: MessagingLine): void {
    this.ponerLinea(linea);
  }

  alTerminarAsistente(linea: MessagingLine | null): void {
    this.asistenteAbierto = false;
    if (linea) this.ponerLinea(linea);
  }

  private ponerLinea(linea: MessagingLine): void {
    if (!linea || !linea.id) return;
    this.lineas = this.lineas.some((l) => l.id === linea.id)
      ? this.lineas.map((l) => (l.id === linea.id ? linea : l))
      : [...this.lineas, linea];
  }

  /** «Abrir consola de WhatsApp»: cierra la ventana de Integraciones y va a Comunicaciones › WhatsApp › Consola. */
  abrirConsola(): void {
    this.modal.dismissAll();
    this.router.navigate(['/integrations/canales-de-atencion/whatsapp/numeros']);
  }

  toggleAvanzado(): void {
    this.avanzadoAbierto = !this.avanzadoAbierto;
  }

  alternarConexion(): void {
    this.conexionAbierta = !this.conexionAbierta;
  }

  /**
   * Cómo se conecta un número desde esta pantalla (solo decide qué se muestra):
   * - `asistente`: consola con la conexión directa con Meta → el asistente de tres pasos;
   * - `lineas`: varios números sin consola → la lista de siempre (`<app-messaging-lines>`), con su «Conectar número»;
   * - `kapso`: el camino de siempre, con la clave y el identificador del número.
   */
  get caminoConectar(): 'asistente' | 'lineas' | 'kapso' {
    if (this.consola) return this.metaDirecto.habilitada ? 'asistente' : 'kapso';
    return this.multiNumero ? 'lineas' : 'kapso';
  }

  /** Números conectados para el estado de arriba; `null` mientras no se sabe (cargando o con error). */
  get conectadosVisibles(): number | null {
    if (this.consola) {
      if (this.cargandoLineas || this.errorLineas) return null;
      return this.lineasConectadas.length;
    }
    if (!this.form || this.loadError) return null;
    return this.numeroVerificado ? 1 : 0;
  }

  /** Estado del canal para la pantalla nueva, con clave de traducción y color. */
  get estadoPill(): { clave: string; variante: 'ok' | 'warn' | 'neutro' } {
    if (!this.optInAccepted) return { clave: 'integrations.whatsappConsola.estado.pendiente', variante: 'warn' };
    return this.form?.get('enabled')?.value
      ? { clave: 'integrations.whatsappConsola.estado.activo', variante: 'ok' }
      : { clave: 'integrations.whatsappConsola.estado.inactivo', variante: 'neutro' };
  }

  // ============================================================
  // Estado derivado
  // ============================================================

  get optInAccepted(): boolean {
    return this.currentConfig?.optIn?.accepted === true;
  }

  get statusLabel(): string {
    if (!this.optInAccepted) return 'Pendiente opt-in';
    return this.form?.get('enabled')?.value ? 'Activo' : 'Inactivo';
  }

  get statusClass(): string {
    if (!this.optInAccepted) return 'status-chip status-chip--warning';
    return this.form?.get('enabled')?.value
      ? 'status-chip status-chip--success'
      : 'status-chip status-chip--muted';
  }

  get canSendTest(): boolean {
    return this.optInAccepted && this.form?.get('enabled')?.value && !this.saving;
  }

  get autoRespondPreview(): string {
    const raw = this.form?.get('autoRespond.message')?.value || '';
    const contact = this.form?.get('autoRespond.contact')?.value || '';
    const nombreComercio =
      this.form?.get('commercialNameOverride')?.value
        ? this.form?.get('commercialName')?.value || this.currentCompanyName
        : this.currentCompanyName;
    return String(raw)
      .replace(/\{nombreComercio\}/g, nombreComercio || '')
      .replace(/\{contacto\}/g, contact || '');
  }

  get commercialNamePlaceholder(): string {
    return this.currentCompanyName || 'Nombre del comercio';
  }

  // ── [fase 2] Estado de la conexión del número propio ──────────────────

  /** ¿El número propio quedó verificado contra Kapso? */
  get numeroVerificado(): boolean {
    return !!this.currentConfig?.ownCredentials?.verifiedAt;
  }

  /**
   * Ticket 1669 (solo presentación): el número del comercio está conectado en Canales de atención, pero no por
   * la clave de Kapso. Ese número atiende los chats; los avisos de pedidos siguen saliendo por el número de Katuq,
   * así que aquí no se dice «Sin conectar» ni se pide la clave. No cambia qué se guarda ni por dónde se envía.
   * Si hay una clave propia de Kapso que el servidor usaría para los avisos (misma condición que resolveCredentials:
   * encendida + clave + identificador, verificada o no), los avisos salen por esa clave: se muestra su formulario.
   */
  get numeroEnCanales(): boolean {
    const oc = this.currentConfig?.ownCredentials;
    if (this.numeroVerificado || (oc?.enabled && oc.hasApiKey && oc.phoneNumberId)) return false;
    return this.lineasConectadas.length > 0 || this.currentConfig?.lineaEnCanales === true;
  }

  get numeroVerificadoLabel(): string {
    const oc = this.currentConfig?.ownCredentials;
    if (!oc?.verifiedAt) return '';
    return [oc.numeroVerificado, oc.nombreVerificado && `(${oc.nombreVerificado})`]
      .filter(Boolean)
      .join(' ');
  }

  /** "Último mensaje recibido hace X" — salud del webhook, en lenguaje humano. */
  get ultimoEntranteLabel(): string {
    const iso = this.currentConfig?.conexion?.ultimoInboundAt;
    if (!iso) return 'Todavía no han entrado mensajes';
    const ms = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(ms)) return '';
    const min = Math.floor(ms / 60000);
    if (min < 1) return 'Último mensaje recibido hace un momento';
    if (min < 60) return `Último mensaje recibido hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `Último mensaje recibido hace ${h} h`;
    return `Último mensaje recibido el ${new Date(iso).toLocaleDateString('es-CO')}`;
  }

  /** ¿Hay credenciales dignas de probar (guardadas o recién digitadas)? */
  get puedeProbarConexion(): boolean {
    const oc = this.form?.get('ownCredentials')?.value || {};
    return !!(
      (this.hasStoredApiKey || oc.apiKey) &&
      (oc.phoneNumberId || this.currentConfig?.ownCredentials?.phoneNumberId)
    );
  }

  /**
   * "Probar conexión": si hay cambios sin guardar en las credenciales, primero
   * se guardan (la API key viaja UNA vez por el PUT de siempre) y luego el
   * backend las valida contra Kapso con lo que quedó cifrado.
   */
  probarConexion(): void {
    if (this.verifying || !this.puedeProbarConexion) return;
    this.verifying = true;

    const raw = this.form.getRawValue();
    const credencialesEditadas = !!raw.ownCredentials?.apiKey ||
      raw.ownCredentials?.phoneNumberId !==
        (this.currentConfig?.ownCredentials?.phoneNumberId || '');

    const verificar = () =>
      this.configService
        .verifyOwnCredentials()
        .pipe(
          takeUntil(this.destroy$),
          finalize(() => (this.verifying = false))
        )
        .subscribe({
          next: (res) => {
            this.toastr.success(
              this.translate.instant('integrations.whatsappKapsoConfig.conectadoDetalle', { detalle: [res?.numero, res?.nombre].filter(Boolean).join(' — ') || this.translate.instant('integrations.whatsappKapsoConfig.numeroVerificado') }),
              this.translate.instant('integrations.whatsappKapsoConfig.conexionVerificada')
            );
            this.loadConfig();
          },
          error: (err) => {
            this.toastr.error(
              err?.error?.message || this.translate.instant('integrations.whatsappKapsoConfig.noSePudoVerificarLa'),
              this.translate.instant('integrations.whatsappKapsoConfig.verificacionFallida')
            );
          },
        });

    if (credencialesEditadas) {
      const payload: Partial<WhatsappIntegrationConfig> = {
        ownCredentials: {
          enabled: true,
          ...(raw.ownCredentials?.apiKey ? { apiKey: raw.ownCredentials.apiKey } : {}),
          phoneNumberId: raw.ownCredentials?.phoneNumberId || null,
          baseUrl: raw.ownCredentials?.baseUrl || null,
        },
      };
      this.configService
        .updateConfig(payload)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (res) => {
            if (res?.data) this.applyConfig(res.data);
            verificar();
          },
          error: (err) => {
            this.verifying = false;
            this.toastr.error(
              err?.error?.message || this.translate.instant('integrations.whatsappKapsoConfig.noSePudieronGuardarLas'),
            );
          },
        });
    } else {
      verificar();
    }
  }

  // ============================================================
  // Construcción del form
  // ============================================================

  private buildForm(): void {
    this.form = this.fb.group({
      enabled: [false],
      commercialName: [''],
      commercialNameOverride: [false],
      enabledNotificationTypes: this.fb.group(
        this.notificationTypeOptions.reduce((acc, opt) => {
          acc[opt.id] = [true];
          return acc;
        }, {} as Record<string, any>)
      ),
      autoRespond: this.fb.group({
        enabled: [false],
        message: [
          'Gracias por escribir a {nombreComercio}. Un asesor te responderá pronto. Contacto: {contacto}',
        ],
        contact: [''],
      }),
      ownCredentials: this.fb.group({
        enabled: [false],
        apiKey: [''],
        phoneNumberId: [''],
        baseUrl: [''],
      }),
    });
  }

  // ============================================================
  // Carga / Persistencia
  // ============================================================

  private resolveCurrentCompanyName(): void {
    try {
      const info: any = this.security?.getCompanyInformationLogged?.();
      this.currentCompanyName =
        info?.nomComercial ||
        info?.nombreComercio ||
        info?.razonSocial ||
        info?.nombre ||
        '';
    } catch {
      this.currentCompanyName = '';
    }
  }

  loadConfig(): void {
    this.loading = true;
    this.loadError = null;

    this.configService
      .getConfig()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.loading = false))
      )
      .subscribe({
        next: (res) => {
          if (res?.success && res.data) {
            this.applyConfig(res.data);
          } else {
            this.loadError = 'No se pudo cargar la configuración de WhatsApp.';
          }
        },
        error: (err) => {
          this.loadError =
            err?.error?.message ||
            err?.message ||
            'Error inesperado al cargar la configuración.';
        },
      });
  }

  private applyConfig(cfg: WhatsappIntegrationConfig): void {
    this.currentConfig = cfg;

    const enabledTypesGroup = this.notificationTypeOptions.reduce(
      (acc, opt) => {
        acc[opt.id] = (cfg.enabledNotificationTypes || []).includes(opt.id);
        return acc;
      },
      {} as Record<string, boolean>
    );

    this.hasStoredApiKey = !!(
      cfg.ownCredentials?.enabled &&
      // El backend NO devuelve la apiKey en claro; devuelve flag o mask.
      ((cfg.ownCredentials as any)?.hasApiKey ||
        (cfg.ownCredentials?.apiKey && cfg.ownCredentials.apiKey.length > 0))
    );

    this.form.patchValue(
      {
        enabled: !!cfg.enabled,
        commercialName: cfg.commercialName || '',
        commercialNameOverride: !!cfg.commercialNameOverride,
        enabledNotificationTypes: enabledTypesGroup,
        autoRespond: {
          enabled: !!cfg.autoRespond?.enabled,
          message: cfg.autoRespond?.message || '',
          contact: cfg.autoRespond?.contact || '',
        },
        ownCredentials: {
          enabled: !!cfg.ownCredentials?.enabled,
          // No precargamos apiKey por seguridad; solo se manda si el user la cambia.
          apiKey: '',
          phoneNumberId: cfg.ownCredentials?.phoneNumberId || '',
          baseUrl: cfg.ownCredentials?.baseUrl || '',
        },
      },
      { emitEvent: false }
    );

    this.showAdvancedCredentials = !!cfg.ownCredentials?.enabled;
  }

  toggleAdvancedCredentials(): void {
    this.showAdvancedCredentials = !this.showAdvancedCredentials;
  }

  // ============================================================
  // Acciones
  // ============================================================

  acceptOptIn(): void {
    if (this.acceptingOptIn) return;
    this.acceptingOptIn = true;

    this.configService
      .acceptOptIn()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.acceptingOptIn = false))
      )
      .subscribe({
        next: (res) => {
          if (res?.success && res.data) {
            this.applyConfig(res.data);
            this.toastr.success(
              this.translate.instant('integrations.whatsappKapsoConfig.aceptasteLosTerminosYaPodes'),
              this.translate.instant('integrations.whatsappKapsoConfig.optInRegistrado')
            );
          } else {
            this.toastr.error(
              res?.message || this.translate.instant('integrations.whatsappKapsoConfig.noFuePosibleRegistrarEl')
            );
          }
        },
        error: (err) => {
          this.toastr.error(
            err?.error?.message || err?.message || this.translate.instant('integrations.whatsappKapsoConfig.errorRegistrandoOptIn')
          );
        },
      });
  }

  saveConfig(): void {
    if (this.saving) return;

    if (!this.optInAccepted && this.form.get('enabled')?.value) {
      this.toastr.warning(
        this.translate.instant('integrations.whatsappKapsoConfig.primeroTenesQueAceptarLos'),
        this.translate.instant('integrations.whatsappKapsoConfig.optInRequerido')
      );
      return;
    }

    const raw = this.form.getRawValue();
    const enabledTypes: WhatsappNotificationType[] =
      this.notificationTypeOptions
        .filter((opt) => !!raw.enabledNotificationTypes?.[opt.id])
        .map((opt) => opt.id);

    const payload: Partial<WhatsappIntegrationConfig> = {
      enabled: !!raw.enabled,
      commercialName: raw.commercialName || null,
      commercialNameOverride: !!raw.commercialNameOverride,
      enabledNotificationTypes: enabledTypes,
      autoRespond: {
        enabled: !!raw.autoRespond?.enabled,
        message: raw.autoRespond?.message || null,
        contact: raw.autoRespond?.contact || null,
      },
      ownCredentials: {
        enabled: !!raw.ownCredentials?.enabled,
        // Solo enviamos apiKey si el usuario digitó una nueva
        ...(raw.ownCredentials?.apiKey
          ? { apiKey: raw.ownCredentials.apiKey }
          : {}),
        phoneNumberId: raw.ownCredentials?.phoneNumberId || null,
        baseUrl: raw.ownCredentials?.baseUrl || null,
      },
    };

    this.saving = true;
    this.configService
      .updateConfig(payload)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.saving = false))
      )
      .subscribe({
        next: (res) => {
          if (res?.success && res.data) {
            this.applyConfig(res.data);
            this.toastr.success(
              this.translate.instant('integrations.whatsappKapsoConfig.configuracionDeWhatsappActualizada'),
              this.translate.instant('integrations.fieldMapping.guardado')
            );
          } else {
            this.toastr.error(
              res?.message || this.translate.instant('integrations.whatsappKapsoConfig.noFuePosibleGuardarLa')
            );
          }
        },
        error: (err) => {
          this.toastr.error(
            err?.error?.message ||
              err?.message ||
              this.translate.instant('integrations.whatsappKapsoConfig.errorGuardandoLaConfiguracion')
          );
        },
      });
  }

  sendTest(): void {
    // Basta con el número verificado (fase 2) o el canal activo de antes —
    // el backend valida el resto y responde causas claras.
    if (this.testing) return;
    if (!this.canSendTest && !this.numeroVerificado) return;
    this.testing = true;

    this.configService
      .sendTest()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.testing = false))
      )
      .subscribe({
        next: (res) => {
          if (res?.success) {
            this.toastr.success(
              res.message || this.translate.instant('integrations.whatsappKapsoConfig.mensajeDePruebaEnviado'),
              this.translate.instant('integrations.whatsappKapsoConfig.envioExitoso')
            );
          } else {
            this.toastr.warning(
              res?.message || this.translate.instant('integrations.whatsappKapsoConfig.noFuePosibleEnviarEl')
            );
          }
        },
        error: (err) => {
          this.toastr.error(
            err?.error?.message ||
              err?.message ||
              this.translate.instant('integrations.whatsappKapsoConfig.errorEnviandoMensajeDePrueba')
          );
        },
      });
  }
}
