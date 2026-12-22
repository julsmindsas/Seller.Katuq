import { Component, OnInit } from '@angular/core';
import Swal from 'sweetalert2';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { colorDeAvatar, inicialDe } from '../../compras/compras-avatar';
import { leerErrorInventario } from 'src/app/shared/utils/error-inventario';
import {
  InventarioService,
  LineaOrdenCompra,
  OrdenCompra,
  Proveedor,
} from '../../../shared/services/inventarios/inventario.service';
import { Bodega } from '../../../shared/models/inventarios/bodega.model';

interface LineaNueva {
  productoId: string;
  referencia: string;
  descripcion: string;
  cantidad: number;
  costoUnitario: number;
  /** Porcentaje. Solo cuenta para lo que va a facturar el proveedor. */
  ivaPct: number;
  /** El costo salió de lo que cobra el proveedor elegido (D-875), no lo escribió la persona. */
  delProveedor?: boolean;
  /** Lo que tenía antes de tomar el del proveedor, para volver si se cambia de proveedor. */
  antes?: { costoUnitario: number; ivaPct: number };
}

/**
 * Órdenes de compra: recibir contra algo, no contra nada.
 *
 * Sin orden no hay forma de saber si el proveedor mandó completo, quedó
 * debiendo o mandó de más. La pantalla mantiene separadas las dos cosas que la
 * gente confunde: anotar lo que llegó (la orden) y meterlo al inventario (la
 * entrada de stock). Aquí se hacen las dos, pero cada una por su vía.
 */
@Component({
  selector: 'app-ordenes-compra',
  templateUrl: './ordenes-compra.component.html',
  styleUrls: ['./ordenes-compra.component.scss'],
})
export class OrdenesCompraComponent implements OnInit {
  cargando = false;
  guardando = false;
  error: string | null = null;

  bodegas: Bodega[] = [];
  bodegaSeleccionada = '';
  soloPendientes = true;

  ordenes: OrdenCompra[] = [];
  orden: OrdenCompra | null = null;

  /** Subiendo la factura del proveedor (D-873). */
  subiendoFactura = false;

  // Formulario de orden nueva
  creando = false;
  /** Del maestro. Si está vacío se puede escribir el nombre a mano, como antes. */
  proveedores: Proveedor[] = [];
  proveedorId = '';
  proveedorNombre = '';
  proveedorNit = '';
  /** Lo que cobra el proveedor elegido por cada producto (D-875). */
  private condiciones = new Map<string, { costo: number; iva: number | null }>();
  observaciones = '';
  /** Lo que cuesta traer la mercancía. Va al costo del producto, prorrateado. */
  flete: number | null = null;
  otrosCostos: number | null = null;
  lineasNuevas: LineaNueva[] = [];

  busquedaProducto = '';
  resultados: any[] = [];
  buscando = false;

  /** Cantidades que el operario dice que llegaron, por producto. */
  recepcion: { [productoId: string]: number | null } = {};

  /**
   * Llave de cada intento de recibir o devolver, por orden y cantidades. Se conserva hasta que
   * sale bien: repetir lo mismo después de un error reusa la llave y el servidor no lo hace dos
   * veces. Cambiar las cantidades es otro acto y lleva otra llave.
   */
  private intentosPendientes = new Map<string, string>();

  constructor(private inventarioService: InventarioService, private features: CompanyFeaturesService) {}

  private llaveDeIntento(
    accion: 'recibir' | 'devolver',
    ordenId: string,
    lineas: { productoId: string; cantidad: number }[],
  ): { clave: string; valor: string } {
    const firma = lineas
      .map((l) => `${l.productoId}:${l.cantidad}`)
      .sort()
      .join('|');
    const clave = `${accion}|${ordenId}|${firma}`;
    let valor = this.intentosPendientes.get(clave);
    if (!valor) {
      valor = `${accion}-${ordenId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      this.intentosPendientes.set(clave, valor);
    }
    return { clave, valor };
  }

  /** Mismo avatar que en el resto de las listas de Katuq. */
  inicial = inicialDe;
  colorAvatar = colorDeAvatar;

  /** Estado de la orden como par semántico, no como color suelto. */
  pillDeEstado(estado: string): string {
    switch (estado) {
      case 'recibida': return 'kc-pill--ok';
      case 'parcial': return 'kc-pill--warn';
      case 'anulada': return 'kc-pill--slate';
      // Borrador (Qué comprar → Generar órdenes de compra): trabajo por revisar, todavía no se le pidió al proveedor.
      case 'borrador': return 'kc-pill--accent';
      default: return 'kc-pill--info';
    }
  }

  ngOnInit(): void {
    // El maestro es opcional para no bloquear a quien todavía no lo llenó: si
    // está vacío, la orden se crea escribiendo el nombre como se hacía antes.
    this.inventarioService.listarProveedores().subscribe({
      next: (r) => { this.proveedores = r.proveedores || []; },
      error: () => { this.proveedores = []; },
    });

    this.inventarioService.getBodegas().subscribe({
      next: (bodegas) => {
        this.bodegas = (bodegas || []).filter((b: any) => b?.idBodega);
        // Ticket 1469: antes arrancaba en la primera bodega (por ejemplo «En tránsito») y escondía órdenes.
        this.bodegaSeleccionada = this.bodegaPedidaEnLaUrl() || this.bodegaRecordada();
        this.cargar();
      },
      error: () => {
        this.error = 'No se pudieron cargar las bodegas.';
      },
    });
  }

  cargar(): void {
    this.cargando = true;
    this.inventarioService
      .listarOrdenesCompra({ bodega: this.bodegaSeleccionada || undefined, pendientes: this.soloPendientes })
      .subscribe({
        next: (respuesta) => {
          this.ordenes = respuesta.ordenes || [];
          this.cargando = false;
        },
        error: (err) => {
          this.error = err?.error?.message || 'No se pudieron cargar las órdenes.';
          this.cargando = false;
        },
      });
  }

  /** La factura quedó en esa orden: se abre para ver la cuenta y recibir. El proveedor pudo ser nuevo. */
  alGuardarFactura({ id, recibir }: { id: string; recibir: boolean }): void {
    this.subiendoFactura = false;
    this.inventarioService.listarProveedores().subscribe({ next: (r) => { this.proveedores = r.proveedores || []; }, error: () => {} });
    this.abrirOrden(id, recibir);
  }

  // ---------- crear ----------

  buscarProducto(): void {
    const termino = this.busquedaProducto.trim();
    if (termino.length < 2) {
      this.resultados = [];
      return;
    }
    this.buscando = true;
    this.inventarioService.buscarProductosQuick(termino, 15).subscribe({
      next: (respuesta: any) => {
        this.resultados = respuesta?.productos || respuesta || [];
        this.buscando = false;
      },
      error: () => {
        this.resultados = [];
        this.buscando = false;
      },
    });
  }

  agregarLinea(producto: any): void {
    const productoId = producto.id || producto.cd || producto.productoId;
    if (!productoId) return;

    if (this.lineasNuevas.some((l) => l.productoId === productoId)) {
      Swal.fire('Ya está', 'Ese producto ya está en la orden.', 'info');
      return;
    }

    this.lineasNuevas.push({
      productoId,
      referencia: producto.referencia || producto.identificacion?.referencia || '',
      descripcion: producto.titulo || producto.nombre || producto.identificacion?.titulo || '',
      cantidad: 1,
      costoUnitario: Number(producto.costoUnitario || producto.precio?.costoUnitario || 0),
      // Arranca en cero: poner 19% por defecto haría que la orden diga que el
      // proveedor va a cobrar un IVA que quizá no cobra.
      ivaPct: 0,
    });
    this.usarCostosDelProveedor();

    this.busquedaProducto = '';
    this.resultados = [];
  }

  quitarLinea(productoId: string): void {
    this.lineasNuevas = this.lineasNuevas.filter((l) => l.productoId !== productoId);
  }

  get subtotalNuevo(): number {
    return this.lineasNuevas.reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0), 0);
  }

  get ivaNuevo(): number {
    return this.lineasNuevas.reduce(
      (s, l) => s + (Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0) * ((Number(l.ivaPct) || 0) / 100),
      0,
    );
  }

  get adicionalesNuevos(): number {
    return (Number(this.flete) || 0) + (Number(this.otrosCostos) || 0);
  }

  /** Lo que va a facturar el proveedor: mercancía + IVA + lo que costó traerla. */
  get totalNuevo(): number {
    return this.subtotalNuevo + this.ivaNuevo + this.adicionalesNuevos;
  }

  /** Al escoger del maestro, el nombre y el NIT se llenan solos. */
  alEscogerProveedor(): void {
    this.cargarCondiciones();
    const proveedor = this.proveedores.find((p) => p.id === this.proveedorId);
    if (!proveedor) return;
    this.proveedorNombre = proveedor.nombre;
    this.proveedorNit = proveedor.nit || '';
  }

  /** Los costos registrados para el proveedor elegido. Sin Compras V2 o sin permiso de costos, la orden sigue como siempre. */
  private cargarCondiciones(): void {
    const id = this.proveedorId;
    this.condiciones = new Map();
    this.usarCostosDelProveedor();
    if (!id || !this.features.isEnabled('comprasV2')) return;
    this.inventarioService.productosConProveedores({ proveedorId: id, limite: 5000 }).subscribe({
      next: (r) => {
        if (this.proveedorId !== id) return;
        for (const f of r.filas || []) {
          const p = [f.principal, ...f.secundarios].find((x) => x?.proveedorId === id);
          if (p && Number(p.costoCompra) > 0) this.condiciones.set(f.productoId, { costo: Number(p.costoCompra), iva: p.ivaCompra ?? null });
        }
        this.usarCostosDelProveedor();
      },
      error: () => { /* la orden se puede crear igual, con el costo del producto */ },
    });
  }

  /** Pone en cada línea lo que cobra el proveedor. Lo que la persona ya escribió a mano no se toca. */
  private usarCostosDelProveedor(): void {
    for (const l of this.lineasNuevas) {
      if (l.antes && !l.delProveedor) continue;
      if (l.delProveedor && l.antes) { l.costoUnitario = l.antes.costoUnitario; l.ivaPct = l.antes.ivaPct; l.delProveedor = false; l.antes = undefined; }
      const c = this.condiciones.get(l.productoId);
      if (!c) continue;
      l.antes = { costoUnitario: l.costoUnitario, ivaPct: l.ivaPct };
      l.costoUnitario = c.costo;
      if (c.iva !== null) l.ivaPct = c.iva;
      l.delProveedor = true;
    }
  }

  /** La persona cambió el costo o el IVA: esa línea ya no se vuelve a llenar sola. */
  escritoAMano(l: LineaNueva): void {
    l.delProveedor = false;
    l.antes = { costoUnitario: l.costoUnitario, ivaPct: l.ivaPct };
  }

  crearOrden(): void {
    // Ticket 1469: con «Todas las bodegas» hay que decir cuál recibe la mercancía.
    if (!this.bodegaSeleccionada) {
      Swal.fire('Falta la bodega', 'Escoja arriba la bodega que va a recibir la mercancía.', 'warning');
      return;
    }
    if (!this.proveedorNombre.trim()) {
      Swal.fire('Falta el proveedor', 'Escriba a quién se le compró.', 'warning');
      return;
    }
    if (this.lineasNuevas.length === 0) {
      Swal.fire('Orden vacía', 'Agregue al menos un producto.', 'warning');
      return;
    }

    this.guardando = true;
    this.inventarioService
      .crearOrdenCompra({
        proveedor: { nombre: this.proveedorNombre.trim(), nit: this.proveedorNit.trim() || undefined },
        proveedorId: this.proveedorId || undefined,
        flete: Number(this.flete) || 0,
        otrosCostos: Number(this.otrosCostos) || 0,
        bodega: this.bodegaSeleccionada,
        lineas: this.lineasNuevas.map((l) => ({
          productoId: l.productoId,
          referencia: l.referencia || undefined,
          descripcion: l.descripcion || undefined,
          cantidad: Number(l.cantidad),
          costoUnitario: Number(l.costoUnitario) || 0,
          ivaPct: Number(l.ivaPct) || 0,
        })),
        observaciones: this.observaciones.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.guardando = false;
          this.cancelarCreacion();
          this.cargar();
          Swal.fire({ icon: 'success', title: 'Orden creada', timer: 1600, showConfirmButton: false });
        },
        error: (err) => {
          this.guardando = false;
          Swal.fire('Error', err?.error?.message || 'No se pudo crear la orden.', 'error');
        },
      });
  }

  /** Lo que el proveedor mandó de más. Se ve, igual que facturar de más. */
  excedenteDe(linea: LineaOrdenCompra): number {
    return Math.max((Number(linea.recibido) || 0) - (Number(linea.cantidad) || 0), 0);
  }

  /**
   * Devuelve mercancía al proveedor en un solo paso del servidor: sale del inventario y se
   * anota contra la orden juntos. Si en la bodega no hay lo que se quiere devolver, no se hace
   * nada y se dice cuánto hay.
   */
  async devolverAlProveedor(): Promise<void> {
    if (!this.orden) return;

    const conRecibido = this.orden.lineas.filter(
      (l) => (Number(l.recibido) || 0) - (Number(l.devuelto) || 0) > 0,
    );
    if (conRecibido.length === 0) {
      Swal.fire('Nada que devolver', 'De esta orden no ha llegado mercancía.', 'info');
      return;
    }

    const opciones = conRecibido
      .map((l) => {
        const disponible = (Number(l.recibido) || 0) - (Number(l.devuelto) || 0);
        return `<div style="display:flex;gap:8px;align-items:center;margin:6px 0">
          <span style="flex:1;text-align:left">${l.referencia || l.productoId}
            <small style="color:#6E6A8A"> (llegaron ${disponible})</small></span>
          <input id="dev-${l.productoId}" type="number" min="0" max="${disponible}"
                 class="swal2-input" style="width:90px;margin:0" placeholder="0">
        </div>`;
      })
      .join('');

    const { value: datos } = await Swal.fire({
      title: 'Devolver al proveedor',
      html: opciones + '<input id="dev-motivo" class="swal2-input" placeholder="Motivo (averiado, no conforme…)">',
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Devolver',
      cancelButtonText: 'Cancelar',
      preConfirm: () => {
        const devueltas = conRecibido
          .map((l) => ({
            productoId: l.productoId,
            cantidad: Number((document.getElementById(`dev-${l.productoId}`) as HTMLInputElement)?.value) || 0,
          }))
          .filter((d) => d.cantidad > 0);

        if (devueltas.length === 0) {
          Swal.showValidationMessage('Escriba cuántas unidades devuelve');
          return false;
        }
        return {
          devueltas,
          motivo: (document.getElementById('dev-motivo') as HTMLInputElement)?.value?.trim() || '',
        };
      },
    });

    if (!datos) return;

    this.guardando = true;
    const llave = this.llaveDeIntento('devolver', this.orden.id, datos.devueltas);

    this.inventarioService.devolverOrden(this.orden.id, datos.devueltas, datos.motivo, llave.valor).subscribe({
      next: (resp: any) => {
        this.guardando = false;
        this.intentosPendientes.delete(llave.clave);
        this.abrirOrden(this.orden!.id);
        Swal.fire({
          icon: 'success',
          title: resp?.duplicado ? 'Esta devolución ya estaba registrada' : 'Devolución registrada',
          timer: 1600,
          showConfirmButton: false,
        });
      },
      error: (err) => {
        this.guardando = false;
        const leido = leerErrorInventario(err);
        Swal.fire({
          icon: 'error',
          title: 'No se hizo la devolución',
          html:
            (leido.motivo || err?.error?.message || 'No se pudo registrar la devolución.') +
            '<p class="text-muted mb-0">No salió nada del inventario ni se anotó la orden.</p>',
          confirmButtonColor: '#5F3FE0',
        });
      },
    });
  }


  /** A quién y a cómo se le ha comprado este producto. */
  verPrecios(linea: LineaOrdenCompra): void {
    this.inventarioService.preciosDeProducto(linea.productoId).subscribe({
      next: (datos) => {
        if (datos.proveedores.length === 0) {
          Swal.fire('Sin historia', 'Este producto no se le ha comprado a nadie todavía.', 'info');
          return;
        }

        const filas = datos.proveedores
          .map(
            (p, i) => `<tr>
              <td style="text-align:left;padding:6px 8px">${i === 0 && datos.resumen.comparable ? '⭐ ' : ''}${p.proveedor}</td>
              <td style="text-align:right;padding:6px 8px">$${p.ultimoCosto.toLocaleString('es-CO')}</td>
              <td style="text-align:right;padding:6px 8px;color:#6E6A8A">${p.compras}</td>
            </tr>`,
          )
          .join('');

        Swal.fire({
          title: linea.referencia || 'Precios de compra',
          html:
            `<table style="width:100%;font-size:13px"><thead><tr>
               <th style="text-align:left;padding:6px 8px">Proveedor</th>
               <th style="text-align:right;padding:6px 8px">Último precio</th>
               <th style="text-align:right;padding:6px 8px">Compras</th>
             </tr></thead><tbody>${filas}</tbody></table>` +
            (datos.resumen.comparable
              ? `<p style="margin-top:12px;font-size:13px">Comprarle a ${datos.resumen.masCaro?.proveedor} en vez de a
                 ${datos.resumen.masBarato?.proveedor} cuesta
                 <strong>$${datos.resumen.diferencia.toLocaleString('es-CO')} más por unidad</strong>
                 (${Math.round(datos.resumen.diferenciaPct)}%).</p>`
              : '<p style="margin-top:12px;font-size:13px;color:#6E6A8A">Un solo proveedor: no hay con qué comparar.</p>'),
          width: 560,
          confirmButtonColor: '#5F3FE0',
        });
      },
      error: (err) => Swal.fire('Error', err?.error?.message || 'No se pudieron consultar los precios.', 'error'),
    });
  }

  /**
   * Manda la orden al proveedor por WhatsApp. Hoy se dicta por teléfono: el
   * texto lleva lo que se pide, para que no haya que repetirlo.
   */
  enviarPorWhatsapp(): void {
    if (!this.orden) return;

    const proveedor = this.proveedores.find((p) => p.id === this.orden?.proveedorId);
    const lineas = this.orden.lineas
      .map((l) => `• ${l.cantidad} x ${l.referencia || l.productoId}${l.descripcion ? ' — ' + l.descripcion : ''}`)
      .join('\n');

    const texto =
      `Orden de compra\n${this.orden.proveedor?.nombre || ''}\n\n${lineas}\n\n` +
      `Total: ${(this.orden.total || 0).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })}\n` +
      `Entregar en: ${this.nombreBodega(this.orden.idBodega)}`;

    // Sin teléfono, wa.me abre el selector de contacto en vez de fallar.
    const telefono = String(proveedor?.telefono || '').replace(/\D/g, '');
    window.open(`https://wa.me/${telefono}?text=${encodeURIComponent(texto)}`, '_blank');
  }

  /** Anota un pago al proveedor. No mueve inventario ni cambia la factura. */
  async registrarPago(): Promise<void> {
    if (!this.orden) return;

    const porPagar = this.orden.cuenta?.porPagar || 0;
    const { value: datos } = await Swal.fire({
      title: 'Pago al proveedor',
      html:
        `<input id="p-val" type="number" class="swal2-input" placeholder="Valor pagado" value="${porPagar > 0 ? porPagar : ''}">` +
        '<input id="p-med" class="swal2-input" placeholder="Medio (transferencia, efectivo…)">' +
        '<input id="p-fac" class="swal2-input" placeholder="Factura (opcional — vacío = anticipo)">',
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Anotar pago',
      cancelButtonText: 'Cancelar',
      preConfirm: () => {
        const valor = Number((document.getElementById('p-val') as HTMLInputElement)?.value);
        if (!valor || valor <= 0) { Swal.showValidationMessage('El valor debe ser mayor que cero'); return false; }
        return {
          valor,
          medio: (document.getElementById('p-med') as HTMLInputElement)?.value?.trim() || null,
          factura: (document.getElementById('p-fac') as HTMLInputElement)?.value?.trim() || null,
          fecha: new Date().toISOString().slice(0, 10),
        };
      },
    });

    if (!datos) return;

    this.guardando = true;
    this.inventarioService.registrarPagoOrden(this.orden.id, datos).subscribe({
      next: () => {
        this.guardando = false;
        this.abrirOrden(this.orden!.id);
        Swal.fire({ icon: 'success', title: 'Pago anotado', timer: 1500, showConfirmButton: false });
      },
      error: (err) => {
        this.guardando = false;
        Swal.fire('No se pudo anotar', err?.error?.message || 'Revise el valor.', 'error');
      },
    });
  }

  /** Anota la factura del proveedor. No mueve inventario ni paga nada. */
  async registrarFactura(): Promise<void> {
    if (!this.orden) return;

    const { value: datos } = await Swal.fire({
      title: 'Factura del proveedor',
      html:
        '<input id="f-num" class="swal2-input" placeholder="Número de factura">' +
        '<input id="f-val" type="number" class="swal2-input" placeholder="Valor facturado">',
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Anotar factura',
      cancelButtonText: 'Cancelar',
      preConfirm: () => {
        const numero = (document.getElementById('f-num') as HTMLInputElement)?.value?.trim();
        const valor = Number((document.getElementById('f-val') as HTMLInputElement)?.value);
        if (!numero) { Swal.showValidationMessage('La factura necesita su número'); return false; }
        if (!valor || valor <= 0) { Swal.showValidationMessage('El valor debe ser mayor que cero'); return false; }
        return { numero, valor };
      },
    });

    if (!datos) return;

    this.guardando = true;
    this.inventarioService.registrarFacturaOrden(this.orden.id, datos).subscribe({
      next: () => {
        this.guardando = false;
        this.abrirOrden(this.orden!.id);
        Swal.fire({ icon: 'success', title: 'Factura anotada', timer: 1500, showConfirmButton: false });
      },
      error: (err) => {
        this.guardando = false;
        Swal.fire('No se pudo anotar', err?.error?.message || 'Revise el número y el valor.', 'error');
      },
    });
  }

  cancelarCreacion(): void {
    this.creando = false;
    this.proveedorId = '';
    this.proveedorNombre = '';
    this.proveedorNit = '';
    this.observaciones = '';
    this.flete = null;
    this.otrosCostos = null;
    this.lineasNuevas = [];
    this.condiciones = new Map();
    this.busquedaProducto = '';
    this.resultados = [];
  }

  // ---------- recibir ----------

  /** `todoLlego` deja puestas las cantidades pendientes: solo falta confirmar que entren al inventario. */
  abrirOrden(id: string, todoLlego = false): void {
    this.cargando = true;
    this.inventarioService.obtenerOrdenCompra(id).subscribe({
      next: (orden) => {
        this.orden = orden;
        this.recepcion = {};
        this.cargando = false;
        if (todoLlego) { this.llenarPendientes(); this.recibir(true); }
      },
      error: (err) => {
        this.error = err?.error?.message || 'No se pudo abrir la orden.';
        this.cargando = false;
      },
    });
  }

  cerrarDetalle(): void {
    this.orden = null;
    this.recepcion = {};
    this.cargar();
  }

  pendienteDe(linea: LineaOrdenCompra): number {
    return Math.max(Number(linea.cantidad) - Number(linea.recibido), 0);
  }

  /** Marca de un golpe todo lo que falta: lo normal es que llegue completo. */
  llenarPendientes(): void {
    if (!this.orden) return;
    for (const linea of this.orden.lineas) {
      const pendiente = this.pendienteDe(linea);
      if (pendiente > 0) this.recepcion[linea.productoId] = pendiente;
    }
  }

  get hayAlgoQueRecibir(): boolean {
    return Object.values(this.recepcion).some((v) => Number(v) > 0);
  }

  /**
   * Un solo paso en el servidor: entra el stock, queda el movimiento y se anota la orden
   * juntos. Si algo falla no queda nada a medias. La llave del intento se conserva hasta que
   * salga bien: si el usuario reintenta lo mismo después de un error de red, el servidor
   * reconoce la llave y no ingresa dos veces.
   */
  /** `yaConfirmo`: la persona acaba de decir que llegó todo; no se le pregunta otra vez. */
  async recibir(yaConfirmo = false): Promise<void> {
    if (!this.orden) return;

    const recibidas = Object.entries(this.recepcion)
      .map(([productoId, cantidad]) => ({ productoId, cantidad: Number(cantidad) || 0 }))
      .filter((r) => r.cantidad > 0);

    if (recibidas.length === 0) {
      Swal.fire('Nada que recibir', 'Escriba cuántas unidades llegaron.', 'info');
      return;
    }

    const confirmacion = yaConfirmo ? { isConfirmed: true } : await Swal.fire({
      title: `¿Ingresar ${recibidas.length} productos?`,
      text: 'Entra al inventario de la bodega y queda anotado contra esta orden.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, recibir',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmacion.isConfirmed) return;

    this.guardando = true;
    const llave = this.llaveDeIntento('recibir', this.orden.id, recibidas);

    this.inventarioService.recibirOrden(this.orden.id, recibidas, llave.valor).subscribe({
      next: (resp: any) => {
        this.guardando = false;
        this.intentosPendientes.delete(llave.clave);
        const sinCosto = resp?.costos?.error === 'COSTO_NO_GUARDADO';
        Swal.fire({
          icon: sinCosto ? 'warning' : 'success',
          title: resp?.duplicado ? 'Esta recepción ya estaba registrada' : 'Mercancía recibida',
          text: sinCosto ? 'La mercancía entró, pero el costo de los productos no se actualizó. Revíselo en Lista de precios.' : undefined,
          timer: sinCosto ? undefined : 1800,
          showConfirmButton: sinCosto,
          confirmButtonColor: '#5F3FE0',
        });
        this.abrirOrden(this.orden!.id);
      },
      error: (err) => {
        this.guardando = false;
        const leido = leerErrorInventario(err);
        Swal.fire({
          icon: leido.esNoInventariable ? 'warning' : 'error',
          title: leido.esNoInventariable ? 'Un producto no lleva inventario' : 'No se recibió la mercancía',
          html:
            (leido.motivo || err?.error?.message || 'No se pudo registrar la recepción.') +
            '<p class="text-muted mb-0">No entró nada al inventario ni se anotó la orden. Puede intentarlo de nuevo.</p>',
          confirmButtonColor: '#5F3FE0',
        });
      },
    });
  }


  /** Un borrador pasa a orden abierta: ya se le pide al proveedor. No mueve inventario. */
  confirmarBorrador(): void {
    if (!this.orden) return;
    const id = this.orden.id;
    Swal.fire({
      title: '¿Confirmar esta orden?',
      text: 'Deja de ser borrador y pasa a pedida. Todavía no entra nada al inventario: eso pasa cuando se reciba.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, confirmar',
      cancelButtonText: 'Volver',
      confirmButtonColor: '#5F3FE0',
    }).then((resultado) => {
      if (!resultado.isConfirmed) return;
      this.guardando = true;
      this.inventarioService.confirmarBorradorOrden(id).subscribe({
        next: () => {
          this.guardando = false;
          Swal.fire({ icon: 'success', title: 'Orden confirmada', timer: 1500, showConfirmButton: false });
          this.abrirOrden(id);
        },
        error: (err) => {
          this.guardando = false;
          Swal.fire('Error', err?.error?.message || 'No se pudo confirmar.', 'error');
        },
      });
    });
  }

  anular(): void {
    if (!this.orden) return;
    Swal.fire({
      title: '¿Anular esta orden?',
      text: 'Queda registrada como anulada. El inventario ya recibido no se toca.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, anular',
      cancelButtonText: 'Volver',
    }).then((resultado) => {
      if (!resultado.isConfirmed || !this.orden) return;
      this.inventarioService.anularOrdenCompra(this.orden.id).subscribe({
        next: () => this.cerrarDetalle(),
        error: (err) => Swal.fire('Error', err?.error?.message || 'No se pudo anular.', 'error'),
      });
    });
  }


  /**
   * Bodega pedida en la dirección (?bodega=BOD-001). Sirve para llegar desde
   * la lista de bodegas ya enfocado en una, sin volver a escogerla.
   */
  /** Ticket 1469: recuerda la última bodega elegida (por empresa, en este navegador). */
  alCambiarBodega(): void {
    try { localStorage.setItem(this.claveBodega(), this.bodegaSeleccionada || ''); } catch (_) { /* sin almacenamiento */ }
    this.cargar();
  }

  verTodasLasBodegas(): void {
    this.bodegaSeleccionada = '';
    this.alCambiarBodega();
  }

  private bodegaRecordada(): string {
    try {
      const guardada = localStorage.getItem(this.claveBodega()) || '';
      return this.bodegas.some((b: any) => b.idBodega === guardada) ? guardada : '';
    } catch (_) { return ''; }
  }

  private claveBodega(): string {
    let empresa = '';
    try { empresa = JSON.parse(localStorage.getItem('user') || '{}')?.company || ''; } catch (_) { /* sin sesión */ }
    return `katuq.ordenesCompra.bodega.${empresa}`;
  }

  private bodegaPedidaEnLaUrl(): string {
    const pedida = new URLSearchParams(window.location.search).get('bodega') || '';
    return this.bodegas.some((b: any) => b.idBodega === pedida) ? pedida : '';
  }

  nombreBodega(idBodega: string): string {
    const bodega = this.bodegas.find((b: any) => b.idBodega === idBodega);
    return (bodega as any)?.nombre || idBodega;
  }

}
