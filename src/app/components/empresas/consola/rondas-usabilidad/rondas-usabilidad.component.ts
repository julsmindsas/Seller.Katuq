import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { Observable } from 'rxjs';
import { BaseService } from '../../../../shared/services/base.service';
import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';

export interface InformeRonda {
  ronda: string;
  metaMinutos: number;
  comercios: {
    sesiones: number; publicaron: number; publicaronPct: number | null;
    tiempoActivoHastaPublicarMin: { mediana: number | null; minimo: number | null; maximo: number | null };
    sinAyuda: { conDato: number; sinAyuda: number; sinDato: number };
    metaTX32: { cumplen: number; de: number; pct: number | null };
    pasosTrabados: { paso: string; sesiones: number; medianaSegundos: number }[];
    errores: { codigo: string; veces: number }[];
    porSesion: { participante: string; publico: boolean; activoMin: number; totalMin: number; ayuda: boolean | null; trabados: string[]; errores: number }[];
  };
  compradores: { sesiones: number; compraron: number; compraronPct: number | null; tiempoHastaComprarMin: { mediana: number | null; minimo: number | null; maximo: number | null }; notas: number };
  problemas: { puesto: number; texto: string; gravedad: 'baja' | 'media' | 'alta'; veces: number }[];
  notas: number;
  comparacion: { actual: string; anterior: string; cambios: { [k: string]: number | null } } | null;
}

/** Ticket 1251 (TX-38): informe y notas de las rondas de usabilidad. Solo Julsmind (lo exige el servidor). */
@Injectable({ providedIn: 'root' })
export class RondasUsabilidadService extends BaseService {
  constructor(http: HttpClient) { super(http); }
  informe(ronda: string, contra?: string): Observable<{ success: boolean; data: InformeRonda }> {
    const q = `?ronda=${encodeURIComponent(ronda)}${contra ? `&contra=${encodeURIComponent(contra)}` : ''}`;
    return this.get(`/v1/companies/constructor-usabilidad${q}`);
  }
  anotar(nota: any): Observable<unknown> { return this.post('/v1/companies/constructor-usabilidad/notas', nota); }
}

/**
 * Ticket 1251 (TX-38): rondas de pruebas de usabilidad del constructor web. Muestra, por ronda, cuántos comercios
 * publicaron, el tiempo hasta publicar, la meta «publicar en 15 minutos o menos sin ayuda» (TX-32), dónde se traban,
 * el tiempo de los compradores hasta comprar y los 10 problemas con su gravedad. Quien dirige la ronda anota aquí si
 * hubo ayuda y los problemas que vio; todo sin datos personales.
 */
@Component({
  selector: 'app-rondas-usabilidad',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './rondas-usabilidad.component.html',
  styleUrls: ['./rondas-usabilidad.component.scss'],
})
export class RondasUsabilidadComponent {
  ronda = '';
  contra = '';
  informe: InformeRonda | null = null;
  cargando = false;
  error = '';

  nota = { participante: '', rol: 'comercio', ayuda: '' as '' | 'si' | 'no', tiempoMin: '' as any, comentario: '', problema: '', gravedad: 2 };
  problemas: { texto: string; gravedad: number }[] = [];
  guardando = false;

  constructor(private servicio: RondasUsabilidadService, private toastr: ToastrService) {}

  get codigoValido(): boolean { return /^[A-Za-z0-9]{1,12}(-[A-Za-z0-9]{1,12}){0,2}$/.test(this.ronda.trim()); }

  cargar(): void {
    if (!this.codigoValido) return;
    this.cargando = true; this.error = '';
    this.servicio.informe(this.ronda.trim(), this.contra.trim() || undefined).subscribe({
      next: (r) => { this.informe = r.data; this.cargando = false; },
      error: (e) => { this.informe = null; this.cargando = false; this.error = e?.error?.message || e?.error?.error || 'No pudimos armar el informe.'; },
    });
  }

  agregarProblema(): void {
    const texto = this.nota.problema.trim();
    if (!texto || this.problemas.length >= 15) return;
    this.problemas.push({ texto, gravedad: Number(this.nota.gravedad) });
    this.nota.problema = '';
  }
  quitarProblema(i: number): void { this.problemas.splice(i, 1); }

  guardarNota(): void {
    if (!this.codigoValido || !this.nota.participante.trim() || this.guardando) return;
    this.guardando = true;
    this.servicio.anotar({
      ronda: this.ronda.trim(), participante: this.nota.participante.trim(), rol: this.nota.rol,
      ...(this.nota.ayuda ? { ayuda: this.nota.ayuda === 'si' } : {}),
      ...(this.nota.tiempoMin !== '' && this.nota.tiempoMin !== null ? { tiempoMin: Number(this.nota.tiempoMin) } : {}),
      comentario: this.nota.comentario, problemas: this.problemas,
    }).subscribe({
      next: () => {
        this.guardando = false;
        this.toastr.success('Nota guardada.'); // i18n-ignorar
        this.nota = { participante: '', rol: this.nota.rol, ayuda: '', tiempoMin: '', comentario: '', problema: '', gravedad: 2 };
        this.problemas = [];
        this.cargar();
      },
      error: (e) => { this.guardando = false; this.toastr.error(e?.error?.message || 'No se pudo guardar la nota.'); }, // i18n-ignorar
    });
  }

  min(v: number | null): string { return v === null || v === undefined ? '—' : `${v.toLocaleString('es-CO', { maximumFractionDigits: 1 })} min`; }
  pct(v: number | null): string { return v === null || v === undefined ? '—' : `${v} %`; }
  cambio(v: number | null | undefined, unidad: string): string {
    if (v === null || v === undefined) return '—';
    return `${v > 0 ? '+' : ''}${v.toLocaleString('es-CO', { maximumFractionDigits: 1 })} ${unidad}`;
  }
}
