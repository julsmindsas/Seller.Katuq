import { FormGroup } from '@angular/forms';
import { AngularFireStorage } from '@angular/fire/compat/storage';
import { finalize } from 'rxjs/operators';

import { LecturaComprobanteResponse } from './treasury.models';

/**
 * Ticket 1449 (bandera `comprobantePrimero`, D-662 propuesta) y ticket 1705: piezas compartidas por las pantallas
 * que piden primero el comprobante y lo leen con IA («Registrar pago» de Tesorería y «Asentar un pago» de Pedidos).
 *
 * Todo es presentación: la lectura solo SUGIERE. El servidor calcula la huella del archivo, verifica la lectura
 * firmada (`lecturaToken`) y decide qué quedó «editado a mano»; nada de lo que se arma aquí se toma como verdad.
 *
 * Las dos pantallas usan los mismos nombres de control: `fecha`, `valor`, `numeroComprobante`, `banco`, `hora` y
 * `cuentaUltimos4`.
 */

export type CampoLectura = 'banco' | 'valor' | 'fecha' | 'hora' | 'referencia' | 'cuentaDestinoUltimos4';
export type OrigenCampo = '' | 'ia' | 'editado' | 'revisar';

/** Confianza por debajo de la cual un campo leído se marca «Revisar». */
export const CONFIANZA_MINIMA_LECTURA = 0.6;

/** Control del formulario que corresponde a cada campo de la lectura. */
const CONTROL_DE_CAMPO: Record<CampoLectura, string> = {
  banco: 'banco',
  valor: 'valor',
  fecha: 'fecha',
  hora: 'hora',
  referencia: 'numeroComprobante',
  cuentaDestinoUltimos4: 'cuentaUltimos4',
};

/** Hoy en AAAA-MM-DD (valor inicial del campo fecha). */
export function fechaDeHoy(): string {
  return new Date().toISOString().split('T')[0];
}

function normalizar(v: any): string {
  return String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Pone lo leído como SUGERENCIA en el formulario; la persona lo revisa y puede cambiarlo todo. No pisa un campo que
 * la persona ya escribió mientras la lectura tardaba. Anota en `autollenados` los controles que llenó.
 */
export function aplicarLecturaAlFormulario(form: FormGroup, r: LecturaComprobanteResponse, autollenados: Set<string>): void {
  const c = r?.campos;
  if (!form || !c) return;
  const patch: Record<string, any> = {};
  if (c.valor != null) patch['valor'] = c.valor;
  if (c.fecha) patch['fecha'] = c.fecha;
  if (c.hora) patch['hora'] = c.hora;
  if (c.banco) patch['banco'] = c.banco;
  if (c.referencia) patch['numeroComprobante'] = c.referencia;
  if (c.cuentaDestinoUltimos4) patch['cuentaUltimos4'] = c.cuentaDestinoUltimos4;
  for (const nombre of Object.keys(patch)) {
    const ctrl = form.get(nombre);
    if (!ctrl || ctrl.dirty) continue;
    ctrl.setValue(patch[nombre]);
    autollenados.add(nombre);
  }
}

/** Al quitar o cambiar el archivo, lo que dejó su lectura y nadie tocó se borra: no queda un dato de otro comprobante. */
export function limpiarAutollenados(form: FormGroup, autollenados: Set<string>): void {
  if (!form) return;
  for (const nombre of autollenados) {
    const ctrl = form.get(nombre);
    if (!ctrl || ctrl.dirty) continue;
    ctrl.setValue(nombre === 'fecha' ? fechaDeHoy() : '');
  }
  autollenados.clear();
}

/**
 * Insignia de un campo: 'ia' si lo dejó la lectura tal cual, 'editado' si la persona lo cambió, 'revisar' si la
 * lectura no estaba segura. Solo informa; quien marca «editado a mano» de verdad es el servidor.
 */
export function origenDeCampo(
  lectura: LecturaComprobanteResponse | null,
  campo: CampoLectura,
  form: FormGroup,
  confianzaMinima = CONFIANZA_MINIMA_LECTURA,
): OrigenCampo {
  if (!lectura || lectura.modo !== 'ia' || !lectura.campos || !form) return '';
  const leido = lectura.campos[campo];
  if (leido === null || leido === undefined) return '';
  const actual = form.get(CONTROL_DE_CAMPO[campo])?.value;
  const igual = campo === 'valor' ? Math.abs(Number(actual) - Number(leido)) < 0.5 : normalizar(actual) === normalizar(leido);
  if (!igual) return 'editado';
  return (lectura.confianza?.[campo] ?? 0) < confianzaMinima ? 'revisar' : 'ia';
}

/** Datos del comprobante que la persona confirmó (el servidor los compara con la lectura firmada). */
export function datosDelComprobante(form: FormGroup): { banco?: string; hora?: string; cuentaDestino?: { ultimos4: string } } {
  const banco = (form?.get('banco')?.value || '').toString().trim();
  const hora = (form?.get('hora')?.value || '').toString().trim();
  const u4 = (form?.get('cuentaUltimos4')?.value || '').toString().trim();
  return {
    ...(banco ? { banco } : {}),
    ...(hora ? { hora } : {}),
    ...(/^\d{4}$/.test(u4) ? { cuentaDestino: { ultimos4: u4 } } : {}),
  };
}

/** Solo las fotos o capturas se leen; un PDF se adjunta igual, pero se llena a mano. */
export function esImagenLegible(file: File | null): boolean {
  return !!file && /^image\/(jpeg|png|webp)$/.test(file.type);
}

/**
 * Sube el comprobante a la carpeta del pedido (`comprobatensPago/<nroPedido>/`), la misma de siempre: el servidor
 * solo lee archivos de la carpeta del pedido de la sesión. Devuelve la URL de descarga.
 */
export function subirComprobante(storage: AngularFireStorage, nroPedido: any, file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const path = `comprobatensPago/${nroPedido}/${Date.now()}_${file.name}`;
    const ref = storage.ref(path);
    const task = storage.upload(path, file);
    task
      .snapshotChanges()
      .pipe(
        finalize(() => {
          ref.getDownloadURL().subscribe(
            (url) => resolve(url),
            (err) => reject(err),
          );
        }),
      )
      .subscribe({ error: (e) => reject(e) });
  });
}
