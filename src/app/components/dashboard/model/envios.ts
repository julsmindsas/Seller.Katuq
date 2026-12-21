/** Envíos programados y alertas de Reportes (ticket 1341): tipos y ayudas de la pantalla. */
export type FrecuenciaEnvio = 'diaria' | 'semanal' | 'mensual';
export type CanalEnvio = 'whatsapp' | 'correo' | 'katuq';
export type ContenidoEnvio = 'resumen' | 'tablero' | 'reporte';

export interface DestinatariosEnvio { usuarios: string[]; roles: string[]; externos: Array<{ nombre: string; correo?: string; celular?: string }> }
export interface ProgramacionEnvio {
  id?: string; nombre: string; contenido: ContenidoEnvio; reporteId?: string; frecuencia: FrecuenciaEnvio;
  hora: number; diaSemana?: number; diaMes?: number; canales: CanalEnvio[]; destinatarios: DestinatariosEnvio; activa?: boolean;
  ultima?: { clave: string; estado: string; at: string; enviados?: number; errores?: number };
}
export interface ReglaAlerta { activa: boolean; umbralPct?: number; dias?: number[]; [k: string]: unknown }
export interface ConfigAlertas { activas: boolean; canales: CanalEnvio[]; destinatarios: DestinatariosEnvio; reglas: Record<string, ReglaAlerta>; silenciadas: Record<string, string> }
export interface EnviosRespuesta {
  modo: 'apagada' | 'sombra' | 'activa';
  programaciones: ProgramacionEnvio[];
  alertas: ConfigAlertas;
  opciones: { canales: string[]; frecuencias: string[]; contenidos: string[]; tiposDeAlerta: string[]; max: number };
}
export interface AlertaViva { tipo: string; clave: string; titulo: string; mensaje: string; severidad: 'alta' | 'media' | 'baja'; enlace?: string }
export interface AvisosRespuesta { alertas: AlertaViva[]; silenciadas: string[]; bandeja: Array<{ id: string; titulo: string; texto: string; enlace?: string; at: string }> }

export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']; // i18n-ignorar: texto nuevo, sin traducir
export const NOMBRE_CANAL: Record<CanalEnvio, string> = { whatsapp: 'WhatsApp', correo: 'Correo', katuq: 'En Katuq' }; // i18n-ignorar: texto nuevo, sin traducir
export const NOMBRE_ALERTA: Record<string, string> = { // i18n-ignorar: texto nuevo, sin traducir
  ventasBajas: 'Ventas más bajas de lo normal', cartera: 'Cartera vencida', productoEstrella: 'Producto estrella por agotarse',
  metaEnRiesgo: 'Meta del mes en riesgo', caidaMargen: 'Caída del margen',
};

/** «Cada lunes a las 7:00 a. m.» */
export function textoDeFrecuencia(p: Pick<ProgramacionEnvio, 'frecuencia' | 'hora' | 'diaSemana' | 'diaMes'>): string {
  const h = Number(p.hora) || 0;
  const hora = `${h === 0 ? 12 : h > 12 ? h - 12 : h}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`;
  if (p.frecuencia === 'diaria') return `Todos los días a las ${hora}`; // i18n-ignorar: texto nuevo, sin traducir
  if (p.frecuencia === 'semanal') return `Cada ${(DIAS_SEMANA[(Number(p.diaSemana) || 1) - 1] || 'lunes').toLowerCase()} a las ${hora}`; // i18n-ignorar: texto nuevo, sin traducir
  return `El día ${Number(p.diaMes) || 1} de cada mes a las ${hora}`; // i18n-ignorar: texto nuevo, sin traducir
}

export function textoDeCanales(c: CanalEnvio[]): string {
  return (c || []).map((x) => NOMBRE_CANAL[x] || x).join(', ');
}

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Revisa el formulario antes de enviarlo; el servidor vuelve a validar todo. Devuelve el motivo o null. */
export function revisarEnvio(p: ProgramacionEnvio, puedeExternos: boolean): string | null {
  if (!String(p.nombre || '').trim()) return 'Ponle un nombre al envío.'; // i18n-ignorar: texto nuevo, sin traducir
  if (!p.canales || !p.canales.length) return 'Elige por dónde se envía.'; // i18n-ignorar: texto nuevo, sin traducir
  const d = p.destinatarios || { usuarios: [], roles: [], externos: [] };
  if (!d.usuarios.length && !d.roles.length && !d.externos.length) return 'Elige quién lo recibe.'; // i18n-ignorar: texto nuevo, sin traducir
  if (d.usuarios.some((u) => !CORREO.test(u))) return 'Revisa los correos de las personas del equipo.'; // i18n-ignorar: texto nuevo, sin traducir
  if (d.externos.length && !puedeExternos) return 'Solo administración puede enviar a personas de fuera.'; // i18n-ignorar: texto nuevo, sin traducir
  if (d.externos.length > 5) return 'Hasta 5 personas de fuera.'; // i18n-ignorar: texto nuevo, sin traducir
  for (const e of d.externos) {
    if (!String(e.nombre || '').trim()) return 'Cada persona de fuera lleva un nombre.'; // i18n-ignorar: texto nuevo, sin traducir
    if (!e.correo && !e.celular) return 'Cada persona de fuera lleva un correo o un celular.'; // i18n-ignorar: texto nuevo, sin traducir
    if (e.correo && !CORREO.test(e.correo)) return `El correo de ${e.nombre} no parece correcto.`; // i18n-ignorar: texto nuevo, sin traducir
  }
  if (p.contenido === 'reporte' && !p.reporteId) return 'Elige el reporte que se envía.'; // i18n-ignorar: texto nuevo, sin traducir
  const h = Number(p.hora);
  if (!Number.isInteger(h) || h < 0 || h > 23) return 'La hora va de 0 a 23.'; // i18n-ignorar: texto nuevo, sin traducir
  return null;
}

/** Lo que se manda al servidor: solo los campos que corresponden a la frecuencia elegida. */
export function cuerpoDeEnvio(p: ProgramacionEnvio): ProgramacionEnvio {
  const c: ProgramacionEnvio = {
    nombre: String(p.nombre).trim(), contenido: p.contenido, frecuencia: p.frecuencia, hora: Number(p.hora), canales: [...p.canales],
    destinatarios: { usuarios: [...p.destinatarios.usuarios], roles: [...p.destinatarios.roles], externos: p.destinatarios.externos.map((e) => ({ ...e })) },
    activa: p.activa !== false,
  };
  if (p.contenido === 'reporte') c.reporteId = p.reporteId;
  if (p.frecuencia === 'semanal') c.diaSemana = Number(p.diaSemana) || 1;
  if (p.frecuencia === 'mensual') c.diaMes = Number(p.diaMes) || 1;
  return c;
}

export function programacionNueva(): ProgramacionEnvio {
  return { nombre: '', contenido: 'resumen', frecuencia: 'semanal', hora: 7, diaSemana: 1, diaMes: 1, canales: ['correo', 'katuq'], destinatarios: { usuarios: [], roles: [], externos: [] }, activa: true };
}

/** Texto del estado del interruptor general, en palabras del comercio. */
export function textoDelModo(modo: string): string {
  if (modo === 'activa') return 'Los envíos están encendidos.'; // i18n-ignorar: texto nuevo, sin traducir
  if (modo === 'sombra') return 'Los envíos están en prueba: se arman pero todavía no le llegan a nadie.'; // i18n-ignorar: texto nuevo, sin traducir
  return 'Los envíos todavía no están encendidos para la plataforma. Puedes dejar todo listo y probarlo contigo.'; // i18n-ignorar: texto nuevo, sin traducir
}
