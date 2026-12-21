import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { SavedReport } from '../model/report-spec.interfaces';
import {
  CanalEnvio, ConfigAlertas, DIAS_SEMANA, EnviosRespuesta, NOMBRE_ALERTA, NOMBRE_CANAL, ProgramacionEnvio,
  cuerpoDeEnvio, programacionNueva, revisarEnvio, textoDeCanales, textoDeFrecuencia, textoDelModo,
} from '../model/envios';

/**
 * Envíos y alertas (ticket 1341): resúmenes programados por WhatsApp, correo o aviso en Katuq, y alertas que solo avisan
 * cuando hay algo para atender. Solo administración los configura. Cada persona recibe únicamente lo que su rol puede ver;
 * quien ve solo lo suyo recibe solo lo suyo. El interruptor general de la plataforma decide si los envíos salen de verdad.
 */
@Component({
  selector: 'app-envios',
  templateUrl: './envios.component.html',
  styleUrls: ['./envios.component.scss'],
})
export class EnviosComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  readonly dias = DIAS_SEMANA;
  readonly canales: CanalEnvio[] = ['whatsapp', 'correo', 'katuq'];
  readonly nombreCanal = NOMBRE_CANAL;
  readonly nombreAlerta = NOMBRE_ALERTA;
  readonly roles = ['Administrador', 'Gerente', 'Tesorero', 'Vendedor', 'Bodega'];

  cargando = true;
  error: string | null = null;
  datos: EnviosRespuesta | null = null;
  reportes: SavedReport[] = [];
  textoModo = '';

  editando: ProgramacionEnvio | null = null;
  editandoId: string | null = null;
  errorForm: string | null = null;
  guardando = false;
  usuariosTexto = '';
  externoNombre = ''; externoContacto = '';
  vista: { whatsapp: string; asunto: string; katuq: { titulo: string; texto: string } } | null = null;

  alertas: ConfigAlertas | null = null;
  guardandoAlertas = false;

  constructor(private readonly reports: ReportsService, private readonly router: Router) {}

  ngOnInit(): void {
    this.cargar();
    this.reports.list().pipe(takeUntil(this.destroy$)).subscribe({ next: (l) => (this.reportes = l || []), error: () => (this.reportes = []) });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  volver(): void { this.router.navigate(['/dashboards']); }
  tipos(): string[] { return Object.keys(this.nombreAlerta); }
  frecuencia(p: ProgramacionEnvio): string { return textoDeFrecuencia(p); }
  canalesTexto(p: ProgramacionEnvio): string { return textoDeCanales(p.canales); }

  cargar(): void {
    this.cargando = true; this.error = null;
    this.reports.getEnvios().pipe(takeUntil(this.destroy$)).subscribe({
      next: (d) => { this.datos = d; this.alertas = JSON.parse(JSON.stringify(d.alertas)); this.textoModo = textoDelModo(d.modo); this.cargando = false; },
      error: (e: HttpErrorResponse) => {
        this.cargando = false;
        this.error = e?.status === 403 ? 'Solo administración configura los envíos y las alertas.' : 'No se pudieron leer los envíos. Vuelve a intentarlo.'; // i18n-ignorar: texto nuevo, sin traducir
      },
    });
  }

  nuevo(): void { this.editando = programacionNueva(); this.editandoId = null; this.usuariosTexto = ''; this.errorForm = null; this.vista = null; }
  editar(p: ProgramacionEnvio): void {
    this.editando = JSON.parse(JSON.stringify(p)); this.editandoId = p.id || null; this.errorForm = null; this.vista = null;
    this.usuariosTexto = (p.destinatarios?.usuarios || []).join(', ');
  }
  cancelar(): void { this.editando = null; this.editandoId = null; this.vista = null; }

  alternarCanal(c: CanalEnvio): void {
    if (!this.editando) return;
    const l = this.editando.canales;
    this.editando.canales = l.includes(c) ? l.filter((x) => x !== c) : [...l, c];
  }
  alternarRol(r: string): void {
    if (!this.editando) return;
    const l = this.editando.destinatarios.roles;
    this.editando.destinatarios.roles = l.includes(r) ? l.filter((x) => x !== r) : [...l, r];
  }
  agregarExterno(): void {
    if (!this.editando) return;
    const nombre = this.externoNombre.trim(); const c = this.externoContacto.trim();
    if (!nombre || !c) { this.errorForm = 'Escribe el nombre y el correo o celular.'; return; } // i18n-ignorar: texto nuevo, sin traducir
    this.editando.destinatarios.externos = [...this.editando.destinatarios.externos, c.includes('@') ? { nombre, correo: c.toLowerCase() } : { nombre, celular: c.replace(/[\s()-]/g, '') }];
    this.externoNombre = ''; this.externoContacto = ''; this.errorForm = null;
  }
  quitarExterno(i: number): void { if (this.editando) this.editando.destinatarios.externos = this.editando.destinatarios.externos.filter((_, k) => k !== i); }

  guardar(): void {
    const p = this.editando; if (!p || this.guardando) return;
    p.destinatarios.usuarios = this.usuariosTexto.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const motivo = revisarEnvio(p, true);
    if (motivo) { this.errorForm = motivo; return; }
    this.guardando = true; this.errorForm = null;
    const cuerpo = cuerpoDeEnvio(p);
    const op = this.editandoId ? this.reports.editarEnvio(this.editandoId, cuerpo) : this.reports.crearEnvio(cuerpo);
    op.pipe(takeUntil(this.destroy$)).subscribe({
      next: () => { this.guardando = false; this.editando = null; this.editandoId = null; this.cargar(); },
      error: (e: HttpErrorResponse) => { this.guardando = false; this.errorForm = e?.error?.error || 'No se pudo guardar. Vuelve a intentarlo.'; }, // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  alternarActiva(p: ProgramacionEnvio): void {
    if (!p.id) return;
    this.reports.editarEnvio(p.id, cuerpoDeEnvio({ ...p, activa: p.activa === false })).pipe(takeUntil(this.destroy$)).subscribe({ next: () => this.cargar(), error: () => (this.error = 'No se pudo cambiar.') }); // i18n-ignorar: texto nuevo, sin traducir
  }

  borrar(p: ProgramacionEnvio): void {
    if (!p.id) return;
    Swal.fire({ title: `¿Borrar «${p.nombre}»?`, text: 'Dejará de enviarse.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Borrar', cancelButtonText: 'Cancelar' }).then((r) => { // i18n-ignorar: texto nuevo, sin traducir
      if (r.isConfirmed) this.reports.borrarEnvio(p.id as string).pipe(takeUntil(this.destroy$)).subscribe({ next: () => this.cargar(), error: () => (this.error = 'No se pudo borrar.') }); // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  /** Prueba contigo: manda solo a quien la pide (si el envío está encendido) y muestra cómo se ve el mensaje. */
  probar(p: ProgramacionEnvio): void {
    if (!p.id) return;
    this.editando = null;
    this.reports.probarEnvio(p.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.vista = r.vistaPrevia;
        const titulo = r.estado === 'apagada' ? 'Así se vería' : r.enviados ? 'Te lo enviamos a ti' : 'Esto es lo que se enviaría'; // i18n-ignorar: texto nuevo, sin traducir
        Swal.fire({ icon: 'info', title: titulo, text: r.estado === 'apagada' ? 'Los envíos todavía no están encendidos, así que no se mandó nada.' : undefined, timer: 2600, showConfirmButton: false }); // i18n-ignorar: texto nuevo, sin traducir
      },
      error: () => (this.error = 'No se pudo preparar la prueba.'), // i18n-ignorar: texto nuevo, sin traducir
    });
  }

  // ── Alertas ──
  guardarAlertas(): void {
    if (!this.alertas || this.guardandoAlertas) return;
    this.guardandoAlertas = true;
    const { activas, canales, destinatarios, reglas } = this.alertas;
    this.reports.guardarAlertas({ activas, canales, destinatarios, reglas }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => { this.guardandoAlertas = false; this.cargar(); Swal.fire({ icon: 'success', title: 'Alertas guardadas', timer: 1400, showConfirmButton: false }); }, // i18n-ignorar: texto nuevo, sin traducir
      error: (e: HttpErrorResponse) => { this.guardandoAlertas = false; this.error = e?.error?.error || 'No se pudieron guardar las alertas.'; }, // i18n-ignorar: texto nuevo, sin traducir
    });
  }
  alternarCanalAlerta(c: CanalEnvio): void {
    if (!this.alertas) return;
    this.alertas.canales = this.alertas.canales.includes(c) ? this.alertas.canales.filter((x) => x !== c) : [...this.alertas.canales, c];
  }
  usuariosAlertas(): string { return (this.alertas?.destinatarios?.usuarios || []).join(', '); }
  cambiarUsuariosAlertas(t: string): void {
    if (this.alertas) this.alertas.destinatarios = { ...this.alertas.destinatarios, usuarios: t.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean) };
  }
  silenciada(tipo: string): string | null {
    const h = this.datos?.alertas?.silenciadas?.[tipo];
    return h && Date.parse(h) > Date.now() ? h.slice(0, 10) : null;
  }
  silenciar(tipo: string, dias: number): void {
    this.reports.silenciarAlerta(tipo, dias).pipe(takeUntil(this.destroy$)).subscribe({ next: () => this.cargar(), error: () => (this.error = 'No se pudo cambiar el silencio.') }); // i18n-ignorar: texto nuevo, sin traducir
  }
}
