import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { ComercioSesiones, SesionesService, SesionPropia, UsuarioSesiones } from '../../services/sesiones/sesiones.service';

/**
 * Ticket 1506: «Sesiones y tiempo conectado». Tres vistas según quién mira (el servidor vuelve a exigirlo):
 * cada persona ve las suyas; el Administrador ve a los usuarios de su empresa; el equipo Katuq ve un resumen por comercio.
 * Solo se muestra qué se mide (horas, navegador, sistema y tipo de equipo): nunca IP, ubicación ni pantallas visitadas.
 */
@Component({
  selector: 'app-sesiones-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './sesiones-modal.component.html',
  styleUrls: ['./sesiones-modal.component.scss'],
})
export class SesionesModalComponent implements OnInit {
  vista: 'mias' | 'empresa' | 'plataforma' = 'mias';
  esAdmin = false;
  esPlataforma = false;
  activo = true;
  cargando = false;
  error = '';
  mias: SesionPropia[] = [];
  usuarios: UsuarioSesiones[] = [];
  comercios: ComercioSesiones[] = [];
  truncado = false;

  constructor(public activeModal: NgbActiveModal, private sesiones: SesionesService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      const rol = String(u?.rol || '').toLowerCase();
      this.esAdmin = rol === 'administrador' || rol === 'super administrador';
      this.esPlataforma = this.esAdmin && String(u?.company || '').trim().toLowerCase() === 'julsmind';
    } catch { /* sin datos de sesión local: solo se ve «Mis sesiones» */ }
    this.cargar();
  }

  cambiar(v: 'mias' | 'empresa' | 'plataforma'): void {
    this.vista = v;
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    const fin = (activo: boolean) => { this.activo = activo; this.cargando = false; this.cdr.markForCheck(); };
    const mal = (e: any) => { this.error = e?.error?.message || 'No se pudo cargar.'; this.cargando = false; this.cdr.markForCheck(); };
    if (this.vista === 'mias') this.sesiones.mias().subscribe({ next: (r) => { this.mias = r.sesiones || []; fin(r.activo); }, error: mal });
    else if (this.vista === 'empresa') this.sesiones.empresa().subscribe({ next: (r) => { this.usuarios = r.usuarios || []; this.truncado = !!r.truncado; fin(r.activo); }, error: mal });
    else this.sesiones.plataforma().subscribe({ next: (r) => { this.comercios = r.comercios || []; fin(r.activo); }, error: mal });
  }

  /** «3 h 20 min», «45 min» o «—». */
  horas(segundos: number): string {
    const m = Math.round((segundos || 0) / 60);
    if (m <= 0) return '—';
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  }

  segundosTotales(s: SesionPropia): number {
    return Object.values(s.segundosPorDia || {}).reduce((a, b) => a + b, 0);
  }
}

export function abrirSesiones(modal: NgbModal): void {
  modal.open(SesionesModalComponent, { size: 'lg', centered: true, scrollable: true });
}
