/**
 * Pasos del recorrido guiado de Reportes (ticket 1347, D-551 6.6). Datos puros: el recorrido los muestra de
 * uno en uno. Se ve la primera vez que la persona entra y se puede repetir con «¿Cómo funciona?».
 */
export interface PasoRecorrido {
  titulo: string;
  texto: string;
  icono: string;
}

/** Enlace al video corto (lo graba y publica el equipo de contenidos). Vacío: el recorrido no lo ofrece. */
export const VIDEO_REPORTES_URL = '';

export const PASOS_RECORRIDO: ReadonlyArray<PasoRecorrido> = [
  { titulo: 'Empieza con una plantilla', texto: 'Cada plantilla responde una pregunta de tu negocio con un clic: cuánto vendes por mes, quién te compra más, qué canal vende más. No tienes que armar nada.', icono: 'fa-magic' },
  { titulo: 'Elige el período', texto: 'Arriba eliges las fechas con un clic: hoy, este mes, mes anterior, últimos 30 días o este año. También puedes compararlo con el período anterior o con el mismo período del año pasado.', icono: 'fa-calendar' },
  { titulo: 'Arma el tuyo', texto: 'Si tu pregunta es otra, elige «Información de» lo que quieres revisar, arrastra los datos que quieres agrupar y los que quieres medir, y pulsa Ejecutar.', icono: 'fa-th-large' },
  { titulo: 'Guarda y marca tus favoritos', texto: 'Guarda el reporte para volver a abrirlo cuando quieras. La estrella lo deja de primero en tu lista. Desde ahí también lo puedes descargar en Excel, PDF o imagen.', icono: 'fa-star' },
];

/** Pregunta en el almacenamiento local: «ya vi el recorrido» por persona. */
export function claveRecorrido(correo: string): string {
  return `reportes-recorrido-visto:${String(correo || '').trim().toLowerCase()}`;
}
