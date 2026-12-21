import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AgencyAccessService, MiConcesion, ROLES_AGENCIA } from './agencia.service';

/**
 * Ticket 1253 (modo agencia): «Mis comercios». Lista los comercios que le dieron acceso a la persona. Aquí acepta o
 * rechaza una invitación y entra a trabajar en los Sitios del comercio. El acceso de cada comercio lo da y lo retira
 * ese comercio; esta pantalla no cambia nada de eso.
 */
@Component({
  selector: 'app-mis-comercios',
  templateUrl: './mis-comercios.component.html',
  styleUrls: ['./mis-comercios.component.scss'],
})
export class MisComerciosComponent implements OnInit {
  filas: MiConcesion[] = [];
  cargando = true;
  habilitado = true;
  error = '';
  ocupado = '';

  constructor(private agencia: AgencyAccessService, private router: Router, private toastr: ToastrService) {}

  ngOnInit(): void {
    // Al llegar aquí se sale de cualquier comercio en el que se estuviera trabajando.
    this.agencia.salir();
    this.agencia.habilitado().subscribe((h) => {
      this.habilitado = h;
      if (!h) { this.cargando = false; return; }
      this.cargar();
    });
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.agencia.misComercios().subscribe({
      next: (f) => { this.filas = f; this.cargando = false; },
      error: (e) => { this.error = e?.error?.message || 'No pudimos cargar tus comercios.'; this.cargando = false; },
    });
  }

  rol(r: string): string { return ROLES_AGENCIA.find((x) => x.valor === r)?.nombre || r; }

  aceptar(f: MiConcesion): void {
    this.ocupado = f.id;
    this.agencia.aceptar(f.id).subscribe({
      next: () => { this.ocupado = ''; this.toastr.success('Ya puedes entrar a ' + f.comercio.nombre); this.cargar(); },
      error: (e) => { this.ocupado = ''; this.toastr.error(e?.error?.message || 'No se pudo aceptar la invitación.'); },
    });
  }

  rechazar(f: MiConcesion): void {
    this.ocupado = f.id;
    this.agencia.rechazar(f.id).subscribe({
      next: () => { this.ocupado = ''; this.cargar(); },
      error: (e) => { this.ocupado = ''; this.toastr.error(e?.error?.message || 'No se pudo rechazar la invitación.'); },
    });
  }

  entrar(f: MiConcesion): void {
    this.ocupado = f.id;
    this.agencia.entrar(f.id).subscribe({
      next: () => { this.ocupado = ''; this.router.navigate(['/sitios']); },
      error: (e) => { this.ocupado = ''; this.toastr.error(e?.error?.message || 'No pudimos abrir este comercio.'); this.cargar(); },
    });
  }
}
