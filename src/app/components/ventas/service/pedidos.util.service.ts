import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { BehaviorSubject, forkJoin, Observable, of, timer } from "rxjs";
import { MaestroService } from "../../../shared/services/maestros/maestro.service";
import { CacheService } from "../../../shared/services/cache/cache.service";
import Swal from "sweetalert2";
import { parse } from "flatted";
import { Pedido } from "../modelo/pedido";
import { map, catchError, retry, shareReplay, switchMap, takeUntil, filter, timeout, take } from 'rxjs/operators';
import { environment } from "src/environments/environment";
import { zonaCubreCiudad } from "src/app/shared/util/zona-cobro.util";
import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407
import { lineaConPrecioPactado, pedidoConPrecioPactado } from '../../../shared/utils/precio-pactado'; // tickets 1355/1356
import { calcularTotalesCanonico } from "src/app/shared/services/ventas/iva-canonico"; // spec 010 — núcleo canónico (sin ciclo con PaymentService)

interface MaestrosData {
    formaEntrega: any[];
    tiempoEntrega: any[];
    tipoEntrega: any[];
    ocasiones: any[];
    generos: any[];
    formasPago: any[];
    categorias: any[];
    adiciones: any[];
    combos: any[];
    /** Ticket 1742: alguna lista no cargó (sin red, sesión vencida o petición cortada). */
    cargaIncompleta?: boolean;
}

interface RawMaestrosData {
    formaEntrega: any;
    tiempoEntrega: any;
    tipoEntrega: any;
    ocasiones: any;
    generos: any;
    formasPago: any;
    categorias: any;
    adiciones: any;
    combos: any;
}

interface MaestrosState {
    loading: boolean;
    loaded: boolean;
    error: boolean;
    lastUpdate: Date | null;
    data: MaestrosData | null;
}

@Injectable({
    providedIn: "root",
})
export class PedidosUtilService {
    private CACHE_KEY = 'pedidos_maestros';
    private CACHE_EXPIRY = 5 * 60 * 1000; // 5 minutos como solicitado
    private AUTO_RELOAD_INTERVAL = 5 * 60 * 1000; // Auto reload cada 5 minutos
    private RETRY_ATTEMPTS = 3;

    public maestrosPedidos: BehaviorSubject<any> = new BehaviorSubject<any>([]);
    private maestrosState: BehaviorSubject<MaestrosState> = new BehaviorSubject<MaestrosState>({
        loading: false,
        loaded: false,
        error: false,
        lastUpdate: null,
        data: null
    });
    
    private productInCart: BehaviorSubject<any[]> = new BehaviorSubject<any[]>([]);
    private empresaActual: any;
    private formaEntrega: any[] = [];
    private tiempoEntrega: any[] = [];
    private tipoEntrega: any[] = [];
    private ocasiones: any[] = [];
    private generos: any[] = [];
    private formasPago: any[] = [];
    private categorias: any[] = [];
    private adiciones: any[] = [];
    private combos: any[] = [];

    // Ticket 1742: una carga a la que le falló alguna lista no se guarda ni se da por
    // buena. Antes quedaba en caché 5 minutos y en memoria hasta recargar la pestaña, y
    // Venta asistida mostraba «Error de Configuración» aunque el comercio tuviera todo.
    private maestrosCompletos = false;
    private reintentarMaestrosDesde = 0;
    private readonly ESPERA_REINTENTO_MAESTROS = 30 * 1000;
    
    // Observable para controlar la limpieza de recursos
    private destroy$ = new BehaviorSubject<boolean>(false);

    constructor(
        private maestroService: MaestroService,
        private cacheService: CacheService
    ) {
        this.initializeCart();
        // No cargar automáticamente en constructor - será manejado desde AuthService
    }

    /**
     * Inicialización de maestros - llamado desde AuthService después del login
     */
    public initializeMaestros(): void {
        const user = localStorage.getItem('user');
        if (user) {
            this.warmupCriticalData();
            this.loadMaestrosInBackground();
            this.setupAutoReload();
        }
    }

    /**
     * Pre-carga datos críticos para el mercado colombiano
     */
    private warmupCriticalData(): void {
        console.log('🔥 Iniciando cache warming para datos críticos...');
        
        // Pre-cargar formas de pago (crítico para Colombia)
        this.maestroService.consultarFormaPago().pipe(
            takeUntil(this.destroy$),
            catchError(error => {
                console.warn('⚠️ Error pre-cargando formas de pago:', error);
                return of([]);
            })
        ).subscribe(formasPago => {
            if (Array.isArray(formasPago) && formasPago.length > 0) {
                this.formasPago = formasPago;
                console.log('✅ Formas de pago pre-cargadas:', formasPago.length);
            }
        });

        // Pre-cargar géneros y ocasiones (críticos para personalización)
        const criticalWarmup$ = forkJoin({
            generos: this.maestroService.consultarGenero().pipe(catchError(() => of([]))),
            ocasiones: this.maestroService.consultarOcasion().pipe(catchError(() => of([])))
        });

        criticalWarmup$.pipe(
            takeUntil(this.destroy$)
        ).subscribe({
            next: (results) => {
                if (Array.isArray(results.generos)) {
                    this.generos = results.generos;
                }
                if (Array.isArray(results.ocasiones)) {
                    this.ocasiones = results.ocasiones;
                }
                console.log('✅ Datos críticos pre-cargados - Géneros:', this.generos.length, 'Ocasiones:', this.ocasiones.length);
            },
            error: (error) => {
                console.warn('⚠️ Error en cache warming crítico:', error);
            }
        });
    }

    /**
     * Carga maestros en segundo plano sin bloquear UI
     */
    private loadMaestrosInBackground(): void {
        // Usar timer para ejecutar en el siguiente tick, evitando bloqueo
        timer(100).pipe(
            switchMap(() => this.getAllMaestros()),
            takeUntil(this.destroy$)
        ).subscribe({
            next: () => {
                console.log('Maestros cargados exitosamente en segundo plano');
            },
            error: (error) => {
                console.error('Error cargando maestros en segundo plano:', error);
            }
        });
    }

    /**
     * Configura la recarga automática cada 5 minutos
     */
    private setupAutoReload(): void {
        timer(this.AUTO_RELOAD_INTERVAL, this.AUTO_RELOAD_INTERVAL).pipe(
            switchMap(() => {
                console.log('Recarga automática de maestros...');
                return this.forceReloadMaestros();
            }),
            takeUntil(this.destroy$)
        ).subscribe({
            next: () => {
                console.log('Recarga automática completada');
            },
            error: (error) => {
                console.warn('Error en recarga automática:', error);
            }
        });
    }

    private initializeCart(): void {
        const carritoStr = localStorage.getItem('carrito');
        if (carritoStr) {
            try {
                const carrito = JSON.parse(carritoStr);
                this.productInCart.next(Array.isArray(carrito) ? carrito : []);
            } catch (e) {
                this.productInCart.next([]);
                localStorage.removeItem('carrito');
            }
        }
    }

    addToCart(ProductoCompra: any): void {
        const currentCart = this.productInCart.value;
        const updatedCart = [...currentCart, ProductoCompra];
        localStorage.setItem('carrito', JSON.stringify(updatedCart));
        this.productInCart.next(updatedCart);
    }

    getAllMaestros(): Observable<MaestrosData> {
        this.updateState({ loading: true, error: false });
        
        const empresaStr = localStorage.getItem("currentCompany");
        this.empresaActual = empresaStr ? JSON.parse(empresaStr) : {};
        const cacheKey = `${this.CACHE_KEY}_${this.empresaActual?.nomComercial}`;

        const fetchFreshData = (): Observable<MaestrosData> => {
            const fallidos: string[] = [];
            return forkJoin({
                formaEntrega: this.maestroService.getFormaEntrega().pipe(
                    catchError(error => {
                        console.warn('Error cargando formaEntrega:', error);
                        fallidos.push('formaEntrega');
                        return of([]);
                    })
                ),
                tiempoEntrega: this.maestroService.getTiempoEntrega().pipe(
                    catchError(error => {
                        console.warn('Error cargando tiempoEntrega:', error);
                        fallidos.push('tiempoEntrega');
                        return of([]);
                    })
                ),
                tipoEntrega: this.maestroService.getTipoEntrega().pipe(
                    catchError(error => {
                        console.warn('Error cargando tipoEntrega:', error);
                        fallidos.push('tipoEntrega');
                        return of([]);
                    })
                ),
                ocasiones: this.maestroService.consultarOcasion().pipe(
                    catchError(error => {
                        console.warn('Error cargando ocasiones:', error);
                        fallidos.push('ocasiones');
                        return of([]);
                    })
                ),
                generos: this.maestroService.consultarGenero().pipe(
                    catchError(error => {
                        console.warn('Error cargando generos:', error);
                        fallidos.push('generos');
                        return of([]);
                    })
                ),
                formasPago: this.maestroService.consultarFormaPago().pipe(
                    catchError(error => {
                        console.warn('Error cargando formasPago:', error);
                        fallidos.push('formasPago');
                        return of([]);
                    })
                ),
                categorias: this.maestroService.getCategorias().pipe(
                    catchError(error => {
                        console.warn('Error cargando categorias:', error);
                        fallidos.push('categorias');
                        return of([]);
                    })
                ),
                adiciones: this.maestroService.getAdiciones().pipe(
                    catchError(error => {
                        console.warn('Error cargando adiciones:', error);
                        fallidos.push('adiciones');
                        return of([]);
                    })
                ),
                combos: this.maestroService.getCombos().pipe(
                    catchError(error => {
                        console.warn('Error cargando combos:', error);
                        fallidos.push('combos');
                        return of([]);
                    })
                )
        }).pipe(
            map((results: RawMaestrosData): MaestrosData => {
                const processedResults: MaestrosData = {
                    formaEntrega: Array.isArray(results.formaEntrega) ? results.formaEntrega : [],
                    tiempoEntrega: Array.isArray(results.tiempoEntrega) ? results.tiempoEntrega : [],
                    tipoEntrega: Array.isArray(results.tipoEntrega) ? results.tipoEntrega : [],
                    ocasiones: Array.isArray(results.ocasiones) ? results.ocasiones : [],
                    generos: Array.isArray(results.generos) ? results.generos : [],
                    formasPago: Array.isArray(results.formasPago) ? results.formasPago : [],
                    adiciones: Array.isArray(results.adiciones) ? results.adiciones : [],
                    combos: Array.isArray(results.combos) ? results.combos : [],
                    categorias: [],
                    cargaIncompleta: fallidos.length > 0
                };

                try {
                    const categoriasData = results.categorias;
                    if (Array.isArray(categoriasData) && categoriasData.length > 0) {
                        const categoriasRaw = categoriasData[0]?.categoria;
                        if (categoriasRaw) {
                            processedResults.categorias = parse(categoriasRaw).map(p => this.mapCategoria(p));
                        }
                    }
                } catch (e) {
                    console.error('Error procesando categorías:', e);
                        processedResults.categorias = [];
                }

                return processedResults;
            }),
                retry(this.RETRY_ATTEMPTS),
                shareReplay(1)
        );
        };

        return this.cacheService.get(
            cacheKey,
            fetchFreshData,
            this.CACHE_EXPIRY
        ).pipe(
            map((results: MaestrosData) => {
                // Ticket 1742: si alguna lista falló, se saca de la caché y se vuelve a
                // pedir la próxima vez que una pantalla la necesite (pasada una espera corta).
                this.maestrosCompletos = !results.cargaIncompleta;
                if (results.cargaIncompleta) {
                    this.reintentarMaestrosDesde = Date.now() + this.ESPERA_REINTENTO_MAESTROS;
                    this.cacheService.clearCacheEntry(cacheKey);
                }

                // Actualizar las propiedades del servicio
                this.formaEntrega = results.formaEntrega || [];
                this.tiempoEntrega = results.tiempoEntrega || [];
                this.tipoEntrega = results.tipoEntrega || [];
                this.ocasiones = results.ocasiones || [];
                this.generos = results.generos || [];
                this.formasPago = results.formasPago || [];
                this.categorias = results.categorias || [];
                this.adiciones = results.adiciones || [];
                this.combos = results.combos || [];

                const maestrosData = {
                    empresaActual: this.empresaActual,
                    formaEntrega: this.formaEntrega,
                    tiempoEntrega: this.tiempoEntrega,
                    tipoEntrega: this.tipoEntrega,
                    ocasiones: this.ocasiones,
                    generos: this.generos,
                    formasPago: this.formasPago,
                    categorias: this.categorias,
                    adiciones: this.adiciones,
                    combos: this.combos
                };

                // Emitir los datos actualizados
                this.maestrosPedidos.next(maestrosData);
                this.updateState({ 
                    loading: false, 
                    loaded: true, 
                    error: false, 
                    lastUpdate: new Date(),
                    data: results 
                });

                return results;
            }),
            catchError(error => {
                console.error('Error al obtener maestros:', error);
                this.updateState({ loading: false, error: true });
                
                // Intentar usar datos del estado si están disponibles
                const currentState = this.maestrosState.value;
                if (currentState.data) {
                    console.warn('Usando datos del caché local debido a error');
                    return of(currentState.data);
                }
                
                // Mostrar error solo si no hay datos disponibles
                this.showErrorNotification();
                // NO devolver EMPTY: completa sin emitir y cuelga a los suscriptores
                // que esperan next/error (p.ej. waitUntilLoaded → vista previa de PDF).
                // Degradamos con datos parciales (arrays vacíos) para que el flujo continúe.
                return of(this.buildMaestrosData());
            })
        );
    }

    private updateState(update: Partial<MaestrosState>): void {
        const currentState = this.maestrosState.value;
        this.maestrosState.next({ ...currentState, ...update });
    }

    private showErrorNotification(): void {
                Swal.fire({
            title: 'Error de Conexión',
            text: 'No se pudieron cargar los datos maestros. Se reintentará automáticamente.',
            icon: 'warning',
            confirmButtonText: 'Aceptar',
            timer: 3000,
            timerProgressBar: true
        });
    }

    convertFechaEntregaString(fechaEntrega: { day: number, month: number, year: number }) {
        if (!fechaEntrega) {
            return '';
        }
        return `${fechaEntrega.day}/${fechaEntrega.month}/${fechaEntrega.year}`;
    }

    /**
     * Versión mejorada de getAllMaestro$ con mejor lógica de validación
     */
    getAllMaestro$(): Observable<any> {
        // Verificar si los datos están completos y válidos
        if (this.areMaestrosDataComplete()) {
            const maestrosData = this.buildMaestrosData();
            this.maestrosPedidos.next(maestrosData);
            return this.maestrosPedidos.asObservable();
        }

        // Si no están completos, cargar datos
        return this.getAllMaestros().pipe(
            map(() => this.buildMaestrosData()),
            catchError(error => {
                console.error('Error en getAllMaestro$:', error);
                // Devolver datos parciales si están disponibles
                const maestrosData = this.buildMaestrosData();
                this.maestrosPedidos.next(maestrosData);
                return this.maestrosPedidos.asObservable();
            })
        );
    }

    /**
     * Verifica si los datos maestros están completos
     */
    private areMaestrosDataComplete(): boolean {
        // Ticket 1742: una carga con fallas no cuenta como completa; pasada la espera se reintenta.
        if (!this.maestrosCompletos && Date.now() >= this.reintentarMaestrosDesde) {
            return false;
        }

        const requiredArrays = [
            this.formaEntrega,
            this.tiempoEntrega,
            this.tipoEntrega,
            this.ocasiones,
            this.generos,
            this.formasPago,
            this.categorias,
            this.adiciones,
            this.combos
        ];

        // Verificar que todos los arrays estén definidos (pueden ser vacíos, pero no undefined)
        if (!requiredArrays.every(arr => Array.isArray(arr)) || !this.empresaActual) {
            return false;
        }

        // Los datos en memoria (campos de instancia del singleton) pueden pertenecer a una
        // empresa distinta a la logueada actualmente si hubo un cambio de sesión sin recargar
        // la pestaña (login/logout es solo un cambio de ruta, no recarga el navegador).
        // Sin esta verificación, la primera empresa cargada en la pestaña queda "pegada" y
        // se sirve a cualquier empresa que inicie sesión después (fuga de datos cross-tenant).
        const currentCompanyStr = localStorage.getItem('currentCompany');
        const currentCompany = currentCompanyStr ? JSON.parse(currentCompanyStr) : null;
        if (!currentCompany?.nomComercial || currentCompany.nomComercial !== this.empresaActual?.nomComercial) {
            return false;
        }

        return true;
    }

    /**
     * Construye el objeto de datos maestros
     */
    public buildMaestrosData(): any {
        return {
            empresaActual: this.empresaActual,
            formaEntrega: this.formaEntrega || [],
            tiempoEntrega: this.tiempoEntrega || [],
            tipoEntrega: this.tipoEntrega || [],
            ocasiones: this.ocasiones || [],
            generos: this.generos || [],
            formasPago: this.formasPago || [],
            categorias: this.categorias || [],
            adiciones: this.adiciones || [],
            combos: this.combos || []
        };
    }

    /**
     * Obtiene el estado actual de los maestros
     */
    getMaestrosState(): Observable<MaestrosState> {
        return this.maestrosState.asObservable();
    }

    /**
     * Espera hasta que los maestros estén completamente cargados
     * @param timeoutMs Timeout en milisegundos (default: 10 segundos)
     * @returns Observable que emite true cuando los maestros están listos
     */
    waitUntilLoaded(timeoutMs: number = 10000): Observable<boolean> {
        return new Observable<boolean>(observer => {
            const currentState = this.maestrosState.value;
            
            // Si ya están cargados, emitir inmediatamente
            if (currentState.loaded && !currentState.error && this.areMaestrosDataComplete()) {
                observer.next(true);
                observer.complete();
                return;
            }

            // Si hay error y no hay datos, intentar recargar
            if (currentState.error && !currentState.data) {
                console.log('Maestros en error, intentando recargar...');
                // Cinturón de seguridad: la recarga puede completar SIN emitir
                // (EMPTY heredado / degradación). Resolvemos tanto en `next` como en
                // `complete`, y añadimos `timeout` para que esta rama nunca cuelgue
                // indefinidamente (antes no tenía timeout, a diferencia de la rama C).
                let settled = false;
                const resolve = () => {
                    if (settled) return;
                    settled = true;
                    observer.next(true);
                    observer.complete();
                };
                this.forceReloadMaestros()
                    .pipe(timeout(timeoutMs))
                    .subscribe({
                        next: () => resolve(),
                        complete: () => resolve(),
                        error: (err) => {
                            if (settled) return;
                            settled = true;
                            console.error('Error recargando maestros:', err);
                            observer.error(new Error('No se pudieron cargar los datos maestros'));
                        }
                    });
                return;
            }

            // Esperar hasta que se carguen
            const subscription = this.maestrosState.pipe(
                filter(state => state.loaded && !state.error),
                map(() => this.areMaestrosDataComplete()),
                filter(complete => complete),
                timeout(timeoutMs),
                take(1)
            ).subscribe({
                next: () => {
                    observer.next(true);
                    observer.complete();
                },
                error: (err) => {
                    if (err.name === 'TimeoutError') {
                        console.error('Timeout esperando maestros');
                        observer.error(new Error('Timeout esperando datos maestros'));
                    } else {
                        console.error('Error esperando maestros:', err);
                        observer.error(err);
                    }
                }
            });

            // Cleanup en caso de unsubscribe
            return () => subscription.unsubscribe();
        });
    }

    /**
     * Verifica si los maestros están listos de forma síncrona
     * @returns true si los maestros están cargados y completos
     */
    isMaestrosReady(): boolean {
        const state = this.maestrosState.value;
        return state.loaded && !state.error && this.areMaestrosDataComplete();
    }

    //setear productos en el carrito
    setProductInCart() {
        let products = JSON.parse(localStorage.getItem("carrito") || "[]");
        this.productInCart.next(products);
    }
    //remover producto
    removeProduct(producto: any) {
        let products = JSON.parse(localStorage.getItem("carrito") || "[]");
        const index = products.findIndex((p: any) => p.producto.crearProducto.cd === producto.producto.crearProducto.cd);
        if (index !== -1) {
            products.splice(index, 1);
            localStorage.setItem("carrito", JSON.stringify(products));
        }
        this.productInCart.next(products);
    }

    //limpiar carrito
    clearCart() {
        localStorage.removeItem("carrito");
        this.productInCart.next([]);
    }

    private mapCategoria(p: any): any {
        return {
            label: p.data?.nombre,
            data: p.data,
            children: p.children ? p.children.map(sub => this.mapCategoria(sub)) : null
        };
    }

    //calcular valores del pedido
    pedido: Pedido;

    /** Promoción de catálogo vigente (con IVA, entera): gana a volumen; manual y lista del cliente la anulan (D-219). */
    private promoConIvaVigente(producto: any): number {
        const promo = Number(producto?.precioPromocional);
        const base = Number(producto?.precio?.precioUnitarioConIva);
        return promo > 0 && base > 0 && promo < base ? promo : 0;
    }

    /**
     * Calcula el precio unitario sin IVA considerando escalas de volumen
     */
    private calcularPrecioUnitarioSinIVA(itemCarrito: any): number {
        itemCarrito = lineaConPrecioPactado(this.pedido, itemCarrito); // precio corregido del pedido
        const producto = itemCarrito.producto;
        const cantidad = itemCarrito.cantidad;

        if (!producto?.precio) {
            return 0;
        }

        // PRIORIDAD 0: Si tiene precio manual override Y el producto permite precio manual
        // _precioManualOverride es el precio BASE (sin IVA), se retorna directamente
        if (itemCarrito._precioManualOverride !== undefined && itemCarrito._precioManualOverride !== null
            && producto?.procesoComercial?.permitePrecioManual === true) {
            return Number(itemCarrito._precioManualOverride) || 0;
        }

        // 🔒 Si el producto tiene precio por categoría de cliente, usar precio fijo SIN escalar por volumen
        if (producto._precioAplicadoPorCategoria) {
            return Number(producto.precio.precioUnitarioSinIva) || 0;
        }
        const promoVigente = this.promoConIvaVigente(producto);
        if (promoVigente) {
            return promoVigente / (1 + (parseFloat(producto.precio.precioUnitarioIva) || 0) / 100);
        }

        const preciosVolumen = escalasVivas(producto.precio) || [];

        // Si no hay precios por volumen, usar precio base
        if (preciosVolumen.length === 0) {
            return Number(producto.precio.precioUnitarioSinIva) || 0;
        }

        // ✅ CORREGIDO: Filtrar solo rangos con límites válidos definidos
        const rangosValidos = preciosVolumen.filter((x: any) => {
            const tieneMinimo = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
            const tieneMaximo = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
            return tieneMinimo && tieneMaximo;
        });

        // Buscar el precio por volumen que aplique para esta cantidad
        const precioVolumen = rangosValidos.find((x: any) => {
            const min = Number(x.numeroUnidadesInicial) || 0;
            const max = Number(x.numeroUnidadesLimite) || Infinity;
            return cantidad >= min && cantidad <= max;
        });

        // Si se encuentra un precio por volumen, usarlo; sino usar precio base
        if (precioVolumen) {
            return Number(precioVolumen.valorUnitarioPorVolumenSinIVA) || 0;
        } else {
            return Number(producto.precio.precioUnitarioSinIva) || 0;
        }
    }

    /**
     * Calcula el precio unitario con IVA considerando escalas de volumen
     */
    private calcularPrecioUnitarioConIVA(itemCarrito: any): number {
        itemCarrito = lineaConPrecioPactado(this.pedido, itemCarrito); // precio corregido del pedido
        const producto = itemCarrito.producto;
        const cantidad = itemCarrito.cantidad;

        if (!producto?.precio) {
            return 0;
        }

        // PRIORIDAD 0: Si tiene precio manual override Y el producto permite precio manual
        // _precioManualOverride es el precio BASE (sin IVA), se calcula el precio con IVA sumando el porcentaje
        if (itemCarrito._precioManualOverride !== undefined && itemCarrito._precioManualOverride !== null
            && producto?.procesoComercial?.permitePrecioManual === true) {
            const precioBase = Number(itemCarrito._precioManualOverride) || 0;
            const porcentajeIva = (itemCarrito._ivaManualOverride !== undefined && itemCarrito._ivaManualOverride !== null)
                ? Number(itemCarrito._ivaManualOverride)
                : Number(producto?.precio?.precioUnitarioIva) || 0;
            return precioBase * (1 + porcentajeIva / 100);
        }

        // 🔒 Si el producto tiene precio por categoría de cliente, usar precio fijo SIN escalar por volumen
        if (producto._precioAplicadoPorCategoria) {
            return Number(producto.precio.precioUnitarioConIva) || 0;
        }
        const promoVigente = this.promoConIvaVigente(producto);
        if (promoVigente) return promoVigente;

        const preciosVolumen = escalasVivas(producto.precio) || [];

        // Si no hay precios por volumen, usar precio base
        if (preciosVolumen.length === 0) {
            return Number(producto.precio.precioUnitarioConIva) || 0;
        }

        // ✅ CORREGIDO: Filtrar solo rangos con límites válidos definidos
        const rangosValidos = preciosVolumen.filter((x: any) => {
            const tieneMinimo = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
            const tieneMaximo = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
            return tieneMinimo && tieneMaximo;
        });

        // Buscar el precio por volumen que aplique para esta cantidad
        const precioVolumen = rangosValidos.find((x: any) => {
            const min = Number(x.numeroUnidadesInicial) || 0;
            const max = Number(x.numeroUnidadesLimite) || Infinity;
            return cantidad >= min && cantidad <= max;
        });

        // Si se encuentra un precio por volumen, usarlo; sino usar precio base
        if (precioVolumen) {
            return Number(precioVolumen.valorUnitarioPorVolumenConIVA) || 0;
        } else {
            return Number(producto.precio.precioUnitarioConIva) || 0;
        }
    }

    getSubtotal(): number {
        let totalPrecioSinIVADef = 0;
        if (this.pedido && this.pedido.carrito) {

            this.pedido.carrito.forEach((itemCarrito: any) => {
                // Calcular precio base del producto con escalas de volumen
                const precioUnitarioSinIVA = this.calcularPrecioUnitarioSinIVA(itemCarrito);
                let totalPrecioSinIVA = precioUnitarioSinIVA * itemCarrito.cantidad;

                // Sumar precios de adiciones
                if (itemCarrito.configuracion && itemCarrito.configuracion.adiciones) {
                    itemCarrito.configuracion.adiciones.forEach(adicion => {
                        totalPrecioSinIVA += (adicion['cantidad'] * adicion['referencia']['precioUnitario']) * itemCarrito.cantidad;
                    });
                }

                // Sumar precios de preferencias
                if (itemCarrito.configuracion && itemCarrito.configuracion.preferencias) {
                    itemCarrito.configuracion.preferencias.forEach(preferencia => {
                        totalPrecioSinIVA += (Number(preferencia['valorUnitarioSinIva']) || 0) * itemCarrito.cantidad;
                    });
                }
                
                totalPrecioSinIVADef += totalPrecioSinIVA;
            });

        }
        
        // ✅ SOLUCIÓN: NO incluir el envío aquí para evitar duplicación
        // El envío se sumará manualmente en actualizarValoresPedido()
        console.log('💰 SUBTOTAL - Solo productos (sin envío):', {
            subtotalProductos: totalPrecioSinIVADef,
            totalEnvio: this.pedido?.totalEnvio || 0
        });
        
        return totalPrecioSinIVADef;
    }
    
    /**
     * Precio de UNA línea del pedido, CON IVA, neto del descuento por línea y con adiciones y
     * preferencias, sin envío. Es la misma base que el carrito de la venta asistida le manda al
     * backend al aplicar un código (carrito.component.ts: checkPriceScale + adiciones + preferencias,
     * por la cantidad), y sobre la que el backend arma el monto del código, el monto mínimo y el
     * historial de redenciones (ticket 1161).
     * Jerarquía del precio, igual que checkPriceScaleBruto: precio manual → IVA manual → promoción
     * de catálogo (si no tiene precio por categoría) → categoría / volumen / base.
     */
    precioLineaConIvaNeto(itemCarrito: any): number {
        itemCarrito = lineaConPrecioPactado(this.pedido, itemCarrito); // precio corregido del pedido
        const producto = itemCarrito?.producto;
        if (!producto?.precio) return 0;

        const cantidad = Number(itemCarrito?.cantidad) || 0;
        const tienePrecioManual = itemCarrito._precioManualOverride !== undefined && itemCarrito._precioManualOverride !== null
            && producto?.procesoComercial?.permitePrecioManual === true;
        const tieneIvaManual = itemCarrito._ivaManualOverride !== undefined && itemCarrito._ivaManualOverride !== null;
        const promo = producto?.precioPromocional;
        const base = producto?.precio?.precioUnitarioConIva;
        const enPromocion = typeof promo === "number" && typeof base === "number" && promo < base;

        let unitario: number;
        if (tienePrecioManual) {
            unitario = this.calcularPrecioUnitarioConIVA(itemCarrito);
        } else if (tieneIvaManual) {
            unitario = this.calcularPrecioUnitarioSinIVA(itemCarrito) * (1 + Number(itemCarrito._ivaManualOverride) / 100);
        } else if (!producto._precioAplicadoPorCategoria && enPromocion) {
            unitario = Number(promo) || 0;
        } else {
            unitario = this.calcularPrecioUnitarioConIVA(itemCarrito);
        }

        const descuentoLinea = Math.min(100, Math.max(0, Number(itemCarrito?.descuentoLinea) || 0));
        let extras = 0;
        itemCarrito?.configuracion?.adiciones?.forEach((adicion: any) => {
            extras += (adicion?.referencia?.precioTotal || 0) * (adicion?.cantidad || 0);
        });
        itemCarrito?.configuracion?.preferencias?.forEach((preferencia: any) => {
            extras += preferencia?.precioTotalConIva || 0;
        });

        const total = (unitario * (1 - descuentoLinea / 100) + extras) * cantidad;
        return isNaN(total) ? 0 : total;
    }

    /**
     * 🔄 NUEVO: Obtener subtotal solo de productos (sin envío)
     * Útil para casos donde se necesita el subtotal base
     */
    getSubtotalSinEnvio(): number {
        let totalPrecioSinIVADef = 0;
        if (this.pedido && this.pedido.carrito) {

            this.pedido.carrito.forEach((itemCarrito: any) => {
                // Calcular precio base del producto con escalas de volumen
                const precioUnitarioSinIVA = this.calcularPrecioUnitarioSinIVA(itemCarrito);
                let totalPrecioSinIVA = precioUnitarioSinIVA * itemCarrito.cantidad;

                // Sumar precios de adiciones
                if (itemCarrito.configuracion && itemCarrito.configuracion.adiciones) {
                    itemCarrito.configuracion.adiciones.forEach(adicion => {
                        totalPrecioSinIVA += (adicion['cantidad'] * adicion['referencia']['precioUnitario']) * itemCarrito.cantidad;
                    });
                }

                // Sumar precios de preferencias
                if (itemCarrito.configuracion && itemCarrito.configuracion.preferencias) {
                    itemCarrito.configuracion.preferencias.forEach(preferencia => {
                        totalPrecioSinIVA += (Number(preferencia['valorUnitarioSinIva']) || 0) * itemCarrito.cantidad;
                    });
                }
                
                totalPrecioSinIVADef += totalPrecioSinIVA;
            });

        }
        
        return totalPrecioSinIVADef;
    }

    /**
     * Igual que getSubtotalSinEnvio() pero NETO del descuento por linea
     * (item.descuentoLinea, 0-100). Espejo de carrito.component.ts::checkPriceScale
     * y checkout.component.ts::checkPriceScaleProd: el descuento se aplica al final,
     * sobre el precio ya resuelto por la jerarquia (manual/categoria/volumen/base),
     * incluyendo adiciones y preferencias de la linea.
     */
    getSubtotalSinEnvioNeto(): number {
        let total = 0;
        if (this.pedido && this.pedido.carrito) {
            this.pedido.carrito.forEach((itemCarrito: any) => {
                const precioUnitarioSinIVA = this.calcularPrecioUnitarioSinIVA(itemCarrito);
                let totalPrecioSinIVA = precioUnitarioSinIVA * itemCarrito.cantidad;

                if (itemCarrito.configuracion && itemCarrito.configuracion.adiciones) {
                    itemCarrito.configuracion.adiciones.forEach(adicion => {
                        totalPrecioSinIVA += (adicion['cantidad'] * adicion['referencia']['precioUnitario']) * itemCarrito.cantidad;
                    });
                }

                if (itemCarrito.configuracion && itemCarrito.configuracion.preferencias) {
                    itemCarrito.configuracion.preferencias.forEach(preferencia => {
                        totalPrecioSinIVA += (Number(preferencia['valorUnitarioSinIva']) || 0) * itemCarrito.cantidad;
                    });
                }

                const descLineaFrac = Math.min(100, Math.max(0, Number(itemCarrito?.descuentoLinea) || 0)) / 100;
                total += totalPrecioSinIVA * (1 - descLineaFrac);
            });
        }
        return total;
    }
    /**
     * Calcula el IVA unitario considerando escalas de volumen
     */
    private calcularIVAUnitario(itemCarrito: any): number {
        itemCarrito = lineaConPrecioPactado(this.pedido, itemCarrito); // precio corregido del pedido
        const producto = itemCarrito.producto;
        const cantidad = itemCarrito.cantidad;

        if (!producto?.precio) {
            return 0;
        }

        // D-202 (spec 010): _ivaManualOverride gana SIEMPRE que esté presente, sin
        // importar si la línea también tiene override de precio ni qué rama de precio
        // (categoría/volumen/base) aplique — mismo criterio que el motor canónico
        // (`resolverPrecioLinea`). Antes esta función NUNCA leía este campo, así que
        // un producto de catálogo con SOLO el IVA cambiado (sin tocar el precio)
        // perdía el override en silencio — causa raíz de DAD-012131 (D-199/D-200/D-201).
        // IMPORTANTE: esta función retorna un MONTO (no el %) — hay que multiplicar
        // el % override por el precio sin IVA resuelto (`calcularPrecioUnitarioSinIVA`),
        // NO devolver `_ivaManualOverride` directo (es el porcentaje, ej. 19).
        if (itemCarrito._ivaManualOverride !== undefined && itemCarrito._ivaManualOverride !== null) {
            const sinIva = this.calcularPrecioUnitarioSinIVA(itemCarrito);
            const tarifaOverride = Number(itemCarrito._ivaManualOverride) || 0;
            return sinIva * (tarifaOverride / 100);
        }

        // 🔒 Si el producto tiene precio por categoría de cliente, usar IVA fijo SIN escalar por volumen
        if (producto._precioAplicadoPorCategoria) {
            return Number(producto.precio.valorIva) || 0;
        }
        const promoVigente = this.promoConIvaVigente(producto);
        if (promoVigente) {
            return promoVigente - promoVigente / (1 + (parseFloat(producto.precio.precioUnitarioIva) || 0) / 100);
        }

        const preciosVolumen = escalasVivas(producto.precio) || [];

        // Si no hay precios por volumen, usar IVA base
        if (preciosVolumen.length === 0) {
            return Number(producto.precio.valorIva) || 0;
        }

        // ✅ CORREGIDO: Filtrar solo rangos con límites válidos definidos
        const rangosValidos = preciosVolumen.filter((x: any) => {
            const tieneMinimo = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
            const tieneMaximo = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
            return tieneMinimo && tieneMaximo;
        });

        // Buscar el precio por volumen que aplique para esta cantidad
        const precioVolumen = rangosValidos.find((x: any) => {
            const min = Number(x.numeroUnidadesInicial) || 0;
            const max = Number(x.numeroUnidadesLimite) || Infinity;
            return cantidad >= min && cantidad <= max;
        });

        // Si se encuentra un precio por volumen, usar su IVA; sino usar IVA base
        if (precioVolumen) {
            return Number(precioVolumen.valorUnitarioPorVolumenIva) || 0;
        } else {
            return Number(producto.precio.valorIva) || 0;
        }
    }

    /** spec 010 — flag del cálculo unificado (mismo criterio que PaymentService; sin acoplar a él para evitar ciclo de DI). */
    private ivaCalcUnificadoEnabled(): boolean {
        try {
            const ls = localStorage.getItem("IVA_CALC_UNIFICADO");
            if (ls === "true") return true;
            if (ls === "false") return false;
        } catch { }
        return (environment as any).ivaCalcUnificado === true;
    }

    checkIVAPrice() {
        // spec 010 (T-13): delega al punto único de cálculo. Flag ON → núcleo canónico
        // (volumen + override + descuento + IVA envío D-058). Evita el ciclo de DI con PaymentService.
        if (this.ivaCalcUnificadoEnabled()) {
            return calcularTotalesCanonico(pedidoConPrecioPactado(this.pedido) as any).totalImpuesto;
        }
        let totalPrecioIVA = 0;

        this.pedido.carrito?.forEach((itemCarrito: any) => {
            // Calcular IVA base del producto con escalas de volumen
            const ivaUnitario = this.calcularIVAUnitario(itemCarrito);
            totalPrecioIVA += ivaUnitario * itemCarrito.cantidad;

            // Sumar precios de adiciones
            if (itemCarrito.configuracion && itemCarrito.configuracion.adiciones) {
                itemCarrito.configuracion.adiciones.forEach(adicion => {
                    totalPrecioIVA += (adicion['cantidad'] * adicion['referencia']['precioIva']) * itemCarrito.cantidad;
                });
            }

            // Sumar precios de preferencias
            if (itemCarrito.configuracion && itemCarrito.configuracion.preferencias) {
                itemCarrito.configuracion.preferencias.forEach(preferencia => {
                    totalPrecioIVA += (Number(preferencia['valorIva']) || 0) * itemCarrito.cantidad;
                });
            }
        });

        return totalPrecioIVA;
    }

    getTotalToPay(shipinCost: number): number {
        // ✅ SOLUCIÓN: El subtotal ya incluye el envío desde actualizarValoresPedido()
        // shipinCost se mantiene por compatibilidad pero ya no se suma
        const subtotalConEnvio = this.pedido?.totalPedidoSinDescuento || this.getSubtotal();
        const totalConDescuento = subtotalConEnvio - this.getDiscount();
        
        console.log('💰 TOTAL TO PAY - Cálculo final:', {
            subtotalConEnvio,
            descuento: this.getDiscount(),
            totalConDescuento,
            shipinCost // Solo para debug, ya no se suma
        });
        
        return totalConDescuento;
    }

    /**
     * Spec 011 v2: una zona de cobro es un PAQUETE (un registro con sus municipios)
     * y el vendedor la elige por nombre. PERO el nombre solo no alcanza mientras
     * haya datos sin migrar: en el modelo viejo había un doc por municipio y varios
     * compartían nombre con precios distintos (ALMARA: 9 "Entrega Especial" entre
     * $33.600 y $67.200). Buscar solo por nombre devolvía el primero que apareciera
     * y cobraba el envío de otro municipio. Por eso: primero nombre + ciudad del
     * pedido; si ninguna zona con ese nombre cubre la ciudad, nombre solo.
     */
    private encontrarZona(allBillingZone: any[], zonaNombre: any, ciudad?: any): any {
        if (!allBillingZone || !Array.isArray(allBillingZone) || !zonaNombre) {
            return null;
        }
        const target = zonaNombre.toString().toLowerCase().trim();
        const porNombre = allBillingZone.filter(
            (item) => (item?.nombreZonaCobro?.toString().toLowerCase().trim()) === target
        );
        if (porNombre.length === 0) { return null; }
        if (porNombre.length === 1 || !ciudad) { return porNombre[0]; }
        return porNombre.find((item) => zonaCubreCiudad(item, ciudad)) || porNombre[0];
    }

    getShippingCost(allBillingZone): number {
        // Si es "Recoge en Tienda", el envío es 0
        if (this.pedido?.formaEntrega?.toLowerCase()?.includes('recoge')) {
            return 0;
        }

        // Si el pedido tiene totalEnvio en 0 explícitamente (para recoge), respetar eso
        if (this.pedido?.totalEnvio === 0 && this.pedido?.envio?.valorZonaCobro === 0) {
            return 0;
        }

        // Si el pedido ya tiene valorZonaCobro, usarlo directamente como prioridad
        if (this.pedido?.envio?.valorZonaCobro && this.pedido.envio.valorZonaCobro > 0) {
            return this.pedido.envio.valorZonaCobro;
        }

        // Buscar la zona por nombre en allBillingZone (modelo paquete).
        const zona = this.encontrarZona(allBillingZone, this.pedido?.envio?.zonaCobro, this.pedido?.envio?.ciudad);
        return zona ? (zona.valorZonaCobro || 0) : 0;
    }
    getShippingTaxCost(allBillingZone): number {
        // Si es "Recoge en Tienda", no hay impuesto de envío
        if (this.pedido?.formaEntrega?.toLowerCase()?.includes('recoge')) {
            return 0;
        }
        const zona = this.encontrarZona(allBillingZone, this.pedido?.envio?.zonaCobro, this.pedido?.envio?.ciudad);
        return zona ? (zona.impuesto || 0) : 0;
    }
    getShippingTaxCostInvoice(allBillingZone, pedido): number {
        const zona = this.encontrarZona(allBillingZone, pedido?.envio?.zonaCobro, pedido?.envio?.ciudad);
        return zona ? (zona.impuesto || 0) : 0;
    }
    getShippingTaxValue(allBillingZone): string {
        const zona = this.encontrarZona(allBillingZone, this.pedido?.envio?.zonaCobro, this.pedido?.envio?.ciudad);
        return zona ? zona.impuestoZonaCobro : "";
    }

    getShippingTaxValueInvoice(allBillingZone, pedido): string {
        const zona = this.encontrarZona(allBillingZone, pedido?.envio?.zonaCobro, pedido?.envio?.ciudad);
        return zona ? zona.impuestoZonaCobro : "";
    }

    getDiscount(): number {
        // D-141: el descuento por línea (item.descuentoLinea) es parte del descuento
        // TOTAL del pedido, igual que en el backend (orderCalculationService::
        // calculateOrderTotals calcula totalDescuento = bruto − neto, componiendo
        // línea y global). Antes solo se contaba el global: el checkout mostraba la
        // línea con el precio ya rebajado pero "TOTAL A PAGAR" cobraba el bruto.
        // Composición multiplicativa, misma que el motor canónico:
        //   factor = (1 − descLinea/100) × (1 − porceDescuento/100)
        const bruto = this.getSubtotalSinEnvio();
        const neto = this.getSubtotalSinEnvioNeto();
        const descuentoLineas = Math.max(0, bruto - neto);

        if (this.pedido && this.pedido.porceDescuento) {
            // 🔄 NUEVO: Los descuentos se aplican solo a productos, no al envío.
            // El % global va sobre la base YA neta de descuento por línea.
            const descuentoGlobal = neto * ((this.pedido.porceDescuento) / 100);
            const descuento = descuentoLineas + descuentoGlobal;

            console.log('💰 DESCUENTO - Cálculo:', {
                subtotalProductos: bruto,
                subtotalNetoLineas: neto,
                descuentoLineas,
                porcentajeDescuento: this.pedido.porceDescuento,
                descuentoGlobal,
                descuentoCalculado: descuento
            });

            return descuento;
        }
        // Código valor_fijo o dirigido a categoría/producto (carrito.component.ts::
        // aplicarResultadoDescuento deja porceDescuento en 0 y el monto ya resuelto
        // en descuentoAplicado.montoDescuento). Sin esto, checkout.component.ts
        // pisaba pedido.totalDescuento con 0 justo antes de crear la orden.
        // Topado al subtotal ACTUAL (espejo de orderCalculationService.js:397,
        // Math.min(totalDescuento, baseDescontable)): si después de aplicar el
        // código se quita un producto del pedido (list/despachos/POS llaman este
        // mismo getDiscount() al editar), el monto fijo no debe superar el nuevo
        // subtotal — o el total quedaría negativo. El tope es el subtotal NETO,
        // porque el descuento de línea ya se descontó antes de aplicar el código.
        const montoFijo = Number(this.pedido?.descuentoAplicado?.montoDescuento) || 0;
        if (montoFijo <= 0) return descuentoLineas;
        return descuentoLineas + Math.min(montoFijo, neto);
    }

    /**
     * Método para limpiar el caché de maestros
     */
    clearMaestrosCache(): void {
        const cacheKey = `${this.CACHE_KEY}_${this.empresaActual?.nomComercial}`;
        this.cacheService.clearCacheEntry(cacheKey);
    }

    /**
     * Método para forzar una recarga de maestros
     */
    forceReloadMaestros(): Observable<MaestrosData> {
        this.clearMaestrosCache();
        return this.getAllMaestros();
    }

    /**
     * Método para limpiar recursos al destruir el servicio
     */
    ngOnDestroy(): void {
        this.destroy$.next(true);
        this.destroy$.complete();
    }
}
