import { Component, Input, OnInit, OnDestroy, Optional, ViewChild, ElementRef } from "@angular/core";
import { Pedido } from "../modelo/pedido";
import { Empresa } from "../../../shared/models/empresa/empresa";
import { CompanyInformation } from "../../../shared/models/User/CompanyInformation";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { SecurityService } from "../../../shared/services/security/security.service";
import { CotizacionesService } from "../../cotizaciones/cotizaciones.service";
import { Subject } from "rxjs";
import { takeUntil } from "rxjs/operators";
import { FilaAgrupada, FilaCombo, agruparLineasCombo, valorComun } from "../../../shared/utils/combo-lineas";
import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407
import { lineaConPrecioPactado } from '../../../shared/utils/precio-pactado'; // tickets 1355/1356

@Component({
  selector: "app-orden-venta",
  templateUrl: "./orden-venta.component.html",
  styleUrls: ["./orden-venta.component.scss"],
})
export class OrdenVentaComponent implements OnInit, OnDestroy {
  @Input() pedido: Pedido;
  @ViewChild('ordenVentaContentRef') ordenVentaContentRef: ElementRef;

  private destroy$ = new Subject<void>();

  // Datos de la empresa
  empresaActual: Empresa | null = null;
  companyInformation: CompanyInformation | null = null;

  // Control de errores de logo
  private logoError = false;
  private readonly DEFAULT_LOGO = "assets/images/logo/Katuq/faviconkatuq.png";
  private readonly FALLBACK_LOGO = "assets/images/logo/Katuq/katuq_light.svg";

  // Información calculada — getters reactivos al @Input() pedido para evitar
  // valores stale cuando se reusa la instancia con otra orden (caso PDF desde
  // list.component que actualiza pedidoParaOrdenVenta sin re-instanciar).
  get subtotalSinImpuestos(): number { return Number(this.pedido?.subtotal) || 0; }
  get totalImpuestos(): number { return Number(this.pedido?.totalImpuesto) || 0; }
  get totalDescuentos(): number { return Number(this.pedido?.totalDescuento) || 0; }
  get totalEnvio(): number { return Number(this.pedido?.totalEnvio) || 0; }
  get totalFinal(): number { return Number(this.pedido?.totalPedididoConDescuento) || 0; }

  // Fecha de emisión
  fechaEmision: Date = new Date();

  // Logo de Katuq
  logoKatuq: string = "assets/images/logo/Katuq/katuq_completo.svg";

  // Estado de generación de PDF
  generandoPDF: boolean = false;
  pdfProgress: number = 0;
  currentProgressMessage: string = "";

  /**
   * Ticket 1084: logo de la tienda ya convertido a data URL. html2canvas no puede
   * leer Firebase Storage por CORS (por eso el <img> estuvo comentado); se pide
   * por el proxy del backend, igual que los banners del PDF de cotizaciones.
   * Este componente vive oculto en la lista de pedidos, así que el logo queda
   * precargado antes de que alguien pulse "Orden de venta".
   */
  logoDataUrl: string | null = null;
  private logoUrlCargado: string | null = null;

  constructor(
    @Optional() public activeModal: NgbActiveModal,
    private securityService: SecurityService,
    private cotizacionesService: CotizacionesService,
  ) {}

  private cargarLogo(url: string | undefined | null): void {
    if (!url || url === this.logoUrlCargado) return;
    this.logoUrlCargado = url;
    this.cotizacionesService
      .imageToBase64(url)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => { this.logoDataUrl = res?.success && res.dataUrl ? res.dataUrl : null; },
        // Sin logo el documento sale igual, con el nombre de la tienda.
        error: () => { this.logoDataUrl = null; },
      });
  }

  ngOnInit(): void {
    this.cargarDatosEmpresa();
    this.cargarCompanyInformation();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Carga los datos de la empresa desde sessionStorage
   */
  private cargarDatosEmpresa(): void {
    const empresaStr = localStorage.getItem("currentCompany");
    if (empresaStr) {
      try {
        this.empresaActual = JSON.parse(empresaStr);
        console.log(
          "✅ Datos de empresa cargados desde sessionStorage:",
          this.empresaActual,
        );
      } catch (error) {
        console.error("❌ Error al parsear datos de empresa:", error);
        this.empresaActual = null;
      }
    } else {
      console.warn("⚠️ No se encontró currentCompany en sessionStorage");
    }
  }

  /**
   * Carga la información de la empresa desde SecurityService (logo y nombre comercial)
   */
  private cargarCompanyInformation(): void {
    this.securityService
      .getCompanyInformationLogged$()
      .pipe(takeUntil(this.destroy$))
      .subscribe((companyInfo: CompanyInformation | null) => {
        if (!companyInfo) {
          companyInfo = this.securityService.getCompanyInformationLogged();
        }
        this.companyInformation = companyInfo;
        this.logoError = false; // Reset error state when company info changes
        this.cargarLogo(companyInfo?.imgUrlLogo);
        console.log("✅ Company information cargada:", this.companyInformation);
      });
  }

  /**
   * @deprecated Los totales son getters reactivos al @Input() pedido.
   * Mantenido como noop por si algún caller externo lo invoca.
   */
  private calcularTotales(): void {
    // noop — totales son getters
  }

  /**
   * Calcula el total de un producto individual
   */
  calcularTotalProducto(item: any): number {
    const cantidad = item.cantidad || 0;
    return cantidad * this.getPrecioUnitario(item);
  }

  // ---- Ticket 1097: un combo cerrado sale en una sola fila ----
  // El pedido sigue teniendo una línea por producto (inventario y SIIGO); aquí
  // solo se juntan para el cliente, salvo que el vendedor haya abierto el combo.
  private filasMemo: { carrito: any[]; filas: FilaAgrupada<any>[] } | null = null;

  get filas(): FilaAgrupada<any>[] {
    const carrito = this.pedido?.carrito || [];
    if (!this.filasMemo || this.filasMemo.carrito !== carrito) {
      this.filasMemo = { carrito, filas: agruparLineasCombo(carrito) };
    }
    return this.filasMemo.filas;
  }

  esComboFila(fila: FilaAgrupada<any>): fila is FilaCombo<any> {
    return fila.tipo === "combo";
  }

  comboTotal(fila: FilaCombo<any>): number {
    return fila.lineas.reduce((acc, l) => acc + this.calcularTotalProducto(l), 0);
  }

  comboPrecioUnitario(fila: FilaCombo<any>): number {
    return this.comboTotal(fila) / (fila.cantidad || 1);
  }

  /** % de descuento del combo si todos sus productos llevan el mismo (0 si varía o no hay). */
  comboDescPct(fila: FilaCombo<any>): number {
    return valorComun(fila.lineas.map((l) => this.descLineaPct(l))) || 0;
  }

  /**
   * Obtiene el nombre del producto
   */
  getNombreProducto(item: any): string {
    return (
      item.producto?.crearProducto?.titulo ||
      item.producto?.titulo ||
      "Producto sin nombre"
    );
  }

  /**
   * Obtiene el precio unitario del producto, YA NETO del descuento de línea
   * (`item.descuentoLinea`, 0-100) — mismo patrón que
   * `carrito.component.ts::checkPriceScale`: el bruto se resuelve por la
   * jerarquía de precio (manual → categoría → volumen → base) y el descuento
   * se aplica multiplicando el resultado final, sin importar la fuente.
   */
  getPrecioUnitario(item: any): number {
    const precioBruto = this.getPrecioUnitarioBruto(item);
    const descLineaFrac = this.descLineaPct(item) / 100;
    return precioBruto * (1 - descLineaFrac);
  }

  /** % de descuento de línea (0-100), saneado. */
  descLineaPct(item: any): number {
    const d = Number(item?.descuentoLinea) || 0;
    return Math.min(100, Math.max(0, d));
  }

  /**
   * Precio unitario del producto SIN descuento de línea, respetando la jerarquía:
   * 1. Precio manual override
   * 2. Precio por categoría de cliente
   * 3. Precio por volumen
   * 4. Precio base
   */
  private getPrecioUnitarioBruto(item: any): number {
    if (!item || !item.producto) return 0;
    item = lineaConPrecioPactado(this.pedido, item); // precio corregido del pedido

    const producto = item.producto;
    const cantidad = Number(item.cantidad) || 0;

    // PRIORIDAD 0: Precio manual
    // _precioManualOverride es el precio BASE (sin IVA), se calcula el precio con IVA sumando el porcentaje
    if (item._precioManualOverride !== undefined && item._precioManualOverride !== null
        && producto?.procesoComercial?.permitePrecioManual === true) {
      const precioBase = Number(item._precioManualOverride) || 0;
      const porcentajeIva = (item._ivaManualOverride !== undefined && item._ivaManualOverride !== null)
        ? Number(item._ivaManualOverride)
        : Number(producto?.precio?.precioUnitarioIva) || 0;
      return precioBase * (1 + porcentajeIva / 100);
    }

    // PRIORIDAD 1: Precio por categoría de cliente (desactiva volumen)
    const categoriaClienteId = this.pedido?.cliente?.categoria?.id;
    const preciosPorTipoCliente = producto?.preciosPorTipoCliente ?? [];
    if (categoriaClienteId && preciosPorTipoCliente.length > 0) {
      const precioCategoria = preciosPorTipoCliente.find(
        (p: any) => p.tipoClienteId === categoriaClienteId && p.activo === true
      );
      if (precioCategoria) {
        return Number(precioCategoria.precioConIva) || 0;
      }
    }

    // Si el producto ya tiene marca de precio por categoría aplicado
    if (producto?._precioAplicadoPorCategoria) {
      return Number(producto?.precio?.precioUnitarioConIva) || 0;
    }

    // PRIORIDAD 1b: promoción de catálogo vigente (gana a volumen, como en el servidor)
    const tarifaPromo = Number(producto?.precio?.precioUnitarioIva) || 0;
    if (item?._precioPromocional !== undefined && item?._precioPromocional !== null) {
      return Number(item._precioPromocional) * (1 + tarifaPromo / 100);
    }
    const promoConIva = Number(producto?.precioPromocional);
    if (promoConIva > 0 && promoConIva < Number(producto?.precio?.precioUnitarioConIva)) return promoConIva;

    // PRIORIDAD 2: Precio por volumen
    const preciosVolumen = escalasVivas(producto?.precio) || [];
    if (preciosVolumen.length > 0 && cantidad > 0) {
      const rangosValidos = preciosVolumen.filter((x: any) => {
        const tieneMinimo = x?.numeroUnidadesInicial !== undefined && x?.numeroUnidadesInicial !== null;
        const tieneMaximo = x?.numeroUnidadesLimite !== undefined && x?.numeroUnidadesLimite !== null;
        return tieneMinimo && tieneMaximo;
      });

      const precioVolumen = rangosValidos.find((x: any) => {
        const min = Number(x.numeroUnidadesInicial) || 0;
        const max = Number(x.numeroUnidadesLimite) || Infinity;
        return cantidad >= min && cantidad <= max;
      });

      if (precioVolumen) {
        return Number(precioVolumen.valorUnitarioPorVolumenConIVA)
            || Number(precioVolumen.valorUnitarioPorVolumenIva)
            || 0;
      }
    }

    // PRIORIDAD 3: Precio base
    return Number(producto?.precio?.precioUnitarioConIva) || 0;
  }

  /**
   * Obtiene la referencia del producto
   */
  getReferencia(item: any): string {
    if (!item || !item.producto) return "-";

    return (
      item.producto?.identificacion?.referencia ||
      item.producto?.referencia ||
      item.producto?.sku ||
      item.producto?.codigo ||
      "-"
    );
  }

  /**
   * Obtiene la URL del logo con validación y fallback (igual que en header)
   */
  getLogoUrl(): string {
    if (this.logoError) {
      return this.FALLBACK_LOGO;
    }

    if (this.companyInformation?.imgUrlLogo) {
      // Validar que la URL tenga un formato válido
      try {
        const url = new URL(
          this.companyInformation.imgUrlLogo,
          window.location.origin,
        );
        return url.toString();
      } catch (error) {
        console.warn(
          "⚠️ URL de logo inválida:",
          this.companyInformation.imgUrlLogo,
        );
        return this.DEFAULT_LOGO;
      }
    }

    return this.DEFAULT_LOGO;
  }

  /**
   * Maneja errores de carga de imagen (igual que en header)
   */
  onLogoError(event: any): void {
    console.warn("❌ Error cargando logo:", event);
    this.logoError = true;

    // Intentar cargar el logo por defecto si no es el que falló
    if (event.target.src !== this.FALLBACK_LOGO) {
      event.target.src = this.FALLBACK_LOGO;
    }
  }

  /**
   * Obtiene el nombre comercial de la empresa (prioriza CompanyInformation)
   */
  get nombreEmpresa(): string {
    // Primero intenta obtener de CompanyInformation
    if (this.companyInformation?.nombreComercio) {
      return this.companyInformation.nombreComercio;
    }

    if (this.companyInformation?.razonSocial) {
      return this.companyInformation.razonSocial;
    }

    // Fallback a empresaActual
    if (this.empresaActual?.nomComercial) {
      return this.empresaActual.nomComercial;
    }

    if (this.empresaActual?.nombre) {
      return this.empresaActual.nombre;
    }

    return "EMPRESA";
  }

  /**
   * Obtiene el NIT formateado de la empresa
   */
  get nitEmpresaFormateado(): string {
    if (!this.empresaActual) return "No disponible";

    const nit = this.empresaActual.nit || "";
    const dv = this.empresaActual.digitoVerificacion || "";

    return dv ? `${nit}-${dv}` : nit;
  }

  /**
   * Obtiene la dirección completa de la empresa
   */
  get direccionEmpresa(): string {
    if (!this.empresaActual) return "No disponible";

    const direccion = this.empresaActual.direccion || "";
    const ciudad = this.empresaActual.ciudad || "";
    const departamento = this.empresaActual.departamento || "";

    return (
      [direccion, ciudad, departamento].filter(Boolean).join(", ") ||
      "No disponible"
    );
  }

  /**
   * Obtiene el teléfono de la empresa
   */
  get telefonoEmpresa(): string {
    if (!this.empresaActual) return "No disponible";

    return (
      this.empresaActual.cel?.toString() ||
      this.empresaActual.fijo?.toString() ||
      "No disponible"
    );
  }

  /**
   * Obtiene el email de la empresa
   */
  get emailEmpresa(): string {
    if (!this.empresaActual) return "No disponible";

    return (
      this.empresaActual.emailContactoGeneral ||
      this.empresaActual.emailFactuElec ||
      "No disponible"
    );
  }

  /**
   * Obtiene el nombre completo del cliente
   */
  get nombreCliente(): string {
    if (!this.pedido?.cliente) return "Cliente General";

    const nombres = this.pedido.cliente.nombres_completos || "";
    const apellidos = this.pedido.cliente.apellidos_completos || "";

    return nombres || apellidos
      ? `${nombres} ${apellidos}`.trim()
      : "Cliente General";
  }

  /**
   * Obtiene la dirección de facturación del cliente
   */
  get direccionFacturacion(): string {
    if (!this.pedido?.facturacion) return "No especificada";

    const facturacion = this.pedido.facturacion;
    const direccion = facturacion.direccion || "";
    const ciudad = facturacion.ciudad || "";
    const departamento = facturacion.departamento || "";

    return (
      [direccion, ciudad, departamento].filter(Boolean).join(", ") ||
      "No especificada"
    );
  }

  /**
   * Obtiene la dirección de envío
   */
  get direccionEnvio(): string {
    if (!this.pedido?.envio) return "No especificada";

    const envio = this.pedido.envio;
    const direccion = envio.direccionEntrega || "";
    const ciudad = envio.ciudad || "";
    const departamento = envio.departamento || "";

    return (
      [direccion, ciudad, departamento].filter(Boolean).join(", ") ||
      "No especificada"
    );
  }

  /**
   * Obtiene el nombre del asesor asignado
   */
  get nombreAsesor(): string {
    if (!this.pedido?.asesorAsignado) return "No asignado";

    return (
      this.pedido.asesorAsignado.name ||
      this.pedido.asesorAsignado.email ||
      "No asignado"
    );
  }

  /**
   * Obtiene la configuración optimizada para generación de PDF VERTICAL
   */
  private getOptimizedPDFOptions(): any {
    return {
      margin: [5, 5, 5, 5], // Márgenes pequeños para aprovechar espacio
      filename: `orden-venta-${this.pedido.nroPedido || "sin-numero"}-${this.formatearFechaParaNombre(this.fechaEmision)}.pdf`,
      image: {
        type: "jpeg",
        quality: 0.95,
      },
      html2canvas: {
        scale: 2, // Escala reducida para PDF vertical
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        letterRendering: true,
        windowWidth: 800, // Ancho ajustado para vertical
        windowHeight: 1130, // Alto para A4 vertical
      },
      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "portrait", // VERTICAL/PORTRAIT como solicitó el usuario
        compress: true,
        precision: 16,
      },
      pagebreak: {
        mode: ['avoid-all', 'css', 'legacy'],
        avoid: ['tr', '.doc-client-grid', '.doc-totals', '.doc-recibido']
      },
    };
  }

  /**
   * Actualiza el progreso de la generación del PDF
   */
  private updatePDFProgress(progress: number, message: string): void {
    this.pdfProgress = progress;
    this.currentProgressMessage = message;
  }

  /** Descarga el PDF al equipo. */
  async descargarPDF(): Promise<void> {
    await this.generarPdf('descargar');
  }

  /** Ticket 1195: abre el PDF en una pestaña y lanza el diálogo de impresión. */
  async imprimir(): Promise<void> {
    await this.generarPdf('imprimir');
  }

  /**
   * Ticket 1567 (TAT 14): comparte el PDF desde el celular (WhatsApp, correo…)
   * con la hoja de compartir del sistema. Donde no se puede, se descarga.
   */
  async compartirPDF(): Promise<void> {
    await this.generarPdf('compartir');
  }

  private async generarPdf(modo: 'descargar' | 'imprimir' | 'compartir'): Promise<void> {
    if (this.generandoPDF) return;
    this.generandoPDF = true;
    this.pdfProgress = 0;
    this.currentProgressMessage = "Iniciando...";
    try {
      this.updatePDFProgress(10, "Preparando documento...");
      const html2pdf = (await import("html2pdf.js")).default;
      const element = this.ordenVentaContentRef?.nativeElement;
      if (!element) throw new Error("Elemento no encontrado");
      const options = this.getOptimizedPDFOptions();
      this.updatePDFProgress(50, "Generando PDF...");
      const worker: any = html2pdf().from(element).set(options).toPdf();
      if (modo === 'descargar') {
        await worker.save();
      } else if (modo === 'compartir') {
        const pdf: any = await worker.get("pdf");
        const compartido = await this.compartirArchivo(pdf, options.filename);
        this.updatePDFProgress(100, compartido ? "Listo para compartir" : "PDF descargado");
        return;
      } else {
        const pdf: any = await worker.get("pdf");
        const blobUrl = URL.createObjectURL(pdf.output("blob"));
        const ventana = window.open(blobUrl, "_blank");
        if (ventana) {
          ventana.addEventListener("load", () => {
            try { ventana.focus(); ventana.print(); } catch (_) { /* el visor del navegador ya permite imprimir */ }
          });
        }
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      }
      this.updatePDFProgress(100, modo === 'descargar' ? "PDF descargado" : "Listo para imprimir");
    } catch (error) {
      alert("Error al generar el PDF. Por favor, intente nuevamente.");
    } finally {
      setTimeout(() => {
        this.generandoPDF = false;
        this.pdfProgress = 0;
        this.currentProgressMessage = "";
      }, 800);
    }
  }

  /**
   * Abre la hoja de compartir con el PDF. Devuelve false si el navegador no
   * comparte archivos (o ya no permite abrirla) y el PDF se descargó en su lugar.
   * Si el vendedor cierra la hoja sin elegir, no se descarga ni se avisa error.
   */
  private async compartirArchivo(pdf: any, nombre: string): Promise<boolean> {
    const archivo = new File([pdf.output("blob")], nombre, { type: "application/pdf" });
    const nav: any = navigator;
    if (typeof nav.share === "function" && nav.canShare?.({ files: [archivo] })) {
      try {
        await nav.share({ files: [archivo], title: `Orden de venta ${this.pedido?.nroPedido || ""}`.trim() });
        return true;
      } catch (error: any) {
        if (error?.name === "AbortError") return true;
        // NotAllowedError: el navegador ya no la deja abrir (p. ej. tardó la
        // generación). Se descarga para que el vendedor no se quede sin el PDF.
      }
    }
    pdf.save(nombre);
    return false;
  }

  /**
   * Fecha (y horario) de entrega del pedido, la misma que muestra "Todos los
   * pedidos" (carrito[0].configuracion.datosEntrega). Vacío si no la tiene.
   */
  get fechaEntregaTexto(): string {
    const datos: any = this.pedido?.carrito?.[0]?.configuracion?.datosEntrega;
    const f = datos?.fechaEntrega;
    if (!f?.year || !f?.month || !f?.day) return "";
    const fecha = `${String(f.day).padStart(2, "0")}/${String(f.month).padStart(2, "0")}/${f.year}`;
    return datos?.horarioEntrega ? `${fecha} · ${datos.horarioEntrega}` : fecha;
  }

  // ---- Ticket 1195: columnas de impuestos, como en la cotización ----
  readonly digitosValor = '1.0-0';

  /** % de IVA de la línea: el manual si lo hay, si no el del producto. */
  ivaPct(item: any): number {
    const manual = item?._ivaManualOverride;
    if (manual !== undefined && manual !== null && manual !== '') return Number(manual) || 0;
    return Number(item?.producto?.precio?.precioUnitarioIva) || 0;
  }

  /** Precio unitario con IVA antes del descuento de línea. */
  valorBruto(item: any): number {
    return this.getPrecioUnitarioBruto(item);
  }

  descuentoUnitario(item: any): number {
    return Math.max(0, this.valorBruto(item) - this.getPrecioUnitario(item));
  }

  precioSinIva(item: any): number {
    return this.getPrecioUnitario(item) / (1 + this.ivaPct(item) / 100);
  }

  valorIva(item: any): number {
    return this.getPrecioUnitario(item) - this.precioSinIva(item);
  }

  /** % IVA del combo si todos sus productos llevan el mismo; null si varía. */
  comboIvaPct(fila: FilaCombo<any>): number | null {
    return valorComun(fila.lineas.map((l) => this.ivaPct(l)));
  }

  comboValorBrutoUnit(fila: FilaCombo<any>): number {
    const total = fila.lineas.reduce((acc, l) => acc + this.valorBruto(l) * (Number(l.cantidad) || 0), 0);
    return total / (fila.cantidad || 1);
  }

  comboDescuentoUnit(fila: FilaCombo<any>): number {
    return Math.max(0, this.comboValorBrutoUnit(fila) - this.comboPrecioUnitario(fila));
  }

  comboSinIvaUnit(fila: FilaCombo<any>): number {
    const total = fila.lineas.reduce((acc, l) => acc + this.precioSinIva(l) * (Number(l.cantidad) || 0), 0);
    return total / (fila.cantidad || 1);
  }

  comboValorIvaUnit(fila: FilaCombo<any>): number {
    return this.comboPrecioUnitario(fila) - this.comboSinIvaUnit(fila);
  }

  /** Razón social del comercio (ticket 1195); vacío si no está configurada. */
  get razonSocialEmpresa(): string {
    return (
      this.companyInformation?.razonSocial ||
      (this.empresaActual as any)?.razonSocial ||
      ''
    );
  }

  /** Teléfono y correo del comercio en una línea, sin "No disponible". */
  get contactoEmpresa(): string {
    return [this.telefonoEmpresa, this.emailEmpresa].filter((v) => v && v !== 'No disponible').join(' · ');
  }

  /** Documento · celular · correo del cliente. */
  get clienteMeta(): string {
    const c: any = this.pedido?.cliente || {};
    const doc = c.documento ? `${c.tipo_documento_comprador ? c.tipo_documento_comprador + ' ' : ''}${c.documento}` : '';
    const cel = c.numero_celular_comprador ? String(c.numero_celular_comprador) : '';
    return [doc, cel, c.correo_electronico_comprador || ''].filter(Boolean).join(' · ');
  }

  /**
   * Formatea una fecha para usar en nombres de archivo
   */
  private formatearFechaParaNombre(fecha: Date): string {
    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, "0");
    const day = String(fecha.getDate()).padStart(2, "0");
    return `${year}${month}${day}`;
  }

  /**
   * Cierra el modal (si existe)
   */
  cerrar(): void {
    if (this.activeModal) {
      this.activeModal.dismiss();
    }
  }
}
