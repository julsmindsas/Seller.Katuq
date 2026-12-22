import { Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { Subject, Subscription, of } from 'rxjs';
import { catchError, debounceTime, switchMap } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { FacturaCompraLeida, InventarioService, ProductoReconocido, Proveedor } from '../../../../shared/services/inventarios/inventario.service';
import { Bodega } from '../../../../shared/models/inventarios/bodega.model';
import { LineaRevision, TotalesRevision, costoPorUnidad, diferencia, lineasParaRevisar, loQueFalta, totales } from './factura-compra.logica';

const MAX_BYTES = 8 * 1024 * 1024;
/** Lado mayor de una foto antes de enviarla: se lee bien y pesa poco con datos móviles. */
const LADO_MAXIMO = 2200;

/**
 * Subir la factura del proveedor (D-873): Katuq la lee, la persona la revisa y queda la compra con
 * su cuenta por pagar. No mueve inventario, no crea productos y no cambia precios de venta.
 */
@Component({
  selector: 'app-factura-compra',
  templateUrl: './factura-compra.component.html',
  styleUrls: ['../ordenes-compra.component.scss', './factura-compra.component.scss'],
})
export class FacturaCompraComponent implements OnDestroy {
  @Input() bodegas: Bodega[] = [];
  @Input() proveedores: Proveedor[] = [];
  @Input() bodega = '';
  /** La orden que quedó con la factura; `recibir` = la mercancía ya llegó y se quiere ingresar ahora. */
  @Output() guardada = new EventEmitter<{ id: string; recibir: boolean }>();
  @Output() cancelar = new EventEmitter<void>();

  paso: 'subir' | 'leyendo' | 'revisar' = 'subir';
  error = '';
  nombreArchivo = '';
  guardando = false;
  arrastrando = false;

  leida: FacturaCompraLeida | null = null;
  /** Fija mientras se revisa: si cambiara en cada pintada, el selector perdería lo escogido. */
  opcionesProveedor: { id: string; nombre: string }[] = [];
  proveedorId = '';
  proveedorNombre = '';
  proveedorNit = '';
  numero = '';
  fecha = '';
  vence = '';
  total: number | null = null;
  flete: number | null = null;
  ordenId = '';
  lineas: LineaRevision[] = [];

  private lectura?: Subscription;
  private busquedas = new Subject<LineaRevision>();
  private resultados: Subscription;

  readonly costo = costoPorUnidad;

  constructor(private inventario: InventarioService) {
    this.resultados = this.busquedas.pipe(
      debounceTime(250),
      switchMap((linea) => {
        const termino = linea.busqueda.trim();
        if (termino.length < 2) return of({ linea, productos: [] as any[] });
        return this.inventario.buscarProductosQuick(termino, 12).pipe(
          catchError(() => of([])),
          switchMap((r: any) => of({ linea, productos: (r?.productos || r?.products || r || []) as any[] })),
        );
      }),
    ).subscribe(({ linea, productos }) => {
      linea.resultados = (Array.isArray(productos) ? productos : []).map((p) => ({
        productoId: p.id || p.cd || p.productoId,
        referencia: p.referencia || p.identificacion?.referencia || null,
        nombre: p.titulo || p.nombre || p.crearProducto?.titulo || p.identificacion?.titulo || null,
      })).filter((p) => !!p.productoId);
    });
  }

  ngOnDestroy(): void {
    this.lectura?.unsubscribe();
    this.resultados.unsubscribe();
  }

  // ---------- subir ----------

  alEscoger(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (archivo) this.leer(archivo);
  }

  alSoltar(evento: DragEvent): void {
    evento.preventDefault();
    this.arrastrando = false;
    const archivo = evento.dataTransfer?.files?.[0];
    if (archivo) this.leer(archivo);
  }

  async leer(archivo: File): Promise<void> {
    this.error = '';
    this.nombreArchivo = archivo.name;
    this.paso = 'leyendo';
    let contenido = '';
    try {
      contenido = await this.prepararArchivo(archivo);
    } catch (e: any) {
      this.fallar(e?.message || 'No se pudo abrir el archivo.');
      return;
    }
    if (this.paso !== 'leyendo') return; // canceló mientras se preparaba
    this.lectura = this.inventario.leerFacturaCompra(contenido).subscribe({
      next: (r) => this.revisar(r),
      error: (e) => this.fallar(e?.error?.message || 'No se pudo leer la factura. Inténtalo de nuevo.'),
    });
  }

  dejarDeLeer(): void {
    this.lectura?.unsubscribe();
    this.paso = 'subir';
  }

  private fallar(mensaje: string): void {
    this.error = mensaje;
    this.paso = 'subir';
  }

  private async prepararArchivo(archivo: File): Promise<string> {
    if (/^image\//.test(archivo.type)) return this.reducirFoto(archivo);
    if (archivo.size > MAX_BYTES) throw new Error('El archivo pesa más de 8 MB.');
    return new Promise((resolver, rechazar) => {
      const lector = new FileReader();
      lector.onload = () => resolver(String(lector.result || ''));
      lector.onerror = () => rechazar(new Error('No se pudo abrir el archivo.'));
      lector.readAsDataURL(archivo);
    });
  }

  private reducirFoto(archivo: File): Promise<string> {
    return new Promise((resolver, rechazar) => {
      const url = URL.createObjectURL(archivo);
      const foto = new Image();
      foto.onload = () => {
        URL.revokeObjectURL(url);
        const escala = Math.min(1, LADO_MAXIMO / Math.max(foto.naturalWidth, foto.naturalHeight));
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.max(1, Math.round(foto.naturalWidth * escala));
        lienzo.height = Math.max(1, Math.round(foto.naturalHeight * escala));
        const c = lienzo.getContext('2d');
        if (!c) { rechazar(new Error('No se pudo abrir la foto.')); return; }
        c.fillStyle = '#fff';
        c.fillRect(0, 0, lienzo.width, lienzo.height);
        c.drawImage(foto, 0, 0, lienzo.width, lienzo.height);
        resolver(lienzo.toDataURL('image/jpeg', 0.88));
      };
      foto.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('No se pudo abrir la foto. Prueba con JPG o PNG.')); };
      foto.src = url;
    });
  }

  // ---------- revisar ----------

  private revisar(r: FacturaCompraLeida): void {
    this.leida = r;
    this.lineas = lineasParaRevisar(r);
    this.numero = r.factura.numero || '';
    this.fecha = r.factura.fecha || '';
    this.vence = r.factura.vence || '';
    this.total = r.factura.total;
    this.flete = r.factura.flete || null;
    this.proveedorNombre = r.factura.proveedor.nombre || '';
    this.proveedorNit = r.factura.proveedor.nit || '';
    this.proveedorId = r.proveedor?.id || '';
    // El reconocido puede estar inactivo, o ser nuevo, y no venir en la lista.
    const lista = this.proveedores.map((p) => ({ id: p.id as string, nombre: p.nombre }));
    this.opcionesProveedor = r.proveedor && !lista.some((p) => p.id === r.proveedor!.id) ? [{ id: r.proveedor.id, nombre: r.proveedor.nombre }, ...lista] : lista;
    this.ordenId = '';
    const existe = (id: string | null) => !!id && this.bodegas.some((b: any) => b.idBodega === id);
    if (!this.bodega && existe(r.bodegaHabitual)) this.bodega = r.bodegaHabitual as string;
    if (!this.bodega && this.bodegas.length === 1) this.bodega = (this.bodegas[0] as any).idBodega;
    this.paso = 'revisar';
  }


  /** Las órdenes sin factura que se ofrecen son del proveedor reconocido: si se cambia, no aplican. */
  get ordenesDelProveedor() {
    return this.leida && (this.proveedorId || '') === (this.leida.proveedor?.id || '') ? this.leida.ordenesAbiertas : [];
  }

  alCambiarProveedor(): void { this.ordenId = ''; }

  get cuentas(): TotalesRevision { return totales(this.lineas, this.flete); }
  get diferencia(): number { return this.ordenId ? 0 : diferencia(this.total, this.cuentas.total, this.lineas.length); }
  get falta(): string {
    return loQueFalta({ numero: this.numero, total: this.total, moneda: this.leida?.factura.moneda || 'COP', proveedorId: this.proveedorId,
      proveedorNombre: this.proveedorNombre, bodega: this.bodega, ordenId: this.ordenId, lineas: this.lineas });
  }

  /** Cuántos productos faltan por escoger; 0 = Katuq reconoció todo. */
  get porEscoger(): number { return this.lineas.filter((l) => !l.fuera && !l.producto).length; }

  buscar(linea: LineaRevision): void { this.busquedas.next(linea); }

  escoger(linea: LineaRevision, producto: ProductoReconocido): void {
    linea.producto = producto;
    linea.busqueda = '';
    linea.resultados = [];
    // El aviso de costo era del producto anterior.
    linea.costoRaro = false;
  }

  cambiarProducto(linea: LineaRevision): void {
    if (linea.producto) linea.sugeridos = [linea.producto, ...linea.sugeridos.filter((s) => s.productoId !== linea.producto?.productoId)].slice(0, 3);
    linea.producto = null;
  }

  /** «3 cajas x 12» pasa a 36 unidades: el valor no cambia y el costo queda por unidad. */
  pasarAUnidades(linea: LineaRevision): void {
    linea.cantidad = Math.round((Number(linea.cantidad) || 0) * (linea.porEmpaque || 1) * 1000) / 1000;
    linea.porEmpaque = null;
    linea.costoRaro = false;
  }

  dejarFuera(linea: LineaRevision, fuera: boolean): void {
    linea.fuera = fuera;
    linea.resultados = [];
  }

  nombreBodega(id: string): string {
    return (this.bodegas.find((b: any) => b.idBodega === id) as any)?.nombre || id;
  }

  guardar(): void {
    if (this.falta || this.guardando) return;
    this.guardando = true;
    this.inventario.guardarFacturaCompra({
      proveedor: this.proveedorId ? { id: this.proveedorId } : { nombre: this.proveedorNombre.trim(), nit: this.proveedorNit.trim() || undefined },
      factura: { numero: this.numero.trim(), fecha: this.fecha || undefined, vence: this.vence || undefined, total: Number(this.total) },
      ordenId: this.ordenId || undefined,
      ...(this.ordenId ? {} : {
        bodega: this.bodega,
        flete: Number(this.flete) || 0,
        otrosCostos: this.cuentas.fuera,
        lineas: this.lineas.filter((l) => !l.fuera).map((l) => ({
          productoId: l.producto!.productoId, cantidad: Number(l.cantidad), subtotal: Number(l.subtotal) || 0, ivaPct: Number(l.ivaPct) || 0,
          codigoProveedor: l.codigo, descripcionProveedor: l.descripcion,
        })),
      }),
    }).subscribe({
      next: (r) => {
        this.guardando = false;
        if (!r.nueva) {
          Swal.fire({ icon: 'success', title: 'Factura guardada', text: 'Quedó anotada en la orden.', confirmButtonColor: '#5F3FE0' });
          this.guardada.emit({ id: r.id, recibir: false });
          return;
        }
        Swal.fire({ icon: 'success', title: 'Factura guardada', text: '¿Ya te llegó toda la mercancía? Si dices que sí, entra de una vez al inventario.', showCancelButton: true, reverseButtons: true,
          confirmButtonText: 'Sí, llegó todo', cancelButtonText: 'Todavía no', confirmButtonColor: '#5F3FE0' })
          .then((x) => this.guardada.emit({ id: r.id, recibir: x.isConfirmed }));
      },
      error: (e) => {
        this.guardando = false;
        const repetida = e?.error?.error === 'DUPLICATE_INVOICE' && e?.error?.ordenId;
        Swal.fire({ icon: repetida ? 'info' : 'error', title: repetida ? 'Esta factura ya estaba' : 'No se guardó la factura', text: e?.error?.message || 'Inténtalo de nuevo.',
          confirmButtonColor: '#5F3FE0', showCancelButton: !!repetida, confirmButtonText: repetida ? 'Ver la orden' : 'Entendido', cancelButtonText: 'Cerrar' })
          .then((x) => { if (repetida && x.isConfirmed) this.guardada.emit({ id: repetida, recibir: false }); });
      },
    });
  }
}
