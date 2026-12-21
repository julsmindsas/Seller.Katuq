import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Enablement, DianExtraService } from '../dian-extra.service';

/**
 * FE-17 (ticket 1268): asistente de habilitación y consumo del mes. Solo muestra el paso que sigue y lleva a la pantalla que
 * lo resuelve (certificado, resolución, set de pruebas, producción); no hace cambios por su cuenta.
 */
@Component({
  selector: 'app-enablement',
  templateUrl: './enablement.component.html',
  styleUrls: ['./enablement.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnablementComponent implements OnInit {
  data: Enablement | null = null;
  loading = true;
  failed = false;
  constructor(private service: DianExtraService, private cdr: ChangeDetectorRef, private router: Router) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.loading = true; this.failed = false;
    this.service.enablement().subscribe({
      next: (d) => { this.data = d; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.loading = false; this.failed = true; this.cdr.markForCheck(); },
    });
  }
  get tipos(): string[] { return this.data ? Object.keys(this.data.usage.byType) : []; }
  configurar(): void { this.router.navigate(['/integrations/configure'], { queryParams: { provider: 'dian' } }); }
}
