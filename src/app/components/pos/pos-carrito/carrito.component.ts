import {   Component, Input, OnInit } from "@angular/core";
import { CartSingletonService } from "../../../shared/services/ventas/cart.singleton.service";
import { VentasService } from "../../../shared/services/ventas/ventas.service";
import Swal from "sweetalert2";
import { POSPedido } from "../pos-modelo/pedido";
import { ToastrService } from "ngx-toastr";
import { escalasVivas } from '../../../shared/utils/escalas-porcentaje'; // ticket 1407
@Component({
  selector: "app-carrito",
  templateUrl: "./carrito.component.html",
  styleUrls: ["./carrito.component.scss"],
})
export class CarritoComponent implements OnInit {

  productos: any;
  cupon: any;
  valorDescuento: any = 0;
  porcentajeDescuento: any = 0;
  isMobile: boolean = false;

  @Input()
  public pedido: POSPedido;
  rangoPreciosActual1: any;
  precioproducto: any;
  preciosAdiciones: any;
  preciosPreferencias: any;

  constructor(private carsingleton: CartSingletonService, private service: VentasService, private toastrService: ToastrService) { }
  
  ngOnInit(): void {
    this.refreshCartWithProducts();
    this.isMobile = window.innerWidth < 768;
    window.addEventListener('resize', () => {
      this.isMobile = window.innerWidth < 768;
    });
  }

  refreshCartWithProducts(): void {
    // this.carsingleton.setProductInCart();
    this.carsingleton.productInCartChanges$.subscribe((data) => {
      this.productos = data;
      this.productos = [...this.productos];
    });
  }
  

  removeThisProduct(producto: any) {
    this.carsingleton.removeProduct(producto);
    // this.refreshCartWithProducts();
  }
  getTotalProductPriceInCart() {
    let total = 0;
    this.productos.forEach((producto: any) => {
      const preciosAdiciones = producto.configuracion.adiciones.reduce((acumulador1, producto) => {
        return acumulador1 + (producto.referencia.precioTotal * producto.cantidad);
      }, 0);
      const preciosPreferencias = producto.configuracion.preferencias.reduce((acumulador2, producto) => {
        return acumulador2 + producto.precioTotalConIva;
      }, 0);
      let precioproducto = producto.producto?.precio?.precioUnitarioConIva;
      if (escalasVivas(producto.producto.precio).length > 0 ) {
        const rangoActual = escalasVivas(producto.producto.precio).find(x =>
          parseInt(producto.cantidad) >= x.numeroUnidadesInicial && parseInt(producto.cantidad) <= x.numeroUnidadesLimite
        );
        if (rangoActual) {
          precioproducto = rangoActual.valorUnitarioPorVolumenConIVA;
        }
      }
      total += (precioproducto + preciosAdiciones + preciosPreferencias) * producto.cantidad;
    });

    return total;
  }

  checkPriceScale(itemCarrito: any) {
    if (escalasVivas(itemCarrito.producto.precio).length > 0) {
      const rangoActual = escalasVivas(itemCarrito.producto.precio).find(x =>
        parseInt(itemCarrito.cantidad) >= x.numeroUnidadesInicial && parseInt(itemCarrito.cantidad) <= x.numeroUnidadesLimite
      );
      if (rangoActual) {
        return rangoActual.valorUnitarioPorVolumenConIVA;
      }
    }
    return itemCarrito.producto?.precio?.precioUnitarioConIva;
  }

  checkAditionPrice(item){
    return item.configuracion?.adiciones.some(adicion => adicion.precioTotalConIva !== 0)
  }
  checkPreferencePrice(item){
    return item.configuracion?.preferencias.some(adicion => adicion.precioTotalConIva !== 0)
  }
  getTotalProductPriceWithDescountInCart() {
    let total = 0;
    this.productos.forEach((producto: any) => {
      this.preciosAdiciones = producto.configuracion.adiciones.reduce((acumulador1, producto) => {
        return acumulador1 + (producto.referencia.precioTotal * producto.cantidad);
      }, 0);
      this.preciosPreferencias = producto.configuracion.preferencias.reduce((acumulador2, producto) => {
        return acumulador2 + producto.precioTotalConIva;
      }, 0);
      if (escalasVivas(producto.producto.precio).length > 0) {
        escalasVivas(producto.producto.precio).map(x => {
          if (parseInt(producto.cantidad) >= x.numeroUnidadesInicial && parseInt(producto.cantidad) <= x.numeroUnidadesLimite) {
            this.precioproducto = x.valorUnitarioPorVolumenConIVA

          }else{
            this.precioproducto = producto.producto?.precio?.precioUnitarioConIva
          }
        })
      } else {
        this.precioproducto = producto.producto?.precio?.precioUnitarioConIva
      }
      total += (this.precioproducto + this.preciosAdiciones + this.preciosPreferencias) * producto.cantidad;
    });

    return total - this.valorDescuento;
  }

  menosCantidad(itemCarrito: any) {
    if (itemCarrito.cantidad > itemCarrito?.producto?.disponibilidad?.cantidadMinVenta) {
      itemCarrito.cantidad--;
      localStorage.setItem("carrito", JSON.stringify(this.productos));
      // this.carsingleton.setProductInCart();

      this.refreshCartWithProducts();
      const rangoActual = escalasVivas(itemCarrito.producto.precio).find(x =>
        itemCarrito.cantidad >= x.numeroUnidadesInicial && itemCarrito.cantidad <= x.numeroUnidadesLimite
      );
      if (rangoActual.numeroUnidadesInicial && this.rangoPreciosActual1?.numeroUnidadesInicial != rangoActual.numeroUnidadesInicial) {
        this.toastrService.show('<p class="mb-0 mt-1">Cambio Rango de precio!</p>', '', { closeButton: true, enableHtml: true, positionClass: 'toast-bottom-right', timeOut: 1000 });

        // Actualizar el rango de precios actual
        this.rangoPreciosActual1 = rangoActual;
      }

     


    }
  }
  
  masCantidad(producto: any) {
    producto.cantidad++;
    localStorage.setItem("carrito", JSON.stringify(this.productos));
    // this.carsingleton.setProductInCart();
    this.refreshCartWithProducts();
    const rangoActual = escalasVivas(producto.producto.precio).find(x =>
      producto.cantidad >= x.numeroUnidadesInicial && producto.cantidad <= x.numeroUnidadesLimite
    );
    if (rangoActual.numeroUnidadesInicial && this.rangoPreciosActual1?.numeroUnidadesInicial !== rangoActual.numeroUnidadesInicial) {
      this.toastrService.show('<p class="mb-0 mt-1">Cambio rango de precio!</p>', '', { closeButton: true, enableHtml: true, positionClass: 'toast-bottom-right', timeOut: 1000 });

      // Actualizar el rango de precios actual
      this.rangoPreciosActual1 = rangoActual;
    }
  }

  async validarCuponYAplica() {
    const context = this
    this.service.validateCupon({ code: this.cupon }).subscribe({
      next(value) {
        if (value.lenght == 0) {
          Swal.fire({
            icon: 'error',
            title: 'Oops...',
            text: 'Cupon no valido',
          })
          return;
        }

        context.valorDescuento = 0;
        context.porcentajeDescuento = parseInt(value[0]?.valor);
        context.pedido.porceDescuento = context.porcentajeDescuento;
        context.valorDescuento = context.getTotalProductPriceInCart() * context.porcentajeDescuento / 100;
      },
      error(err) {
        Swal.fire({

        })
      },
    })
  }

}
