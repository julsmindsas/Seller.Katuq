import { Injectable, NgZone } from '@angular/core';
import { SesionesService } from './sesiones.service';

/**
 * Ticket 1506: latido de actividad. Cada 5 minutos, y solo si la pestaña está visible y hubo uso (clic, teclado, movimiento)
 * en esos 5 minutos, avisa al servidor que la sesión sigue en uso. Una pestaña abierta sin tocar no cuenta.
 *
 * - Solo corre si el token trae `sid` (el servidor lo agrega cuando el seguimiento está encendido); sin `sid`, no hace nada.
 * - Si el latido falla se pierde en silencio: no avisa a la persona ni reintenta.
 * - Corre fuera de la zona de Angular para no disparar detección de cambios.
 */
@Injectable({ providedIn: 'root' })
export class LatidoSesionService {
  private readonly INTERVALO_MS = 5 * 60 * 1000;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ultimaActividad = 0;
  private readonly alUsar = () => { this.ultimaActividad = Date.now(); };

  constructor(private sesiones: SesionesService, private zone: NgZone) {}

  iniciar(): void {
    if (this.timer) return;
    this.ultimaActividad = Date.now();
    this.zone.runOutsideAngular(() => {
      ['click', 'keydown', 'pointerdown', 'scroll', 'touchstart'].forEach((e) => window.addEventListener(e, this.alUsar, { passive: true, capture: true }));
      this.timer = setInterval(() => this.pulsar(), this.INTERVALO_MS);
    });
  }

  detener(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    ['click', 'keydown', 'pointerdown', 'scroll', 'touchstart'].forEach((e) => window.removeEventListener(e, this.alUsar, { capture: true } as EventListenerOptions));
  }

  /** ¿El token de esta sesión trae `sid`? Solo se lee el contenido (no se valida: eso lo hace el servidor). */
  private tieneSid(): boolean {
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      const parte = String(u?.token || '').split('.')[1];
      if (!parte) return false;
      const json = decodeURIComponent(atob(parte.replace(/-/g, '+').replace(/_/g, '/')).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
      return typeof JSON.parse(json).sid === 'string';
    } catch {
      return false;
    }
  }

  private pulsar(): void {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - this.ultimaActividad > this.INTERVALO_MS) return;
    if (!this.tieneSid()) return;
    this.sesiones.latido().subscribe({ next: () => undefined, error: () => undefined });
  }
}
