import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { FormControl, FormGroup, UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Pedido } from '../modelo/pedido';
import { CartSingletonService } from 'src/app/shared/services/ventas/cart.singleton.service';
import { PaymentService } from 'src/app/shared/services/ventas/payment.service';
import { environment } from 'src/environments/environment';
import { MaestroService } from 'src/app/shared/services/maestros/maestro.service';
import { PedidosUtilService } from '../service/pedidos.util.service';
import { UserLogged } from 'src/app/shared/models/User/UserLogged';
import { UserLite } from 'src/app/shared/models/User/UserLite';
import Swal from "sweetalert2";
import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407
declare var WidgetCheckout: any;

@Component({
  selector: 'app-checkout',
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.scss']
})
export class CheckOutComponent implements OnInit, OnChanges {

  // Formularios y datos generales
  public checkoutForm: UntypedFormGroup;
  form = new FormGroup({
    opcionSeleccionada: new FormControl('edo-ani', Validators.required)
  });
  
  // Control del acordeón
  activeStep: string = 'cliente'; // Estado de acordeón activo por defecto
  
  // Control de pestañas de pago
  activePaymentTab: string = ''; // Categoría de pago activa
  
  // Keys y datos de API
  pub_key: string;
  signature: string;
  
  // Datos de pago
  formasPago: any[] = [];
  categoriasFormasPago: { categoria: string; formasPago: any[]; }[] = [];
  
  // Estado del proceso de pago
  isProcessingPayment: boolean = false;
  paymentError: string | null = null;
  
  // Emite el evento de comprar y pagar al componente padre
  @Output() comprarYPagar = new EventEmitter<any>();

  // Emite el evento cuando cambia la forma de entrega
  @Output() formaEntregaChange = new EventEmitter<string>();

  // Datos del pedido recibidos del componente padre
  @Input()
  public pedido: Pedido;

  // Zonas de cobro
  @Input()
  allBillingZone: any[] = [];

  // Indica si el pedido ya tiene forma de entrega definida (desde el paso anterior)
  // Si es true, NO se muestra el selector de forma de entrega en checkout
  @Input()
  formaEntregaYaDefinida: boolean = false;

  // Opciones de forma de entrega disponibles
  formasEntregaOptions: { value: string; label: string; icon: string }[] = [
    { value: 'Domicilio', label: 'Envío a Domicilio', icon: 'fa-truck' },
    { value: 'Recoge', label: 'Recoge en Tienda', icon: 'fa-shopping-bag' }
  ];

  // Forma de entrega seleccionada
  selectedFormaEntrega: string = 'Domicilio';

  /**
   * Determina si se debe mostrar el selector de forma de entrega
   * El selector ahora está en el Step 4 (Envío y Datos), por lo que aquí nunca se muestra
   */
  get mostrarSelectorFormaEntrega(): boolean {
    // El selector de forma de entrega ahora está en el Step 4 (Envío y Datos)
    // Por lo tanto, nunca se muestra en el checkout (Step 5 - Pago)
    return false;
  }

  // Cálculos de precio
  precioproducto: any;

  /**
   * Constructor del componente
   */
  constructor(
    private fb: UntypedFormBuilder, 
    private ref: ChangeDetectorRef,
    private singleton: CartSingletonService, 
    private payment: PaymentService, 
    private service: MaestroService,
    public pedidoUtilService: PedidosUtilService
  ) {
    // Cargar las formas de pago disponibles
    this.cargarFormasPago();
    
    // Asignar la llave pública de Wompi
    this.pub_key = environment.wompi.public_key;
  }
  
  /**
   * Maneja la navegación del acordeón
   * @param step El paso del acordeón a activar
   */
  toggleStep(step: string): void {
    this.activeStep = this.activeStep === step ? '' : step;
    this.ref.detectChanges();
  }
  
  /**
   * Establece la pestaña activa para formas de pago
   * @param categoria La categoría a activar
   */
  setActivePaymentTab(categoria: string): void {
    this.activePaymentTab = categoria;
    this.ref.detectChanges();
  }
  
  /**
   * Retorna el icono adecuado para una categoría de pago
   * @param categoria Nombre de la categoría
   * @returns Clase CSS para el icono FontAwesome
   * Ojo: la app carga Font Awesome 4.7 (angular.json); los nombres de la 5 (fa-store, fa-wallet,
   * fab, fa-money-bill…) no existen y el ícono sale vacío.
   */
  getPaymentCategoryIcon(categoria: string): string {
    switch (categoria.toLowerCase()) {
      case 'online':
        return 'fa fa-globe';
      case 'offline':
        return 'fa fa-shopping-bag';
      case 'billeteras virtuales':
        return 'fa fa-mobile';
      case 'criptomonedas':
        return 'fa fa-btc';
      case 'pago a crédito':
        return 'fa fa-credit-card';
      case 'envío de dinero a colombia':
        return 'fa fa-money';
      default:
        return 'fa fa-credit-card';
    }
  }
  
  /**
   * Retorna el icono adecuado para un método de pago
   * @param metodo Nombre del método de pago
   * @returns Clase CSS para el icono FontAwesome
   */
  getPaymentMethodIcon(metodo: string): string {
    const nombre = (metodo || '').toLowerCase();

    // Nombres de Font Awesome 4.7 (ver getPaymentCategoryIcon).
    if (nombre.includes('credit') || nombre.includes('crédito') || nombre.includes('visa') || nombre.includes('mastercard')) {
      return 'fa fa-credit-card';
    } else if (nombre.includes('debit') || nombre.includes('débito')) {
      return 'fa fa-credit-card';
    } else if (nombre.includes('paypal')) {
      return 'fa fa-paypal';
    } else if (nombre.includes('efectivo') || nombre.includes('cash')) {
      return 'fa fa-money';
    } else if (nombre.includes('transferencia') || nombre.includes('transfer')) {
      return 'fa fa-exchange';
    } else if (nombre.includes('bitcoin') || nombre.includes('crypto')) {
      return 'fa fa-btc';
    } else if (nombre.includes('wallet') || nombre.includes('nequi') || nombre.includes('daviplata')) {
      return 'fa fa-mobile';
    } else if (nombre.includes('giro') || nombre.includes('internacional')) {
      return 'fa fa-globe';
    } else if (nombre.includes('contra entrega') || nombre.includes('delivery')) {
      return 'fa fa-truck';
    } else if (nombre.includes('bold')) {
      return 'fa fa-link';
    } else if (nombre.includes('wompi') || nombre.includes('epayco') || nombre.includes('pagos')) {
      return 'fa fa-credit-card-alt';
    } else if (nombre.includes('pse')) {
      return 'fa fa-university';
    } else {
      return 'fa fa-money';
    }
  }
  
  /**
   * Detecta si todos los datos del cliente son válidos
   */
  get clienteCompleto(): boolean {
    return !!(
      this.pedido?.cliente?.nombres_completos && 
      this.pedido?.cliente?.apellidos_completos &&
      this.pedido?.cliente?.documento &&
      this.pedido?.cliente?.correo_electronico_comprador
    );
  }
  
  /**
   * Detecta si todos los datos de envío son válidos
   */
  get envioCompleto(): boolean {
    return !!(
      this.pedido?.envio?.direccionEntrega && 
      this.pedido?.envio?.ciudad &&
      this.pedido?.envio?.celular
    );
  }
  
  /**
   * Detecta si todos los datos de facturación son válidos
   */
  get facturacionCompleta(): boolean {
    return !!(
      this.pedido?.facturacion?.nombres && 
      this.pedido?.facturacion?.documento &&
      this.pedido?.facturacion?.direccion
    );
  }
  
  /**
   * Ticket 1223: clave única de una forma de pago para el radio. El campo `id` que se
   * guarda en cada forma viene vacío o repetido en muchas empresas (p. ej. dos con
   * id ""), y los radios con la misma clave no se pueden elegir. `cd` es el id del
   * documento y siempre es único; `id` queda solo de respaldo.
   */
  claveFormaPago(formaPago: any): string {
    return String(formaPago?.cd ?? formaPago?.id ?? '');
  }

  /**
   * Carga las formas de pago disponibles
   */
  private cargarFormasPago(): void {
    this.service.consultarFormaPago().subscribe({
      next: (response: any) => {
        this.formasPago = response as any[];
        
        // Agrupar por categoría
        this.agruparFormasPagoPorCategoria();
        
        // Establecer la categoría activa por defecto (la primera)
        if (this.categoriasFormasPago.length > 0) {
          this.activePaymentTab = this.categoriasFormasPago[0].categoria;
        }
        
        // Establecer una opción por defecto si hay disponible
        if (this.formasPago && this.formasPago.length > 0) {
          this.form.get('opcionSeleccionada')?.setValue(this.claveFormaPago(this.formasPago[0]));
        }
        
        this.ref.detectChanges();
      },
      error: (error) => {
        console.error('Error al cargar formas de pago:', error);
        this.paymentError = 'No se pudieron cargar las formas de pago. Por favor, intente de nuevo.';
      }
    });
  }
  
  /**
   * Agrupa las formas de pago por categoría
   */
  private agruparFormasPagoPorCategoria(): void {
    const formasPagoOnline = this.formasPago.filter(formaPago => formaPago.online === 'Online');
    const formasPagoOffline = this.formasPago.filter(formaPago => formaPago.online && formaPago.online.includes('Offline'));
    const formasPagoBilleterasVirtuales = this.formasPago.filter(formaPago => formaPago.online === 'Billeteras Virtuales');
    const formasPagoCriptomonedas = this.formasPago.filter(formaPago => formaPago.online === 'Criptomonedas');
    const formasPagoCredito = this.formasPago.filter(formaPago => formaPago.online === 'Pago a Credito');
    const formasPagoEnvioDinero = this.formasPago.filter(formaPago => formaPago.online === 'Envío de dinero a Colombia desde cualquier lugar del mundo')
    
    this.categoriasFormasPago = [
      { categoria: 'Online', formasPago: formasPagoOnline },
      { categoria: 'Offline', formasPago: formasPagoOffline },
      { categoria: 'Billeteras Virtuales', formasPago: formasPagoBilleterasVirtuales },
      { categoria: 'Criptomonedas', formasPago: formasPagoCriptomonedas },
      { categoria: 'Pago a Crédito', formasPago: formasPagoCredito },
      { categoria: 'Envío de Dinero a Colombia', formasPago: formasPagoEnvioDinero }
    ].filter(categoria => categoria.formasPago && categoria.formasPago.length > 0); // Solo mostrar categorías con opciones
  }
  
  /**
   * Se ejecuta cuando cambian las propiedades de entrada
   */
  ngOnChanges(changes: SimpleChanges): void {
    // Si cambia el pedido, actualizar la referencia
    if (changes['pedido'] && changes['pedido'].currentValue) {
      // Ticket 1132: el resumen trabaja sobre el MISMO pedido que el carrito. Antes se
      // copiaba aquí ({ ...this.pedido }) y lo que el carrito escribía después (el código
      // de descuento) no llegaba ni al resumen ni al pedido que se crea: se cobraba completo.
      this.pedidoUtilService.pedido = this.pedido;

      // Inicializar la forma de entrega
      this.inicializarFormaEntrega();

      // Refrescar carrito
      this.actualizarCarrito();

      // Determinar el paso del acordeón inicial basado en datos del pedido
      this.determinarPasoInicial();
    }

    // Si cambian las zonas de cobro, actualizar cálculos
    if (changes['allBillingZone'] && changes['allBillingZone'].currentValue) {
      this.ref.detectChanges();
    }
  }
  
  /**
   * Determina el paso inicial del acordeón basado en los datos del pedido
   */
  private determinarPasoInicial(): void {
    if (!this.clienteCompleto) {
      this.activeStep = 'cliente';
    } else if (!this.envioCompleto) {
      this.activeStep = 'envio';
    } else if (!this.facturacionCompleta) {
      this.activeStep = 'facturacion';
    } else {
      this.activeStep = 'entrega';
    }
    this.ref.detectChanges();
  }
  
  /**
   * Actualiza los datos del carrito desde el servicio
   */
  private actualizarCarrito(): void {
    this.singleton.refreshCart().subscribe({
      next: (data: any[]) => {
        if (this.pedido) {
          this.pedido.carrito = data;
          this.pedido.carrito = [...this.pedido.carrito];
          this.ref.detectChanges();
        }
      },
      error: (error) => {
        console.error('Error al actualizar el carrito:', error);
      }
    });
  }

  /**
   * Maneja el envío del formulario (no utilizado actualmente)
   */
  onSubmit() {
    // Método para uso futuro
  }

  /**
   * Se ejecuta al iniciar el componente
   */
  ngOnInit() {
    // Inicializar el pedido en el servicio
    if (this.pedido) {
      this.pedidoUtilService.pedido = this.pedido;
      // Inicializar la forma de entrega desde el pedido o el primer producto
      this.inicializarFormaEntrega();
    }

    // Asegurarse de que allBillingZone está inicializado
    if (!this.allBillingZone || this.allBillingZone.length === 0) {
      this.cargarZonasDeCobro();
    }

    // Determinar el paso inicial del acordeón
    setTimeout(() => {
      this.determinarPasoInicial();
    }, 100);
  }

  /**
   * Inicializa la forma de entrega desde el pedido existente
   */
  private inicializarFormaEntrega(): void {
    if (this.pedido?.formaEntrega) {
      this.selectedFormaEntrega = this.pedido.formaEntrega;
    } else if (this.pedido?.carrito?.[0]?.configuracion?.datosEntrega?.formaEntrega) {
      this.selectedFormaEntrega = this.pedido.carrito[0].configuracion.datosEntrega.formaEntrega;
    } else {
      this.selectedFormaEntrega = 'Domicilio';
    }
  }

  /**
   * Maneja el cambio de forma de entrega
   * @param nuevaFormaEntrega La nueva forma de entrega seleccionada
   */
  onFormaEntregaChange(nuevaFormaEntrega: string): void {
    this.selectedFormaEntrega = nuevaFormaEntrega;

    // Actualizar el pedido
    if (this.pedido) {
      this.pedido.formaEntrega = nuevaFormaEntrega;

      // Actualizar la configuración de todos los productos del carrito
      if (this.pedido.carrito && this.pedido.carrito.length > 0) {
        this.pedido.carrito.forEach(item => {
          if (!item.configuracion) {
            (item as any).configuracion = {};
          }
          if (!item.configuracion.datosEntrega) {
            (item.configuracion as any).datosEntrega = {};
          }
          item.configuracion.datosEntrega.formaEntrega = nuevaFormaEntrega;
        });
      }

      // Si es "Recoge en Tienda", limpiar costo de envío
      if (nuevaFormaEntrega === 'Recoge') {
        this.pedido.totalEnvio = 0;
      }

      // Emitir el evento al componente padre
      this.formaEntregaChange.emit(nuevaFormaEntrega);

      // Actualizar el servicio
      this.pedidoUtilService.pedido = this.pedido;
    }

    this.ref.detectChanges();
  }
  
  /**
   * Carga las zonas de cobro desde el servicio
   */
  private cargarZonasDeCobro(): void {
    this.service.getBillingZone().subscribe({
      next: (zonas) => {
        // Verificar y convertir la respuesta para asegurar que sea un array
        if (zonas) {
          // Si es un ArrayBuffer, convertirlo primero a string y luego a JSON
          if (zonas instanceof ArrayBuffer) {
            const decoder = new TextDecoder();
            const jsonStr = decoder.decode(zonas);
            try {
              this.allBillingZone = JSON.parse(jsonStr);
            } catch (e) {
              console.error('Error al parsear zonas de cobro:', e);
              this.allBillingZone = [];
            }
          } else if (Array.isArray(zonas)) {
            // Si ya es un array, asignarlo directamente
            this.allBillingZone = zonas;
          } else if (typeof zonas === 'string') {
            // Si es string, intentar parsearlo como JSON
            try {
              this.allBillingZone = JSON.parse(zonas);
            } catch (e) {
              console.error('Error al parsear string de zonas:', e);
              this.allBillingZone = [];
            }
          } else {
            // Si no es ninguno de los anteriores, intentar convertirlo a array
            try {
              this.allBillingZone = Array.isArray(zonas) ? zonas : [];
            } catch (e) {
              console.error('Error al procesar zonas de cobro:', e);
              this.allBillingZone = [];
            }
          }
        } else {
          this.allBillingZone = [];
        }
        this.ref.detectChanges();
      },
      error: (err) => {
        console.error('Error al cargar zonas de cobro:', err);
        this.allBillingZone = [];
      }
    });
  }

  /**
   * Obtiene el precio unitario sin IVA con escala de volumen
   */
  private getUnitPriceSinIVAWithScale(item: any): number {
    const productoPrecio = item?.producto?.precio;
    if (!productoPrecio) return 0;

    // Si tiene precio manual override Y el producto permite precio manual
    // _precioManualOverride es el precio BASE (sin IVA), se retorna directamente
    if (item._precioManualOverride !== undefined && item._precioManualOverride !== null
        && item.producto?.procesoComercial?.permitePrecioManual === true) {
      return Number(item._precioManualOverride) || 0;
    }

    // 🔒 Si el producto tiene precio por categoría de cliente, usar precio fijo SIN escalar por volumen
    if (item?.producto?._precioAplicadoPorCategoria) {
      return productoPrecio.precioUnitarioSinIva || 0;
    }

    // Promoción de catálogo vigente (gana a volumen, igual que el servidor y payment.service)
    const promoConIva = Number(item?.producto?.precioPromocional);
    const baseConIva = Number(productoPrecio.precioUnitarioConIva);
    if (promoConIva > 0 && baseConIva > 0 && promoConIva < baseConIva) {
      const tarifa = parseFloat(productoPrecio.precioUnitarioIva) || 0;
      return promoConIva / (1 + tarifa / 100);
    }

    if (escalasVivas(productoPrecio) && escalasVivas(productoPrecio).length > 0) {
      const cantidad = parseInt(item.cantidad?.toString() || '0');
      
      // ✅ CORREGIDO: Filtrar solo rangos con límites válidos definidos
      const rangosValidos = escalasVivas(productoPrecio).filter(pv =>
        pv?.numeroUnidadesInicial !== undefined && pv?.numeroUnidadesInicial !== null &&
        pv?.numeroUnidadesLimite !== undefined && pv?.numeroUnidadesLimite !== null
      );
      
      const rangoActual = rangosValidos.find(pv =>
        cantidad >= pv.numeroUnidadesInicial && cantidad <= pv.numeroUnidadesLimite
      );
      if (rangoActual) {
        return this.tierSinIva(rangoActual, productoPrecio);
      } else {
        return productoPrecio.precioUnitarioSinIva || 0;
      }
    } else {
      return productoPrecio.precioUnitarioSinIva || 0;
    }
  }

  /**
   * Sin-IVA robusto de un tier de volumen: usa el campo almacenado y, si falta o es 0,
   * lo deriva de `valorUnitarioPorVolumenConIVA / (1 + valorIVAPorVolumen/100)`. Evita que
   * un dato legacy sin `valorUnitarioPorVolumenSinIVA` colapse al precio de 1 unidad cuando
   * se recalcula el IVA de una línea con precio por volumen (paridad con el carrito).
   */
  private tierSinIva(rango: any, precioFallback: any): number {
    const sinIva = Number(rango?.valorUnitarioPorVolumenSinIVA) || 0;
    if (sinIva > 0) return sinIva;
    const conIva =
      Number(rango?.valorUnitarioPorVolumenConIVA) ||
      Number(rango?.valorUnitarioPorVolumenIva) ||
      0;
    const tierIva = Number(rango?.valorIVAPorVolumen) || 0;
    if (conIva > 0) return conIva / (1 + tierIva / 100);
    return Number(precioFallback?.precioUnitarioSinIva) || 0;
  }

  /**
   * Calcula el precio de un producto específico considerando cantidad, adiciones y preferencias
   */
  /** Línea del resumen: cantidad × valor unitario cobrado (sin IVA) y, si hubo rebaja, de dónde viene. */
  detalleLinea(item: any): { unitario: number; nota: string } {
    const unitario = this.getUnitPriceSinIVAWithScale(item);
    const base = Number(item?.producto?.precio?.precioUnitarioSinIva) || 0;
    let nota = '';
    if (base > 0 && unitario > 0 && unitario < base - 0.005) {
      const pct = Math.round((1 - unitario / base) * 1000) / 10;
      const promo = Number(item?.producto?.precioPromocional) > 0 &&
        Number(item.producto.precioPromocional) < Number(item?.producto?.precio?.precioUnitarioConIva);
      nota = (promo ? 'Promoción' : 'Descuento por volumen') + ' −' + pct + ' %';
    }
    return { unitario, nota };
  }

  checkPriceScaleProd(item: any): number {
    if (!item || !item.producto || !item.producto.precio) {
      return 0;
    }

    const cantidad = parseInt(item.cantidad?.toString() || '0');
    if (cantidad === 0) {
      return 0;
    }

    const unitPriceSinIVA = this.getUnitPriceSinIVAWithScale(item);
    let totalItemSinIVA = unitPriceSinIVA * cantidad;

    if (item.configuracion && item.configuracion.adiciones) {
      let totalAdicionesSinIVA = 0;
      item.configuracion.adiciones.forEach(adicion => {
        const precioAdicionUnitarioSinIVA = adicion?.referencia?.precioUnitario || 0;
        const cantidadAdicion = parseInt(adicion?.cantidad?.toString() || '0');
        totalAdicionesSinIVA += cantidadAdicion * precioAdicionUnitarioSinIVA;
      });
      totalItemSinIVA += totalAdicionesSinIVA * cantidad; 
    }

    if (item.configuracion && item.configuracion.preferencias) {
      let totalPreferenciasSinIVA = 0;
      item.configuracion.preferencias.forEach(preferencia => {
        totalPreferenciasSinIVA += preferencia?.valorUnitarioSinIva || 0;
      });
      totalItemSinIVA += totalPreferenciasSinIVA * cantidad;
    }

    // Descuento de línea (item.descuentoLinea, 0-100, opcional) — mismo patrón
    // que carrito.component.ts::checkPriceScale, aplicado al final del cálculo.
    const descLineaFrac = Math.min(100, Math.max(0, Number(item?.descuentoLinea) || 0)) / 100;
    return totalItemSinIVA * (1 - descLineaFrac);
  }

  /**
   * Calcula el precio total sin IVA de todos los productos
   */
  checkPriceScale(): number {
    // spec 010 (T-13): delega al punto único de cálculo (PaymentService).
    // Flag `ivaCalcUnificado` ON → motor canónico (iva-canonico.ts).
    return this.payment.checkPriceScale(this.pedido as any);
  }
  
  /**
   * Calcula el desglose del IVA por categoría (0%, 5%, 8%, 19%)
   */
  checkIVAPrice() {
    // spec 010 (T-13): delega al punto único de cálculo (PaymentService).
    // Flag `ivaCalcUnificado` ON → motor canónico (volumen + override + desglose + IVA envío D-058).
    return this.payment.checkIVAPrice(this.pedido as any);
    // --- lógica legacy (inalcanzable; se retira en T-18 con el flag permanente) ---
    let totalPrecioIVA = 0;
    let totalPrecioIVADef = 0;
    let totalExcluidosDef = 0;
    let totalIva5Def = 0;
    let totalImpoDef = 0;
    let totalIva19Def = 0;
    let totalExcluidos = 0;
    let totalIva5 = 0;
    let totalImpo = 0;
    let totalIva19 = 0;

    if (!this.pedido || !this.pedido.carrito) {
      return {
        totalPrecioIVADef: 0,
        totalExcluidos: 0,
        totalIva5: 0,
        totalImpo: 0,
        totalIva19: 0
      };
    }

    // 🔒 Obtener categoría del cliente para precios especiales
    const categoriaClienteId = this.pedido.cliente?.categoria?.id;

    this.pedido.carrito.forEach(itemCarrito => {
      totalExcluidos = 0;
      totalIva5 = 0;
      totalImpo = 0;
      totalIva19 = 0;
      totalPrecioIVA = 0;

      const cantidadItem = parseInt(itemCarrito?.cantidad?.toString() || '0');
      if (cantidadItem === 0) return;

      const productoPrecio = itemCarrito?.producto?.precio;
      const porceDescuento = (this.pedido?.porceDescuento ?? 0) / 100;

      // PRIORIDAD 0: Si tiene precio manual override Y el producto permite precio manual
      // _precioManualOverride es el precio BASE (sin IVA), se suma el IVA
      if (itemCarrito._precioManualOverride !== undefined && itemCarrito._precioManualOverride !== null
          && itemCarrito.producto?.procesoComercial?.permitePrecioManual === true) {
        const precioManualSinIva = Number(itemCarrito._precioManualOverride) || 0;
        const porcentajeIva = (itemCarrito._ivaManualOverride !== undefined && itemCarrito._ivaManualOverride !== null)
          ? Number(itemCarrito._ivaManualOverride)
          : Number(productoPrecio?.precioUnitarioIva) || 0;
        const valorIvaManual = precioManualSinIva * (porcentajeIva / 100);
        const precioItemConDescuento = (valorIvaManual * cantidadItem) * (1 - porceDescuento);
        totalPrecioIVA += precioItemConDescuento;
        const ivaKey = porcentajeIva.toString();
        switch (ivaKey) {
          case "0": totalExcluidos += precioItemConDescuento; break;
          case "5": totalIva5 += precioItemConDescuento; break;
          case "8": totalImpo += precioItemConDescuento; break;
          case "19": totalIva19 += precioItemConDescuento; break;
        }
      }

      // PRIORIDAD 0b: Solo IVA manual (sin precio manual), para cualquier producto
      // El precio base (sin IVA) no cambia; solo se recalcula el IVA con el nuevo porcentaje
      if (!(itemCarrito._precioManualOverride !== undefined && itemCarrito._precioManualOverride !== null
          && itemCarrito.producto?.procesoComercial?.permitePrecioManual === true)
          && itemCarrito._ivaManualOverride !== undefined && itemCarrito._ivaManualOverride !== null) {
        const precioSinIvaBase = this.getUnitPriceSinIVAWithScale(itemCarrito);
        const porcentajeIvaNuevo = Number(itemCarrito._ivaManualOverride);
        const valorIvaCalculado = precioSinIvaBase * (porcentajeIvaNuevo / 100);
        const precioItemConDescuento = (valorIvaCalculado * cantidadItem) * (1 - porceDescuento);
        totalPrecioIVA += precioItemConDescuento;
        switch (porcentajeIvaNuevo.toString()) {
          case "0": totalExcluidos += precioItemConDescuento; break;
          case "5": totalIva5 += precioItemConDescuento; break;
          case "8": totalImpo += precioItemConDescuento; break;
          case "19": totalIva19 += precioItemConDescuento; break;
        }
      }

      // 🔒 PRIORIDAD 1: Verificar si hay precio por categoría de cliente
      const preciosPorTipoCliente = itemCarrito?.producto?.preciosPorTipoCliente ?? [];
      const precioCategoria = categoriaClienteId
        ? preciosPorTipoCliente.find((p: any) => p.tipoClienteId === categoriaClienteId && p.activo === true)
        : null;


      if ((itemCarrito._precioManualOverride !== undefined && itemCarrito._precioManualOverride !== null
          && itemCarrito.producto?.procesoComercial?.permitePrecioManual === true)
          || (itemCarrito._ivaManualOverride !== undefined && itemCarrito._ivaManualOverride !== null)) {
        // Ya procesado arriba (precio manual o IVA manual) - saltar lógica normal de IVA
      } else if (precioCategoria) {
        // Si hay precio por categoría, usar su IVA
        const valorUnitarioIVA = precioCategoria.valorIva || 0;
        const porcentajeIvaCategoria = precioCategoria.porcentajeIva?.toString() ?? productoPrecio?.precioUnitarioIva?.toString() ?? "0";
        const precioItemConDescuento = (valorUnitarioIVA * cantidadItem) * (1 - porceDescuento);
        totalPrecioIVA += precioItemConDescuento;

        console.log('🧾 Usando precio por categoría:', {
          valorUnitarioIVA,
          porcentajeIvaCategoria,
          precioItemConDescuento
        });

        switch (porcentajeIvaCategoria) {
          case "0": totalExcluidos += precioItemConDescuento; break;
          case "5": totalIva5 += precioItemConDescuento; break;
          case "8": totalImpo += precioItemConDescuento; break;
          case "19": totalIva19 += precioItemConDescuento; break;
        }
      } else if (productoPrecio && escalasVivas(productoPrecio) && escalasVivas(productoPrecio).length > 0) {
        // ✅ CORREGIDO: Filtrar solo rangos con límites válidos definidos
        const rangosValidos = escalasVivas(productoPrecio).filter(pv =>
          pv?.numeroUnidadesInicial !== undefined && pv?.numeroUnidadesInicial !== null &&
          pv?.numeroUnidadesLimite !== undefined && pv?.numeroUnidadesLimite !== null
        );
        
        const rangoActual = rangosValidos.find(pv =>
          cantidadItem >= pv.numeroUnidadesInicial && cantidadItem <= pv.numeroUnidadesLimite
        );

        if (rangoActual) {
          const valorUnitarioConIVA = rangoActual.valorUnitarioPorVolumenIva || 0;
          const valorIVAPorVolumen = rangoActual.valorIVAPorVolumen?.toString();
          const precioItemConDescuento = (valorUnitarioConIVA * cantidadItem) * (1 - porceDescuento);
          totalPrecioIVA += precioItemConDescuento; 

          switch (valorIVAPorVolumen) {
            case "0": totalExcluidos += precioItemConDescuento; break;
            case "5": totalIva5 += precioItemConDescuento; break;
            case "8": totalImpo += precioItemConDescuento; break;
            case "19": totalIva19 += precioItemConDescuento; break;
          }
        } else {
          const precioSinIvaDefault = Number(productoPrecio.precioUnitarioSinIva) || 0;
          const porcentajeIvaDefault = Number(productoPrecio.precioUnitarioIva) || 0;
          const valorUnitarioConIVA = precioSinIvaDefault * (porcentajeIvaDefault / 100);
          const valorIVABase = porcentajeIvaDefault.toString();
          const precioItemConDescuento = (valorUnitarioConIVA * cantidadItem) * (1 - porceDescuento);
          totalPrecioIVA += precioItemConDescuento;
          switch (valorIVABase) {
            case "0": totalExcluidos += precioItemConDescuento; break;
            case "5": totalIva5 += precioItemConDescuento; break;
            case "8": totalImpo += precioItemConDescuento; break;
            case "19": totalIva19 += precioItemConDescuento; break;
          }
        }
      } else if (productoPrecio) {
        const precioSinIvaDefault = Number(productoPrecio.precioUnitarioSinIva) || 0;
        const porcentajeIvaDefault = Number(productoPrecio.precioUnitarioIva) || 0;
        const valorUnitarioConIVA = precioSinIvaDefault * (porcentajeIvaDefault / 100);
        const valorIVABase = porcentajeIvaDefault.toString();
        const precioItemConDescuento = (valorUnitarioConIVA * cantidadItem) * (1 - porceDescuento);
        totalPrecioIVA += precioItemConDescuento;
        switch (valorIVABase) {
          case "0": totalExcluidos += precioItemConDescuento; break;
          case "5": totalIva5 += precioItemConDescuento; break;
          case "8": totalImpo += precioItemConDescuento; break;
          case "19": totalIva19 += precioItemConDescuento; break;
        }
      }

      if (itemCarrito?.configuracion?.adiciones) {
        itemCarrito.configuracion.adiciones.forEach(adicion => {
          const cantidadAdicion = parseInt(adicion['cantidad']?.toString() || '0');
          const precioIvaAdicion = adicion['referencia']?.['precioIva'] || 0;
          const valorAdicionConIVA = (cantidadAdicion * precioIvaAdicion * cantidadItem) * (1 - porceDescuento);
          totalPrecioIVA += valorAdicionConIVA;
          switch (adicion['porcentajeIva']?.toString()) {
            case "0": totalExcluidos += valorAdicionConIVA; break;
            case "5": totalIva5 += valorAdicionConIVA; break;
            case "8": totalImpo += valorAdicionConIVA; break;
            case "19": totalIva19 += valorAdicionConIVA; break;
          }
        });
      }

      if (itemCarrito?.configuracion?.preferencias) {
        itemCarrito.configuracion.preferencias.forEach(preferencia => {
          const valorIvaPreferencia = preferencia?.valorIva || 0;
          const valorPreferenciaConIVA = (valorIvaPreferencia * cantidadItem) * (1 - porceDescuento);
          totalPrecioIVA += valorPreferenciaConIVA; 
          switch (preferencia?.porcentajeIva?.toString()) { 
            case "0": totalExcluidos += valorPreferenciaConIVA; break;
            case "5": totalIva5 += valorPreferenciaConIVA; break;
            case "8": totalImpo += valorPreferenciaConIVA; break;
            case "19": totalIva19 += valorPreferenciaConIVA; break;
          }
        });
      }

      totalPrecioIVADef += totalPrecioIVA;
      totalExcluidosDef += totalExcluidos;
      totalIva5Def += totalIva5;
      totalImpoDef += totalImpo;
      totalIva19Def += totalIva19;
    });

    const shippingTaxCost = this.pedidoUtilService.getShippingTaxCost(this.allBillingZone) || 0;
    const shippingTaxValue = this.pedidoUtilService.getShippingTaxValue(this.allBillingZone)?.toString();

    switch (shippingTaxValue) {
      case "0": totalExcluidosDef += shippingTaxCost; break;
      case "5": totalIva5Def += shippingTaxCost; break;
      case "8": totalImpoDef += shippingTaxCost; break;
      case "19": totalIva19Def += shippingTaxCost; break;
    }
    totalPrecioIVADef += shippingTaxCost; 

    return {
      totalPrecioIVADef: totalPrecioIVADef,
      totalExcluidos: totalExcluidosDef,
      totalIva5: totalIva5Def,
      totalImpo: totalImpoDef,
      totalIva19: totalIva19Def
    };
  }

  /**
   * Procesa el pago y emite el evento al componente padre
   */
  async gotToPaymentOrder() {
    if (!this.pedido) {
      console.error("Pedido no inicializado en gotToPaymentOrder");
      this.mostrarError("No se pudo procesar el pedido. Por favor, intente de nuevo.");
      return;
    }

    // Antes el botón quedaba gris sin decir por qué: ahora explica qué falta y lleva allí.
    if (!this.pedidoValido) {
      this.avisarDatosFaltantes();
      return;
    }

    // Verificar forma de pago seleccionada
    if (!this.form.valid) {
      this.mostrarError("Por favor, seleccione una forma de pago.");
      return;
    }

    // D-147: bloquea el checkout si quedó alguna línea de un combo sin
    // completar su configuración (calendario, variable, tarjeta, adiciones,
    // etc.) — no existía ningún otro punto de validación de "producto sin
    // configurar" en este flujo (confirmado leyendo este archivo completo).
    // Se bloquea, no se advierte solamente: vender sin esa configuración
    // puede dejar producción/fulfillment sin datos que ya no se pueden pedir
    // después del pago.
    const lineasPendientes = (this.pedido?.carrito || []).filter(
      (item: any) => item?._requiereConfiguracionPendiente === true
    );
    if (lineasPendientes.length > 0) {
      const nombres = lineasPendientes
        .map((item: any) => item?.producto?.crearProducto?.titulo || 'Producto')
        .join(', ');
      this.mostrarError(
        `Completa la configuración de: ${nombres} antes de continuar. Estos productos vinieron de un combo y necesitan datos adicionales.`
      );
      return;
    }

    // Evitar múltiples clicks
    if (this.isProcessingPayment) {
      return;
    }
    
    // Iniciar procesamiento
    this.isProcessingPayment = true;
    this.paymentError = null;

    try {
      // Asegurarse que pedidoUtilService tiene la referencia correcta del pedido
      this.pedidoUtilService.pedido = this.pedido;
      
      // Calcular valores monetarios del pedido
      this.pedido.totalDescuento = this.pedidoUtilService.getDiscount();
      // G2 (spec 010): un código de envío gratis fuerza el costo de envío a 0,
      // sin importar la zona seleccionada.
      this.pedido.totalEnvio =
        this.pedido?.descuentoAplicado?.tipo === 'envio_gratis'
          ? 0
          : this.pedidoUtilService.getShippingCost(this.allBillingZone);

      // Calcular impuestos
      const ivaBreakdown = this.checkIVAPrice();
      this.pedido.totalImpuesto = ivaBreakdown.totalPrecioIVADef;

      // Calcular subtotal y total
      this.pedido.totalPedidoSinDescuento = this.checkPriceScale();
      this.pedido.subtotal = this.pedido.totalPedidoSinDescuento; // Asegurar que subtotal esté explícitamente definido
      this.pedido.totalPedididoConDescuento = this.pedido.totalPedidoSinDescuento + this.pedido.totalImpuesto + this.pedido.totalEnvio - this.pedido.totalDescuento;

      // 🔍 DEBUG: Logs para diagnosticar IVA y Domicilio en 0
      console.group('🔍 DEBUG - Cálculo de valores del pedido');
      console.log('📦 allBillingZone cargado:', this.allBillingZone?.length > 0 ? `${this.allBillingZone.length} zonas` : '❌ VACÍO o NO CARGADO');
      console.log('📦 allBillingZone completo:', this.allBillingZone);
      console.log('🚚 Datos de envío del pedido:', {
        ciudad: this.pedido?.envio?.ciudad || '❌ NO DEFINIDO',
        zonaCobro: this.pedido?.envio?.zonaCobro || '❌ NO DEFINIDO',
        valorZonaCobro: this.pedido?.envio?.valorZonaCobro || '❌ NO DEFINIDO'
      });
      console.log('💰 Valores calculados:', {
        totalEnvio: this.pedido.totalEnvio,
        totalImpuesto: this.pedido.totalImpuesto,
        totalDescuento: this.pedido.totalDescuento,
        totalPedidoSinDescuento: this.pedido.totalPedidoSinDescuento,
        subtotal: this.pedido.subtotal,
        totalPedididoConDescuento: this.pedido.totalPedididoConDescuento
      });
      console.log('🧾 IVA Breakdown:', ivaBreakdown);
      console.log('🛒 Carrito:', this.pedido?.carrito?.map(item => ({
        referencia: item?.producto?.identificacion?.referencia,
        cantidad: item?.cantidad,
        precioUnitarioConIva: item?.producto?.precio?.precioUnitarioConIva,
        valorIva: item?.producto?.precio?.valorIva
      })));
      console.groupEnd();

      // Asignar forma de pago
      let opcionSeleccionadaId = this.form.value.opcionSeleccionada;
      let opcionSeleccionada = this.formasPago?.filter(formaPago => this.claveFormaPago(formaPago) === opcionSeleccionadaId);

      if (opcionSeleccionada && opcionSeleccionada.length > 0) {
        this.pedido.formaDePago = opcionSeleccionada[0].nombre;
      } else {
        this.pedido.formaDePago = 'N/A'; 
      }
      
      // Información adicional
      // Ticket 1132: el código de descuento aplicado viaja con el pedido (antes se borraba).
      this.pedido.cuponAplicado = this.pedido?.descuentoAplicado?.codigoPersonalizado || '';
      this.pedido.anticipo = 0; // Valor por defecto
      this.pedido.faltaPorPagar = this.pedido.totalPedididoConDescuento; // Por defecto, falta todo por pagar
      
      // Asignar asesor desde localStorage
      this.asignarAsesorDesdeLocalStorage();

      // Asignar fechas
      this.pedido.fechaCreacion = new Date().toISOString();

      // Información de entrega desde los productos
      this.asignarDatosEntregaDesdePedido();

      // Verificaciones adicionales para evitar errores en el email
      this.verificarIntegridadObjetos();
      
      // Hacer una copia profunda del pedido antes de emitirlo para evitar referencias
      const pedidoFinal = JSON.parse(JSON.stringify(this.pedido));
      
      // Emitir el evento con todos los datos completos
      console.log('Pedido final a procesar:', pedidoFinal);
      this.comprarYPagar.emit(pedidoFinal);
      
    } catch (error) {
      console.error('Error al procesar el pago:', error);
      this.mostrarError("Se produjo un error al procesar su pago. Por favor, intente de nuevo.");
    } finally {
      // Finalizar procesamiento (puede ser reactivado si el componente padre lo requiere)
      setTimeout(() => {
        this.isProcessingPayment = false;
        this.ref.detectChanges();
      }, 1000);
    }
  }
  
  /**
   * Asigna el asesor al pedido desde el localStorage
   */
  private asignarAsesorDesdeLocalStorage(): void {
    const userString = localStorage.getItem('user');
    if (userString) {
      try {
        const user = JSON.parse(userString) as UserLogged;
        const userLite: UserLite = {
          name: user.name,
          email: user.email,
          nit: user.nit
        };
        this.pedido.asesorAsignado = userLite;
      } catch (e) {
        console.warn('Error al parsear usuario del localStorage:', e);
      }
    }
  }
  
  /**
   * Asigna datos de entrega desde la configuración del pedido
   */
  private asignarDatosEntregaDesdePedido(): void {
    const firstCartItemConfig = this.pedido?.carrito?.[0]?.configuracion?.datosEntrega;
    
    // Fecha de entrega
    if (firstCartItemConfig?.fechaEntrega) {
      const { year, month, day } = firstCartItemConfig.fechaEntrega;
      this.pedido.fechaEntrega = new Date(year, month === 0 ? 0 : month - 1, day).toISOString();
    } else {
      // Usar fecha actual + 3 días como fecha de entrega por defecto
      const fechaEntrega = new Date();
      fechaEntrega.setDate(fechaEntrega.getDate() + 3);
      this.pedido.fechaEntrega = fechaEntrega.toISOString(); 
    }

    // Horario de entrega
    if (firstCartItemConfig?.horarioEntrega) {
      this.pedido.horarioEntrega = firstCartItemConfig.horarioEntrega;
    } else {
      this.pedido.horarioEntrega = 'Horario laboral'; // Valor predeterminado más descriptivo
    }

    // Forma de entrega
    if (firstCartItemConfig?.formaEntrega) {
      this.pedido.formaEntrega = firstCartItemConfig.formaEntrega;
    } else if (this.pedido.envio?.zonaCobro) {
      this.pedido.formaEntrega = 'Domicilio'; // Si hay zona de cobro, asumir domicilio
    } else {
      this.pedido.formaEntrega = 'Por definir'; // Valor predeterminado más descriptivo
    }
  }
  
  /**
   * Verifica la integridad de objetos para evitar errores
   */
  private verificarIntegridadObjetos(): void {
    // Asegurar que los objetos anidados existen
    if (!this.pedido.notasPedido) {
      this.pedido.notasPedido = {
        notasCliente: [],
        notasDespachos: [],
        notasEntregas: [],
        notasProduccion: [],
        notasFacturacionPagos: []
      };
    }

    // Verificar que existan datos de envío y facturación
    if (!this.pedido.envio) {
      console.warn('Datos de envío faltantes al procesar pago');
    }
    
    if (!this.pedido.facturacion) {
      console.warn('Datos de facturación faltantes al procesar pago');
    }
    
    // Asegurar que el carrito existe y tiene elementos
    if (!this.pedido.carrito || this.pedido.carrito.length === 0) {
      console.warn('Carrito vacío al procesar pago');
    }
  }
  
  /**
   * Muestra un mensaje de error
   */
  private mostrarError(mensaje: string): void {
    this.paymentError = mensaje;
    this.isProcessingPayment = false;
    this.ref.detectChanges();
    
    // Limpiar el error después de unos segundos
    setTimeout(() => {
      this.paymentError = null;
      this.ref.detectChanges();
    }, 5000);
  }

  /**
   * Obtiene la fecha de entrega estimada formateada
   */
  get fechaEntregaEstimada(): string {
    if (this.pedido?.carrito?.[0]?.configuracion?.datosEntrega?.fechaEntrega) {
      const { day, month, year } = this.pedido.carrito[0].configuracion.datosEntrega.fechaEntrega;
      return `${day}/${month}/${year}`;
    }
    
    // Si no hay fecha, devolver fecha actual + 3 días
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + 3);
    return `${fecha.getDate()}/${fecha.getMonth() + 1}/${fecha.getFullYear()}`;
  }
  
  /**
   * Verifica si el pedido tiene datos válidos para procesar
   */
  /** Lo que le falta al pedido para «Comprar y pagar», en el orden en que se llena. */
  private datosFaltantes(): { paso: 'cliente' | 'envio' | 'facturacion' | 'carrito'; texto: string }[] {
    const faltan: { paso: 'cliente' | 'envio' | 'facturacion' | 'carrito'; texto: string }[] = [];
    if (!this.pedido?.carrito?.length) faltan.push({ paso: 'carrito', texto: 'Agrega al menos un producto al carrito.' });
    if (!this.pedido?.cliente) faltan.push({ paso: 'cliente', texto: 'Elige el cliente del pedido.' });
    if (!this.pedido?.envio) faltan.push({ paso: 'envio', texto: 'Completa los datos de envío (la dirección de entrega).' });
    if (!this.pedido?.facturacion) faltan.push({ paso: 'facturacion', texto: 'Completa los datos de facturación.' });
    return faltan;
  }

  /**
   * Explica por qué no se puede continuar y, al aceptar, abre lo primero que
   * falta: en la venta asistida son las pestañas «Envío» / «Facturación»; en
   * esta misma pantalla, el paso del acordeón.
   */
  private avisarDatosFaltantes(): void {
    const faltan = this.datosFaltantes();
    if (!faltan.length) return;
    const primero = faltan[0];
    const lista = faltan.map((f) => `<li style="margin:4px 0">${f.texto}</li>`).join('');
    const puedeIr = primero.paso === 'envio' || primero.paso === 'facturacion' || primero.paso === 'cliente';
    Swal.fire({
      title: 'Falta información para continuar',
      icon: 'warning',
      html: `<p>Antes de «Comprar y pagar», falta:</p><ul style="text-align:left;display:inline-block">${lista}</ul>`,
      confirmButtonText: puedeIr ? (primero.paso === 'cliente' ? 'Ir al cliente' : primero.paso === 'envio' ? 'Ir a Envío' : 'Ir a Facturación') : 'Entendido',
      confirmButtonColor: '#5F3FE0',
    }).then((r) => {
      if (r.isConfirmed && puedeIr) this.irAPaso(primero.paso);
    });
  }

  private irAPaso(paso: string): void {
    // Venta asistida: pestañas de Bootstrap fuera de este componente.
    const pestana = document.getElementById(paso === 'envio' ? 'tab-envio' : paso === 'facturacion' ? 'tab-facturacion' : '');
    if (pestana) {
      pestana.click();
      pestana.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (pestana as HTMLElement).focus?.();
      return;
    }
    // Esta pantalla sola: abrir el paso del acordeón.
    this.activeStep = paso;
    this.ref.detectChanges();
    const cabecera = document.getElementById(paso === 'cliente' ? 'headingCliente' : paso === 'envio' ? 'headingEnvio' : 'headingFacturacion');
    cabecera?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  get pedidoValido(): boolean {
    return !!(
      this.pedido && 
      this.pedido.cliente && 
      this.pedido.envio && 
      this.pedido.facturacion && 
      this.pedido.carrito && 
      this.pedido.carrito.length > 0
    );
  }

  // Métodos para manejar notas y archivos adjuntos
  tieneNotas(): boolean {
    if (!this.pedido?.notasPedido) return false;
    
    return (
      (this.pedido.notasPedido.notasProduccion && this.pedido.notasPedido.notasProduccion.length > 0) ||
      (this.pedido.notasPedido.notasDespachos && this.pedido.notasPedido.notasDespachos.length > 0) ||
      (this.pedido.notasPedido.notasEntregas && this.pedido.notasPedido.notasEntregas.length > 0) ||
      (this.pedido.notasPedido.notasFacturacionPagos && this.pedido.notasPedido.notasFacturacionPagos.length > 0)
    );
  }

  getTotalNotas(): number {
    if (!this.pedido?.notasPedido) return 0;
    
    let total = 0;
    if (this.pedido.notasPedido.notasProduccion) total += this.pedido.notasPedido.notasProduccion.length;
    if (this.pedido.notasPedido.notasDespachos) total += this.pedido.notasPedido.notasDespachos.length;
    if (this.pedido.notasPedido.notasEntregas) total += this.pedido.notasPedido.notasEntregas.length;
    if (this.pedido.notasPedido.notasFacturacionPagos) total += this.pedido.notasPedido.notasFacturacionPagos.length;
    
    return total;
  }

  getTotalArchivos(): number {
    if (!this.pedido?.notasPedido) return 0;
    
    let total = 0;
    
    // Contar archivos en notas de producción
    if (this.pedido.notasPedido.notasProduccion) {
      this.pedido.notasPedido.notasProduccion.forEach(nota => {
        if (nota.archivos) total += nota.archivos.length;
      });
    }
    
    // Contar archivos en notas de despacho
    if (this.pedido.notasPedido.notasDespachos) {
      this.pedido.notasPedido.notasDespachos.forEach(nota => {
        if (nota.archivos) total += nota.archivos.length;
      });
    }
    
    // Contar archivos en notas de entrega
    if (this.pedido.notasPedido.notasEntregas) {
      this.pedido.notasPedido.notasEntregas.forEach(nota => {
        if (nota.archivos) total += nota.archivos.length;
      });
    }
    
    // Contar archivos en notas de facturación
    if (this.pedido.notasPedido.notasFacturacionPagos) {
      this.pedido.notasPedido.notasFacturacionPagos.forEach(nota => {
        if (nota.archivos) total += nota.archivos.length;
      });
    }
    
    return total;
  }
}
