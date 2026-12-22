import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { of, Subject } from 'rxjs';
import { switchMap, takeUntil } from 'rxjs/operators';
import { PlataformaContextoService } from '../../servicios/plataforma-contexto.service';
import { PlataformaService } from '../../servicios/plataforma.service';
import { EstadoCarga, FuncionComercio, FuncionesComercio, SobrePlataforma } from '../../plataforma.tipos';
import { conEstado, estadoInicial } from '../../logica/carga';
import { TEXTOS } from '../../plataforma.textos';

/**
 * Funciones que se prenden o apagan con un clic para un comercio. Solo la ve el operador (el servidor vuelve a
 * comprobarlo y deja el registro). La lista la decide el servidor; aquí solo están los nombres.
 */
@Component({
  selector: 'app-ficha-funciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .fu-fila { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    .fu-fila + .fu-fila { margin-top: 16px; }
    .fu-fila strong, .fu-fila p { display: block; margin: 0; }
    .fu-boton { flex: none; width: 48px; height: 28px; padding: 3px; border: 0; border-radius: 20px; background: var(--ds-line-strong); }
    .fu-boton[aria-checked=true] { background: var(--ds-accent); }
    .fu-boton:disabled { opacity: .6; cursor: progress; }
    .fu-bola { display: block; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: transform .15s ease; }
    .fu-boton[aria-checked=true] .fu-bola { transform: translateX(20px); }
  `],
  template: `
    <section class="cfg-card" *ngIf="operador" [attr.aria-label]="t.titulo" [attr.aria-busy]="estado.cargando">
      <h2 class="cfg-card__titulo">{{ t.titulo }}</h2>
      <div class="pl-esqueleto" *ngIf="estado.cargando" role="status" [attr.aria-label]="textos.cargando"></div>
      <div class="pl-error" *ngIf="!estado.cargando && estado.error">
        <p class="cfg-aviso cfg-aviso--error">{{ estado.error }}</p>
        <button type="button" class="cfg-btn cfg-btn--sec" (click)="cargar$.next()">{{ textos.reintentar }}</button>
      </div>
      <div class="fu-fila" *ngFor="let f of estado.datos?.datos?.funciones || []">
        <div>
          <strong>{{ t.nombres[f.clave]?.nombre || f.clave }}</strong>
          <p class="pl-muted">{{ t.nombres[f.clave]?.ayuda }}</p>
        </div>
        <button type="button" class="fu-boton" role="switch" [attr.aria-checked]="f.activa" [attr.aria-label]="t.nombres[f.clave]?.nombre || f.clave"
          [disabled]="guardando" (click)="cambiar(f)"><span class="fu-bola"></span></button>
      </div>
      <p class="cfg-aviso cfg-aviso--ok" *ngIf="mensaje" role="status">{{ mensaje }}</p>
      <p class="cfg-aviso cfg-aviso--error" *ngIf="error" role="alert">{{ error }}</p>
    </section>
  `,
})
export class FichaFuncionesComponent implements OnChanges, OnDestroy {
  @Input() docId = '';
  readonly textos = TEXTOS;
  readonly t = TEXTOS.funciones;
  operador = false;
  estado: EstadoCarga<SobrePlataforma<FuncionesComercio>> = estadoInicial();
  guardando = false;
  mensaje = '';
  error = '';
  readonly cargar$ = new Subject<void>();
  private fin$ = new Subject<void>();

  constructor(private servicio: PlataformaService, ctx: PlataformaContextoService, private cd: ChangeDetectorRef) {
    this.cargar$.pipe(
      switchMap(() => ctx.esOperador()),
      switchMap((si) => { this.operador = si; return si ? conEstado(this.servicio.funciones(this.docId)) : of(estadoInicial<SobrePlataforma<FuncionesComercio>>(false)); }),
      takeUntil(this.fin$),
    ).subscribe((e) => { this.estado = e; this.cd.markForCheck(); });
  }

  ngOnChanges(): void {
    this.mensaje = this.error = '';
    this.cargar$.next();
  }

  ngOnDestroy(): void {
    this.fin$.next();
    this.fin$.complete();
  }

  cambiar(f: FuncionComercio): void {
    if (this.guardando) return;
    const docId = this.docId;
    this.guardando = true;
    this.mensaje = this.error = '';
    this.servicio.cambiarFuncion(docId, f.clave, !f.activa).pipe(takeUntil(this.fin$)).subscribe({
      next: (r) => {
        this.guardando = false;
        if (docId === this.docId) {
          this.estado = { ...this.estado, datos: r };
          this.mensaje = f.activa ? this.t.apagada : this.t.prendida;
        }
        this.cd.markForCheck();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e?.error?.code === 'FICHA_DUPLICADA' ? this.t.duplicada : this.t.error;
        this.cd.markForCheck();
      },
    });
  }
}
