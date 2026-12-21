import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ReportsService } from '../../../shared/services/dashboard/reports.service';
import { textoDeAtraso } from '../model/regla-version';

/**
 * Aviso de sincronización atrasada (ticket 1346, D-551 6.5): solo aparece si el servidor dice que alguna fuente
 * contable de la empresa está atrasada. Sin atraso, o si la consulta falla, no se pinta nada.
 */
@Component({
  selector: 'app-aviso-frescura',
  template: `
    <div *ngFor="let t of avisos" class="aviso-frescura" role="status">
      <i class="fa fa-exclamation-triangle" aria-hidden="true"></i> <span>{{ t }}</span>
    </div>
  `,
  styles: [
    `
      .aviso-frescura { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 10px; padding: 8px 12px; border-radius: 11px; background: #fff4e0; color: #8a5300; font-size: 13px; letter-spacing: normal; }
      .aviso-frescura i { color: inherit; margin-top: 2px; }
      .aviso-frescura span { color: inherit; font-size: 13px; }
    `,
  ],
})
export class AvisoFrescuraComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  avisos: string[] = [];

  constructor(private readonly reports: ReportsService) {}

  ngOnInit(): void {
    this.reports
      .getFrescura()
      .pipe(takeUntil(this.destroy$))
      .subscribe((f) => {
        this.avisos = (f?.fuentes || []).map((x) => textoDeAtraso(x)).filter((t): t is string => !!t);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
