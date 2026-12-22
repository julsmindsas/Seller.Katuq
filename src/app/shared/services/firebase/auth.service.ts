import { Injectable, OnInit, NgZone, Injector } from "@angular/core";
import { SesionesService } from "../sesiones/sesiones.service";
import { LatidoSesionService } from "../sesiones/latido-sesion.service";
import { Router } from "@angular/router";
import { ToastrService } from "ngx-toastr";
import { ServiciosService } from "../servicios.service";
import { TranslateService } from "@ngx-translate/core";
import Swal from "sweetalert2";
import { NavService } from "../nav.service";
import { InitializationService } from "../initialization.service";
import { OnboardingService } from "../../../components/onboarding/services/onboarding.service";
import { BehaviorSubject, Subject } from 'rxjs';
import { syncSentryUserContext } from "../errores/sentry-context";
import { clearOnboardingStorage } from "../../../components/onboarding/utils/onboarding-v2.utils";
import { LoaderService } from "../loader.service";
import { ThemeModeService } from "../theme-mode.service";
import { AppLanguage, DEFAULT_APP_LANGUAGE, normalizeAppLanguage } from "../../utils/app-language.utils";
import { INICIO_JULSMIND } from "../../guards/inicio.guard";
import { sesionEsJulsmind } from "../../../components/en-vivo/paginas/sesion-katuq";

export interface User {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
}

@Injectable({
  providedIn: "root",
})
export class AuthService implements OnInit {
  private _showLoader = new BehaviorSubject<boolean>(false);
  public showLoader$ = this._showLoader.asObservable();

  public userData: any;

  /**
   * La contraseña fue correcta pero el registro todavía no confirma su correo
   * (D-323): el login muestra la pantalla del código para ese correo.
   */
  private _verificacionPendiente = new Subject<string>();
  public verificacionPendiente$ = this._verificacionPendiente.asObservable();

  constructor(
    private services: ServiciosService,
    public router: Router,
    public ngZone: NgZone,
    public toster: ToastrService,
    private translate: TranslateService,
    private navServices: NavService,
    private initializationService: InitializationService,
    private onboardingService: OnboardingService,
    private loaderService: LoaderService,
    private themeMode: ThemeModeService,
    private injector: Injector
  ) { }

  ngOnInit(): void { }

  // Getter y setter para showLoader
  get showLoader(): boolean {
    return this._showLoader.value;
  }

  set showLoader(value: boolean) {
    this._showLoader.next(value);
  }

  SignIn(email: string, password: string, token: string): void {
    this.showLoader = true; // Activar indicador de carga
    
    const datos = {
      email: email.toLowerCase(),
      password: password,
      token: token,
    };

    this.services.signInWithEmailAndPassword(datos).subscribe({
      next: (result: any) => this.handleSignInSuccess(result),
      error: (err) => {
        this.showLoader = false; // Desactivar indicador de carga en caso de error
        if (err?.status === 403 && err?.error?.code === 'VERIFICACION_PENDIENTE') {
          this._verificacionPendiente.next(err.error.email || datos.email);
          return;
        }
        this.handleSignInError(err);
      }
    });
  }

  /**
   * Abre la sesión con una respuesta que ya trae el token, igual que el login:
   * la usa la confirmación del código del registro (D-323).
   */
  entrarConSesion(result: any): Promise<void> {
    return this.handleSignInSuccess(result);
  }

  /**
   * Entrada directa al terminar el registro (D-319). Es el login de siempre
   * (`POST /v1/authentication`) con el mismo enrutamiento que `SignIn`, pero
   * sin alertas y avisando si entró: si no, el registro manda a /login con el
   * correo puesto. `passwordHash` ya viene con `utils.hash`.
   */
  async signInAfterRegistration(email: string, passwordHash: string): Promise<boolean> {
    try {
      const result: any = await this.services
        .signInWithEmailAndPassword({ email: email.toLowerCase(), password: passwordHash, token: '' })
        .toPromise();
      if (!result || result.error || !result.token) {
        return false;
      }
      await this.handleSignInSuccess(result);
      return true;
    } catch {
      return false;
    }
  }

  private async handleSignInSuccess(result: any): Promise<void> {
    if (result.error) {
      this.showLoader = false; // Desactivar indicador de carga
      this.showErrorAlert("¡ Datos incorrectos !");
      return;
    }

    if (result.token) {
      this.SetUserData(result.token);
      this.setMenu(result.menu);

      // Usuarios legacy pueden traer `lang: "es"`; los nuevos pueden traer el
      // objeto completo. Si no hay preferencia, cada login empieza en español
      // y nunca hereda el idioma de la sesión anterior.
      // D-540: con los idiomas visibles que trae el login; uno oculto se muestra en español.
      result.lang = this.setLanguage(result.lang, result.visibleLanguages);

      localStorage.setItem("user", JSON.stringify(result));
      localStorage.setItem("loginTime", new Date().toISOString());
      syncSentryUserContext();

      // Inicializar datos maestros en segundo plano después del login exitoso
      this.initializeBackgroundServices();

      // Un login nuevo reinicia la posposición: el recordatorio vuelve a
      // aparecer una vez por sesión, con opción de "Cambiar más tarde".
      sessionStorage.removeItem('passwordChangeDeferred');
      if (result.mustChangePassword) {
        // No dejar que una empresa de la sesión anterior alimente el wizard
        // mientras se carga el tenant del usuario que acaba de ingresar.
        localStorage.removeItem('currentCompany');
        sessionStorage.removeItem('currentCompany');
        this.router.navigate(["/change-password"]);
        this.services.getEmpresaByName({ company: result.company });
        return;
      }

      // Verificar roles y redirigir según corresponda
      const isSuperAdmin = result.rol === 'Super Administrador';

      if (sesionEsJulsmind()) {
        // D-386: el inicio de Julsmind es "Katuq en vivo" (todos los comercios operando).
        this.router.navigate([INICIO_JULSMIND]);
        this.services.getEmpresaByName({ company: result.company });
      } else if (isSuperAdmin) {
        // La consola de plataforma vive en "Configuración de empresa": un solo
        // sitio para administrar empresas. `/superadmin/clientes` sigue
        // existiendo como redirect para enlaces guardados.
        this.router.navigate(["/empresas"]);
        this.services.getEmpresaByName({ company: result.company });
      } else {
        // Para usuarios regulares, diferenciar entre Administrador y otros roles
        const isAdmin = result.rol === 'Administrador';

        if (isAdmin) {
          // ADMINISTRADORES: Verificar estado de onboarding
          try {
            // ✅ FIX: Cargar empresa PRIMERO para evitar race condition
            await this.loadCompanyData(result.company, result.email);

            localStorage.removeItem('showOnboardingBanner');
            sessionStorage.removeItem('onboarding_banner_dismissed');
            const onboardingEntry = await this.onboardingService.getOnboardingEntryState();

            if (!onboardingEntry.completed) {
              // Primer acceso guiado. El propio flujo ofrece "Continuar después"
              // para quien prefiera explorar el sistema.
              localStorage.setItem('showOnboardingBanner', 'true');
              this.router.navigate([onboardingEntry.deferred ? "/welcome" : "/onboarding"]);
            } else {
              // Una sesión anterior no puede volver a mostrar una invitación ya
              // completada para este usuario.
              localStorage.removeItem('showOnboardingBanner');
              sessionStorage.removeItem('onboarding_banner_dismissed');
              this.router.navigate(["/welcome"]);
            }
          } catch (error) {
            console.error('❌ Error verificando estado de onboarding:', error);
            // Un fallo transitorio no debe dejar al usuario sin forma de
            // reanudar. Welcome queda accesible y conserva el CTA del proceso.
            localStorage.setItem('showOnboardingBanner', 'true');
            sessionStorage.removeItem('onboarding_banner_dismissed');
            this.services.getEmpresaByName({ company: result.company });
            this.router.navigate(["/welcome"]);
          }
        } else {
          // OTROS ROLES (Vendedor, Cajero, Operador, etc.): respetar bienvenida
          // personalizada si el admin la configuró desde /usuarios. Default: /welcome.
          this.services.getEmpresaByName({ company: result.company });

          const destino = (result.bienvenidaPath && typeof result.bienvenidaPath === 'string')
            ? result.bienvenidaPath
            : '/welcome';
          console.log(`👤 Usuario con rol "${result.rol}" - redirigiendo a ${destino}`);
          this.router.navigate([destino]);
        }
      }
    } else {
      this.showLoader = false; // Desactivar indicador de carga
      this.showErrorAlert("¡ Datos incorrectos !");
      this.ngZone.run(() => this.router.navigate(["/login"]));
    }
  }

  /**
   * Inicializa servicios en segundo plano después del login
   */
  private initializeBackgroundServices(): void {
    this.initializationService.initializeAppServices().subscribe({
      next: (success) => {
        if (success) {
          console.log('🎉 Servicios inicializados correctamente en segundo plano');
        } else {
          console.warn('⚠️ Algunos servicios no se pudieron inicializar');
        }
      },
      error: (error) => {
        console.error('❌ Error inicializando servicios en segundo plano:', error);
      }
    });
  }

  setMenu(menu: any) {
    localStorage.setItem("authorizedMenuItems", JSON.stringify(menu));
    this.navServices.filterMenuItemsByAuthorization();
  }

  private handleSignInError(err: any): void {
    console.error("Error: ", err);
    this.toster.error("Correo o contraseña incorrecta.");
  }

  private showErrorAlert(message: string): void {
    Swal.fire({
      icon: "error",
      title: message,
      showConfirmButton: false,
      timer: 1500,
    });
  }

  private setLanguage(lang: unknown, visibles?: unknown): AppLanguage {
    const activeLanguage = normalizeAppLanguage(lang, Array.isArray(visibles) ? visibles : undefined);
    this.translate.setDefaultLang(DEFAULT_APP_LANGUAGE.code);
    this.translate.use(activeLanguage.code);
    document.documentElement.lang = activeLanguage.htmlLang;
    return activeLanguage;
  }

  ForgotPassword(passwordResetEmail: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const resetData = {
        email: passwordResetEmail.toLowerCase()
      };

      this.services.forgotPassword(resetData).subscribe({
        next: (result: any) => {
          if (result.success) {
            resolve(result);
          } else {
            reject(result.message || 'Error al enviar email de recuperación');
          }
        },
        error: (error) => {
          console.error('Error in forgot password:', error);
          reject('Error al enviar email de recuperación');
        }
      });
    });
  }

  AuthLogin(provider: any): void {
    // Implementar lógica para autenticación con proveedor externo
  }

  SetUserData(user: any): void {
    // Implementar lógica para establecer datos del usuario
  }

  SignOut(): void {
    // Ticket 1506: avisa al servidor que la sesión terminó (se hace antes de borrar el token; si falla, no pasa nada).
    try {
      this.injector.get(SesionesService).cerrar().subscribe({ next: () => undefined, error: () => undefined });
      this.injector.get(LatidoSesionService).detener();
    } catch { /* la medición nunca impide salir */ }
    this.showLoader = false;
    this.loaderService.reset();
    this.setLanguage(DEFAULT_APP_LANGUAGE);

    // Resetear servicios de inicialización
    this.initializationService.resetInitialization();

    // Limpiar datos de localStorage (currentCompany migrado de sessionStorage)
    localStorage.removeItem('user');
    localStorage.removeItem('currentCompany');
    sessionStorage.removeItem('currentCompany');
    localStorage.removeItem('authorizedMenuItems');
    localStorage.removeItem('company');
    localStorage.removeItem('warehousePOS');
    localStorage.removeItem('warehouse');

    // ✅ FIX: Limpiar estado de onboarding y diagnostic survey para evitar conflictos en próximo login
    clearOnboardingStorage(localStorage);
    localStorage.removeItem('katuq_onboarding_state');
    localStorage.removeItem('katuq_diagnostic_progress');
    localStorage.removeItem('showOnboardingBanner');
    sessionStorage.removeItem('onboarding_banner_dismissed');
    sessionStorage.removeItem('onboarding_postponed');
    sessionStorage.removeItem('onboarding_reminder_shown');

    this.themeMode.reset(); // D-502: el login queda en claro, sin restos del oscuro

    this.router.navigateByUrl('/login');
  }

  /**
   * Carga los datos de la empresa y espera a que se complete
   * FIX: Soluciona race condition al cargar empresa ANTES de redirigir a onboarding
   */
  private loadCompanyData(companyName: string, userEmail: string): Promise<void> {
    console.log(`📥 Cargando datos de empresa: ${companyName}`);

    return new Promise((resolve, reject) => {
      // No resolver el polling con la empresa de una sesión anterior mientras
      // la solicitud de la empresa actual todavía está en vuelo.
      localStorage.removeItem('currentCompany');
      sessionStorage.removeItem('currentCompany');

      // Llamar al método existente que ya maneja la lógica de guardado
      // Este método retorna un Subscription y maneja internamente el guardado
      const subscription = this.services.getEmpresaByName({ company: companyName });

      // Dar tiempo para que la suscripción interna se complete
      // Verificar en intervalos si los datos ya están disponibles
      let attempts = 0;
      const maxAttempts = 20; // 2 segundos máximo (20 * 100ms)

      const checkInterval = setInterval(() => {
        attempts++;
        const companyData = this.getCompanyFromStorage();

        if (companyData && (companyData.nit || companyData.NIT || companyData.nomComercial)) {
          clearInterval(checkInterval);

          // Asegurar que esté en ambos storages para compatibilidad
          sessionStorage.setItem('currentCompany', JSON.stringify(companyData));

          console.log('✅ Empresa cargada correctamente:', companyData.nomComercial || companyData.nombre);
          resolve();
        } else if (attempts >= maxAttempts) {
          clearInterval(checkInterval);
          console.warn('⚠️ Timeout esperando datos de empresa');
          reject(new Error('Timeout loading company data'));
        }
      }, 100);
    });
  }

  /**
   * Obtiene los datos de la empresa desde storage
   */
  private getCompanyFromStorage(): any {
    try {
      // Primero intentar desde sessionStorage
      let company = sessionStorage.getItem('currentCompany');
      if (company && company !== 'undefined' && company !== 'null') {
        const parsed = JSON.parse(company);
        if (parsed && (parsed.nit || parsed.NIT)) {
          return parsed;
        }
      }

      // Si no está en sessionStorage, intentar localStorage
      company = localStorage.getItem('currentCompany');
      if (company && company !== 'undefined' && company !== 'null') {
        const parsed = JSON.parse(company);
        if (parsed && (parsed.nit || parsed.NIT)) {
          return parsed;
        }
      }

      return null;
    } catch (error) {
      console.error('Error parsing company from storage:', error);
      return null;
    }
  }

  // Constantes para la validación de sesión
  private readonly SESSION_DURATION_HOURS = 48;
  private readonly REQUIRED_USER_FIELDS = ['token', 'email', 'rol'];

  get isLoggedIn(): boolean {
    try {
      // Validar existencia de datos básicos
      const user = localStorage.getItem("user");
      const loginTime = localStorage.getItem("loginTime");
      
      if (!user || !loginTime || user.trim() === '' || loginTime.trim() === '') {
        this.clearInvalidSession();
        return false;
      }

      // Validar formato JSON del usuario
      let parsedUser: any;
      try {
        parsedUser = JSON.parse(user);
      } catch (parseError) {
        console.error("Error parsing user JSON from localStorage:", parseError);
        this.clearInvalidSession();
        return false;
      }

      // Validar estructura del objeto usuario
      if (!this.isValidUserObject(parsedUser)) {
        console.warn("Invalid user object structure");
        this.clearInvalidSession();
        return false;
      }

      // Validar token
      if (!this.isValidToken(parsedUser.token)) {
        console.warn("Invalid or missing token");
        this.clearInvalidSession();
        return false;
      }

      // Validar tiempo de sesión
      if (!this.isValidSessionTime(loginTime)) {
        console.warn("Session expired");
        this.clearInvalidSession();
        return false;
      }

      return true;

    } catch (error) {
      console.error("Unexpected error in isLoggedIn:", error);
      this.clearInvalidSession();
      return false;
    }
  }

  /**
   * Valida si el objeto usuario tiene la estructura requerida
   */
  private isValidUserObject(user: any): boolean {
    if (!user || typeof user !== 'object') {
      return false;
    }

    // Verificar campos requeridos
    for (const field of this.REQUIRED_USER_FIELDS) {
      if (!user.hasOwnProperty(field) || 
          user[field] === null || 
          user[field] === undefined || 
          (typeof user[field] === 'string' && user[field].trim() === '')) {
        return false;
      }
    }

    return true;
  }

  /**
   * Valida si el token tiene un formato válido
   */
  private isValidToken(token: any): boolean {
    if (!token || typeof token !== 'string') {
      return false;
    }

    // Verificar que no esté vacío y tenga una longitud mínima
    const trimmedToken = token.trim();
    if (trimmedToken === '' || trimmedToken.length < 10) {
      return false;
    }

    // Validar formato básico del token (puedes ajustar según tu formato específico)
    // Asumiendo que es un token JWT o similar
    const tokenParts = trimmedToken.split('.');
    if (tokenParts.length !== 3) {
      return false;
    }

    return true;
  }

  /**
   * Valida si el tiempo de sesión no ha expirado
   */
  private isValidSessionTime(loginTime: string): boolean {
    try {
      const loginDate = new Date(loginTime);
      
      // Verificar que la fecha sea válida
      if (isNaN(loginDate.getTime())) {
        return false;
      }

      const currentDate = new Date();
      
      // Verificar que la fecha de login no sea futura
      if (loginDate.getTime() > currentDate.getTime()) {
        return false;
      }

      // Calcular diferencia en horas
      const timeDifferenceMs = currentDate.getTime() - loginDate.getTime();
      const timeDifferenceHours = timeDifferenceMs / (1000 * 60 * 60);

      return timeDifferenceHours >= 0 && timeDifferenceHours <= this.SESSION_DURATION_HOURS;

    } catch (error) {
      console.error("Error validating session time:", error);
      return false;
    }
  }

  /**
   * Limpia la sesión inválida del localStorage
   */
  private clearInvalidSession(): void {
    try {
      localStorage.removeItem('user');
      localStorage.removeItem('loginTime');
      localStorage.removeItem('authorizedMenuItems');
      localStorage.removeItem('company');
      localStorage.removeItem('warehousePOS');
      localStorage.removeItem('warehouse');
      localStorage.removeItem('currentCompany');
    } catch (error) {
      console.error("Error clearing invalid session:", error);
    }
  }
}
