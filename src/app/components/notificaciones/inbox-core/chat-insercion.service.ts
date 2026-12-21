import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Pone un texto en el cuadro de mensaje del chat abierto SIN enviarlo (ticket 1671: enlace de pago). Quien aloja el
 * cuadro (la Bandeja) se registra con `registrar()` y escucha `texto$`; si nadie se registró, los botones que
 * dependen de esto no se muestran (`disponible`).
 */
@Injectable({ providedIn: 'root' })
export class ChatInsercionService {
  readonly texto$ = new Subject<string>();
  private destinos = 0;

  get disponible(): boolean {
    return this.destinos > 0;
  }

  /** Devuelve la función que lo desregistra (para el `ngOnDestroy` de quien aloja). */
  registrar(): () => void {
    this.destinos += 1;
    let activo = true;
    return () => {
      if (activo) this.destinos = Math.max(0, this.destinos - 1);
      activo = false;
    };
  }

  insertar(texto: string): void {
    const t = String(texto || '').trim();
    if (t) this.texto$.next(t);
  }
}
