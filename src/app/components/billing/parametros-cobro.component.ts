import { Component, Injectable, OnInit } from '@angular/core';
import { CanActivate, Router, UrlTree } from '@angular/router';
import { esOperadorKatuq } from '../centro-de-ayuda/centro-ayuda-comun';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CobroService, EtapaRecordatorio, PaquetePrecio, ParametrosCobro } from './cobro.service';

/** La pantalla es solo del equipo de Katuq (el servidor lo exige de nuevo). */
@Injectable({ providedIn: 'root' })
export class OperadorKatuqGuard implements CanActivate {
  constructor(private readonly router: Router) {}
  canActivate(): boolean | UrlTree { return esOperadorKatuq() ? true : this.router.createUrlTree(['/billing']); }
}

const TIPOS = ['sms', 'whatsapp', 'correo', 'ia'];
const CANALES = ['whatsapp', 'instagram', 'facebook', 'tiktok'];
const ESCALONES = ['base', 'origen', 'esencia', 'impulso', 'expansion', 'liderazgo'];
const HOY: { [id: string]: { usd: number; tope: number } } = {
  base: { usd: 27, tope: 15000000 }, origen: { usd: 47, tope: 30000000 }, esencia: { usd: 77, tope: 60000000 },
  impulso: { usd: 147, tope: 150000000 }, expansion: { usd: 247, tope: 300000000 }, liderazgo: { usd: 427, tope: 500000000 },
};
const ETAPAS: EtapaRecordatorio[] = ['recordatorio_1', 'recordatorio_2', 'gracias'];

/**
 * Parámetros del cobro (ticket 1619, solo equipo de Katuq): precios de los paquetes de consumo, precio mensual de cada
 * canal conectado y días de gracia. Nada de esto está fijo en el código; los valores los define Jairo.
 */
@Component({
  selector: 'app-parametros-cobro',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './parametros-cobro.component.html',
  styleUrls: ['./contacto-cobro.component.scss'],
})
export class ParametrosCobroComponent implements OnInit {
  readonly TIPOS = TIPOS;
  readonly CANALES = CANALES;
  readonly ESCALONES = ESCALONES;
  /** Los valores de hoy, como pista en cada campo vacío. */
  readonly HOY = HOY;
  readonly ETAPAS = ETAPAS;
  diasGraciaAuto: number | null = null;
  cargoInicio: number | null = null;
  recordatorios = false;
  agradecimiento = false;
  escalones: { [id: string]: { priceUSD: number | null; maxSalesCOP: number | null } } = {};
  previa: { etapa: string; asunto: string; html: SafeHtml } | null = null;
  diasGracia: number | null = null;
  diasAviso: number | null = null;
  paquetes: { [tipo: string]: PaquetePrecio[] } = {};
  canales: { [canal: string]: number | null } = {};
  cargando = true;
  guardando = false;
  error: string | null = null;
  actualizado: string | null = null;

  constructor(private readonly cobro: CobroService, private readonly toastr: ToastrService, private readonly translate: TranslateService, private readonly sanitizer: DomSanitizer) {}

  ngOnInit(): void {
    this.cobro.parametros().subscribe({
      next: (r) => { this.cargar(r.data); this.cargando = false; },
      error: (e) => { this.cargando = false; this.error = (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('cobro.params.error'); },
    });
  }

  private cargar(p: ParametrosCobro): void {
    this.diasGracia = p.diasGraciaDefecto;
    this.diasAviso = p.diasAvisoSuspension;
    this.diasGraciaAuto = p.diasGraciaAutomatico ?? null;
    this.cargoInicio = p.cargoInicioCOP ? p.cargoInicioCOP : null;
    this.recordatorios = !!p.recordatorios?.activo;
    this.agradecimiento = !!p.agradecimiento?.activo;
    this.escalones = {};
    for (const e of ESCALONES) this.escalones[e] = { priceUSD: p.escalones?.[e]?.priceUSD ?? null, maxSalesCOP: p.escalones?.[e]?.maxSalesCOP ?? null };
    this.paquetes = {};
    for (const t of TIPOS) this.paquetes[t] = (p.paquetes?.[t] || []).map((x) => ({ ...x }));
    this.canales = {};
    for (const c of CANALES) this.canales[c] = p.canales?.[c] ? p.canales[c].precioMensualCOP : null;
    this.actualizado = p.actualizadoEn ? `${p.actualizadoPor || ''} · ${new Date(p.actualizadoEn).toLocaleString('es-CO')}` : null;
  }

  agregar(tipo: string): void {
    this.paquetes[tipo].push({ id: '', nombre: '', cantidad: 1, precioCOP: 0 });
  }

  quitar(tipo: string, i: number): void { this.paquetes[tipo].splice(i, 1); }

  guardar(): void {
    const paquetes: { [t: string]: PaquetePrecio[] } = {};
    for (const t of TIPOS) if (this.paquetes[t].length) paquetes[t] = this.paquetes[t];
    const canales: { [c: string]: { precioMensualCOP: number } } = {};
    for (const c of CANALES) if (this.canales[c] !== null && this.canales[c] !== undefined && `${this.canales[c]}` !== '') canales[c] = { precioMensualCOP: Number(this.canales[c]) };
    const cuerpo: any = { paquetes, canales };
    if (this.diasGracia !== null && `${this.diasGracia}` !== '') cuerpo.diasGraciaDefecto = Number(this.diasGracia);
    if (this.diasAviso !== null && `${this.diasAviso}` !== '') cuerpo.diasAvisoSuspension = Number(this.diasAviso);
    if (this.diasGraciaAuto !== null && `${this.diasGraciaAuto}` !== '') cuerpo.diasGraciaAutomatico = Number(this.diasGraciaAuto);
    if (this.cargoInicio) cuerpo.cargoInicioCOP = Number(this.cargoInicio);
    cuerpo.recordatorios = { activo: this.recordatorios };
    cuerpo.agradecimiento = { activo: this.agradecimiento };
    const escalones: any = {};
    for (const e of ESCALONES) {
      const v: any = {};
      if (this.escalones[e].priceUSD) v.priceUSD = Number(this.escalones[e].priceUSD);
      if (this.escalones[e].maxSalesCOP) v.maxSalesCOP = Number(this.escalones[e].maxSalesCOP);
      if (Object.keys(v).length) escalones[e] = v;
    }
    if (Object.keys(escalones).length) cuerpo.escalones = escalones;
    this.guardando = true;
    this.error = null;
    this.cobro.guardarParametros(cuerpo).subscribe({
      next: (r) => { this.guardando = false; this.cargar(r.data); this.toastr.success(this.translate.instant('cobro.params.guardado')); },
      error: (e) => { this.guardando = false; this.error = (typeof e?.error?.error === 'string' && e.error.error) || this.translate.instant('cobro.params.errorGuardar'); },
    });
  }

  ver(etapa: EtapaRecordatorio): void {
    this.cobro.vistaPrevia(etapa).subscribe({
      // El HTML lo arma el servidor con datos de ejemplo y escapa todo lo que viene de datos; se muestra aislado.
      next: (r) => (this.previa = { etapa, asunto: r.data.asunto, html: this.sanitizer.bypassSecurityTrustHtml(r.data.html) }),
      error: () => this.toastr.error(this.translate.instant('cobro.params.errorPrevia')),
    });
  }
}
