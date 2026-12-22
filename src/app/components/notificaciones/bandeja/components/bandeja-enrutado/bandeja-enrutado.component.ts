import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';

import { Enrutado, GestionService, OpcionMenu, ReglaEnrutado } from '../../../../../shared/services/messaging/gestion.service';
import { ColaAtencion } from '../../../../../shared/services/messaging/messaging.models';

const TIPOS: ReadonlyArray<ReglaEnrutado['tipo']> = ['palabra', 'producto', 'anuncio', 'enlace'];

/**
 * Ticket 1694: enrutado de entrada de la bandeja. Menú inicial (el cliente elige con quién hablar) y reglas por el
 * primer mensaje (palabra clave, producto del catálogo, anuncio o enlace/QR). Todo apagado hasta que el administrador
 * lo configure; el servidor valida y vuelve a exigir el rol.
 */
@Component({
  selector: 'app-bandeja-enrutado',
  templateUrl: './bandeja-enrutado.component.html',
  styleUrls: ['./bandeja-enrutado.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaEnrutadoComponent implements OnInit {
  /** Colas del comercio (solo las activas se ofrecen). */
  @Input() colas: ColaAtencion[] = [];

  m: Enrutado = vacio();
  cargando = true;
  guardando = false;
  ok = false;
  error = '';
  readonly tipos = TIPOS;
  readonly claveTipo: Record<string, string> = {
    palabra: 'notificaciones.enrutado.reglas.tipo_palabra',
    producto: 'notificaciones.enrutado.reglas.tipo_producto',
    anuncio: 'notificaciones.enrutado.reglas.tipo_anuncio',
    enlace: 'notificaciones.enrutado.reglas.tipo_enlace',
  };
  readonly maxOpciones = 9;
  readonly maxReglas = 20;

  constructor(
    private readonly gestion: GestionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.gestion.enrutado().subscribe({
      next: (e) => {
        this.m = {
          menu: { ...vacio().menu, ...(e.menu || {}), textos: { general: '', ...(e.menu?.textos || {}) }, opciones: [...(e.menu?.opciones || [])] },
          reglas: [...(e.reglas || [])],
        };
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.enrutado.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  get colasActivas(): ColaAtencion[] {
    return (this.colas || []).filter((c) => c.activa && c.id);
  }

  textoMenu(canal: 'general' | 'whatsapp' | 'instagram' | 'facebook'): string {
    return (this.m.menu.textos as Record<string, string | undefined>)[canal] || '';
  }

  alTexto(canal: 'general' | 'whatsapp' | 'instagram' | 'facebook', v: string): void {
    this.m = { ...this.m, menu: { ...this.m.menu, textos: { ...this.m.menu.textos, [canal]: v } } };
    this.limpiarAviso();
  }

  alMenu(campo: 'activo' | 'invalida' | 'intentos', v: any): void {
    this.m = { ...this.m, menu: { ...this.m.menu, [campo]: campo === 'intentos' ? Number(v) : v } };
    this.limpiarAviso();
  }

  agregarOpcion(): void {
    if (this.m.menu.opciones.length >= this.maxOpciones) return;
    const cola = this.colasActivas[0];
    this.m = { ...this.m, menu: { ...this.m.menu, opciones: [...this.m.menu.opciones, { etiqueta: '', colaId: cola?.id || '' }] } };
    this.limpiarAviso();
  }

  cambiarOpcion(i: number, cambio: Partial<OpcionMenu>): void {
    const lista = this.m.menu.opciones.map((o, j) => (j === i ? { ...o, ...cambio } : o));
    this.m = { ...this.m, menu: { ...this.m.menu, opciones: lista } };
    this.limpiarAviso();
  }

  quitarOpcion(i: number): void {
    this.m = { ...this.m, menu: { ...this.m.menu, opciones: this.m.menu.opciones.filter((_, j) => j !== i) } };
    this.limpiarAviso();
  }

  agregarRegla(): void {
    if (this.m.reglas.length >= this.maxReglas) return;
    this.m = { ...this.m, reglas: [...this.m.reglas, { tipo: 'palabra', colaId: this.colasActivas[0]?.id || '', valor: '' }] };
    this.limpiarAviso();
  }

  cambiarRegla(i: number, cambio: Partial<ReglaEnrutado>): void {
    this.m = { ...this.m, reglas: this.m.reglas.map((r, j) => (j === i ? { ...r, ...cambio } : r)) };
    this.limpiarAviso();
  }

  quitarRegla(i: number): void {
    this.m = { ...this.m, reglas: this.m.reglas.filter((_, j) => j !== i) };
    this.limpiarAviso();
  }

  pideValor(r: ReglaEnrutado): boolean {
    return r.tipo === 'palabra' || r.tipo === 'enlace' || r.tipo === 'anuncio';
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.ok = false;
    this.error = '';
    const envio: Enrutado = {
      menu: { ...this.m.menu, opciones: this.m.menu.opciones.map((o) => ({ etiqueta: o.etiqueta.trim(), colaId: o.colaId })) },
      reglas: this.m.reglas.map((r) => ({ ...(r.id ? { id: r.id } : {}), tipo: r.tipo, colaId: r.colaId, ...(r.valor?.trim() ? { valor: r.valor.trim() } : {}) })),
    };
    this.gestion.guardarEnrutado(envio).subscribe({
      next: () => {
        this.guardando = false;
        this.ok = true;
        this.cdr.markForCheck();
      },
      error: (e: HttpErrorResponse) => {
        this.guardando = false;
        this.error = (e?.error?.message as string) || this.traducir.instant('notificaciones.enrutado.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }

  trackIndice(i: number): number {
    return i;
  }

  private limpiarAviso(): void {
    this.ok = false;
    this.error = '';
  }
}

function vacio(): Enrutado {
  return { menu: { activo: false, textos: { general: '' }, invalida: '', intentos: 2, opciones: [] }, reglas: [] };
}
