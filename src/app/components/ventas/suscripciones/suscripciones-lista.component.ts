import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import Swal from 'sweetalert2';
import { fechaCorta, mensajeDeError } from './suscripcion-pedido.component';
import { EstadoSuscripcion, Suscripcion, SuscripcionesService } from './suscripciones.service';

/**
 * Pantalla «Suscripciones» (tickets 1230 y 1235): las suscripciones de los pedidos del comercio, con su estado, las próximas
 * entregas y las alertas, y las acciones Pausar, Reanudar y Cancelar. Base `cfg-pagina` (D-400). Pausar y reanudar son de
 * quien gestiona pedidos; cancelar, solo del administrador: el servidor lo exige y responde con el motivo.
 */
@Component({
  selector: 'app-suscripciones-lista',
  templateUrl: './suscripciones-lista.component.html',
  styleUrls: ['./suscripciones-lista.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuscripcionesListaComponent implements OnInit {
  fecha = fechaCorta;
  readonly filtros: { id: EstadoSuscripcion | ''; texto: string }[] = [
    { id: '', texto: 'Todas' },
    { id: 'activa', texto: 'Activas' },
    { id: 'pausada', texto: 'En pausa' },
    { id: 'completada', texto: 'Terminadas' },
    { id: 'cancelada', texto: 'Canceladas' },
  ];
  readonly nombres: Record<string, string> = {
    semanal: 'Cada semana', quincenal: 'Cada dos semanas', mensual: 'Cada mes', bimestral: 'Cada dos meses', anual: 'Cada año', fechas: 'Fechas elegidas',
  };
  readonly estados: Record<string, string> = { activa: 'Activa', pausada: 'En pausa', cancelada: 'Cancelada', completada: 'Terminada' };

  filtro: EstadoSuscripcion | '' = '';
  lista: Suscripcion[] = [];
  cargando = true;
  error = '';
  ocupada = '';

  constructor(private servicio: SuscripcionesService, private toastr: ToastrService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.servicio.listar(this.filtro || undefined).subscribe({
      next: (r) => {
        this.lista = (r.data || []).slice().sort((a, b) => String(a.proxima || '9999').localeCompare(String(b.proxima || '9999')));
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.error = mensajeDeError(e, 'No pudimos traer las suscripciones.').mensaje;
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  elegir(id: EstadoSuscripcion | ''): void {
    this.filtro = id;
    this.cargar();
  }

  pendientesTexto(s: Suscripcion): string { return this.pendientes(s).map(fechaCorta).join(', '); }
  viva(s: Suscripcion): boolean { return s.estado === 'activa' || s.estado === 'pausada'; }
  pendientes(s: Suscripcion): string[] { return (s.fechas || []).filter(f => !(s.cerradas || []).includes(f)); }
  pesos(n: number): string { return '$' + (Number(n) || 0).toLocaleString('es-CO'); }
  tono(s: Suscripcion): string {
    return s.estado === 'activa' ? 'ok' : s.estado === 'pausada' ? 'warn' : s.estado === 'cancelada' ? 'error' : 'neutro';
  }
  trackId(_i: number, s: Suscripcion): string { return s.id; }

  async accion(s: Suscripcion, accion: 'pause' | 'resume' | 'cancel'): Promise<void> {
    if (this.ocupada) return;
    if (accion === 'cancel') {
      const r = await Swal.fire({
        title: '¿Cancelar la suscripción?',
        text: 'Los pedidos que ya se crearon se mantienen. Las entregas que faltan no se crean.',
        icon: 'warning', showCancelButton: true, confirmButtonText: 'Sí, cancelar', cancelButtonText: 'No',
      });
      if (!r.isConfirmed) return;
    }
    this.ocupada = s.id;
    this.servicio.cambiarEstado(s.id, accion).subscribe({
      next: (r) => {
        const i = this.lista.findIndex(x => x.id === s.id);
        if (i >= 0) this.lista = [...this.lista.slice(0, i), r.data, ...this.lista.slice(i + 1)];
        this.ocupada = '';
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.ocupada = '';
        this.toastr.error(mensajeDeError(e, 'No pudimos hacerlo.').mensaje, 'Suscripciones');
        this.cdr.markForCheck();
      },
    });
  }
}
