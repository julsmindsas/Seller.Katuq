import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CanalesCatalogoService } from '../../canales-catalogo.service';

/**
 * «Catálogo web» y «Catálogo por link» en Canales de Venta → Propios de la ficha (ticket 1389, E1.16). Cada casilla guarda
 * al marcarla por POST /v1/productos/catalog-channels, que solo escribe `canalesCatalogo`. Sin marcar, el producto no
 * entra por canal (puede entrar por la selección del catálogo). Clases `cc-` (nada con «p-»).
 */
@Component({
  selector: 'app-canales-catalogo',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="cc">
      <label class="cc__fila">
        <input type="checkbox" [checked]="web" [disabled]="!productoId || guardando" (change)="cambiar('web', $any($event.target).checked)">
        <span class="cc__t">Catálogo web</span>
      </label>
      <label class="cc__fila">
        <input type="checkbox" [checked]="link" [disabled]="!productoId || guardando" (change)="cambiar('link', $any($event.target).checked)">
        <span class="cc__t">Catálogo por link</span>
      </label>
      <p class="cc__ayuda" *ngIf="!productoId">Guarda el producto primero para elegir sus catálogos.</p>
      <p class="cc__ayuda" *ngIf="productoId && !aviso">Marcado, el producto aparece en ese catálogo. Se guarda al marcar.</p>
      <p class="cc__aviso" [class.cc__aviso--error]="error" role="status" *ngIf="aviso">{{ aviso }}</p>
    </div>`,
  styles: [`
    .cc { display: flex; flex-direction: column; gap: 4px; margin: 4px 0 8px; color: #211F3A; }
    .cc__fila { display: flex; align-items: center; gap: 10px; min-height: 36px; cursor: pointer; margin: 0; }
    .cc__t { font-size: 14px; color: #211F3A; letter-spacing: normal; }
    .cc__ayuda { margin: 0; font-size: 12.5px; color: #6f6a8e; letter-spacing: normal; }
    .cc__aviso { margin: 0; padding: 8px 12px; border-radius: 11px; background: #e6f6ec; color: #1c6b3a; font-size: 13px; letter-spacing: normal; }
    .cc__aviso--error { background: #fdecec; color: #a12626; }
    .cc :focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 2px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanalesCatalogoComponent implements OnChanges {
  @Input() productoId: string | null = null;
  /** `canalesCatalogo` del producto, si ya venía con él. */
  @Input() guardado: { web?: boolean; link?: boolean } | null = null;

  web = false;
  link = false;
  guardando = false;
  aviso = '';
  error = false;

  constructor(private readonly servicio: CanalesCatalogoService, private readonly cdr: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.web = this.guardado?.web === true;
    this.link = this.guardado?.link === true;
  }

  cambiar(canal: 'web' | 'link', valor: boolean): void {
    if (!this.productoId || this.guardando) return;
    const antes = canal === 'web' ? this.web : this.link;
    if (canal === 'web') this.web = valor; else this.link = valor;
    this.guardando = true;
    this.aviso = '';
    this.servicio.guardar({ cds: [this.productoId] }, { [canal]: valor }).subscribe({
      next: () => {
        this.guardando = false;
        this.error = false;
        this.aviso = valor ? 'Listo: este producto aparece en ese catálogo.' : 'Listo: este producto ya no aparece por canal en ese catálogo.';
        this.cdr.markForCheck();
      },
      error: (e) => {
        if (canal === 'web') this.web = antes; else this.link = antes;
        this.guardando = false;
        this.error = true;
        this.aviso = String((e && e.error && e.error.message) || 'No pudimos guardar. Intenta de nuevo.');
        this.cdr.markForCheck();
      },
    });
  }
}
