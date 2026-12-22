import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { AuditoriaExportacionesService, RegistroExportacion } from 'src/app/shared/services/auditoria-exportaciones.service';
import { esFamiliaAdministrador } from 'src/app/shared/utils/roles';
import { AccionSimulada, CanalRetencion, RetencionConfig, SeguridadCanalesService } from './seguridad-canales.service';

const CANALES: CanalRetencion[] = ['whatsapp', 'instagram', 'facebook', 'tiktok', 'telegram', 'web'];

/**
 * Seguridad y privacidad de los chats (ticket 1400): cuánto tiempo se guardan, qué se borraría (solo una cuenta, nada se
 * borra desde aquí) y quién bajó chats o contactos. Todo es de los administradores: el servidor lo exige igual.
 */
@Component({
  selector: 'app-seguridad-canales',
  templateUrl: './seguridad-canales.component.html',
  styleUrls: ['./seguridad-canales.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeguridadCanalesComponent implements OnInit, OnDestroy {
  readonly esAdministrador: boolean = (() => {
    try {
      return esFamiliaAdministrador(JSON.parse(localStorage.getItem('user') || '{}')?.rol);
    } catch {
      return false;
    }
  })();

  readonly canales = CANALES;
  activa = false;
  meses: Record<string, string> = {};
  alDesconectar = false;
  diasDesconectar = '';

  cargando = true;
  guardando = false;
  simulando = false;
  aviso: string | null = null;
  guardado = false;
  acciones: AccionSimulada[] | null = null;
  exportaciones: RegistroExportacion[] = [];
  errorExportaciones = false;

  private destroy$ = new Subject<void>();

  constructor(
    private servicio: SeguridadCanalesService,
    private auditoria: AuditoriaExportacionesService,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (!this.esAdministrador) return;
    this.servicio.leerRetencion().pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.aplicar(r?.data);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      () => {
        this.cargando = false;
        this.cdr.markForCheck();
      },
    );
    this.cargarExportaciones();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private aplicar(c: RetencionConfig | undefined): void {
    if (!c) return;
    this.activa = c.activa === true;
    this.meses = {};
    for (const canal of CANALES) {
      const m = c.mesesPorCanal?.[canal];
      if (m) this.meses[canal] = String(m);
    }
    this.alDesconectar = c.borrarAlDesconectar?.activo === true;
    this.diasDesconectar = c.borrarAlDesconectar?.dias ? String(c.borrarAlDesconectar.dias) : '';
  }

  private cargarExportaciones(): void {
    this.auditoria.listar(50).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.exportaciones = r?.data || [];
        this.errorExportaciones = false;
        this.cdr.markForCheck();
      },
      () => {
        this.errorExportaciones = true;
        this.cdr.markForCheck();
      },
    );
  }

  nombreCanal(c: string | null): string {
    if (!c || c === 'todos') return this.translate.instant('integrations.seguridad.canalTodos');
    const k = 'integrations.seguridad.canal.' + c;
    const v = this.translate.instant(k);
    return v === k ? c : v;
  }

  nombreTipo(t: string | null): string {
    const k = 'integrations.seguridad.tipo.' + t;
    const v = this.translate.instant(k);
    return v === k ? String(t || '—') : v;
  }

  /** Arma el cuerpo con lo que la persona escribió; devuelve null (y deja el aviso) si algo no sirve. */
  private armar(): Partial<RetencionConfig> | null {
    const mesesPorCanal: Partial<Record<CanalRetencion, number>> = {};
    for (const canal of CANALES) {
      const txt = String(this.meses[canal] ?? '').trim();
      if (!txt) continue;
      const n = Number(txt);
      if (!Number.isInteger(n) || n < 1 || n > 120) {
        this.aviso = this.translate.instant('integrations.seguridad.errorMeses', { canal: this.nombreCanal(canal) });
        return null;
      }
      mesesPorCanal[canal] = n;
    }
    let dias: number | null = null;
    if (this.alDesconectar) {
      dias = Number(String(this.diasDesconectar).trim());
      if (!Number.isInteger(dias) || dias < 1 || dias > 30) {
        this.aviso = this.translate.instant('integrations.seguridad.errorDias');
        return null;
      }
    }
    return { activa: this.activa, mesesPorCanal, borrarAlDesconectar: { activo: this.alDesconectar, dias } };
  }

  guardar(): void {
    if (this.guardando) return;
    this.aviso = null;
    this.guardado = false;
    const cuerpo = this.armar();
    if (!cuerpo) {
      this.cdr.markForCheck();
      return;
    }
    this.guardando = true;
    this.servicio.guardarRetencion(cuerpo).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.guardando = false;
        this.guardado = true;
        this.acciones = null;
        this.aplicar(r?.data);
        this.cdr.markForCheck();
      },
      (e) => {
        this.guardando = false;
        this.aviso = e?.error?.message || this.translate.instant('integrations.canalesExtra.errorGuardar');
        this.cdr.markForCheck();
      },
    );
  }

  simular(): void {
    if (this.simulando) return;
    this.simulando = true;
    this.aviso = null;
    this.servicio.simularRetencion().pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.simulando = false;
        this.acciones = r?.data?.acciones || [];
        this.cdr.markForCheck();
      },
      (e) => {
        this.simulando = false;
        this.aviso = e?.error?.message || this.translate.instant('integrations.seguridad.errorSimular');
        this.cdr.markForCheck();
      },
    );
  }

  get totalSimulado(): number {
    return (this.acciones || []).reduce((s, a) => s + (a.mensajes || 0), 0);
  }

  trackId(_i: number, r: RegistroExportacion): string {
    return r.id;
  }
}
