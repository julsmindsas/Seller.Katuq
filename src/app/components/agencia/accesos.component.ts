import { Component, OnInit } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import { AgencyAccessService, Concesion, EventoConcesion, ROLES_AGENCIA, RolAgencia } from './agencia.service';

/**
 * Ticket 1253 (modo agencia): «Accesos de agencia» del comercio. El administrador invita a una persona de una
 * agencia a trabajar en los Sitios, elige qué rol tiene, hasta cuándo y si ve la medición, y puede retirar el acceso
 * en cualquier momento (se corta al instante). Ve también qué hizo la agencia.
 */
@Component({
  selector: 'app-accesos-agencia',
  templateUrl: './accesos.component.html',
  styleUrls: ['./accesos.component.scss'],
})
export class AccesosAgenciaComponent implements OnInit {
  readonly roles = ROLES_AGENCIA;
  filas: Concesion[] = [];
  cargando = true;
  habilitado = true;
  error = '';
  ocupado = '';

  nuevo = { email: '', role: 'agency_editor' as RolAgencia, dias: 90, medicion: false };
  enviando = false;

  abierta: Concesion | null = null;
  eventos: EventoConcesion[] = [];
  cargandoEventos = false;

  constructor(private agencia: AgencyAccessService, private toastr: ToastrService) {}

  ngOnInit(): void {
    this.agencia.habilitado().subscribe((h) => {
      this.habilitado = h;
      if (!h) { this.cargando = false; return; }
      this.cargar();
    });
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.agencia.concesiones().subscribe({
      next: (f) => { this.filas = f; this.cargando = false; },
      error: (e) => { this.error = e?.error?.message || 'No pudimos cargar los accesos.'; this.cargando = false; },
    });
  }

  rol(r: string): string { return ROLES_AGENCIA.find((x) => x.valor === r)?.nombre || r; }

  estado(c: Concesion): string {
    return { invited: 'Invitada', active: 'Activa', revoked: 'Retirada', declined: 'Rechazada', expired: 'Vencida' }[c.status] || c.status;
  }
  clase(c: Concesion): string {
    return { invited: 'cfg-pill--info', active: 'cfg-pill--ok', revoked: 'cfg-pill--neutro', declined: 'cfg-pill--neutro', expired: 'cfg-pill--warn' }[c.status] || 'cfg-pill--neutro';
  }

  get correoValido(): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.nuevo.email.trim()); }

  invitar(): void {
    if (!this.correoValido || this.enviando) return;
    this.enviando = true;
    const dias = Math.min(730, Math.max(1, Number(this.nuevo.dias) || 90));
    this.agencia.invitar({
      email: this.nuevo.email.trim(),
      role: this.nuevo.role,
      expiresAt: new Date(Date.now() + dias * 86400000).toISOString(),
      permissions: { measurement: this.nuevo.medicion },
    }).subscribe({
      next: () => {
        this.enviando = false;
        this.toastr.success('Invitación enviada. La persona debe aceptarla desde «Mis comercios».');
        this.nuevo = { email: '', role: 'agency_editor', dias: 90, medicion: false };
        this.cargar();
      },
      error: (e) => { this.enviando = false; this.toastr.error(e?.error?.message || 'No se pudo enviar la invitación.'); },
    });
  }

  cambiarRol(c: Concesion, role: RolAgencia): void {
    if (role === c.role) return;
    this.ocupado = c.id;
    this.agencia.actualizar(c.id, { role }).subscribe({
      next: () => { this.ocupado = ''; this.toastr.success('Rol actualizado. La sesión abierta se renueva sola.'); this.cargar(); },
      error: (e) => { this.ocupado = ''; this.toastr.error(e?.error?.message || 'No se pudo cambiar el rol.'); this.cargar(); },
    });
  }

  cambiarMedicion(c: Concesion, valor: boolean): void {
    this.ocupado = c.id;
    this.agencia.actualizar(c.id, { permissions: { measurement: valor } }).subscribe({
      next: () => { this.ocupado = ''; this.cargar(); },
      error: (e) => { this.ocupado = ''; this.toastr.error(e?.error?.message || 'No se pudo cambiar el permiso.'); this.cargar(); },
    });
  }

  revocar(c: Concesion): void {
    if (!window.confirm(`¿Retirar el acceso a ${c.granteeEmail}? Se corta de inmediato.`)) return;
    this.ocupado = c.id;
    this.agencia.revocar(c.id).subscribe({
      next: () => { this.ocupado = ''; this.toastr.success('Acceso retirado.'); this.cargar(); },
      error: (e) => { this.ocupado = ''; this.toastr.error(e?.error?.message || 'No se pudo retirar el acceso.'); },
    });
  }

  verActividad(c: Concesion): void {
    if (this.abierta?.id === c.id) { this.abierta = null; return; }
    this.abierta = c;
    this.eventos = [];
    this.cargandoEventos = true;
    this.agencia.actividad(c.id).subscribe({
      next: (e) => { this.eventos = e; this.cargandoEventos = false; },
      error: () => { this.cargandoEventos = false; },
    });
  }

  etiqueta(tipo: string): string {
    return ({
      granted: 'Invitación enviada', accepted: 'Invitación aceptada', declined: 'Invitación rechazada', revoked: 'Acceso retirado',
      updated: 'Permisos cambiados', session_issued: 'Entró a los sitios', session_denied: 'Intento de entrada negado', write: 'Hizo cambios',
    } as { [k: string]: string })[tipo] || tipo;
  }
}
