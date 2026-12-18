import { Component, EventEmitter, Input, Output } from '@angular/core';
import { OpttiaChatService } from '../../../../shared/services/opttia-chat.service';
import { ExplicacionIA, InventoryInsights, PasoPlan, PlanInventario } from '../insights.modelos';

/**
 * Plan de inventario de la semana (D-850) para Existencias: pocas cosas por hacer, en
 * orden, cada una con sus productos, la plata que mueve y el botón para hacerla. Las
 * cifras las calcula el servidor; Opttia ordena y redacta. Si el servidor no manda plan
 * (versión anterior), se muestran los cuatro números de antes.
 */
@Component({
  selector: 'app-insights-resumen',
  templateUrl: './insights-resumen.component.html',
  styleUrls: ['../insights.shared.scss', './insights-resumen.component.scss']
})
export class InsightsResumenComponent {
  @Input() insights!: InventoryInsights;
  @Input() ia: ExplicacionIA | null = null;
  @Input() aviso: string | null = null;
  @Input() plan: PlanInventario | null = null;
  @Output() cerrar = new EventEmitter<void>();
  /** Pide a la pantalla que deje en la tabla solo ese producto (referencia o nombre). */
  @Output() verProducto = new EventEmitter<string>();

  /** Pasos con la lista de productos desplegada. */
  abiertos = new Set<string>();

  private readonly acciones: Record<PasoPlan['tipo'], { etiqueta: string; icono: string; ruta: string | null; boton: string | null; clase: string }> = {
    comprar: { etiqueta: 'Comprar', icono: 'pi-shopping-cart', ruta: '/compras/reposicion', boton: 'Armar el pedido', clase: 'is-danger' },
    trasladar: { etiqueta: 'Mover', icono: 'pi-arrows-h', ruta: '/inventario/traslados', boton: 'Hacer el traslado', clase: 'is-accent' },
    vigilar: { etiqueta: 'Se acelera', icono: 'pi-chart-line', ruta: '/compras/reposicion', boton: 'Ver qué comprar', clase: 'is-success' },
    promocionar: { etiqueta: 'Plata quieta', icono: 'pi-tag', ruta: null, boton: null, clase: 'is-warning' },
    revisar: { etiqueta: 'Se frenó', icono: 'pi-search', ruta: null, boton: null, clase: 'is-slate' },
    corregir: { etiqueta: 'Corregir', icono: 'pi-wrench', ruta: '/inventario/conteos', boton: 'Hacer un conteo', clase: 'is-slate' },
  };

  constructor(private readonly opttia: OpttiaChatService) {}

  accion(paso: PasoPlan) {
    return this.acciones[paso.tipo] || this.acciones.revisar;
  }

  get hayPlan(): boolean {
    return !!this.plan?.pasos?.length;
  }

  get redactoOpttia(): boolean {
    return !!this.plan?.pasos?.some((p) => p.deOpttia);
  }

  alternar(id: string): void {
    if (this.abiertos.has(id)) this.abiertos.delete(id);
    else this.abiertos.add(id);
  }

  /** Abre el chat de Opttia con la pregunta escrita; la persona la envía. */
  preguntar(paso: PasoPlan): void {
    const nombres = paso.productos.slice(0, 3).map((p) => p.nombre).join(', ');
    this.opttia.askFromScreen(`Sobre mi inventario: «${paso.titulo}»${nombres ? ` (${nombres})` : ''}. ¿Cómo lo hago paso a paso?`);
  }

  dinero(valor: number | null | undefined): string {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(valor || 0);
  }

  frase(id: string, base: string): string {
    return this.ia?.comprar?.[id] || base;
  }

  bodega(id: string): string {
    return this.insights.bodegas[id] || id;
  }
}
