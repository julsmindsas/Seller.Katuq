import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, shareReplay } from 'rxjs/operators';
import { BaseService } from '../base.service';
import {
  DiccionarioMetricas,
  PorRevisarRespuesta,
  ReportSpec,
  ReportResult,
  SavedReport,
  CuadreRespuesta,
  FrescuraRespuesta,
  SourceDef,
} from '../../../components/dashboard/model/report-spec.interfaces';
import { VentasPorProductoRespuesta } from '../../../components/dashboard/model/ventas-productos';
import { ClientesRespuesta, ProductosSinVentasRespuesta } from '../../../components/dashboard/model/clientes';
import { FilaMetaExcel, ImportacionMetas } from '../../../components/dashboard/model/metas-excel';
import { RentabilidadRespuesta, AgruparPor } from '../../../components/dashboard/model/rentabilidad';
import { MetaMes, TableroRespuesta } from '../../../components/dashboard/model/tablero';
import { RespuestaPreguntar } from '../../../components/dashboard/model/preguntar';
import { AvisosRespuesta, ConfigAlertas, EnviosRespuesta, ProgramacionEnvio } from '../../../components/dashboard/model/envios';
import { EstimacionConsulta } from '../../../components/dashboard/model/consulta-pesada';

@Injectable({ providedIn: 'root' })
export class ReportsService extends BaseService {
  /** El diccionario son datos fijos del backend: se pide una vez por sesión. */
  private metricas$?: Observable<DiccionarioMetricas | null>;

  constructor(http: HttpClient) {
    super(http);
  }

  getSources(): Observable<SourceDef[]> {
    return this.get<SourceDef[]>('/v1/reports/sources');
  }

  /** Lista de vendedores distintos encontrados en accounting_documents (sync WO).
   *  Solo retorna data si la empresa tiene integración worldoffice activa. */
  getSellersWO(): Observable<Array<{ id: number; nombre: string }>> {
    return this.get<Array<{ id: number; nombre: string }>>('/v1/reports/sellers/wo');
  }

  /**
   * Diccionario de métricas (D-551, ticket 1346): la definición de cada cifra que se
   * muestra en el (i). Si falla, devuelve `null` (no se pinta ningún (i)) y el próximo
   * llamado vuelve a intentar.
   */
  getMetricas(): Observable<DiccionarioMetricas | null> {
    if (!this.metricas$) {
      // Sin el cargador de pantalla completa: se pide de fondo, junto al resultado.
      this.metricas$ = this.getSinLoader<DiccionarioMetricas>('/v1/reports/metricas').pipe(
        catchError(() => {
          this.metricas$ = undefined;
          return of(null);
        }),
        shareReplay(1),
      );
    }
    return this.metricas$;
  }

  /**
   * «Datos por revisar» (D-551 D8, ticket 1346): pedidos del período que cuentan como venta pero
   * traen valores raros. Solo con `reportsOfficialMetrics` encendida (apagada, el backend responde
   * 403): quien llama revisa la bandera antes. La empresa sale del JWT; aquí no se manda.
   * Sin el cargador global: la pantalla muestra su propio «Calculando…».
   */
  getPorRevisar(desde: string, hasta: string, base: 'entrega' | 'creacion' | 'factura' = 'entrega'): Observable<PorRevisarRespuesta> {
    const params = new HttpParams().set('desde', desde).set('hasta', hasta).set('base', base);
    return this.getSinLoader<PorRevisarRespuesta>(`/v1/reports/por-revisar?${params.toString()}`);
  }

  /** «Cuadre con facturación» de un mes (AAAA-MM). Solo con cifras oficiales; sin el cargador de pantalla completa. */
  getCuadre(mes: string): Observable<CuadreRespuesta> {
    const params = new HttpParams().set('mes', mes);
    return this.getSinLoader<CuadreRespuesta>(`/v1/reports/cuadre?${params.toString()}`);
  }

  /** Ranking de ventas por producto (ticket 1344). Solo con permiso de ver todas las ventas (si no, 403). */
  getVentasPorProducto(desde: string, hasta: string, comparar: boolean): Observable<VentasPorProductoRespuesta> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta).set('base', 'entrega').set('limite', '50');
    if (comparar) params = params.set('comparar', 'periodo_anterior');
    return this.getSinLoader<VentasPorProductoRespuesta>(`/v1/reports/ventas-por-producto?${params.toString()}`);
  }

  /** El tipo de negocio que eligió la empresa (para ordenar las preguntas). Si falla, sin paquete. */
  getPaquete(): Observable<{ paquete: string | null; opciones: string[] } | null> {
    return this.getSinLoader<{ paquete: string | null; opciones: string[] }>('/v1/reports/paquete').pipe(catchError(() => of(null)));
  }

  /** Solo administración (el servidor responde 403 al resto). */
  setPaquete(paquete: string | null): Observable<{ paquete: string | null }> {
    return this.put<{ paquete: string | null }>('/v1/reports/paquete', { paquete });
  }

  /** ¿Alguna sincronización con el sistema contable está atrasada? Si falla, no se avisa nada. */
  getFrescura(): Observable<FrescuraRespuesta | null> {
    return this.getSinLoader<FrescuraRespuesta>('/v1/reports/frescura').pipe(catchError(() => of(null)));
  }

  /**
   * Cuántos registros traería una consulta, sin leer documentos (ticket 1348). Sin el cargador de pantalla
   * completa. Si falla, el llamador sigue sin aviso.
   */
  estimar(spec: ReportSpec): Observable<EstimacionConsulta> {
    return this.postSinLoader<EstimacionConsulta>('/v1/reports/estimar', spec);
  }

  runQuery(spec: ReportSpec): Observable<ReportResult> {
    return this.post<ReportResult>('/v1/reports/query', spec);
  }

  list(): Observable<SavedReport[]> {
    return this.get<SavedReport[]>('/v1/reports/list');
  }

  getById(id: string): Observable<SavedReport> {
    return this.get<SavedReport>(`/v1/reports/${id}`);
  }

  save(report: SavedReport): Observable<SavedReport> {
    if (report.id) {
      return this.put<SavedReport>(`/v1/reports/${report.id}`, report);
    }
    return this.post<SavedReport>('/v1/reports', report);
  }

  /** Ticket 1347: marca o quita el reporte de MIS favoritos (solo guarda mi correo en el reporte). */
  setFavorito(id: string, favorito: boolean): Observable<{ esFavorito: boolean }> {
    return this.postSinLoader<{ esFavorito: boolean }>(`/v1/reports/${id}/favorito`, { favorito });
  }

  /** Ticket 1341: «fijar en el tablero» (por persona, hasta 6). */
  setFijado(id: string, fijar: boolean): Observable<{ esFijado: boolean }> {
    return this.postSinLoader<{ esFijado: boolean }>(`/v1/reports/${id}/fijar`, { fijar });
  }

  /** Ticket 1341: «Pregúntale a Opttia». Devuelve de 1 a 3 interpretaciones ya validadas; las cifras salen después del motor. */
  preguntar(pregunta: string): Observable<RespuestaPreguntar> {
    return this.postSinLoader<RespuestaPreguntar>('/v1/reports/preguntar', { pregunta });
  }

  /** Ticket 1341: envíos programados y alertas (solo administración los cambia). */
  getEnvios(): Observable<EnviosRespuesta> { return this.getSinLoader<EnviosRespuesta>('/v1/reports/envios'); }
  crearEnvio(p: ProgramacionEnvio): Observable<ProgramacionEnvio> { return this.postSinLoader<ProgramacionEnvio>('/v1/reports/envios', p); }
  editarEnvio(id: string, p: ProgramacionEnvio): Observable<ProgramacionEnvio> { return this.put<ProgramacionEnvio>(`/v1/reports/envios/${id}`, p); }
  borrarEnvio(id: string): Observable<void> { return this.delete<void>(`/v1/reports/envios/${id}`); }
  probarEnvio(id: string, celular?: string): Observable<{ modo: string; estado: string; enviados: number; errores: number; vistaPrevia: { whatsapp: string; asunto: string; katuq: { titulo: string; texto: string } } | null }> {
    return this.postSinLoader(`/v1/reports/envios/${id}/probar`, celular ? { celular } : {});
  }
  guardarAlertas(c: Partial<ConfigAlertas>): Observable<ConfigAlertas> { return this.put<ConfigAlertas>('/v1/reports/alertas', c); }
  silenciarAlerta(tipo: string, dias: number): Observable<{ tipo: string; hasta: string | null }> {
    return this.postSinLoader('/v1/reports/alertas/silenciar', { tipo, dias });
  }
  getAvisos(): Observable<AvisosRespuesta | null> {
    return this.getSinLoader<AvisosRespuesta>('/v1/reports/avisos').pipe(catchError(() => of(null)));
  }

  remove(id: string): Observable<void> {
    return this.delete<void>(`/v1/reports/${id}`);
  }

  /** Ticket 1343: enlace de solo lectura que vence (1 a 90 días). Lo crea el dueño o un administrador. */
  crearEnlace(id: string, dias: number): Observable<{ id: string; expiraEn: string }> {
    return this.postSinLoader<{ id: string; expiraEn: string }>(`/v1/reports/${id}/enlace`, { dias });
  }

  /** Ticket 1343: el enlace deja de servir en el acto. */
  revocarEnlace(id: string): Observable<void> {
    return this.delete<void>(`/v1/reports/${id}/enlace`);
  }

  /** Ticket 1342: rentabilidad. Solo roles que ven costos y márgenes (si no, 403). */
  getRentabilidad(desde: string, hasta: string, agrupar: AgruparPor, orden: string, filtro?: string): Observable<RentabilidadRespuesta> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta).set('agrupar', agrupar).set('orden', orden).set('limite', '50');
    if (filtro) params = params.set('filtro', filtro);
    return this.getSinLoader<RentabilidadRespuesta>(`/v1/reports/rentabilidad?${params.toString()}`);
  }

  /** Ticket 1343: tablero gerencial del período (cifras del motor, variación y meta del mes). */
  getTablero(desde: string, hasta: string, canal?: string, conRentabilidad = false): Observable<TableroRespuesta> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta);
    if (canal) params = params.set('canal', canal);
    if (conRentabilidad) params = params.set('incluir', 'rentabilidad');
    return this.getSinLoader<TableroRespuesta>(`/v1/reports/tablero?${params.toString()}`);
  }

  /** Ticket 1343: metas de un mes (quien ve solo lo suyo recibe solo su meta). */
  getMetas(mes: string): Observable<{ mes: string; meta: MetaMes | null }> {
    return this.getSinLoader<{ mes: string; meta: MetaMes | null }>(`/v1/reports/metas?mes=${encodeURIComponent(mes)}`);
  }

  /** Ticket 1343: guarda las metas de un mes (solo administración). */
  putMetas(mes: string, meta: MetaMes): Observable<{ mes: string; meta: MetaMes }> {
    return this.put<{ mes: string; meta: MetaMes }>('/v1/reports/metas', { mes, ...meta });
  }

  /** Ronda 2 de 1343: carga de metas por Excel. Sin `confirmar` solo revisa (vista previa con error por fila). */
  importarMetas(filas: FilaMetaExcel[], confirmar = false, omitirErrores = false): Observable<ImportacionMetas> {
    return this.postSinLoader<ImportacionMetas>('/v1/reports/metas/importar', { filas, confirmar, omitirErrores });
  }

  /** Ronda 2 de 1343/1346: clientes nuevos, recurrentes y perdidos del período. */
  getClientes(desde: string, hasta: string): Observable<ClientesRespuesta> {
    return this.getSinLoader<ClientesRespuesta>(`/v1/reports/clientes?desde=${desde}&hasta=${hasta}`);
  }

  /** Ronda 2 de 1344: productos con existencias y sin ventas en los últimos N días. */
  getProductosSinVentas(dias: number): Observable<ProductosSinVentasRespuesta> {
    return this.getSinLoader<ProductosSinVentasRespuesta>(`/v1/reports/productos-sin-ventas?dias=${dias}`);
  }

  /** Ronda 2 de 1343: preferencia personal «abrir el tablero al entrar». */
  getPreferencias(): Observable<{ abrirTablero: boolean }> {
    return this.getSinLoader<{ abrirTablero: boolean }>('/v1/reports/preferencias');
  }

  putPreferencias(abrirTablero: boolean): Observable<{ abrirTablero: boolean }> {
    return this.put<{ abrirTablero: boolean }>('/v1/reports/preferencias', { abrirTablero });
  }

  getPublicReport(id: string): Observable<SavedReport> {
    return this.get<SavedReport>(`/v1/reports/public/${id}`);
  }

  runPublicQuery(id: string): Observable<ReportResult> {
    return this.post<ReportResult>(`/v1/reports/public/${id}/query`, {});
  }
}
