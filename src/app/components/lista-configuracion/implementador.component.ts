import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ComercioConfiguracion, ListaConfiguracion, ListaConfiguracionService } from './lista-configuracion.service';

/**
 * Vista del implementador (ticket 1620, solo equipo de Katuq): cada comercio con su avance y lo imprescindible que le
 * falta; al abrir uno se ve su lista completa. El servidor exige plataforma (empresa Julsmind + Super Administrador).
 */
@Component({
  selector: 'app-implementador-configuracion',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './implementador.component.html',
  styleUrls: ['./lista-configuracion.component.scss'],
})
export class ImplementadorConfiguracionComponent implements OnInit {
  comercios: ComercioConfiguracion[] = [];
  pagina = 1;
  paginas = 1;
  total = 0;
  texto = '';
  cargando = true;
  error: string | null = null;
  abierto: string | null = null;
  detalle: (ListaConfiguracion & { nomComercial: string }) | null = null;
  cargandoDetalle = false;

  constructor(private readonly servicio: ListaConfiguracionService, private readonly translate: TranslateService) {}

  ngOnInit(): void { this.cargar(1); }

  cargar(pagina: number): void {
    this.cargando = true;
    this.error = null;
    this.servicio.comercios(this.texto.trim(), pagina).subscribe({
      next: (r) => {
        this.cargando = false;
        const d = r?.datos;
        this.comercios = d?.comercios || [];
        this.pagina = d?.paginacion?.pagina || 1;
        this.paginas = d?.paginacion?.paginas || 1;
        this.total = d?.paginacion?.total || 0;
      },
      error: (e) => {
        this.cargando = false;
        this.comercios = [];
        this.error = (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('listaConfiguracion.error');
      },
    });
  }

  abrir(c: ComercioConfiguracion): void {
    if (this.abierto === c.docId) { this.abierto = null; this.detalle = null; return; }
    this.abierto = c.docId;
    this.detalle = null;
    this.cargandoDetalle = true;
    this.servicio.comercio(c.docId).subscribe({
      next: (r) => { this.cargandoDetalle = false; this.detalle = r.datos; },
      error: () => { this.cargandoDetalle = false; this.error = this.translate.instant('listaConfiguracion.error'); },
    });
  }
}
