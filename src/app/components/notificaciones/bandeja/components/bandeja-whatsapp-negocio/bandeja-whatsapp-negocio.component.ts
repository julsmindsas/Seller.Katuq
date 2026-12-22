import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { MessagingLine } from '../../../../../shared/services/messaging/messaging.models';
import { MessagingLinesService } from '../../../../../shared/services/messaging/messaging-lines.service';
import { FlowWhatsapp, PerfilWhatsapp, WhatsappNegocioService } from '../../../../../shared/services/messaging/whatsapp-negocio.service';

/** Ticket 1672: perfil del negocio, formularios y catálogo de WhatsApp (números conectados directo con Meta). */
@Component({
  selector: 'app-bandeja-whatsapp-negocio',
  templateUrl: './bandeja-whatsapp-negocio.component.html',
  styleUrls: ['./bandeja-whatsapp-negocio.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaWhatsappNegocioComponent implements OnInit {
  lineas: MessagingLine[] = [];
  lineaId = '';
  cargando = true;
  perfil: PerfilWhatsapp | null = null;
  sitios = '';
  fotoNueva: { mime: string; base64: string } | null = null;
  flows: FlowWhatsapp[] = [];
  plantillas: { clave: string; nombre: string }[] = [];
  respuestas: { threadId: string; en: string; verificado: boolean; respuestas: Record<string, string> }[] = [];
  catalogId = '';
  catalogoActivo = false;
  ok = '';
  error = '';
  noDisponible = false;

  constructor(private readonly lineasSrv: MessagingLinesService, private readonly srv: WhatsappNegocioService, private readonly cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.lineasSrv.listar().subscribe({
      next: (r) => {
        this.lineas = (r.lines || []).filter((l) => l.channel === 'whatsapp' && l.status === 'connected');
        this.cargando = false;
        if (this.lineas.length) { this.lineaId = this.lineas[0].id; this.alCambiarLinea(); }
        this.cdr.markForCheck();
      },
      error: () => { this.cargando = false; this.error = 'No se pudo cargar.'; this.cdr.markForCheck(); },
    });
    this.srv.catalogo().subscribe({ next: (c) => { this.catalogId = c.catalogId; this.catalogoActivo = c.activo; this.cdr.markForCheck(); }, error: () => undefined });
    this.srv.respuestas().subscribe({ next: (r) => { this.respuestas = r.items; this.cdr.markForCheck(); }, error: () => undefined });
  }

  alCambiarLinea(): void {
    this.perfil = null; this.flows = []; this.noDisponible = false; this.error = ''; this.ok = '';
    if (!this.lineaId) return;
    this.srv.perfil(this.lineaId).subscribe({
      next: (p) => { this.perfil = p; this.sitios = (p.websites || []).join('\n'); this.cdr.markForCheck(); },
      error: (e) => { this.noDisponible = e?.error?.code === 'NO_DISPONIBLE'; if (!this.noDisponible) this.error = e?.error?.message || 'No se pudo leer el perfil.'; this.cdr.markForCheck(); },
    });
    this.cargarFlows();
  }

  private cargarFlows(): void {
    this.srv.flows(this.lineaId).subscribe({ next: (r) => { this.flows = r.flows; this.plantillas = r.plantillas; this.cdr.markForCheck(); }, error: () => undefined });
  }

  elegirFoto(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const lector = new FileReader();
    lector.onload = () => { this.fotoNueva = { mime: f.type, base64: String(lector.result).split(',')[1] || '' }; this.cdr.markForCheck(); };
    lector.readAsDataURL(f);
  }

  guardarPerfil(): void {
    if (!this.perfil) return;
    this.ok = ''; this.error = '';
    const campos: Partial<PerfilWhatsapp> = {
      about: this.perfil.about, address: this.perfil.address, description: this.perfil.description, email: this.perfil.email,
      vertical: this.perfil.vertical, websites: this.sitios.split('\n').map((x) => x.trim()).filter(Boolean),
    };
    this.srv.guardarPerfil(this.lineaId, campos, this.fotoNueva || undefined).subscribe({
      next: () => { this.ok = 'perfil'; this.fotoNueva = null; this.cdr.markForCheck(); },
      error: (e) => { this.error = e?.error?.message || 'No se pudo guardar.'; this.cdr.markForCheck(); },
    });
  }

  crear(clave: string): void {
    this.error = ''; this.ok = '';
    this.srv.crearFlow(this.lineaId, clave, false).subscribe({
      next: () => { this.ok = 'flow'; this.cargarFlows(); },
      error: (e) => { this.error = e?.error?.message || 'No se pudo crear.'; this.cdr.markForCheck(); },
    });
  }
  publicar(f: FlowWhatsapp): void {
    this.srv.publicarFlow(this.lineaId, f.id).subscribe({ next: () => this.cargarFlows(), error: (e) => { this.error = e?.error?.message || 'No se pudo publicar.'; this.cdr.markForCheck(); } });
  }
  borrar(f: FlowWhatsapp): void {
    this.srv.borrarFlow(this.lineaId, f.id).subscribe({ next: () => this.cargarFlows(), error: (e) => { this.error = e?.error?.message || 'No se pudo borrar.'; this.cdr.markForCheck(); } });
  }

  guardarCatalogo(): void {
    this.error = ''; this.ok = '';
    this.srv.guardarCatalogo(this.catalogId.trim(), this.catalogoActivo).subscribe({
      next: (c) => { this.catalogId = c.catalogId; this.catalogoActivo = c.activo; this.ok = 'catalogo'; this.cdr.markForCheck(); },
      error: (e) => { this.error = e?.error?.message || 'No se pudo guardar.'; this.cdr.markForCheck(); },
    });
  }

  resumen(r: Record<string, string>): string { return Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(' · '); }
  trackId(_: number, f: FlowWhatsapp): string { return f.id; }
}
