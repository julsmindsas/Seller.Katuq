import { Component, ElementRef, EventEmitter, Input, OnInit, Output, Renderer2, ViewChild } from '@angular/core';
import { Table } from 'primeng/table';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { jsPDF } from 'jspdf';
import { ActivatedRoute } from "@angular/router";
// import * as jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import Swal from 'sweetalert2';
import { Form, FormBuilder, Validators } from '@angular/forms';
import { FilterService } from 'primeng/api';
import { UserLite } from 'src/app/shared/models/User/UserLite';
import { UserLogged } from 'src/app/shared/models/User/UserLogged';
import { ServiciosService } from 'src/app/shared/services/servicios.service';
import { PaymentService } from 'src/app/shared/services/ventas/payment.service';
import { VentasService } from 'src/app/shared/services/ventas/ventas.service';
import { PedidoEntregaComponent } from '../../ventas/entrega/pedido-entrega.component';
import { Pedido, Cliente, EstadoPago, Carrito, EstadoProcesoFiltros, EstadoProceso } from '../../ventas/modelo/pedido';
import { PedidosUtilService } from '../../ventas/service/pedidos.util.service';
import { POSPedido } from '../pos-modelo/pedido';
import { MaestroService } from 'src/app/shared/services/maestros/maestro.service';
import * as XLSX from 'xlsx';
import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407
@Component({
  selector: 'app-list-orders',
  templateUrl: './list.component.html',
  styleUrls: ['./list.component.scss']
})
export class POSListOrdersComponent implements OnInit {

  @ViewChild('htmlPdf', { static: true }) htmlPdf: ElementRef;

  @Output() producirPedido = new EventEmitter<POSPedido>();
  @ViewChild('dt1') table: Table;
  @Input() isFromProduction: boolean = false;
  orders: Pedido[] = [];
  loading: boolean = true;
  totalValorProductoBruto: number;
  totalDescuento: number;
  htmlModal: any;
  clienteSeleccionado: Cliente;
  formulario: any;
  pedidoSeleccionado: Pedido;
  estadosPago = Object.values(EstadoPago);
  ciudadSeleccionada: string;
  ESTADOPAGO: any[]

  ESTADOPEDIDO = [
    { id: 1, nombre: 'Pendiente' },
    { id: 3, nombre: 'Anulado' },
    { id: 4, nombre: 'Devuelto' }
  ];
  representatives: { name: string; image: string; }[];
  configuracionCarritoSeleccionado: Carrito;
  fechaInicial: Date;
  fechaFinal: Date;
  estadosProcesos: EstadoProcesoFiltros[];
  validaciones: { value: boolean; nombre: string; }[];
  numberProduct: string;
  filteredOrderNumbers: any;
  ordenes: any;
  ordersByName: any;
  UserLogged: UserLogged;



  constructor(
    private renderer: Renderer2,
    private service: ServiciosService, private route: ActivatedRoute, private filterService: FilterService, private ventasService: VentasService, private paymentService: PaymentService, private modalService: NgbModal, private formBuilder: FormBuilder, private pedidoUtilService: PedidosUtilService) {
    this.registerCustomFilters();
    const unaSemana = 7 * 24 * 60 * 60 * 1000;
    this.fechaInicial = new Date();
    this.fechaInicial.setHours(0, 0, 0, 0);
    this.fechaFinal = new Date(this.fechaInicial.getTime() + unaSemana);
    this.fechaFinal.setHours(23, 59, 59, 999);
    this.numberProduct = this.route.snapshot.queryParamMap.get('nroPedido');
    if (this.numberProduct) {
      this.ventasService.getOrdersByNroPedido(this.numberProduct).subscribe((x: any) => {
        this.orders = x
        console.log(this.orders);
      })
    }

    this.UserLogged = JSON.parse(localStorage.getItem('user')) as UserLogged;
  }


  ngOnInit(): void {
    this.estadosPago = Object.values(EstadoPago);
    // this.estadosProcesos = Object.values(EstadoProceso)
    this.estadosProcesos = Object.values(EstadoProcesoFiltros)
    this.validaciones = [
      { value: false, nombre: "No" },
      { value: true, nombre: "Si" }
    ];
    if (!this.numberProduct) {
      this.refrescarDatos();
    }

  }
  filtroGlobal(event: any) {
    const query = event.query;
    this.service.getOrderByName(query).then(res => {

      this.filteredOrderNumbers = res;
      this.ordersByName = res;


    })
  }
  onOrderSelect(event) {
    console.log(event);
    this.orders = [event];
    // this.orders= this.ordersByName.filter(P=>)
  }
  checkPriceScale(pedido) {
    let totalPrecioSinIVA = 0;
    let totalPrecioSinIVADef = 0;
    pedido.carrito.map(itemCarrito => {
      if (escalasVivas(itemCarrito.producto.precio).length > 0) {
        escalasVivas(itemCarrito.producto.precio).map(x => {
          if (itemCarrito.cantidad >= x.numeroUnidadesInicial && itemCarrito.cantidad <= x.numeroUnidadesLimite) {
            totalPrecioSinIVA = x.valorUnitarioPorVolumenSinIVA * itemCarrito.cantidad;
          } else {
            totalPrecioSinIVA = (itemCarrito.producto?.precio?.precioUnitarioSinIva) * itemCarrito.cantidad;
          }

        });
      } else {
        totalPrecioSinIVA = (itemCarrito.producto?.precio?.precioUnitarioSinIva) * itemCarrito.cantidad;
      }
      // Sumar precios de adiciones
      if (itemCarrito.configuracion && itemCarrito.configuracion.adiciones) {
        itemCarrito.configuracion.adiciones.forEach(adicion => {
          totalPrecioSinIVA += (adicion['cantidad'] * adicion['referencia']['precioUnitario']) * itemCarrito.cantidad;
        });
      }

      // Sumar precios de preferencias
      if (itemCarrito.configuracion && itemCarrito.configuracion.preferencias) {
        itemCarrito.configuracion.preferencias.forEach(preferencia => {
          totalPrecioSinIVA += (preferencia['valorUnitarioSinIva']) * itemCarrito.cantidad;
        });
      }
      totalPrecioSinIVADef += totalPrecioSinIVA
    });

    return totalPrecioSinIVADef;
  }
  checkIVAPrice(pedido) {
    let totalPrecioIVA = 0;
    let totalPrecioIVADef = 0;
    pedido.carrito.forEach(itemCarrito => {
      if (escalasVivas(itemCarrito.producto.precio).length > 0) {
        escalasVivas(itemCarrito.producto.precio).forEach(x => {
          if (itemCarrito.cantidad >= x.numeroUnidadesInicial && itemCarrito.cantidad <= x.numeroUnidadesLimite) {
            totalPrecioIVA = x.valorUnitarioPorVolumenIva * itemCarrito.cantidad;
          } else {
            totalPrecioIVA = (itemCarrito.producto?.precio?.valorIva) * itemCarrito.cantidad;
          }
        });
      } else {
        totalPrecioIVA = (itemCarrito.producto?.precio?.valorIva) * itemCarrito.cantidad;
      }
      // Sumar precios de adiciones
      if (itemCarrito.configuracion && itemCarrito.configuracion.adiciones) {
        itemCarrito.configuracion.adiciones.forEach(adicion => {
          totalPrecioIVA += (adicion['cantidad'] * adicion['referencia']['precioIva']) * itemCarrito.cantidad;
        });
      }

      // Sumar precios de preferencias
      if (itemCarrito.configuracion && itemCarrito.configuracion.preferencias) {
        itemCarrito.configuracion.preferencias.forEach(preferencia => {
          totalPrecioIVA += preferencia['valorIva'] * itemCarrito.cantidad;;
        });
      }
      totalPrecioIVADef += totalPrecioIVA
    });

    return totalPrecioIVADef;
  }

  private registerCustomFilters() {
    this.filterService.register('horarioEntregaCustom', (value, filter): boolean => {
      if (!filter) {
        return true;
      }
      if (value === undefined || value === null) {
        return false;
      }


      const result = filter.some((item) => {
        const filterString = "Pedido: " + item.nroPedido + ' - ' + item.horarioEntrega;
        return value.includes(item.horarioEntrega.toString());
      });
      return result;

    });

    this.filterService.register('customDate', (value, filter): boolean => {
      if (filter === undefined || filter === null) {
        return true;
      }

      if (value === undefined || value === null) {
        return false;
      }

      const dateFormatValue = value.toString().substring(0, 10) + 'T00:00:00'


      return new Date(dateFormatValue).getTime() === filter.getTime();


    });
  }

  refrescarDatos() {

    this.fechaInicial.setHours(0, 0, 0, 0);
    this.fechaFinal.setHours(23, 59, 59, 999);

    const filter = {
      fechaInicial: this.fechaInicial,
      fechaFinal: this.fechaFinal,
      company: JSON.parse(localStorage.getItem("currentCompany") ?? '{}').nomComercial
    };

    // if (this.isFromProduction) {
    //   filter['estadosPago'] = ['Prependiente', 'PreAprobado', 'Aprobado']
    // }

    this.ventasService.getOrdersPOSByFilter(filter).subscribe((data: Pedido[]) => {
      console.log(data);
      this.orders = data;

      this.orders.forEach(order => {
        order.totalPedidoSinDescuento = this.checkPriceScale(order)
        order.totalImpuesto = this.checkIVAPrice(order)
        order.subtotal = order.totalPedidoSinDescuento + order.totalEnvio - order.totalDescuento
        order.totalPedididoConDescuento = order.subtotal + order.totalImpuesto
        if (order.anticipo == null || order.anticipo == undefined) {
          order.anticipo = 0
        }
        order.faltaPorPagar = order.totalPedididoConDescuento - order.anticipo
        if (!order.validacion || order.validacion == null || order.validacion == undefined) {
          order.validacion = false
        }



      })

      this.loading = false;
    });
  }

  clear(table: Table) {
    const unaSemana = 7 * 24 * 60 * 60 * 1000;
    this.fechaInicial = new Date();
    this.fechaInicial.setHours(0, 0, 0, 0);
    this.fechaFinal = new Date(this.fechaInicial.getTime() + unaSemana);
    this.fechaFinal.setHours(23, 59, 59, 999);
    this.refrescar(table);
  }

  refrescar(table: Table) {
    this.refrescarDatos();
    table.clear();
  }

  initForms(cliente: Cliente) {
    this.formulario = this.formBuilder.group({
      // Datos del comprador
      nombres_completos: [cliente.nombres_completos || "", Validators.required],
      tipo_documento_comprador: [cliente.tipo_documento_comprador || "", Validators.required],
      documento: [cliente.documento || "", Validators.required],
      indicativo_celular_comprador: [cliente.indicativo_celular_comprador || "", Validators.required],
      numero_celular_comprador: [cliente.numero_celular_comprador || "", Validators.required],
      correo_electronico_comprador: [
        cliente.correo_electronico_comprador || "",
        [Validators.required, Validators.email],
      ],
      indicativo_celular_whatsapp: [cliente.indicativo_celular_whatsapp || "", Validators.required],
      numero_celular_whatsapp: [cliente.numero_celular_whatsapp || "", Validators.required],
      datosFacturacionElectronica: [cliente.datosFacturacionElectronica || [""]],
      datosEntrega: [cliente.datosEntrega || [""]],
      notas: [cliente.notas || [""]],
      estado: [cliente.estado || "Activo"],
    });
  }



  calculateValorBruto() {
    return this.orders.reduce((acc, pedido) => acc + pedido.totalPedidoSinDescuento, 0);
  }

  calculateDescuento() {
    return this.orders.reduce((acc, pedido) => acc + pedido.totalDescuento, 0);
  }

  calculateEnvio() {
    return this.orders.reduce((acc, pedido) => acc + pedido.totalEnvio, 0);
  }

  calculateTotal() {
    return this.orders.reduce((acc, pedido) => acc + pedido.totalPedididoConDescuento, 0);
  }

  calculateFaltaPorPagar() {
    return this.orders.reduce((acc, pedido) => acc + pedido.faltaPorPagar | 0, 0);
  }

  calculateTotalEnvio() {
    return this.orders.reduce((acc, pedido) => acc + pedido.totalEnvio | 0, 0);
  }

  calculateAnticipo() {
    return this.orders.reduce((acc, pedido) => acc + pedido.anticipo | 0, 0);
  }

  calculateSubtotal() {
    return this.orders.reduce((acc, pedido) => acc + pedido.subtotal, 0);
  }

  calculateTotalImpuestos() {
    return this.orders.reduce((acc, pedido) => acc + pedido.totalImpuesto, 0);
  }

  pdfOrder(content, order: Pedido) {
    this.pedidoSeleccionado = order;
    this.htmlModal = this.paymentService.getHtmlPOSContent(order as POSPedido, this.isFromProduction);
    this.modalService.open(content, {
      size: 'lg',
      scrollable: true,
      centered: true,
      fullscreen: true,
      ariaLabelledBy: 'modal-basic-title'
    }
    ).result.then((result) => {
      console.log(result);
      this.htmlModal = null;
    }
      , (reason) => {
        console.log(reason);
      });
  }

  produceOrder(order: Pedido) {
    this.producirPedido.emit(order as POSPedido);
  }

  async convertirImagenesAbase64YGenerarPDF(DATA: HTMLElement) {
    const imagenes = DATA.querySelectorAll('img');
    const promesasDeConversion = Array.from(imagenes).map(async (img) => {
      const url = img.src;
      const base64 = await this.obtenerBase64DeImagen(url);
      img.src = base64;
    });

    await Promise.all(promesasDeConversion);

    // Ahora que todas las imágenes están convertidas y reemplazadas en DATA,
    // puedes proceder con html2canvas y jsPDF como antes.
    html2canvas(DATA, { useCORS: true, allowTaint: false, logging: true }).then(canvas => {
      // El resto del código para generar el PDF sigue igual...
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');

      const imgWidth = 210; // Ancho de un A4 en mm
      const pageHeight = 295;  // Altura de un A4 en mm
      const imgHeight = canvas.height * imgWidth / canvas.width;
      let heightLeft = imgHeight;

      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(this.pedidoSeleccionado.nroPedido + '.pdf');
    }).catch(error => {
      console.error('Error al generar PDF', error);
    });
  }

  async obtenerBase64DeImagen(url: string): Promise<string> {
    return fetch(url)
      .then(response => response.blob())
      .then(blob => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }));
  }



  imprimirToPdf() {
    let printContents = document.getElementById('htmlPdf').innerHTML;
    // Suponiendo que printContents es tu string HTML
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = printContents;


    // Continuación después de eliminar los elementos no deseados

    // Selecciona todos los elementos h2 dentro de tempDiv
    const h2Elements = tempDiv.querySelectorAll('h2');

    h2Elements.forEach(h2 => {
      const h3 = document.createElement('h3');

      // Copia el contenido de h2 a h3
      h3.innerHTML = h2.innerHTML;

      // Opcional: Copia los atributos de h2 a h3
      Array.from(h2.attributes).forEach(attr => {
        h3.setAttribute(attr.name, attr.value);
      });

      // Reemplaza h2 por h3 en el DOM
      h2.parentNode.replaceChild(h3, h2);
    });

    // Continúa con el resto del código...

    // IDs de los elementos a eliminar
    const idsToRemove = ['Encabezado', 'piepagina', 'publicidad'];

    idsToRemove.forEach(id => {
      const element = tempDiv.querySelector(`#${id}`);
      if (element) {
        element.parentNode.removeChild(element);
      }
    });

    // Añade una clase para hacer el texto más pequeño
    tempDiv.classList.add('texto-pequeno');
    // Actualiza printContents con el HTML modificado
    printContents = tempDiv.innerHTML;

    const originalContents = document.body.innerHTML;
    document.body.innerHTML = printContents;
    // Elimina los paddings de document.body
    document.body.style.padding = "0";

    // Ajusta el tamaño de la letra
    document.body.style.fontSize = "small";

    // Opcional: Ajusta otros estilos para intentar hacer que todo quepa en una página
    document.body.style.lineHeight = "1.2";

    window.print();

    setTimeout(() => {
      // Restaura el contenido original del cuerpo después de un retraso
      // document.body.innerHTML = originalContents;
      window.location.reload();
      // O recarga la página para restablecer el estado completamente
      // window.location.reload();
    }, 500); // Ajusta el retraso según sea necesario
  }

  /** Ticket 1575: igual que el cambio de estado, esta lista no tiene la ventana de datos del cliente. */
  editDatosClientes(_content, order: Pedido) {
    this.avisarHacerloEnPedidos(order, 'editar los datos del cliente');
  }

  private editOrder(order: Pedido) {
    if (order.carrito.length > 0) {
      let fechaEntrega = order.carrito[0].configuracion?.datosEntrega?.fechaEntrega;
      let horarioEntrega = order.carrito[0].configuracion?.datosEntrega?.horarioEntrega;
      order.fechaEntrega = new Date(fechaEntrega.year, fechaEntrega.month - 1, fechaEntrega.day).toISOString();
      order.horarioEntrega = horarioEntrega;
    }
    this.ventasService.editOrder(order).subscribe((data) => {
      this.refrescarDatos();
      Swal.fire({
        icon: 'success',
        title: 'Pedido  actualizado correctamente',
        showConfirmButton: false,
        timer: 1500
      });
    });
  }

  editDatosEntrega(content, order: Pedido) {
    this.clienteSeleccionado = order.cliente;
    this.pedidoSeleccionado = order;

    //inicializr formulario con los datos del cliente tiene las mismas propiedades
    this.initForms(this.clienteSeleccionado);
    this.modalService.open(content, {
      size: 'xl',
      scrollable: true,
      centered: true,
      fullscreen: false,
      ariaLabelledBy: 'modal-basic-title'
    }
    ).result.then((result) => {
      console.log(result);

    }
      , (reason) => {
        if (reason == 'Cross click') {
          return;
        }
        this.editOrder(order);

      });

  }

  editDatosFacturacion(content, order: Pedido) {
    this.clienteSeleccionado = order.cliente;
    this.pedidoSeleccionado = order;

    //inicializr formulario con los datos del cliente tiene las mismas propiedades
    this.initForms(this.clienteSeleccionado);
    this.modalService.open(content, {
      size: 'xl',
      scrollable: true,
      centered: true,
      fullscreen: false,
      ariaLabelledBy: 'modal-basic-title'
    }
    ).result.then((result) => {
      console.log(result);

    }
      , (reason) => {
        if (reason == 'Cross click') {
          return;
        }
        this.editOrder(order);

      });

  }

  // edutar Notas
  editNotas(content, order: Pedido) {
    this.clienteSeleccionado = order.cliente;
    this.pedidoSeleccionado = order;
    //inicializr formulario con los datos del cliente tiene las mismas propiedades
    this.initForms(this.clienteSeleccionado);
    this.modalService.open(content, {
      size: 'xl',
      scrollable: true,
      centered: true,
      fullscreen: false,
      ariaLabelledBy: 'modal-basic-title'
    }
    ).result.then((result) => {
      console.log(result);

    }
      , (reason) => {
        if (reason == 'Cross click') {
          return;
        }
        this.editOrder(order);

      });

  }

  convertFechaEntregaString(fechaEntrega: { day: number, month: number, year: number }) {
    if (!fechaEntrega) {
      return '';
    }
    return `${fechaEntrega.day}/${fechaEntrega.month}/${fechaEntrega.year}`;
  }

  // edutar Notas
  /**
   * Ticket 1575: esta lista nunca tuvo la ventana de cambio de estado de pago:
   * abría una pantalla vacía y, al cerrarla, guardaba el pedido sin cambios con
   * el aviso «Pedido actualizado correctamente». Los pedidos POS salen también
   * en Ventas › Pedidos, donde el cambio de estado sí está completo (motivo de
   * cancelación, crédito, devoluciones, Tesorería). Se lleva al usuario allá.
   */
  editarEstadoPago(_content, order: Pedido) {
    this.avisarHacerloEnPedidos(order, 'cambiar el estado de pago');
  }

  private avisarHacerloEnPedidos(order: Pedido, accion: string) {
    Swal.fire({
      icon: 'info',
      title: 'Hazlo desde Ventas › Pedidos',
      html: `Para ${accion} del pedido <b>${String(order?.nroPedido || '').replace(/[<>&]/g, '')}</b>, búscalo en <b>Ventas › Pedidos</b>: allí salen también los pedidos POS, y desde sus opciones puedes ${accion} y facturarlo en Siigo.`,
      confirmButtonText: 'Entendido'
    });
  }

  private guardarSoloPagos(order: Pedido) {
    const pagosUpdate = {
      _id: order._id,
      nroPedido: order.nroPedido,
      PagosAsentados: order.PagosAsentados || [],
      anticipo: order.anticipo,
      faltaPorPagar: order.faltaPorPagar,
      estadoPago: order.estadoPago,
      totalPedididoConDescuento: order.totalPedididoConDescuento,
    };
    this.ventasService.editOrder(pagosUpdate as any).subscribe({
      next: () => {
        this.refrescarDatos();
        Swal.fire({ icon: 'success', title: 'Pago guardado', showConfirmButton: false, timer: 1500 });
      },
      error: (err) => {
        this.refrescarDatos();
        Swal.fire({ icon: 'error', title: 'No se pudo guardar el pago', text: err?.error?.message || err?.error?.error || 'Intenta de nuevo.' });
      }
    });
  }

  cambiarEstadoPago(order: Pedido) {
    this.modalService.dismissAll();
  }

  confProductToCart(content, carritoConfiguracion: Carrito, order: Pedido) {
    this.configuracionCarritoSeleccionado = carritoConfiguracion;

    this.modalService.open(content, {
      size: 'xl',
      scrollable: true,
      centered: true,
      fullscreen: true,
      ariaLabelledBy: 'modal-basic-title'
    }
    ).result.then((result) => {
      console.log(result);

    }, (configuracionResult) => {
      if (configuracionResult == 'Cross click') {
        return;
      }
      // Solo actualizar el carrito si se configuró correctamente el producto
      if (configuracionResult?.producto?.identificacion?.referencia &&
          configuracionResult?.configuracion) { // Verificar que tiene configuración válida
        this.configuracionCarritoSeleccionado = configuracionResult;
        const index = order.carrito.findIndex((carrito) => carrito.producto.identificacion.referencia === configuracionResult?.producto.identificacion.referencia);
        if (index !== -1) {
          order.carrito[index] = configuracionResult;
        }
        this.editOrder(order);
      }
    });
  }

  addProductToCart(content, order: Pedido) {
    this.ciudadSeleccionada = order.envio?.ciudad;
    this.modalService.open(content, {
      size: 'xl',
      scrollable: true,
      centered: true,
      fullscreen: true,
      ariaLabelledBy: 'modal-basic-title'
    }
    ).result.then((result) => {
      console.log(result);

    }, (configuracionResult) => {
      if (configuracionResult == 'Cross click') {
        return;
      }
      // Solo agregar al carrito si se configuró correctamente el producto
      if (configuracionResult?.producto?.identificacion?.referencia &&
          configuracionResult?.configuracion) { // Verificar que tiene configuración válida
        order.carrito.push(configuracionResult);
        // actualizar valores del pedido
        order = this.actualizarValoresPedido(order);
        this.editOrder(order);
      }
    });
  }
  actualizarValoresPedido(order: Pedido) {
    this.pedidoUtilService.pedido = order;
    order.totalDescuento = this.pedidoUtilService.getDiscount();
    order.totalPedidoSinDescuento = this.pedidoUtilService.getSubtotal();
    order.totalPedididoConDescuento = this.pedidoUtilService.getTotalToPay(order.totalEnvio);
    return order;
  }

  deleteProductToCart(order: Pedido, carrito: Carrito) {
    const index = order.carrito.findIndex((carrito) => carrito.producto.identificacion.referencia === carrito.producto.identificacion.referencia);
    if (index !== -1) {
      order.carrito.splice(index, 1);
    }
    this.editOrder(order);
  }

  deleteOrder(order: Pedido) {
    Swal.fire({
      title: '¿Estás seguro?',
      text: "¡No podrás revertir esto!",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Si, eliminarlo'
    }).then((result) => {
      if (result.isConfirmed) {
        this.ventasService.deleteOrder(order).subscribe((data) => {
          console.log(data);
          this.refrescarDatos();
          Swal.fire(
            'Eliminado',
            'El pedido ha sido eliminado.',
            'success'
          );
        });
      }
    });
  }

  editSeller(order: Pedido) {
    if (order.asesorAsignado.nit === '9999') {
      Swal.fire({
        title: '¿Estás seguro?',
        text: "Estás a punto de cambiar el asesor asignado a este pedido.",
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Sí, cambiar asesor',
        cancelButtonText: 'No, cancelar'
      }).then((result) => {
        if (result.isConfirmed) {
          const userString = localStorage.getItem('user');
          const user = JSON.parse(userString) as UserLogged;
          const userLite: UserLite = {
            name: user.name,
            email: user.email,
            nit: user.nit
          }
          order.asesorAsignado = userLite;
          this.editOrder(order);
          Swal.fire(
            'Cambiado',
            'El asesor ha sido cambiado.',
            'success'
          );
        }
      })
    }
    else {
      Swal.fire({
        title: '¡Alerta!',
        text: "Este pedido ya tiene un asesor asignado.",
        icon: 'warning',
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Aceptar'
      });
    }
  }


  buscarPorFechas(table?: Table): void {
    // Implementar lógica para filtrar los pedidos entre fechaInicial y fechaFinal
    const filter = {
      fechaInicial: this.fechaInicial,
      fechaFinal: this.fechaFinal,
      company: JSON.parse(localStorage.getItem("currentCompany")).nomComercial,
      estadoProceso: this.isFromProduction ? [EstadoProceso.SinProducir] : ['Todos']
    }
    this.ventasService.getOrdersByFilter(filter).subscribe((data: Pedido[]) => {
      console.log(data);
      this.orders = data;
      this.loading = false;
    });

    if (table) {
      table.clear();
    }
  }

  filtrarParaHoy(): void {
    // Implementar lógica para ajustar fechaInicial y fechaFinal al día actual y luego filtrar
    const fechaActual = new Date();
    this.fechaInicial = new Date(fechaActual.setHours(0, 0, 0, 0));
    this.fechaFinal = new Date(fechaActual.setHours(23, 59, 59, 999));
    this.refrescarDatos();
  }
  filter(event) {
    console.log(event)
  }

  filtrarParaManana(): void {
    // Similar a filtrarParaHoy pero ajustando las fechas para mañana
    const fechaManana = new Date();
    fechaManana.setDate(fechaManana.getDate() + 1);
    this.fechaInicial = new Date(fechaManana.setHours(0, 0, 0, 0));
    this.fechaFinal = new Date(fechaManana.setHours(23, 59, 59, 999));
    this.refrescarDatos();
  }

  filtrarParaPasadoManana(): void {
    // Similar a filtrarParaHoy pero ajustando las fechas para pasado mañana
    const fechaPasadoManana = new Date();
    fechaPasadoManana.setDate(fechaPasadoManana.getDate() + 2);
    this.fechaInicial = new Date(fechaPasadoManana.setHours(0, 0, 0, 0));
    this.fechaFinal = new Date(fechaPasadoManana.setHours(23, 59, 59, 999));
    this.refrescarDatos();
  }


  AsentarPago(content, order: Pedido) {
    this.pedidoSeleccionado = order;
    this.modalService.open(content, {
      size: 'xl',
      scrollable: true,
      centered: true,
      fullscreen: true,
      ariaLabelledBy: 'modal-basic-title'
    }
    )


      .result.then((result) => {
        console.log(result);

      }
        , (reason) => {
          // Ticket 1575: el formulario de pagos cierra con el pedido ya actualizado
          // (dismissAll(order)). Cualquier otro cierre (X, Esc, clic afuera) llega
          // con un texto y no se guarda nada. Se guardan solo los campos de pagos,
          // igual que en Ventas › Pedidos (updatePagosOnly).
          if (!reason || typeof reason !== 'object' || !reason.nroPedido) {
            return;
          }
          this.guardarSoloPagos(reason);

        });
  }

  cambiarEstado(order: POSPedido, estado) {
    const userLite: UserLite = JSON.parse(localStorage.getItem('user')) as UserLite;
    if (estado == 1) {
      order.estadoProceso = EstadoProceso.Empacado;
      order.fechaHoraEmpacado = new Date().toISOString();
      order.empacador = userLite.name
    } else if (estado == 2) {
      order.estadoProceso = EstadoProceso.ProducidoTotalmente
      order.fechaHoraEmpacado = null
      order.empacador = null
      order.shippingOrder = null
      order.nroShippingOrder = null
      order.despachador = null
      order.fechaYHorarioDespachado = null
      order.transportador = null
    } else if (estado == 3) {
      order.estadoProceso = EstadoProceso.Empacado
      order.shippingOrder = null
      order.nroShippingOrder = null
      order.despachador = null
      order.fechaYHorarioDespachado = null
      order.transportador = null
    } else if (estado == 4) {
      order.estadoProceso = EstadoProceso.Despachado
      order.fechaYHorarioDespachado = new Date().toISOString()
      order.despachador = userLite
      order.transportador = userLite.name
      order.nroShippingOrder = "00"
      order.shippingOrder = "00"
    }
    else if (estado == 5) {
      order.estadoProceso = EstadoProceso.Entregado
      order.despachador = userLite
      order.entregado = userLite;
      order.fechaYHorarioDespachado = new Date().toString();
    }
    this.ventasService.editOrder(order).subscribe((data) => {
      this.refrescarDatos();
      Swal.fire({
        icon: 'success',
        title: 'Pedido actualizado correctamente',
        showConfirmButton: false,
        timer: 1500
      });
    });
  }

  exportarExcel(): void {
    const worksheet: XLSX.WorkSheet = XLSX.utils.json_to_sheet(this.orders);
    const workbook: XLSX.WorkBook = { Sheets: { 'Pedidos': worksheet }, SheetNames: ['Pedidos'] };
    XLSX.writeFile(workbook, 'Pedidos.xlsx');
  }


}
