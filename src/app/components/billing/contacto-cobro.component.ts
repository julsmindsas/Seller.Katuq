import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { CobroService, ContactoCobro } from './cobro.service';

/** Contacto de cobro (ticket 1619): correo de facturación, WhatsApp y celular para SMS; pueden ser distintos al operativo. */
@Component({
  selector: 'app-contacto-cobro',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './contacto-cobro.component.html',
  styleUrls: ['./contacto-cobro.component.scss'],
})
export class ContactoCobroComponent implements OnInit {
  contacto: ContactoCobro = {};
  cargando = true;
  guardando = false;
  error: string | null = null;
  /** Solo el administrador cambia el contacto; el tesorero lo ve. */
  readonly puedeEditar = (() => {
    try { return ['administrador', 'super administrador'].includes(String(JSON.parse(localStorage.getItem('user') || '{}')?.rol || '').trim().toLowerCase()); } catch { return false; }
  })();

  constructor(private readonly cobro: CobroService, private readonly toastr: ToastrService, private readonly translate: TranslateService) {}

  ngOnInit(): void {
    this.cobro.contacto().subscribe({
      next: (r) => { this.contacto = { ...(r.data || {}) }; this.cargando = false; },
      error: () => { this.cargando = false; },
    });
  }

  guardar(): void {
    this.guardando = true;
    this.error = null;
    this.cobro.guardarContacto(this.contacto).subscribe({
      next: (r) => { this.guardando = false; this.contacto = { ...(r.data || {}) }; this.toastr.success(this.translate.instant('cobro.contacto.guardado')); },
      error: (e) => { this.guardando = false; this.error = (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('cobro.contacto.error'); },
    });
  }
}
