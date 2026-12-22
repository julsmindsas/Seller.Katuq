import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { BaseService } from "../../../shared/services/base.service";

export interface EntradaEstudio {
  idea: string;
  gustos: string;
  ciudad: string;
  presupuesto: string;
}

export interface Fuente {
  url: string;
  titulo: string;
}

export interface Oportunidad {
  titulo: string;
  porQue: string;
  inversion: string;
  sinInventario: "facil" | "posible" | "dificil";
  fuentes: string[];
}

export interface Mercado {
  resumen: string;
  veredicto: "buena_oportunidad" | "con_cuidado" | "poco_recomendable";
  demanda: { hallazgo: string; fuentes: string[] }[];
  publico: { quien: string; queBusca: string }[];
  precios: { producto: string; minimo: number; maximo: number; fuentes: string[] }[];
  competidores: { nombre: string; sitio: string; queHace: string; fuentes: string[] }[];
  oportunidades: Oportunidad[];
  riesgos: { riesgo: string; queHacer: string; fuentes: string[] }[];
  recomendacion: { queVender: string; nombreTienda: string; otrosNombres?: string[]; descripcionTienda: string; primerPaso: string };
}

export interface Contacto {
  tipo: "correo" | "telefono" | "whatsapp" | "instagram";
  valor: string;
  /** El dato aparece escrito en una página que Opttia leyó. */
  verificado: boolean;
}

export interface Proveedor {
  nombre: string;
  sitio: string;
  ubicacion: string;
  queOfrece: string;
  despachoDirecto: "si" | "no" | "por_confirmar";
  pruebaDespacho: string;
  fuenteDespacho: string;
  pedidoMinimo: string;
  contactos: Contacto[];
  porConfirmar: string[];
  fuentes: string[];
}

export interface Proveedores {
  resumen: string;
  proveedores: Proveedor[];
  preguntas: string[];
  alternativa: string;
}

export interface Fase<T> {
  resultado: T;
  fuentes: Fuente[];
}

export interface ResumenEstudio {
  id: string;
  status: "running" | "done" | "failed";
  step: "market" | "suppliers" | null;
  message: string;
  canRetry: boolean;
  input: EntradaEstudio;
  createdAt: string;
}

export interface Catalogo {
  index: number;
  products: number;
  minPrice: number;
  maxPrice: number;
}

export interface Estudio extends ResumenEstudio {
  market: Fase<Mercado> | null;
  suppliers: Fase<Proveedores> | null;
  /** Los proveedores (por su puesto en la lista) cuyo catálogo se puede traer. Vacío: ninguno; null: sin revisar. */
  catalogs: Catalogo[] | null;
}

interface Respuesta<T> {
  success: boolean;
  data: T;
}

/** «Qué vender»: Opttia investiga el mercado y los proveedores. La empresa y la sesión las pone el interceptor. */
@Injectable({ providedIn: "root" })
export class EstudioNegocioService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  /** Responde enseguida; el estudio sigue en el servidor. El mismo `requestId` nunca crea dos. */
  empezar(requestId: string, entrada: EntradaEstudio): Observable<Respuesta<Estudio>> {
    return this.post<Respuesta<Estudio>>("/v1/business-studies", { requestId, ...entrada });
  }

  /** Enciende «Qué vender» en el comercio con un código especial. */
  usarCodigo(codigo: string): Observable<Respuesta<{ enabled: boolean }>> {
    return this.post<Respuesta<{ enabled: boolean }>>("/v1/business-studies/access", { codigo });
  }

  continuar(id: string): Observable<Respuesta<Estudio>> {
    return this.post<Respuesta<Estudio>>(`/v1/business-studies/${encodeURIComponent(id)}/retry`, {});
  }

  /** Revisa qué proveedores muestran un catálogo que se puede traer (los estudios de antes no lo tienen). */
  revisarCatalogos(id: string): Observable<Respuesta<Estudio>> {
    return this.post<Respuesta<Estudio>>(`/v1/business-studies/${encodeURIComponent(id)}/catalogs`, {});
  }

  listar(): Observable<Respuesta<ResumenEstudio[]>> {
    return this.getSinLoader<Respuesta<ResumenEstudio[]>>("/v1/business-studies");
  }

  ver(id: string): Observable<Respuesta<Estudio>> {
    return this.getSinLoader<Respuesta<Estudio>>(`/v1/business-studies/${encodeURIComponent(id)}`);
  }
}
