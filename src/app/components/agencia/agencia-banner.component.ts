import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { leerSesionAgencia, SesionAgencia } from '../../shared/services/interceptor/agencia-sesion';

/**
 * Ticket 1253: franja que avisa «Estás trabajando en <comercio> como agencia» y lleva de vuelta a «Mis comercios».
 * Solo se dibuja con una sesión de agencia abierta.
 */
@Component({
  selector: 'app-agencia-banner',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="ab" *ngIf="sesion" role="status">
      <span class="ab__texto">Trabajando en <strong class="ab__nombre">{{ sesion.empresaNombre }}</strong> como agencia · {{ sesion.role }}</span>
      <a class="ab__volver" routerLink="/agencia/comercios">Volver a mis comercios</a>
    </div>`,
  styles: [`
    .ab { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin: 0 0 14px;
      padding: 10px 14px; border: 1px solid #e4e0f5; border-radius: 11px; background: #f4f2fc; }
    .ab__texto { color: #211f3a; font-size: 0.9rem; letter-spacing: normal; }
    .ab__nombre { color: #5f3fe0; font-weight: 700; }
    .ab__volver { color: #5f3fe0; font-weight: 700; font-size: 0.9rem; letter-spacing: normal; text-decoration: none;
      &:hover { text-decoration: underline; }
      &:focus-visible { outline: 3px solid #7c5cff !important; border-radius: 4px; } }
  `],
})
export class AgenciaBannerComponent implements OnInit {
  sesion: SesionAgencia | null = null;

  ngOnInit(): void { this.sesion = leerSesionAgencia(); }
}
