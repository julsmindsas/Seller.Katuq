import { HttpEventType } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, ReplaySubject, throwError, of } from 'rxjs';
import { ImagenService } from '../utils/image.service';

/** Lo que devuelve el servidor al guardar un archivo. */
export interface ArchivoGuardado {
  /** Dirección para mostrar o abrir el archivo. Es la que se guarda en el pedido, el pago, el ticket… */
  url: string;
  /** Ruta dentro del almacén (lleva un tramo al azar fuera del catálogo). Sirve para borrar. */
  path: string;
  name: string;
  /** Huella sha256 del contenido, calculada por el servidor. */
  hash?: string;
}

/** Tarea de subida con la misma forma que usaban las pantallas con `AngularFireStorage`. */
export interface TareaDeSubida extends PromiseLike<ArchivoGuardado> {
  percentageChanges(): Observable<number>;
  /** Termina (completa) cuando el archivo ya está guardado; da error si la subida falla. */
  snapshotChanges(): Observable<ArchivoGuardado>;
  catch<T = never>(alFallar: (error: any) => T | PromiseLike<T>): Promise<ArchivoGuardado | T>;
}

/**
 * Subida, dirección y borrado de archivos a través del servidor (`/v1/media/*`), con la forma que tenían
 * las pantallas que usaban `AngularFireStorage` (`upload`, `ref`, `refFromURL`). Desde el 9-dic-2026 los
 * archivos nuevos se guardan en el almacén de AWS; el Seller no tiene sesión de Firebase Auth, así que
 * ninguna pantalla sube directo desde el navegador.
 *
 * Diferencias que la pantalla debe respetar:
 *  - El servidor decide el nombre final. Lo que se guarda es la `url` (y el `path`) que devuelve la tarea
 *    o `ref(ruta).getDownloadURL()`, nunca una dirección armada a mano.
 *  - Un fallo llega como error (observable o promesa): la pantalla debe cerrar su «Subiendo…» y avisar.
 *  - El servidor acepta máximo 15 MB y solo los tipos de cada carpeta; su mensaje viene en `mensajeDe`.
 */
/** Tipo del archivo cuando el navegador no lo reporta (pasa con .rar, .opus, .csv… sobre todo en Windows). */
const TIPO_POR_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', rar: 'application/vnd.rar',
  ogg: 'audio/ogg', opus: 'audio/ogg', oga: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
};
/** Por /v1/media/upload caben 15 MB; lo mayor va con dirección firmada, solo en estas carpetas (hasta 50 MB). */
const TOPE_DIRECTO_BYTES = 15 * 1024 * 1024;
const CARPETAS_GRANDES = ['tickets', 'ideas'];

@Injectable({ providedIn: 'root' })
export class AlmacenServidorService {
  /** ruta pedida por la pantalla → archivo guardado (solo durante la vida de la página). */
  private readonly guardados = new Map<string, ArchivoGuardado>();

  constructor(private imagenes: ImagenService) {}

  /** Sube `archivo` a la carpeta y con el nombre de `ruta` (`carpeta/sub/nombre.ext`). */
  upload(ruta: string, archivo: File | Blob, _opciones?: unknown): TareaDeSubida {
    const avance = new ReplaySubject<number>(1);
    const fin = new ReplaySubject<ArchivoGuardado>(1);
    const corte = ruta.lastIndexOf('/');
    const carpeta = corte > 0 ? ruta.slice(0, corte) : 'files';
    const nombre = corte >= 0 ? ruta.slice(corte + 1) : ruta;
    const extension = (nombre.split('.').pop() || '').toLowerCase();
    const sinTipo = !archivo.type || archivo.type === 'application/octet-stream';
    const tipo = sinTipo ? (TIPO_POR_EXTENSION[extension] || archivo.type) : archivo.type;
    const comoFile = archivo instanceof File && tipo === archivo.type ? archivo : new File([archivo], nombre, { type: tipo });
    const grande = comoFile.size > TOPE_DIRECTO_BYTES && CARPETAS_GRANDES.includes(carpeta.split('/')[0]);

    const promesa = new Promise<ArchivoGuardado>((resolver, rechazar) => {
      let guardado: ArchivoGuardado | null = null;
      if (grande) {
        this.imagenes.subirArchivoGrande(comoFile, nombre, carpeta, (p) => avance.next(Math.min(p, 99))).then((listo) => {
          this.guardados.set(ruta, listo);
          avance.next(100);
          avance.complete();
          fin.next(listo);
          fin.complete();
          resolver(listo);
        }, (error) => {
          avance.error(error);
          fin.error(error);
          rechazar(error);
        });
        return;
      }
      this.imagenes.subirImagenConProgreso(comoFile, nombre, carpeta).subscribe({
        next: (evento) => {
          const porcentaje = ImagenService.porcentaje(evento);
          if (porcentaje !== null) avance.next(porcentaje);
          if (evento.type === HttpEventType.Response && evento.body && evento.body.url) {
            guardado = evento.body as ArchivoGuardado;
            this.guardados.set(ruta, guardado);
          }
        },
        error: (error) => {
          avance.error(error);
          fin.error(error);
          rechazar(error);
        },
        complete: () => {
          if (!guardado) {
            const error = new Error('El servidor no confirmó el archivo.');
            avance.error(error);
            fin.error(error);
            rechazar(error);
            return;
          }
          avance.next(100);
          avance.complete();
          fin.next(guardado);
          fin.complete();
          resolver(guardado);
        },
      });
    });
    // Quien solo mira el progreso o el observable no debe ver un «unhandled rejection».
    promesa.catch(() => undefined);

    return {
      percentageChanges: () => avance.asObservable(),
      snapshotChanges: () => fin.asObservable(),
      then: (alTerminar, alFallar) => promesa.then(alTerminar, alFallar),
      catch: (alFallar) => promesa.catch(alFallar),
    };
  }

  /** Referencia a un archivo por la ruta con la que la pantalla lo subió (o por su ruta real). */
  ref(ruta: string) {
    return {
      getDownloadURL: (): Observable<string> => {
        const guardado = this.guardados.get(ruta);
        return guardado ? of(guardado.url) : throwError(() => new Error('Ese archivo no se subió en esta página.'));
      },
      delete: (): Observable<boolean> => this.borrar((this.guardados.get(ruta) || { path: ruta }).path, ruta),
    };
  }

  /** Referencia por la dirección guardada (del almacén nuevo o una vieja de Google). */
  refFromURL(url: string) {
    return { delete: (): Observable<boolean> => this.borrar(url) };
  }

  /** El archivo guardado para una ruta subida en esta página, si lo hay. */
  guardadoDe(ruta: string): ArchivoGuardado | null {
    return this.guardados.get(ruta) || null;
  }

  /** Mensaje para la persona a partir del error de una subida. */
  mensajeDe(error: any): string {
    const delServidor = error && error.error && typeof error.error.error === 'string' ? error.error.error : '';
    if (delServidor) return delServidor;
    if (error instanceof Error && error.message) return error.message;
    return 'No pudimos subir el archivo. Revisa tu conexión e intenta de nuevo.';
  }

  /** Emite `true` si se borró (o el archivo viejo se conservó); `false` si el almacén no lo dejó borrar. */
  private borrar(rutaOUrl: string, olvidar?: string): Observable<boolean> {
    return new Observable<boolean>((observador) => {
      this.imagenes.eliminarImagenConResultado(rutaOUrl).then((ok) => {
        if (olvidar) this.guardados.delete(olvidar);
        observador.next(ok);
        observador.complete();
      });
    });
  }
}
