import { Component, HostListener, OnInit, OnDestroy, ElementRef, ViewChild, AfterViewChecked, Renderer2 } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil, debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { trigger, state, style, transition, animate } from '@angular/animations';

import { TranslateService } from '@ngx-translate/core';
import { NotificationManagerService } from '../../services/notifications/notification-manager.service';
import { NotificationPreferencesService } from '../../services/notifications/notification-preferences.service';
import { NovedadesVersionService } from '../../services/novedades-version.service';
import { ModuleUsageService } from '../../services/module-usage.service';
import { NotaVersion } from '../../services/version-check.service';
import { DevolucionPagoService } from '../../services/ventas/devolucion-pago.service';
import { CompanyFeaturesService } from '../../services/company-features.service';
import { puedeMarcarDevolucion } from '../../utils/devolucion-pago';
import {
  KatuqNotification, 
  NotificationType, 
  NotificationPriority, 
  NotificationStatus,
  NotificationChannel,
  NotificationEvent
} from '../../services/notifications/notification.types';

@Component({
  selector: 'app-notification-center',
  templateUrl: './notification-center.component.html',
  styleUrls: ['./notification-center.component.scss'],
  animations: [
    trigger('slideIn', [
      state('in', style({transform: 'translateX(0)'})),
      transition('void => *', [
        style({transform: 'translateX(100%)'}),
        animate(300)
      ]),
      transition('* => void', [
        animate(300, style({transform: 'translateX(100%)'}))
      ])
    ]),
    trigger('fadeIn', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('300ms ease-in', style({ opacity: 1 }))
      ]),
      transition(':leave', [
        animate('300ms ease-out', style({ opacity: 0 }))
      ])
    ])
  ]
})
export class NotificationCenterComponent implements OnInit, OnDestroy {
  @ViewChild('searchInput', { static: false }) searchInput!: ElementRef;
  @ViewChild('overlayEl', { static: false }) overlayEl!: ElementRef;
  @ViewChild('panelEl', { static: false }) panelEl!: ElementRef;
  @ViewChild('campanaEl', { static: false }) campanaEl!: ElementRef;

  // Estado del componente
  public notifications: KatuqNotification[] = [];
  public filteredNotifications: KatuqNotification[] = [];
  public unreadCount = 0;
  public isOpen = false;
  public isLoading = true;
  public connectionStatus = true;

  // Filtros y búsqueda
  public searchTerm = '';
  public selectedFilter: 'all' | 'unread' | 'high-priority' | 'today' = 'all';
  public selectedType: NotificationType | 'all' = 'all';

  // Paginación
  public currentPage = 1;
  public pageSize = 20;
  public hasMore = false;

  // Estados para UI
  public showPreferences = false;
  public showClearConfirm = false;

  /** D-581: las novedades de versión viven en su propia pestaña, sin mezclarse con los avisos. */
  public vista: 'avisos' | 'novedades' = 'avisos';
  public novedades: NotaVersion[] = [];
  public hayNovedades = false;

  /**
   * D-810: pagos de pasarela por devolver que ya pasaron los días de aviso del comercio. No es una
   * notificación guardada: se recalcula del tablero de Tesorería y solo se va cuando se devuelve el
   * dinero (marcar como leído no la quita). Solo con la bandera y para quien puede marcar «Devuelto».
   */
  public devolucionesAtrasadas = 0;
  public devolucionesValor = 0;
  public devolucionesDiasAviso = 3;
  private devolucionesIntervalo: any;

  /** Ticket 1178: sonido de notificaciones. Misma llave que usa el sidebar al sonar. */
  public soundEnabled: boolean = localStorage.getItem('notificationSound') !== 'false';

  /** Ticket 1674: permiso de los avisos del sistema (se lee al abrir Preferencias). */
  public permisoAvisosNavegador: string = 'sin-soporte';

  // Referencias para cleanup
  private destroy$ = new Subject<void>();
  private searchSubject = new Subject<string>();
  private cleanupInterval: any;

  // Preferencias in-app por tipo
  public typePreferences: { type: NotificationType; label: string; enabled: boolean }[] = [];

  // Enums para template
  public NotificationPriority = NotificationPriority;
  public NotificationStatus = NotificationStatus;
  public NotificationType = NotificationType;

  constructor(
    private notificationManager: NotificationManagerService,
    private preferencesService: NotificationPreferencesService,
    private renderer: Renderer2,
    private router: Router,
    private translate: TranslateService,
    private novedadesService: NovedadesVersionService,
    private moduleUsage: ModuleUsageService,
    private devolucionPago: DevolucionPagoService,
    private features: CompanyFeaturesService
  ) {
    this.setupSearchDebouncing();
  }

  ngOnInit(): void {
    this.initializeComponent();
  }

  ngOnDestroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    if (this.devolucionesIntervalo) {
      clearInterval(this.devolucionesIntervalo);
    }
    this.destroy$.next();
    this.destroy$.complete();
  }


  /**
   * Inicializa el componente y sus suscripciones
   */
  private initializeComponent(): void {
    // Suscribirse a notificaciones
    this.notificationManager.notifications$
      .pipe(takeUntil(this.destroy$))
      .subscribe(notifications => {
        this.notifications = notifications;
        this.applyFilters();
        this.isLoading = false;
      });

    // Suscribirse al contador de no leídas
    this.notificationManager.unreadCount$
      .pipe(takeUntil(this.destroy$))
      .subscribe(count => {
        this.unreadCount = count;
      });

    // Suscribirse al estado de conexión
    this.notificationManager.connectionStatus$
      .pipe(takeUntil(this.destroy$))
      .subscribe(status => {
        this.connectionStatus = status;
      });

    // D-581: novedades que le aplican a este usuario y si hay alguna sin ver
    this.novedadesService.iniciar();
    this.moduleUsage.iniciar();
    this.novedadesService.novedades$
      .pipe(takeUntil(this.destroy$))
      .subscribe(novedades => {
        this.novedades = novedades;
        // Con la pestaña abierta, lo que llega queda visto de una vez.
        if (this.isOpen && this.vista === 'novedades') this.novedadesService.marcarVistas(novedades);
      });
    this.novedadesService.hayNuevas$
      .pipe(takeUntil(this.destroy$))
      .subscribe(hay => {
        this.hayNovedades = hay;
      });

    // D-810: devoluciones atrasadas (se revisa al entrar, cada 30 min y al abrir la campana)
    this.features.isEnabled$('paymentRefundTracking')
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.cargarDevolucionesAtrasadas());
    this.devolucionesIntervalo = setInterval(() => this.cargarDevolucionesAtrasadas(), 30 * 60 * 1000);

    // Cargar preferencias in-app
    this.loadTypePreferences();

    // Configurar limpeza automática de notificaciones expiradas
    this.cleanupInterval = setInterval(() => {
      this.notificationManager.cleanupExpiredNotifications();
    }, 5 * 60 * 1000); // Cada 5 minutos
  }

  /**
   * D-810: cuántos pagos por devolver van atrasados. Solo pregunta con la bandera encendida y un rol
   * que pueda verlos: para otro rol el servidor responde 403, y un 403 cierra la sesión.
   */
  private cargarDevolucionesAtrasadas(): void {
    let rol: any = null;
    try {
      rol = JSON.parse(localStorage.getItem('user') || '{}')?.rol;
    } catch {
      rol = null;
    }
    if (!this.devolucionPago.activa || !puedeMarcarDevolucion(rol)) {
      this.devolucionesAtrasadas = 0;
      this.devolucionesValor = 0;
      return;
    }
    this.devolucionPago
      .listar({ estado: 'por_devolver' })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (t) => {
          const atrasadas = (t?.filas || []).filter((f) => f.atrasada);
          this.devolucionesAtrasadas = atrasadas.length;
          this.devolucionesValor = atrasadas.reduce((s, f) => s + (Number(f.valor) || 0), 0);
          this.devolucionesDiasAviso = Number(t?.diasAviso) || 3;
        },
        // Si falla no se inventa nada: el aviso simplemente no sale esta vez.
        error: () => {},
      });
  }

  /** Valor en pesos como en el resto de Katuq ($89.000), sin depender del idioma del navegador. */
  public get devolucionesValorTexto(): string {
    return '$' + Math.round(this.devolucionesValor).toLocaleString('es-CO');
  }

  /** Total de la campana: avisos sin leer + devoluciones atrasadas. */
  public get totalCampana(): number {
    return this.unreadCount + this.devolucionesAtrasadas;
  }

  /** D-810: lleva a Tesorería › Devoluciones. */
  public verDevoluciones(): void {
    this.closePanel();
    this.router.navigate(['/tesoreria'], { queryParams: { pestana: 'devoluciones' } });
  }

  /**
   * Configura el debouncing para la búsqueda
   */
  private setupSearchDebouncing(): void {
    this.searchSubject
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe(searchTerm => {
        this.searchTerm = searchTerm;
        this.applyFilters();
      });
  }

  /**
   * Aplica filtros a las notificaciones
   */
  private applyFilters(): void {
    let filtered = [...this.notifications];

    // Filtrar por búsqueda
    if (this.searchTerm) {
      const searchLower = this.searchTerm.toLowerCase();
      filtered = filtered.filter(notification => 
        notification.title.toLowerCase().includes(searchLower) ||
        notification.message.toLowerCase().includes(searchLower)
      );
    }

    // Filtrar por tipo
    if (this.selectedType !== 'all') {
      filtered = filtered.filter(notification => notification.type === this.selectedType);
    }

    // Aplicar filtros predefinidos
    switch (this.selectedFilter) {
      case 'unread':
        filtered = filtered.filter(notification => notification.status !== NotificationStatus.READ);
        break;
      
      case 'high-priority':
        filtered = filtered.filter(notification => 
          notification.priority === NotificationPriority.HIGH || 
          notification.priority === NotificationPriority.CRITICAL
        );
        break;
      
      case 'today':
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        filtered = filtered.filter(notification => notification.createdAt >= today);
        break;
    }

    // Ordenar por fecha (más recientes primero)
    filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    this.filteredNotifications = filtered;
    this.updatePagination();
  }

  /**
   * Actualiza la información de paginación
   */
  private updatePagination(): void {
    const totalItems = this.filteredNotifications.length;
    const maxPage = Math.ceil(totalItems / this.pageSize);
    this.hasMore = this.currentPage < maxPage;
  }

  /**
   * Obtiene las notificaciones para la página actual
   */
  public getPagedNotifications(): KatuqNotification[] {
    const startIndex = (this.currentPage - 1) * this.pageSize;
    const endIndex = startIndex + this.pageSize;
    return this.filteredNotifications.slice(0, endIndex);
  }

  /**
   * TrackBy function para optimizar el renderizado de la lista de notificaciones
   */
  public trackByNotificationId(index: number, notification: KatuqNotification): string {
    return notification.id || index.toString();
  }

  /**
   * Toggle del panel de notificaciones
   */
  public togglePanel(): void {
    this.isOpen = !this.isOpen;

    if (this.isOpen) {
      this.resetFilters();
      // Si lo único pendiente son novedades, se abre directo en ellas.
      this.cambiarVista(this.hayNovedades && this.totalCampana === 0 ? 'novedades' : 'avisos');
      this.cargarDevolucionesAtrasadas();
      // Mover overlay y panel al body para escapar del stacking context del header
      setTimeout(() => {
        if (this.overlayEl?.nativeElement) {
          this.renderer.appendChild(document.body, this.overlayEl.nativeElement);
        }
        if (this.panelEl?.nativeElement) {
          this.renderer.appendChild(document.body, this.panelEl.nativeElement);
        }
        if (this.searchInput) {
          this.searchInput.nativeElement.focus();
        }
      }, 0);
    }
  }

  /** D-581: abrir «Novedades» deja vistas las que le aplican. */
  public cambiarVista(vista: 'avisos' | 'novedades'): void {
    this.vista = vista;
    if (vista === 'novedades') {
      this.showPreferences = false;
      this.showClearConfirm = false;
      this.novedadesService.marcarVistas(this.novedades);
    }
  }

  /**
   * Cierra el panel
   */
  public closePanel(devolverFoco = false): void {
    const estabaAbierto = this.isOpen;
    this.isOpen = false;
    this.showPreferences = false;
    this.showClearConfirm = false;
    // Ticket 1548: al cerrar con Esc el foco vuelve al botón de la campana
    if (devolverFoco && estabaAbierto) {
      setTimeout(() => this.campanaEl?.nativeElement?.focus(), 0);
    }
  }

  /** Ticket 1548: Esc cierra el panel (primero la confirmación o las preferencias si están abiertas). */
  @HostListener('document:keydown.escape')
  public onEscape(): void {
    if (!this.isOpen) { return; }
    if (this.showClearConfirm) { this.cancelClearAll(); return; }
    this.closePanel(true);
  }

  /** Ticket 1548: no repetir el tipo cuando es igual al título («Pedido despachado» dos veces). */
  public tipoRepiteTitulo(notification: KatuqNotification): boolean {
    const norm = (t: string) => (t || '').trim().toLowerCase();
    const tipo = norm(this.translate.instant(this.getTypeName(notification.type)));
    return !!tipo && tipo === norm(notification.title);
  }

  /**
   * Maneja cambios en la búsqueda
   */
  public onSearchChange(event: any): void {
    this.searchSubject.next(event.target.value);
  }

  /**
   * Cambia el filtro activo
   */
  public setFilter(filter: 'all' | 'unread' | 'high-priority' | 'today'): void {
    this.selectedFilter = filter;
    this.currentPage = 1;
    this.applyFilters();
  }

  /**
   * Cambia el tipo de notificación a filtrar
   */
  public setTypeFilter(type: NotificationType | 'all'): void {
    this.selectedType = type;
    this.currentPage = 1;
    this.applyFilters();
  }

  /**
   * Resetea todos los filtros
   */
  public resetFilters(): void {
    this.searchTerm = '';
    this.selectedFilter = 'all';
    this.selectedType = 'all';
    this.currentPage = 1;
    if (this.searchInput) {
      this.searchInput.nativeElement.value = '';
    }
    this.applyFilters();
  }

  /**
   * Carga más notificaciones (paginación)
   */
  public loadMore(): void {
    if (this.hasMore) {
      this.currentPage++;
    }
  }

  /**
   * Marca una notificación como leída
   */
  public async markAsRead(notification: KatuqNotification): Promise<boolean> {
    if (notification.status === NotificationStatus.READ || !notification.id) {
      return true;
    }

    // El servicio publica la lista actualizada solo si el servidor confirmó.
    // No se marca a mano en pantalla: eso era lo que hacía ver como leída una
    // notificación que en realidad no se había guardado.
    return this.notificationManager.markAsRead(notification.id);
  }

  /**
   * Marca todas las notificaciones como leídas
   */
  public async markAllAsRead(): Promise<void> {
    await this.notificationManager.markAllAsRead();
  }

  /**
   * Elimina una notificación
   */
  public async deleteNotification(notification: KatuqNotification): Promise<void> {
    if (notification.id) {
      await this.notificationManager.deleteNotification(notification.id);
    }
  }

  /**
   * Maneja click en una notificación
   */
  public async onNotificationClick(notification: KatuqNotification): Promise<void> {
    // Marcar como leída y esperar a que el servidor confirme antes de navegar:
    // si se navega primero, la petición se cancela y la notificación queda sin leer.
    await this.markAsRead(notification);

    // Navegar si tiene URL de acción
    if (notification.actionUrl) {
      // Cerrar el panel antes de navegar
      this.closePanel();
      if (notification.actionUrl.startsWith('/')) {
        this.router.navigateByUrl(notification.actionUrl);
      } else {
        window.open(notification.actionUrl, '_blank');
      }
    }
  }

  /**
   * Obtiene el icono para un tipo de notificación
   */
  public getNotificationIcon(type: NotificationType): string {
    const iconMap: Record<NotificationType, string> = {
      // Order notifications (📦)
      [NotificationType.ORDER_CREATED]: 'fa-shopping-bag',
      [NotificationType.ORDER_UPDATED]: 'fa-pencil',
      [NotificationType.ORDER_CANCELLED]: 'fa-times-circle',
      [NotificationType.ORDER_CONFIRMED]: 'fa-check-circle',
      
      // Payment notifications (💰)
      [NotificationType.PAYMENT_PENDING]: 'fa-hourglass-half',
      [NotificationType.PAYMENT_APPROVED]: 'fa-check-circle',
      [NotificationType.PAYMENT_REJECTED]: 'fa-times-circle',
      [NotificationType.PAYMENT_PREAPPROVED]: 'fa-usd',
      
      // Production notifications (🏭)
      [NotificationType.PRODUCTION_STARTED]: 'fa-cogs',
      [NotificationType.PRODUCTION_COMPLETED]: 'fa-wrench',
      [NotificationType.ORDER_PACKED]: 'fa-cube',
      [NotificationType.ORDER_DISPATCHED]: 'fa-truck',
      [NotificationType.ORDER_DELIVERED]: 'fa-check-square-o',
      [NotificationType.ORDER_PROCESS_REJECTED]: 'fa-exclamation-circle',
      
      // Inventory notifications (📊)
      [NotificationType.LOW_STOCK]: 'fa-exclamation-triangle',
      [NotificationType.OUT_OF_STOCK]: 'fa-battery-0',
      [NotificationType.STOCK_REPLENISHED]: 'fa-plus-circle',
      
      [NotificationType.NEW_CUSTOMER]: 'fa-user-plus',
      [NotificationType.CUSTOMER_UPDATED]: 'fa-user',
      
      [NotificationType.SHIPPING_CREATED]: 'fa-truck',
      [NotificationType.SHIPPING_UPDATED]: 'fa-map',
      [NotificationType.DELIVERY_PROBLEM]: 'fa-exclamation-circle',
      
      [NotificationType.CART_ABANDONED]: 'fa-shopping-cart',
      [NotificationType.CART_REMINDER]: 'fa-bell',
      
      [NotificationType.SYSTEM_ALERT]: 'fa-exclamation-triangle',
      [NotificationType.SYSTEM_MAINTENANCE]: 'fa-wrench',
      
      [NotificationType.CASH_CLOSING_REQUIRED]: 'fa-calculator',
      [NotificationType.POS_TRANSACTION_FAILED]: 'fa-times-circle',
      
      [NotificationType.SUPPLIER_ORDER_ACCEPTED]: 'fa-handshake-o',
      [NotificationType.SUPPLIER_ORDER_REJECTED]: 'fa-times-circle',
      [NotificationType.SUPPLIER_ORDER_DISPATCHED]: 'fa-truck',

      // Siigo / Contabilidad notifications (📄)
      [NotificationType.SIIGO_INVOICE_CREATED]: 'fa-file-text-o',
      [NotificationType.SIIGO_INVOICE_FAILED]: 'fa-file-excel-o',
      [NotificationType.SIIGO_INVOICE_PROCESSING]: 'fa-spinner',
      [NotificationType.SIIGO_CUSTOMER_CREATED]: 'fa-user-plus',
      [NotificationType.SIIGO_PRODUCT_SYNCED]: 'fa-refresh',

      // Facturación genérica
      [NotificationType.INVOICE_CREATED]: 'fa-check-square-o',
      [NotificationType.INVOICE_FAILED]: 'fa-exclamation-triangle',

      // Tickets de soporte
      [NotificationType.TICKET_CREATED]: 'fa-ticket',
      [NotificationType.TICKET_STATUS_CHANGED]: 'fa-refresh',
      [NotificationType.TICKET_ASSIGNED]: 'fa-user',
      [NotificationType.TICKET_REPLY]: 'fa-comment-o',
      [NotificationType.TICKET_CLOSED]: 'fa-check-circle',
      [NotificationType.TICKET_REOPENED]: 'fa-undo',

      // NPS (D-490)
      [NotificationType.NPS_DETRACTOR]: 'fa-frown-o',

      // Bandeja única (D-725)
      [NotificationType.CHAT_SIN_RESPONDER]: 'fa-clock-o',
      [NotificationType.CHAT_MENCION]: 'fa-at',
      [NotificationType.CHAT_MENSAJE_NUEVO]: 'fa-comments-o',
      [NotificationType.CHAT_ASIGNADO]: 'fa-exchange',

      // Salud de un número de WhatsApp (ticket 1301)
      [NotificationType.LINEA_SALUD]: 'fa-exclamation-triangle'
    };

    return iconMap[type] || 'fa-info-circle';
  }

  /**
   * Obtiene la clase CSS para el icono según el tipo de notificación
   */
  public getNotificationIconClass(type: NotificationType): string {
    // Categorizar por tipo de notificación
    if (type.includes('ORDER')) return 'icon-order';
    if (type.includes('PAYMENT')) return 'icon-payment';
    if (type.includes('PRODUCTION') || type.includes('PACKED')) return 'icon-production';
    if (type.includes('SHIPPING') || type.includes('DELIVERY') || type.includes('DISPATCHED')) return 'icon-shipping';
    if (type.includes('CUSTOMER')) return 'icon-customer';
    if (type.includes('STOCK')) return 'icon-info';
    if (type.includes('CART')) return 'icon-marketing';
    if (type.includes('SYSTEM') || type.includes('ALERT')) return 'icon-alert';
    if (type.includes('POS') || type.includes('CASH')) return 'icon-payment';
    if (type.includes('SUPPLIER')) return 'icon-shipping';
    if (type.includes('SIIGO')) return 'icon-accounting';
    if (type === NotificationType.INVOICE_CREATED) return 'icon-accounting';
    if (type === NotificationType.INVOICE_FAILED) return 'icon-alert';
    if (type === NotificationType.LINEA_SALUD) return 'icon-alert';

    return 'icon-info';
  }

  /**
   * Obtiene la clase CSS para la prioridad
   */
  public getPriorityClass(priority: NotificationPriority): string {
    const classMap = {
      [NotificationPriority.LOW]: 'priority-low',
      [NotificationPriority.NORMAL]: 'priority-normal',
      [NotificationPriority.HIGH]: 'priority-high',
      [NotificationPriority.CRITICAL]: 'priority-critical'
    };

    return classMap[priority] || 'priority-normal';
  }

  /**
   * Formatea la fecha relativa
   */
  public getRelativeTime(date: Date): string {
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) {
      return this.translate.instant('shell.notificationCenter.now');
    }

    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) {
      return `${diffInMinutes}m`;
    }

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) {
      return `${diffInHours}h`;
    }

    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) {
      return `${diffInDays}d`;
    }

    // Para fechas más antiguas, mostrar fecha formateada
    return date.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit'
    });
  }

  /**
   * Obtiene el nombre amigable del tipo de notificación
   */
  public getTypeName(type: NotificationType): string {
    const nameMap: Record<NotificationType, string> = {
      [NotificationType.ORDER_CREATED]: 'shell.notificationCenter.types.orderCreated',
      [NotificationType.ORDER_UPDATED]: 'shell.notificationCenter.types.orderUpdated',
      [NotificationType.ORDER_CANCELLED]: 'shell.notificationCenter.types.orderCancelled',
      [NotificationType.ORDER_CONFIRMED]: 'shell.notificationCenter.types.orderConfirmed',
      
      [NotificationType.PAYMENT_PENDING]: 'shell.notificationCenter.types.paymentPending',
      [NotificationType.PAYMENT_APPROVED]: 'shell.notificationCenter.types.paymentApproved',
      [NotificationType.PAYMENT_REJECTED]: 'shell.notificationCenter.types.paymentRejected',
      [NotificationType.PAYMENT_PREAPPROVED]: 'shell.notificationCenter.types.paymentPreapproved',
      
      [NotificationType.PRODUCTION_STARTED]: 'shell.notificationCenter.types.productionStarted',
      [NotificationType.PRODUCTION_COMPLETED]: 'shell.notificationCenter.types.productionCompleted',
      [NotificationType.ORDER_PACKED]: 'shell.notificationCenter.types.orderPacked',
      [NotificationType.ORDER_DISPATCHED]: 'shell.notificationCenter.types.orderDispatched',
      [NotificationType.ORDER_DELIVERED]: 'shell.notificationCenter.types.orderDelivered',
      [NotificationType.ORDER_PROCESS_REJECTED]: 'shell.notificationCenter.types.orderRejected',
      
      [NotificationType.LOW_STOCK]: 'shell.notificationCenter.types.lowStock',
      [NotificationType.OUT_OF_STOCK]: 'shell.notificationCenter.types.outOfStock',
      [NotificationType.STOCK_REPLENISHED]: 'shell.notificationCenter.types.stockReplenished',
      
      [NotificationType.NEW_CUSTOMER]: 'shell.notificationCenter.types.newCustomer',
      [NotificationType.CUSTOMER_UPDATED]: 'shell.notificationCenter.types.customerUpdated',
      
      [NotificationType.SHIPPING_CREATED]: 'shell.notificationCenter.types.shippingCreated',
      [NotificationType.SHIPPING_UPDATED]: 'shell.notificationCenter.types.shippingUpdated',
      [NotificationType.DELIVERY_PROBLEM]: 'shell.notificationCenter.types.deliveryProblem',
      
      [NotificationType.CART_ABANDONED]: 'shell.notificationCenter.types.cartAbandoned',
      [NotificationType.CART_REMINDER]: 'shell.notificationCenter.types.cartReminder',
      
      [NotificationType.SYSTEM_ALERT]: 'shell.notificationCenter.types.systemAlert',
      [NotificationType.SYSTEM_MAINTENANCE]: 'shell.notificationCenter.types.systemMaintenance',
      
      [NotificationType.CASH_CLOSING_REQUIRED]: 'shell.notificationCenter.types.cashClosing',
      [NotificationType.POS_TRANSACTION_FAILED]: 'shell.notificationCenter.types.posTransactionFailed',
      
      [NotificationType.SUPPLIER_ORDER_ACCEPTED]: 'shell.notificationCenter.types.supplierOrderAccepted',
      [NotificationType.SUPPLIER_ORDER_REJECTED]: 'shell.notificationCenter.types.supplierOrderRejected',
      [NotificationType.SUPPLIER_ORDER_DISPATCHED]: 'shell.notificationCenter.types.supplierOrderDispatched',

      // Siigo / Contabilidad
      [NotificationType.SIIGO_INVOICE_CREATED]: 'shell.notificationCenter.types.siigoInvoiceCreated',
      [NotificationType.SIIGO_INVOICE_FAILED]: 'shell.notificationCenter.types.siigoInvoiceFailed',
      [NotificationType.SIIGO_INVOICE_PROCESSING]: 'shell.notificationCenter.types.siigoInvoiceProcessing',
      [NotificationType.SIIGO_CUSTOMER_CREATED]: 'shell.notificationCenter.types.siigoCustomerCreated',
      [NotificationType.SIIGO_PRODUCT_SYNCED]: 'shell.notificationCenter.types.siigoProductSynced',

      // Facturación genérica
      [NotificationType.INVOICE_CREATED]: 'shell.notificationCenter.types.invoiceCreated',
      [NotificationType.INVOICE_FAILED]: 'shell.notificationCenter.types.invoiceFailed',

      // Tickets de soporte
      [NotificationType.TICKET_CREATED]: 'shell.notificationCenter.types.ticketCreated',
      [NotificationType.TICKET_STATUS_CHANGED]: 'shell.notificationCenter.types.ticketUpdated',
      [NotificationType.TICKET_ASSIGNED]: 'shell.notificationCenter.types.ticketAssigned',
      [NotificationType.TICKET_REPLY]: 'shell.notificationCenter.types.ticketReply',
      [NotificationType.TICKET_CLOSED]: 'shell.notificationCenter.types.ticketClosed',
      [NotificationType.TICKET_REOPENED]: 'shell.notificationCenter.types.ticketReopened',
      [NotificationType.NPS_DETRACTOR]: 'shell.notificationCenter.types.npsDetractor',
      [NotificationType.CHAT_SIN_RESPONDER]: 'shell.notificationCenter.types.chatSinResponder',
      [NotificationType.CHAT_MENCION]: 'shell.notificationCenter.types.chatMencion',
      [NotificationType.CHAT_MENSAJE_NUEVO]: 'shell.notificationCenter.types.chatMensajeNuevo',
      [NotificationType.LINEA_SALUD]: 'shell.notificationCenter.types.lineaSalud',
      [NotificationType.CHAT_ASIGNADO]: 'shell.notificationCenter.types.chatAsignado'
    };

    return nameMap[type] || type;
  }

  /**
   * Obtiene los tipos de notificación únicos para el filtro
   */
  public getAvailableTypes(): NotificationType[] {
    const types = new Set<NotificationType>();
    this.notifications.forEach(notification => {
      types.add(notification.type);
    });
    return Array.from(types).sort();
  }

  /**
   * Toggle de preferencias
   */
  public togglePreferences(): void {
    this.showPreferences = !this.showPreferences;
    // Los avisos de chats solo existen con la bandeja única (D-755): sin ella no se ofrece el permiso.
    if (this.showPreferences) {
      this.permisoAvisosNavegador = this.features.isEnabled('bandejaUnica')
        ? this.notificationManager.permisoAvisosNavegador()
        : 'sin-soporte';
    }
  }

  /** Ticket 1674: activa los avisos del sistema para los chats; el permiso se pide solo con este clic. */
  public async activarAvisosNavegador(): Promise<void> {
    this.permisoAvisosNavegador = await this.notificationManager.pedirPermisoAvisosNavegador();
  }

  /** Ticket 1178: activa o silencia el sonido de las notificaciones nuevas. */
  public toggleSound(): void {
    this.soundEnabled = !this.soundEnabled;
    try {
      localStorage.setItem('notificationSound', String(this.soundEnabled));
    } catch (_) { /* almacenamiento bloqueado: queda solo en memoria */ }
  }

  /**
   * Muestra confirmación para limpiar todas
   */
  public showClearAllConfirm(): void {
    this.showClearConfirm = true;
  }

  /**
   * Cancela confirmación de limpiar
   */
  public cancelClearAll(): void {
    this.showClearConfirm = false;
  }

  /**
   * Confirma limpiar todas las notificaciones
   */
  public async confirmClearAll(): Promise<void> {
    const ok = await this.notificationManager.clearAllNotifications();
    if (ok) {
      this.showClearConfirm = false;
    }
  }

  /**
   * Verifica si hay notificaciones
   */
  public get hasNotifications(): boolean {
    return this.filteredNotifications.length > 0;
  }

  /**
   * Verifica si está cargando
   */
  public get showLoader(): boolean {
    return this.isLoading;
  }

  /**
   * Obtiene mensaje cuando no hay notificaciones
   */
  public get emptyMessage(): string {
    if (this.searchTerm || this.selectedType !== 'all' || this.selectedFilter !== 'all') {
      return 'shell.notificationCenter.emptyFiltered';
    }
    return 'shell.notificationCenter.empty';
  }

  /**
   * Método para agregar notificaciones de prueba
   * NOTA: Deshabilitado en producción. Solo descomentar para pruebas de desarrollo.
   */
  // private addSampleNotifications(): void {
  //   // Esperar un momento para que el servicio esté listo
  //   setTimeout(() => {
  //     // Notificación de pedido creado
  //     const orderNotification: NotificationEvent = {
  //       type: NotificationType.ORDER_CREATED,
  //       data: {
  //         nroPedido: 'DEMO-001',
  //         cliente: 'Cliente Demo',
  //         total: '$125.000'
  //       },
  //       priority: NotificationPriority.HIGH
  //     };

  //     // Notificación de stock bajo
  //     const stockNotification: NotificationEvent = {
  //       type: NotificationType.LOW_STOCK,
  //       data: {
  //         productName: 'Producto Demo',
  //         currentStock: 3,
  //         minimumStock: 10
  //       },
  //       priority: NotificationPriority.NORMAL
  //     };

  //     // Notificación de pago aprobado
  //     const paymentNotification: NotificationEvent = {
  //       type: NotificationType.PAYMENT_APPROVED,
  //       data: {
  //         nroPedido: 'DEMO-002',
  //         monto: '$89.500',
  //         cliente: 'Otro Cliente Demo'
  //       },
  //       priority: NotificationPriority.HIGH
  //     };

  //     // Enviar las notificaciones
  //     this.notificationManager.triggerNotification(orderNotification);
  //     this.notificationManager.triggerNotification(stockNotification);
  //     this.notificationManager.triggerNotification(paymentNotification);

  //     console.log('🔔 Notificaciones de prueba agregadas para verificar la campanita');
  //   }, 1000);
  // }

  /**
   * Carga las preferencias por tipo desde NotificationPreferencesService
   */
  private loadTypePreferences(): void {
    const labels: Partial<Record<NotificationType, string>> = {
      [NotificationType.ORDER_CREATED]: 'shell.notificationCenter.types.orderCreated',
      [NotificationType.PAYMENT_APPROVED]: 'shell.notificationCenter.types.paymentApproved',
      [NotificationType.PAYMENT_REJECTED]: 'shell.notificationCenter.types.paymentRejected',
      [NotificationType.PRODUCTION_STARTED]: 'shell.notificationCenter.types.productionStarted',
      [NotificationType.PRODUCTION_COMPLETED]: 'shell.notificationCenter.types.productionCompleted',
      [NotificationType.ORDER_PACKED]: 'shell.notificationCenter.types.orderPacked',
      [NotificationType.ORDER_DISPATCHED]: 'shell.notificationCenter.types.orderDispatched',
      [NotificationType.ORDER_DELIVERED]: 'shell.notificationCenter.types.orderDelivered',
      [NotificationType.ORDER_PROCESS_REJECTED]: 'shell.notificationCenter.types.orderRejected',
      [NotificationType.LOW_STOCK]: 'shell.notificationCenter.types.lowStock',
      [NotificationType.OUT_OF_STOCK]: 'shell.notificationCenter.prefs.outOfStock',
      [NotificationType.INVOICE_CREATED]: 'shell.notificationCenter.types.invoiceCreated',
      [NotificationType.INVOICE_FAILED]: 'shell.notificationCenter.types.invoiceFailed',
      [NotificationType.NPS_DETRACTOR]: 'shell.notificationCenter.prefs.npsDetractor',
    };

    this.preferencesService.preferences$
      .pipe(takeUntil(this.destroy$))
      .subscribe(prefs => {
        this.typePreferences = Object.entries(labels).map(([type, label]) => {
          const typePrefs = prefs?.types?.[type as NotificationType];
          const enabled = typePrefs ? typePrefs.enabled : true;
          return { type: type as NotificationType, label: label!, enabled };
        });
      });
  }

  /**
   * Toggle preferencia de un tipo de notificación
   */
  public async toggleTypePreference(type: NotificationType): Promise<void> {
    const pref = this.typePreferences.find(p => p.type === type);
    if (!pref) return;

    pref.enabled = !pref.enabled;
    await this.preferencesService.updateTypePreferences(type, { enabled: pref.enabled });
  }
}