import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { BaseService } from "../../../shared/services/base.service";
import { CatalogoLink, ConfigCatalogo, InformeCatalogos, SugerenciaKai, DatosCatalogo, OpcionesCatalogo, PedidoCatalogo, PreviaSeleccion, RespuestaCatalogos, SeleccionCatalogo } from "./catalogo-link.modelos";

/** Endpoints del vendedor de `/v1/catalogos` (D-141). Los públicos los usa `catalogo-publico`. */
@Injectable({ providedIn: "root" })
export class CatalogosLinkService extends BaseService {
  constructor(http: HttpClient) {
    super(http);
  }

  listar(): Observable<RespuestaCatalogos<CatalogoLink[]>> {
    return this.get<RespuestaCatalogos<CatalogoLink[]>>("/v1/catalogos/all");
  }

  obtener(id: string): Observable<RespuestaCatalogos<CatalogoLink>> {
    return this.get<RespuestaCatalogos<CatalogoLink>>(`/v1/catalogos/${encodeURIComponent(id)}`);
  }

  crear(datos: DatosCatalogo): Observable<RespuestaCatalogos<CatalogoLink>> {
    return this.post<RespuestaCatalogos<CatalogoLink>>("/v1/catalogos/create", datos);
  }

  editar(id: string, cambios: DatosCatalogo): Observable<RespuestaCatalogos<unknown>> {
    return this.put<RespuestaCatalogos<unknown>>("/v1/catalogos/edit", { id, ...cambios });
  }

  /** Idempotente: si el catálogo ya tiene link, el backend devuelve el mismo. */
  generarLink(id: string): Observable<RespuestaCatalogos<{ token: string }>> {
    return this.post<RespuestaCatalogos<{ token: string }>>(`/v1/catalogos/${encodeURIComponent(id)}/share-token`, {});
  }

  // ── KCAT-E2 / E7: ajustes v3, bandeja de pedidos y duplicado ─────────────────

  opciones(): Observable<RespuestaCatalogos<OpcionesCatalogo>> {
    return this.get<RespuestaCatalogos<OpcionesCatalogo>>("/v1/catalogos/opciones");
  }

  previa(seleccion: SeleccionCatalogo): Observable<RespuestaCatalogos<PreviaSeleccion>> {
    return this.post<RespuestaCatalogos<PreviaSeleccion>>("/v1/catalogos/seleccion/previa", { seleccion });
  }

  guardarConfig(id: string, config: ConfigCatalogo): Observable<RespuestaCatalogos<unknown>> {
    return this.post<RespuestaCatalogos<unknown>>(`/v1/catalogos/${encodeURIComponent(id)}/config`, config);
  }

  duplicarConfig(id: string, cuerpo: { nombre?: string; inicia?: string } = {}): Observable<RespuestaCatalogos<{ id: string; token: string }>> {
    return this.post<RespuestaCatalogos<{ id: string; token: string }>>(`/v1/catalogos/${encodeURIComponent(id)}/duplicar`, cuerpo);
  }

  pedidos(estado: "pendientes" | "todos", catalogo?: string): Observable<RespuestaCatalogos<PedidoCatalogo[]> & { pendientes: number }> {
    const q = `estado=${estado}${catalogo ? `&catalogo=${encodeURIComponent(catalogo)}` : ""}`;
    return this.get<RespuestaCatalogos<PedidoCatalogo[]> & { pendientes: number }>(`/v1/catalogos/pedidos?${q}`);
  }

  accionPedido(id: string, accion: "pre-aprobar" | "pedir-comprobante" | "rechazar" | "reenviar-pago" | "facturar", cuerpo: { motivo?: string } = {}): Observable<RespuestaCatalogos<any>> {
    return this.post<RespuestaCatalogos<any>>(`/v1/catalogos/pedidos/${encodeURIComponent(id)}/${accion}`, cuerpo);
  }

  /** E6.8: dirección firmada (5 min) del comprobante que subió el comprador. */
  comprobante(id: string): Observable<RespuestaCatalogos<{ url: string; tipo: string; nombre: string; subidoEn: string }>> {
    return this.get<RespuestaCatalogos<{ url: string; tipo: string; nombre: string; subidoEn: string }>>(`/v1/catalogos/pedidos/${encodeURIComponent(id)}/comprobante`);
  }

  informe(desde?: string, hasta?: string): Observable<RespuestaCatalogos<InformeCatalogos>> {
    const q = [desde ? `desde=${encodeURIComponent(desde)}` : "", hasta ? `hasta=${encodeURIComponent(hasta)}` : ""].filter(Boolean).join("&");
    return this.get<RespuestaCatalogos<InformeCatalogos>>(`/v1/catalogos/informe${q ? "?" + q : ""}`);
  }

  /** KCAT-E7.7: Opttia propone nombre y productos; no guarda nada hasta que el comercio acepte. */
  sugerir(objetivo: string): Observable<RespuestaCatalogos<SugerenciaKai>> {
    return this.post<RespuestaCatalogos<SugerenciaKai>>("/v1/catalogos/sugerir", { objetivo });
  }
}
