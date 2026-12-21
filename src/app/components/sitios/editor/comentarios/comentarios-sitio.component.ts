import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import { ComentarioSitio, SitiosService } from '../../sitios.service';

/**
 * Ticket 1253 (F5-29·7): comentarios internos del sitio y «Pedir aprobación». Los ve y escribe el equipo del comercio
 * y las agencias con acceso; no salen nunca a la página pública. Quien no puede publicar la página ve «Pedir
 * aprobación»; quien sí puede, resuelve los pedidos (y publicar los cierra solos).
 */
@Component({
  selector: 'app-comentarios-sitio',
  templateUrl: './comentarios-sitio.component.html',
  styleUrls: ['./comentarios-sitio.component.scss'],
})
export class ComentariosSitioComponent implements OnChanges {
  @Input() sitioId = '';
  /** Lo dice el servidor con los permisos del sitio. */
  @Input() puedePublicar = true;
  /** Páginas del sitio para elegir de qué página se habla («» = Inicio). */
  @Input() paginas: { ruta: string; nombre: string }[] = [];

  lista: ComentarioSitio[] = [];
  cargado = false;
  error = false;
  texto = '';
  pagina = '__sitio__';
  enviando = false;
  soloAbiertos = true;
  respondiendo: string | null = null;
  respuesta = '';
  readonly maximo = 2000;

  constructor(private service: SitiosService, private toastr: ToastrService) {}

  ngOnChanges(c: SimpleChanges): void {
    if (c['sitioId'] && this.sitioId) this.cargar();
  }

  cargar(): void {
    this.service.comentarios(this.sitioId).subscribe({
      next: (r) => { this.lista = (r && r.data) || []; this.cargado = true; this.error = false; },
      error: () => { this.cargado = true; this.error = true; },
    });
  }

  get principales(): ComentarioSitio[] {
    return this.lista.filter((c) => !c.parentId && (!this.soloAbiertos || c.status === 'open'));
  }
  respuestasDe(c: ComentarioSitio): ComentarioSitio[] { return this.lista.filter((x) => x.parentId === c.id); }
  get abiertos(): number { return this.lista.filter((c) => !c.parentId && c.kind === 'approval_request' && c.status === 'open').length; }

  autor(c: ComentarioSitio): string {
    const a = c.author || ({} as any);
    const nombre = a.name || a.email || 'Alguien';
    return a.agencyCompany ? `${nombre} (Agencia ${a.agencyCompany})` : nombre;
  }

  destino(c: ComentarioSitio): string {
    if (!c.target || c.target.kind === 'site') return 'Todo el sitio';
    const p = this.paginas.find((x) => x.ruta === (c.target.pageId === 'inicio' ? '' : c.target.pageId));
    return p ? p.nombre : (c.target.pageId === 'inicio' ? 'Inicio' : c.target.pageId || '');
  }

  private enviar(cuerpo: any, alTerminar: () => void): void {
    if (this.enviando) return;
    this.enviando = true;
    this.service.comentar(this.sitioId, cuerpo).subscribe({
      next: () => { this.enviando = false; alTerminar(); this.cargar(); },
      error: (e) => { this.enviando = false; this.toastr.error(e?.error?.message || 'No se pudo enviar.'); },
    });
  }

  comentar(): void { this.mandar('comment'); }
  pedirAprobacion(): void { this.mandar('approval_request'); }

  private mandar(kind: 'comment' | 'approval_request'): void {
    const text = this.texto.trim();
    if (!text) return;
    const target = this.pagina === '__sitio__' ? { kind: 'site' as const } : { kind: 'page' as const, pageId: this.pagina === '' ? 'inicio' : this.pagina };
    this.enviar({ text, kind, target }, () => {
      this.texto = '';
      this.toastr.success(kind === 'approval_request' ? 'Pedido enviado. Quien publica esta página lo verá.' : 'Comentario guardado.');
    });
  }

  responder(c: ComentarioSitio): void {
    const text = this.respuesta.trim();
    if (!text) return;
    this.enviar({ text, parentId: c.id }, () => { this.respuesta = ''; this.respondiendo = null; });
  }

  resolver(c: ComentarioSitio): void {
    this.service.resolverComentario(this.sitioId, c.id).subscribe({
      next: () => this.cargar(),
      error: (e) => this.toastr.error(e?.error?.message || 'No se pudo resolver.'),
    });
  }
}
