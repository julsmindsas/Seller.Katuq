import { CommonModule, formatDate } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { catchError, finalize, Observable, of, Subject, switchMap, takeUntil, tap } from 'rxjs';
import Swal from 'sweetalert2';
import { MePlataforma } from '../../../../components/plataforma/plataforma.tipos';
import { CampaignScheduleComponent, CampaignStepsComponent, confirmCampaignCancellation } from '../campaign-controls';
import { VisorImagenModule } from '../../../../shared/components/visor-imagen/visor-imagen.module';
import {
  appLabels, AudienceOptions, CampaignDraft, CampaignPreview, categoryLabels,
  MobileCampaign, MobileCampaignsService, Reach, scopeLabels, statusLabels, systemLabels,
} from '../../services/mobile-campaigns.service';

interface Photo {
  id: string;
  alt: FormControl<string>;
  source?: string;
  file?: File;
  error?: string;
  loading?: boolean;
}

@Component({
  standalone: true, imports: [CommonModule, RouterModule, ReactiveFormsModule, CampaignStepsComponent, CampaignScheduleComponent, VisorImagenModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mobile-campaign.component.html',
  styleUrls: ['./mobile-campaigns.component.scss'],
})
export class MobileCampaignComponent implements OnInit, OnDestroy {
  access: MePlataforma | null = this.route.snapshot.data['access'];
  get operator(): boolean { return this.access?.esOperador === true; }
  get canDispatch(): boolean { return this.operator && this.access.banderas?.['mobileCampaignsDispatchEnabled'] === true; }
  readonly apps = appLabels;
  readonly systems = systemLabels;
  readonly appKeys = ['delivery', 'gestion'] as const;
  readonly platformKeys = ['android', 'ios'] as const;
  readonly scopes = scopeLabels;
  readonly categories = categoryLabels;
  readonly states = statusLabels;
  readonly actions = { create: 'Creada', edit: 'Editada', preview: 'Revisada', confirm: 'Confirmada', test: 'Prueba confirmada', cancel: 'Cancelada' };
  readonly exclusions = { consent: 'Sin autorización', permission: 'Sin permiso del equipo', session: 'Sesión no válida', duplicate: 'Duplicada', version: 'Versión de la app no compatible' };
  readonly content = [
    { key: 'name', label: 'Nombre interno', limit: 70 },
    { key: 'title', label: 'Título del aviso', limit: 50 },
    { key: 'body', label: 'Mensaje', limit: 150 },
  ] as const;

  readonly audience = this.fb.nonNullable.group({
    category: 'news' as CampaignDraft['category'],
    apps: this.fb.nonNullable.control<CampaignDraft['apps']>([]),
    platforms: this.fb.nonNullable.control<CampaignDraft['platforms']>([]),
    scope: 'company' as CampaignDraft['audience']['scope'], companyId: '', plan: '', account: '',
  });
  readonly form = this.fb.nonNullable.group({
    audience: this.audience, name: '', title: '', body: '', text: '', conditions: '',
    descriptions: this.fb.nonNullable.array<string>([]),
    mode: 'ya' as 'ya' | 'programar', date: '',
  });
  readonly controls = this.form.controls;
  readonly approved = this.fb.nonNullable.control(false);
  readonly general = this.fb.nonNullable.control(false);
  campaign: MobileCampaign | null = null;
  options: AudienceOptions | null = null;
  loadingOptions = false;
  reach: Reach | null = null;
  preview: CampaignPreview | null = null;
  previewGroup = '';
  view: 'Aviso' | 'Detalle' | 'Campana' = 'Aviso';
  readonly views = ['Aviso', 'Detalle', 'Campana'] as const;
  readonly today = new Date();
  photos: Photo[] = [];
  gallery: { sources: string[]; index: number } | null = null;
  photoError = '';
  legacy = false;
  step = 0;
  busy = false;
  message = '';
  error = '';
  estimationError = '';
  refreshRequired = false;

  private readonly end = new Subject<void>();
  private readonly reload = new Subject<void>();
  private readonly estimate = new Subject<CampaignDraft | null>();
  private readonly choices = new Subject<void>();
  private creationKey: string;
  private confirmKey: string;

  constructor(readonly route: ActivatedRoute, private fb: FormBuilder, private cd: ChangeDetectorRef,
              private service: MobileCampaignsService) {}

  ngOnInit(): void {
    if (!this.access) return;
    if (this.operator) {
      this.choices.pipe(
        tap(() => { this.loadingOptions = true; this.options = null; }),
        switchMap(() => {
          const { companyId, scope, apps } = this.audience.getRawValue();
          return this.service.options({ companyId, scope, app: apps.length === 1 ? apps[0] : '' }).pipe(catchError(error => {
            this.checkAccess(error);
            return of(null);
          }));
        }),
        takeUntil(this.end),
      ).subscribe(options => {
        this.options = options;
        this.loadingOptions = false;
        if (this.step) this.refreshEstimate();
        this.cd.markForCheck();
      });
      this.estimate.pipe(
        switchMap(draft => draft ? this.service.estimate(draft).pipe(catchError(error => {
          this.checkAccess(error);
          this.estimationError = 'No se pudo calcular el alcance. Revisa los filtros o vuelve a intentar.';
          return of(null);
        })) : of(null)),
        takeUntil(this.end),
      ).subscribe(value => { this.reach = value; this.cd.markForCheck(); });
      this.audience.valueChanges.pipe(takeUntil(this.end)).subscribe(() => {
        this.previewGroup = '';
        this.general.reset();
        this.refreshEstimate();
      });
      this.form.valueChanges.pipe(takeUntil(this.end)).subscribe(() => {
        this.preview = null;
        this.approved.reset();
        this.message = this.error = '';
        this.creationKey = undefined;
      });
    }
    this.route.paramMap.pipe(takeUntil(this.end)).subscribe(params => {
      if (params.get('id')) this.load(params.get('id'));
      else if (this.operator) this.edit();
    });
  }

  ngOnDestroy(): void {
    this.end.next();
    this.end.complete();
    this.photos = [];
    this.gallery = null;
  }

  private checkAccess(error: { status?: number }): boolean {
    if (error.status !== 401 && error.status !== 403) return true;
    this.access = null;
    this.end.next();
    this.step = 0;
    this.campaign = this.gallery = this.preview = this.options = null;
    this.photos = [];
    this.controls.descriptions.clear({ emitEvent: false });
    this.form.reset({}, { emitEvent: false });
    this.cd.markForCheck();
    return false;
  }

  load(id: string): void {
    if (!this.access) return;
    this.reload.next();
    this.gallery = null;
    this.photos = [];
    this.previewGroup = '';
    this.view = 'Aviso';
    this.preview = null;
    this.campaign = null;
    this.step = 0;
    this.run(this.service.detail(id), item => {
      this.campaign = item;
      this.step = 0;
      this.refreshRequired = false;
      if (this.operator && item.audience) this.hydrate(item);
    });
  }

  private hydrate(item: MobileCampaign): void {
    const { audience, apps, platforms, category, name, title, body, scheduledAt, detail } = item;
    this.legacy = !detail && apps.some(app => item.destinations[app] === 'home');
    this.controls.descriptions.clear({ emitEvent: false });
    this.photos = (detail?.images || []).map(({ id, alt }) => {
      const control = this.fb.nonNullable.control(alt);
      this.controls.descriptions.push(control, { emitEvent: false });
      return { id, alt: control };
    });
    this.form.reset({
      audience: { ...audience, apps, platforms, category }, name, title, body,
      text: detail?.text || '', conditions: detail?.conditions || '',
      descriptions: this.photos.map(p => p.alt.value),
      mode: scheduledAt ? 'programar' : 'ya',
      date: scheduledAt ? formatDate(scheduledAt, "yyyy-MM-dd'T'HH:mm", 'en-US', '-0500') : '',
    }, { emitEvent: false });
    this.photos.forEach(p => this.fetchPhoto(p));
    this.choices.next();
  }

  edit(): void {
    if (!this.operator || this.busy || this.refreshRequired) return;
    this.previewGroup = '';
    this.preview = null;
    this.step = 1;
    this.general.reset();
    this.approved.reset();
    this.message = this.error = '';
    if (!this.options) this.choices.next();
    else this.refreshEstimate();
  }

  get target() { return this.audience.getRawValue(); }

  get isGeneral(): boolean {
    const { companyId, plan, account } = this.target;
    return !companyId && !plan && !account;
  }

  get scopeError(): string {
    const { apps, scope, plan, companyId, account } = this.target;
    if ((scope === 'independent' && apps.includes('gestion')) || (scope !== 'company' && !apps.includes('delivery'))) {
      return 'Los independientes solo usan Delivery. Para incluir también Gestión elige «Comercios e independientes».';
    }
    if (scope !== 'company' && (companyId || plan)) return 'Quita los filtros de comercio y plan antes de incluir independientes.';
    if (account && !this.options?.accounts.some(a => a.id === account && apps.includes(a.app))) {
      return 'La cuenta no está disponible para estos filtros. Elige otra o quita ese filtro.';
    }
    if (companyId && !this.options?.companies.some(c => c.id === companyId)) return 'Selecciona un comercio disponible.';
    if (plan && !this.options?.plans.includes(plan)) return 'Selecciona un plan disponible.';
    return '';
  }

  get companyName(): string {
    return this.options?.companies.find(c => c.id === this.target.companyId)?.name || 'Comercio no disponible';
  }

  get accountName(): string {
    return this.options?.accounts.find(c => c.id === this.target.account)?.label || 'Cuenta no disponible';
  }

  refreshOptions(): void {
    this.choices.next();
  }

  toggle<T extends string>(control: FormControl<T[]>, key: T): void {
    const values = control.value;
    control.setValue(values.includes(key) ? values.filter(v => v !== key) : [...values, key]);
  }

  selectPlatforms(choice: CampaignDraft['platforms'][number] | 'all'): void {
    const control = this.audience.controls.platforms;
    const selected: CampaignDraft['platforms'] = choice === 'all' ? [...this.platformKeys] : [choice];
    if (control.value.length === selected.length && selected.every(os => control.value.includes(os))) return;
    control.setValue(selected);
  }

  refreshEstimate(): void {
    this.reach = null;
    this.estimationError = '';
    const { apps, platforms } = this.target;
    if (!this.options || this.scopeError || !apps.length || !platforms.length) {
      this.estimate.next(null);
      return;
    }
    // El texto se edita por separado: no se envía para cada recálculo del público.
    const { detail, ...draft } = this.draft();
    this.estimate.next({ ...draft, name: '', title: '', body: '', scheduledAt: null });
  }

  private draft(): CampaignDraft {
    const { apps, platforms, category, scope, companyId, plan, account } = this.target;
    const { name, title, body, mode, date, text, conditions } = this.form.getRawValue();
    const destinations: CampaignDraft['destinations'] = {};
    for (const app of apps) destinations[app] = this.legacy ? 'home' : 'campaign';
    return {
      apps, platforms, category, name: name.trim(), title: title.trim(), body: body.trim(), destinations,
      ...(!this.legacy && { detail: {
        text: text.trim(), ...(category === 'offers' && conditions.trim() && { conditions: conditions.trim() }),
        images: this.photos.filter(p => !!p.id).map(p => ({ id: p.id, alt: p.alt.value.trim() })),
      } }),
      audience: { scope, ...(companyId && { companyId }), ...(plan && { plan }), ...(account && { account }) },
      scheduledAt: mode === 'programar' && date ? new Date(date + ':00-05:00').toISOString() : null,
    };
  }

  get validSelection(): boolean {
    const { apps, platforms } = this.target;
    return !!this.options && !this.scopeError && !!apps.length && !!platforms.length && (!this.isGeneral || this.general.value);
  }

  get textError(): string {
    const fields: { value: string; limit: number }[] = this.content.map(({ key, limit }) => ({ value: this.controls[key].value, limit }));
    if (!this.legacy) {
      fields.push({ value: this.controls.text.value, limit: 4000 });
      if (this.target.category === 'offers') fields.push({ value: this.controls.conditions.value, limit: 800 });
      for (const photo of this.photos) fields.push({ value: photo.alt.value, limit: 160 });
    }
    for (const { value, limit } of fields) {
      if (Array.from(value).length > limit) return 'Acorta el texto para cumplir los límites.';
      if (/[<>]|https?:|www\.|mailto:|:\/\/|(?:[\p{L}\d-]+\.)+[\p{L}]{2,}\b/iu.test(value)) return 'Usa solo texto, sin enlaces ni etiquetas.';
    }
    return '';
  }

  get mediaError(): string {
    if (this.photos.some(p => p.loading)) return 'Espera a que terminen de cargar las imágenes.';
    if (this.photos.some(p => !p.source || !p.id || p.error)) return 'Reintenta la carga o quita las imágenes que fallaron.';
    if (this.photos.some(p => !p.alt.value.trim())) return 'Agrega una descripción a cada imagen.';
    return '';
  }

  get needsConditions(): boolean {
    return !!this.photos.length && this.target.category === 'offers' && !this.controls.conditions.value.trim();
  }

  get complete(): boolean {
    return !this.textError && !this.mediaError && !this.needsConditions &&
      this.content.every(f => this.controls[f.key].value.trim().length > 0);
  }

  count(value: string): number { return Array.from(value).length; }

  addPhoto(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.photos.length >= 4 || this.busy || !this.operator || this.legacy ||
        this.refreshRequired || this.step !== 2 || this.campaign?.status === 'scheduled') return;
    this.photoError = '';
    if (!['image/png', 'image/jpeg'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      this.photoError = 'Elige una imagen JPG o PNG estática de hasta 5 MB.';
      return;
    }
    // La carga solo asocia un recurso al borrador. Guardar fija el orden y las descripciones.
    const photo: Photo = { id: '', file, alt: this.fb.nonNullable.control('') };
    this.photos.push(photo);
    this.controls.descriptions.push(photo.alt);
    this.uploadPhoto(photo);
  }

  uploadPhoto(photo: Photo): void {
    if (!photo.file || !this.operator || this.busy || this.refreshRequired || this.step !== 2 ||
        this.legacy || this.campaign?.status === 'scheduled' || !this.photos.includes(photo)) return;
    photo.error = '';
    photo.loading = true;
    const initial = this.campaign ? of(this.campaign) : this.service.create(this.draft(), this.creationKey ||= crypto.randomUUID());
    this.run(initial.pipe(
      switchMap(saved => {
        this.campaign = saved;
        return this.service.uploadImage(saved.id, saved.version, photo.file);
      }),
      catchError(error => {
        photo.loading = false;
        photo.error = error.status === 413 ? 'La imagen supera el tamaño permitido.' :
          [400, 422].includes(error.status) ? 'No se pudo validar la imagen. Prueba con otro JPG o PNG estático.' :
          'La imagen no se pudo subir.';
        if ([401, 403, 409].includes(error.status)) throw error;
        return of(null);
      }),
    ), uploaded => {
      if (!uploaded) return;
      this.campaign = { ...this.campaign, version: uploaded.version };
      photo.id = uploaded.id;
      photo.file = undefined;
      this.fetchPhoto(photo);
    });
  }

  fetchPhoto(photo: Photo): void {
    if (!this.operator || !this.campaign || !photo.id || !this.photos.includes(photo)) return;
    photo.loading = true;
    photo.error = '';
    // Solo la copia verificada por el servidor; no usar el original ni el caché público de producto.
    this.service.image(this.campaign.id, photo.id).pipe(
      switchMap(file => new Observable<string>(observer => {
        const reader = new FileReader();
        reader.onload = () => { observer.next(String(reader.result)); observer.complete(); };
        reader.onerror = () => observer.error(reader.error);
        reader.readAsDataURL(file);
        return () => reader.abort();
      })),
      takeUntil(this.end), takeUntil(this.reload),
      finalize(() => { photo.loading = false; this.cd.markForCheck(); }),
    ).subscribe({
      next: source => { photo.source = source; },
      error: error => {
        if (this.checkAccess(error)) photo.error = 'No pudimos mostrar esta imagen.';
      },
    });
  }

  movePhoto(index: number, offset: -1 | 0 | 1): void {
    if (this.busy || !this.operator || this.refreshRequired || this.step !== 2) return;
    const [photo] = this.photos.splice(index, 1);
    this.controls.descriptions.removeAt(index);
    if (offset) {
      this.photos.splice(index + offset, 0, photo);
      this.controls.descriptions.insert(index + offset, photo.alt);
    }
    this.photoError = '';
  }

  enlarge(photo: Photo): void {
    const ready = this.photos.filter(p => p.source);
    if (photo.source) this.gallery = { sources: ready.map(p => p.source), index: ready.indexOf(photo) };
  }

  showDetail(): void {
    this.view = 'Detalle';
    document.getElementById('campaign-preview')?.focus();
  }

  get validDate(): boolean {
    const { mode, date } = this.form.getRawValue();
    return mode === 'ya' || (!!date && Date.parse(date + ':00-05:00') > Date.now());
  }

  go(step: number): void {
    if (this.busy || this.refreshRequired || !this.operator) return;
    if (step > 1 && !this.validSelection || step === 3 && !this.complete) return;
    this.step = step;
    this.view = step === 3 && !this.legacy ? 'Detalle' : 'Aviso';
    this.previewGroup = '';
    this.preview = null;
    this.approved.reset();
    this.message = this.error = '';
  }

  async save(review = false): Promise<void> {
    if (!this.operator || this.busy || this.refreshRequired || this.textError || this.mediaError || this.scopeError ||
        (review && !(this.complete && this.validSelection && this.validDate))) return;
    const campaign = this.campaign;
    if (campaign?.status === 'scheduled') {
      this.busy = true;
      const result = await Swal.fire({
        icon: 'warning', title: '¿Volver a borrador?',
        text: 'Al guardar los cambios se retira la programación. Tendrás que volver a confirmarla.',
        showCancelButton: true, confirmButtonText: 'Guardar cambios', cancelButtonText: 'Volver',
      });
      this.busy = false;
      this.cd.markForCheck();
      if (!result.isConfirmed) return;
    }
    const draft = this.draft();
    const save = campaign
      ? this.service.update(campaign.id, campaign.version, draft)
      : this.service.create(draft, this.creationKey ||= crypto.randomUUID());
    this.preview = null;
    this.approved.reset();
    this.run(save.pipe(
      tap(saved => {
        this.campaign = saved;
        this.message = 'Borrador guardado.';
      }),
      switchMap(saved => review ? this.service.preview(saved.id, saved.version) : of(null)),
    ), preview => {
      if (!review) {
        this.step = 0;
        this.previewGroup = '';
        return;
      }
      this.message = '';
      this.preview = preview;
      this.reach = preview;
      this.confirmKey = crypto.randomUUID();
    });
  }

  get canTest(): boolean {
    return this.canDispatch && this.preview?.testAvailable === true && this.preview.accounts === 1 &&
      this.preview.installations === 1 && this.controls.mode.value === 'ya' && !this.isGeneral;
  }

  async confirm(testOnly = false): Promise<void> {
    const preview = this.preview;
    if (testOnly && !this.canTest) return;
    if (!this.canDispatch || this.busy || !this.approved.value || !this.validSelection || !this.complete ||
        !preview?.installations || !this.campaign || this.refreshRequired) return;
    const scheduled = this.campaign.scheduledAt;
    this.busy = true;
    const result = await Swal.fire({
      icon: 'question', title: testOnly ? '¿Enviar una prueba ahora?' : scheduled ? '¿Programar esta campaña?' : '¿Enviar esta campaña ahora?',
      text: testOnly ? 'Solo al dispositivo de prueba autorizado de ' + this.companyName +
        ' en Gestión · iOS. Esta campaña quedará como prueba y no contará para el límite diario.' :
        (this.isGeneral ? 'Alcance general. ' : 'Público filtrado. ') + preview.accounts + ' cuentas por app y ' +
        preview.installations + ' instalaciones. ' + (scheduled ? formatDate(scheduled, 'dd/MM/yyyy HH:mm', 'en-US', '-0500') + ' (Colombia).' : ''),
      showCancelButton: true, confirmButtonText: testOnly ? 'Confirmar prueba' : scheduled ? 'Programar' : 'Enviar ahora',
      cancelButtonText: 'Volver', focusCancel: true,
    });
    this.busy = false;
    this.cd.markForCheck();
    if (!result.isConfirmed || this.preview !== preview || (testOnly && !this.canTest)) return;
    if (!this.validDate || !(Date.parse(preview.expiresAt) > Date.now())) {
      this.error = 'La revisión o la hora ya venció. Vuelve a revisar la campaña.';
      this.preview = null;
      return;
    }
    const { id, version } = this.campaign;
    this.run(this.service.confirm(id, version, preview.previewId, this.isGeneral, this.confirmKey, testOnly), item => {
      this.campaign = item;
      this.step = 0;
    }, true);
  }

  async cancel(): Promise<void> {
    if (!this.operator || this.busy || !this.campaign || this.refreshRequired) return;
    this.busy = true;
    const result = await confirmCampaignCancellation();
    this.busy = false;
    this.cd.markForCheck();
    if (!result.isConfirmed) return;
    const { id, version } = this.campaign;
    this.run(this.service.cancel(id, version, crypto.randomUUID()), item => { this.campaign = item; }, true);
  }

  private run<T>(request: Observable<T>, next: (result: T) => void, sending = false): void {
    this.busy = true;
    this.message = this.error = '';
    request.pipe(takeUntil(this.end), takeUntil(this.reload), finalize(() => {
      this.busy = false;
      this.cd.markForCheck();
    })).subscribe({ next, error: e => {
      if (!this.checkAccess(e)) return;
      const uncertain = sending && (!e.status || e.status >= 500);
      this.refreshRequired = uncertain || e.status === 409;
      if (uncertain) this.error = 'No pudimos confirmar el resultado. Consulta el estado antes de intentar de nuevo.';
      else if (e.status === 409) this.error = 'La campaña cambió. Actualiza el estado antes de continuar.';
      else if (e.error?.code === 'TEST_UNAVAILABLE') {
        this.preview = null;
        this.error = 'El dispositivo de prueba ya no está disponible. Comprueba sus permisos y vuelve a verificar el alcance.';
      }
      else if (e.error?.code === 'PROMOTION_REQUIRED') this.error = 'Para anunciar una oferta, elige Promociones en el paso 1.';
      else if (e.status === 400 || e.status === 422) this.error = 'Revisa los textos, los filtros y los destinos. No se admiten enlaces.';
      else this.error = 'No se pudo completar la operación. Vuelve a intentar.';
    } });
  }
}
