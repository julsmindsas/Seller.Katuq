import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { esFamiliaAdministrador } from 'src/app/shared/utils/roles';
import { Agrupar, Calculadora, Consumo, ConsumoCostosService, Corte, FilaConsumo } from './consumo-costos.service';

const CATEGORIAS = ['servicio', 'utilidad', 'marketing', 'autenticacion'] as const;
const CORTES: Corte[] = ['linea', 'cola', 'asesor', 'origen', 'tipo'];
const AGRUPACIONES: Agrupar[] = ['hora', 'dia', 'semana', 'mes'];

/** «AAAA-MM-DD» de hoy en Colombia (UTC-5), para los campos de fecha. */
function hoyColombia(restarDias = 0): string {
  return new Date(Date.now() - 5 * 3600 * 1000 - restarDias * 86400000).toISOString().slice(0, 10);
}

/**
 * «Consumo y costos» de los canales (ticket 1404): calculadora de costos de Meta con la tarifa vigente (o «por
 * definir»), consumo por periodo y por línea, cola, asesor, origen o tipo, y saldo con su proyección.
 * Solo lectura: no cobra ni cambia nada. Solo administradores; el servidor lo exige igual.
 */
@Component({
  selector: 'app-consumo-costos',
  templateUrl: './consumo-costos.component.html',
  styleUrls: ['./consumo-costos.component.scss'],
})
export class ConsumoCostosComponent implements OnInit, OnDestroy {
  readonly categorias = CATEGORIAS;
  readonly cortes = CORTES;
  readonly agrupaciones = AGRUPACIONES;
  readonly esAdministrador: boolean = (() => {
    try {
      return esFamiliaAdministrador(JSON.parse(localStorage.getItem('user') || '{}')?.rol);
    } catch {
      return false;
    }
  })();
  readonly esPlataforma: boolean = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}')?.rol === 'Super Administrador';
    } catch {
      return false;
    }
  })();

  private destroy$ = new Subject<void>();
  aviso: string | null = null;
  cargando = false;

  // Calculadora
  cantidades: Record<string, number> = { servicio: 0, utilidad: 0, marketing: 0, autenticacion: 0 };
  calculo: Calculadora | null = null;

  // Consumo
  filtro: { desde: string; hasta: string; agrupar: Agrupar; corte: Corte } = { desde: hoyColombia(29), hasta: hoyColombia(), agrupar: 'dia', corte: 'linea' };
  consumo: Consumo | null = null;
  maxEnviados = 1;

  // Tarifa (solo plataforma)
  tarifa = { desde: hoyColombia(), marketing: 0, utilidad: 0, autenticacion: 0, servicio: 0 };
  tarifaGuardada = false;

  constructor(private readonly svc: ConsumoCostosService, private readonly translate: TranslateService) {}

  ngOnInit(): void {
    if (!this.esAdministrador) return;
    this.calcular();
    this.cargar();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  calcular(): void {
    this.svc
      .calculadora({ marketing: this.cantidades.marketing, utilidad: this.cantidades.utilidad, autenticacion: this.cantidades.autenticacion, servicio: this.cantidades.servicio })
      .pipe(takeUntil(this.destroy$))
      .subscribe({ next: (r) => (this.calculo = r), error: () => this.fallo('integrations.consumo.errorCalculadora') });
  }

  cargar(): void {
    this.aviso = null;
    this.cargando = true;
    this.svc
      .consumo(this.filtro)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.consumo = r;
          this.maxEnviados = Math.max(1, ...r.porPeriodo.map((p) => p.enviados + p.recibidos));
          this.cargando = false;
        },
        error: (e) => {
          this.cargando = false;
          const m = e?.error?.message;
          this.aviso = typeof m === 'string' && m ? m : this.translate.instant('integrations.consumo.errorConsumo');
        },
      });
  }

  /** Atajos de periodo: hoy, 7 y 30 días, este mes. */
  rango(tipo: 'hoy' | '7' | '30' | 'mes'): void {
    const hoy = hoyColombia();
    if (tipo === 'hoy') this.filtro = { ...this.filtro, desde: hoy, hasta: hoy, agrupar: 'hora' };
    else if (tipo === '7') this.filtro = { ...this.filtro, desde: hoyColombia(6), hasta: hoy, agrupar: 'dia' };
    else if (tipo === '30') this.filtro = { ...this.filtro, desde: hoyColombia(29), hasta: hoy, agrupar: 'dia' };
    else this.filtro = { ...this.filtro, desde: hoy.slice(0, 8) + '01', hasta: hoy, agrupar: 'dia' };
    this.cargar();
  }

  guardarTarifa(): void {
    this.tarifaGuardada = false;
    this.svc
      .guardarTarifa(this.tarifa)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.tarifaGuardada = true;
          this.calcular();
          this.cargar();
        },
        error: (e) => {
          const m = e?.error?.message;
          this.aviso = typeof m === 'string' && m ? m : this.translate.instant('integrations.consumo.errorTarifa');
        },
      });
  }

  /** Nombre legible de una fila de corte: el nombre del servidor, la clave traducida o «sin …». */
  nombreFila(f: FilaConsumo): string {
    if (f.nombre) return f.nombre;
    if (!f.clave) return this.translate.instant('integrations.consumo.sinAsignar');
    const k = `integrations.consumo.clave.${f.clave}`;
    const t = this.translate.instant(k);
    return t === k ? f.clave : t;
  }

  /** Etiqueta de un periodo en formato de Colombia: «21/12/2026», «21/12 15:00», «Sem. 21/12» o «dic. 2026». */
  etiquetaPeriodo(clave: string): string {
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?: (\d{2}):00)?$/.exec(clave);
    if (!m) return clave;
    const [, a, mes, d, h] = m;
    if (h !== undefined) return `${d}/${mes} ${h}:00`;
    if (d === undefined) return `${mes}/${a}`;
    return this.filtro.agrupar === 'semana' ? `${this.translate.instant('integrations.consumo.semanaDe')} ${d}/${mes}` : `${d}/${mes}/${a}`;
  }

  /** Número con punto de miles (formato de Colombia), sin depender del idioma de Angular. */
  n(v: number | null | undefined): string {
    return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Number(v) || 0);
  }

  fecha(iso: string | null | undefined): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }

  ancho(p: FilaConsumo): number {
    return Math.max(2, Math.round(((p.enviados + p.recibidos) / this.maxEnviados) * 100));
  }

  /** Cambio frente al periodo anterior en porcentaje; null si no hay base para comparar. */
  variacion(actual: number, anterior: number): number | null {
    return anterior > 0 ? Math.round(((actual - anterior) / anterior) * 100) : null;
  }

  private fallo(clave: string): void {
    this.aviso = this.translate.instant(clave);
  }
}
