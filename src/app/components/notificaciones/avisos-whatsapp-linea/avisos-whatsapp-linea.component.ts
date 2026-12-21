import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';

import { AvisosWhatsappService, EstadoAvisosWhatsapp } from '../../../shared/services/notifications/avisos-whatsapp.service';

/**
 * Ticket 1669: por qué número salen los avisos de pedidos por WhatsApp y cuánto cuesta cada opción.
 * Va en Configuración › Notificaciones, junto a la tabla de eventos. Solo el administrador cambia la línea
 * (el servidor lo exige); los demás la ven.
 */
@Component({
  selector: 'app-avisos-whatsapp-linea',
  templateUrl: './avisos-whatsapp-linea.component.html',
  styleUrls: ['./avisos-whatsapp-linea.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvisosWhatsappLineaComponent implements OnInit, OnDestroy {
  estado: EstadoAvisosWhatsapp | null = null;
  cargando = true;
  falloCarga = false;
  guardando = false;
  /** Clave de traducción del error de la última acción; vacío = ninguno. */
  errorClave = '';
  faltan: string[] = [];

  private sub = new Subscription();

  constructor(private readonly servicio: AvisosWhatsappService, private readonly cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  get esAdmin(): boolean {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}')?.rol === 'Administrador' || JSON.parse(localStorage.getItem('user') || '{}')?.rol === 'Super Administrador';
    } catch {
      return false;
    }
  }

  cargar(): void {
    this.cargando = true;
    this.falloCarga = false;
    this.sub.add(
      this.servicio.estado().subscribe({
        next: (e) => {
          this.estado = e;
          this.cargando = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.cargando = false;
          this.falloCarga = true;
          this.cdr.markForCheck();
        },
      }),
    );
  }

  elegir(id: string | null): void {
    if (!this.esAdmin || this.guardando || !this.estado || this.estado.lineaAvisos === id) return;
    this.guardando = true;
    this.errorClave = '';
    this.faltan = [];
    this.sub.add(
      this.servicio.elegirLinea(id).subscribe({
        next: () => {
          this.guardando = false;
          this.cargar();
        },
        error: (e: HttpErrorResponse) => {
          this.guardando = false;
          this.faltan = Array.isArray(e?.error?.faltan) ? e.error.faltan : [];
          this.errorClave = e?.error?.error === 'PLANTILLAS_FALTAN'
            ? 'notificaciones.avisosLinea.errorPlantillas'
            : 'notificaciones.avisosLinea.errorGeneral';
          this.cdr.markForCheck();
        },
      }),
    );
  }

  esActiva(id: string | null): boolean {
    return (this.estado?.lineaAvisos ?? null) === id;
  }

  trackLinea(_: number, l: { id: string }): string {
    return l.id;
  }
}
