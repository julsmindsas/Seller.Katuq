import { AuditoriaExportacionesService } from 'src/app/shared/services/auditoria-exportaciones.service';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { GestionService, RegistroConsentimiento } from '../../../../../shared/services/messaging/gestion.service';

/**
 * Ticket 1305: consentimiento del cliente y baja (Ley 1581 de 2012). Aquí se escribe el aviso de privacidad que sale
 * una sola vez cuando nace un chat (apagado por defecto) y se consultan los registros: quién aceptó o pidió la baja,
 * cuándo y cómo. El listado nunca muestra teléfonos y se puede bajar como CSV.
 */
@Component({
  selector: 'app-bandeja-consentimiento-ajustes',
  templateUrl: './bandeja-consentimiento-ajustes.component.html',
  styleUrls: ['./bandeja-consentimiento-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaConsentimientoAjustesComponent implements OnInit {
  activo = false;
  texto = '';
  guardando = false;
  ok = false;
  error = '';
  cargando = true;

  estado = '';
  desde = '';
  hasta = '';
  items: RegistroConsentimiento[] = [];
  total = 0;
  recortado = false;
  consultado = false;
  errorLista = '';

  constructor(
    private readonly gestion: GestionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
    private readonly auditoria: AuditoriaExportacionesService,
  ) {}

  ngOnInit(): void {
    this.gestion.avisoConsentimiento().subscribe({
      next: (a) => {
        this.activo = a.activo;
        this.texto = a.texto;
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.consentimiento.errorCarga');
        this.cdr.markForCheck();
      },
    });
    this.consultar();
  }

  tocar(): void {
    this.ok = false;
    this.error = '';
    this.cdr.markForCheck();
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.ok = false;
    this.error = '';
    this.gestion.guardarAvisoConsentimiento({ activo: this.activo, texto: this.texto }).subscribe({
      next: (a) => {
        this.activo = a.activo;
        this.texto = a.texto;
        this.guardando = false;
        this.ok = true;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.error?.message || this.traducir.instant('notificaciones.consentimiento.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }

  consultar(): void {
    this.errorLista = '';
    this.gestion.consentimientos({ estado: this.estado, desde: this.desde, hasta: this.hasta }).subscribe({
      next: (r) => {
        this.items = r.items || [];
        this.total = r.total || 0;
        this.recortado = !!r.recortado;
        this.consultado = true;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.errorLista = e?.error?.message || this.traducir.instant('notificaciones.consentimiento.errorLista');
        this.cdr.markForCheck();
      },
    });
  }

  /** Baja el listado que se ve como CSV (sin teléfonos). Las celdas que empiezan con = + - @ se neutralizan. */
  descargar(): void {
    const celda = (v: string): string => {
      const s = String(v ?? '');
      const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${seguro.replace(/"/g, '""')}"`;
    };
    const cab = ['fecha', 'estado', 'canal', 'nombre', 'fuente', 'registrado_por', 'nota'];
    const filas = this.items.map((i) => [i.en, i.estado, i.canal, i.nombre, i.fuente, i.por || '', i.nota || ''].map(celda).join(','));
    const blob = new Blob(['\ufeff' + [cab.join(','), ...filas].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'consentimientos.csv';
    a.click();
    URL.revokeObjectURL(url);
    this.auditoria.registrar('contactos', this.items.length);
  }

  trackFila(_i: number, r: RegistroConsentimiento): string {
    return r.threadId;
  }
}
