import { Component, Input } from '@angular/core';
import { WaFormularioService, WaListo } from './wa-formulario.service';

/**
 * «Enviar formulario» y «Enviar catálogo de WhatsApp» del cuadro de escribir (ticket 1672). Solo en chats de WhatsApp.
 * Cada opción aparece activa si la línea y el comercio la tienen lista; si no, se ve desactivada con el motivo en palabras.
 * En Instagram y Facebook el equivalente es «Compartir catálogo».
 */
@Component({
  selector: 'app-wa-formulario',
  templateUrl: './wa-formulario.component.html',
  styleUrls: ['./wa-formulario.component.scss'],
})
export class WaFormularioComponent {
  @Input() threadId: string | null = null;
  @Input() deshabilitado = false;
  abierto = false;
  cargando = false;
  enviando = false;
  listo: WaListo | null = null;
  aviso = '';
  avisoError = false;

  constructor(private readonly srv: WaFormularioService) {}

  alternar(): void {
    if (this.deshabilitado || !this.threadId) return;
    this.abierto = !this.abierto;
    this.aviso = '';
    if (!this.abierto) return;
    this.cargando = true;
    this.srv.listo(this.threadId).subscribe({
      next: (l) => { this.listo = l; this.cargando = false; },
      error: () => { this.listo = null; this.cargando = false; this.avisar('No se pudo revisar lo que ofrece este número.', true); },
    });
  }

  enviarFormulario(id: string): void {
    if (!this.threadId || this.enviando) return;
    this.enviando = true;
    this.srv.enviarFormulario(this.threadId, id).subscribe({
      next: () => { this.enviando = false; this.avisar('Formulario enviado.', false); },
      error: (e) => { this.enviando = false; this.avisar(e?.error?.message || 'No se pudo enviar el formulario.', true); },
    });
  }

  enviarCatalogo(): void {
    if (!this.threadId || this.enviando) return;
    this.enviando = true;
    this.srv.enviarCatalogo(this.threadId).subscribe({
      next: () => { this.enviando = false; this.avisar('Catálogo enviado.', false); },
      error: (e) => { this.enviando = false; this.avisar(e?.error?.message || 'No se pudo enviar el catálogo.', true); },
    });
  }

  private avisar(t: string, error: boolean): void { this.aviso = t; this.avisoError = error; }
}
