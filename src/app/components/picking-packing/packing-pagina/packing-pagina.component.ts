import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/** Página de empaque de un pedido (enlace directo): el mismo formulario de la ventana. */
@Component({
  selector: 'app-packing-pagina',
  template: `
    <div class="cfg-pagina">
      <header class="cfg-cabeza">
        <div class="cfg-cabeza__textos">
          <span class="cfg-eyebrow">Alistamiento</span>
          <h1 class="cfg-titulo">Empacar pedido</h1>
          <p class="cfg-sub">Al guardar, el pedido queda «Empacado» en Despachos.</p>
        </div>
      </header>
      <section class="cfg-card">
        <app-packing-formulario [ordenId]="ordenId" (terminado)="volver()"></app-packing-formulario>
      </section>
    </div>
  `,
  styleUrls: ['./packing-pagina.component.scss'],
})
export class PackingPaginaComponent {
  ordenId = this.ruta.snapshot.paramMap.get('ordenId') || '';
  constructor(private ruta: ActivatedRoute, private router: Router) {}
  volver(): void {
    this.router.navigate(['/picking-packing/packing']);
  }
}
