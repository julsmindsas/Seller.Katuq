import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import { forkJoin, Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
import Swal from 'sweetalert2';

import { TreasuryService } from '../../../../shared/services/treasury/treasury.service';
import { AlertGroup } from '../../../../shared/services/treasury/treasury.models';

import { TranslateService } from '@ngx-translate/core';
/** Chips de pedidos afectados que se muestran antes de colapsar en "+N más". */
const MAX_PEDIDOS_VISIBLES = 12;
/** El servidor resuelve hasta 500 alertas por llamada. */
const LOTE_RESOLVER = 500;

/**
 * Spec 013 — Tesorería MVP. Tab "Alertas" (T-19, CA-11/12).
 * Lista alertas de duplicado (referencia / archivo). "Ir a revisar" lleva a la
 * cola de revisión; "Resolver" marca la alerta como gestionada.
 */
@Component({
  selector: 'app-alertas-tesoreria',
  templateUrl: './alertas-tesoreria.component.html',
  styleUrls: ['./alertas-tesoreria.component.scss'],
})
export class AlertasTesoreriaComponent implements OnChanges, OnDestroy {
  @Input() active = false;

  /** Refrescar KPIs del padre tras resolver una alerta. */
  @Output() changed = new EventEmitter<void>();
  /** Saltar a la pestaña "Por revisar". */
  @Output() goToReview = new EventEmitter<void>();

  /** Alertas agrupadas por referencia (ticket 1451). */
  grupos: AlertGroup[] = [];
  /** Conteo REAL de alertas del filtro: el mismo número de la tarjeta (ticket 1450). */
  totalAlertas = 0;
  totalGrupos = 0;
  /** El servidor leyó solo una parte de las alertas (tope de seguridad): el agrupado puede estar incompleto. */
  truncado = false;
  page = 1;
  readonly pageSize = 15;
  loading = false;
  soloActivas = true;
  resolviendo: string | null = null;

  /** Ticket 1738: desde qué diferencia de valor se avisa una corrección de Tesorería. */
  verTope = false;
  tope: number | null = null;
  guardandoTope = false;

  private loadedOnce = false;
  private destroy$ = new Subject<void>();

  constructor(
    private treasury: TreasuryService,
    private toastr: ToastrService,
    private translate: TranslateService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['active'] && this.active && !this.loadedOnce) {
      this.loadedOnce = true;
      this.load();
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Ticket 1738: el tope lo cambia un Administrador; esto solo decide si se muestra (el servidor vuelve a exigir el rol). */
  get puedeCambiarTope(): boolean {
    try {
      return /(^|[^a-z])administrador(es)?([^a-z]|$)/i.test(JSON.parse(localStorage.getItem('user') || '{}')?.rol || '');
    } catch {
      return false;
    }
  }

  abrirTope(): void {
    this.verTope = !this.verTope;
    if (!this.verTope) return;
    this.treasury.getCorreccionPagoConfig().pipe(takeUntil(this.destroy$)).subscribe({
      next: (c) => (this.tope = c?.alertaDesde ?? null),
      error: () => this.toastr.error(this.translate.instant('tesoreria.corregirPago.topeNoCargo')),
    });
  }

  guardarTope(): void {
    const n = this.tope === null || (this.tope as unknown) === '' ? null : Number(this.tope);
    if (this.guardandoTope || (n !== null && !(n >= 0))) return;
    this.guardandoTope = true;
    this.treasury.saveCorreccionPagoConfig(n).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.guardandoTope = false;
        this.verTope = false;
        this.toastr.success(this.translate.instant('tesoreria.corregirPago.topeGuardado'));
      },
      error: (err) => {
        this.guardandoTope = false;
        this.toastr.error(err?.error?.message || this.translate.instant('tesoreria.corregirPago.noSePudo'));
      },
    });
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.totalGrupos / this.pageSize));
  }

  load(): void {
    this.loading = true;
    this.treasury
      .getAlertGroups(this.soloActivas ? false : undefined, this.page, this.pageSize)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          const grupos = res?.grupos || [];
          const totalGrupos = res?.pagination?.totalItems || 0;
          // Al resolver el único grupo de la última página, esa página queda vacía: se vuelve a la
          // última que sí tiene grupos (o a la 1 si ya no queda ninguno) en vez de dejar sin paginador.
          if (grupos.length === 0 && this.page > 1) {
            this.page = Math.max(1, Math.min(this.page - 1, Math.ceil(totalGrupos / this.pageSize)));
            this.load();
            return;
          }
          this.grupos = grupos;
          this.totalAlertas = res?.total || 0;
          this.totalGrupos = totalGrupos;
          this.truncado = res?.truncado === true;
          this.loading = false;
        },
        error: () => {
          this.grupos = [];
          this.totalAlertas = 0;
          this.totalGrupos = 0;
          this.truncado = false;
          this.loading = false;
        },
      });
  }

  toggleFiltro(): void {
    this.soloActivas = !this.soloActivas;
    this.page = 1;
    this.load();
  }

  irAPagina(delta: number): void {
    const nueva = this.page + delta;
    if (nueva < 1 || nueva > this.totalPaginas) return;
    this.page = nueva;
    this.load();
  }

  /** Ticket 1452: si la página trae un pago de más, el encabezado habla de «avisos» y no de referencias ni de anti-fraude. */
  get hayPagoDeMas(): boolean {
    return (this.grupos || []).some(g => this.conMensaje(g));
  }

  /** Avisos que explican el caso con su propio texto (pago de más, pasarela, corrección de valor), no por una referencia. */
  conMensaje(g: AlertGroup): boolean {
    return ['sobrepago', 'pago_pasarela', 'correccion_valor'].includes(g?.alertType);
  }

  tipoLabel(grupo: AlertGroup): string {
    // Ticket 1452: pago de más que el ajuste al peso no tocó.
    if (grupo?.alertType === 'sobrepago') return this.translate.instant('tesoreria.alertasTesoreria.tipoSobrepago');
    // D-807: pago doble, pago a un pedido cancelado o anulación avisados por la pasarela.
    if (grupo?.alertType === 'pago_pasarela') return this.translate.instant('tesoreria.alertasTesoreria.tipoPagoPasarela');
    // Ticket 1738: Tesorería corrigió el valor de un pago por encima del tope del comercio.
    if (grupo?.alertType === 'correccion_valor') return this.translate.instant('tesoreria.alertasTesoreria.tipoCorreccion');
    return grupo?.alertType === 'duplicate_file'
      ? this.translate.instant('tesoreria.alertasTesoreria.tipoArchivoRepetido')
      : this.translate.instant('tesoreria.alertasTesoreria.tipoComprobanteRepetido');
  }

  /** Explicación en palabras sencillas de por qué salió el aviso. */
  explicacion(grupo: AlertGroup): string {
    if (grupo?.alertType === 'sobrepago') return grupo.mensaje || this.translate.instant('tesoreria.alertasTesoreria.textoSobrepago');
    if (grupo?.alertType === 'pago_pasarela' || grupo?.alertType === 'correccion_valor') return grupo.mensaje || '';
    const clave = grupo?.alertType === 'duplicate_file'
      ? 'tesoreria.alertasTesoreria.textoArchivoRepetido'
      : grupo?.generica
        ? 'tesoreria.alertasTesoreria.textoReferenciaRelleno'
        : 'tesoreria.alertasTesoreria.textoComprobanteRepetido';
    return this.translate.instant(clave, { referencia: grupo?.referencia || '', pedidos: grupo?.totalPedidos || 0 });
  }

  /** Primeros pedidos afectados (número DAD-xxxxx) que se muestran como chips. */
  pedidosVisibles(grupo: AlertGroup): string[] {
    return (grupo?.pedidos || [])
      .slice(0, MAX_PEDIDOS_VISIBLES)
      .map((p) => p.nroPedido || this.translate.instant('tesoreria.alertasTesoreria.pedidoSinNumero'));
  }

  /** Cuántos pedidos afectados quedan fuera de los chips visibles. */
  pedidosRestantes(grupo: AlertGroup): number {
    return Math.max(0, (grupo?.totalPedidos || 0) - MAX_PEDIDOS_VISIBLES);
  }

  irARevisar(): void {
    this.goToReview.emit();
  }

  resolver(grupo: AlertGroup): void {
    if (!grupo?.alertIds?.length) return;
    Swal.fire({
      icon: 'question',
      title: this.translate.instant('tesoreria.alertasTesoreria.marcarComoResuelta'),
      text: this.translate.instant('tesoreria.alertasTesoreria.confirmaResolverGrupo', { alertas: grupo.cantidadAlertas }),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('tesoreria.alertasTesoreria.resolver'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#5F3FE0',
      cancelButtonColor: '#8f8bab',
    }).then((result) => {
      if (!result.isConfirmed) return;
      const lotes: string[][] = [];
      for (let i = 0; i < grupo.alertIds.length; i += LOTE_RESOLVER) {
        lotes.push(grupo.alertIds.slice(i, i + LOTE_RESOLVER));
      }
      this.resolviendo = grupo.key;
      forkJoin(lotes.map((ids) => this.treasury.resolveAlerts(ids)))
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: () => {
            this.resolviendo = null;
            this.toastr.success(this.translate.instant('tesoreria.alertasTesoreria.alertaResuelta'));
            this.load();
            this.changed.emit();
          },
          error: () => {
            this.resolviendo = null;
            Swal.fire({ icon: 'error', title: this.translate.instant('tesoreria.alertasTesoreria.noSePudoResolver'), text: this.translate.instant('tesoreria.alertasTesoreria.intentaloDeNuevo') });
          },
        });
    });
  }

  /** Ticket 1453: el aviso de pago de más trae la opción de pasar lo que sobró a saldo a favor del cliente (mismo anticipo de siempre). */
  puedePasarASaldoAFavor(g: AlertGroup): boolean {
    return g?.alertType === 'sobrepago' && !g?.resolved && !!g?.pedidos?.length;
  }

  pasarASaldoAFavor(grupo: AlertGroup): void {
    const pedidos = (grupo?.pedidos || []).filter((p) => !!p.orderId);
    if (!pedidos.length) return;
    Swal.fire({
      icon: 'question',
      title: this.translate.instant('tesoreria.alertasTesoreria.saldoAFavorTitulo'),
      text: this.translate.instant('tesoreria.alertasTesoreria.saldoAFavorTexto', { pedidos: pedidos.length }),
      showCancelButton: true,
      confirmButtonText: this.translate.instant('tesoreria.alertasTesoreria.saldoAFavorConfirmar'),
      cancelButtonText: this.translate.instant('comun.cancelar'),
      confirmButtonColor: '#5F3FE0',
      cancelButtonColor: '#8f8bab',
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.resolviendo = grupo.key;
      forkJoin(pedidos.map((p) => this.treasury.sobranteASaldoAFavor(p.orderId)))
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: () => {
            this.resolviendo = null;
            this.toastr.success(this.translate.instant('tesoreria.alertasTesoreria.saldoAFavorListo'));
            this.load();
            this.changed.emit();
          },
          error: (err) => {
            this.resolviendo = null;
            Swal.fire({ icon: 'error', title: this.translate.instant('tesoreria.alertasTesoreria.saldoAFavorError'), text: err?.error?.message || this.translate.instant('tesoreria.alertasTesoreria.intentaloDeNuevo') });
          },
        });
    });
  }

  trackByGrupo(_index: number, grupo: AlertGroup): string {
    return grupo?.key || `grupo-${_index}`;
  }
}
