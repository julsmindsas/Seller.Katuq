import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { CarteraService } from '../../../../shared/services/cartera/cartera.service';
import { PortalClientes, PortalConfig, SolicitudCliente } from '../../../../shared/services/cartera/cartera.models';

/**
 * Tickets 1282, 1731 y 1732: cómo pagan los clientes sus facturas y qué piden desde su cuenta. Las formas de pago se
 * escogen en Pagos > Métodos y las pasarelas se conectan en Integraciones; aquí se decide qué se ofrece.
 */
@Component({
  selector: 'app-cartera-portal',
  templateUrl: './cartera-portal.component.html',
  styleUrls: ['./cartera-portal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarteraPortalComponent implements OnInit, OnDestroy {
  @Input() esAdmin = false;
  data: PortalClientes | null = null;
  config: PortalConfig | null = null;
  correos = '';
  error = '';
  guardando = false;
  respuestas: Record<string, string> = {};
  verAccesos = false;
  readonly modulos: Array<keyof PortalConfig['portal']> = ['facturas', 'pedidos', 'cotizaciones', 'solicitudes'];
  readonly eventos = ['aprobado', 'rechazado', 'anulado'];
  private guardado = '';
  private destroy$ = new Subject<void>();

  constructor(private cartera: CarteraService, private cdr: ChangeDetectorRef, private toastr: ToastrService, private translate: TranslateService) {}

  ngOnInit(): void { this.cargar(); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  cargar(): void {
    this.error = '';
    this.cartera.getPortal().pipe(takeUntil(this.destroy$)).subscribe({
      next: (d) => { this.data = d; this.tomar(d.config); this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('cartera.cartera.noSePudoCargarLa'); this.cdr.markForCheck(); },
    });
  }

  get ofrecidos() { return (this.data?.metodos || []).filter((m) => m.enFacturas && !m.pasarela); }
  get pendientes(): SolicitudCliente[] { return (this.data?.solicitudes || []).filter((s) => s.estado === 'pendiente'); }
  get cambio(): boolean { return this.foto() !== this.guardado; }
  camposDe(s: SolicitudCliente): string[] { return Object.keys(s.datos || {}); }

  alternarEvento(e: string): void {
    const a = this.config!.avisos;
    a.eventos = a.eventos.includes(e) ? a.eventos.filter((x) => x !== e) : [...a.eventos, e];
  }

  guardar(): void {
    if (!this.config) return;
    this.guardando = true;
    this.cartera.guardarPortal({ ...this.config, avisos: { ...this.config.avisos, correos: this.listaCorreos() } }).pipe(takeUntil(this.destroy$), finalize(() => { this.guardando = false; this.cdr.markForCheck(); })).subscribe({
      next: (c) => { this.tomar(c); this.toastr.success(this.translate.instant('cartera.portal.guardado')); },
      error: (e) => this.toastr.error(e?.error?.message || this.translate.instant('cartera.portal.noGuardo')),
    });
  }

  responder(s: SolicitudCliente, estado: 'resuelta' | 'rechazada'): void {
    const respuesta = (this.respuestas[s.id] || '').trim();
    if (estado === 'rechazada' && !respuesta) { this.toastr.warning(this.translate.instant('cartera.portal.escribeMotivo')); return; }
    this.cartera.responderSolicitud(s.id, estado, respuesta).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => { this.toastr.success(this.translate.instant('cartera.portal.respondida')); this.cargar(); },
      error: (e) => this.toastr.error(e?.error?.message || this.translate.instant('cartera.portal.noGuardo')),
    });
  }

  abrirArchivo(s: SolicitudCliente): void {
    const ventana = window.open('', '_blank');
    this.cartera.archivoSolicitud(s.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (b) => { const u = URL.createObjectURL(b); if (ventana) ventana.location.href = u; setTimeout(() => URL.revokeObjectURL(u), 60000); },
      error: () => { ventana?.close(); this.toastr.error(this.translate.instant('cartera.portal.sinArchivo')); },
    });
  }

  private listaCorreos(): string[] { return this.correos.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean); }
  private tomar(c: PortalConfig): void { this.config = JSON.parse(JSON.stringify(c)); this.correos = c.avisos.correos.join(', '); this.guardado = this.foto(); }
  private foto(): string { const c = this.config; return c ? JSON.stringify([c.enLinea, c.abonos, c.facturarAlPagar, c.pasarelaPrincipal, c.avisos.campana, [...c.avisos.eventos].sort(), c.portal, this.correos]) : ''; }
}
