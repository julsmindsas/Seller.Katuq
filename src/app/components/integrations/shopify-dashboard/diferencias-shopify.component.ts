import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import * as XLSX from 'xlsx';
import { IntegrationsService } from '../integrations.service';

interface Diferencia { cd: string; referencia: string; titulo: string; proveedor: string; tipo: string; katuq: any; tienda: any; }

/** Diferencias entre Katuq y la tienda de Shopify: resumen, lista, Excel y corrección (ticket 1769). */
@Component({
  selector: 'app-diferencias-shopify',
  templateUrl: './diferencias-shopify.component.html',
  styleUrls: ['./diferencias-shopify.component.scss']
})
export class DiferenciasShopifyComponent implements OnInit, OnDestroy {
  /** Lo que Katuq puede volver a enviar solo; lo demás lo decide el comercio. */
  readonly corregibles = ['cantidad', 'no_publicado', 'visible_de_mas'];
  readonly porTanda = 25;
  datos: any = null;
  cargando = true;
  revisando = false;
  corrigiendo = false;
  avance = 0;
  tipo = '';
  proveedor = '';
  texto = '';
  limite = 0;
  lista: Diferencia[] = [];
  tipos: { tipo: string; cantidad: number }[] = [];
  private destroy$ = new Subject<void>();

  constructor(private api: IntegrationsService, private mensajes: MessageService, private t: TranslateService) {}

  ngOnInit(): void {
    this.api.getDiferenciasShopify().pipe(takeUntil(this.destroy$), finalize(() => (this.cargando = false)))
      .subscribe({ next: (r) => this.poner(r?.data), error: (e) => this.error(e) });
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  private poner(d: any): void {
    this.datos = d || null;
    this.limite = d?.limite ?? 0;
    const porTipo: Record<string, number> = d?.porTipo || {};
    this.tipos = Object.keys(porTipo).map((tipo) => ({ tipo, cantidad: porTipo[tipo] })).sort((a, b) => b.cantidad - a.cantidad);
    if (!porTipo[this.tipo]) this.tipo = '';
    this.filtrar();
  }

  elegirTipo(tipo: string): void { this.tipo = this.tipo === tipo ? '' : tipo; this.filtrar(); }
  elegirProveedor(p: string): void { this.proveedor = this.proveedor === p ? '' : p; this.filtrar(); }

  filtrar(): void {
    const q = this.texto.trim().toLowerCase();
    this.lista = ((this.datos?.diferencias || []) as Diferencia[]).filter((x) => (!this.tipo || x.tipo === this.tipo)
      && (!this.proveedor || x.proveedor === this.proveedor)
      && (!q || `${x.referencia} ${x.titulo}`.toLowerCase().includes(q)));
  }

  /** Productos de la lista filtrada que Katuq puede corregir. */
  get porCorregir(): string[] {
    return [...new Set(this.lista.filter((x) => this.corregibles.includes(x.tipo)).map((x) => x.cd))];
  }

  revisar(): void {
    this.revisando = true;
    this.api.revisarDiferenciasShopify().pipe(takeUntil(this.destroy$), finalize(() => (this.revisando = false)))
      .subscribe({ next: (r) => this.poner(r?.data), error: (e) => this.error(e) });
  }

  /** Envía por tandas para que ninguna petición se demore de más. */
  corregir(productos: string[]): void {
    if (!productos.length || this.corrigiendo) return;
    this.corrigiendo = true;
    this.avance = 0;
    let bien = 0;
    const hechos = new Set<string>();
    const terminar = () => {
      this.corrigiendo = false;
      this.datos.diferencias = this.datos.diferencias.filter((x: Diferencia) => !(hechos.has(x.cd) && this.corregibles.includes(x.tipo)));
      this.filtrar();
      const faltan = this.avance - bien;
      this.mensajes.add({ severity: faltan ? 'warn' : 'success', summary: this.t.instant('integrations.diferencias.corregir'),
        detail: this.t.instant(faltan ? 'integrations.diferencias.corregidosConFallas' : 'integrations.diferencias.corregidos', { bien, faltan }) });
    };
    const tanda = (i: number) => {
      const lote = productos.slice(i, i + this.porTanda);
      if (!lote.length) { terminar(); return; }
      this.api.corregirDiferenciasShopify(lote).pipe(takeUntil(this.destroy$)).subscribe({
        next: (r) => {
          bien += r?.data?.corregidos || 0;
          (r?.data?.resultados || []).filter((x: any) => x.ok).forEach((x: any) => hechos.add(x.cd));
          this.avance += lote.length;
          tanda(i + this.porTanda);
        },
        error: (e) => { this.error(e); terminar(); }
      });
    };
    tanda(0);
  }

  guardarLimite(): void {
    this.api.guardarLimiteDiferenciasShopify(Number(this.limite)).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => this.mensajes.add({ severity: 'success', summary: this.t.instant('integrations.diferencias.avisoGuardado') }),
      error: (e) => this.error(e)
    });
  }

  excel(): void {
    const c = (k: string) => this.t.instant('integrations.diferencias.' + k);
    const hoja = XLSX.utils.json_to_sheet(this.lista.map((x) => ({
      [c('referencia')]: x.referencia, [c('producto')]: x.titulo, [c('proveedor')]: c('proveedores.' + x.proveedor),
      [c('diferencia')]: c('tipos.' + x.tipo), [c('enKatuq')]: x.katuq ?? '', [c('enTienda')]: x.tienda ?? ''
    })));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Shopify');
    XLSX.writeFile(libro, `diferencias-shopify-${String(this.datos?.fecha || '').slice(0, 10)}.xlsx`);
  }

  private error(e: any): void {
    this.mensajes.add({ severity: 'error', summary: this.t.instant('comun.error'), detail: e?.error?.message || this.t.instant('integrations.diferencias.noSePudo') });
  }
}
