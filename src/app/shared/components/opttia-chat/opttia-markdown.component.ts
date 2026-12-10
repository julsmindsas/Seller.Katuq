import { Component, HostListener, Input, OnChanges, ViewEncapsulation } from '@angular/core';
import { Router } from '@angular/router';
import { renderOpttiaMarkdown, rutaInternaDeAyuda } from './opttia-markdown';

@Component({
  selector: 'app-opttia-markdown',
  template: '<div class="opttia-markdown-content" [innerHTML]="html"></div>',
  styleUrls: ['./opttia-markdown.component.scss'],
  // Dynamic HTML has no Angular scope attributes; all styles use our selector.
  encapsulation: ViewEncapsulation.None
})
export class OpttiaMarkdownComponent implements OnChanges {
  @Input() content = '';
  html = '';

  constructor(private readonly router: Router) {}

  ngOnChanges(): void {
    this.html = renderOpttiaMarkdown(this.content);
  }

  /**
   * Un artículo del centro de ayuda citado por Opttia se abre dentro del Seller, sin recargar y con el chat abierto
   * (ticket 1439). Solo rutas /centro-de-ayuda/…; los demás enlaces siguen como estaban. Con Ctrl, Cmd, Shift o la
   * rueda del mouse se deja al navegador (pestaña nueva).
   */
  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const enlace = (event.target as Element | null)?.closest?.('a');
    const ruta = rutaInternaDeAyuda(enlace?.getAttribute('href'));
    if (!ruta) return;
    event.preventDefault();
    void this.router.navigateByUrl(ruta);
  }
}
