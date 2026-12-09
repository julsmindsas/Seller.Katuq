import { HttpEventType } from '@angular/common/http';
import { EMPTY, Observable, of, ReplaySubject, Subject } from 'rxjs';
import { ImagenService } from '../../../../shared/utils/image.service';

/**
 * Subida de los adjuntos de las notas del pedido a través del servidor (9-dic-2026).
 *
 * Antes las notas subían directo al Storage de Google desde el navegador y, si el almacenamiento
 * rechazaba el archivo, la ventana «Subiendo archivos…» se quedaba abierta para siempre. Esta clase
 * tiene la misma forma que usaban las notas (`ref(ruta)` y `upload(ruta, archivo)`), sube con
 * `ImagenService` (`/v1/media/upload`) y avisa una sola vez por tanda cuando algo falla.
 *
 * El servidor guarda el archivo con un nombre que no se puede adivinar; aquí se recuerda cuál fue,
 * para devolver su dirección y poder borrarlo con la ruta que conoce la pantalla.
 */
export class AlmacenNotas {
  private readonly subidos = new Map<string, { url: string; path: string }>();
  private readonly fallidos = new Set<string>();
  private avisoPendiente = false;

  constructor(private imagenes: ImagenService, private alFallar: (mensaje: string) => void) {}

  upload(ruta: string, archivo: File) {
    const avance = new ReplaySubject<number>(1);
    const fin = new Subject<void>();
    const corte = ruta.lastIndexOf('/');
    const carpeta = corte > 0 ? ruta.slice(0, corte) : 'imagesNotas';
    const nombre = corte > 0 ? ruta.slice(corte + 1) : ruta;

    this.imagenes.subirImagenConProgreso(archivo, nombre, carpeta).subscribe({
      next: (evento) => {
        const porcentaje = ImagenService.porcentaje(evento);
        if (porcentaje !== null) avance.next(porcentaje);
        if (evento.type === HttpEventType.Response && evento.body && evento.body.url) {
          this.subidos.set(ruta, { url: evento.body.url, path: evento.body.path });
          avance.next(100);
        }
      },
      error: (error) => {
        this.fallidos.add(ruta);
        this.avisar(error);
        avance.complete();
        fin.complete();
      },
      complete: () => {
        if (!this.subidos.has(ruta) && !this.fallidos.has(ruta)) {
          this.fallidos.add(ruta);
          this.avisar(null);
        }
        avance.complete();
        fin.complete();
      },
    });

    return {
      percentageChanges: (): Observable<number> => avance.asObservable(),
      snapshotChanges: (): Observable<void> => fin.asObservable(),
    };
  }

  ref(ruta: string) {
    return {
      /** La dirección del archivo ya subido. Si la subida falló no emite: la tanda no se da por terminada. */
      getDownloadURL: (): Observable<string> => {
        const subido = this.subidos.get(ruta);
        return subido ? of(subido.url) : EMPTY;
      },
      delete: (): Observable<boolean> =>
        new Observable<boolean>((observador) => {
          const subido = this.subidos.get(ruta);
          this.imagenes.eliminarImagenConResultado(subido ? subido.path : ruta).then((ok) => {
            this.subidos.delete(ruta);
            observador.next(ok);
            observador.complete();
          });
        }),
    };
  }

  /** Un solo aviso por tanda, aunque fallen varios archivos a la vez. */
  private avisar(error: any): void {
    if (this.avisoPendiente) return;
    this.avisoPendiente = true;
    const delServidor = error && error.error && typeof error.error.error === 'string' ? error.error.error : '';
    setTimeout(() => {
      this.avisoPendiente = false;
      this.alFallar(delServidor || 'No pudimos subir el archivo. Revisa tu conexión e intenta de nuevo.');
    }, 0);
  }
}
