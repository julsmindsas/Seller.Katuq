import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { HttpErrorResponse } from '@angular/common/http';

import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { CuadreRespuesta } from '../model/report-spec.interfaces';
import { CAUSAS_DEL_CUADRE, esMesValido, mesAnterior } from '../model/regla-version';

/**
 * «Cuadre con facturación» (ticket 1346, D-551 5.4): la venta del mes en Katuq contra lo facturado, con la
 * diferencia repartida por causa. Solo lectura. Solo existe con `reportsOfficialMetrics` y no para quien ve
 * solo sus ventas (el backend responde 403). Compara contra la facturación electrónica de Katuq (DIAN) y
 * World Office; SIIGO no guarda facturas aparte, por eso no es una fuente.
 */
@Component({
  selector: 'app-cuadre',
  templateUrl: './cuadre.component.html',
  styleUrls: ['./cuadre.component.scss'],
})
export class CuadreComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private readonly dinero = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  readonly causasOrden = CAUSAS_DEL_CUADRE;

  disponible = false;
  mes = mesAnterior();
  cargando = false;
  respuesta: CuadreRespuesta | null = null;
  error: string | null = null;

  constructor(
    private readonly reports: ReportsService,
    private readonly features: CompanyFeaturesService,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.disponible = this.features.isEnabled('reportsOfficialMetrics');
    if (this.disponible) this.ver();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  volver(): void {
    this.router.navigate(['/dashboards']);
  }

  pesos(n: number | undefined | null): string {
    return this.dinero.format(Number(n) || 0);
  }

  ver(): void {
    if (!esMesValido(this.mes)) {
      this.error = 'Elige un mes.'; // i18n-ignorar: texto nuevo, sin traducir
      return;
    }
    this.cargando = true;
    this.error = null;
    this.respuesta = null;
    this.reports
      .getCuadre(this.mes)
      .pipe(takeUntil(this.destroy$), finalize(() => (this.cargando = false)))
      .subscribe({
        next: (r) => (this.respuesta = r),
        error: (e: HttpErrorResponse) => {
          const codigo = e?.error?.code;
          if (codigo === 'SOLO_PROPIAS') this.error = 'Este cuadre compara toda la empresa y no está disponible cuando ves solo tus propias ventas.'; // i18n-ignorar: texto nuevo, sin traducir
          else if (e?.status === 408 || codigo === 'CONSULTA_MUY_GRANDE') this.error = 'El mes es muy grande y se detuvo a tiempo. Prueba con otro mes o vuelve a intentarlo.'; // i18n-ignorar: texto nuevo, sin traducir
          else this.error = 'No se pudo calcular el cuadre. Vuelve a intentarlo en un momento.'; // i18n-ignorar: texto nuevo, sin traducir
        },
      });
  }

  /** Las causas de una fuente que tienen algo, en el orden de lectura. */
  causasDe(f: CuadreRespuesta['fuentes'][number]): Array<{ titulo: string; ayuda: string; causa: any }> {
    const causas = f.cuadre?.causas || {};
    return this.causasOrden
      .filter((c) => causas[c.id] && (causas[c.id].total !== 0 || causas[c.id].cantidad > 0 || causas[c.id].nota))
      .map((c) => ({ titulo: c.titulo, ayuda: c.ayuda, causa: causas[c.id] }));
  }

  /** Una línea legible de un documento de una causa: solo número, fecha y valor (el servidor no manda más). */
  linea(d: Record<string, unknown>): string {
    const partes: string[] = [];
    const num = d['pedido'] ?? d['factura'];
    if (num) partes.push(`${d['factura'] ? 'Factura' : 'Pedido'} ${num}`); // i18n-ignorar: texto nuevo, sin traducir
    if (d['fecha']) partes.push(String(d['fecha']));
    const valor = d['valor'] ?? d['diferencia'];
    if (typeof valor === 'number') partes.push(this.pesos(valor));
    if (d['motivo']) partes.push(String(d['motivo']));
    if (d['nota']) partes.push(String(d['nota']));
    return partes.join(' · ');
  }
}
