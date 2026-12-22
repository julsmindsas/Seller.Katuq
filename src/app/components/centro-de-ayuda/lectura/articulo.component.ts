import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { CentroAyudaService } from '../centro-ayuda.service';
import { ArticuloAyuda, BloqueTexto } from '../centro-ayuda.models';
import {
  EntradaIndice, NOMBRE_MODULO, NOMBRE_TIPO, aBloques, fechaCorta, idSeccion, indiceDeBloques, mensajeError, relacionadosDe,
} from '../centro-ayuda-comun';

/** Un artículo publicado, de Katuq o de la propia empresa. El texto se pinta con interpolación, nunca como HTML. */
@Component({
  selector: 'app-centro-ayuda-articulo',
  standalone: true,
  imports: [TranslateModule, CommonModule, RouterModule],
  templateUrl: './articulo.component.html',
  styleUrls: ['./articulo.component.scss'],
})
export class ArticuloComponent implements OnInit, OnDestroy {
  readonly NOMBRE_MODULO = NOMBRE_MODULO;
  readonly NOMBRE_TIPO = NOMBRE_TIPO;
  readonly idSeccion = idSeccion;

  articulo: ArticuloAyuda | null = null;
  bloques: BloqueTexto[] = [];
  cargando = true;
  error: string | null = null;
  noEncontrado = false;

  // Ticket 1440: índice, relacionados y «¿Te sirvió?». La respuesta no se guarda: solo decide qué se muestra.
  indice: EntradaIndice[] = [];
  relacionados: ArticuloAyuda[] = [];
  respuesta: 'si' | 'no' | null = null;

  private readonly destroy$ = new Subject<void>();
  /** El artículo cuyos relacionados se piden; `null` cancela la petición anterior al cambiar de artículo. */
  private readonly relacionados$ = new Subject<ArticuloAyuda | null>();

  constructor(
    private readonly ruta: ActivatedRoute,
    private readonly ayuda: CentroAyudaService,
    private readonly translate: TranslateService,
  ) {}

  ngOnInit(): void {
    // Relacionados: mismo módulo, de fondo (sin carga global ni aviso). Si falla o no hay, el apartado no sale.
    this.relacionados$.pipe(
      switchMap((a) => !a?.module
        ? of([] as ArticuloAyuda[])
        : this.ayuda.articulosDeFondo({ module: a.module, limit: 6 }).pipe(
          map((r) => relacionadosDe(r?.data, a.id, 3)),
          catchError(() => of([] as ArticuloAyuda[])),
        )),
      takeUntil(this.destroy$),
    ).subscribe((lista) => (this.relacionados = lista));

    this.ruta.paramMap.pipe(
      tap(() => {
        this.cargando = true; this.error = null; this.noEncontrado = false; this.articulo = null;
        this.indice = []; this.relacionados = []; this.respuesta = null;
        this.relacionados$.next(null);
      }),
      switchMap((p) => this.ayuda.articulo(p.get('id') || '')),
      takeUntil(this.destroy$),
    ).subscribe({
      next: (r) => {
        this.articulo = r.data;
        this.bloques = aBloques(r.data.content);
        this.indice = indiceDeBloques(this.bloques);
        this.cargando = false;
        this.relacionados$.next(r.data);
        // Cuenta la vista (de fondo; si falla no se nota).
        this.ayuda.registrarVista(r.data.id).pipe(catchError(() => of(null)), takeUntil(this.destroy$)).subscribe();
      },
      error: (e) => {
        this.cargando = false;
        if (e?.status === 404) this.noEncontrado = true;
        else this.error = mensajeError(e, this.translate.instant('centroAyuda.errorCargar'));
      },
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  fecha(iso: string | null): string { return fechaCorta(iso); }

  /** Baja a la sección sin cambiar la URL y le pasa el foco (el h2 lleva tabindex="-1"). */
  irASeccion(bloque: number): void {
    const destino = document.getElementById(idSeccion(bloque));
    if (!destino) return;
    destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
    destino.focus({ preventScroll: true });
  }

  /** Guarda el voto (anónimo, de fondo) y cambia lo que se muestra. Un solo voto por visita al artículo. */
  responder(valor: 'si' | 'no'): void {
    const primera = this.respuesta === null;
    this.respuesta = valor;
    if (!primera || !this.articulo) return;
    this.ayuda.votar(this.articulo.id, valor === 'si').pipe(catchError(() => of(null)), takeUntil(this.destroy$)).subscribe();
  }

  porId(_: number, a: ArticuloAyuda): string { return a.id; }
}
