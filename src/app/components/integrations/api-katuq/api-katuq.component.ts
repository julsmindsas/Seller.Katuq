import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { ApiKatuqService, LimitesLlaves, LlaveApi } from './api-katuq.service';

/** Qué puede hacer quien tenga la llave, en palabras sencillas. */
export const PERMISOS_API: Readonly<Record<string, { nombre: string; texto: string }>> = {
  'customers:read': { nombre: 'Buscar clientes', texto: 'Puede buscar a un cliente por un dato suyo y ver solo su primer nombre y su tipo.' },
  'products:read': { nombre: 'Ver productos', texto: 'Puede consultar tus productos y sus precios.' },
  'stock:read': { nombre: 'Ver existencias', texto: 'Puede ver si hay existencias de cada producto en cada ciudad. No ve cantidades exactas.' },
  'stock:quantity': { nombre: 'Ver cantidades exactas', texto: 'Junto con «Ver existencias», puede ver cuántas unidades hay de cada producto en cada ciudad. Dalo solo a aplicaciones de tu confianza.' },
  'orders:create': { nombre: 'Crear pedidos', texto: 'Puede crear pedidos en tu empresa y ver tus formas de pago. Es el permiso más delicado: dalo solo si hace falta.' },
  'orders:read': { nombre: 'Consultar pedidos', texto: 'Puede ver el estado de un pedido a partir de su número.' },
};

const ESTADOS: Record<string, { texto: string; clase: string }> = {
  active: { texto: 'Activa', clase: 'cfg-pill--ok' },
  revoked: { texto: 'Revocada', clase: 'cfg-pill--neutro' },
  expired: { texto: 'Vencida', clase: 'cfg-pill--warn' },
};

@Component({
  selector: 'app-api-katuq',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './api-katuq.component.html',
  styleUrls: ['./api-katuq.component.scss'],
})
export class ApiKatuqComponent implements OnInit, OnDestroy {
  readonly docsUrl = 'https://developers.katuq.com';

  llaves: LlaveApi[] = [];
  permisos: string[] = [];
  limites: LimitesLlaves = { maxActive: 10, days: [30, 90, 180, 365], defaultDays: 90 };

  encendida = true;
  cargando = true;
  errorCarga = '';
  aviso: { tipo: 'ok' | 'error'; texto: string } | null = null;

  formAbierto = false;
  guardando = false;
  errorForm = '';
  nombre = '';
  dias = 90;
  elegidos: Record<string, boolean> = {};

  /** La llave recién creada. Solo vive en esta propiedad hasta que la persona cierra el aviso. */
  llaveNueva: string | null = null;
  copiado = '';
  revocando = '';

  constructor(
    private readonly api: ApiKatuqService,
    private readonly features: CompanyFeaturesService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.encendida = this.features.isEnabled('publicApi');
    if (!this.encendida) {
      this.cargando = false;
      return;
    }
    this.cargar();
  }

  ngOnDestroy(): void {
    this.llaveNueva = null;
  }

  get activas(): number {
    return this.llaves.filter((l) => l.status === 'active').length;
  }

  get alTope(): boolean {
    return this.activas >= this.limites.maxActive;
  }

  get permisosMarcados(): string[] {
    return this.permisos.filter((p) => this.elegidos[p]);
  }

  get puedeCrear(): boolean {
    return !this.guardando && this.nombre.trim().length > 0 && this.permisosMarcados.length > 0;
  }

  cargar(): void {
    this.cargando = true;
    this.errorCarga = '';
    this.api.listar().subscribe({
      next: (r) => {
        this.llaves = r.items || [];
        this.permisos = r.scopes || [];
        if (r.limits) this.limites = r.limits;
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        if (e?.error?.code === 'FEATURE_DISABLED') this.encendida = false;
        this.errorCarga = this.mensajeDe(e, 'No pudimos cargar tus llaves. Intenta de nuevo.');
        this.cargando = false;
        this.cdr.markForCheck();
      },
    });
  }

  abrirForm(): void {
    this.aviso = null;
    this.errorForm = '';
    this.nombre = '';
    this.dias = this.limites.defaultDays;
    this.elegidos = {};
    this.formAbierto = true;
  }

  cerrarForm(): void {
    this.formAbierto = false;
    this.errorForm = '';
  }

  crear(): void {
    if (!this.puedeCrear) return;
    this.guardando = true;
    this.errorForm = '';
    this.api.crear({ name: this.nombre.trim(), scopes: this.permisosMarcados, days: Number(this.dias) }).subscribe({
      next: (r) => {
        this.llaveNueva = r.key;
        this.copiado = '';
        this.formAbierto = false;
        this.guardando = false;
        this.cargar();
      },
      error: (e) => {
        this.errorForm = this.mensajeDe(e, 'No pudimos crear la llave. Intenta de nuevo.');
        this.guardando = false;
        this.cdr.markForCheck();
      },
    });
  }

  async copiar(entrada: HTMLInputElement): Promise<void> {
    if (!this.llaveNueva) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('sin portapapeles');
      await navigator.clipboard.writeText(this.llaveNueva);
      this.copiado = 'Llave copiada.';
    } catch {
      entrada.focus();
      entrada.select();
      this.copiado = 'No pudimos copiarla sola. Ya quedó seleccionada: cópiala con Ctrl+C.';
    }
    this.cdr.markForCheck();
  }

  cerrarLlave(): void {
    this.llaveNueva = null;
    this.copiado = '';
  }

  async revocar(llave: LlaveApi): Promise<void> {
    const r = await Swal.fire({
      title: '¿Revocar esta llave?',
      text: `La integración que use «${llave.name}» dejará de funcionar de inmediato. Esta acción no se puede deshacer.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, revocar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#5F3FE0',
    });
    if (!r.isConfirmed) return;
    this.revocando = llave.keyId;
    this.aviso = null;
    this.api.revocar(llave.keyId).subscribe({
      next: () => {
        this.revocando = '';
        this.aviso = { tipo: 'ok', texto: 'Listo, la llave quedó revocada.' };
        this.cargar();
      },
      error: (e) => {
        this.revocando = '';
        this.aviso = { tipo: 'error', texto: this.mensajeDe(e, 'No pudimos revocar la llave. Intenta de nuevo.') };
        this.cdr.markForCheck();
      },
    });
  }

  volver(): void {
    this.router.navigateByUrl('/integrations');
  }

  estado(l: LlaveApi): { texto: string; clase: string } {
    return ESTADOS[l.status] || { texto: l.status, clase: 'cfg-pill--neutro' };
  }

  nombrePermiso(p: string): string {
    return PERMISOS_API[p]?.nombre || p;
  }

  textoPermiso(p: string): string {
    return PERMISOS_API[p]?.texto || '';
  }

  fecha(v: unknown, vacio = '—'): string {
    if (v === null || v === undefined || v === '') return vacio;
    let d: Date;
    if (typeof v === 'object' && v !== null && ('_seconds' in v || 'seconds' in v)) {
      const s = (v as { _seconds?: number; seconds?: number })._seconds ?? (v as { seconds?: number }).seconds ?? 0;
      d = new Date(s * 1000);
    } else {
      d = new Date(v as string | number);
    }
    return isNaN(d.getTime()) ? vacio : d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  trackLlave(_: number, l: LlaveApi): string {
    return l.keyId;
  }

  private mensajeDe(e: any, porDefecto: string): string {
    const m = e?.error?.message;
    return typeof m === 'string' && m ? m : porDefecto;
  }
}
