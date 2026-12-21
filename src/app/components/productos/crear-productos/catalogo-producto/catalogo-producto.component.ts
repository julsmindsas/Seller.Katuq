import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ImagenService } from 'src/app/shared/utils/image.service';
import { CatalogoProducto, CatalogoProductoService } from './catalogo-producto.service';

/**
 * Pestaña «Catálogo» de la ficha (ticket 1389, E1.7): lo que el comercio quiere mostrar distinto en su catálogo web y su
 * catálogo por link. Todo es opcional: vacío = se muestra el dato del ERP. Se guarda con su propio botón por
 * POST /v1/productos/catalog-tab, que solo escribe `catalogo`. Clases `cp-` (nada con «p-»).
 */
@Component({
  selector: 'app-catalogo-producto',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './catalogo-producto.component.html',
  styleUrls: ['./catalogo-producto.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogoProductoComponent implements OnChanges {
  @Input() productoId: string | null = null;
  /** `catalogo` del producto, si ya venía con él. */
  @Input() guardado: CatalogoProducto | null = null;

  readonly maxImagenes = 7;
  readonly maxEtiquetas = 5;
  readonly maxKeywords = 10;
  precioTachado: number | null = null;
  descripcionPublica = '';
  etiquetasTexto = '';
  keywordsTexto = '';
  destacado = false;
  multiploEmpaque: number | null = null;
  imagenes: string[] = [];
  guardando = false;
  subiendo = false;
  aviso = '';
  avisoError = false;

  constructor(
    private readonly servicio: CatalogoProductoService,
    private readonly imagenesSrv: ImagenService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(): void {
    const g = this.guardado || {};
    this.precioTachado = g.precioTachado || null;
    this.descripcionPublica = g.descripcionPublica || '';
    this.etiquetasTexto = (g.etiquetas || []).join(', ');
    this.keywordsTexto = (g.keywords || []).join(', ');
    this.destacado = g.destacado === true;
    this.multiploEmpaque = g.multiploEmpaque || null;
    this.imagenes = [...(g.imagenesExtra || [])];
  }

  private lista(texto: string): string[] {
    return String(texto || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  }

  quitarImagen(i: number): void {
    this.imagenes = this.imagenes.filter((_, n) => n !== i);
    this.cdr.markForCheck();
  }

  async alElegirImagenes(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivos = Array.from(input.files || []).slice(0, this.maxImagenes - this.imagenes.length);
    input.value = '';
    if (!archivos.length) return;
    this.subiendo = true;
    this.aviso = '';
    this.cdr.markForCheck();
    try {
      for (const f of archivos) {
        const nombre = `${Date.now()}-${f.name}`.replace(/[^A-Za-z0-9._-]/g, '_');
        const r = await this.imagenesSrv.subirImagen(f, nombre);
        if (r && r.url) this.imagenes = [...this.imagenes, r.url];
      }
    } catch (e) {
      this.avisoError = true;
      this.aviso = 'No pudimos subir una de las imágenes. Intenta de nuevo.';
    }
    this.subiendo = false;
    this.cdr.markForCheck();
  }

  guardar(): void {
    if (!this.productoId || this.guardando) return;
    const etiquetas = this.lista(this.etiquetasTexto);
    const keywords = this.lista(this.keywordsTexto);
    if (etiquetas.length > this.maxEtiquetas) return this.error(`Máximo ${this.maxEtiquetas} etiquetas.`);
    if (keywords.length > this.maxKeywords) return this.error(`Máximo ${this.maxKeywords} palabras clave.`);
    this.guardando = true;
    this.aviso = '';
    this.servicio.guardar(this.productoId, {
      precioTachado: Number(this.precioTachado) || 0,
      descripcionPublica: this.descripcionPublica,
      etiquetas,
      destacado: this.destacado,
      keywords,
      imagenesExtra: this.imagenes,
      multiploEmpaque: Number(this.multiploEmpaque) > 1 ? Math.floor(Number(this.multiploEmpaque)) : undefined,
    }).subscribe({
      next: () => {
        this.guardando = false;
        this.avisoError = false;
        this.aviso = 'Listo: tu catálogo ya muestra estos datos. Lo que dejaste vacío sigue saliendo como está en el producto.';
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error(String((e && e.error && e.error.message) || 'No pudimos guardar. Intenta de nuevo.'));
      },
    });
  }

  private error(m: string): void {
    this.avisoError = true;
    this.aviso = m;
    this.cdr.markForCheck();
  }
}
