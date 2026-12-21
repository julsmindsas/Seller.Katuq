import { EstadoPropio } from '../../../../../shared/services/messaging/messaging.models';

/** Ticket 1303: claves literales del nombre de cada estado del sistema (así el chequeo de i18n las encuentra). */
export const CLAVE_ESTADO_BASE: Readonly<Record<string, string>> = {
  disponible: 'notificaciones.bandeja.estado.disponible',
  ausente: 'notificaciones.bandeja.estado.ausente',
  ocupado: 'notificaciones.estados.base.ocupado',
  pausa: 'notificaciones.estados.base.pausa',
  desconectado: 'notificaciones.estados.base.desconectado',
};

/** Nombre a mostrar de un estado: el del sistema se traduce; el del comercio va tal cual (y si ya no existe, su id). */
export function nombreDeEstado(id: string, propios: EstadoPropio[], traducir: (clave: string) => string): string {
  const clave = CLAVE_ESTADO_BASE[id];
  if (clave) return traducir(clave);
  const p = (propios || []).find((e) => e.id === id);
  return p ? p.nombre : id;
}
