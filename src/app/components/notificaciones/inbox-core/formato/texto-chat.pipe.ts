import { Pipe, PipeTransform, SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

import { formatoChat } from './formato-chat';

/**
 * `{{ }}` no sirve para el texto de un mensaje con formato: `[innerHTML]="m.body | textoChat"`. El texto se
 * escapa y se marca en `formatoChat` (función pura, con pruebas) y además pasa por el sanitizador de Angular,
 * que deja solo etiquetas y direcciones seguras. Nunca se usa `bypassSecurityTrustHtml`. Puro: se recalcula
 * solo cuando cambia el texto.
 */
@Pipe({ name: 'textoChat', standalone: true, pure: true })
export class TextoChatPipe implements PipeTransform {
  constructor(private readonly sanitizer: DomSanitizer) {}

  transform(texto: string | null | undefined): string {
    return this.sanitizer.sanitize(SecurityContext.HTML, formatoChat(texto)) || '';
  }
}
