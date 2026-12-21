import { Component, EventEmitter, Input, OnDestroy, Output, ViewChild } from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { CompanyFeaturesService } from '../../../shared/services/company-features.service';
import { DianInvoiceService } from './dian-invoice.service';
import { InvoiceCustomerPickerComponent } from './invoice-customer-picker.component';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';
import { DianExtraService } from '../dian-extra.service';
import { CHARGE_REASONS, CREDIT_TERM_OPTIONS, daysUntilDue, dueDateFromDays, FiscalAdjustments, invoiceTotals, ManualInvoice, ManualInvoiceItem, MAX_CREDIT_DAYS, PAYMENT_METHODS, RETENTION_LABELS, RetentionType, todayInColombia, UNIT_OPTIONS, HowToPayOptions } from './invoice-composer.models';

@Component({
  selector: 'app-manual-invoice-form',
  templateUrl: './manual-invoice-form.component.html',
  styleUrls: ['./invoice-composer.component.scss'],
})
export class ManualInvoiceFormComponent implements OnDestroy {
  @Input() disabled = false;
  @Input() companyId = '';
  @Output() review = new EventEmitter<ManualInvoice>();
  @Output() saveDraft = new EventEmitter<ManualInvoice>();
  @Output() edited = new EventEmitter<void>();
  @ViewChild(InvoiceCustomerPickerComponent) customerPicker?: InvoiceCustomerPickerComponent;
  paymentMethods = PAYMENT_METHODS;
  readonly unitOptions = UNIT_OPTIONS;
  readonly chargeReasons = CHARGE_REASONS;
  readonly retentionTypes: RetentionType[] = ['reteFuente', 'reteIva', 'reteIca'];
  readonly retentionLabels = RETENTION_LABELS;
  /** FE-19: panel de ajustes fiscales abierto o cerrado. */
  adjustmentsOpen = false;
  /** FE-08: retenciones de la última factura del cliente, para ofrecerlas (nunca se aplican solas). */
  suggestedRetentions: { type: RetentionType; percent: number }[] = [];
  private suggestionFor = '';
  private suggestion?: Subscription;
  readonly paymentIcons: Record<string, string> = { '10': 'pi-money-bill', '42': 'pi-building', '47': 'pi-arrow-right-arrow-left', '48': 'pi-credit-card', '49': 'pi-credit-card' };
  attempted = false;
  readonly termOptions = CREDIT_TERM_OPTIONS;
  readonly maxCreditDays = MAX_CREDIT_DAYS;
  /** Medio de pago que se precargó con el de la última factura del cliente (D-623); '' si lo eligió la persona. */
  recalledMethod = '';
  // IVA que el formulario sugirió por línea (D-623). No es parte del valor del formulario: no viaja al servidor.
  private suggestedTax = new WeakMap<AbstractControl, number>();
  private recalledFor = '';
  private recall?: Subscription;
  form = this.fb.group({
    customerId: ['', Validators.required], billingProfile: [-1], addressIndex: [null],
    items: this.fb.array([this.createItem()]),
    payment: this.fb.group({ meansId: ['1', Validators.required], meansCode: ['', Validators.required], dueDate: [''] }),
    // FE-08 / FE-19: todo opcional; vacío = la factura sale como siempre.
    adjustments: this.fb.group({
      pricesIncludeTax: [false],
      globalDiscountPercent: [null as number | null, [Validators.min(0), Validators.max(99.99), Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
      reteFuente: [null as number | null, [Validators.min(0), Validators.max(100), Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
      reteIva: [null as number | null, [Validators.min(0), Validators.max(100), Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
      reteIca: [null as number | null, [Validators.min(0), Validators.max(100), Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
      prepaidAmount: [null as number | null, [Validators.min(0), Validators.max(1000000000)]],
      chargeReason: ['Transporte'], chargeAmount: [null as number | null, [Validators.min(0), Validators.max(1000000000)]],
      exportOn: [false], exportCurrency: ['USD'], exportRate: [null as number | null], exportCountry: [''],
      // FE-19 (ticket 1278)
      copyEmails: [''], seller: [''], costCenter: [''], numberingKey: ['main'], mixedOn: [false], mixed: this.fb.array([] as any[]),
      // Ticket 1732: null = las marcadas en Formas de pago; la persona puede cambiarlas en esta factura.
      howToPay: [null as { methods: string[]; online: boolean } | null],
    }),
  });
  private changes: Subscription = this.form.valueChanges.subscribe(() => this.edited.emit());
  /** Resoluciones vigentes entre las que se puede elegir (solo se ofrece cuando hay más de una). */
  numberings: { key: string; prefix: string; resolutionNumber: string; remaining: number }[] = [];
  payOptions: HowToPayOptions | null = null;
  readonly mixedMethods = ['10', '42', '47', '48', '49'];
  constructor(private fb: FormBuilder, private invoices: DianInvoiceService, private features: CompanyFeaturesService, private extra: DianExtraService, private translate: TranslateService) {
    this.invoices.howToPay().subscribe({ next: (o) => { this.payOptions = o; }, error: () => {} });
    this.extra.readiness().subscribe({ next: (r) => { this.numberings = r.numberings || []; }, error: () => {} });
  }
  /** Ticket 1278: guarda lo que hay en el formulario como plantilla recurrente (por defecto deja un borrador cada vez). */
  async repeatInvoice(): Promise<void> {
    const raw = this.form.getRawValue() as any; const t = (k: string) => this.translate.instant('facturacionElectronica.recurrentes.' + k);
    const credit = raw.payment.meansId === '2';
    if (!raw.customerId || !this.lineValues().length || !raw.payment.meansCode || this.items.controls.some(i => i.invalid)) { Swal.fire({ icon: 'info', title: t('repetirInvalida') }); return; }
    const dias = credit ? this.creditDays : null;
    const today = todayInColombia();
    const r = await Swal.fire({ title: t('repetir'), showCancelButton: true, confirmButtonText: t('repetirGuardar'), cancelButtonText: t('cancelar'), focusConfirm: false,
      html: `<div style="text-align:left;display:grid;gap:8px"><label>${t('repetirNombre')}<input id="rc-n" class="swal2-input" maxlength="100" style="margin:4px 0 0;width:100%"></label>`
        + `<label>${t('repetirFrecuencia')}<select id="rc-f" class="swal2-select" style="margin:4px 0 0;width:100%"><option value="weekly">${t('f.weekly')}</option><option value="monthly" selected>${t('f.monthly')}</option><option value="quarterly">${t('f.quarterly')}</option><option value="yearly">${t('f.yearly')}</option></select></label>`
        + `<label>${t('repetirFecha')}<input id="rc-d" type="date" class="swal2-input" min="${today}" value="${today}" style="margin:4px 0 0;width:100%"></label>`
        + `<label>${t('repetirModo')}<select id="rc-m" class="swal2-select" style="margin:4px 0 0;width:100%"><option value="draft" selected>${t('m.draft')}</option><option value="auto">${t('m.auto')}</option></select></label></div>`,
      preConfirm: () => ({ name: (document.getElementById('rc-n') as HTMLInputElement).value.trim(), frequency: (document.getElementById('rc-f') as HTMLSelectElement).value,
        nextRunDate: (document.getElementById('rc-d') as HTMLInputElement).value, mode: (document.getElementById('rc-m') as HTMLSelectElement).value }) });
    if (!r.isConfirmed || !r.value) return;
    if (credit && !(dias && dias >= 1 && dias <= 365)) { Swal.fire({ icon: 'info', title: t('repetirErrorPlazo') }); return; }
    const adj = this.adjustmentsValue();
    const invoice = { customerId: raw.customerId, billingProfile: raw.billingProfile, addressIndex: raw.addressIndex, items: this.lineValues(),
      payment: { meansId: raw.payment.meansId, meansCode: raw.payment.meansCode, ...(credit ? { dueDays: dias } : {}) } };
    this.extra.recurringCreate({ ...r.value, template: { invoice, ...(adj ? { adjustments: adj } : {}) } }).subscribe({
      next: () => Swal.fire({ icon: 'success', title: t('repetirListo') }),
      error: (e) => Swal.fire({ icon: 'error', title: e?.error?.message || t('errorAccion') }) });
  }
  get mixed(): FormArray { return this.form.get('adjustments.mixed') as FormArray; }
  addMixed(): void { if (this.mixed.length < 5) this.mixed.push(this.fb.group({ meansCode: ['10'], amount: [null as number | null, [Validators.min(0.01)]] })); }
  removeMixed(i: number): void { this.mixed.removeAt(i); }
  toggleMixed(): void { if (this.form.get('adjustments.mixedOn')?.value && this.mixed.length < 2) { this.mixed.clear(); this.addMixed(); this.addMixed(); } }
  /** Bandera `facturaFormularioMejorado` (D-623 fase 1): plazo en días, IVA sugerido y medio de pago recordado. */
  get improved(): boolean { return this.features.isEnabled('facturaFormularioMejorado'); }
  get items(): FormArray { return this.form.get('items') as FormArray; }
  get totals() { return invoiceTotals(this.lineValues(), this.adjustmentsValue()); }
  lineTotal(index: number): number { return invoiceTotals([this.lineValues()[index]]).total; }
  lineDiscount(index: number): number { return invoiceTotals([this.lineValues()[index]]).discount; }
  /** Líneas como las ve el servidor: el tipo de impuesto sale de la lista de IVA y, si los valores incluyen IVA, se les quita. */
  lineValues(): ManualInvoiceItem[] {
    const includes = !!this.form.get('adjustments.pricesIncludeTax')?.value;
    return this.items.getRawValue().map((raw: any) => {
      const special = raw.taxRate === 'excluido' || raw.taxRate === 'inc';
      const rate = special ? 0 : Number(raw.taxRate) || 0;
      const price = Number(raw.unitPrice) || 0;
      const line: ManualInvoiceItem = { description: raw.description, reference: raw.reference, quantity: Number(raw.quantity), taxRate: rate,
        unitPrice: includes && !special ? Math.round(price / (1 + rate / 100) * 100) / 100 : price,
        discountPercent: Number(raw.discountPercent) || 0 };
      if (special) { line.taxType = raw.taxRate; if (raw.taxRate === 'inc') line.incRate = Number(raw.incRate) || 0; }
      if (raw.unitCode && raw.unitCode !== 'EA') line.unitCode = raw.unitCode;
      return line;
    });
  }
  /** Los ajustes del formulario con la forma que recibe el servidor; undefined si no hay ninguno. */
  adjustmentsValue(): FiscalAdjustments | undefined {
    const v: any = this.form.get('adjustments')?.getRawValue() || {};
    const out: FiscalAdjustments = {};
    const num = (x: unknown) => (x === null || x === undefined || x === '' ? null : Number(x));
    const retentions = this.retentionTypes.map(type => ({ type, percent: num(v[type]) })).filter(r => r.percent !== null && (r.percent as number) > 0) as { type: RetentionType; percent: number }[];
    if (retentions.length) out.retentions = retentions;
    if (num(v.prepaidAmount)) out.prepaid = [{ id: 'ANT-1', amount: num(v.prepaidAmount) as number }];
    if (num(v.globalDiscountPercent)) out.globalDiscountPercent = num(v.globalDiscountPercent) as number;
    if (num(v.chargeAmount)) out.charge = { reason: v.chargeReason, amount: num(v.chargeAmount) as number };
    if (v.exportOn) out.export = { currency: String(v.exportCurrency || '').toUpperCase(), rate: num(v.exportRate) as number, countryCode: String(v.exportCountry || '').toUpperCase() };
    // FE-19 (ticket 1278)
    const copias = String(v.copyEmails || '').split(/[,;\s]+/).map((x: string) => x.trim()).filter(Boolean);
    if (copias.length) out.copyEmails = copias;
    if (String(v.seller || '').trim()) out.seller = String(v.seller).trim();
    if (String(v.costCenter || '').trim()) out.costCenter = String(v.costCenter).trim();
    if (v.numberingKey && v.numberingKey !== 'main') out.numberingKey = v.numberingKey;
    if (v.mixedOn && Array.isArray(v.mixed) && v.mixed.length >= 2) out.payments = v.mixed.map((p: any) => ({ meansCode: p.meansCode, amount: Number(p.amount) }));
    if (v.howToPay && this.isCredit) out.howToPay = v.howToPay;
    return Object.keys(out).length ? out : undefined;
  }
  /** FE-19: cuántos ajustes hay activos (para el aviso del panel cerrado). */
  get adjustmentsCount(): number {
    const a = this.adjustmentsValue() || {};
    return Object.keys(a).filter((k) => k !== 'howToPay').length + (this.form.get('adjustments.pricesIncludeTax')?.value ? 1 : 0);
  }
  taxChoiceIs(item: AbstractControl, value: string): boolean { return item.get('taxRate')?.value === value; }
  applySuggestedRetentions(): void {
    for (const r of this.suggestedRetentions) this.form.get('adjustments.' + r.type)?.setValue(r.percent);
    this.suggestedRetentions = []; this.form.get('adjustments')?.markAsDirty();
  }
  private suggestRetentions(customerId: string): void {
    if (!this.improved || customerId === this.suggestionFor) return;
    this.suggestionFor = customerId; this.suggestion?.unsubscribe(); this.suggestedRetentions = [];
    this.suggestion = this.invoices.suggestedRetentions(customerId).subscribe({
      next: ({ retentions }) => { if (this.form.get('customerId')?.value === customerId) this.suggestedRetentions = retentions || []; },
      error: () => { /* Solo es una ayuda. */ },
    });
  }
  get customerDone(): boolean { return !!this.form.get('customerId')?.value; }
  get itemsDone(): boolean { return this.items.length > 0 && this.items.controls.every(item => item.valid) && this.totals.total > 0; }
  get paymentDone(): boolean { return !!this.form.get('payment')?.valid; }
  get isCredit(): boolean { return this.form.get('payment.meansId')?.value === '2'; }
  get meansCode(): string { return String(this.form.get('payment.meansCode')?.value || ''); }
  setMeans(meansId: '1' | '2'): void {
    if (this.disabled) return;
    this.form.get('payment.meansId')?.setValue(meansId);
    this.form.get('payment.meansId')?.markAsTouched();
    this.changePayment();
  }
  /** Lo que se ofrece en esta factura: lo que la persona cambió o, si no, lo marcado en Formas de pago. */
  get offered(): { methods: string[]; online: boolean } {
    const elegido = this.form.get('adjustments.howToPay')?.value;
    return elegido || { methods: (this.payOptions?.metodos || []).filter((m) => m.enFacturas).map((m) => m.id), online: !!this.payOptions?.enLinea && !!this.payOptions?.pasarelas.length };
  }
  get gatewayNames(): string { return (this.payOptions?.pasarelas || []).map((p) => p.nombre).join(', '); }
  toggleOffered(id: string): void {
    if (this.disabled) return;
    const o = this.offered; const methods = o.methods.includes(id) ? o.methods.filter((x) => x !== id) : [...o.methods, id];
    this.form.get('adjustments.howToPay')?.setValue({ ...o, methods });
    const code = this.payOptions?.metodos.find((m) => m.id === methods[0])?.codigoDian;
    if (!this.meansCode && code) this.setMethod(code);
  }
  toggleOnline(): void { if (!this.disabled) this.form.get('adjustments.howToPay')?.setValue({ ...this.offered, online: !this.offered.online }); }
  setMethod(code: string): void {
    if (this.disabled) return;
    const control = this.form.get('payment.meansCode');
    control?.setValue(code); control?.markAsTouched();
    this.recalledMethod = '';
  }
  get minDate(): string { return todayInColombia(); }
  /** Días de plazo que corresponden al vencimiento escrito (null si no hay o ya pasó). */
  get creditDays(): number | null { return daysUntilDue(this.form.get('payment.dueDate')?.value); }
  /** 'DD/MM/AAAA' del vencimiento, sin pasar por la zona horaria del navegador. */
  get dueDateLabel(): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(this.form.get('payment.dueDate')?.value || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }
  get dueDateExpired(): boolean {
    const due = String(this.form.get('payment.dueDate')?.value || '');
    return this.improved && this.isCredit && !!due && due < this.minDate;
  }
  /** Plazo rápido (30, 60, 90) o escrito a mano: calcula el vencimiento con la fecha de hoy en Colombia. */
  setCreditDays(days: unknown): void {
    if (this.disabled) return;
    const control = this.form.get('payment.dueDate');
    control?.setValue(dueDateFromDays(days)); control?.markAsDirty(); control?.markAsTouched();
  }
  private notPast = (control: AbstractControl): ValidationErrors | null => {
    const due = String(control.value || '');
    return due && due < todayInColombia() ? { past: true } : null;
  };
  /** Sugiere el IVA de la última línea con IVA de esta factura; la persona lo puede cambiar. */
  taxSuggested(item: AbstractControl): boolean {
    const suggested = this.suggestedTax.get(item);
    return suggested !== undefined && item.get('taxRate')?.value === suggested;
  }
  clearSuggestion(item: AbstractControl): void { this.suggestedTax.delete(item); }
  createItem() {
    return this.fb.group({
      description: ['', [Validators.required, Validators.maxLength(300)]], reference: ['', Validators.maxLength(50)],
      quantity: [1, [Validators.required, Validators.min(0.001), Validators.max(1000000)]],
      unitPrice: [null as number | null, [Validators.required, Validators.min(0.01), Validators.max(1000000000)]], taxRate: [null as number | string | null, Validators.required],
      incRate: [null as number | null, [Validators.min(0.01), Validators.max(100)]], unitCode: ['EA'],
      discountPercent: [0, [Validators.required, Validators.min(0), Validators.max(99.99), Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    });
  }
  chooseCustomer(customer: { customerId: string; billingProfile: number; addressIndex?: number } | null): void {
    this.form.patchValue({ customerId: customer?.customerId || '', billingProfile: customer?.billingProfile ?? -1, addressIndex: customer?.addressIndex ?? null });
    if (customer?.customerId) { this.recallPaymentMethod(customer.customerId); this.suggestRetentions(customer.customerId); }
    else { this.dropRecalledMethod(); this.suggestion?.unsubscribe(); this.suggestionFor = ''; this.suggestedRetentions = []; }
  }
  /** Quita el medio de pago solo si venía de la precarga (nunca el que la persona eligió) y cancela la consulta en vuelo. */
  private dropRecalledMethod(): void {
    this.recall?.unsubscribe();
    const control = this.form.get('payment.meansCode');
    if (this.recalledMethod && control?.value === this.recalledMethod) control.setValue('');
    this.recalledMethod = ''; this.recalledFor = '';
  }
  /** D-623: precarga el medio de pago de la última factura aceptada de este cliente, solo si la persona aún no eligió uno. */
  private recallPaymentMethod(customerId: string): void {
    if (!this.improved || this.disabled || customerId === this.recalledFor) return;
    const control = this.form.get('payment.meansCode');
    const autoFilled = !!this.recalledMethod && control?.value === this.recalledMethod;
    this.recalledFor = customerId;
    if (control?.value && !autoFilled) return;
    // El medio precargado era del cliente anterior: se quita antes de preguntar, para que ni la espera ni un error
    // (403, 429, tiempo agotado) dejen el medio de otro cliente con el aviso «recordado».
    this.dropRecalledMethod(); this.recalledFor = customerId;
    this.recall = this.invoices.lastPaymentMethod(customerId).subscribe({
      next: ({ meansCode }) => {
        if (this.form.get('customerId')?.value !== customerId) return;
        const current = control?.value;
        if (current && !(this.recalledMethod && current === this.recalledMethod)) return;
        const known = this.paymentMethods.some(method => method.code === meansCode);
        control?.setValue(known ? meansCode : '');
        this.recalledMethod = known ? String(meansCode) : '';
      },
      error: () => { /* Solo es una ayuda: el medio ya quedó vacío y obligatorio, y la persona lo elige. */ },
    });
  }
  addItem(): void {
    if (this.disabled || this.items.length >= 100) return;
    const item = this.createItem();
    if (this.improved) {
      const last = [...this.items.controls].reverse().map(line => line.get('taxRate')?.value).find(rate => [0, 5, 19].includes(rate));
      if (last !== undefined) { item.patchValue({ taxRate: last }, { emitEvent: false }); this.suggestedTax.set(item, last); }
    }
    this.items.push(item);
  }
  removeItem(index: number): void { if (!this.disabled && this.items.length > 1) this.items.removeAt(index); }
  changePayment(): void {
    const control = this.form.get('payment.dueDate');
    const credit = this.form.get('payment.meansId')?.value === '2';
    control?.setValidators(credit ? (this.improved ? [Validators.required, this.notPast] : [Validators.required]) : []);
    if (!credit) control?.setValue('');
    control?.updateValueAndValidity();
  }
  invalid(path: string): boolean {
    const control = this.form.get(path);
    return !!(control?.invalid && (control.touched || this.attempted));
  }
  /** Lo que se manda al servidor: líneas con su tipo de impuesto y los ajustes en su forma final. */
  payload(): ManualInvoice {
    const raw: any = this.form.getRawValue();
    return { customerId: raw.customerId, billingProfile: raw.billingProfile, addressIndex: raw.addressIndex ?? undefined,
      items: this.lineValues(), payment: raw.payment, ...(this.adjustmentsValue() ? { adjustments: this.adjustmentsValue() } : {}) };
  }
  reviewInvoice(): void {
    this.attempted = true; this.form.markAllAsTouched();
    if (this.disabled || this.form.invalid) return;
    this.review.emit(this.payload());
  }
  storeDraft(): void {
    if (!this.disabled) this.saveDraft.emit(this.payload());
  }
  restoreDraft(value: ManualInvoice): void {
    this.attempted = false; this.recall?.unsubscribe(); this.recalledFor = ''; this.recalledMethod = '';
    this.items.clear({emitEvent: false});
    for (const line of value.items?.length ? value.items : [{}]) {
      const item = this.createItem(); const l: any = line;
      item.patchValue({ ...l, taxRate: l.taxType === 'excluido' || l.taxType === 'inc' ? l.taxType : l.taxRate, incRate: l.incRate ?? null, unitCode: l.unitCode || 'EA' }, {emitEvent: false}); this.items.push(item, {emitEvent: false});
    }
    const { adjustments, ...rest } = value as any;
    this.form.patchValue(rest, {emitEvent: false});
    this.mixed.clear(); (this.form.get('adjustments') as any)?.reset({ pricesIncludeTax: false, chargeReason: 'Transporte', exportOn: false, exportCurrency: 'USD', numberingKey: 'main', mixedOn: false }, {emitEvent: false});
    if (adjustments) {
      const a: any = {};
      for (const r of adjustments.retentions || []) a[r.type] = r.percent;
      if (adjustments.prepaid?.length) a.prepaidAmount = adjustments.prepaid.reduce((t: number, p: any) => t + (Number(p.amount) || 0), 0);
      if (adjustments.globalDiscountPercent != null) a.globalDiscountPercent = adjustments.globalDiscountPercent;
      if (adjustments.charge) { a.chargeReason = adjustments.charge.reason; a.chargeAmount = adjustments.charge.amount; }
      if (adjustments.copyEmails?.length) a.copyEmails = adjustments.copyEmails.join(', ');
      if (adjustments.howToPay) a.howToPay = adjustments.howToPay;
      if (adjustments.seller) a.seller = adjustments.seller;
      if (adjustments.costCenter) a.costCenter = adjustments.costCenter;
      if (adjustments.numberingKey) a.numberingKey = adjustments.numberingKey;
      if (adjustments.payments?.length) { a.mixedOn = true; this.mixed.clear(); for (const p of adjustments.payments) this.mixed.push(this.fb.group({ meansCode: [p.meansCode], amount: [p.amount, [Validators.min(0.01)]] })); }
      if (adjustments.export) { a.exportOn = true; a.exportCurrency = adjustments.export.currency; a.exportRate = adjustments.export.rate; a.exportCountry = adjustments.export.countryCode; }
      this.form.get('adjustments')?.patchValue(a, {emitEvent: false});
      this.adjustmentsOpen = Object.keys(a).some((k) => k !== 'howToPay');
    }
    this.changePayment(); this.form.markAsPristine();
    if (this.customerPicker) {
      this.customerPicker.reset();
      if (value.customerId) {
        this.customerPicker.billingProfile = value.billingProfile;
        this.customerPicker.addressIndex = value.addressIndex ?? undefined;
        this.customerPicker.refresh(value.customerId, true);
      }
    }
  }
  resetDraft(): void {
    this.attempted = false; this.customerPicker?.reset();
    this.recall?.unsubscribe(); this.recalledFor = ''; this.recalledMethod = '';
    this.items.clear(); this.items.push(this.createItem());
    this.form.reset({ customerId: '', billingProfile: -1, addressIndex: null, payment: { meansId: '1', meansCode: '', dueDate: '' }, adjustments: { pricesIncludeTax: false, chargeReason: 'Transporte', exportOn: false, exportCurrency: 'USD', numberingKey: 'main', mixedOn: false } });
    this.mixed.clear();
    this.suggestion?.unsubscribe(); this.suggestionFor = ''; this.suggestedRetentions = []; this.adjustmentsOpen = false;
    this.items.at(0).patchValue({ quantity: 1, reference: '', discountPercent: 0, unitCode: 'EA' });
    this.changePayment();
  }
  ngOnDestroy(): void { this.changes.unsubscribe(); this.recall?.unsubscribe(); this.suggestion?.unsubscribe(); }
}
