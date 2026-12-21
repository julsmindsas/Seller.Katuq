import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ComisionVendedor, EmbudoCatalogo, SitiosService } from "../sitios.service";

/**
 * KCAT-E4.1 / E4.6 (ticket 1393): cómo le va a un catálogo (web o por link): embudo de visitas a pedidos, productos más
 * vistos y, por vendedor, ventas y comisión. Solo lee. El porcentaje de comisión no se guarda: se escribe para calcular.
 */
@Component({
  selector: "app-catalogo-embudo",
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./catalogo-embudo.component.html",
  styleUrls: ["./catalogo-embudo.component.scss"],
})
export class CatalogoEmbudoComponent implements OnChanges {
  @Input() catalogoId = "";

  dias = 30;
  vendedor = "";
  porcentaje: number | null = null;
  cargando = false;
  error = "";
  embudo: EmbudoCatalogo | null = null;
  comisiones: ComisionVendedor[] = [];

  constructor(private service: SitiosService, private cd: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.vendedor = "";
    this.cargar();
  }

  cargar(): void {
    if (!this.catalogoId) return;
    this.cargando = true;
    this.error = "";
    this.service.embudo(this.catalogoId, this.dias, this.vendedor).subscribe({
      next: (r) => {
        this.embudo = r.data;
        this.cargando = false;
        this.cd.markForCheck();
      },
      error: () => {
        this.error = "No pudimos calcular las cifras. Intenta de nuevo en un momento.";
        this.cargando = false;
        this.cd.markForCheck();
      },
    });
    this.cargarComisiones();
  }

  cargarComisiones(): void {
    if (!this.catalogoId) return;
    const pct = this.porcentaje === null || this.porcentaje === undefined || (this.porcentaje as any) === "" ? undefined : Number(this.porcentaje);
    this.service.comisiones(this.catalogoId, this.dias, pct).subscribe({
      next: (r) => {
        this.comisiones = r.data.vendedores || [];
        this.cd.markForCheck();
      },
      error: () => {
        this.comisiones = [];
        this.cd.markForCheck();
      },
    });
  }

  /** Ancho de la barra de un paso respecto al primero (mínimo visible si hay algo). */
  ancho(total: number): number {
    const base = this.embudo?.pasos[0]?.total || 0;
    return base ? Math.max(total ? 4 : 0, Math.round((total / base) * 100)) : 0;
  }

  get hayComision(): boolean {
    return this.comisiones.some((c) => c.comision !== undefined);
  }

  trackPorClave = (_: number, x: { paso?: string; productoId?: string; vendedor?: string }): string => x.paso || x.productoId || x.vendedor || "";
}
