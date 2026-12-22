import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { BaseService } from '../base.service';

/** Ticket 1675: un campo personalizado del chat. */
export type TipoCampoChat = 'texto' | 'numero' | 'lista' | 'cedula' | 'nit' | 'correo' | 'celular' | 'pedido';
export interface CampoChat {
  id?: string;
  nombre: string;
  tipo: TipoCampoChat;
  opciones?: string[];
  colas?: string[];
  obligatorioAlCerrar?: boolean;
}

/** Ticket 1305: mensajes automáticos nuevos, interruptores y cierre por motivo. */
export type ClaveAutomatico = 'sinAgentes' | 'enEspera' | 'agenteAsignado' | 'inactividad' | 'volverConAsesor' | 'cierreAuto';
export type InterruptorAutomatico = 'bienvenida' | 'fueraHorario' | 'cierre';
export interface MensajeAutomatico {
  activo: boolean;
  texto: string;
  minutos?: number;
}
export interface ConfigAutomaticos {
  apagados: InterruptorAutomatico[];
  mensajes: Partial<Record<ClaveAutomatico, MensajeAutomatico>>;
  cierrePorMotivo: Array<{ motivo: string; texto: string }>;
  claves?: ClaveAutomatico[];
  interruptores?: InterruptorAutomatico[];
  motivos?: string[];
}

/** Ticket 1305: configuración de seguimientos (`usoMes` y `estimado` los calcula el servidor). */
export interface ConfigSeguimientos {
  automatico: { activo: boolean; horas: number; texto: string; colas: string[] };
  topeChat: number;
  topeMes: number;
  costoMensaje?: number;
  opttia: { activo: boolean; cupoDia: number };
  usoMes: number;
  estimado: { mensajesMax: number; costoMax: number | null };
}

export type EstadoSeguimiento = 'pendiente' | 'propuesto' | 'enviado' | 'cancelado' | 'sin_ventana' | 'descartado';
export interface SeguimientoChat {
  id: string;
  cuando: string;
  texto: string;
  estado: EstadoSeguimiento;
  origen: 'asesor' | 'opttia';
  por?: string;
  motivo?: string;
  enviadoEn?: string;
}

export interface RegistroConsentimiento {
  threadId: string;
  canal: string;
  nombre: string;
  estado: 'acepta' | 'baja';
  en: string;
  fuente: 'cliente' | 'asesor';
  por?: string;
  nota?: string;
}

/** Ticket 1675: un punto de entrada (enlace de WhatsApp con origen). `enlace` lo calcula el servidor. */
export type CanalEntrada = 'tiktok' | 'instagram' | 'facebook' | 'telegram';
export interface EntradaChat {
  codigo: string;
  nombre: string;
  mensaje: string;
  lineId?: string;
  colaId?: string;
  /** Tickets 1401/1404: sin valor es de WhatsApp; los demás arman su enlace (tiktok.me, ig.me, m.me, t.me) con la referencia. */
  canal?: CanalEntrada;
  /** Instagram, Facebook y Telegram: cuál de las cuentas conectadas (si hay una sola, va sola). */
  cuentaId?: string;
  cuentas?: { cuentaId: string; nombre: string }[];
  lineaNombre?: string | null;
  enlace?: string | null;
  /** Por qué no hay enlace (cuenta sin conectar, varias cuentas…); lo dice el servidor. */
  motivoSinEnlace?: string;
}

/** Ticket 1674: avisos que apagó la persona; vacío = todos. */
export type TipoAviso = 'asignado' | 'mensaje' | 'sinResponder' | 'mencion' | 'pospuesto';
export interface PreferenciasAvisos {
  tipos?: Partial<Record<TipoAviso, false>>;
  silencioAusente?: boolean;
  silencio?: { desde: string; hasta: string };
}

/** Ticket 1668: lo que Opttia marcó en un chat. */
export type TipoSenal = 'queja_no_reportada' | 'inconforme' | 'fraude' | 'calidad_informacion';
export interface HallazgoSupervisor {
  tipo: TipoSenal;
  urgencia: 'alta' | 'media' | 'baja';
  motivo: string;
  recomendacion: string;
}
export interface SenalSupervisor {
  urgencia: 'alta' | 'media' | 'baja';
  hallazgos: HallazgoSupervisor[];
  revisadoEn: string | null;
  /** Solo quien coordina: a quién pasaría el chat Opttia (confirma el líder). */
  propuesta?: { email: string; nombre: string | null };
}
export interface AlertaSupervisor extends SenalSupervisor {
  threadId: string;
  canal: string;
  asesor: { email: string; nombre: string | null } | null;
}
export interface ResumenSupervisor {
  chats: number;
  porTipo: { tipo: TipoSenal; total: number }[];
  porAsesor: { email: string | null; total: number }[];
}

/** Ticket 1695: configuración de los informes de atención. */
export interface ConfigInformes {
  excluirAntesDe: string | null;
  envio: { activo: boolean; frecuencia?: string; destinatarios: string[]; ultimoEn?: string };
}

/** Ticket 1695: un informe guardado: los últimos `dias` días con esos filtros. */
export interface FavoritoInforme {
  nombre: string;
  dias: number;
  filtros: { canal?: string; lineId?: string; colaId?: string; asesor?: string; motivo?: string; cerroPor?: string };
}

/** Ticket 1694: una regla por el primer mensaje del cliente. */
export interface ReglaEnrutado {
  id?: string;
  tipo: 'palabra' | 'producto' | 'anuncio' | 'enlace';
  colaId: string;
  valor?: string;
}

export interface OpcionMenu {
  etiqueta: string;
  colaId: string;
}

export interface Enrutado {
  menu: {
    activo: boolean;
    textos: { general: string; whatsapp?: string; instagram?: string; facebook?: string };
    invalida: string;
    intentos: number;
    opciones: OpcionMenu[];
  };
  reglas: ReglaEnrutado[];
}

/** Ticket 1663: prioridad de un chat (normal = sin marca). */
export type PrioridadChat = 'alta' | 'normal' | 'baja';

export interface PospuestoChat {
  hasta: string;
  nota?: string;
  por: string;
  nombre: string;
}

/** Ticket 1663: cifras de hoy del asesor. */
export interface ResumenDia {
  abiertos: number;
  respondidos: number;
  cerrados: number;
  pasados: number;
  pospuestos: number;
  desde: string;
}

export type AccionMasiva = 'cerrar' | 'pasar' | 'etiquetar' | 'quitar_etiqueta';

/** Datos de una acción masiva: motivo (cerrar), persona o cola (pasar), etiqueta (etiquetar). */
export interface DatosMasiva {
  motivo?: string;
  email?: string;
  colaId?: string;
  etiqueta?: string;
}

/** Qué chats alcanza: una lista de ids o un filtro (nunca los dos). */
export interface SeleccionMasiva {
  ids?: string[];
  filtro?: { sinAsignar?: boolean; sinActividadDias?: number; cola?: string; canal?: string };
}

export interface VistaPreviaMasiva {
  accion: AccionMasiva;
  total: number;
  alcanzados: number;
  tope: number;
  pasaElTope: boolean;
  omitidos: number;
  muestra: { id: string; conDueno: boolean; canal: string }[];
}

export interface ResultadoMasiva {
  hechos: number;
  sinCambio: number;
  fallidos: number;
  total: number;
  errores: { id: string; code: string }[];
}

export interface RegistroMasiva {
  id: string;
  accion: AccionMasiva;
  por: string;
  nombre: string;
  en: string;
  total: number;
  hechos: number;
  fallidos: number;
  via: 'lista' | 'filtro';
}

/** Ticket 1663: «Retomar» de un chat de WhatsApp. */
export interface VistaRetomar {
  disponible: boolean;
  motivo?: string;
  plantilla?: string;
  idioma?: string;
  costoCOP?: number | null;
  cobra?: 'saldo' | 'meta';
}

export interface ConfigRetomar {
  plantilla: string;
  idioma: string;
  categoria: 'UTILITY' | 'MARKETING';
}

/** Ticket 1664: un contacto bloqueado. */
export interface ContactoBloqueado {
  canal: 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'telegram' | 'web';
  hash: string;
  clave: string;
  nombre: string | null;
  por: string | null;
  porNombre: string | null;
  en: string | null;
  motivo: string | null;
}

/**
 * Gestión de la bandeja (tickets 1663 y siguientes): rutas de `/v1/messaging/atencion` que se suman a las de
 * `AtencionService`. El servidor decide los permisos (403).
 */
@Injectable({ providedIn: 'root' })
export class GestionService extends BaseService {
  private readonly base = '/v1/messaging/atencion';

  constructor(http: HttpClient) {
    super(http);
  }

  posponer(threadId: string, hasta: string, nota?: string): Observable<{ threadId: string; pospuesto: PospuestoChat }> {
    return this.post(`${this.base}/threads/${encodeURIComponent(threadId)}/posponer`, { hasta, ...(nota ? { nota } : {}) });
  }

  reactivar(threadId: string): Observable<{ threadId: string; pospuesto: null }> {
    return this.post(`${this.base}/threads/${encodeURIComponent(threadId)}/reactivar`, {});
  }

  prioridad(threadId: string, valor: PrioridadChat): Observable<{ threadId: string; prioridad: PrioridadChat }> {
    return this.put(`${this.base}/threads/${encodeURIComponent(threadId)}/prioridad`, { valor });
  }

  fijar(threadId: string, fijar: boolean): Observable<{ fijados: string[] }> {
    return this.put(`${this.base}/yo/fijados`, { threadId, fijar });
  }

  resumenDia(): Observable<ResumenDia> {
    return this.getSinLoader<ResumenDia>(`${this.base}/resumen-dia`);
  }

  masivaPreparar(accion: AccionMasiva, seleccion: SeleccionMasiva, datos: DatosMasiva): Observable<VistaPreviaMasiva> {
    return this.post(`${this.base}/masivas/preparar`, { accion, ...seleccion, datos });
  }

  masivaEjecutar(accion: AccionMasiva, seleccion: SeleccionMasiva, datos: DatosMasiva, esperados: number): Observable<ResultadoMasiva> {
    return this.post(`${this.base}/masivas/ejecutar`, { accion, ...seleccion, datos, confirmar: true, esperados });
  }

  masivasRegistro(): Observable<{ items: RegistroMasiva[] }> {
    return this.get(`${this.base}/masivas`);
  }

  retomarConfig(): Observable<{ retomar: ConfigRetomar | null }> {
    return this.get(`${this.base}/retomar`);
  }

  guardarRetomar(config: Partial<ConfigRetomar> | null): Observable<{ retomar: ConfigRetomar | null }> {
    return this.put(`${this.base}/retomar`, config === null ? { plantilla: null } : config);
  }

  retomarVista(threadId: string): Observable<VistaRetomar> {
    return this.getSinLoader<VistaRetomar>(`${this.base}/threads/${encodeURIComponent(threadId)}/retomar`);
  }

  /** Ticket 1404: lo que han costado los mensajes de este chat de WhatsApp (de tu saldo). `aplica` false en redes. */
  costoDeChat(threadId: string): Observable<{ costoCOP: number | null; mensajes: number; aplica: boolean }> {
    return this.getSinLoader(`${this.base}/threads/${encodeURIComponent(threadId)}/costo`);
  }

  /** Ticket 1404: costo estimado de un mensaje de plantilla según su categoría; `porDefinir` si no hay tarifa vigente. */
  costoEstimadoPlantilla(categoria: string): Observable<{ costoCOP: number | null; porDefinir: boolean }> {
    return this.getSinLoader(`/v1/messaging/lines/costo-estimado?categoria=${encodeURIComponent(categoria)}`);
  }

  // ─── Ticket 1664: contactos ───

  bloquear(threadId: string, motivo?: string): Observable<{ clave: string; yaBloqueado: boolean }> {
    return this.post(`${this.base}/threads/${encodeURIComponent(threadId)}/bloquear`, motivo ? { motivo } : {});
  }

  bloqueo(threadId: string): Observable<{ bloqueado: boolean }> {
    return this.getSinLoader<{ bloqueado: boolean }>(`${this.base}/threads/${encodeURIComponent(threadId)}/bloqueo`);
  }

  bloqueados(): Observable<{ items: ContactoBloqueado[] }> {
    return this.get(`${this.base}/bloqueados`);
  }

  desbloquear(clave: string): Observable<{ clave: string; estabaBloqueado: boolean }> {
    return this.post(`${this.base}/bloqueados/${encodeURIComponent(clave)}/desbloquear`, {});
  }

  /** Ticket 1694: menú inicial de colas y reglas por el primer mensaje. */
  enrutado(): Observable<Enrutado> {
    return this.get<Enrutado>(`${this.base}/enrutado`);
  }

  guardarEnrutado(e: Enrutado): Observable<Enrutado> {
    return this.put<Enrutado>(`${this.base}/enrutado`, e);
  }

  /** Ticket 1695: corte de la carga inicial y envío semanal del informe. */
  configInformes(): Observable<ConfigInformes> {
    return this.get<ConfigInformes>(`${this.base}/informes/config`);
  }

  guardarConfigInformes(c: { excluirAntesDe?: string | null; envio?: { activo?: boolean; destinatarios?: string[] } }): Observable<ConfigInformes> {
    return this.put<ConfigInformes>(`${this.base}/informes/config`, c);
  }

  /** Ticket 1695: informes favoritos de la persona (hasta 10). */
  favoritosInformes(): Observable<{ favoritos: FavoritoInforme[] }> {
    return this.getSinLoader(`${this.base}/informes/favoritos`);
  }

  guardarFavoritosInformes(favoritos: FavoritoInforme[]): Observable<{ favoritos: FavoritoInforme[] }> {
    return this.put(`${this.base}/informes/favoritos`, { favoritos });
  }

  /** Ticket 1305: mensajes automáticos, seguimientos y consentimiento. */
  automaticos(): Observable<ConfigAutomaticos> {
    return this.get(`${this.base}/automaticos`);
  }

  guardarAutomaticos(c: Partial<Pick<ConfigAutomaticos, 'apagados' | 'cierrePorMotivo'>> & { mensajes?: Partial<Record<ClaveAutomatico, MensajeAutomatico | null>> }): Observable<ConfigAutomaticos> {
    return this.put(`${this.base}/automaticos`, c);
  }

  configSeguimientos(): Observable<ConfigSeguimientos> {
    return this.get(`${this.base}/seguimientos/config`);
  }

  guardarConfigSeguimientos(c: Record<string, unknown>): Observable<ConfigSeguimientos> {
    return this.put(`${this.base}/seguimientos/config`, c);
  }

  seguimientosDeChat(threadId: string): Observable<{ seguimientos: SeguimientoChat[]; enviados: number }> {
    return this.getSinLoader(`${this.base}/threads/${encodeURIComponent(threadId)}/seguimientos`);
  }

  agendarSeguimiento(threadId: string, cuando: string, texto: string): Observable<SeguimientoChat> {
    return this.post(`${this.base}/threads/${encodeURIComponent(threadId)}/seguimientos`, { cuando, texto });
  }

  accionSeguimiento(threadId: string, segId: string, accion: 'cancelar' | 'aprobar' | 'descartar'): Observable<SeguimientoChat> {
    return this.post(`${this.base}/threads/${encodeURIComponent(threadId)}/seguimientos/${encodeURIComponent(segId)}/${accion}`, {});
  }

  avisoConsentimiento(): Observable<{ activo: boolean; texto: string }> {
    return this.get(`${this.base}/consentimiento/aviso`);
  }

  guardarAvisoConsentimiento(a: { activo: boolean; texto: string }): Observable<{ activo: boolean; texto: string }> {
    return this.put(`${this.base}/consentimiento/aviso`, a);
  }

  registrarConsentimiento(threadId: string, estado: 'acepta' | 'baja', nota?: string): Observable<RegistroConsentimiento> {
    return this.put(`${this.base}/threads/${encodeURIComponent(threadId)}/consentimiento`, { estado, ...(nota ? { nota } : {}) });
  }

  consentimientos(filtros: { estado?: string; desde?: string; hasta?: string } = {}): Observable<{ total: number; items: RegistroConsentimiento[]; recortado: boolean }> {
    const q = Object.entries(filtros).filter(([, v]) => !!v).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
    return this.get(`${this.base}/consentimientos${q ? '?' + q : ''}`);
  }

  /** Ticket 1675: campos personalizados del chat y puntos de entrada. */
  campos(): Observable<{ campos: CampoChat[]; tipos: string[] }> {
    return this.get(`${this.base}/campos`);
  }

  guardarCampos(campos: CampoChat[]): Observable<{ campos: CampoChat[]; tipos: string[] }> {
    return this.put(`${this.base}/campos`, { campos });
  }

  camposDeChat(threadId: string): Observable<{ campos: CampoChat[]; valores: Record<string, string> }> {
    return this.getSinLoader(`${this.base}/threads/${encodeURIComponent(threadId)}/campos`);
  }

  guardarCamposDeChat(threadId: string, valores: Record<string, string | null>): Observable<{ campos: CampoChat[]; valores: Record<string, string> }> {
    return this.put(`${this.base}/threads/${encodeURIComponent(threadId)}/campos`, { valores });
  }

  entradas(): Observable<{ entradas: EntradaChat[] }> {
    return this.get(`${this.base}/entradas`);
  }

  guardarEntradas(entradas: EntradaChat[]): Observable<{ entradas: EntradaChat[] }> {
    return this.put(`${this.base}/entradas`, { entradas });
  }

  /** Ticket 1674: mis avisos (qué tipos recibo y mi horario de silencio). */
  misAvisos(): Observable<PreferenciasAvisos> {
    return this.getSinLoader(`${this.base}/yo/avisos`);
  }

  guardarMisAvisos(p: PreferenciasAvisos): Observable<PreferenciasAvisos> {
    return this.put(`${this.base}/yo/avisos`, p);
  }

  /** Ticket 1668: Opttia supervisor. */
  supervisorConfig(): Observable<{ activo: boolean; cupoDia?: number }> {
    return this.getSinLoader(`${this.base}/supervisor/config`);
  }

  guardarSupervisorConfig(c: { activo?: boolean; cupoDia?: number }): Observable<{ activo: boolean; cupoDia?: number }> {
    return this.put(`${this.base}/supervisor/config`, c);
  }

  supervisorDeChat(threadId: string): Observable<{ activo: boolean; senal: SenalSupervisor | null }> {
    return this.getSinLoader(`${this.base}/supervisor/chat/${encodeURIComponent(threadId)}`);
  }

  resolverSenal(threadId: string, accion: 'atendida' | 'descartada'): Observable<{ threadId: string; estado: string | null }> {
    return this.post(`${this.base}/supervisor/chat/${encodeURIComponent(threadId)}/resolver`, { accion });
  }

  supervisorAlertas(): Observable<{ items: AlertaSupervisor[] }> {
    return this.getSinLoader(`${this.base}/supervisor/alertas`);
  }

  supervisorResumen(): Observable<ResumenSupervisor> {
    return this.getSinLoader(`${this.base}/supervisor/resumen`);
  }

  /** Hilos de los clientes con esa etiqueta de contacto (para filtrar la lista). */
  chatsDeEtiquetaContacto(etiqueta: string): Observable<{ threadIds: string[]; limitado: boolean }> {
    return this.getSinLoader(`${this.base}/etiquetas-contacto/chats?etiqueta=${encodeURIComponent(etiqueta)}`);
  }
}
