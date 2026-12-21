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
  getPorRevisar(desde: string, hasta: string, base: 'entrega' | 'creacion' = 'entrega'): Observable<PorRevisarRespuesta> {
    const params = new HttpParams().set('desde', desde).set('hasta', hasta).set('base', base);
    return this.getSinLoader<PorRevisarRespuesta>(`/v1/reports/por-revisar?${params.toString()}`);
  }

  /** «Cuadre con facturación» de un mes (AAAA-MM). Solo con cifras oficiales; sin el cargador de pantalla completa. */
  getCuadre(mes: string): Observable<CuadreRespuesta> {
    const params = new HttpParams().set('mes', mes);
    return this.getSinLoader<CuadreRespuesta>(`/v1/reports/cuadre?${params.toString()}`);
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

  remove(id: string): Observable<void> {
    return this.delete<void>(`/v1/reports/${id}`);
  }

  getPublicReport(id: string): Observable<SavedReport> {
    return this.get<SavedReport>(`/v1/reports/public/${id}`);
  }

  runPublicQuery(id: string): Observable<ReportResult> {
    return this.post<ReportResult>(`/v1/reports/public/${id}/query`, {});
  }
}
