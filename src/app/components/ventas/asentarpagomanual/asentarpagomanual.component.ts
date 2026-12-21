import { Component, Input, OnInit } from "@angular/core";
import {
  FormGroup,
  FormControl,
  Validators,
  AbstractControl,
  ValidatorFn,
} from "@angular/forms";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { MaestroService } from "src/app/shared/services/maestros/maestro.service";
import Swal from "sweetalert2";
import { AlmacenServidorService } from "src/app/shared/services/almacen-servidor.service";
import { EstadoPago, Pago, Pedido } from "../modelo/pedido";
import { User } from "src/app/shared/services/firebase/auth.service";
import { UserLite } from "src/app/shared/models/User/UserLite";
import { VentasService } from "src/app/shared/services/ventas/ventas.service";
import { TreasuryService } from "src/app/shared/services/treasury/treasury.service";
import {
  LecturaComprobanteResponse,
  SubmitPaymentPayload,
} from "src/app/shared/services/treasury/treasury.models";
import {
  CampoLectura,
  OrigenCampo,
  aplicarLecturaAlFormulario,
  datosDelComprobante,
  esImagenLegible,
  limpiarAutollenados,
  origenDeCampo,
  subirComprobante,
} from "src/app/shared/services/treasury/comprobante-lectura";
import { TranslateService } from "@ngx-translate/core";

import { buscarFormaPago, claveFormaPago, nombreFormaPago, sugerirFormaPago } from 'src/app/shared/utils/forma-de-pago';
@Component({
  selector: "app-asentarpagomanual",
  templateUrl: "./asentarpagomanual.component.html",
  styleUrls: ["./asentarpagomanual.component.scss"],
})
export class AsentarpagomanualComponent implements OnInit {
  transaccionForm: FormGroup;
  formasPago: any;
  /** Ticket 1735: la opción del selector se identifica por el id del documento, no por el código. */
  claveFormaPago = claveFormaPago;
  selectedFile: File;
  @Input() pedido: Pedido;

  permiteAsentarPago: boolean = true;
  valorExcedido: boolean;
  isDragOver: boolean = false;

  /** Spec 013 — flag por empresa: con tesorería activa el pago va a verificación server-side. */
  treasuryEnabled: boolean = false;
  readonly tooltipPagoTesoreria =
    "Con tesorería activa, la gestión de pagos se hace desde el módulo Tesorería";

  // ── Ticket 1705 (bandera `comprobantePrimero`, D-662 propuesta) ──────────────
  // Solo con Tesorería activa y la bandera encendida: el comprobante va primero, se sube al elegirlo y el servidor
  // lo lee y SUGIERE los datos. Con la bandera apagada esta pantalla funciona como siempre.
  comprobantePrimero = false;
  /** Comprobante ya subido a Storage (se sube al elegirlo, no al registrar). */
  archivoUrlSubido = "";
  subiendoArchivo = false;
  leyendo = false;
  lectura: LecturaComprobanteResponse | null = null;
  mensajeLectura = "";
  /** Campos que dejó la lectura y que la persona no ha tocado: si cambia o quita el archivo, se limpian. */
  private autollenados = new Set<string>();

  // ── Ticket 1745 (bandera `aprobacionAutomaticaFormaPago`, D-857) ─────────────
  // Solo para el aviso: la decisión de aprobar sin Tesorería la toma el servidor al registrar.
  aprobacionAutomaticaHabilitada = false;

  constructor(
    private formasPagoService: MaestroService,
    private storage: AlmacenServidorService,
    private modalService: NgbModal,
    private ventasService: VentasService,
    private treasuryService: TreasuryService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    // Spec 013 — consulta el flag de tesorería (cacheado en el servicio, un solo GET por sesión).
    // En error se asume OFF: comportamiento legacy, nunca se bloquea el registro de pagos.
    this.treasuryService.getConfig().subscribe({
      next: (cfg) => {
        this.treasuryEnabled = cfg?.treasuryEnabled === true;
        // Ticket 1705: la lectura es de Tesorería; sin Tesorería activa el formulario queda como siempre.
        this.comprobantePrimero = this.treasuryEnabled && cfg?.comprobantePrimero === true;
        this.agregarCamposDelComprobante();
        if (this.treasuryEnabled) {
          this.treasuryService.getAprobacionAutomaticaConfig().subscribe({
            next: (aa) => (this.aprobacionAutomaticaHabilitada = aa?.habilitada === true),
            error: () => (this.aprobacionAutomaticaHabilitada = false),
          });
        }
      },
      error: () => (this.treasuryEnabled = false),
    });

    if (
      this.pedido.estadoPago === EstadoPago.Aprobado &&
      this.pedido.faltaPorPagar <= 0
    ) {
      this.permiteAsentarPago = false;
      Swal.fire({
        title: "¡Alerta!",
        text: "Este pedido ya se encuentra pagado.",
        icon: "warning",
        confirmButtonColor: "#5F3FE0",
        confirmButtonText: "Aceptar",
      });
      return;
    }
    this.transaccionForm = new FormGroup({
      fecha: new FormControl("", Validators.required),
      formaPago: new FormControl("", Validators.required),
      // Ticket 1593: un pago por menos de $1 (p. ej. 0 o 0,01 de prueba) no se puede registrar.
      valor: new FormControl("", [Validators.required, Validators.min(1)]),
      numeroComprobante: new FormControl("", Validators.required),
      archivo: new FormControl(""),
      notas: new FormControl(""),
    });
    this.agregarCamposDelComprobante();
    this.transaccionForm.get("valor").valueChanges.subscribe((value) => {
      this.validateMaxValue(value);
    });
    // inicializar campo fecha con la actual
    this.transaccionForm
      .get("fecha")
      .setValue(new Date().toISOString().split("T")[0]);

    this.formasPagoService.consultarFormaPago().subscribe({
      next: (formasPago) => {
        this.formasPago = formasPago;
      },
      error: (error: any) => {
        console.error(error);
      },
    });
  }

  /**
   * Ticket 1745: ¿la forma elegida aprueba sola este valor? Misma regla del servidor (forma con la opción activa y
   * valor dentro del tope); solo decide si se muestra el aviso.
   */
  get apruebaSinTesoreria(): boolean {
    if (!this.treasuryEnabled || !this.aprobacionAutomaticaHabilitada || !this.transaccionForm) return false;
    const forma = buscarFormaPago(this.formasPago, this.transaccionForm.get("formaPago")?.value);
    const aa = forma?.aprobacionAutomatica;
    const tope = Number(aa?.topePesos);
    const valor = Number(this.transaccionForm.get("valor")?.value);
    return aa?.activa === true && tope > 0 && valor > 0 && valor <= tope;
  }

  validateMaxValue(value: number) {
    const pagoIngresado = Number(value) || 0;
    const faltaPorPagar = Number(this.pedido?.faltaPorPagar) || 0;
    // Ticket 1604: lo que falta puede traer centavos (p. ej. 45.240,60) y la pantalla lo muestra
    // redondeado al peso ($45.241). Pagar ese valor no es un exceso: el tope es lo que falta
    // subido al peso siguiente; el saldo queda en cero, nunca negativo.
    const tope = Math.ceil(Math.round(faltaPorPagar * 100) / 100);
    this.valorExcedido = faltaPorPagar > 0 && pagoIngresado > tope;
  }

  onFileChange(event) {
    const file = event.target.files[0];
    if (file) {
      if (this.comprobantePrimero) {
        this.elegirArchivo(file);
        return;
      }
      this.selectedFile = file;
    }
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      if (this.comprobantePrimero) {
        this.elegirArchivo(files[0]);
        return;
      }
      this.selectedFile = files[0];
    }
  }

  // ── Ticket 1705: comprobante primero ──────────────────────────────────────────

  /** Banco, hora y cuenta que recibió: solo existen en el formulario con la bandera encendida. */
  private agregarCamposDelComprobante(): void {
    const f = this.transaccionForm;
    if (!this.comprobantePrimero || !f || f.get("banco")) return;
    f.addControl("banco", new FormControl(""));
    f.addControl("hora", new FormControl(""));
    f.addControl("cuentaUltimos4", new FormControl("", Validators.pattern(/^\d{4}$/)));
  }

  /** Insignia «Leído / Editado / Revisar» de un campo. Solo informa; quien decide qué quedó editado es el servidor. */
  origenCampo(campo: CampoLectura): OrigenCampo {
    if (!this.comprobantePrimero) return "";
    return origenDeCampo(this.lectura, campo, this.transaccionForm);
  }

  private reiniciarLectura(): void {
    limpiarAutollenados(this.transaccionForm, this.autollenados);
    this.archivoUrlSubido = "";
    this.lectura = null;
    this.mensajeLectura = "";
    this.leyendo = false;
    this.subiendoArchivo = false;
  }

  /**
   * Sube el comprobante enseguida y pide la lectura. Si algo falla, el formulario sigue a mano y el pago se registra
   * igual (si no alcanzó a subirse, se sube al registrar, como siempre).
   */
  private elegirArchivo(file: File): void {
    this.selectedFile = file;
    this.reiniciarLectura();
    this.subiendoArchivo = true;
    subirComprobante(this.storage, this.pedido.nroPedido, file)
      .then((url) => {
        if (this.selectedFile !== file) return; // se eligió otro archivo mientras tanto
        this.archivoUrlSubido = url;
        this.subiendoArchivo = false;
        this.leerComprobante(file, url);
      })
      .catch(() => {
        if (this.selectedFile !== file) return;
        this.subiendoArchivo = false;
        this.mensajeLectura = this.translate.instant("tesoreria.registrarPago.noSePudoSubirElComprobante");
      });
  }

  private leerComprobante(file: File, url: string): void {
    if (!esImagenLegible(file)) {
      this.mensajeLectura = this.translate.instant("tesoreria.registrarPago.lecturaSoloImagenes");
      return;
    }
    this.leyendo = true;
    const orderId = this.pedido._id || (this.pedido as any).id || "";
    this.treasuryService.readReceipt(orderId, url).subscribe({
      next: (r) => {
        if (this.selectedFile !== file) return;
        this.leyendo = false;
        this.lectura = r;
        if (r?.modo === "ia" && r.campos) {
          aplicarLecturaAlFormulario(this.transaccionForm, r, this.autollenados);
          // Ticket 1705: la forma de pago se sugiere si el banco leído coincide con UNA forma del comercio.
          const ctrlForma = this.transaccionForm.get("formaPago");
          if (ctrlForma && !ctrlForma.value && !ctrlForma.dirty) {
            const sugerida = sugerirFormaPago(this.formasPago, r.campos?.banco || r.campos?.medio);
            if (sugerida) ctrlForma.setValue(sugerida);
          }
          this.mensajeLectura = this.translate.instant("tesoreria.registrarPago.lecturaLista");
        } else {
          this.mensajeLectura = r?.message || this.translate.instant("tesoreria.registrarPago.lecturaManual");
        }
      },
      error: () => {
        if (this.selectedFile !== file) return;
        this.leyendo = false;
        this.lectura = null;
        this.mensajeLectura = this.translate.instant("tesoreria.registrarPago.lecturaManual");
      },
    });
  }

  removeFile() {
    this.reiniciarLectura();
    this.selectedFile = null;
    const fileInput = document.getElementById("archivo") as HTMLInputElement;
    if (fileInput) {
      fileInput.value = "";
    }
  }

  verArchivo(url: string) {
    window.open(url, "_blank");
  }

  trackByPago(index: number, pago: Pago): string {
    return (
      pago?.fechaHoraCarga || pago?.numeroComprobante || index.toString()
    );
  }

  cancelar() {
    this.transaccionForm.reset();
    this.selectedFile = null;
    this.reiniciarLectura();
    this.valorExcedido = false;
    // Reinicializar fecha con la actual
    this.transaccionForm
      .get("fecha")
      ?.setValue(new Date().toISOString().split("T")[0]);
  }

  registrarTransaccion(): void {
    // Spec 013 fix M-2 — race del flag: si /config aún no respondió (flag
    // cacheado null), esperar el GET antes de decidir el camino; así un fallo
    // transitorio no manda el pago por el camino legacy por accidente mientras
    // el server tiene tesorería activa. Si el GET falla → OFF (legacy), igual
    // que en ngOnInit: nunca se bloquea el registro de pagos.
    if (
      this.transaccionForm.valid &&
      this.treasuryService.treasuryEnabledCached === null
    ) {
      this.treasuryService
        .getConfig()
        .toPromise()
        .then((cfg) => {
          this.treasuryEnabled = cfg?.treasuryEnabled === true;
        })
        .catch(() => {
          this.treasuryEnabled = false;
        })
        .then(() => this.ejecutarRegistroTransaccion());
      return;
    }
    if (this.treasuryService.treasuryEnabledCached !== null) {
      this.treasuryEnabled =
        this.treasuryService.treasuryEnabledCached === true;
    }
    this.ejecutarRegistroTransaccion();
  }

  /** Spec 013 — continuación del registro una vez resuelto el flag de tesorería. */
  private ejecutarRegistroTransaccion(): void {
    if (this.transaccionForm.valid) {
      // Spec 013 — Tesorería activa: el registro y el estado del pedido los decide
      // el servidor vía /v1/treasury/payments/submit (nunca se auto-aprueba aquí).
      if (this.treasuryEnabled) {
        this.registrarTransaccionTesoreria();
        return;
      }

      // DEBUG: Log inicial para debug
      console.log("🔍 ANTES DEL PAGO:");
      console.log("Total del pedido:", this.pedido.totalPedididoConDescuento);
      console.log("Falta por pagar antes:", this.pedido.faltaPorPagar);
      console.log("Anticipo antes:", this.pedido.anticipo);
      console.log("Pagos existentes:", this.pedido.PagosAsentados?.length || 0);
      console.log("Nuevo valor a registrar:", this.transaccionForm.value.valor);

      // ✅ CORREGIDO: Preservar el valor exacto del formulario
      const valorNuevoPago = parseFloat(String(this.transaccionForm.get("valor")?.value)) || 0;
      
      console.log(`🔍 DEBUG ASENTAMIENTO PAGO - Pedido ${this.pedido.nroPedido}:`, {
        valorFormularioOriginal: this.transaccionForm.get("valor")?.value,
        valorFormularioParseado: valorNuevoPago,
        totalPedido: this.pedido.totalPedididoConDescuento,
        anticipoAnterior: this.pedido.anticipo,
        faltaPorPagarAnterior: this.pedido.faltaPorPagar
      });
      const formaPagoSeleccionada = this.transaccionForm.get("formaPago")?.value;
      const formaPagoNombre: string = nombreFormaPago(this.formasPago, formaPagoSeleccionada);

      const crearYAplicarTransaccion = (archivoUrl?: string) => {
        const transacionPago: Pago = {
          fecha: this.transaccionForm.get("fecha")?.value,
          formaPago: formaPagoNombre,
          valor: valorNuevoPago,
          numeroPedido: this.pedido.nroPedido,
          numeroComprobante: this.transaccionForm.get("numeroComprobante")?.value,
          archivo: archivoUrl || "",
          notas: this.transaccionForm.get("notas")?.value,
          fechaTransaccion: new Date().toISOString(),
          valorTotalVenta: this.pedido.totalPedididoConDescuento,
          valorRegistrado: valorNuevoPago,
          archivoEvidencia: "",
          usuarioRegistro: (JSON.parse(localStorage.getItem("user")) as UserLite).name,
          estadoVerificacion: "Aprobado",
          fechaHoraSistema: new Date().toISOString(),
          fechaHoraCarga: new Date().toISOString(),
          fechaHoraAprobacionRechazo: new Date().toISOString(),
        };

        const order = this.pedido;
        if (!order.PagosAsentados) {
          order.PagosAsentados = [];
        }
        order.PagosAsentados.push(transacionPago);

        const totalPagosAsentados = order.PagosAsentados.reduce((acc, pago) => {
          // ✅ CORREGIDO: Incluir TODOS los pagos, incluso los pendientes
          // Los pagos pendientes también representan dinero que el cliente ya pagó
          // Solo excluir pagos rechazados o cancelados
          
          // Verificar si el pago está en un estado válido para sumar
          const estadoValido = pago.estadoVerificacion !== "Rechazado" && 
                              pago.estadoVerificacion !== "Cancelado";
          
          if (estadoValido) {
            // ✅ CORREGIDO: Usar parseFloat para evitar pérdida de precisión
            const valorPago = parseFloat(String(pago.valor || pago.valorRegistrado || 0)) || 0;
            console.log(`💰 PAGO INCLUIDO EN CÁLCULO - Pedido ${order.nroPedido}:`, {
              formaPago: pago.formaPago,
              estadoVerificacion: pago.estadoVerificacion,
              valor: valorPago,
              numeroComprobante: pago.numeroComprobante
            });
            return acc + valorPago;
          } else {
            console.log(`❌ PAGO EXCLUIDO DEL CÁLCULO - Pedido ${order.nroPedido}:`, {
              formaPago: pago.formaPago,
              estadoVerificacion: pago.estadoVerificacion,
              valor: pago.valor || pago.valorRegistrado,
              numeroComprobante: pago.numeroComprobante,
              razon: "Estado inválido"
            });
            return acc;
          }
        }, 0);

        // ✅ CORREGIDO: Función de redondeo segura para evitar errores de precisión
        const safeRound = (value: number, decimals: number = 2): number => {
          return Math.round((value + Number.EPSILON) * Math.pow(10, decimals)) / Math.pow(10, decimals);
        };

        order.anticipo = safeRound(totalPagosAsentados);
        order.faltaPorPagar = Math.max(
          0,
          safeRound((order.totalPedididoConDescuento || 0) - totalPagosAsentados),
        );

        console.log(`💰 RESULTADO FINAL ASENTAMIENTO - Pedido ${order.nroPedido}:`, {
          valorNuevoPago,
          totalPagosAsentados,
          anticipoFinal: order.anticipo,
          faltaPorPagarFinal: order.faltaPorPagar,
          totalPedido: order.totalPedididoConDescuento,
          diferencia: totalPagosAsentados - order.anticipo
        });

        if (order.faltaPorPagar <= 0) {
          order.estadoPago = EstadoPago.Aprobado;
        } else if (order.faltaPorPagar > 0 && order.faltaPorPagar < (order.totalPedididoConDescuento || 0)) {
          order.estadoPago = EstadoPago.PreAprobado;
        } else {
          order.estadoPago = EstadoPago.Pendiente;
        }

        (order as any)._estadoCalculadoEnFrontend = true;
        (order as any)._timestamp = new Date().getTime();

        console.log("🔍 DESPUÉS DEL PAGO:");
        console.log("Total pagos asentados:", totalPagosAsentados);
        console.log("Nuevo anticipo:", order.anticipo);
        console.log("Nueva falta por pagar:", order.faltaPorPagar);
        console.log("Nuevo estado de pago:", order.estadoPago);
        console.log("✅ Pedido marcado como calculado en frontend");

        // Actualizar el pedido en el backend para preservar el estado de pago
        this.ventasService.editOrder(order).subscribe({
          next: (response) => {
            console.log("✅ Pedido actualizado en backend:", response);
            this.modalService.dismissAll(order);
            Swal.close();
            this.cancelar();
          },
          error: (error) => {
            console.error("❌ Error al actualizar pedido en backend:", error);
            // Aún así cerrar el modal ya que el pago se registró localmente
            this.modalService.dismissAll(order);
            Swal.close();
            this.cancelar();
          }
        });
      };

      if (this.selectedFile) {
        Swal.fire({
          title: "Subiendo archivo...",
          text: "Por favor espere...",
          allowOutsideClick: false,
          showConfirmButton: false,
          willOpen: () => {
            Swal.showLoading();
          },
        });

        const filePath = `comprobatensPago/${this.pedido.nroPedido}/${new Date().getTime()}_${this.selectedFile.name}`;
        const fileRef = this.storage.ref(filePath);
        const task = this.storage.upload(filePath, this.selectedFile);

        task.snapshotChanges().subscribe({
          error: (error) => this.falloSubida(error),
          complete: () => fileRef.getDownloadURL().subscribe((url) => crearYAplicarTransaccion(url)),
        });
      } else {
        // Permitir registrar pago sin archivo
        crearYAplicarTransaccion("");
      }
    } else {
      Swal.fire({
        icon: "error",
        title: "Oops...",
        text: "Por favor complete los campos requeridos",
      });
    }
  }

  /**
   * Spec 013 — Camino con tesorería activa: calcula el hash SHA-256 del
   * comprobante ANTES de subirlo, sube el archivo y delega el registro a
   * POST /v1/treasury/payments/submit. El estadoPago que refresca la vista
   * es el que responde el SERVIDOR (aquí no se recalcula nada).
   */
  private registrarTransaccionTesoreria(): void {
    // Ticket 1705: no se registra mientras el comprobante se sube o se lee.
    if (this.comprobantePrimero && (this.subiendoArchivo || this.leyendo)) return;
    const valorNuevoPago =
      parseFloat(String(this.transaccionForm.get("valor")?.value)) || 0;
    const formaPagoSeleccionada = this.transaccionForm.get("formaPago")?.value;
    const formaPagoNombre: string = nombreFormaPago(this.formasPago, formaPagoSeleccionada);
    // Ticket 1745: el id del documento de la forma; con él el servidor decide la aprobación automática.
    const formaPagoCd: string = buscarFormaPago(this.formasPago, formaPagoSeleccionada)?.cd || "";

    const enviarATesoreria = (archivoUrl: string, archivoHash: string) => {
      const payload: SubmitPaymentPayload = {
        orderId: this.pedido._id || (this.pedido as any).id || "",
        pago: {
          valor: valorNuevoPago,
          formaPago: formaPagoNombre,
          ...(formaPagoCd ? { formaPagoCd } : {}),
          numeroComprobante: this.comprobantePrimero
            ? String(this.transaccionForm.get("numeroComprobante")?.value || "").trim()
            : this.transaccionForm.get("numeroComprobante")?.value,
          fechaTransaccion: new Date().toISOString(),
          archivo: archivoUrl || "",
          archivoEvidencia: "",
          archivoHash: archivoHash || "",
          notas: this.transaccionForm.get("notas")?.value || "",
          fecha: this.transaccionForm.get("fecha")?.value,
          usuarioRegistro: (
            JSON.parse(localStorage.getItem("user")) as UserLite
          ).name,
          // Ticket 1705: datos del comprobante que la persona confirmó (igual que «Registrar pago» de Tesorería).
          ...(this.comprobantePrimero ? datosDelComprobante(this.transaccionForm) : {}),
        },
        // Ticket 1705: la lectura firmada; el servidor la verifica y decide qué quedó «editado a mano».
        ...(this.comprobantePrimero
          ? { comprobante: { lecturaToken: this.lectura?.lecturaToken || "" } }
          : {}),
      };

      Swal.fire({
        title: "Registrando pago...",
        text: "Enviando a verificación de tesorería...",
        allowOutsideClick: false,
        showConfirmButton: false,
        willOpen: () => {
          Swal.showLoading();
        },
      });

      this.treasuryService.submitPayment(payload).subscribe({
        next: (resp) => {
          // Refrescar la vista con lo que decidió el servidor (sin recálculo client-side)
          const order = this.pedido;
          if (!order.PagosAsentados) {
            order.PagosAsentados = [];
          }
          const pagoRegistrado: Pago = {
            ...payload.pago,
            numeroPedido: order.nroPedido,
            valorTotalVenta: order.totalPedididoConDescuento,
            valorRegistrado: valorNuevoPago,
            // Ticket 1745: la forma de pago lo aprobó sola (lo dice el servidor).
            estadoVerificacion: resp?.aprobadoAutomaticamente ? "Aprobado" : "Pendiente",
            fechaHoraSistema: new Date().toISOString(),
            fechaHoraCarga: new Date().toISOString(),
            fechaHoraAprobacionRechazo: resp?.aprobadoAutomaticamente ? new Date().toISOString() : "",
            paymentId: resp?.paymentId || "",
          };
          order.PagosAsentados.push(pagoRegistrado);
          if (resp?.estadoPago) {
            order.estadoPago = resp.estadoPago as EstadoPago;
          }
          if (typeof resp?.valorRestante === "number") {
            order.faltaPorPagar = Math.max(0, resp.valorRestante);
            order.anticipo = Math.max(
              0,
              (order.totalPedididoConDescuento || 0) - resp.valorRestante,
            );
          }

          // Ticket 1705: si el comprobante tiene algo raro, se le dice a quien lo registró (el pago ya quedó).
          const avisos = this.comprobantePrimero
            ? (resp?.comprobanteAvisos || []).map((a) => a?.motivo).filter(Boolean)
            : [];
          Swal.fire({
            icon: "success",
            title: "Pago registrado",
            text: [
              resp?.aprobadoAutomaticamente
                ? "El pago quedó aprobado: esta forma de pago no pasa por Tesorería."
                : "El pago quedó en revisión de tesorería.",
              ...avisos,
            ].join(" "),
            confirmButtonColor: "#5F3FE0",
            confirmButtonText: "Aceptar",
          }).then(() => {
            this.modalService.dismissAll(order);
            this.cancelar();
          });
        },
        error: (error) => {
          console.error("Error registrando pago en tesorería:", error);
          Swal.fire({
            icon: "error",
            title: "No se pudo registrar el pago",
            text:
              error?.error?.message ||
              "Intenta de nuevo o contacta a soporte.",
          });
        },
      });
    };

    if (this.comprobantePrimero && this.selectedFile && this.archivoUrlSubido) {
      // Ticket 1705: ya se subió al elegirlo; la huella la calcula el servidor del archivo guardado. Si no alcanzó a
      // subirse, sigue el camino de siempre (lo sube ahora).
      enviarATesoreria(this.archivoUrlSubido, "");
    } else if (this.selectedFile) {
      Swal.fire({
        title: "Subiendo archivo...",
        text: "Por favor espere...",
        allowOutsideClick: false,
        showConfirmButton: false,
        willOpen: () => {
          Swal.showLoading();
        },
      });

      // Hash SHA-256 ANTES del upload (capa anti-fraude de duplicados, spec 013)
      this.computeFileHash(this.selectedFile).then((hash) => {
        const filePath = `comprobatensPago/${this.pedido.nroPedido}/${new Date().getTime()}_${this.selectedFile.name}`;
        const fileRef = this.storage.ref(filePath);
        const task = this.storage.upload(filePath, this.selectedFile);

        task.snapshotChanges().subscribe({
          error: (error) => this.falloSubida(error),
          complete: () => fileRef.getDownloadURL().subscribe((url) => enviarATesoreria(url, hash)),
        });
      });
    } else {
      enviarATesoreria("", "");
    }
  }

  /** La subida falló: se cierra el «Subiendo…» y se avisa (antes la pantalla se quedaba colgada). */
  private falloSubida(error: any): void {
    Swal.fire({ icon: "error", title: "No se pudo subir el archivo", text: this.storage.mensajeDe(error) });
  }

  /**
   * Spec 013 — SHA-256 (hex) del archivo con WebCrypto. Best-effort: si el
   * navegador no soporta crypto.subtle o falla la lectura, retorna "" y el
   * pago se registra igual (la capa de referencia es 100% server-side).
   */
  private async computeFileHash(file: File): Promise<string> {
    try {
      if (!crypto?.subtle?.digest) {
        return "";
      }
      const buffer = await file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      return "";
    }
  }

  /**
   * Spec 013 fix C-2 — Con tesorería activa TODOS los pagos del historial son
   * de SOLO LECTURA aquí (no solo los que tienen paymentId o verificación
   * Pendiente): editar/eliminar un pago legacy recalcularía estadoPago
   * client-side y permitiría a un vendedor auto-aprobarse el pedido.
   * Cualquier gestión de pagos se hace desde el módulo Tesorería.
   */
  isPagoBloqueadoPorTesoreria(_pago?: Pago): boolean {
    return this.treasuryEnabled === true;
  }

  editarPago(pago: Pago) {
    if (this.isPagoBloqueadoPorTesoreria(pago)) {
      Swal.fire({
        icon: "info",
        title: "Tesorería activa",
        text: this.tooltipPagoTesoreria,
      });
      return;
    }
    this.transaccionForm.get("fecha")?.setValue(pago.fecha);
    this.transaccionForm.get("formaPago")?.setValue(pago.formaPago);
    this.transaccionForm.get("valor")?.setValue(pago.valor);
    this.transaccionForm
      .get("numeroComprobante")
      ?.setValue(pago.numeroComprobante);
    this.transaccionForm.get("archivo")?.setValue(pago.archivo);
    this.transaccionForm.get("notas")?.setValue(pago.notas);

    const transacionPago: Pago = this.pedido.PagosAsentados.find(
      (x) =>
        x.fecha == pago.fecha &&
        x.valor == pago.valor &&
        x.numeroComprobante == pago.numeroComprobante,
    );

    transacionPago.fecha = this.transaccionForm.get("fecha")?.value;
    transacionPago.formaPago = this.transaccionForm.get("formaPago")?.value;
    transacionPago.valor = this.transaccionForm.get("valor")?.value;
    transacionPago.numeroComprobante =
      this.transaccionForm.get("numeroComprobante")?.value;
    transacionPago.archivo = this.transaccionForm.get("archivo")?.value;
    transacionPago.notas = this.transaccionForm.get("notas")?.value;
    transacionPago.fechaTransaccion = new Date().toISOString();
    transacionPago.valorRegistrado = this.transaccionForm.get("valor")?.value;
    transacionPago.valorRestante =
      this.pedido.totalPedididoConDescuento -
      ((this.pedido?.PagosAsentados != undefined
        ? this.pedido?.PagosAsentados?.reduce(
            (a, b) => a + (b.valor || b.valorRegistrado || 0),
            0,
          )
        : 0) +
        this.transaccionForm.get("valor")?.value);
    transacionPago.usuarioRegistro = (
      JSON.parse(localStorage.getItem("user")) as UserLite
    ).name;
    transacionPago.fechaHoraSistema = new Date().toISOString();
    transacionPago.fechaHoraCarga = new Date().toISOString();
    transacionPago.estadoVerificacion = "Pendiente";
    transacionPago.fechaHoraAprobacionRechazo = "";

    // Recalcular el estado de pago después de editar
    this.recalcularEstadoPago();
  }

  /**
   * Método helper para recalcular el estado de pago de manera consistente
   * Se usa tanto al registrar como al editar pagos
   */
  private recalcularEstadoPago(): void {
    // ✅ CORREGIDO: Calcular total de pagos asentados (incluyendo pendientes)
    const totalPagosAsentados = (this.pedido.PagosAsentados || []).reduce((acc, pago) => {
      // Solo excluir pagos rechazados o cancelados
      const estadoValido = pago.estadoVerificacion !== "Rechazado" && 
                          pago.estadoVerificacion !== "Cancelado";
      
      if (estadoValido) {
        const valorPago = Number(pago.valor || pago.valorRegistrado || 0) || 0;
        return acc + valorPago;
      }
      return acc;
    }, 0);

    // Actualizar anticipo y falta por pagar
    this.pedido.anticipo = Math.round((totalPagosAsentados + Number.EPSILON) * 100) / 100;
    this.pedido.faltaPorPagar = Math.max(
      0,
      Math.round(((this.pedido.totalPedididoConDescuento || 0) - totalPagosAsentados + Number.EPSILON) * 100) / 100,
    );

    // Determinar el nuevo estado de pago
    if (this.pedido.faltaPorPagar <= 0) {
      // Si no falta por pagar, el pedido está completamente pagado
      this.pedido.estadoPago = EstadoPago.Aprobado;
    } else if (
      this.pedido.faltaPorPagar > 0 &&
      this.pedido.faltaPorPagar < (this.pedido.totalPedididoConDescuento || 0)
    ) {
      // Si falta por pagar pero es menos que el total, hay pagos parciales
      this.pedido.estadoPago = EstadoPago.PreAprobado;
    } else {
      // Si no hay pagos o falta por pagar es igual al total
      this.pedido.estadoPago = EstadoPago.Pendiente;
    }

    // Marcar como calculado en frontend
    (this.pedido as any)._estadoCalculadoEnFrontend = true;
    (this.pedido as any)._timestamp = new Date().getTime();

    console.log("🔄 ESTADO DE PAGO RECALCULADO:");
    console.log("Total pagos asentados:", totalPagosAsentados);
    console.log("Nuevo anticipo:", this.pedido.anticipo);
    console.log("Nueva falta por pagar:", this.pedido.faltaPorPagar);
    console.log("Nuevo estado de pago:", this.pedido.estadoPago);
    console.log("✅ Pedido marcado como calculado en frontend");
  }

  eliminarPago(pago: Pago) {
    // Spec 013 fix C-2 — con tesorería activa ningún pago se elimina desde aquí
    if (this.isPagoBloqueadoPorTesoreria(pago)) {
      Swal.fire({
        icon: "info",
        title: "Tesorería activa",
        text: this.tooltipPagoTesoreria,
      });
      return;
    }
    Swal.fire({
      title: "¿Está seguro?",
      text: `Está seguro de eliminar el pago con fecha ${pago.fecha} y valor ${pago.valor} y número de comprobante ${pago.numeroComprobante} del pedido ${this.pedido.nroPedido}?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#D64545",
      cancelButtonColor: "#8f8bab",
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        // DEBUG: Log antes de eliminar
        console.log("🗑️ ANTES DE ELIMINAR PAGO:");
        console.log("Valor del pago a eliminar:", pago.valor);
        console.log("Anticipo actual:", this.pedido.anticipo);
        console.log("Falta por pagar actual:", this.pedido.faltaPorPagar);

        const eliminarLocalYRecalcular = () => {
          // Actualiza los PagosAsentados corrigiendo la condición de filtrado
          this.pedido.PagosAsentados = (this.pedido.PagosAsentados || []).filter(
            (x) => x.fechaHoraCarga !== pago.fechaHoraCarga,
          );

          // Recalcular valores después de eliminar
          const totalPagosAsentados = (this.pedido.PagosAsentados || []).reduce(
            (acc, p) => {
              // ✅ CORREGIDO: Incluir TODOS los pagos, incluso los pendientes
              // Solo excluir pagos rechazados o cancelados
              const estadoValido = p.estadoVerificacion !== "Rechazado" && 
                                  p.estadoVerificacion !== "Cancelado";
              
              if (estadoValido) {
                const valorPago = Number(p.valor || p.valorRegistrado || 0) || 0;
                return acc + valorPago;
              }
              return acc;
            },
            0,
          );

          this.pedido.anticipo = Math.round((totalPagosAsentados + Number.EPSILON) * 100) / 100;
          this.pedido.faltaPorPagar = Math.max(
            0,
            Math.round(((this.pedido.totalPedididoConDescuento || 0) - totalPagosAsentados + Number.EPSILON) * 100) / 100,
          );

          if (this.pedido.faltaPorPagar <= 0) {
            this.pedido.estadoPago = EstadoPago.Aprobado;
          } else if (
            this.pedido.faltaPorPagar > 0 &&
            this.pedido.faltaPorPagar < (this.pedido.totalPedididoConDescuento || 0)
          ) {
            this.pedido.estadoPago = EstadoPago.PreAprobado;
          } else {
            this.pedido.estadoPago = EstadoPago.Pendiente;
          }

          (this.pedido as any)._estadoCalculadoEnFrontend = true;
          (this.pedido as any)._timestamp = new Date().getTime();

          // DEBUG: Log después de eliminar
          console.log("🗑️ DESPUÉS DE ELIMINAR PAGO:");
          console.log("Nuevo anticipo:", this.pedido.anticipo);
          console.log("Nueva falta por pagar:", this.pedido.faltaPorPagar);
          console.log("Nuevo estado:", this.pedido.estadoPago);
          console.log("✅ Pedido marcado como calculado en frontend");

          // Actualizar el pedido en el backend para preservar el estado de pago
          this.ventasService.editOrder(this.pedido).subscribe({
            next: (response) => {
              console.log("✅ Pedido actualizado en backend después de eliminar pago:", response);
              this.modalService.dismissAll(this.pedido);
            },
            error: (error) => {
              console.error("❌ Error al actualizar pedido en backend después de eliminar pago:", error);
              // Aún así cerrar el modal ya que el pago se eliminó localmente
              this.modalService.dismissAll(this.pedido);
            }
          });
        };

        // Elimina el archivo de Firebase Storage si existe, pero no bloquee el flujo si falla
        if (pago.archivo) {
          try {
            this.storage
              .refFromURL(pago.archivo)
              .delete()
              .subscribe({
                next: () => eliminarLocalYRecalcular(),
                error: () => eliminarLocalYRecalcular(),
              });
          } catch (e) {
            eliminarLocalYRecalcular();
          }
        } else {
          eliminarLocalYRecalcular();
        }
      }
    });
  }
}
