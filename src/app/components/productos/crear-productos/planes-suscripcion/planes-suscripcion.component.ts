import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlanSuscripcion, PlanesSuscripcionService } from './planes-suscripcion.service';

interface PlanEditable { nombre: string; frecuencia: 'mensual' | 'anual'; precio: number | null; incluyeTexto: string; }

/**
 * Pestaña «Suscripción» del producto (ticket 1235). El comercio marca el producto como suscripción y define sus planes
 * (mensual o anual, precio de cada período y lo que incluye). Sin marcarlo, la tienda no cambia. Se guarda con su propio
 * botón por POST /v1/productos/subscription-plans, que solo escribe `suscripcionTienda`. Clases `ps-` (nada con «p-»).
 */
@Component({
  selector: 'app-planes-suscripcion',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './planes-suscripcion.component.html',
  styleUrls: ['./planes-suscripcion.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanesSuscripcionComponent implements OnChanges {
  /** Id del producto en edición. */
  @Input() productoId: string | null = null;
  /** `suscripcionTienda` del producto, si ya venía con él. */
  @Input() guardado: { activa?: boolean; planes?: PlanSuscripcion[] } | null = null;

  readonly maxPlanes = 4;
  activa = false;
  planes: PlanEditable[] = [];
  guardando = false;
  aviso = '';
  avisoError = false;

  constructor(private readonly servicio: PlanesSuscripcionService, private readonly cdr: ChangeDetectorRef) {}

  ngOnChanges(): void {
    const g = this.guardado || {};
    this.activa = g.activa === true;
    this.planes = (g.planes || []).map((p) => ({
      nombre: p.nombre, frecuencia: p.frecuencia, precio: p.precio, incluyeTexto: (p.incluye || []).join('\n'),
    }));
    if (this.activa && !this.planes.length) this.agregar();
  }

  agregar(): void {
    if (this.planes.length >= this.maxPlanes) return;
    this.planes = [...this.planes, { nombre: '', frecuencia: 'mensual', precio: null, incluyeTexto: '' }];
    this.cdr.markForCheck();
  }

  quitar(i: number): void {
    this.planes = this.planes.filter((_, n) => n !== i);
    this.cdr.markForCheck();
  }

  alMarcar(): void {
    if (this.activa && !this.planes.length) this.agregar();
    this.aviso = '';
    this.cdr.markForCheck();
  }

  trackIdx(i: number): number { return i; }

  guardar(): void {
    if (!this.productoId || this.guardando) return;
    const planes: PlanSuscripcion[] = this.planes.map((p) => ({
      nombre: String(p.nombre || '').trim(),
      frecuencia: p.frecuencia,
      precio: Number(p.precio) || 0,
      incluye: String(p.incluyeTexto || '').split('\n').map((x) => x.trim()).filter(Boolean),
    }));
    this.guardando = true;
    this.aviso = '';
    this.servicio.guardar(this.productoId, this.activa, this.activa ? planes : planes.filter((p) => p.nombre)).subscribe({
      next: () => {
        this.guardando = false;
        this.avisoError = false;
        this.aviso = this.activa ? 'Listo: este producto se vende como suscripción en tu tienda.' : 'Guardado. Este producto se vende normal.';
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.avisoError = true;
        this.aviso = String((e && e.error && e.error.message) || 'No pudimos guardar los planes. Intenta de nuevo.');
        this.cdr.markForCheck();
      },
    });
  }
}
