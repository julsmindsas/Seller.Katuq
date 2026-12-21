import { Component, EventEmitter, Input, OnDestroy, Output } from "@angular/core";
import { Subject, debounceTime, distinctUntilChanged, switchMap, takeUntil, of, catchError } from "rxjs";
import { CatalogosLinkService } from "../catalogos-link.service";
import { ClienteCrm } from "../catalogo-link.modelos";

/**
 * Buscador de clientes del CRM (tickets 1390 y 1395): escribe nombre, documento, celular o correo y elige uno.
 * Solo lee (`/v1/clients/list`). Quien lo usa decide si guarda uno (destinatario del link) o varios (envío masivo).
 */
@Component({
  selector: "app-selector-cliente",
  template: `
    <div class="sc">
      <input class="sc__entrada" type="search" [placeholder]="placeholder" [(ngModel)]="termino" (ngModelChange)="teclas.next($event)" autocomplete="off" />
      <p class="sc__nota" *ngIf="buscando">Buscando…</p>
      <p class="sc__nota" *ngIf="!buscando && buscado && !resultados.length">No encontramos clientes con ese dato.</p>
      <ul class="sc__lista" *ngIf="resultados.length">
        <li *ngFor="let c of resultados">
          <button type="button" class="sc__fila" (click)="elegir(c)" [disabled]="excluir.includes(c.cd)">
            <span class="sc__nombre">{{ c.nombre }}</span>
            <span class="sc__dato">{{ c.celular || c.correo || c.documento || "Sin contacto" }}</span>
          </button>
        </li>
      </ul>
    </div>`,
  styles: [`
    .sc { display: flex; flex-direction: column; gap: 6px; }
    .sc__entrada { width: 100%; min-height: 40px; padding: 8px 12px; border: 1px solid #E4DEFA; border-radius: 11px; background: #fff; color: #211F3A; font-size: 14px; letter-spacing: normal; }
    .sc__entrada:focus-visible { outline: 3px solid #7C5CFF; }
    .sc__nota { margin: 0; color: #6B6890; font-size: 12px; letter-spacing: normal; }
    .sc__lista { list-style: none; margin: 0; padding: 0; border: 1px solid #E4DEFA; border-radius: 11px; background: #fff; max-height: 240px; overflow: auto; }
    .sc__fila { display: flex; justify-content: space-between; gap: 10px; width: 100%; padding: 10px 12px; border: 0; background: transparent; text-align: left; cursor: pointer; }
    .sc__fila:hover:not(:disabled) { background: #F4F0FF; }
    .sc__fila:disabled { opacity: .5; cursor: default; }
    .sc__fila:focus-visible { outline: 3px solid #7C5CFF; }
    .sc__nombre { color: #211F3A; font-size: 14px; font-weight: 600; letter-spacing: normal; }
    .sc__dato { color: #6B6890; font-size: 12px; letter-spacing: normal; }
  `],
})
export class SelectorClienteComponent implements OnDestroy {
  @Input() placeholder = "Buscar cliente por nombre, documento o celular";
  /** Clientes ya elegidos (aparecen apagados en la lista). */
  @Input() excluir: string[] = [];
  @Input() limpiarAlElegir = true;
  @Output() elegido = new EventEmitter<ClienteCrm>();

  termino = "";
  resultados: ClienteCrm[] = [];
  buscando = false;
  buscado = false;
  readonly teclas = new Subject<string>();
  private destruir = new Subject<void>();

  constructor(private service: CatalogosLinkService) {
    this.teclas.pipe(
      debounceTime(350), distinctUntilChanged(), takeUntil(this.destruir),
      switchMap((q) => {
        const t = String(q || "").trim();
        if (t.length < 2) { this.resultados = []; this.buscado = false; this.buscando = false; return of(null); }
        this.buscando = true;
        return this.service.buscarClientes(t).pipe(catchError(() => of([] as ClienteCrm[])));
      }),
    ).subscribe((r) => { if (r === null) return; this.buscando = false; this.buscado = true; this.resultados = r; });
  }

  elegir(c: ClienteCrm): void {
    this.elegido.emit(c);
    if (this.limpiarAlElegir) { this.termino = ""; this.resultados = []; this.buscado = false; }
  }

  ngOnDestroy(): void { this.destruir.next(); this.destruir.complete(); }
}
