import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CondicionesProveedor, InventarioService, ProveedorDeProducto } from '../../../shared/services/inventarios/inventario.service';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { NavService } from '../../../shared/services/nav.service';
import { CopMonedaPipe } from '../../../shared/pipes/cop-moneda.pipe';

interface Edicion {
  referenciaProveedor: string;
  moneda: 'COP' | 'USD';
  costoCompra: number | null;
  costoMoneda: number | null;
  tasaCambio: number | null;
  ivaCompra: number | null;
  pedidoMinimo: number | null;
  diasEntrega: number | null;
}

/**
 * Quién vende un producto y en qué condiciones: costo, moneda, IVA, mínimo y días (D-875, ticket 1763).
 * Se usa en «Productos y proveedores» (comparar y editar) y en la ficha del producto (solo consulta).
 */
@Component({
  selector: 'app-proveedores-del-producto',
  standalone: true,
  imports: [CommonModule, FormsModule, CopMonedaPipe],
  templateUrl: './proveedores-del-producto.component.html',
  styleUrls: ['./proveedores-del-producto.component.scss'],
})
export class ProveedoresDelProductoComponent implements OnInit, OnChanges {
  @Input() productoId = '';
  @Input() editable = false;
  /** En la ficha del producto: se muestra solo a quien puede abrir «Productos y proveedores». */
  @Input() segunPermiso = false;
  @Input() titulo = '';
  /** Cuando la lista de afuera se recarga (otro principal, uno quitado), aquí también. */
  @Input() refresco: unknown;
  @Output() cambio = new EventEmitter<void>();

  visible = false;
  cargando = false;
  guardando = false;
  error = '';
  aviso = '';
  puedeVerCostos = false;
  proveedores: ProveedorDeProducto[] = [];
  editando: string | null = null;
  datos: Edicion = this.vacio();

  constructor(private inventario: InventarioService, private features: CompanyFeaturesService, private nav: NavService) {}

  ngOnInit(): void {
    this.visible = !!this.productoId && this.features.isEnabled('comprasV2')
      && (!this.segunPermiso || this.nav.pantallasDelRol().has('compras/productos-proveedores'));
    if (this.visible) this.cargar();
  }

  ngOnChanges(c: SimpleChanges): void {
    if (c['refresco'] && !c['refresco'].firstChange && this.visible) this.cargar();
  }

  private vacio(): Edicion {
    return { referenciaProveedor: '', moneda: 'COP', costoCompra: null, costoMoneda: null, tasaCambio: null, ivaCompra: null, pedidoMinimo: null, diasEntrega: null };
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.inventario.proveedoresDeProducto(this.productoId).subscribe({
      next: (r) => {
        this.proveedores = [...(r.relaciones || [])].sort((a, b) =>
          Number(b.esPrincipal) - Number(a.esPrincipal) || String(a.proveedorNombre || '').localeCompare(String(b.proveedorNombre || ''), 'es'));
        this.puedeVerCostos = r.puedeVerCostos === true;
        this.cargando = false;
      },
      error: () => { this.error = 'No se pudieron cargar los proveedores de este producto.'; this.cargando = false; },
    });
  }

  /** El más barato, solo si hay con quién comparar. Los costos están todos en pesos y sin IVA. */
  esElMasBarato(p: ProveedorDeProducto): boolean {
    const costos = this.proveedores.map((x) => Number(x.costoCompra) || 0).filter((c) => c > 0);
    return costos.length > 1 && Math.min(...costos) < Math.max(...costos) && Number(p.costoCompra) === Math.min(...costos);
  }

  editar(p: ProveedorDeProducto): void {
    this.aviso = '';
    this.error = '';
    this.editando = p.proveedorId;
    this.datos = {
      referenciaProveedor: p.referenciaProveedor || '',
      moneda: p.moneda || 'COP',
      costoCompra: Number(p.costoCompra) || null,
      costoMoneda: p.costoMoneda ?? null,
      tasaCambio: p.tasaCambio ?? null,
      ivaCompra: p.ivaCompra ?? null,
      pedidoMinimo: p.pedidoMinimo || null,
      diasEntrega: p.diasEntrega ?? null,
    };
  }

  get enPesos(): number {
    return Math.round((Number(this.datos.costoMoneda) || 0) * (Number(this.datos.tasaCambio) || 0) * 100) / 100;
  }

  guardar(p: ProveedorDeProducto): void {
    const d = this.datos;
    const datos: CondicionesProveedor = {
      referenciaProveedor: d.referenciaProveedor.trim(),
      ivaCompra: d.ivaCompra,
      pedidoMinimo: d.pedidoMinimo ?? 0,
      diasEntrega: d.diasEntrega,
    };
    if (this.puedeVerCostos) {
      if (d.moneda === 'USD') {
        if (!d.costoMoneda || !d.tasaCambio) { this.error = 'Escribe el costo en dólares y la tasa de cambio.'; return; }
        Object.assign(datos, { moneda: 'USD', costoMoneda: d.costoMoneda, tasaCambio: d.tasaCambio });
      } else if (d.costoCompra) {
        Object.assign(datos, { moneda: 'COP', costoCompra: d.costoCompra });
      } else if (Number(p.costoCompra) > 0) {
        this.error = 'El costo no puede quedar vacío ni en cero.';
        return;
      }
    }
    this.guardando = true;
    this.error = '';
    this.inventario.asignarProveedorAProducto({ productoId: this.productoId, proveedorId: p.proveedorId, datos }).subscribe({
      next: (r) => {
        this.guardando = false;
        this.editando = null;
        this.aviso = r.cambioCostoProducto ? 'Guardado. El costo del producto también cambió, porque es el proveedor principal.' : 'Guardado.';
        // La lista de afuera se recarga y con ella esta comparación (`refresco`).
        this.cambio.emit();
      },
      error: (err) => { this.guardando = false; this.error = err?.error?.message || 'No se pudo guardar.'; },
    });
  }
}
