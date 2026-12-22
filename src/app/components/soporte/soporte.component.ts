import { Component, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { SecurityService } from '../../shared/services/security/security.service';
import { TicketsSoporteService } from '../../shared/services/soporte/tickets-soporte.service';
import Swal from 'sweetalert2';
import { Subscription, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { AlmacenServidorService } from '../../shared/services/almacen-servidor.service';
import { CATEGORIAS_TICKET, CATEGORIA_POR_DEFECTO, subcategoriasDe } from '../../shared/data/clasificacion-tickets';
import { CompanyFeaturesService } from '../../shared/services/company-features.service';
import { CentroAyudaService } from '../centro-de-ayuda/centro-ayuda.service';
import { ArticuloAyuda } from '../centro-de-ayuda/centro-ayuda.models';
import { idArticuloValido } from '../centro-de-ayuda/centro-ayuda-comun';
import { normalizarRuta } from '../centro-de-ayuda/ayuda-para-pantalla';

import { TranslateService } from '@ngx-translate/core';
@Component({
  selector: 'app-soporte',
  templateUrl: './soporte.component.html',
  styleUrls: ['./soporte.component.scss']
})
export class SoporteComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInput!: ElementRef;
  
  ticketForm: FormGroup;
  users: any[] = [];
  categories: any[] = [];
  subcategories: any[] = [];
  canales: any;
  fileBase64String: any;
  // Una sola lista para toda la evidencia: archivo y su miniatura viajan juntos,
  // así el orden y la eliminación son siempre consistentes
  archivos: { file: File; tipo: 'imagen' | 'video' | 'audio' | 'documento'; url: string; vista: SafeUrl }[] = [];
  clasOpen = false;
  // Hasta 15 MB sube por el servidor; de ahí a 50 MB, con dirección firmada (AlmacenServidorService, D-815).
  readonly MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;
  readonly DOC_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip', 'rar'];
  // Ticket 1068: audios de WhatsApp (.ogg/.opus) y otros formatos de audio.
  // Windows a veces no reporta el MIME de .opus/.ogg, por eso también se mira la extensión.
  readonly AUDIO_EXTENSIONS = ['ogg', 'opus', 'oga', 'mp3', 'm4a', 'wav', 'aac'];
  readonly VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm'];
  private readonly MIME_POR_EXTENSION: Record<string, string> = {
    ogg: 'audio/ogg', opus: 'audio/ogg', oga: 'audio/ogg', mp3: 'audio/mpeg',
    m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac',
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm'
  };
  readonly MIN_ASUNTO = 8;
  readonly MIN_DESC = 30;

  // Qué necesita el comercio; define a qué equipo llega el ticket
  readonly tiposSolicitud = [
    {
      key: 'bug', motivo: 'soporte', label: 'soporte.soporte.algoNoFunciona',
      hint: 'soporte.soporte.unErrorOAlgoQue', iconBg: '#FCE9E8', iconColor: '#C0392F'
    },
    {
      key: 'ayuda', motivo: 'soporte', label: 'soporte.soporte.necesitoAyuda',
      hint: 'soporte.soporte.unaDudaDeComoUsar', iconBg: '#EEE9FD', iconColor: '#6C4CE0'
    },
    {
      key: 'idea', motivo: 'idea', label: 'soporte.soporte.tengoUnaIdea',
      hint: 'soporte.soporte.proponUnaMejoraOFuncion', iconBg: '#E3F6EC', iconColor: '#15803D'
    }
  ];

  // Ticket 1013: categoría = sección del menú y subcategoría = módulo de esa
  // sección, la misma lista que usa la app de Soporte.
  readonly categorias = CATEGORIAS_TICKET;

  get subcategorias() {
    return subcategoriasDe(this.valor('categoria'));
  }

  readonly prioridades = [
    { valor: 'baja', label: 'soporte.soporte.baja' },
    { valor: 'media', label: 'soporte.soporte.media' },
    { valor: 'alta', label: 'soporte.soporte.alta' }
  ];

  // Pistas de redacción: marcan lo que ya cubre la descripción
  private readonly pistas = [
    { label: 'soporte.soporte.queHicisteAntes', re: /pas|clic|entr|abr|intent|cuando|al /i },
    { label: 'soporte.soporte.queEsperabas', re: /esper|deber|suponí|correcto/i },
    { label: 'soporte.soporte.queOcurrio', re: /error|no |falló|salió|apareci|mostr/i }
  ];
  isSubmitting: boolean = false;
  isDragging: boolean = false;
  selectedPriority: string = 'media'; // Default priority
  currentUser: any;
  selectedPreviewImage: string = ''; // Added for image preview modal
  selectedPreviewVideo: any = { url: '', type: '' }; // Added for video preview modal

  // Ticket 1440 (D-628, fase 2): artículos del centro de ayuda que podrían resolver lo que escribe en el asunto.
  // Solo enlaces; no cambian la validación ni el envío del ticket.
  sugerenciasAyuda: ArticuloAyuda[] = [];
  private sugerenciasAyudaSub?: Subscription;
  private precargaArticuloSub?: Subscription;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private securityService: SecurityService,
    private ticketsSoporte: TicketsSoporteService,
    private almacen: AlmacenServidorService,
    private translate: TranslateService,
    private features: CompanyFeaturesService,
    private centroAyuda: CentroAyudaService,
    private sanitizer: DomSanitizer
  ) {
    // Get currently logged in user
    this.currentUser = this.getCurrentUser();
    const today = new Date().toISOString().split('T')[0]; // Format: YYYY-MM-DD
    
    this.ticketForm = this.fb.group({
      adjuntos: [''],
      ticketComments: [''],
      canal: ['web', Validators.required],
      tienda: ['tienda web', Validators.required],
      categoria: [CATEGORIA_POR_DEFECTO.valor, Validators.required],
      subcategoria: [CATEGORIA_POR_DEFECTO.subcategorias[0].valor, Validators.required],
      // motivo conserva los valores que ya entiende Support ('soporte' | 'idea');
      // tipoSolicitud guarda el matiz que elige el comercio (bug | ayuda | idea)
      motivo: ['soporte', Validators.required],
      tipoSolicitud: ['', Validators.required],
      nombreUsuarioReporta: [this.currentUser?.name || this.currentUser?.email || '', Validators.required], // Nombre o correo del usuario logueado; editable
      fechaRegistro: [today, Validators.required],
      fechaEvento: [today, Validators.required], // Set default to today's date
      asunto: ['', [Validators.required, Validators.minLength(this.MIN_ASUNTO)]],
      descripcion: ['', [Validators.required, Validators.minLength(this.MIN_DESC)]],
      usuarioMesaAyuda: ['Pendiente', Validators.required],
      status: ['Pendiente'],
      prioridad: ['media'] // Add priority field
    });
  }

  // Get current user from localStorage/sessionStorage
  getCurrentUser(): any {
    try {
      // First try localStorage (common storage location for user data)
      const userFromLocal = localStorage.getItem('user');
      if (userFromLocal) {
        return JSON.parse(userFromLocal);
      }
      
      // If not in localStorage, try sessionStorage
      const userFromSession = sessionStorage.getItem('user');
      if (userFromSession) {
        return JSON.parse(userFromSession);
      }
      
      return null;
    } catch (error) {
      console.error('Error getting current user:', error);
      return null;
    }
  }

  ngOnInit(): void {
    // Ticket 1443: «Nueva idea» (desde Mis Ideas) llega con ?tipo=idea y deja el tipo elegido.
    const consultaInicial = this.router.parseUrl(this.router.url).queryParams;
    const tipoInicial = consultaInicial['tipo'];
    const tipo = this.tiposSolicitud.find((t) => t.key === tipoInicial);
    if (tipo) this.elegirTipo(tipo);
    this.precargarDesdeArticulo(consultaInicial['articulo']);
    // Existing code remains...
    this.users = [{
      "id": "5",
      "nombreCompleto": "Jairo Arango",
      "iniciales": "JA",
      "color": "#e11919",
      "email": "jarango@almara.com",
      "celular": "3015380656",
      "fechaCreacion": "2024-11-06T13:16:04.0316182+00:00"
    }];

    this.categories = [
      {
        "id": "6",
        "nombre": "funcionalidad katuq",
        "fechaCreacion": "2024-10-11T00:00:00",
        "descripcion": "todo lo relacionado con funcionalidad katuq",
        "subCategorias": [
          // ...existing code...
          {
            "id": "1",
            "nombre": "general",
            "fechaCreacion": "2024-10-11T00:00:00",
            "descripcion": "todo lo relacionado con el diseño y funcionalidad fisica del pos 4"
          }
        ]
      }
    ];

    this.canales = [
      // ...existing code...
    ];

    this.ticketForm.get('categoria')?.valueChanges.subscribe((selectedCategory) => {
      this.onCategoryChange(selectedCategory);
    });

    this.sugerirArticulosDeAyuda();
  }

  ngOnDestroy(): void {
    this.sugerenciasAyudaSub?.unsubscribe();
    this.precargaArticuloSub?.unsubscribe();
  }

  /**
   * Ticket 1440: «¿Te sirvió? No» → Contactar soporte llega con ?articulo=<id>. El título sale del servidor (nunca de
   * la URL) y solo se escribe en campos vacíos. Si el id no es válido o la petición falla, el formulario queda igual.
   */
  private precargarDesdeArticulo(id: unknown): void {
    if (!idArticuloValido(id) || !this.features.isEnabled('centroDeAyuda')) return;
    this.precargaArticuloSub = this.centroAyuda.articuloDeFondo(id).pipe(
      catchError(() => of(null)),
    ).subscribe((r) => {
      const articulo = r?.data;
      const titulo = String(articulo?.title || '').trim();
      if (!titulo) return;
      const asunto = this.ticketForm.get('asunto');
      const descripcion = this.ticketForm.get('descripcion');
      const enlace = `/centro-de-ayuda/articulo/${id}`;
      const ruta = normalizarRuta(Array.isArray(articulo?.routes) ? articulo?.routes[0] : '');
      let texto = this.translate.instant('soporte.soporte.leiArticuloNoResolvio', { titulo, enlace });
      if (ruta) texto += ' ' + this.translate.instant('soporte.soporte.pantallaDelArticulo', { pantalla: `/${ruta}` });
      // Sin emitir: no se vuelve a sugerir el mismo artículo que no le sirvió.
      if (asunto && !String(asunto.value || '').trim()) asunto.setValue(titulo, { emitEvent: false });
      if (descripcion && !String(descripcion.value || '').trim()) descripcion.setValue(texto);
    });
  }

  /**
   * Con la bandera `centroDeAyuda`, busca hasta 3 artículos con lo que va escribiendo en el asunto (3 letras o más,
   * con espera al escribir). Si el servidor falla o responde 403, no muestra nada y deja de buscar.
   */
  private sugerirArticulosDeAyuda(): void {
    const asunto = this.ticketForm.get('asunto');
    if (!asunto || !this.features.isEnabled('centroDeAyuda')) return;
    let disponible = true;
    this.sugerenciasAyudaSub = asunto.valueChanges.pipe(
      map((v) => String(v || '').trim()),
      debounceTime(500),
      distinctUntilChanged(),
      switchMap((q) => !disponible || q.length < 3
        ? of([] as ArticuloAyuda[])
        : this.centroAyuda.articulosDeFondo({ q, limit: 3 }).pipe(
          map((r) => (Array.isArray(r?.data) ? r.data.slice(0, 3) : [])),
          catchError(() => {
            disponible = false;
            return of([] as ArticuloAyuda[]);
          }),
        )),
    ).subscribe((lista) => (this.sugerenciasAyuda = lista));
  }

  porIdAyuda(_: number, a: ArticuloAyuda): string {
    return a.id;
  }

  // Calculate form completion percentage
  getFormProgress(): number {
    if (!this.ticketForm) return 0;
    
    const controls = this.ticketForm.controls;
    const totalControls = Object.keys(controls).length;
    let filledControls = 0;
    
    // Count filled controls
    Object.keys(controls).forEach(key => {
      const control = this.ticketForm.get(key);
      if (control && control.value !== null && control.value !== '') {
        filledControls++;
      }
    });
    
    return Math.round((filledControls / totalControls) * 100);
  }

  // Check if a field is invalid and touched
  isFieldInvalid(fieldName: string): boolean {
    const field = this.ticketForm.get(fieldName);
    return field ? (field.invalid && field.touched) : false;
  }

  // Set priority and update form value
  setPriority(priority: string): void {
    this.selectedPriority = priority;
    this.ticketForm.get('prioridad')?.setValue(priority);
  }

  onCategoryChange(selectedCategory: string) {
    // Ticket 1013: la subcategoría depende de la categoría; si la actual no es
    // de la nueva sección, se toma su primer módulo.
    const opciones = subcategoriasDe(selectedCategory);
    const actual = this.ticketForm.get('subcategoria')?.value;
    if (!opciones.some(s => s.valor === actual)) {
      this.ticketForm.get('subcategoria')?.setValue(opciones[0]?.valor ?? '');
    }
  }

  // Drag and drop functionality
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;

    if (event.dataTransfer?.files) {
      this.handleFiles(event.dataTransfer.files);
    }
  }

  // File drop handler method
  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
    
    if (event.dataTransfer?.files) {
      this.handleFiles(event.dataTransfer.files);
    }
  }

  // Todo lo que se subirá a Storage al enviar, en el orden en que se eligió
  get selectedFiles(): File[] {
    return this.archivos.map(a => a.file);
  }

  private extensionDe(file: File): string {
    const partes = file.name.split('.');
    return partes.length > 1 ? partes.pop()!.toLowerCase() : '';
  }

  private esDocumentoPermitido(file: File): boolean {
    return this.DOC_EXTENSIONS.includes(this.extensionDe(file));
  }

  handleFiles(files: FileList): void {
    if (!files || files.length === 0) {
      return;
    }

    const rechazados: string[] = [];

    for (const file of Array.from(files)) {
      const ext = this.extensionDe(file);
      const esImagen = file.type.startsWith('image/');
      // Ticket 1068: un .ogg puede llegar como video/ogg; si la extensión es de audio, es audio
      const esAudio = !esImagen && (this.AUDIO_EXTENSIONS.includes(ext) || file.type.startsWith('audio/'));
      const esVideo = !esImagen && !esAudio && (file.type.startsWith('video/') || this.VIDEO_EXTENSIONS.includes(ext));
      const esDocumento = !esImagen && !esVideo && !esAudio && this.esDocumentoPermitido(file);

      if (!esImagen && !esVideo && !esAudio && !esDocumento) {
        rechazados.push(`${file.name} (formato no permitido)`);
        continue;
      }
      if (file.size > this.MAX_FILE_SIZE_BYTES) {
        rechazados.push(`${file.name} (supera 50MB)`);
        continue;
      }

      const url = URL.createObjectURL(file);
      // objectURL es síncrono: la miniatura queda en la misma posición que el archivo
      this.archivos.push({
        file,
        tipo: esImagen ? 'imagen' : (esVideo ? 'video' : (esAudio ? 'audio' : 'documento')),
        url,
        // Angular marca las direcciones blob: como «unsafe» y la miniatura salía rota (ticket 1754).
        vista: this.sanitizer.bypassSecurityTrustUrl(url)
      });
    }

    if (rechazados.length > 0) {
      Swal.fire({
        icon: 'warning',
        title: this.translate.instant('soporte.misTickets.algunosArchivosNoSeAdjuntaron'),
        html: rechazados.map(r => `<div>${r}</div>`).join(''),
        confirmButtonText: this.translate.instant('comun.entendido')
      });
    }
  }

  onFileChange(event: any): void {
    if (event.target.files) {
      this.handleFiles(event.target.files);
      // Permite volver a elegir el mismo archivo tras quitarlo
      event.target.value = '';
    }
  }

  quitarArchivo(index: number): void {
    const [quitado] = this.archivos.splice(index, 1);
    if (quitado) {
      URL.revokeObjectURL(quitado.url);
    }
  }

  abrirArchivo(archivo: any): void {
    if (archivo?.url) {
      window.open(archivo.url, '_blank');
    }
  }

  private liberarVistasPrevias(): void {
    this.archivos.forEach(a => URL.revokeObjectURL(a.url));
  }

  formatearTamano(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // ===== Estado del formulario para la maqueta =====
  private valor(campo: string): string {
    return (this.ticketForm?.get(campo)?.value || '').toString().trim();
  }

  get tipoElegido(): string {
    return this.valor('tipoSolicitud');
  }

  get motivoOk(): boolean {
    return !!this.tipoElegido;
  }

  get asuntoOk(): boolean {
    return this.valor('asunto').length >= this.MIN_ASUNTO;
  }

  get descOk(): boolean {
    return this.valor('descripcion').length >= this.MIN_DESC;
  }

  get largoDesc(): number {
    return (this.ticketForm?.get('descripcion')?.value || '').length;
  }

  get hayArchivos(): boolean {
    return this.archivos.length > 0;
  }

  get listoParaEnviar(): boolean {
    return this.motivoOk && this.asuntoOk && this.descOk;
  }

  // El avance refleja lo que falta de verdad, no un porcentaje arbitrario
  get progreso(): number {
    const hechos = [this.motivoOk, this.asuntoOk, this.descOk, this.hayArchivos];
    return Math.round(hechos.filter(Boolean).length / hechos.length * 100);
  }

  get anilloFondo(): string {
    const parte = this.progreso / 100;
    const color = this.progreso >= 100 ? '#15803D' : '#6C4CE0';
    return this.progreso >= 100
      ? `conic-gradient(${color} 0turn, ${color} 1turn)`
      : `conic-gradient(${color} 0turn, ${color} ${parte}turn, #ECEDF3 ${parte}turn)`;
  }

  get progresoTitulo(): string {
    return this.listoParaEnviar ? this.translate.instant('soporte.soporte.listoParaEnviar') : this.translate.instant('soporte.soporte.faltaPoco');
  }

  get progresoPista(): string {
    if (this.listoParaEnviar) {
      return this.translate.instant('soporte.soporte.puedesEnviarloCuandoQuieras');
    }
    if (!this.motivoOk) {
      return this.translate.instant('soporte.soporte.eligeQueNecesitas');
    }
    return this.asuntoOk ? this.translate.instant('soporte.soporte.ampliaLaDescripcion') : this.translate.instant('soporte.soporte.escribeElAsunto');
  }

  get placeholderDescripcion(): string {
    if (this.tipoElegido === 'bug') {
      return this.translate.instant('soporte.soporte.queHicisteQueEsperabasY');
    }
    if (this.tipoElegido === 'idea') {
      return this.translate.instant('soporte.soporte.queTeGustariaPoderHacer');
    }
    return this.translate.instant('soporte.soporte.describeConDetalleLoQue');
  }

  get pistasRedaccion(): { label: string; ok: boolean }[] {
    const texto = this.valor('descripcion');
    return this.pistas.map(p => ({ label: p.label, ok: p.re.test(texto) }));
  }

  get verificaciones(): { label: string; ok: boolean }[] {
    return [
      { ok: this.motivoOk, label: this.motivoOk ? this.translate.instant('soporte.soporte.tipoDeSolicitudElegido') : this.translate.instant('soporte.soporte.eligeQueNecesitas') },
      { ok: this.asuntoOk, label: this.asuntoOk ? this.translate.instant('soporte.soporte.asuntoClaro') : this.translate.instant('soporte.soporte.asuntoMinimo', { n: this.MIN_ASUNTO }) },
      { ok: this.descOk, label: this.descOk ? this.translate.instant('soporte.soporte.descripcionConDetalle') : this.translate.instant('soporte.soporte.descripcionMinima', { n: this.MIN_DESC }) },
      { ok: this.hayArchivos, label: this.hayArchivos ? this.translate.instant('soporte.soporte.conEvidenciaAdjunta') : this.translate.instant('soporte.soporte.adjuntaEvidenciaOpcionalPeroAyuda') }
    ];
  }

  get resumenClasificacion(): string {
    const cat = this.categorias.find(c => c.valor === this.valor('categoria'))?.label || this.translate.instant('soporte.soporte.sinCategoria');
    const sub = this.subcategorias.find(s => s.valor === this.valor('subcategoria'))?.label || this.translate.instant('soporte.soporte.general');
    return `${cat} · ${sub} · ${this.eventoEsHoy ? this.translate.instant('soporte.soporte.hoyMin') : this.valor('fechaEvento')}`;
  }

  get eventoEsHoy(): boolean {
    return this.valor('fechaEvento') === new Date().toISOString().split('T')[0];
  }

  get nombreComercio(): string {
    return this.securityService.getCompanyInformationLogged()?.nombreComercio || '';
  }

  get inicialReporta(): string {
    const nombre = this.valor('nombreUsuarioReporta');
    return nombre ? nombre.trim()[0].toUpperCase() : 'U';
  }

  elegirTipo(tipo: any): void {
    this.ticketForm.patchValue({ tipoSolicitud: tipo.key, motivo: tipo.motivo });
  }

  toggleClasificacion(): void {
    this.clasOpen = !this.clasOpen;
  }

  // Reset form to initial state
  resetForm(): void {
    Swal.fire({
      title: this.translate.instant('soporte.soporte.reiniciarElFormulario'),
      text: this.translate.instant('soporte.soporte.sePerderanTodosLosDatos'),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: this.translate.instant('soporte.soporte.siReiniciar'),
      cancelButtonText: this.translate.instant('soporte.soporte.noContinuar')
    }).then((result) => {
      if (result.isConfirmed) {
        // Reset form state
        this.ticketForm.reset();
        this.liberarVistasPrevias();
        this.archivos = [];

        // Reset to defaults
        const today = new Date().toISOString().split('T')[0];
        this.ticketForm.patchValue({
          canal: 'web',
          tienda: 'tienda web',
          categoria: CATEGORIA_POR_DEFECTO.valor,
          subcategoria: CATEGORIA_POR_DEFECTO.subcategorias[0].valor,
          motivo: 'soporte',
          tipoSolicitud: '',
          nombreUsuarioReporta: this.currentUser?.name || this.currentUser?.email || '',
          fechaRegistro: today,
          fechaEvento: today,
          status: 'Pendiente',
          prioridad: 'media'
        });
      }
    });
  }

  // Cancel button functionality
  cancelForm(): void {
    Swal.fire({
      title: this.translate.instant('soporte.soporte.cancelarLaCreacionDelTicket'),
      text: this.translate.instant('soporte.soporte.perderaTodaLaInformacionIngresada'),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: this.translate.instant('soporte.soporte.siCancelar'),
      cancelButtonText: this.translate.instant('soporte.soporte.noContinuar')
    }).then((result) => {
      if (result.isConfirmed) {
        this.router.navigate(['/misTickets']);
      }
    });
  }

  // Existing methods
  // Sube imágenes, videos y documentos a Storage conservando nombre y extensión originales,
  // para que Support pueda distinguir el tipo y mostrar el nombre del archivo
  async subirImagenesAFirebase(): Promise<string[]> {
    const urls: string[] = [];

    for (const file of this.selectedFiles) {
      if (file instanceof File) {
        const url = await this.subirArchivo(file, `tickets/${Date.now()}_${this.nombreSeguroDe(file)}`);
        urls.push(url);
      }
    }

    return urls;
  }

  /** Nombre corto y seguro: el servidor recorta lo que pase de 180 caracteres y no debe perderse la extensión. */
  private nombreSeguroDe(file: File): string {
    const limpio = String(file.name || 'adjunto').replace(/[^\w.\-]+/g, '_');
    const punto = limpio.lastIndexOf('.');
    const ext = punto > 0 ? limpio.slice(punto) : '';
    return `${(punto > 0 ? limpio.slice(0, punto) : limpio).slice(0, 100)}${ext.slice(0, 12)}`;
  }

  /**
   * Sube el archivo por el servidor (almacén nuevo, D-815) y devuelve la dirección que él entrega.
   * El tipo real se conserva: si el navegador no lo reporta (.opus/.ogg en Windows) o lo da como video
   * siendo audio, se deduce por la extensión para que el audio y el video se reproduzcan.
   */
  private async subirArchivo(file: File, ruta: string): Promise<string> {
    const extension = this.extensionDe(file);
    const delNavegador = file.type || '';
    const deLaExtension = this.MIME_POR_EXTENSION[extension] || '';
    const esAudioPorExtension = this.AUDIO_EXTENSIONS.includes(extension);
    const contentType = !delNavegador || (esAudioPorExtension && !delNavegador.startsWith('audio/')) ? (deLaExtension || delNavegador) : delNavegador;
    const archivo = contentType && contentType !== file.type ? new File([file], file.name, { type: contentType }) : file;
    const guardado = await this.almacen.upload(ruta, archivo);
    return guardado.url;
  }

  async onSubmit() {
    if (this.isSubmitting) {
      return;
    }

    if (!this.ticketForm.valid) {
      // Hacer visibles los errores de todos los campos obligatorios
      this.ticketForm.markAllAsTouched();
      return;
    }

    // Empresa activa desde la fuente canónica; sin ella no se crea un ticket huérfano
    const empresa = this.securityService.getCompanyInformationLogged();
    if (!empresa?.nombreComercio) {
      Swal.fire(
        this.translate.instant('soporte.soporte.sesionIncompleta'),
        this.translate.instant('soporte.soporte.noPudimosIdentificarTuComercio'),
        'warning'
      );
      return;
    }

    this.isSubmitting = true;

    try {
      // Identidad del comercio y número visible: el mismo armado que usa "Opinar"
      const formData = await this.ticketsSoporte.preparar({
        ...this.ticketForm.getRawValue(),
        prioridad: this.selectedPriority,
        base64String: this.fileBase64String ?? ''
      }, empresa, this.currentUser);

      // Show processing indicator with progress steps
      let loadingStep = this.translate.instant('soporte.soporte.preparandoInformacion');
      let currentStep = 1;
      let totalSteps = this.selectedFiles.length > 0 ? 3 : 2;
      
      const loadingSwal = Swal.fire({
        title: this.translate.instant('soporte.soporte.procesandoTicket'),
        html: this.translate.instant('soporte.soporte.pasoDe', { actual: currentStep, total: totalSteps, paso: loadingStep }),
        allowOutsideClick: false,
        didOpen: () => {
          Swal.showLoading();
        }
      });
      
      // Process images if any
      if (this.selectedFiles && this.selectedFiles.length > 0) {
        currentStep = 2;
        loadingStep = this.translate.instant('soporte.soporte.subiendoArchivosAdjuntos');
        Swal.update({
          html: this.translate.instant('soporte.soporte.pasoDe', { actual: currentStep, total: totalSteps, paso: loadingStep })
        });
        
        const imageUrls = await this.subirImagenesAFirebase();
        formData.adjuntos = imageUrls;
      } else {
        formData.adjuntos = []; // Empty array when no images
      }
      
      // Final step - sending data
      currentStep = this.selectedFiles.length > 0 ? 3 : 2;
      loadingStep = this.translate.instant('soporte.soporte.enviandoInformacion');
      Swal.update({
        html: this.translate.instant('soporte.soporte.pasoDe', { actual: currentStep, total: totalSteps, paso: loadingStep })
      });

      // Send ticket data (el servicio avisa al equipo y a la campana del comercio)
      this.ticketsSoporte.enviar(formData, empresa, this.currentUser).subscribe({
        next: ({ numeroVisible }) => {
          this.isSubmitting = false;

          Swal.fire({
            title: this.translate.instant('soporte.soporte.ticketCreadoConExito'),
            html: `<div class="success-ticket">
                     <div class="ticket-number">#${numeroVisible}</div>
                     <p>${this.translate.instant('soporte.soporte.estadoInicial')} <strong>${this.translate.instant('soporte.soporte.pendiente')}</strong></p>
                     <p>${this.translate.instant('soporte.soporte.suTicketHaSidoRegistrado')}</p>
                   </div>`,
            icon: 'success',
            confirmButtonText: this.translate.instant('soporte.soporte.verMisTickets')
          }).then(() => {
            this.router.navigate(['/misTickets']);
          });
        },
        error: (error) => {
          // El formulario conserva los datos; el botón queda disponible para reintentar
          this.isSubmitting = false;
          Swal.fire(this.translate.instant('comun.error'), this.translate.instant('soporte.soporte.noSePudoCrearEl'), 'error');
          console.error('Error al crear el ticket:', error);
        }
      });
    } catch (error) {
      this.isSubmitting = false;
      // Si falló la subida de un archivo, el servidor dice por qué (tipo no permitido, tamaño…)
      const detalle = error?.error?.error;
      Swal.fire(this.translate.instant('comun.error'), typeof detalle === 'string' && detalle ? detalle : this.translate.instant('soporte.soporte.ocurrioUnErrorAlProcesar'), 'error');
      console.error('Error al procesar el ticket:', error);
    }
  }
}
