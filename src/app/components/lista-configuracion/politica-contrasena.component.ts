import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ListaConfiguracionService } from './lista-configuracion.service';

const ROLES = ['administrador', 'super administrador'];

/**
 * Caducidad de contraseña de la empresa (ticket 1620). Apagada: sin número no hay aviso. Con número (30 a 365 días),
 * cada persona ve el aviso «cambia tu contraseña» cuando se acerca el plazo. Nunca bloquea la entrada.
 */
@Component({
  selector: 'app-politica-contrasena',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './politica-contrasena.component.html',
  styleUrls: ['./politica-contrasena.component.scss'],
})
export class PoliticaContrasenaComponent implements OnInit {
  visible = false;
  dias: number | null = null;
  guardando = false;
  error: string | null = null;

  constructor(private readonly servicio: ListaConfiguracionService, private readonly toastr: ToastrService, private readonly translate: TranslateService) {}

  ngOnInit(): void {
    try { if (!ROLES.includes(String(JSON.parse(localStorage.getItem('user') || '{}')?.rol || '').trim().toLowerCase())) return; } catch { return; }
    this.servicio.politicaContrasena().subscribe({ next: (r) => { this.dias = r.data.caducidadDias; this.visible = true; }, error: () => (this.visible = false) });
  }

  guardar(): void {
    this.error = null;
    this.guardando = true;
    const valor = this.dias === null || `${this.dias}` === '' ? null : Number(this.dias);
    this.servicio.guardarPoliticaContrasena(valor).subscribe({
      next: (r) => { this.guardando = false; this.dias = r.data.caducidadDias; this.toastr.success(this.translate.instant('listaConfiguracion.contrasena.guardado')); },
      error: (e) => { this.guardando = false; this.error = (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('listaConfiguracion.contrasena.error'); },
    });
  }
}
