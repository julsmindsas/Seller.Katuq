import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CobroService, ConsumoPlan } from '../cobro.service';

const ROLES = ['administrador', 'tesorero', 'super administrador'];

/**
 * Consumo del mes contra lo que incluye el plan (ticket 1619). SOLO informa: no bloquea ni cobra. Avisa al 80 % y al
 * 100 % de cada tope. Los usos sin tope se muestran como número, sin barra. Se ve para Administrador y Tesorero.
 */
@Component({
  selector: 'app-consumo-plan',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './consumo-plan.component.html',
  styleUrls: ['./consumo-plan.component.scss'],
})
export class ConsumoPlanComponent implements OnInit {
  consumo: ConsumoPlan | null = null;
  visible = false;

  constructor(private readonly cobro: CobroService) {}

  ngOnInit(): void {
    try {
      const rol = String(JSON.parse(localStorage.getItem('user') || '{}')?.rol || '').trim().toLowerCase();
      if (!ROLES.includes(rol)) return;
    } catch { return; }
    this.cobro.consumo().subscribe({
      next: (r) => { this.consumo = r.data; this.visible = !!r.data && (r.data.items.length > 0 || !!r.data.cargoInicioCOP); },
      error: () => (this.visible = false),
    });
  }

  fecha(iso: string | null): string { return iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' }) : ''; }
  numero(n: number): string { return n.toLocaleString('es-CO'); }
}
