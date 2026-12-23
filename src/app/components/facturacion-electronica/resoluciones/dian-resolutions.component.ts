import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, OnInit, Output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { IntegrationsService } from '../../integrations/integrations.service';

/** Rango de numeración autorizado por la DIAN, tal como lo guarda el servidor. */
export interface DianRange {
  resolutionNumber: string; prefix: string; from: number | null; to: number | null; current: number | null;
  validFrom: string; validTo: string;
}
type Kind = 'pos' | 'posAdjust' | 'support' | 'supportAdjust';
interface Row { kind: Kind; box: string | null; range: DianRange | null; }

const FIELD: Record<Exclude<Kind, 'pos'>, string> = {
  posAdjust: 'posAdjustNumbering', support: 'supportNumbering', supportAdjust: 'supportAdjustNumbering',
};
const BOX_PATTERN = /^[A-Za-z0-9_-]{1,30}$/;
const empty = (): DianRange => ({ resolutionNumber: '', prefix: '', from: null, to: null, current: null, validFrom: '', validTo: '' });

/**
 * Tickets 1264 y 1272: resoluciones del tiquete POS (una por caja), del documento soporte y de sus notas de ajuste.
 * El servidor ya las leía, pero no había dónde registrarlas. Aquí solo se manda el rango que se edita; el resto de la
 * configuración de la DIAN (certificado, software, resolución de factura) no viaja ni se toca.
 */
@Component({
  selector: 'app-dian-resolutions',
  templateUrl: './dian-resolutions.component.html',
  styleUrls: ['./dian-resolutions.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DianResolutionsComponent implements OnInit {
  /** Avisa a la pantalla que lo contiene para que refresque lo que falta por habilitar. */
  @Output() saved = new EventEmitter<void>();
  loading = true; failed = false; available = false; saving = false;
  rows: Row[] = [];
  editing: Row | null = null; adding = false;
  form: DianRange = empty(); box = ''; error = '';

  constructor(private integrations: IntegrationsService, private toastr: ToastrService, private translate: TranslateService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading = true; this.failed = false;
    this.integrations.getIntegration('dian', true).subscribe({
      next: (i: any) => { this.available = !!i?.config; this.rows = this.rowsOf(i?.config || {}); this.loading = false; this.cdr.markForCheck(); },
      error: (e: any) => {
        // Sin integración DIAN guardada no es un fallo: se explica que primero va la habilitación.
        this.loading = false; this.available = false; this.failed = Number(e?.status) !== 404; this.rows = []; this.cdr.markForCheck();
      },
    });
  }

  private rowsOf(config: any): Row[] {
    const range = (r: any): DianRange | null => (r && typeof r === 'object' && r.resolutionNumber ? {
      resolutionNumber: String(r.resolutionNumber), prefix: String(r.prefix || ''), from: Number(r.from), to: Number(r.to),
      current: Number.isFinite(Number(r.current)) ? Number(r.current) : Number(r.from), validFrom: String(r.validFrom || ''), validTo: String(r.validTo || ''),
    } : null);
    const boxes = Object.keys(config.posNumbering || {}).filter((b) => BOX_PATTERN.test(b)).sort((a, b) => (a === 'default' ? -1 : b === 'default' ? 1 : a.localeCompare(b)));
    if (!boxes.includes('default')) boxes.unshift('default');
    return [
      ...boxes.map((b) => ({ kind: 'pos' as Kind, box: b, range: range((config.posNumbering || {})[b]) })),
      { kind: 'posAdjust', box: null, range: range(config.posAdjustNumbering) },
      { kind: 'support', box: null, range: range(config.supportNumbering) },
      { kind: 'supportAdjust', box: null, range: range(config.supportAdjustNumbering) },
    ];
  }

  expired(r: DianRange | null): boolean { return !!r?.validTo && r.validTo < new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10); }
  remaining(r: DianRange | null): number { return r ? Math.max(0, Number(r.to) - Number(r.current) + 1) : 0; }

  edit(row: Row): void { this.editing = row; this.adding = false; this.box = row.box || ''; this.form = row.range ? { ...row.range } : empty(); this.error = ''; }
  addBox(): void { this.editing = { kind: 'pos', box: '', range: null }; this.adding = true; this.box = ''; this.form = empty(); this.error = ''; }
  cancel(): void { this.editing = null; this.adding = false; this.error = ''; }

  private problem(): string {
    const f = this.form; const t = (k: string) => this.translate.instant(`facturacionElectronica.resoluciones.error.${k}`);
    if (this.adding && !BOX_PATTERN.test(this.box.trim())) return t('caja');
    if (this.adding && this.rows.some((r) => r.kind === 'pos' && r.box === this.box.trim())) return t('cajaRepetida');
    if (!String(f.resolutionNumber || '').trim() || !String(f.prefix || '').trim()) return t('incompleta');
    if (!/^[A-Za-z0-9]{1,6}$/.test(String(f.prefix).trim())) return t('prefijo');
    const from = Number(f.from), to = Number(f.to), current = f.current === null || (f.current as any) === '' ? from : Number(f.current);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return t('rango');
    if (!Number.isInteger(current) || current < from || current > to) return t('siguiente');
    if (!f.validFrom || !f.validTo || f.validTo < f.validFrom) return t('vigencia');
    return '';
  }

  save(): void {
    if (!this.editing || this.saving) return;
    this.error = this.problem();
    if (this.error) return;
    const f = this.form; const from = Number(f.from);
    const range = {
      resolutionNumber: String(f.resolutionNumber).trim(), prefix: String(f.prefix).trim().toUpperCase(), from, to: Number(f.to),
      current: f.current === null || (f.current as any) === '' ? from : Number(f.current), validFrom: f.validFrom, validTo: f.validTo,
    };
    const patch = this.editing.kind === 'pos'
      ? { posNumbering: { [this.adding ? this.box.trim() : (this.editing.box as string)]: range } }
      : { [FIELD[this.editing.kind]]: range };
    this.saving = true;
    this.integrations.updateIntegration('dian', patch).subscribe({
      next: () => {
        this.saving = false; this.editing = null; this.adding = false;
        this.toastr.success(this.translate.instant('facturacionElectronica.resoluciones.guardada'));
        this.saved.emit(); this.load();
      },
      error: (e: any) => {
        this.saving = false;
        this.error = e?.error?.message || e?.message || this.translate.instant('facturacionElectronica.resoluciones.error.guardar');
        this.cdr.markForCheck();
      },
    });
  }
  trackRow(_: number, r: Row): string { return `${r.kind}:${r.box || ''}`; }
}
