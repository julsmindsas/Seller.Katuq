import {
  AjustesAtencion,
  AsesoresAtencion,
  ColaAtencion,
  ColaBasica,
  EtiquetaChat,
  RespuestaRapida,
} from '../../../../../shared/services/messaging/messaging.models';

/**
 * Ticket 1661: puesta en marcha guiada de la atención de chats. Cada paso se calcula con lo que ya devuelven
 * `GET /atencion/asesores`, `/colas`, `/catalogos` y los ajustes del resumen: sin campos, banderas ni rutas
 * nuevas. Puro: lo prueban los tests con node.
 */

export type IdPaso = 'equipo' | 'cola' | 'reparto' | 'rapidos' | 'etiquetas' | 'motivos' | 'objetivo' | 'mensajes';

/** `sinDato` = la pantalla no tiene con qué saberlo (no cargó o falló): no se marca hecho ni se da por faltante. */
export type EstadoPaso = 'hecho' | 'pendiente' | 'sinDato';

/** Sección de la configuración de la atención a la que lleva cada paso (ids del menú de `bandeja-equipo`). */
export type SeccionAtencion = 'equipo' | 'colas' | 'reparto' | 'cierre' | 'etiquetas' | 'rapidos';

export interface PasoPuestaMarcha {
  id: IdPaso;
  seccion: SeccionAtencion;
  estado: EstadoPaso;
  /** Opcional: no impide dar por terminada la puesta en marcha (los mensajes automáticos tienen costo). */
  opcional: boolean;
}

export interface AvancePuestaMarcha {
  pasos: PasoPuestaMarcha[];
  /** Pasos hechos, contando el opcional si está hecho. */
  hechos: number;
  total: number;
  /** Todos los obligatorios hechos: la guía ya no hace falta. */
  completa: boolean;
  /**
   * La guía se muestra: no está completa y algún paso obligatorio está de verdad pendiente. Con solo pasos «sinDato»
   * (cargando o con un fallo) no sale, para no parpadearle al comercio ya configurado.
   */
  visible: boolean;
}

export interface DatosPuestaMarcha {
  /** `null` = no se cargó (o falló). */
  asesores: AsesoresAtencion | null;
  /** `null` = el servidor aún no respondió (o falló); `[]` = el comercio no tiene colas. */
  colas: Array<ColaBasica & Partial<ColaAtencion>> | ColaAtencion[] | null;
  /** Ajustes del resumen; `null` = no se cargaron. */
  ajustes: AjustesAtencion | null;
  /** El servidor siempre manda al menos un motivo: vacío = el catálogo no se ha cargado. */
  motivosCierre: string[] | null;
  etiquetas: EtiquetaChat[] | null;
  rapidos: RespuestaRapida[] | null;
}

const lista = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);
const conTexto = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0;

/** Cola activa con al menos un número o cuenta, un asesor y su horario encendido con algún día abierto. */
export function colaCompleta(c: Partial<ColaAtencion> | null | undefined): boolean {
  if (!c || c.activa === false) return false;
  if (!lista(c.lineas).length || !lista(c.asesores).length) return false;
  const h = c.horario;
  if (!h || !h.activo || !h.dias) return false;
  // Un día puede tener una franja o varias (ticket 1694): basta una con sus dos horas.
  return Object.values(h.dias).some((d) => (Array.isArray(d) ? d : d ? [d] : []).some((f) => conTexto(f.abre) && conTexto(f.cierra)));
}

/** Avance de los ocho pasos del ticket 1661. */
export function avancePuestaMarcha(d: DatosPuestaMarcha): AvancePuestaMarcha {
  const colasCargadas = Array.isArray(d.colas);
  const colas = lista(d.colas as Array<Partial<ColaAtencion>> | null);
  const activas = colas.filter((c) => !!c && c.activa !== false);
  const catalogos = lista(d.motivosCierre).length > 0;
  const estado = (conDato: boolean, hecho: boolean): EstadoPaso => (hecho ? 'hecho' : conDato ? 'pendiente' : 'sinDato');

  // 1. Quién atiende: alguien marcado como asesor (sin asesores marcados el reparto no tiene a quién darle chats).
  const asesorMarcado = lista(d.asesores?.personas).some((p) => !!p && p.marca === 'asesor');
  // 2. Una cola completa.
  const hayColaCompleta = activas.some((c) => colaCompleta(c));
  // 3. Método de reparto: el reparto automático encendido o una cola activa (en su editor se elige «por turnos» o
  //    «a mano»). Un comercio sin colas que reparte a mano no se distingue del que no ha elegido: queda pendiente.
  //    Con el reparto apagado, para saberlo hacen falta los ajustes y las colas.
  const repartoElegido = d.ajustes?.repartoAutomatico === true || activas.length > 0;
  // 7. Objetivo de respuesta: el aviso de «chat en espera» en más de 0 minutos (0 lo apaga).
  const minutos = Number(d.ajustes?.minutosSinResponder);
  const objetivo = Number.isFinite(minutos) && minutos > 0;
  // 8. Bienvenida y fuera de horario escritos en alguna cola activa (se envían solos y pueden tener costo).
  const mensajes = activas.some((c) => conTexto(c.mensajeBienvenida) && conTexto(c.mensajeFuera));

  const pasos: PasoPuestaMarcha[] = [
    { id: 'equipo', seccion: 'equipo', estado: estado(!!d.asesores, asesorMarcado), opcional: false },
    { id: 'cola', seccion: 'colas', estado: estado(colasCargadas, hayColaCompleta), opcional: false },
    { id: 'reparto', seccion: 'reparto', estado: estado(!!d.ajustes && colasCargadas, repartoElegido), opcional: false },
    { id: 'rapidos', seccion: 'rapidos', estado: estado(catalogos, lista(d.rapidos).length > 0), opcional: false },
    { id: 'etiquetas', seccion: 'etiquetas', estado: estado(catalogos, lista(d.etiquetas).length > 0), opcional: false },
    { id: 'motivos', seccion: 'cierre', estado: estado(catalogos, catalogos), opcional: false },
    { id: 'objetivo', seccion: 'reparto', estado: estado(!!d.ajustes, objetivo), opcional: false },
    { id: 'mensajes', seccion: 'colas', estado: estado(colasCargadas, mensajes), opcional: true },
  ];
  const hechos = pasos.filter((p) => p.estado === 'hecho').length;
  const completa = pasos.every((p) => p.opcional || p.estado === 'hecho');
  const visible = !completa && pasos.some((p) => !p.opcional && p.estado === 'pendiente');
  return { pasos, hechos, total: pasos.length, completa, visible };
}

/** Las sugeridas solo se ofrecen con la lista vacía: nunca se pisa lo que el comercio ya tiene. */
export function puedeCargarSugeridas(actual: unknown[] | null | undefined, catalogosCargados: boolean): boolean {
  return catalogosCargados && lista(actual as unknown[]).length === 0;
}

/**
 * Claves de traducción de cada paso y de cada estado. Van completas (no armadas) para que el chequeo de idiomas
 * las encuentre.
 */
export const TEXTOS_PASO: Readonly<Record<IdPaso, { titulo: string; desc: string }>> = {
  equipo: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.equipo.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.equipo.desc' },
  cola: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.cola.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.cola.desc' },
  reparto: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.reparto.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.reparto.desc' },
  rapidos: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.rapidos.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.rapidos.desc' },
  etiquetas: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.etiquetas.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.etiquetas.desc' },
  motivos: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.motivos.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.motivos.desc' },
  objetivo: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.objetivo.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.objetivo.desc' },
  mensajes: { titulo: 'notificaciones.bandeja.puestaMarcha.pasos.mensajes.titulo', desc: 'notificaciones.bandeja.puestaMarcha.pasos.mensajes.desc' },
};

export const TEXTOS_ESTADO: Readonly<Record<EstadoPaso, string>> = {
  hecho: 'notificaciones.bandeja.puestaMarcha.estado.hecho',
  pendiente: 'notificaciones.bandeja.puestaMarcha.estado.pendiente',
  sinDato: 'notificaciones.bandeja.puestaMarcha.estado.sinDato',
};

/** Comandos fijos de las respuestas sugeridas (cumplen `^/[a-z0-9_]{2,30}$` del servidor); el texto va por idioma. */
export const RAPIDOS_SUGERIDOS: ReadonlyArray<{ clave: string; comando: string }> = [
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.rapidos.saludo', comando: '/saludo' },
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.rapidos.pagos', comando: '/pagos' },
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.rapidos.ubicacion', comando: '/ubicacion' },
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.rapidos.despacho', comando: '/despacho' },
];

/** Etiquetas sugeridas con su color del catálogo; el nombre va por idioma. */
export const ETIQUETAS_SUGERIDAS: ReadonlyArray<{ clave: string; color: EtiquetaChat['color'] }> = [
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.etiquetas.potencial', color: 'morado' },
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.etiquetas.cotizacion', color: 'azul' },
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.etiquetas.pendientePago', color: 'ambar' },
  { clave: 'notificaciones.bandeja.puestaMarcha.sugeridas.etiquetas.informacion', color: 'gris' },
];

/** Respuestas sugeridas listas para `guardarCatalogos({ rapidos })`. `t` traduce la clave (vacío si falta). */
export function rapidosSugeridos(t: (clave: string) => string): RespuestaRapida[] {
  return RAPIDOS_SUGERIDOS.map((r) => ({ comando: r.comando, texto: String(t(r.clave) || '').trim() })).filter(
    (r) => r.texto.length > 0 && r.texto.length <= 1000,
  );
}

/** Etiquetas sugeridas listas para `guardarCatalogos({ etiquetas })`. Sin id: el servidor lo genera del nombre. */
export function etiquetasSugeridas(t: (clave: string) => string): EtiquetaChat[] {
  return ETIQUETAS_SUGERIDAS.map((e) => ({ nombre: String(t(e.clave) || '').trim(), color: e.color })).filter(
    (e) => e.nombre.length >= 2 && e.nombre.length <= 30,
  );
}
