import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { ConfigRetomar, ContactoBloqueado, GestionService } from '../../../../../shared/services/messaging/gestion.service';
import { KapsoTemplate, WhatsappInboxService } from '../../../whatsapp-inbox/whatsapp-inbox.service';

/**
 * Ajustes de gestión de la bandeja (sección «Contactos y gestión» de Equipo › Ajustes): tarjetas que se suman con
 * cada mejora de Conversaciones. Hoy: contactos bloqueados (ticket 1664, quien coordina los desbloquea) y la
 * plantilla de «Retomar» (ticket 1663, solo el administrador). Cada tarjeta habla con el servidor por su cuenta.
 */
@Component({
  selector: 'app-bandeja-ajustes-gestion',
  templateUrl: './bandeja-ajustes-gestion.component.html',
  styleUrls: ['./bandeja-ajustes-gestion.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaAjustesGestionComponent implements OnInit {
  @Input() esAdmin = false;

  // Bloqueados
  bloqueados: ContactoBloqueado[] = [];
  cargandoBloqueados = true;
  errorBloqueados = '';

  // Retomar
  plantillas: KapsoTemplate[] = [];
  retomar: ConfigRetomar | null = null;
  eleccion = '';
  guardandoRetomar = false;
  okRetomar = false;
  errorRetomar = '';

  constructor(
    private readonly gestion: GestionService,
    private readonly inbox: WhatsappInboxService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.cargarBloqueados();
    if (this.esAdmin) this.cargarRetomar();
  }

  nombreCanal(c: ContactoBloqueado): string {
    return c.canal === 'instagram' ? 'Instagram' : c.canal === 'facebook' ? 'Facebook' : c.canal === 'tiktok' ? 'TikTok' : 'WhatsApp';
  }

  // ─── Bloqueados ───

  cargarBloqueados(): void {
    this.cargandoBloqueados = true;
    this.gestion.bloqueados().subscribe({
      next: (r) => {
        this.bloqueados = r.items || [];
        this.cargandoBloqueados = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargandoBloqueados = false;
        this.errorBloqueados = this.traducir.instant('notificaciones.gestion.ajustes.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  desbloquear(c: ContactoBloqueado): void {
    this.errorBloqueados = '';
    this.gestion.desbloquear(c.clave).subscribe({
      next: () => {
        this.bloqueados = this.bloqueados.filter((b) => b.clave !== c.clave);
        this.cdr.markForCheck();
      },
      error: () => {
        this.errorBloqueados = this.traducir.instant('notificaciones.gestion.error');
        this.cdr.markForCheck();
      },
    });
  }

  trackBloqueado(_: number, c: ContactoBloqueado): string {
    return c.clave;
  }

  // ─── Retomar ───

  private cargarRetomar(): void {
    this.gestion.retomarConfig().subscribe({
      next: (r) => {
        this.retomar = r.retomar;
        this.eleccion = r.retomar ? `${r.retomar.plantilla}|${r.retomar.idioma}` : '';
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
    this.inbox.getKapsoTemplates().subscribe({
      next: (t) => {
        this.plantillas = (t || []).filter((x) => String(x.status || '').toUpperCase() === 'APPROVED' && !(x.variables && x.variables.length));
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  alElegirPlantilla(valor: string): void {
    this.eleccion = valor;
    this.okRetomar = false;
  }

  guardarRetomar(): void {
    if (this.guardandoRetomar) return;
    const [plantilla, idioma] = this.eleccion.split('|');
    const t = this.plantillas.find((x) => x.name === plantilla && x.language === idioma);
    const categoria = t && String(t.category || '').toUpperCase() === 'MARKETING' ? 'MARKETING' : 'UTILITY';
    this.guardandoRetomar = true;
    this.errorRetomar = '';
    this.gestion.guardarRetomar(plantilla ? { plantilla, idioma: idioma || 'es', categoria } : null).subscribe({
      next: (r) => {
        this.retomar = r.retomar;
        this.guardandoRetomar = false;
        this.okRetomar = true;
        this.cdr.markForCheck();
      },
      error: () => {
        this.guardandoRetomar = false;
        this.errorRetomar = this.traducir.instant('notificaciones.gestion.error');
        this.cdr.markForCheck();
      },
    });
  }
}
