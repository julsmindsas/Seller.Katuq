import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HttpClient, HttpContext } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '../../../environments/environment';
import { PublicaModule } from '../../shared/components/publica/publica.module';
import { SKIP_LOADER } from '../../shared/services/interceptor/loader.interceptor';
import { SIN_AVISO_NEGOCIO } from '../../shared/services/interceptor/sin-aviso-negocio.context';

/**
 * Formulario público de la mesa de ayuda de un comercio (ticket 1320, Fase 2). Lo abre el cliente final desde el enlace
 * que el comercio le comparte, sin cuenta. El código del enlace dice a qué empresa pertenece; si no existe o el comercio
 * lo desactivó, la página dice que no está disponible. Marco y piezas públicas (D-398).
 */
@Component({
  selector: 'app-formulario-publico-ayuda',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, PublicaModule],
  templateUrl: './formulario-publico.component.html',
  styleUrls: ['./formulario-publico.component.scss'],
})
export class FormularioPublicoAyudaComponent implements OnInit {
  codigo = '';
  empresa: string | null = null;
  estado: 'cargando' | 'listo' | 'no_disponible' | 'enviado' = 'cargando';
  nombre = '';
  email = '';
  telefono = '';
  asunto = '';
  descripcion = '';
  /** Campo trampa: una persona no lo ve ni lo llena. */
  sitio_web = '';
  enviando = false;
  error: string | null = null;
  numero: string | null = null;

  private readonly ctx = new HttpContext().set(SKIP_LOADER, true).set(SIN_AVISO_NEGOCIO, true);

  constructor(private readonly ruta: ActivatedRoute, private readonly http: HttpClient) {}

  ngOnInit(): void {
    this.codigo = this.ruta.snapshot.paramMap.get('codigo') || '';
    this.http.get<{ data: { empresa: string } }>(`${environment.urlApi}/mesa-ayuda-publica/${encodeURIComponent(this.codigo)}`, { context: this.ctx }).subscribe({
      next: (r) => { this.empresa = r?.data?.empresa || null; this.estado = 'listo'; },
      error: () => (this.estado = 'no_disponible'),
    });
  }

  enviar(): void {
    this.error = null;
    this.enviando = true;
    this.http.post<{ data: { nro?: string } }>(`${environment.urlApi}/mesa-ayuda-publica/${encodeURIComponent(this.codigo)}`, {
      nombre: this.nombre, email: this.email, telefono: this.telefono, asunto: this.asunto, descripcion: this.descripcion, sitio_web: this.sitio_web,
    }, { context: this.ctx }).subscribe({
      next: (r) => { this.enviando = false; this.numero = r?.data?.nro || null; this.estado = 'enviado'; },
      error: (e) => {
        this.enviando = false;
        if (e?.status === 404) { this.estado = 'no_disponible'; return; }
        this.error = (typeof e?.error?.error === 'string' && e.error.error) || 'mesaAyuda.publico.error';
      },
    });
  }
}
