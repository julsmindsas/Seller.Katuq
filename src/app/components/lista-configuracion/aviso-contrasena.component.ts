import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ListaConfiguracionService } from './lista-configuracion.service';

const CLAVE = 'avisoContrasenaOcultoHasta';

/**
 * «Cambia tu contraseña» (ticket 1620): franja del encabezado, solo si la empresa encendió la caducidad y a esta persona
 * se le acerca o se le pasó el plazo. No bloquea nada. «Recordármelo mañana» la oculta hasta el día siguiente.
 */
@Component({
  selector: 'app-aviso-contrasena',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  template: `
    <div class="ac-franja" *ngIf="mostrar && !oculto" role="status">
      <i class="fa fa-key ac-icono" aria-hidden="true"></i>
      <span class="ac-texto">{{ (vencida ? 'listaConfiguracion.contrasena.avisoVencida' : 'listaConfiguracion.contrasena.avisoPronto') | translate:{ dias: dias } }}</span>
      <a class="ac-btn" routerLink="/usuarios/editarUsuario">{{ 'listaConfiguracion.contrasena.cambiar' | translate }}</a>
      <button type="button" class="ac-ocultar" (click)="ocultarHoy()">{{ 'cobro.aviso.manana' | translate }}</button>
    </div>
  `,
  styles: [`
    .ac-franja { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 8px 16px; background: var(--ds-info-soft, #E7F1FF); color: var(--ds-info, #1E6FD9); border-bottom: 1px solid var(--ds-line-soft, #E4DDFB); font-size: 14px; }
    .ac-icono { font-size: 16px; }
    .ac-texto { flex: 1; min-width: 200px; color: inherit; font-size: 14px; font-weight: 600; }
    .ac-btn { background: #5F3FE0; color: #fff; border-radius: 11px; padding: 6px 14px; font-weight: 800; letter-spacing: normal; text-decoration: none; }
    .ac-ocultar { background: transparent; border: 0; color: inherit; font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }
    .ac-btn:focus-visible, .ac-ocultar:focus-visible { outline: 3px solid #7C5CFF !important; outline-offset: 2px; }
  `],
})
export class AvisoContrasenaComponent implements OnInit {
  mostrar = false;
  vencida = false;
  dias = 0;
  oculto = false;

  constructor(private readonly servicio: ListaConfiguracionService) {}

  ngOnInit(): void {
    this.oculto = Number(localStorage.getItem(CLAVE) || 0) > Date.now();
    this.servicio.avisoContrasena().subscribe({
      next: (r) => { this.mostrar = !!r.data?.aviso; this.vencida = !!r.data?.vencida; this.dias = r.data?.diasRestantes || 0; },
      error: () => (this.mostrar = false),
    });
  }

  ocultarHoy(): void {
    const manana = new Date(); manana.setHours(24, 0, 0, 0);
    localStorage.setItem(CLAVE, String(manana.getTime()));
    this.oculto = true;
  }
}
