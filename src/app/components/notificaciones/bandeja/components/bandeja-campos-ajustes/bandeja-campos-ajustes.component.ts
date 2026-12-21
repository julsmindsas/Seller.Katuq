import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { CampoChat, GestionService, TipoCampoChat } from '../../../../../shared/services/messaging/gestion.service';
import { ColaAtencion } from '../../../../../shared/services/messaging/messaging.models';

/**
 * Ticket 1675: define los campos personalizados del chat (solo administrador). Cada campo tiene un tipo con su
 * validación lista (cédula, NIT, correo, celular, número de pedido, número, texto o lista de opciones), las colas donde
 * aplica y si es obligatorio para cerrar a mano. El servidor valida y vuelve a exigir el rol.
 */
@Component({
  selector: 'app-bandeja-campos-ajustes',
  templateUrl: './bandeja-campos-ajustes.component.html',
  styleUrls: ['./bandeja-campos-ajustes.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaCamposAjustesComponent implements OnInit {
  @Input() colas: ColaAtencion[] = [];

  campos: (CampoChat & { opcionesTexto?: string })[] = [];
  cargando = true;
  guardando = false;
  ok = false;
  error = '';
  readonly max = 15;
  /** Claves completas y literales de cada tipo (así el chequeo de i18n las encuentra). */
  readonly tipos: ReadonlyArray<{ id: TipoCampoChat; clave: string }> = [
    { id: 'texto', clave: 'notificaciones.campos.tipo.texto' },
    { id: 'numero', clave: 'notificaciones.campos.tipo.numero' },
    { id: 'lista', clave: 'notificaciones.campos.tipo.lista' },
    { id: 'cedula', clave: 'notificaciones.campos.tipo.cedula' },
    { id: 'nit', clave: 'notificaciones.campos.tipo.nit' },
    { id: 'correo', clave: 'notificaciones.campos.tipo.correo' },
    { id: 'celular', clave: 'notificaciones.campos.tipo.celular' },
    { id: 'pedido', clave: 'notificaciones.campos.tipo.pedido' },
  ];

  constructor(
    private readonly gestion: GestionService,
    private readonly traducir: TranslateService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.gestion.campos().subscribe({
      next: (r) => {
        this.campos = (r.campos || []).map((c) => ({ ...c, opcionesTexto: (c.opciones || []).join('\n') }));
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargando = false;
        this.error = this.traducir.instant('notificaciones.campos.ajustes.errorCarga');
        this.cdr.markForCheck();
      },
    });
  }

  get colasActivas(): ColaAtencion[] {
    return (this.colas || []).filter((c) => c.activa && c.id);
  }

  agregar(): void {
    if (this.campos.length >= this.max) return;
    this.campos = [...this.campos, { nombre: '', tipo: 'texto' }];
    this.tocar();
  }

  quitar(i: number): void {
    this.campos = this.campos.filter((_, k) => k !== i);
    this.tocar();
  }

  cambiar(i: number, parte: Partial<CampoChat & { opcionesTexto?: string }>): void {
    this.campos = this.campos.map((c, k) => (k === i ? { ...c, ...parte } : c));
    this.tocar();
  }

  aplicaEn(c: CampoChat, colaId: string): boolean {
    return !!c.colas && c.colas.includes(colaId);
  }

  alternarCola(i: number, colaId: string, marcado: boolean): void {
    const c = this.campos[i];
    const actuales = new Set(c.colas || []);
    if (marcado) actuales.add(colaId);
    else actuales.delete(colaId);
    this.cambiar(i, { colas: [...actuales] });
  }

  tocar(): void {
    this.ok = false;
    this.error = '';
  }

  guardar(): void {
    if (this.guardando) return;
    this.guardando = true;
    this.tocar();
    const cuerpo: CampoChat[] = this.campos.map((c) => ({
      ...(c.id ? { id: c.id } : {}),
      nombre: c.nombre,
      tipo: c.tipo,
      ...(c.tipo === 'lista' ? { opciones: (c.opcionesTexto || '').split('\n').map((o) => o.trim()).filter(Boolean) } : {}),
      ...(c.colas && c.colas.length ? { colas: c.colas } : {}),
      ...(c.obligatorioAlCerrar ? { obligatorioAlCerrar: true } : {}),
    }));
    this.gestion.guardarCampos(cuerpo).subscribe({
      next: (r) => {
        this.campos = (r.campos || []).map((c) => ({ ...c, opcionesTexto: (c.opciones || []).join('\n') }));
        this.guardando = false;
        this.ok = true;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.status === 422 && e?.error?.message ? e.error.message : this.traducir.instant('notificaciones.campos.ajustes.errorGuardar');
        this.cdr.markForCheck();
      },
    });
  }

  trackIndice(i: number): number {
    return i;
  }
}
