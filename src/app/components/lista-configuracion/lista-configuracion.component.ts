import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ListaConfiguracion, ListaConfiguracionService } from './lista-configuracion.service';
import { PoliticaContrasenaComponent } from './politica-contrasena.component';

/**
 * Lista completa de configuración del comercio (ticket 1620): todo lo que se puede dejar listo, organizado como el
 * menú, con lo hecho y lo pendiente. La calcula el servidor en vivo; la pantalla solo la muestra y lleva a cada lugar.
 */
@Component({
  selector: 'app-lista-configuracion',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, PoliticaContrasenaComponent],
  templateUrl: './lista-configuracion.component.html',
  styleUrls: ['./lista-configuracion.component.scss'],
})
export class ListaConfiguracionComponent implements OnInit {
  datos: ListaConfiguracion | null = null;
  cargando = true;
  error: string | null = null;
  soloPendientes = false;

  constructor(private readonly servicio: ListaConfiguracionService, private readonly translate: TranslateService) {}

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.cargando = true;
    this.error = null;
    this.servicio.lista().subscribe({
      next: (r) => { this.datos = r.data; this.cargando = false; },
      error: (e) => {
        this.cargando = false;
        this.error = (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('listaConfiguracion.error');
      },
    });
  }

  enlace(ruta: string): string[] { return ['/', ...String(ruta || '').split('/').filter(Boolean)]; }
}
