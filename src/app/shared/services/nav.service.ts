import { Injectable, OnDestroy } from "@angular/core";
import { Subject, BehaviorSubject, fromEvent, Observable, of } from "rxjs";
import { takeUntil, debounceTime, switchMap } from "rxjs/operators";
import { Router } from "@angular/router";
import { ENLACE_PLATAFORMA_ACTIVO } from "../../components/plataforma/plataforma.enlace";
import { PlataformaService } from "../../components/plataforma/servicios/plataforma.service";
import { esPlataformaKatuq, mobileCampaignAccess } from "../../modules/marketing/guards/plataforma.guard";
import { filtrarMenuPlataforma, guardarModoPlataforma, leerModoPlataforma, menuPlataformaCompleto, ModoPlataforma } from "./menu-plataforma";
import { CartSingletonService } from "./ventas/cart.singleton.service";
import { UtilsService } from "./utils.service";
import { CompanyFeatureFlag, CompanyFeaturesService } from "./company-features.service";
import { SecurityService } from "./security/security.service";
import { dropshippingHabilitadoEnLaSesion } from "./dropshipping-settings.service";
import { npsDisponible } from "./nps/nps.service";
import { esFamiliaAdministrador, esRolSupervisor, esSuperAdministrador } from "../utils/roles";
import { canalesFuturosVisibles } from "../data/future-message-channels";
import { cambioSesionAgencia$, leerSesionAgencia } from "./interceptor/agencia-sesion";

// Menu
export interface Menu {
  /**
   * D-546: identificador estable de una sección o un grupo. No cambia si cambia el nombre: de él dependen
   * los canales «pronto» de Mensajes, los permisos fuera del menú (Creación rápida), el estado plegado de
   * cada sección y los favoritos de grupo.
   */
  id?: string;
  headTitle1?: string;
  headTitle2?: string;
  path?: string;
  title?: string;
  icon?: string;
  /**
   * D-546: nombre del ícono Tabler (src/app/shared/icons/tabler-usados.json) que dibuja el menú
   * lateral. Lo declara cada sección y cada grupo o enlace directo: no se adivina por el nombre.
   * `icon` (Feather) se queda para el buscador del encabezado y los roles guardados.
   */
  menuIcon?: string;
  /**
   * D-546: `inline` = el grupo no se dibuja y sus hijos pasan a ser enlaces de la sección (Finanzas y
   * Comunicaciones). Los permisos y las reglas de cada hijo son los mismos de siempre.
   */
  display?: "inline";
  /** D-546: el nombre de antes. El buscador del menú y el editor de roles lo encuentran hasta PREVIOUS_TITLES_UNTIL. */
  previousTitle?: string;
  /**
   * D-546: la entrada se ve solo si esa ruta está autorizada. Nunca es un permiso propio: no se ofrece en
   * el editor de roles. La usa «Landings», que ve quien ve «Mis sitios».
   */
  inheritsPermissionFrom?: string;
  type?: string;
  badgeType?: string;
  badgeValue?: string;
  /** Ticket 1177: fecha (YYYY-MM-DD) hasta la que se muestra la insignia; después se oculta sola. */
  badgeUntil?: string;
  active?: boolean;
  bookmark?: boolean;
  children?: Menu[];
  isOnlySuperAdministrador?: boolean;
  isOnlyAdmin?: boolean;
  /**
   * Pantalla interna de Katuq (ticket 1636): la ven solo el Administrador y el Super Administrador de
   * Julsmind, tenga el rol lo que tenga guardado, y no se ofrece en el editor de Roles.
   */
  soloKatuq?: boolean;
  /**
   * D-400: ruta vieja del permiso. Si el rol se guardó con ella, el ítem se sigue mostrando
   * aunque `path` haya cambiado (los roles guardan rutas, no ítems).
   */
  permisoPrevio?: string;
}

/**
 * D-546: hasta esta fecha (YYYY-MM-DD) el buscador del menú y el editor de roles también encuentran cada
 * entrada por su nombre anterior (`previousTitle`). Es la fecha de publicación de F3 más 90 días; después
 * se apagan solos, sin borrar código. Provisional: la fija la tarea 9.3 al publicar.
 */
export const PREVIOUS_TITLES_UNTIL = "2027-01-21";

@Injectable({
  providedIn: "root",
})
export class NavService implements OnDestroy {
  private unsubscriber = new Subject<void>();
  public screenWidth: BehaviorSubject<number> = new BehaviorSubject(
    window.innerWidth,
  );

  // Search Box
  public search: boolean = false;

  // Language
  public language: boolean = false;

  // Mega Menu
  public megaMenu: boolean = false;
  public levelMenu: boolean = false;
  public megaMenuColapse: boolean = window.innerWidth < 1199 ? true : false;

  // For Horizontal Layout Mobile
  public horizontal: boolean = window.innerWidth < 991 ? false : true;

  // Collapse Sidebar
  public collapseSidebar: boolean = window.innerWidth < 991 ? true : false;

  // Verifica si es superadmin o admin de Julsmind
  isSuperAdmin: boolean = (() => {
    const user = localStorage.getItem("user");
    if (user) {
      const parsedUser = JSON.parse(user);
      return parsedUser.rol === "Super Administrador";
    }
    return false;
  })();

  isAdmin: boolean = (() => {
    const user = localStorage.getItem("user");
    if (user) {
      const parsedUser = JSON.parse(user);
      return (
        parsedUser.rol === "Administrador" && parsedUser.company === "Julsmind"
      );
    }
    return false;
  })();

  // Full screen
  public fullScreen: boolean = false;
  ALLMENUITEMS: Menu[];

  // El alistamiento (picking y packing) nace apagado: su entrada del menú solo se ofrece a la
  // empresa con la bandera `pickingAlistamiento` prendida. Último valor con el que se filtró el menú.
  private alistamientoPrendido: boolean = false;
  private mobileCampaignsEnabled = false;
  // Igual para dropshipping (D-403): último valor con el que se filtró el menú.
  private dropshippingPrendido: boolean = false;
  // Agenda de servicios (D-491): bandera `serviceAgenda`. Último valor con el que se filtró el menú.
  private agendaPrendida: boolean = false;
  // Centro de ayuda (D-628): bandera `centroDeAyuda`. Último valor con el que se filtró el menú.
  private ayudaPrendida = false;
  // NPS por comercio (D-490): bandera `npsModulo`. Último valor con el que se filtró el menú.
  private npsPrendido: boolean = false;
  // Leads de landing (D-633): bandera `landingsV2`. Último valor con el que se filtró el menú.
  private landingsV2Prendido = false;
  // «Qué vender»: bandera `estudioNegocio` y administrador. Último valor con el que se filtró el menú.
  private estudioNegocioPrendido = false;
  // Productos y proveedores (D-826): bandera `comprasV2`. Último valor con el que se filtró el menú.
  private comprasV2Prendido = false;
  // Ventas TAT (ruta tienda a tienda): bandera `routeSales`. Último valor con el que se filtró el menú.
  private routeSalesPrendido = false;
  // Buzón de TikTok (D-709): bandera `tiktokMensajes`. Último valor con el que se filtró el menú.
  private tiktokPrendido = false;
  // Bandeja única (conv-bandeja-unica): bandera `bandejaUnica`. Último valor con el que se filtró el menú.
  private bandejaPrendida = false;
  /** D-709: quien ve esta ruta («Instagram») ve también el buzón de TikTok. */
  private static readonly RUTA_BASE_TIKTOK = "/notificaciones/instagram/inbox";

  /**
   * Ticket 1660: las pantallas de Comunicaciones viven en `/comunicaciones/...` y la configuración de los chats
   * en Integraciones › Canales de atención. Las rutas `/notificaciones/...` de antes redirigen aquí
   * (`shared/routes/routes.ts`).
   *
   * Los roles NO cambian: guardan las rutas de antes de cada buzón (`/notificaciones/whatsapp/inbox`...) y esas
   * siguen siendo los permisos del menú fijo («Chats» › WhatsApp, Instagram, Facebook en el editor de Roles).
   * Ninguna de estas pantallas es un permiso propio: cada una se abre con el permiso de su buzón.
   */
  static readonly RUTAS_COMUNICACIONES = {
    bandeja: "/comunicaciones/bandeja",
    supervision: "/comunicaciones/supervision",
    informes: "/comunicaciones/informes",
    pedidosOpttia: "/comunicaciones/pedidos-opttia",
    canalesAtencion: "/integrations/canales-de-atencion",
    atencionAjustes: "/integrations/canales-de-atencion/atencion",
    consolaWhatsapp: "/integrations/canales-de-atencion/whatsapp",
  };

  /** Ticket 1660: cada buzón, con el permiso que guarda el rol (la ruta de antes) y su pantalla nueva. */
  static readonly BUZONES: ReadonlyArray<{ canal: string; permiso: string; ruta: string }> = [
    { canal: "whatsapp", permiso: "/notificaciones/whatsapp/inbox", ruta: "/comunicaciones/whatsapp/inbox" },
    { canal: "instagram", permiso: "/notificaciones/instagram/inbox", ruta: "/comunicaciones/instagram/inbox" },
    { canal: "facebook", permiso: "/notificaciones/facebook/inbox", ruta: "/comunicaciones/facebook/inbox" },
    // D-709: TikTok no es un permiso propio: lo ve quien ve «Instagram», con la bandera `tiktokMensajes`.
    { canal: "tiktok", permiso: NavService.RUTA_BASE_TIKTOK, ruta: "/comunicaciones/tiktok/inbox" },
  ];

  /** D-709: la entrada del buzón de TikTok (sin la bandeja única); solo con la bandera `tiktokMensajes`. */
  private static readonly ENTRADA_TIKTOK: Menu = {
    path: "/comunicaciones/tiktok/inbox",
    title: "TikTok",
    menuIcon: "brand-tiktok",
    type: "link",
    icon: "message-circle",
  };
  /**
   * Ticket 1660, grupo «Chats» con la bandeja única: Bandeja, Supervisión, Pedidos Opttia e Informes de
   * atención. Los canales (WhatsApp, Instagram, Facebook y TikTok) son filtros dentro de la Bandeja.
   * La Bandeja la ve quien ve al menos un buzón; Supervisión e Informes, además, quien coordina
   * (familia Administrador o rol de supervisión, D-725); Pedidos Opttia, quien ve WhatsApp.
   */
  private static readonly ENTRADA_BANDEJA: Menu = {
    path: NavService.RUTAS_COMUNICACIONES.bandeja,
    title: "Bandeja",
    previousTitle: "Todos",
    type: "link",
    icon: "inbox",
  };
  private static readonly ENTRADA_SUPERVISION: Menu = {
    path: NavService.RUTAS_COMUNICACIONES.supervision,
    title: "Supervisión",
    previousTitle: "Equipo",
    type: "link",
    icon: "users",
  };
  private static readonly ENTRADA_PEDIDOS_OPTTIA: Menu = {
    path: NavService.RUTAS_COMUNICACIONES.pedidosOpttia,
    title: "Pedidos Opttia",
    type: "link",
    icon: "shopping-bag",
  };
  private static readonly ENTRADA_INFORMES: Menu = {
    path: NavService.RUTAS_COMUNICACIONES.informes,
    title: "Informes de atención",
    type: "link",
    icon: "bar-chart-2",
  };

  constructor(
    private router: Router,
    private cartSingleton: CartSingletonService,
    private utils: UtilsService,
    private features: CompanyFeaturesService,
    private securityService: SecurityService,
    platform: PlataformaService,
  ) {
    const user = localStorage.getItem("user");
    if (user) {
      this.refrescarCart();
    }

    this.setScreenWidth(window.innerWidth);
    fromEvent(window, "resize")
      .pipe(debounceTime(1000), takeUntil(this.unsubscriber))
      .subscribe((evt: any) => {
        this.setScreenWidth(evt.target.innerWidth);
        if (evt.target.innerWidth < 991) {
          this.collapseSidebar = true;
          this.megaMenu = false;
          this.levelMenu = false;
        }
        if (evt.target.innerWidth < 1199) {
          this.megaMenuColapse = true;
        }
      });
    // Evaluar el ancho al navegar: una sesión iniciada en móvil puede pasar a escritorio.
    this.router.events.pipe(takeUntil(this.unsubscriber)).subscribe(() => {
      if (window.innerWidth < 992) {
        this.collapseSidebar = true;
        this.megaMenu = false;
        this.levelMenu = false;
      }
    });
    this.ALLMENUITEMS = this.utils.deepClone(this.MENUITEMS);
    this.filterMenuItemsByAuthorization();
    cambioSesionAgencia$.subscribe(() => this.filterMenuItemsByAuthorization());

    // No se consulta plataforma en sesiones comerciales. Al cambiar de empresa, descartar la respuesta anterior.
    if (platform) this.securityService.companyInformation$.pipe(
      switchMap(() => mobileCampaignAccess(platform)),
      takeUntil(this.unsubscriber),
    ).subscribe(access => {
      if (this.mobileCampaignsEnabled === !!access) return;
      this.mobileCampaignsEnabled = !!access;
      this.filterMenuItemsByAuthorization();
    });

    // La empresa llega DESPUÉS de iniciar sesión (con sus banderas). Si la bandera del alistamiento
    // cambia, se vuelve a filtrar el menú; si no cambia (el caso de casi todas las empresas) no se
    // recalcula nada.
    this.features
      .isEnabled$("pickingAlistamiento")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.alistamientoPrendido) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("serviceAgenda")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.agendaPrendida) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("centroDeAyuda")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.ayudaPrendida) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("npsModulo")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.npsPrendido) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("landingsV2")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.landingsV2Prendido) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("estudioNegocio")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.estudioNegocioPrendido) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("comprasV2")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.comprasV2Prendido) {
          this.filterMenuItemsByAuthorization();
        }
      });

    this.features
      .isEnabled$("routeSales")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.routeSalesPrendido) {
          this.filterMenuItemsByAuthorization();
        }
      });

    this.features
      .isEnabled$("tiktokMensajes")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.tiktokPrendido) {
          this.filterMenuItemsByAuthorization();
        }
      });
    this.features
      .isEnabled$("bandejaUnica")
      .pipe(takeUntil(this.unsubscriber))
      .subscribe((prendida) => {
        if (prendida !== this.bandejaPrendida) {
          this.filterMenuItemsByAuthorization();
        }
      });

    // Dropshipping: cambia al iniciar sesión o al guardar su configuración, sin volver a entrar.
    this.securityService.companyInformation$
      .pipe(takeUntil(this.unsubscriber))
      .subscribe(() => {
        if (this.isDropshippingEnabled() !== this.dropshippingPrendido) {
          this.filterMenuItemsByAuthorization();
        }
      });
  }

  refrescarCart() {
    this.cartSingleton.refreshCart().subscribe({
      next: (products: any[]) => {
        // console.log('products', products);
      },
    });
  }

  ngOnDestroy() {
    this.unsubscriber.next();
    this.unsubscriber.complete();
  }

  private setScreenWidth(width: number): void {
    this.screenWidth.next(width);
  }

  getMenuItems(): Menu[] {
    return this.MENUITEMS;
  }

  /**
   * El menú que ofrece el editor de Roles: todo lo que un comercio puede asignar. Lo que es solo de
   * Katuq no entra, ni como grupo ni como hijo (ticket 1636: «Campañas de registro», «Katuq en vivo» y
   * «Monitor A2A» salían en Crear rol).
   */
  getMenuOriginal(): Menu[] {
    return this.ALLMENUITEMS.map((item) => {
      if (NavService.esSoloDeKatuq(item)) {
        return null;
      }
      // Centro de ayuda (D-628): con la bandera `centroDeAyuda` apagada, el selector de Roles no ofrece «Ayuda».
      if (item.id === "ayuda" && !this.features.isEnabled("centroDeAyuda")) {
        return null;
      }
      if (!item.children) return item;
      return { ...item, children: item.children.filter((hijo) => !NavService.esSoloDeKatuq(hijo)) };
    }).filter((item) => item !== null) as Menu[];
  }

  /** Entradas del menú que un comercio no ve ni puede asignar a sus roles. */
  private static esSoloDeKatuq(item: Menu): boolean {
    return !!item.isOnlySuperAdministrador || !!item.isOnlyAdmin || !!item.soloKatuq;
  }

  /**
   * D-403: lo dice el servidor (campo `dropshipping` de la empresa, que llega con el login y
   * se actualiza al guardar la configuración), no una copia en el localStorage del navegador.
   */
  isDropshippingEnabled(): boolean {
    return dropshippingHabilitadoEnLaSesion();
  }

  /** NPS (D-490): Julsmind lo ve siempre; los demás comercios, con la bandera `npsModulo`. */
  private npsVisible(user: any): boolean {
    return npsDisponible(user?.company, this.npsPrendido);
  }

  /** Normaliza acentos/mayúsculas y acepta la familia "Administrador" (p. ej. "Administrador LT"). */
  static esRolAdministrador(rol: any): boolean {
    // El menú trata a "Super Administrador" aparte (isSuperAdmin), por eso se excluye acá.
    if (esSuperAdministrador(rol)) return false;
    return esFamiliaAdministrador(rol);
  }

  /** Todos los paths declarados en el menú (ítems, hijos y nietos). */
  private collectAllMenuPaths(): string[] {
    const out: string[] = [];
    const walk = (items: Menu[]) => {
      for (const it of items || []) {
        if (it.path) out.push(it.path);
        if (it.children) walk(it.children);
      }
    };
    walk(this.ALLMENUITEMS);
    return out;
  }

  /** Ticket 1177: la insignia (p. ej. NUEVO) se muestra solo hasta badgeUntil, si está definida. */
  static badgeVisible(item: Menu | undefined | null): boolean {
    if (!item || !item.badgeValue) return false;
    if (!item.badgeUntil) return true;
    const limite = new Date(item.badgeUntil + "T23:59:59");
    return isNaN(limite.getTime()) ? true : new Date() <= limite;
  }

  filterMenuItemsByAuthorization() {
    // El menú de comercio se calcula siempre: además de dibujarse, deja al día el estado de las banderas.
    const menuDeComercio = this.calcularMenu(false);
    const enModoKatuq = this.enModoKatuq();
    this.MENUITEMS = enModoKatuq ? this.menuDePlataforma() : menuDeComercio;
    // Modo agencia (ticket 1253): la agencia solo trabaja en «Sitio web»; el servidor ya bloquea el resto, aquí no se le muestra.
    if (!enModoKatuq && leerSesionAgencia()) {
      this.MENUITEMS = menuDeComercio
        .filter((m) => m.id === "sitio-web")
        .map((m) => ({ ...m, children: (m.children || []).filter((h) => String(h.path || "").startsWith("sitios")) }));
    }
    if (this.modoKatuq$.getValue() !== enModoKatuq) this.modoKatuq$.next(enModoKatuq);
    this.items.next(this.MENUITEMS);
  }

  /** D-854: ¿la sesión es de plataforma (Super Administrador de Julsmind)? Solo ella tiene los dos modos. */
  esSesionDePlataforma(): boolean {
    return esPlataformaKatuq();
  }

  /** D-854: ¿se dibuja el menú de plataforma? Sesión de plataforma y modo «katuq» (el de llegada). */
  enModoKatuq(): boolean {
    return this.esSesionDePlataforma() && leerModoPlataforma(localStorage, this.correoDeLaSesion()) === "katuq";
  }

  /** D-854: cambia entre el menú de plataforma y el de comercio, y lo recuerda para esta persona. */
  cambiarModoPlataforma(modo: ModoPlataforma): void {
    if (!this.esSesionDePlataforma()) return;
    guardarModoPlataforma(localStorage, this.correoDeLaSesion(), modo);
    this.filterMenuItemsByAuthorization();
  }

  private correoDeLaSesion(): string {
    try { return String(JSON.parse(localStorage.getItem("user") || "{}")?.email || ""); } catch { return ""; }
  }

  /**
   * D-854: el menú de plataforma. Un enlace sale solo si la ruta deja abrir la pantalla (mismo cálculo del
   * guard de pantallas, ticket 1637) y con las mismas condiciones que tiene en el menú de comercio.
   */
  private menuDePlataforma(): Menu[] {
    const pantallas = this.pantallasDelRol();
    return filtrarMenuPlataforma(menuPlataformaCompleto(), (ruta) => {
      if (ruta === "/marketing/campanas/app" && !this.mobileCampaignsEnabled) return false;
      if (ruta.startsWith("centro-de-ayuda") && !this.ayudaPrendida) return false;
      return this.pantallaPermitida(ruta, pantallas);
    });
  }

  /** Ticket 1637: rutas que no son de ninguna pantalla y nunca se bloquean. */
  private static readonly RUTAS_SIEMPRE_ABIERTAS = ["sin-acceso", "welcome", "change-password"];

  /**
   * D-890: direcciones exactas que son de la persona y no de la pantalla del menú en la que caen. «Mi perfil»
   * (`usuarios/editarUsuario`, solo edita al usuario de la sesión) caía dentro de «Usuarios» y se le bloqueaba
   * a todo rol sin ese menú, aunque el encabezado y la bienvenida la ofrecen a todos.
   */
  private static readonly RUTAS_PROPIAS_SIEMPRE_ABIERTAS = ["usuarios/editarUsuario"];

  /** Ticket 1637: una ruta del menú o de la barra de direcciones, sin "/" a los lados, query ni fragmento. */
  static normalizarRuta(ruta: any): string {
    let r = String(ruta ?? "").split("#")[0].split("?")[0].trim();
    try { r = decodeURIComponent(r); } catch { /* se deja como vino */ }
    return r.replace(/^\/+|\/+$/g, "");
  }

  /**
   * Ticket 1637: pantallas del catálogo que el rol de la sesión puede abrir. Es el mismo cálculo del
   * menú lateral con todas las banderas de empresa encendidas: las banderas tienen sus propios guards
   * y cargan después del login, y aquí solo decide el rol (un recargo de página no bloquea por error).
   */
  pantallasDelRol(): Set<string> {
    const salida = new Set<string>();
    const recorrer = (items: Menu[]) => {
      for (const it of items || []) {
        if (it.path) salida.add(NavService.normalizarRuta(it.path));
        if (it.children) recorrer(it.children);
      }
    };
    recorrer(this.calcularMenu(true));
    // Ticket 1660: con la bandeja única los buzones no se dibujan, pero siguen abriendo (avisos, correos y la
    // app llevan a un chat). Se suman con su permiso de siempre, igual que Bandeja, Supervisión e Informes.
    const { user, authorizedPaths } = this.permisosDeLaSesion(true);
    for (const r of NavService.comunicacionesPermitidas(authorizedPaths, user, true)) salida.add(NavService.normalizarRuta(r));
    return salida;
  }

  /** Ticket 1660: todas las pantallas de Comunicaciones (rutas nuevas), para reconocerlas en la dirección. */
  static rutasDeComunicaciones(): string[] {
    const r = NavService.RUTAS_COMUNICACIONES;
    return [r.bandeja, r.supervision, r.informes, r.pedidosOpttia, ...NavService.BUZONES.map((b) => b.ruta)];
  }

  /** Ticket 1660: ¿el rol coordina la atención? Espejo de `coordina` del servidor (D-725). */
  static coordinaAtencion(rol: unknown): boolean {
    return esFamiliaAdministrador(rol) || esRolSupervisor(rol);
  }

  /**
   * Ticket 1660: pantallas de Comunicaciones que el rol puede abrir, por el permiso de su buzón (las rutas que
   * guarda el rol no cambian). `tiktokPrendido` es la bandera `tiktokMensajes` (el guard de la ruta la vuelve a
   * pedir). La bandeja única no entra aquí: la exige el guard de cada ruta.
   */
  static comunicacionesPermitidas(authorizedPaths: string[], user: any, tiktokPrendido: boolean): string[] {
    const r = NavService.RUTAS_COMUNICACIONES;
    const salida: string[] = [];
    let alguno = false;
    for (const b of NavService.BUZONES) {
      if (!authorizedPaths.includes(b.permiso)) continue;
      if (b.canal === "tiktok" && !tiktokPrendido) continue;
      salida.push(b.ruta);
      if (b.canal !== "tiktok") alguno = true;
    }
    if (!alguno) return [];
    salida.push(r.bandeja);
    if (authorizedPaths.includes(NavService.BUZONES[0].permiso)) salida.push(r.pedidosOpttia);
    if (NavService.coordinaAtencion(user?.rol)) salida.push(r.supervision, r.informes);
    return salida;
  }

  /**
   * Ticket 1660: canales cuyos buzones ve hoy el rol de la sesión (`whatsapp`, `instagram`, `facebook` y, con la
   * bandera `tiktokMensajes`, `tiktok`). Antes la bandeja única los leía de los hijos dibujados de «Mensajes»; ahora
   * los canales no se dibujan con la bandeja, así que se leen de los permisos, con la misma regla.
   */
  canalesAutorizados(): string[] {
    const { authorizedPaths } = this.permisosDeLaSesion(false);
    const tiktok = this.features.isEnabled("tiktokMensajes");
    const canales = NavService.BUZONES.filter(
      (b) => authorizedPaths.includes(b.permiso) && (b.canal !== "tiktok" || tiktok),
    ).map((b) => b.canal);
    // Tickets 1673 y 1666: Telegram y el chat web no son un permiso propio: los ve quien ve algún buzón. Si no están
    // conectados, la bandeja no los pide (no es error).
    return canales.length ? [...canales, "telegram", "web"] : canales;
  }

  /**
   * El rol de la sesión y las rutas que autoriza: todas las del menú para la familia Administrador, el
   * Super Administrador y el comodín "*"; si no, las que guardó el rol. Con `todasLasBanderas` (lo usa el guard)
   * y sin `authorizedMenuItems`, usa el menú que trajo el login (ticket 1637).
   */
  private permisosDeLaSesion(todasLasBanderas: boolean): { user: any; rawAuthorized: any[]; authorizedPaths: string[] } {
    let rawAuthorized: any[] = JSON.parse(localStorage.getItem("authorizedMenuItems") || "[]");
    const user = JSON.parse(localStorage.getItem("user") || "{}");
    if (todasLasBanderas && !rawAuthorized.length && Array.isArray(user.menu)) rawAuthorized = user.menu;
    const isSuperAdmin = user.rol === "Super Administrador";
    const isCompanyAdmin = NavService.esRolAdministrador(user.rol);
    const hasWildcard = rawAuthorized.some((item: any) => item === "*" || item?.path === "*");
    const explicitPaths: string[] = rawAuthorized
      .map((item: any) => (typeof item === "string" ? item : item?.path))
      .filter((p: any) => typeof p === "string");
    const authorizedPaths = isCompanyAdmin || hasWildcard || isSuperAdmin ? this.collectAllMenuPaths() : explicitPaths;
    return { user, rawAuthorized, authorizedPaths };
  }

  /**
   * Ticket 1637: ¿la dirección se puede abrir con el rol de la sesión? Solo decide sobre las pantallas
   * del menú: la dirección es la pantalla cuyo path es su prefijo más largo, por segmentos
   * (`dropshipping/dashboard/123` es `dropshipping/dashboard`). Lo que no es de ninguna pantalla del
   * menú (detalle, crear, Bienvenida, Cambiar contraseña) se abre como siempre.
   */
  pantallaPermitida(url: string, pantallasDelRol?: Set<string>): boolean {
    const ruta = NavService.normalizarRuta(url);
    if (!ruta) return true;
    const primerSegmento = ruta.split("/")[0];
    if (NavService.RUTAS_SIEMPRE_ABIERTAS.includes(primerSegmento)) return true;
    if (NavService.RUTAS_PROPIAS_SIEMPRE_ABIERTAS.includes(ruta)) return true;
    let pantalla = "";
    // Ticket 1660: las pantallas de Comunicaciones no están todas en el menú fijo (sus permisos son los buzones):
    // se suman para que cada una sea su propia pantalla y se abra con el permiso de su buzón.
    const rutasDelMenu = [...this.collectAllMenuPaths(), ...NavService.rutasDeComunicaciones()];
    for (const p of rutasDelMenu.map(NavService.normalizarRuta)) {
      if (p && (ruta === p || ruta.startsWith(p + "/")) && p.length > pantalla.length) pantalla = p;
    }
    if (!pantalla) return true;
    if ((pantallasDelRol || this.pantallasDelRol()).has(pantalla)) return true;
    // Un permiso guardado en el rol que no es del menú (p. ej. «Creación rápida», productos/crear-rapido,
    // que ofrece el editor de Roles) abre su dirección aunque caiga dentro de otra pantalla.
    return this.rutasGuardadasDelRol().some((p) => p && (ruta === p || ruta.startsWith(p + "/")));
  }

  /** Ticket 1637: los path que trae guardados el rol de la sesión (o los del login, si se perdieron). */
  private rutasGuardadasDelRol(): string[] {
    let guardadas: any[] = JSON.parse(localStorage.getItem("authorizedMenuItems") || "[]");
    if (!guardadas.length) {
      const user = JSON.parse(localStorage.getItem("user") || "{}");
      if (Array.isArray(user.menu)) guardadas = user.menu;
    }
    return guardadas
      .map((item: any) => (typeof item === "string" ? item : item?.path))
      .filter((p: any) => typeof p === "string" && p !== "*")
      .map(NavService.normalizarRuta);
  }

  /**
   * El menú lateral según el rol y las banderas de la empresa. Con `todasLasBanderas` hace las cuentas
   * como si todas estuvieran encendidas y sin tocar el estado del servicio (lo usa pantallasDelRol).
   */
  private calcularMenu(todasLasBanderas: boolean): Menu[] {
    // Ticket 1637: si la sesión perdió authorizedMenuItems, el guard usa el menú que trajo el login
    // (igual que InitializationGuard). El menú lateral sigue como siempre.
    // Ticket 1177: el rol Administrador de cualquier comercio ve todo el menú
    // por defecto (salvo lo exclusivo de Katuq/Super Administrador), sin que
    // haya que marcar pantalla por pantalla en Roles. También se respeta el
    // comodín "*" que ya usaban las plantillas de rol (role-templates.ts).
    const { user, authorizedPaths } = this.permisosDeLaSesion(todasLasBanderas);
    const isSuperAdmin = user.rol === "Super Administrador";
    const isJulsmindAdmin =
      user.rol === "Administrador" && user.company === "Julsmind";
    const esAdministradorDeKatuq =
      user.company === "Julsmind" &&
      (user.rol === "Administrador" || user.rol === "Super Administrador");
    const isCompanyAdmin = NavService.esRolAdministrador(user.rol);
    // El centro DIAN es operativo y debe estar disponible para quien ya
    // administra integraciones o consulta la cartera del comercio.
    const canUseDianWorkspace =
      isSuperAdmin ||
      isJulsmindAdmin ||
      authorizedPaths.includes("integrations") ||
      authorizedPaths.includes("cartera");
    // Los roles financieros existentes se crearon antes de que existiera la
    // ruta `contabilidad`. Darles acceso por su rol evita pedir a cada comercio
    // que vuelva a guardar permisos solo para que aparezca el módulo nuevo.
    const canUseBookkeepingWorkspace =
      ["Contador", "Tesorero", "Administrador", "Super Administrador"].includes(user.rol) ||
      authorizedPaths.includes("contabilidad");

    // Verificar si dropshipping está habilitado para filtros adicionales
    const isDropshippingEnabled = todasLasBanderas || this.isDropshippingEnabled();
    if (!todasLasBanderas) {
      this.dropshippingPrendido = isDropshippingEnabled;

      // Alistamiento (picking y packing): sin la bandera de la empresa no se ofrece
      this.alistamientoPrendido = this.features.isEnabled("pickingAlistamiento");
      // Agenda de servicios (D-491): igual, con su bandera.
      this.agendaPrendida = this.features.isEnabled("serviceAgenda");
      // NPS por comercio (D-490): igual, con su bandera.
      this.npsPrendido = this.features.isEnabled("npsModulo");
      // Centro de ayuda (D-628): igual, con su bandera.
      this.ayudaPrendida = this.features.isEnabled("centroDeAyuda");
      // Leads de landing (D-633): igual, con su bandera.
      this.landingsV2Prendido = this.features.isEnabled("landingsV2");
      this.estudioNegocioPrendido = this.features.isEnabled("estudioNegocio");
      // Productos y proveedores (D-826): igual, con `comprasV2`.
      this.comprasV2Prendido = this.features.isEnabled("comprasV2");
      // Ventas TAT: igual, con `routeSales`.
      this.routeSalesPrendido = this.features.isEnabled("routeSales");
      // Buzón de TikTok (D-709): igual, con su bandera.
      this.tiktokPrendido = this.features.isEnabled("tiktokMensajes");
      // Bandeja única: igual, con su bandera.
      this.bandejaPrendida = this.features.isEnabled("bandejaUnica");
    }
    const alistamientoPrendido = todasLasBanderas || this.alistamientoPrendido;
    const agendaPrendida = todasLasBanderas || this.agendaPrendida;
    const ayudaPrendida = todasLasBanderas || this.ayudaPrendida;
    const landingsV2Prendido = todasLasBanderas || this.landingsV2Prendido;
    const estudioNegocioPrendido = todasLasBanderas || this.estudioNegocioPrendido;
    const comprasV2Prendido = todasLasBanderas || this.comprasV2Prendido;
    const routeSalesPrendido = todasLasBanderas || this.routeSalesPrendido;
    const tiktokPrendido = todasLasBanderas || this.tiktokPrendido;
    const bandejaPrendida = todasLasBanderas || this.bandejaPrendida;

    // Paso 1: Filtrar elementos y sus hijos basados en roles y permisos
    const filteredMenu = this.ALLMENUITEMS.map((item) => {
      // Omitir item si es solo para superadmin/admin o interno de Katuq y el usuario no lo es
      if (
        (item.isOnlySuperAdministrador && !isSuperAdmin) ||
        (item.isOnlyAdmin && !isJulsmindAdmin) ||
        (item.soloKatuq && !esAdministradorDeKatuq)
      ) {
        return null;
      }

      // Si es un encabezado, mantenerlo por ahora (se validará después)
      if (item.headTitle1) {
        return { ...item };
      }

      // Si tiene hijos, filtrar los hijos
      if (item.children) {
        const filteredChildren = item.children.filter((child) => {
          if (child.path === "/marketing/campanas/app") {
            return isSuperAdmin && String(user.company || "").trim().toLowerCase() === "julsmind"
              && (todasLasBanderas || this.mobileCampaignsEnabled);
          }
          // La adhesión/cuenta Kuvo usa el rol administrador existente; no aparece
          // para un rol operativo aunque tenga el comodín de rutas.
          if (child.path === "kuvo" && !isCompanyAdmin && !isSuperAdmin) return false;
          // Las pantallas internas de Katuq no dependen del menú del rol. Sin esta línea las veía el
          // Administrador de cualquier comercio, que ve todo el menú (ticket 1636).
          if (child.path === "mensajeros-independientes") return isSuperAdmin && esAdministradorDeKatuq;
          if (child.soloKatuq) return esAdministradorDeKatuq;
          // NPS (D-490): con la bandera `npsModulo` de la empresa (Julsmind siempre). Resultados y
          // Encuestas son de la familia Administrador (el servidor responde 403 a los demás);
          // Seguimiento, de quien tenga la ruta.
          if (child.path && child.path.startsWith("nps/")) {
            if (!todasLasBanderas && !this.npsVisible(user)) return false;
            if (child.path !== "nps/seguimiento" && !isCompanyAdmin && !isSuperAdmin) return false;
          }
          // Filtrar rutas de dropshipping si no está habilitado
          if (
            child.path &&
            child.path.includes("dropshipping") &&
            !isDropshippingEnabled
          ) {
            return false;
          }

          // Agenda (D-491): sin la bandera no se ofrece; su configuración, solo a la familia Administrador.
          if (child.path && (child.path === "agenda" || child.path.startsWith("agenda/")) && !agendaPrendida) return false;
          if (child.path === "agenda/configuracion" && !isCompanyAdmin && !isSuperAdmin) return false;

          // Filtrar el alistamiento si la empresa no tiene la bandera prendida
          if (
            child.path &&
            child.path.startsWith("picking-packing") &&
            !alistamientoPrendido
          ) {
            return false;
          }

          // Centro de ayuda (D-628): con la bandera `centroDeAyuda`, lo ve cualquier rol; su administración,
          // solo el Super Administrador de Julsmind (el servidor responde 403 a los demás).
          if (child.path && (child.path === "centro-de-ayuda" || child.path.startsWith("centro-de-ayuda/"))) {
            if (!ayudaPrendida) return false;
            return child.path === "centro-de-ayuda" ||
              (isSuperAdmin && String(user.company || "").trim().toLowerCase() === "julsmind");
          }

          // Leads de landing (D-633): sin la bandera `landingsV2` no se ofrece.
          if (child.path === "sitios/leads" && !landingsV2Prendido) return false;
          // «Qué vender»: con la bandera `estudioNegocio` y solo para administradores (el servidor responde 403 a los demás).
          if (child.path === "sitios/estudio-negocio" && !(estudioNegocioPrendido && esFamiliaAdministrador(user.rol))) return false;

          // Productos y proveedores (D-826): sin la bandera `comprasV2` no se ofrece.
          if (child.path === "compras/productos-proveedores" && !comprasV2Prendido) return false;

          // Ventas TAT: sin la bandera `routeSales` no se ofrece nada; la configuración es solo de la familia Administrador.
          if (child.path.startsWith("ventas/ruta-tat")) {
            if (!routeSalesPrendido) return false;
            if (child.path === "ventas/ruta-tat/configuracion" && !NavService.esRolAdministrador(user.rol) && !isSuperAdmin) return false;
          }

          // Filtros normales de autorización y roles
          return (
            (!child.isOnlySuperAdministrador || isSuperAdmin) &&
            (!child.isOnlyAdmin || isJulsmindAdmin) &&
            (authorizedPaths.includes(child.path) ||
              (!!child.permisoPrevio && authorizedPaths.includes(child.permisoPrevio)) ||
              (child.path === "facturacion-electronica" && canUseDianWorkspace) ||
              (child.path === "contabilidad" && canUseBookkeepingWorkspace) ||
              // D-546: Landings no tiene permiso propio; la ve quien ve «Mis sitios».
              (!!child.inheritsPermissionFrom && authorizedPaths.includes(child.inheritsPermissionFrom)))
          );
        });

        // Si el padre está restringido o no quedan hijos visibles, omitir el padre
        if (
          (item.isOnlySuperAdministrador && !isSuperAdmin) ||
          (item.isOnlyAdmin && !isJulsmindAdmin) ||
          filteredChildren.length === 0
        ) {
          return null;
        }
        // Los futuros canales son información dentro de un grupo ya autorizado.
        // No entran al catálogo de permisos ni pueden mantener visible Mensajes solos.
        // D-546: el grupo se reconoce por su `id`, no por el nombre (que cambia).
        // D-709: el buzón de TikTok se agrega aquí, igual que los canales futuros, y no en el menú fijo: no es un
        // permiso propio (no entra al editor de roles), lo ve quien ve «Instagram» y solo con la bandera
        // `tiktokMensajes`. Sin la bandera, TikTok sigue como «Próximamente».
        const children: Menu[] = item.id === "mensajes"
          ? this.hijosDeChats(filteredChildren, authorizedPaths, user, tiktokPrendido, bandejaPrendida)
          : filteredChildren;
        return { ...item, children };
      }

      // Si es un enlace directo, verificar roles y permisos
      if (
        (item.isOnlySuperAdministrador && !isSuperAdmin) ||
        // D-485: la pauta es de Katuq, no del Super Administrador de otra empresa.
        ((item.path === "/marketing/pauta" || item.path === "/plataforma") &&
          String(user.company || "").trim().toLowerCase() !== "julsmind") ||
        // D-700: el enlace de Plataforma sale solo cuando se enciende su interruptor.
        (item.path === "/plataforma" && !ENLACE_PLATAFORMA_ACTIVO) ||
        (item.isOnlyAdmin && !isJulsmindAdmin) ||
        !authorizedPaths.includes(item.path) ||
        (item.path &&
          item.path.includes("dropshipping") &&
          !isDropshippingEnabled)
      ) {
        return null;
      }
      // Devolver el enlace si pasa las verificaciones
      return item;
    }).filter((item) => item !== null) as Menu[];

    // Paso 2: Construir el menú final, asegurándose de que los encabezados tengan contenido visible debajo
    const finalMenu: Menu[] = [];
    for (let i = 0; i < filteredMenu.length; i++) {
      const currentItem = filteredMenu[i];

      if (currentItem.headTitle1) {
        // Es un encabezado. Verificar si hay elementos visibles después de él antes del siguiente encabezado.
        let hasVisibleItemsFollowing = false;
        for (let j = i + 1; j < filteredMenu.length; j++) {
          const nextItem = filteredMenu[j];
          if (nextItem.headTitle1) {
            // Se encontró el siguiente encabezado, detener la búsqueda.
            break;
          }
          // Si es un elemento de menú (no un encabezado), marcar que hay contenido visible.
          if (nextItem.title) {
            hasVisibleItemsFollowing = true;
            break;
          }
        }

        // Solo agregar el encabezado si tiene elementos visibles debajo y no es consecutivo a otro encabezado.
        if (hasVisibleItemsFollowing) {
          // Evitar añadir encabezados consecutivos (mantener solo el primero si hay varios juntos)
          if (
            finalMenu.length === 0 ||
            !finalMenu[finalMenu.length - 1].headTitle1
          ) {
            finalMenu.push(currentItem);
          }
        }
      } else {
        // No es un encabezado, agregarlo directamente (ya pasó el filtro inicial).
        finalMenu.push(currentItem);
      }
    }

    // Eliminar el último elemento si es un encabezado sin nada después (caso borde)
    if (finalMenu.length > 0 && finalMenu[finalMenu.length - 1].headTitle1) {
      finalMenu.pop();
    }

    return finalMenu;
  }

  /**
   * Ticket 1660: lo que se dibuja en el grupo «Chats», a partir de los buzones que el rol ve (`buzones`, ya
   * filtrados por sus permisos; el grupo no llega aquí si no ve ninguno).
   *  - Con la bandeja única (`bandejaUnica`): Bandeja, Supervisión, Pedidos Opttia e Informes de atención. Los
   *    canales son filtros dentro de la Bandeja y los que no están conectados se ofrecen allí para conectarlos.
   *  - Sin ella, todo sigue como antes: un enlace por buzón (en su ruta nueva), TikTok con su bandera, Pedidos
   *    Opttia (antes la pestaña Pedidos de WhatsApp) y los canales «Próximamente».
   */
  private hijosDeChats(buzones: Menu[], authorizedPaths: string[], user: any, tiktokPrendido: boolean, bandejaPrendida: boolean): Menu[] {
    const permitidas = new Set(NavService.comunicacionesPermitidas(authorizedPaths, user, tiktokPrendido));
    const pedidos: Menu[] = permitidas.has(NavService.RUTAS_COMUNICACIONES.pedidosOpttia) ? [{ ...NavService.ENTRADA_PEDIDOS_OPTTIA }] : [];
    if (bandejaPrendida) {
      const coordina = permitidas.has(NavService.RUTAS_COMUNICACIONES.supervision);
      return [
        { ...NavService.ENTRADA_BANDEJA },
        ...(coordina ? [{ ...NavService.ENTRADA_SUPERVISION }] : []),
        ...pedidos,
        ...(coordina ? [{ ...NavService.ENTRADA_INFORMES }] : []),
      ];
    }
    // Los permisos del menú fijo guardan la ruta de antes: el enlace lleva a la pantalla nueva.
    const canales: Menu[] = buzones.map((hijo) => {
      const buzon = NavService.BUZONES.find((b) => b.permiso === hijo.path && b.canal !== "tiktok");
      return buzon ? { ...hijo, path: buzon.ruta } : hijo;
    });
    const tiktok: Menu[] = permitidas.has(NavService.ENTRADA_TIKTOK.path as string) ? [{ ...NavService.ENTRADA_TIKTOK }] : [];
    const futuros: Menu[] = canalesFuturosVisibles((flag) => this.features.isEnabled(flag as CompanyFeatureFlag)).map((channel) => ({
      title: channel.title, icon: channel.icon, menuIcon: channel.menuIcon, type: "info", badgeValue: "Próximamente",
    }));
    return [...canales, ...tiktok, ...pedidos, ...futuros];
  }

  /**
   * Estructura del menú lateral (D-546). Reglas para entradas nuevas — spec `sidebar-structure`
   * (openspec/changes/menu-lateral-ordenado, «Reglas para módulos nuevos»); las comprueba
   * tests/navigation/menu-reglas.test.js:
   *  - máximo 3 niveles: sección → grupo o enlace directo → hijo;
   *  - ningún grupo con un solo hijo: un grupo que queda con uno (por definición o por el rol) se dibuja
   *    como enlace directo (construirVistaMenu); un grupo `display: "inline"` no se dibuja y sus hijos
   *    pasan a ser enlaces de la sección (Finanzas, Comunicaciones);
   *  - el hijo no repite el nombre del padre; nombre de 1 o 2 palabras, de unos 14 caracteres, en
   *    español y con mayúscula solo al inicio; crear empieza con «Nuevo» o «Nueva»;
   *  - cada sección, grupo y enlace directo declara `id` (estable: no cambia si cambia el nombre) y
   *    `menuIcon` (Tabler, único en el menú);
   *  - la insignia NUEVO lleva `badgeUntil`;
   *  - al renombrar, `previousTitle` conserva el nombre de antes: el buscador lo encuentra 90 días.
   * Una excepción se registra como decisión en specs/CONTRACT.md.
   */
  MENUITEMS: Menu[] = [
    // CONFIGURACIÓN PLATAFORMA
    { headTitle1: "Configuración Plataforma", id: "seccion-plataforma", menuIcon: "adjustments" },
    {
      id: "gestion-general",
      title: "Gestión General",
      menuIcon: "adjustments-alt",
      icon: "settings",
      type: "sub",
      active: false,
      children: [
        // La consola de plataforma (todas las empresas + métricas) NO va acá:
        // vive en "Configuración de empresa", en el botón de perfil, junto con
        // Usuarios y Roles. El sidebar oculta a propósito todo lo que sea
        // Empresa/Usuarios/Roles (ver `shouldHide` en sidebar.component.ts).
        {
          path: "superadmin/campanas",
          title: "Campañas de registro",
          type: "link",
          icon: "gift",
          isOnlySuperAdministrador: true,
        },
        {
          path: "/marketing/campanas/app",
          title: "Campañas app",
          type: "link",
          icon: "bell",
          isOnlySuperAdministrador: true,
        },
        // Ticket 1330: "Prospectos" (prospectos/lista) se quitó. Su ruta salió de
        // routes.ts en b8e2eed5 (2026-03-25) y el enlace llevaba a "No encontramos
        // esta página". Los prospectos se trabajan en el CRM (Gestión comercial → Pipeline).
        // (D-546: «Prospectos» vuelve al CRM, pero es la pantalla de Clientes corporativos con otro nombre.)
      ],
    },

    // GESTIÓN COMERCIAL
    { headTitle1: "Gestión comercial", id: "seccion-comercial", menuIcon: "briefcase" },
    {
      id: "clientes",
      title: "Clientes",
      menuIcon: "users",
      icon: "user-check",
      type: "sub",
      active: false,
      children: [
        { path: "ventas/clientes", title: "Nuevo cliente", previousTitle: "Crear cliente", type: "link", icon: "user-plus" },
        {
          path: "ventas/clienteslista",
          title: "Listado",
          previousTitle: "Listado de clientes",
          type: "link",
          icon: "list",
        },
        // Ticket 1320, Fase 2: casos de los clientes finales (aparte de «Soporte», que es con el equipo de Katuq).
        { path: "mesa-de-ayuda", title: "Mesa de ayuda", type: "link", icon: "life-buoy" },
      ],
    },
    {
      id: "ventas",
      title: "Ventas",
      menuIcon: "shopping-bag",
      icon: "dollar-sign",
      type: "sub",
      active: false,
      children: [
        // Ticket 1168: una sola entrada. Adentro se elige «Rápida» (pantalla única) o
        // «Por pasos» (el asistente de siempre) y la elección se recuerda. Los roles
        // guardados con la ruta del asistente siguen viendo la entrada (permisoPrevio).
        { path: "ventas/venta-asistida", title: "Venta asistida", type: "link", icon: "shopping-bag", permisoPrevio: "ventas/crear-ventas" },
        { path: "ventas/carga-ventas", title: "Venta masiva", previousTitle: "Ventas masivas", type: "link", icon: "upload" },
        { path: "ventas/ventas-pos", title: "POS", previousTitle: "Ventas POS", type: "link", icon: "monitor" },
        // Ventas TAT (tienda a tienda). Solo con la bandera `routeSales`; cada pantalla la ve el rol que la tenga en su menú.
        { path: "ventas/ruta-tat", title: "Mi ruta", type: "link", icon: "map-pin" },
        { path: "ventas/ruta-tat/reparto", title: "Reparto de ruta", type: "link", icon: "truck" },
        { path: "ventas/ruta-tat/tablero", title: "Tablero de rutas", type: "link", icon: "bar-chart-2" },
        { path: "ventas/ruta-tat/configuracion", title: "Configurar rutas", type: "link", icon: "settings", inheritsPermissionFrom: "ventas/ruta-tat/tablero" },
      ],
    },
    {
      id: "cotizaciones",
      title: "Cotizaciones",
      menuIcon: "file-dollar",
      icon: "file-text",
      type: "sub",
      active: false,
      children: [
        { path: "cotizaciones", title: "Listado", previousTitle: "Listado de cotizaciones", type: "link", icon: "list" },
        { path: "cotizaciones/editor", title: "Nueva", previousTitle: "Nueva cotización", type: "link", icon: "file-plus" },
      ],
    },
    {
      id: "sitio-web",
      title: "Sitio web",
      previousTitle: "Mi página web",
      menuIcon: "world-www",
      icon: "globe",
      type: "sub",
      active: false,
      children: [
        { path: "sitios", title: "Mis sitios", type: "link", icon: "layout" },
        // D-546: las landings son un tipo de sitio dentro de «Mis sitios» (como los catálogos, ticket 1175).
        // No tiene permiso propio: la ve quien ve «Mis sitios» (`inheritsPermissionFrom`), igual que D-416.
        { path: "sitios/landings", title: "Landings", type: "link", icon: "layout", inheritsPermissionFrom: "sitios" },
        // Tickets 1399 y 1397: píxeles por comercio, resultados de campañas y SEO. Hereda el permiso de «Mis sitios».
        { path: "sitios/rastreo", title: "Rastreo y SEO", type: "link", icon: "activity", inheritsPermissionFrom: "sitios" },
        // D-633 (fase 1): bandeja de leads de las landings; solo con la bandera `landingsV2`. Hereda el permiso de «Mis sitios».
        { path: "sitios/leads", title: "Leads landing", type: "link", icon: "users", inheritsPermissionFrom: "sitios" },
        // Estudio de mercado y proveedores con Opttia; bandera `estudioNegocio`. Hereda el permiso de «Mis sitios».
        { path: "sitios/estudio-negocio", title: "Qué vender", type: "link", icon: "search", inheritsPermissionFrom: "sitios" },
        // Ticket 1175: acceso directo a los catálogos digitales (vitrina D-141).
        {
          path: "sitios/catalogos",
          title: "Catálogo web",
          previousTitle: "Catálogos",
          type: "link",
          icon: "book-open",
          badgeType: "primary",
          badgeValue: "NUEVO",
          badgeUntil: "2026-11-30",
        },
        // D-416: visible para quien ya ve Cotizaciones, sin tocar los menús de cada rol.
        {
          path: "cotizaciones/catalogos",
          title: "Catálogo por link",
          previousTitle: "Catálogos por link",
          type: "link",
          icon: "share-2",
          permisoPrevio: "cotizaciones",
          badgeType: "primary",
          badgeValue: "NUEVO",
          badgeUntil: "2026-12-31",
        },
      ],
    },
    {
      id: "crm",
      title: "CRM",
      menuIcon: "target-arrow",
      icon: "target",
      type: "sub",
      active: false,
      children: [
        { path: "crm/list", title: "Pipeline", type: "link", icon: "bar-chart-2" },
        { path: "crm/tasks", title: "Seguimiento", type: "link", icon: "alert-circle" },
        // D-546: la pantalla de «Clientes corporativos» con otro nombre y en el CRM. Misma ruta y mismos datos.
        { path: "ventas/clientes-corporativos", title: "Prospectos", previousTitle: "Clientes corporativos", type: "link", icon: "briefcase" },
      ],
    },
    {
      id: "dropshipping",
      title: "Dropshipping",
      menuIcon: "package-export",
      icon: "truck",
      type: "sub",
      active: false,
      children: [
        { path: "dropshipping/dashboard", title: "Panel", previousTitle: "Dashboard", type: "link", icon: "bar-chart-2" },
        {
          path: "dropshipping/proveedores",
          title: "Proveedores",
          type: "link",
          icon: "briefcase",
        },
        { path: "dropshipping/productos", title: "Productos", type: "link", icon: "package" },
        { path: "dropshipping/ordenes", title: "Órdenes", type: "link", icon: "clipboard" },
      ],
    },
    // NPS por comercio (D-490). Cada pestaña es un hijo para que el administrador pueda dar
    // solo Seguimiento a quien atiende a los clientes inconformes.
    {
      id: "nps",
      title: "NPS",
      menuIcon: "mood-smile",
      icon: "fa-smile-o",
      type: "sub",
      active: false,
      children: [
        { path: "nps/resultados", title: "Resultados", type: "link", icon: "fa-line-chart" },
        { path: "nps/encuestas", title: "Encuestas", type: "link", icon: "fa-list-alt" },
        { path: "nps/seguimiento", title: "Seguimiento", type: "link", icon: "fa-inbox" },
      ],
    },

    // OPERACIONES
    { headTitle1: "Operaciones", id: "seccion-operaciones", menuIcon: "settings-automation" },
    {
      id: "pedidos",
      title: "Pedidos",
      menuIcon: "clipboard-list",
      icon: "shopping-cart",
      type: "sub",
      active: false,
      children: [
        { path: "ventas/pedidos", title: "Todos", previousTitle: "Todos los pedidos", type: "link", icon: "list" },
        { path: "pos/list-ventas", title: "POS", previousTitle: "Pedidos POS", type: "link", icon: "monitor" },
      ],
    },
    {
      id: "produccion",
      title: "Producción",
      menuIcon: "building-factory-2",
      icon: "archive",
      type: "sub",
      active: false,
      children: [
        {
          path: "produccion/dashboard",
          title: "Órdenes de producción",
          type: "link",
          icon: "tool",
        },
      ],
    },
    {
      // Agenda de servicios (D-491): solo con la bandera `serviceAgenda` de la empresa.
      id: "agenda",
      title: "Agenda",
      menuIcon: "calendar-event",
      icon: "calendar",
      type: "sub",
      active: false,
      children: [
        { path: "agenda", title: "Citas", type: "link", icon: "calendar" },
        { path: "agenda/configuracion", title: "Horarios", previousTitle: "Horario y personas", type: "link", icon: "settings" },
      ],
    },
    {
      id: "logistica",
      title: "Logística",
      menuIcon: "truck-delivery",
      icon: "map-pin",
      type: "sub",
      active: false,
      children: [
        { path: "domicilios", title: "Domicilios", type: "link", icon: "package", permisoPrevio: "despachos" },
        { path: "mensajeros-independientes", title: "Mensajeros independientes", type: "link", icon: "users", soloKatuq: true, isOnlySuperAdministrador: true },
        { path: "despachos", title: "Envíos", previousTitle: "Envíos y entregas", type: "link", icon: "send" },
        // D-354: lo ve el rol que tenga esta entrada en sus menús (se agrega en Roles).
        { path: "centro-operaciones", title: "Centro operativo", previousTitle: "Centro de operaciones", type: "link", icon: "layers" },
      ],
    },
    {
      // D-381: "En vivo" lo ve el rol que tenga esta entrada en sus menús (misma llave
      // única que D-354: el path es el permiso). "Katuq en vivo" (toda la plataforma)
      // solo aparece para los administradores de Julsmind; el candado real es del backend.
      // D-546: para los demás comercios el grupo queda con un solo hijo y se dibuja como enlace directo.
      id: "en-vivo",
      title: "En vivo",
      menuIcon: "live-view",
      icon: "activity",
      type: "sub",
      active: false,
      children: [
        { path: "en-vivo", title: "En vivo", type: "link", icon: "activity" },
        // D-386: la operación de todos los comercios; el backend solo se la entrega a Julsmind.
        { path: "en-vivo/katuq", title: "Katuq en vivo", type: "link", icon: "globe", soloKatuq: true },
      ],
    },

    // INVENTARIO
    { headTitle1: "Inventario", id: "seccion-inventario", menuIcon: "box" },
    {
      id: "productos",
      title: "Productos",
      menuIcon: "package",
      icon: "package",
      type: "sub",
      active: false,
      children: [
        { path: "productos", title: "Listado", previousTitle: "Productos", type: "link", icon: "grid" },
        // "Creación rápida" ya NO va en el menú: se entra por el desplegable del
        // botón Crear Producto, dentro del listado. Tenerlo en los dos lados era
        // redundante. La ruta `productos/crear-rapido` sigue viva y el permiso
        // sigue siendo el mismo path en el array `menus` del ROL, que es lo que
        // lee `puedeEdicionRapida` — no se toca al sacarlo de acá.
        {
          path: "ecommerce/adiciones/listar",
          title: "Adiciones",
          type: "link",
          icon: "plus-square",
        },
        { path: "proceso/combos", title: "Combos", type: "link", icon: "package" },
      ],
    },
    {
      id: "bodegas",
      title: "Bodegas",
      previousTitle: "Inventarios",
      menuIcon: "building-warehouse",
      icon: "box",
      type: "sub",
      active: false,
      children: [
        {
          path: "inventario/inventario-catalogo",
          title: "Existencias",
          previousTitle: "Inventario por bodega",
          type: "link",
          icon: "database",
        },
        {
          path: "inventario/bodega-detalle",
          title: "Detalle",
          previousTitle: "Detalle por bodega",
          type: "link",
          icon: "fa-list-alt",
        },
        {
          path: "inventario/recepcion-mercancia",
          title: "Ajustes de inventario",
          previousTitle: "Ajustes",
          type: "link",
          icon: "edit-3",
        },
        {
          path: "inventario/traslados",
          title: "Traslados",
          previousTitle: "Traslados entre bodegas",
          type: "link",
          icon: "refresh-cw",
        },
        {
          path: "inventario/central-abastecimiento",
          title: "Abastecimiento",
          previousTitle: "Central de Abastecimiento",
          type: "link",
          icon: "fa-line-chart",
        },
        {
          path: "inventario/historial-movimientos",
          title: "Movimientos",
          previousTitle: "Historial de movimientos",
          type: "link",
          icon: "activity",
        },
        {
          path: "inventario/indicadores",
          title: "Indicadores",
          previousTitle: "Indicadores de bodega",
          type: "link",
          icon: "trending-up",
        },
        {
          path: "inventario/ubicaciones",
          title: "Mapa",
          previousTitle: "Mapa de la bodega",
          type: "link",
          icon: "map",
        },
        {
          path: "inventario/conteos",
          title: "Conteos",
          previousTitle: "Conteos de inventario",
          type: "link",
          icon: "check-square",
        },
      ],
    },
    // Compras es su propio módulo, no una carpeta de Inventarios: al recibir
    // mercancía escribe el costo del producto, y esa frontera se sostiene
    // también en el menú. La ruta de las órdenes se deja como estaba para no
    // romper permisos ya dados ni enlaces guardados.
    {
      id: "compras",
      title: "Compras",
      menuIcon: "shopping-cart",
      icon: "shopping-cart",
      type: "sub",
      active: false,
      children: [
        {
          path: "compras/reposicion",
          title: "Qué comprar",
          type: "link",
          icon: "trending-down",
        },
        {
          path: "inventario/ordenes-compra",
          title: "Órdenes",
          previousTitle: "Órdenes de compra",
          type: "link",
          icon: "shopping-cart",
        },
        {
          path: "compras/proveedores",
          title: "Proveedores",
          type: "link",
          icon: "users",
        },
        // D-826 (ticket 1707): quién surte cada producto. Solo con `comprasV2`. Desde D-876
        // tiene permiso propio en Roles.
        {
          path: "compras/productos-proveedores",
          title: "Productos y proveedores",
          type: "link",
          icon: "layers",
        },
      ],
    },
    {
      id: "alistamiento",
      title: "Alistamiento",
      previousTitle: "Picking y packing",
      menuIcon: "checklist",
      icon: "layers",
      type: "sub",
      active: false,
      children: [
        {
          path: "picking-packing/picking",
          title: "Picking",
          previousTitle: "Órdenes de picking",
          type: "link",
          icon: "search",
        },
        {
          path: "picking-packing/packing",
          title: "Packing",
          previousTitle: "Órdenes de packing",
          type: "link",
          icon: "archive",
        },
      ],
    },
    {
      id: "precios",
      title: "Precios",
      previousTitle: "Lista de precios",
      menuIcon: "tag",
      icon: "dollar-sign",
      type: "sub",
      active: false,
      children: [
        {
          path: "lista-precios/lista-precios",
          title: "Lista de precios",
          type: "link",
          icon: "list",
        },
      ],
    },

    // FINANZAS — spec 014: agrupa Tesorería (spec 013, path intacto para
    // conservar la autorización de roles existente) + Cartera (CxC).
    // Cada hijo entra por separado al pickList del maestro de roles.
    // D-546: el grupo `finanzas` no se dibuja (`display: "inline"`): sus hijos son los enlaces de la sección.
    { headTitle1: "Finanzas", id: "seccion-finanzas", menuIcon: "cash" },
    {
      id: "finanzas",
      title: "Finanzas",
      display: "inline",
      icon: "dollar-sign",
      type: "sub",
      active: false,
      children: [
        {
          path: "facturacion-electronica",
          title: "Facturación",
          previousTitle: "Facturación electrónica",
          menuIcon: "file-invoice",
          type: "link",
          icon: "file-text",
          badgeType: "primary",
          badgeValue: "NUEVO",
          badgeUntil: "2026-11-22",
        },
        { path: "tesoreria", title: "Tesorería", menuIcon: "building-bank", type: "link", icon: "check-square" },
        {
          path: "cartera",
          title: "Cartera",
          previousTitle: "Cartera (CxC)",
          menuIcon: "wallet",
          type: "link",
          icon: "credit-card",
          badgeType: "primary",
          badgeValue: "NUEVO",
          badgeUntil: "2026-11-22",
        },
        {
          path: "contabilidad",
          title: "Contabilidad",
          menuIcon: "calculator",
          type: "link",
          icon: "book-open",
          badgeType: "primary",
          badgeValue: "NUEVO",
          badgeUntil: "2026-11-22",
        },
      ],
    },

    // MARKETING
    { headTitle1: "Marketing", id: "seccion-marketing", menuIcon: "speakerphone" },
    {
      // WhatsApp y, desde D-318, correo: los dos canales viven en la misma
      // pantalla. Mismas rutas que antes, así que los permisos de los roles no cambian.
      // Quien solo ve el panel ve «Campañas» como enlace directo (grupo de un hijo).
      id: "campanas",
      title: "Campañas",
      menuIcon: "ad-2",
      icon: "send",
      type: "sub",
      active: false,
      children: [
        { path: "/marketing", title: "Panel", previousTitle: "Dashboard de Marketing", type: "link", icon: "bar-chart-2" },
        { path: "/marketing/campanas", title: "Historial", previousTitle: "Campañas", type: "link", icon: "send" },
      ],
    },
    // Embudo de la pauta de Katuq hasta el pago (D-485): solo el Super
    // Administrador de Julsmind (filtro en filterMenuItemsByAuthorization).
    {
      id: "pauta",
      title: "Pauta",
      menuIcon: "rocket",
      icon: "target",
      type: "link",
      path: "/marketing/pauta",
      active: false,
      isOnlySuperAdministrador: true,
    },
    // D-700: métricas de plataforma del superadmin. Misma condición de empresa que la pauta.
    {
      id: "plataforma",
      title: "Plataforma",
      menuIcon: "chart-bar",
      icon: "bar-chart-2",
      type: "link",
      path: "/plataforma",
      active: false,
      isOnlySuperAdministrador: true,
    },

    // COMUNICACIONES — los tres buzones agrupados: el menú no crece cada vez que se suma un
    // canal, y el operador entiende que es la misma tarea en distintos lugares.
    // D-546: antes el grupo «Mensajes». Ticket 1660: el grupo «Chats» (mismo `id`). Lo que se dibuja lo arma
    // `hijosDeChats` (Bandeja, Supervisión, Pedidos Opttia e Informes con la bandeja única); estos tres hijos
    // son los PERMISOS que guardan los roles y lo que ofrece el editor de Roles.
    { headTitle1: "Comunicaciones", id: "seccion-comunicaciones", menuIcon: "messages" },
    {
      id: "mensajes",
      title: "Chats",
      previousTitle: "Mensajes",
      menuIcon: "inbox",
      icon: "message-circle",
      type: "sub",
      active: false,
      children: [
        // OJO: estas rutas se comparan por texto EXACTO contra
        // `authorizedMenuItems` en filterMenuItemsByAuthorization(). La de
        // WhatsApp está registrada CON barra inicial — cambiarla la borra del
        // menú de todas las empresas que hoy la tienen. Ticket 1660: por eso
        // siguen con la ruta de antes aunque la pantalla viva en /comunicaciones
        // (la de antes redirige).
        {
          path: "/notificaciones/whatsapp/inbox",
          title: "WhatsApp",
          menuIcon: "brand-whatsapp",
          type: "link",
          icon: "message-circle",
        },
        {
          path: "/notificaciones/instagram/inbox",
          title: "Instagram",
          menuIcon: "brand-instagram",
          type: "link",
          icon: "instagram",
        },
        {
          path: "/notificaciones/facebook/inbox",
          title: "Facebook",
          menuIcon: "brand-facebook",
          type: "link",
          icon: "facebook",
        },
      ],
    },

    // ANALÍTICA
    { headTitle1: "Analítica", id: "seccion-analitica", menuIcon: "chart-pie" },
    {
      id: "indicadores",
      title: "Indicadores",
      menuIcon: "chart-bar",
      icon: "trending-up",
      type: "sub",
      active: false,
      children: [
        { path: "dashboards", title: "Panel gerencial", previousTitle: "Dashboard gerencial", type: "link", icon: "pie-chart" },
        { path: "dashboards/builder", title: "Reportes", previousTitle: "Constructor de reportes", type: "link", icon: "edit-3" },
      ],
    },
    {
      id: "agentes-ia",
      title: "Agentes IA",
      previousTitle: "Agent Builder",
      menuIcon: "robot",
      icon: "cpu",
      type: "sub",
      active: false,
      children: [
        { path: "agent-builder/chat-agui", title: "Chat KAI", previousTitle: "KAI Chat", type: "link", icon: "message-circle" },
        { path: "agent-builder/general-chat", title: "Chat básico", previousTitle: "Chat Básico", type: "link", icon: "message-square" },
        { path: "agent-builder/library", title: "Mis agentes", previousTitle: "Mis Agentes IA", type: "link", icon: "cpu" },
        { path: "agent-builder/wizard", title: "Nuevo agente", previousTitle: "Crear Agente", type: "link", icon: "plus" },
      ],
    },

    // CONFIGURACIÓN
    { headTitle1: "Configuración", id: "seccion-configuracion", menuIcon: "settings" },
    {
      id: "seguridad",
      title: "Seguridad",
      menuIcon: "shield-lock",
      icon: "shield",
      type: "sub",
      active: false,
      children: [
        { path: "rol", title: "Roles y permisos", type: "link", icon: "lock" },
        { path: "usuarios", title: "Usuarios", type: "link", icon: "users" },
      ],
    },
    {
      id: "empresa",
      title: "Empresa",
      menuIcon: "building",
      icon: "briefcase",
      type: "sub",
      active: false,
      children: [
        { path: "empresas", title: "Mi Empresa", type: "link", icon: "home" },
        { path: "kuvo", title: "Mi comercio en Kuvo", type: "link", icon: "shopping-bag" },
        {
          // D-400: "empresas/planes" no existía (404); la página de planes es /pricing.
          path: "pricing",
          permisoPrevio: "empresas/planes",
          title: "Planes y suscripciones",
          type: "link",
          icon: "award",
        },
        { path: "extras/formasPago", title: "Medios de pago", type: "link", icon: "credit-card" },
        // D-400: "empresa/facturacion" no existía (404); "Facturación y consumo" es /billing.
        { path: "billing", permisoPrevio: "empresa/facturacion", title: "Facturación", type: "link", icon: "file-text" },
        {
          path: "empresas/modulovariable/produccion/opciones",
          title: "Activación Módulos",
          type: "link",
          icon: "toggle-right",
        },
      ],
    },
    {
      id: "modulos-variables",
      title: "Módulos variables",
      previousTitle: "Módulos Variables",
      menuIcon: "forms",
      icon: "grid",
      type: "sub",
      active: false,
      children: [
        {
          path: "empresas/modulovariable/produccion/opciones",
          title: "Producción",
          type: "link",
          icon: "tool",
        },
        {
          path: "empresas/modulovariable/dropshipping/configuracion",
          title: "Dropshipping",
          type: "link",
          icon: "truck",
        },
        {
          path: "empresas/modulovariable/campos-personalizados",
          title: "Campos",
          previousTitle: "Campos Personalizados",
          type: "link",
          icon: "list",
        },
      ],
    },
    {
      id: "config-inventario",
      title: "Inventario",
      previousTitle: "Inventarios y productos",
      menuIcon: "packages",
      icon: "database",
      type: "sub",
      active: false,
      children: [
        { path: "categorias", title: "Categorías", previousTitle: "Categorías de productos", type: "link", icon: "folder" },
        { path: "inventario/bodegas", title: "Bodegas", type: "link", icon: "home" },
        { path: "proceso/canales", title: "Canales", previousTitle: "Canales de venta", type: "link", icon: "share-2" },
        {
          path: "proceso/bodegas-por-canal",
          title: "Bodegas por canal",
          type: "link",
          icon: "git-branch",
        },
      ],
    },
    {
      id: "config-productos",
      title: "Productos",
      previousTitle: "Producto",
      menuIcon: "tags",
      icon: "tag",
      type: "sub",
      active: false,
      children: [
        { path: "proceso/ocasiones", title: "Ocasiones", type: "link", icon: "gift" },
        { path: "proceso/generos", title: "Géneros", type: "link", icon: "users" },
        { path: "proceso/tipos-cliente", title: "Tipos de cliente", previousTitle: "Tipos de Cliente", type: "link", icon: "user-check" },
        { path: "proceso/descuentos-promociones", title: "Descuentos", previousTitle: "Descuentos y Promociones", type: "link", icon: "percent" },
      ],
    },
    {
      id: "config-logistica",
      title: "Logística",
      menuIcon: "route",
      icon: "truck",
      type: "sub",
      active: false,
      children: [
        { path: "formasEntrega", title: "Formas de entrega", type: "link", icon: "navigation" },
        {
          path: "formasEntrega/tipoentrega/lista",
          title: "Tipos de entrega",
          type: "link",
          icon: "list",
        },
        { path: "tiempoentrega", title: "Tiempos de entrega", type: "link", icon: "clock" },
        { path: "extras/zonasCobro", title: "Zonas de cobro", type: "link", icon: "map" },
      ],
    },
    {
      id: "pagos",
      title: "Pagos",
      menuIcon: "credit-card",
      icon: "credit-card",
      type: "sub",
      active: false,
      children: [
        { path: "extras/formasPago", title: "Métodos", previousTitle: "Métodos de pago", type: "link", icon: "dollar-sign" },
        {
          path: "extras/pos/formasPago",
          title: "Métodos POS",
          previousTitle: "Métodos de pago POS",
          type: "link",
          icon: "monitor",
        },
      ],
    },
    {
      id: "integraciones",
      title: "Integraciones",
      menuIcon: "plug-connected",
      icon: "link",
      type: "sub",
      active: false,
      children: [
        { path: "integrations", title: "Conexiones", previousTitle: "Integraciones", type: "link", icon: "link-2" },
        // Ticket 1660: la configuración de los chats en un solo lugar. No es un permiso propio: la ve quien ve
        // «Conexiones» (WhatsApp Business y redes ya se configuraban allí).
        {
          path: "integrations/canales-de-atencion",
          title: "Canales de atención",
          type: "link",
          icon: "message-square",
          inheritsPermissionFrom: "integrations",
        },
        { path: "flows", title: "Automatizaciones", type: "link", icon: "git-merge" },
      ],
    },
    {
      id: "notificaciones",
      title: "Notificaciones",
      menuIcon: "bell",
      icon: "bell",
      type: "sub",
      active: false,
      children: [
        { path: "notificaciones", title: "Notificaciones", type: "link", icon: "settings" },
      ],
    },
    // Centro de ayuda (D-628): solo con la bandera `centroDeAyuda`. Quien no administra ve un solo hijo y el
    // grupo se dibuja como el enlace directo «Ayuda».
    {
      id: "ayuda",
      title: "Ayuda",
      menuIcon: "notes",
      icon: "help-circle",
      type: "sub",
      active: false,
      children: [
        { path: "centro-de-ayuda", title: "Artículos", type: "link", icon: "book" },
        { path: "centro-de-ayuda/administrar", title: "Administrar", type: "link", icon: "edit", isOnlySuperAdministrador: true },
      ],
    },

    {
      headTitle1: "Katuq",
      headTitle2: `${new Date().getFullYear()} © Julsmind S.A.S`,
    },
  ];

  MEGAMENUITEMS: Menu[] = [
    {
      title: "Error Pages",
      type: "sub",
      active: true,
      children: [
        {
          path: "javascript:void(0);",
          title: "Error Page 400",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Error Page 401",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Error Page 403",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Error Page 404",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Error Page 500",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Error Page 503",
          type: "extLink",
        },
      ],
    },
    {
      title: "Authentication",
      type: "sub",
      active: false,
      children: [
        { path: "javascript:void(0);", title: "Login Simple", type: "extLink" },
        {
          path: "javascript:void(0);",
          title: "Login BG Image",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Login BG Video",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Simple Register",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Register BG Image",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Register BG Video",
          type: "extLink",
        },
      ],
    },
    {
      title: "Usefull Pages",
      type: "sub",
      active: false,
      children: [
        { path: "javascript:void(0);", title: "Search Pages", type: "extLink" },
        { path: "javascript:void(0);", title: "Unlock User", type: "extLink" },
        {
          path: "javascript:void(0);",
          title: "Forgot Password",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Reset Password",
          type: "extLink",
        },
        { path: "javascript:void(0);", title: "Maintenance", type: "extLink" },
      ],
    },
    {
      title: "Email templates",
      type: "sub",
      active: false,
      children: [
        {
          path: "http://admin.pixelstrap.com/cuba/theme/basic-template.html",
          title: "Basic Email",
          type: "extTabLink",
        },
        {
          path: "http://admin.pixelstrap.com/cuba/theme/email-header.html",
          title: "Basic With Header",
          type: "extTabLink",
        },
        {
          path: "http://admin.pixelstrap.com/cuba/theme/template-email.html",
          title: "Ecomerce Template",
          type: "extTabLink",
        },
        {
          path: "http://admin.pixelstrap.com/cuba/theme/template-email-2.html",
          title: "Email Template 2",
          type: "extTabLink",
        },
        {
          path: "http://admin.pixelstrap.com/cuba/theme/ecommerce-templates.html",
          title: "Ecommerce Email",
          type: "extTabLink",
        },
        {
          path: "http://admin.pixelstrap.com/cuba/theme/email-order-success.html",
          title: "Order Success",
          type: "extTabLink",
        },
      ],
    },
    {
      title: "Coming Soon",
      type: "sub",
      active: false,
      children: [
        {
          path: "javascript:void(0);",
          title: "Coming Simple",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Coming BG Image",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Coming BG Video",
          type: "extLink",
        },
      ],
    },
  ];

  LEVELMENUITEMS: Menu[] = [
    {
      path: "javascript:void(0);",
      title: "File Manager",
      icon: "git-pull-request",
      type: "extLink",
    },
    {
      title: "Users",
      icon: "users",
      type: "sub",
      active: false,
      children: [
        {
          path: "javascript:void(0);",
          title: "All Users",
          icon: "users",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "User Profile",
          icon: "users",
          type: "extLink",
        },
        {
          path: "javascript:void(0);",
          title: "Edit Profile",
          icon: "users",
          type: "extLink",
        },
      ],
    },
    {
      path: "javascript:void(0);",
      title: "Bookmarks",
      icon: "heart",
      type: "extLink",
    },
    {
      path: "javascript:void(0);",
      title: "Calender",
      icon: "calendar",
      type: "extLink",
    },
    {
      path: "javascript:void(0);",
      title: "Social App",
      icon: "zap",
      type: "extLink",
    },
  ];

  // Array
  items = new BehaviorSubject<Menu[]>(this.MENUITEMS);
  /** D-854: true mientras se dibuja el menú de plataforma (el selector Katuq / Comercio del menú lo lee). */
  modoKatuq$ = new BehaviorSubject<boolean>(false);
  megaItems = new BehaviorSubject<Menu[]>(this.MEGAMENUITEMS);
  levelmenuitems = new BehaviorSubject<Menu[]>(this.LEVELMENUITEMS);

  // Bottom Navigation Methods
  getPendingOrdersCount(): Observable<number> {
    // Mock implementation - replace with actual service call
    // This would normally call your orders service to get pending count
    return of(3); // Mock: 3 pending orders
  }

  getLowStockCount(): Observable<number> {
    // Mock implementation - replace with actual service call
    // This would normally call your inventory service to get low stock count
    return of(5); // Mock: 5 products with low stock
  }

  toggleSidebar(): void {
    this.collapseSidebar = !this.collapseSidebar;
  }

  // Method specifically for mobile sidebar control
  showMobileSidebar(): void {
    if (window.innerWidth < 992) {
      this.collapseSidebar = false;
    }
  }

  hideMobileSidebar(): void {
    if (window.innerWidth < 992) {
      this.collapseSidebar = true;
    }
  }
}
