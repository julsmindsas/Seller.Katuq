import { AsesorMarcado, ColaAtencion, MarcaAsesor, PersonaAsesores } from '../../../../../shared/services/messaging/messaging.models';
import { nombreDeCorreo } from '../../../inbox-core/chat-dueno/nombre-asesor';

/** Tope de personas marcadas (igual que el servidor). */
export const MAX_ASESORES = 300;

/** Rango de «Máx. conversaciones» (igual que el servidor). Vacío = sin tope. */
export const TOPE_MIN = 1;
export const TOPE_MAX = 100;

/** '' = no atiende chats. */
export type MarcaFila = '' | MarcaAsesor;

/** Una persona en la tarjeta «Quién atiende chats». */
export interface FilaAsesor {
  email: string;
  /** El nombre de la persona o, si no tiene, uno legible sacado del correo. Nunca el correo completo. */
  nombre: string;
  sinNombre: boolean;
  rolKatuq: string;
  marca: MarcaFila;
  /** «Máx. conversaciones» tal como está en la caja: '' = sin tope. */
  tope: string;
}

/** Filas de la tarjeta, en el orden del servidor. Pura. */
export function filasDeAsesores(personas: PersonaAsesores[] | null | undefined): FilaAsesor[] {
  return (personas || [])
    .filter((p) => !!p && typeof p.email === 'string' && !!p.email.trim())
    .map((p) => {
      const nombre = String(p.nombre || '').replace(/\s+/g, ' ').trim();
      const sinNombre = !!p.sinNombre || !nombre || nombre.includes('@');
      return {
        email: p.email.trim().toLowerCase(),
        nombre: sinNombre ? nombreDeCorreo(p.email) : nombre,
        sinNombre,
        rolKatuq: String(p.rolKatuq || '').trim(),
        marca: p.marca === 'asesor' || p.marca === 'supervisor' ? p.marca : '',
        tope: Number.isInteger(p.maxChats) && (p.maxChats as number) >= TOPE_MIN ? String(p.maxChats) : '',
      };
    });
}

/** «Máx. conversaciones» de la caja: null = sin tope (vacío), NaN = no vale (fuera de rango o no entero). Pura. */
export function topeDeTexto(texto: string | null | undefined): number | null {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (!/^\d+$/.test(t)) return NaN;
  const n = Number(t);
  return n >= TOPE_MIN && n <= TOPE_MAX ? n : NaN;
}

/** ¿Alguna persona marcada tiene un tope que no vale? */
export function hayTopeInvalido(filas: FilaAsesor[]): boolean {
  return filas.some((f) => !!f.marca && Number.isNaN(topeDeTexto(f.tope) as number));
}

/** Lo que se manda al servidor: solo las personas marcadas, con su tope si tienen. Vacío = todos cuentan como equipo de chats. */
export function asesoresParaGuardar(filas: FilaAsesor[]): AsesorMarcado[] {
  return filas
    .filter((f) => f.marca === 'asesor' || f.marca === 'supervisor')
    .map((f) => {
      const tope = topeDeTexto(f.tope);
      const fila: AsesorMarcado = { email: f.email, rol: f.marca as MarcaAsesor };
      if (tope !== null && !Number.isNaN(tope)) fila.maxChats = tope;
      return fila;
    });
}

/** Cambia el tope de una persona sin tocar las demás (filas nuevas: OnPush). */
export function conTope(filas: FilaAsesor[], email: string, texto: string): FilaAsesor[] {
  const valor = String(texto ?? '').trim();
  return filas.map((f) => (f.email === email ? { ...f, tope: valor } : f));
}

/** Cuántos asesores y supervisores hay marcados. */
export function cuentaMarcas(filas: FilaAsesor[]): { asesores: number; supervisores: number } {
  let asesores = 0;
  let supervisores = 0;
  for (const f of filas) {
    if (f.marca === 'asesor') asesores += 1;
    else if (f.marca === 'supervisor') supervisores += 1;
  }
  return { asesores, supervisores };
}

/** Cambia la marca de una persona sin tocar las demás (filas nuevas: OnPush). */
export function conMarca(filas: FilaAsesor[], email: string, marca: string): FilaAsesor[] {
  const valor: MarcaFila = marca === 'asesor' || marca === 'supervisor' ? marca : '';
  return filas.map((f) => (f.email === email ? { ...f, marca: valor } : f));
}

/** Una cola en la que está una persona (solo lectura en la tarjeta). */
export interface ColaDePersona {
  nombre: string;
  activa: boolean;
}

/**
 * Correo → colas donde la persona es asesora (ticket 1662), sacado de las colas que ya trae la pantalla
 * (`GET /atencion/colas`). Activas primero y luego por nombre. Sin colas, mapa vacío. Pura.
 */
export function colasPorPersona(colas: Array<Partial<ColaAtencion>> | null | undefined): Map<string, ColaDePersona[]> {
  const mapa = new Map<string, ColaDePersona[]>();
  for (const c of colas || []) {
    const nombre = String((c && c.nombre) || '').trim();
    if (!c || !nombre || !Array.isArray(c.asesores)) continue;
    const vistos = new Set<string>();
    for (const a of c.asesores) {
      const email = String(a || '').trim().toLowerCase();
      if (!email || vistos.has(email)) continue;
      vistos.add(email);
      const lista = mapa.get(email) || [];
      lista.push({ nombre, activa: c.activa === true });
      mapa.set(email, lista);
    }
  }
  for (const lista of mapa.values()) {
    lista.sort((x, y) => Number(y.activa) - Number(x.activa) || x.nombre.localeCompare(y.nombre, 'es', { sensitivity: 'base' }));
  }
  return mapa;
}
