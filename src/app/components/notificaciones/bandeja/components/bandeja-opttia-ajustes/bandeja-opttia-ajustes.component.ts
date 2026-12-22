import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { OpttiaAtencionService, OpttiaEstado, OpttiaInforme } from '../../../../../shared/services/messaging/opttia-atencion.service';

interface FilaFaq { pregunta: string; palabras: string; respuesta: string }

/**
 * Ticket 1311: lo que Opttia sabe y hace en la atención. Se edita un borrador, se prueba sin enviar nada y se publica;
 * hasta publicar, nada cambia para los clientes. Preguntas frecuentes y estado/enlace de pedido se contestan sin gastar IA.
 */
@Component({
  selector: 'app-bandeja-opttia-ajustes',
  templateUrl: './bandeja-opttia-ajustes.component.html',
  styleUrls: ['./bandeja-opttia-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaOpttiaAjustesComponent implements OnInit {
  estado: OpttiaEstado | null = null;
  informe: OpttiaInforme | null = null;
  faq: FilaFaq[] = [];
  conocimiento = '';
  archivoIlegible = '';
  encuestaActiva = false;
  escala: 'estrellas' | 'pulgares' = 'estrellas';
  encuestaTexto = '';
  instagram = false;
  facebook = false;
  cargando = true;
  guardando = false;
  ok = '';
  error = '';
  pregunta = '';
  prueba = '';

  constructor(private readonly srv: OpttiaAtencionService, private readonly cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.srv.leer().subscribe({
      next: (e) => { this.estado = e; this.cargarFormulario(e); this.cargando = false; this.cdr.markForCheck(); },
      error: (e) => { this.cargando = false; this.error = e?.error?.message || 'No se pudo cargar.'; this.cdr.markForCheck(); },
    });
    this.srv.informe().subscribe({ next: (i) => { this.informe = i; this.cdr.markForCheck(); }, error: () => undefined });
  }

  private cargarFormulario(e: OpttiaEstado): void {
    const b = e.borrador || {};
    this.faq = (b.faq || []).map((f) => ({ pregunta: f.pregunta, palabras: (f.palabras || []).join(', '), respuesta: f.respuesta }));
    this.conocimiento = b.conocimiento || '';
    this.archivoIlegible = b.archivoIlegible || '';
    this.encuestaActiva = !!b.encuesta?.activa;
    this.escala = b.encuesta?.escala || 'estrellas';
    this.encuestaTexto = b.encuesta?.texto || '';
    this.instagram = !!b.redes?.instagram;
    this.facebook = !!b.redes?.facebook;
  }

  agregar(): void { if (this.faq.length < 30) this.faq = [...this.faq, { pregunta: '', palabras: '', respuesta: '' }]; }
  quitar(i: number): void { this.faq = this.faq.filter((_, k) => k !== i); }

  private cuerpo() {
    return {
      faq: this.faq.map((f) => ({ pregunta: f.pregunta, palabras: f.palabras.split(','), respuesta: f.respuesta })),
      conocimiento: this.conocimiento,
      archivoIlegible: this.archivoIlegible,
      encuesta: { activa: this.encuestaActiva, escala: this.escala, texto: this.encuestaTexto },
      redes: { instagram: this.instagram, facebook: this.facebook },
    };
  }

  guardar(): void {
    this.guardando = true; this.ok = ''; this.error = '';
    this.srv.guardarBorrador(this.cuerpo() as any).subscribe({
      next: () => { this.guardando = false; this.ok = 'borrador'; if (this.estado) this.estado.sinPublicar = true; this.cdr.markForCheck(); },
      error: (e) => { this.guardando = false; this.error = e?.error?.message || 'No se pudo guardar.'; this.cdr.markForCheck(); },
    });
  }

  publicar(): void {
    this.guardando = true; this.ok = ''; this.error = '';
    this.srv.guardarBorrador(this.cuerpo() as any).subscribe({
      next: () => this.srv.publicar().subscribe({
        next: () => { this.guardando = false; this.ok = 'publicado'; if (this.estado) this.estado.sinPublicar = false; this.cdr.markForCheck(); },
        error: (e) => { this.guardando = false; this.error = e?.error?.message || 'No se pudo publicar.'; this.cdr.markForCheck(); },
      }),
      error: (e) => { this.guardando = false; this.error = e?.error?.message || 'No se pudo guardar.'; this.cdr.markForCheck(); },
    });
  }

  probar(): void {
    this.prueba = '';
    this.error = '';
    this.srv.guardarBorrador(this.cuerpo() as any).subscribe({
      next: () => this.srv.probar(this.pregunta).subscribe({
        next: (r) => { this.prueba = r.respuesta || (r.usaIA ? 'Se la pasaría a la IA de Opttia (no se gasta nada al probar).' : ''); this.cdr.markForCheck(); },
        error: (e) => { this.error = e?.error?.message || 'No se pudo probar.'; this.cdr.markForCheck(); },
      }),
      error: (e) => { this.error = e?.error?.message || 'Revisa el borrador.'; this.cdr.markForCheck(); },
    });
  }

  trackIndice(i: number): number { return i; }
}
