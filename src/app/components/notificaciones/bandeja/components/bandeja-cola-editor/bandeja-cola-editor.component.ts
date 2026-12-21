import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from "@angular/core";

import {
  ColaAtencion,
  FranjaCola,
  LineaDeCola,
  MiembroEquipo,
  RepartoCola,
} from "../../../../../shared/services/messaging/messaging.models";
import {
  MAX_FRANJAS_DIA,
  MAX_MENSAJE_COLA,
  MAX_MENSAJE_FUERA,
  MAX_NOMBRE_COLA,
  franjasDelDia,
  normalizarCola,
} from "../../bandeja.colas";

/** Un día del horario listo para pintar. `n` es la clave del servidor: "0" domingo a "6" sábado. */
export interface DiaEditor {
  n: string;
  /** Clave de traducción del nombre del día. */
  clave: string;
  abierto: boolean;
  /** Una a tres franjas (ticket 1694); con el día cerrado se conserva la primera para cuando se vuelva a abrir. */
  franjas: FranjaCola[];
}

/** Una casilla de la lista de números y cuentas. */
export interface LineaEditor {
  id: string;
  nombre: string;
  canal: string;
  /** Nombre de otra cola activa que ya la tiene; vacío si está libre. */
  ocupadaPor: string;
}

/** De lunes a domingo (el servidor numera el domingo como 0). */
const ORDEN_DIAS = ["1", "2", "3", "4", "5", "6", "0"];
const NOMBRE_DIA: Record<string, string> = {
  "0": "sun", "1": "mon", "2": "tue", "3": "wed", "4": "thu", "5": "fri", "6": "sat",
};
const ABRE_POR_DEFECTO = "08:00";
const CIERRA_POR_DEFECTO = "18:00";

/**
 * Editor de una cola de atención (D-727). Solo presenta y valida lo que el usuario escribe; quien lo
 * aloja manda la lista completa al servidor. Los datos de entrada se copian al abrir: un refresco de la
 * bandeja no le pisa lo que se está escribiendo.
 */
@Component({
  selector: "app-bandeja-cola-editor",
  templateUrl: "./bandeja-cola-editor.component.html",
  styleUrls: ["./bandeja-cola-editor.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BandejaColaEditorComponent implements OnChanges {
  /** La cola a editar; `null` = cola nueva. */
  @Input() cola: ColaAtencion | null = null;
  /** Todas las colas actuales (para saber qué números ya están en otra cola activa). */
  @Input() colas: ColaAtencion[] = [];
  /** Números y cuentas conectados que se pueden meter en una cola. */
  @Input() lineas: LineaDeCola[] = [];
  @Input() equipo: MiembroEquipo[] = [];
  @Input() guardando = false;
  /** Mensaje del servidor (por ejemplo, un 422); vacío si no hay. */
  @Input() errorServidor = "";

  @Output() guardar = new EventEmitter<ColaAtencion>();
  @Output() cancelar = new EventEmitter<void>();

  readonly maxNombre = MAX_NOMBRE_COLA;
  readonly maxMensaje = MAX_MENSAJE_FUERA;
  readonly maxMensajeCola = MAX_MENSAJE_COLA;
  readonly maxFranjas = MAX_FRANJAS_DIA;

  m: ColaAtencion = normalizarCola({});
  dias: DiaEditor[] = [];
  opcionesLinea: LineaEditor[] = [];
  /** El usuario ya intentó guardar: desde entonces se muestran los errores. */
  intentado = false;

  ngOnChanges(cambios: SimpleChanges): void {
    // Solo al abrir otra cola: los refrescos de la bandeja cambian `colas` sin tocar lo escrito.
    if (cambios["cola"]) {
      this.m = normalizarCola(this.cola || {});
      this.m = { ...this.m, lineas: [...this.m.lineas], asesores: [...this.m.asesores] };
      this.dias = ORDEN_DIAS.map((n) => {
        const guardadas = franjasDelDia(this.m.horario.dias[n]).map((f) => ({
          abre: f?.abre || ABRE_POR_DEFECTO,
          cierra: f?.cierra || CIERRA_POR_DEFECTO,
        }));
        return {
          n,
          clave: NOMBRE_DIA[n],
          abierto: guardadas.length > 0,
          franjas: guardadas.length ? guardadas : [{ abre: ABRE_POR_DEFECTO, cierra: CIERRA_POR_DEFECTO }],
        };
      });
      this.intentado = false;
    }
    if (cambios["cola"] || cambios["colas"] || cambios["lineas"]) this.armarLineas();
  }

  get esNueva(): boolean {
    return !this.cola?.id;
  }

  get restantes(): number {
    return this.maxMensaje - (this.m.mensajeFuera || "").length;
  }

  // ─── Cambios del formulario ───

  cambiarNombre(v: string): void {
    this.m = { ...this.m, nombre: v || "" };
  }

  cambiarActiva(v: boolean): void {
    this.m = { ...this.m, activa: !!v };
  }

  cambiarReparto(v: RepartoCola): void {
    this.m = { ...this.m, reparto: v };
  }

  /** Ticket 1303: tope de chats abiertos por asesor en la cola; vacío o inválido = sin tope. */
  cambiarTope(v: number | string | null): void {
    const n = Number(v);
    const { topeChats, ...resto } = this.m;
    void topeChats;
    this.m = Number.isInteger(n) && n >= 1 && n <= 200 ? { ...resto, topeChats: n } : { ...resto };
  }

  cambiarAsesores(emails: string[]): void {
    this.m = { ...this.m, asesores: [...(emails || [])] };
  }

  cambiarHorarioActivo(v: boolean): void {
    this.m = { ...this.m, horario: { ...this.m.horario, activo: !!v } };
  }

  cambiarMensaje(v: string): void {
    this.m = { ...this.m, mensajeFuera: (v || "").slice(0, this.maxMensaje) };
  }

  /** Fase E (D-728): bienvenida y mensaje al cerrar. */
  cambiarBienvenida(v: string): void {
    this.m = { ...this.m, mensajeBienvenida: (v || "").slice(0, this.maxMensajeCola) };
  }

  cambiarCierre(v: string): void {
    this.m = { ...this.m, mensajeCierre: (v || "").slice(0, this.maxMensajeCola) };
  }

  marcarLinea(id: string, marcada: boolean): void {
    const sin = this.m.lineas.filter((l) => l !== id);
    this.m = { ...this.m, lineas: marcada ? [...sin, id] : sin };
  }

  tieneLinea(id: string): boolean {
    return this.m.lineas.includes(id);
  }

  /** Una casilla se bloquea solo si esta cola está activa y otra cola activa ya tiene el número. */
  bloqueada(l: LineaEditor): boolean {
    return !!l.ocupadaPor && this.m.activa && !this.tieneLinea(l.id);
  }

  cambiarDia(d: DiaEditor, abierto: boolean): void {
    this.dias = this.dias.map((x) => (x.n === d.n ? { ...x, abierto: !!abierto } : x));
  }

  cambiarFranja(d: DiaEditor, i: number, campo: "abre" | "cierra", valor: unknown): void {
    this.dias = this.dias.map((x) =>
      x.n === d.n ? { ...x, franjas: x.franjas.map((f, j) => (j === i ? { ...f, [campo]: String(valor || "") } : f)) } : x,
    );
  }

  /** Agrega una franja al final del día; por defecto empieza cuando termina la última. */
  agregarFranja(d: DiaEditor): void {
    this.dias = this.dias.map((x) => {
      if (x.n !== d.n || x.franjas.length >= this.maxFranjas) return x;
      const ultima = x.franjas[x.franjas.length - 1];
      const abre = ultima?.cierra && ultima.cierra < "23:00" ? ultima.cierra : "";
      return { ...x, franjas: [...x.franjas, { abre, cierra: abre ? sumarHoras(abre, 2) : "" }] };
    });
  }

  quitarFranja(d: DiaEditor, i: number): void {
    this.dias = this.dias.map((x) =>
      x.n === d.n && x.franjas.length > 1 ? { ...x, franjas: x.franjas.filter((_, j) => j !== i) } : x,
    );
  }

  trackFranja(i: number): number {
    return i;
  }

  trackDia(_: number, d: DiaEditor): string {
    return d.n;
  }

  trackLinea(_: number, l: LineaEditor): string {
    return l.id;
  }

  // ─── Validación ───

  /** Errores en palabras sencillas (claves de traducción); vacío = se puede guardar. */
  get errores(): string[] {
    const e: string[] = [];
    const nombre = (this.m.nombre || "").trim();
    if (!nombre) e.push("notificaciones.bandeja.colas.err.nombre");
    else if (nombre.length > this.maxNombre) e.push("notificaciones.bandeja.colas.err.nombreLargo");
    else if (
      (this.colas || []).some((c) => c.id !== this.cola?.id && (c.nombre || "").trim().toLowerCase() === nombre.toLowerCase())
    ) {
      e.push("notificaciones.bandeja.colas.err.nombreRepetido");
    }
    if (this.m.activa && this.m.lineas.some((id) => this.ocupante(id))) {
      e.push("notificaciones.bandeja.colas.err.lineaOcupada");
    }
    if (this.m.horario.activo) {
      const abiertos = this.dias.filter((d) => d.abierto);
      const franjas = abiertos.reduce<FranjaCola[]>((acc, d) => acc.concat(d.franjas), []);
      if (!abiertos.length) e.push("notificaciones.bandeja.colas.err.sinDias");
      else if (franjas.some((f) => !f.abre || !f.cierra)) e.push("notificaciones.bandeja.colas.err.horaVacia");
      else if (franjas.some((f) => f.cierra <= f.abre)) e.push("notificaciones.bandeja.colas.err.horaOrden");
      else if (abiertos.some((d) => seCruzan(d.franjas))) e.push("notificaciones.bandeja.colas.err.franjasCruzadas");
    }
    if ((this.m.mensajeFuera || "").length > this.maxMensaje) e.push("notificaciones.bandeja.colas.err.mensajeLargo");
    if ((this.m.mensajeBienvenida || "").length > this.maxMensajeCola || (this.m.mensajeCierre || "").length > this.maxMensajeCola) {
      e.push("notificaciones.bandeja.colas.err.mensajeLargo");
    }
    return e;
  }

  /** Colas que pueden ser «la de arriba»: principales (sin padre), distintas de esta y sin subcolas propias si esta lo es. */
  get colasPosiblesPadre(): ColaAtencion[] {
    const esPadre = !!this.cola?.id && (this.colas || []).some((c) => c.padreId === this.cola?.id);
    if (esPadre) return [];
    return (this.colas || []).filter((c) => c.id && c.id !== this.cola?.id && !c.padreId);
  }

  /** Ticket 1675: permisos de la cola. Marcado = permitido; desmarcado se guarda como restricción. */
  permite(permiso: 'cerrarSinResponder' | 'notasDeVoz'): boolean {
    return this.m.permisos?.[permiso] !== false;
  }

  cambiarPermiso(permiso: 'cerrarSinResponder' | 'notasDeVoz', permitido: boolean): void {
    const p: { cerrarSinResponder?: false; notasDeVoz?: false } = { ...(this.m.permisos || {}) };
    if (permitido) delete p[permiso];
    else p[permiso] = false;
    const { permisos, ...resto } = this.m;
    void permisos;
    this.m = Object.keys(p).length ? { ...resto, permisos: p } : resto;
  }

  cambiarPadre(v: string): void {
    this.m = { ...this.m, padreId: v || null };
  }

  enviar(): void {
    this.intentado = true;
    if (this.errores.length || this.guardando) return;
    const dias: Record<string, FranjaCola | FranjaCola[] | null> = {};
    for (const n of ORDEN_DIAS) dias[n] = null;
    for (const d of this.dias) {
      if (!d.abierto) continue;
      // Con el horario apagado los días no se validan ni se ven: solo viajan las franjas completas, en orden y
      // sin cruzarse, para que el servidor no rechace horas a medias que la persona no puede corregir.
      const franjas = this.m.horario.activo ? ordenadas(d.franjas) : sinCruces(d.franjas);
      if (!franjas.length) continue;
      // Una sola franja viaja como objeto, la forma de siempre.
      dias[d.n] = franjas.length === 1 ? franjas[0] : franjas;
    }
    this.guardar.emit({
      ...this.m,
      nombre: this.m.nombre.trim(),
      mensajeFuera: (this.m.mensajeFuera || "").trim(),
      mensajeBienvenida: (this.m.mensajeBienvenida || "").trim(),
      mensajeCierre: (this.m.mensajeCierre || "").trim(),
      horario: { activo: this.m.horario.activo, dias },
    });
  }

  // ─── Privado ───

  /** Nombre de la otra cola activa que ya tiene este número o cuenta, o vacío. */
  private ocupante(lineaId: string): string {
    const otra = (this.colas || []).find(
      (c) => c.activa && c.id !== this.cola?.id && (c.lineas || []).includes(lineaId),
    );
    return otra ? otra.nombre : "";
  }

  /** Opciones conectadas, más las que la cola ya tiene aunque ya no estén conectadas (para no perderlas en silencio). */
  private armarLineas(): void {
    const vistas = new Set<string>();
    const lista: LineaEditor[] = [];
    for (const l of this.lineas || []) {
      vistas.add(l.id);
      lista.push({ id: l.id, nombre: l.nombre || l.id, canal: l.canal, ocupadaPor: this.ocupante(l.id) });
    }
    for (const id of this.m.lineas) {
      if (vistas.has(id)) continue;
      lista.push({ id, nombre: id, canal: "", ocupadaPor: this.ocupante(id) });
    }
    this.opcionesLinea = lista;
  }
}

// ─── Franjas (puras) ───

/** Copia ordenada por hora de apertura, solo con `abre` y `cierra`. */
function ordenadas(franjas: FranjaCola[]): FranjaCola[] {
  return franjas.map((f) => ({ abre: f.abre, cierra: f.cierra })).sort((a, b) => (a.abre < b.abre ? -1 : a.abre > b.abre ? 1 : 0));
}

/** ¿Alguna franja empieza antes de que termine la anterior? Pueden tocarse (12:00 cierra, 12:00 abre). */
function seCruzan(franjas: FranjaCola[]): boolean {
  const o = ordenadas(franjas);
  return o.some((f, i) => i > 0 && f.abre < o[i - 1].cierra);
}

/** Las franjas completas y en orden, descartando las que se cruzan con una anterior. */
function sinCruces(franjas: FranjaCola[]): FranjaCola[] {
  const r: FranjaCola[] = [];
  for (const f of ordenadas(franjas)) {
    if (!f.abre || !f.cierra || f.cierra <= f.abre) continue;
    if (r.length && f.abre < r[r.length - 1].cierra) continue;
    r.push(f);
  }
  return r;
}

/** `HH:MM` más unas horas, sin pasar de 23:59 (lo máximo que acepta el campo de hora). */
function sumarHoras(hhmm: string, horas: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.min(h * 60 + m + horas * 60, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
