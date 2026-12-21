import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { CasoAyuda, EstadoCaso, MesaAyudaService, NuevoCaso, PrioridadCaso } from './mesa-ayuda.service';

const ESTADOS: EstadoCaso[] = ['abierto', 'en_proceso', 'resuelto', 'cerrado'];
const PRIORIDADES: PrioridadCaso[] = ['baja', 'media', 'alta'];

/**
 * Mesa de ayuda de los clientes finales del comercio (ticket 1320, Fase 2). Es aparte de «Soporte», que es la mesa del
 * comercio con el equipo de Katuq. Los casos llegan por registro manual, desde un chat (WhatsApp, Instagram o Facebook)
 * o por el formulario público de la empresa.
 */
@Component({
  selector: 'app-mesa-ayuda',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './mesa-ayuda.component.html',
  styleUrls: ['./mesa-ayuda.component.scss'],
})
export class MesaAyudaComponent implements OnInit {
  readonly ESTADOS = ESTADOS;
  readonly PRIORIDADES = PRIORIDADES;
  casos: CasoAyuda[] = [];
  estado: EstadoCaso | '' = '';
  texto = '';
  cargando = true;
  error: string | null = null;

  nuevo: NuevoCaso & { nombre?: string; email?: string; telefono?: string } | null = null;
  guardando = false;
  errorNuevo: string | null = null;

  abierto: CasoAyuda | null = null;
  nota = '';
  responsable = '';
  ocupado = false;

  formulario: { activo: boolean; codigo: string | null } | null = null;
  readonly esAdmin = (() => {
    try { return ['administrador', 'super administrador'].includes(String(JSON.parse(localStorage.getItem('user') || '{}')?.rol || '').trim().toLowerCase()); } catch { return false; }
  })();

  constructor(private readonly servicio: MesaAyudaService, private readonly translate: TranslateService, private readonly toastr: ToastrService) {}

  ngOnInit(): void {
    this.cargar();
    if (this.esAdmin) this.servicio.formulario().subscribe({ next: (r) => (this.formulario = r.data), error: () => (this.formulario = null) });
  }

  get enlaceFormulario(): string {
    return this.formulario?.codigo ? `${window.location.origin}/ayuda-cliente/${this.formulario.codigo}` : '';
  }

  private mensaje(e: any, porDefecto: string): string {
    return (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant(porDefecto);
  }

  cargar(): void {
    this.cargando = true;
    this.error = null;
    this.servicio.listar(this.estado, this.texto.trim()).subscribe({
      next: (r) => { this.casos = r.data || []; this.cargando = false; },
      error: (e) => { this.cargando = false; this.casos = []; this.error = this.mensaje(e, 'mesaAyuda.errorCargar'); },
    });
  }

  elegirEstado(e: EstadoCaso | ''): void { this.estado = e; this.cargar(); }

  abrirNuevo(): void { this.nuevo = { asunto: '', descripcion: '', prioridad: 'media' }; this.errorNuevo = null; }

  guardarNuevo(): void {
    if (!this.nuevo) return;
    const { nombre, email, telefono, ...resto } = this.nuevo;
    const cliente: any = {};
    if (nombre?.trim()) cliente.nombre = nombre.trim();
    if (email?.trim()) cliente.email = email.trim();
    if (telefono?.trim()) cliente.telefono = telefono.trim();
    this.guardando = true;
    this.errorNuevo = null;
    this.servicio.crear({ ...resto, cliente }).subscribe({
      next: () => { this.guardando = false; this.nuevo = null; this.toastr.success(this.translate.instant('mesaAyuda.creado')); this.cargar(); },
      error: (e) => { this.guardando = false; this.errorNuevo = this.mensaje(e, 'mesaAyuda.errorCrear'); },
    });
  }

  abrir(c: CasoAyuda): void {
    if (this.abierto?.id === c.id) { this.abierto = null; return; }
    this.abierto = null; this.nota = '';
    this.servicio.obtener(c.id).subscribe({
      next: (r) => { this.abierto = r.data; this.responsable = r.data.responsable || ''; },
      error: (e) => (this.error = this.mensaje(e, 'mesaAyuda.errorCargar')),
    });
  }

  private actualizarLista(c: CasoAyuda): void {
    this.abierto = c;
    this.casos = this.casos.map((x) => (x.id === c.id ? { ...x, ...c, notas: undefined, descripcion: undefined } : x));
  }

  cambiar(cambios: { estado?: EstadoCaso; prioridad?: PrioridadCaso; responsable?: string }): void {
    if (!this.abierto || this.ocupado) return;
    this.ocupado = true;
    this.servicio.cambiar(this.abierto.id, cambios).subscribe({
      next: (r) => { this.ocupado = false; this.actualizarLista(r.data); },
      error: (e) => { this.ocupado = false; this.toastr.error(this.mensaje(e, 'mesaAyuda.errorGuardar')); },
    });
  }

  anotar(): void {
    if (!this.abierto || !this.nota.trim() || this.ocupado) return;
    this.ocupado = true;
    this.servicio.anotar(this.abierto.id, this.nota.trim()).subscribe({
      next: (r) => { this.ocupado = false; this.nota = ''; this.actualizarLista(r.data); },
      error: (e) => { this.ocupado = false; this.toastr.error(this.mensaje(e, 'mesaAyuda.errorGuardar')); },
    });
  }

  activarFormulario(): void {
    this.servicio.activarFormulario().subscribe({ next: (r) => (this.formulario = r.data), error: (e) => this.toastr.error(this.mensaje(e, 'mesaAyuda.errorGuardar')) });
  }

  desactivarFormulario(): void {
    this.servicio.desactivarFormulario().subscribe({ next: (r) => (this.formulario = r.data), error: (e) => this.toastr.error(this.mensaje(e, 'mesaAyuda.errorGuardar')) });
  }

  copiarEnlace(): void {
    navigator.clipboard?.writeText(this.enlaceFormulario).then(() => this.toastr.success(this.translate.instant('mesaAyuda.formulario.copiado')));
  }

  fecha(iso: string): string { return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }); }
  porId(_: number, c: CasoAyuda): string { return c.id; }
}
