import { Component, OnInit } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MaestroService } from 'src/app/shared/services/maestros/maestro.service';
import { DataStoreService } from 'src/app/shared/services/dataStoreService';
import Swal from 'sweetalert2';
import { TreasuryService } from 'src/app/shared/services/treasury/treasury.service';
import { SitiosService } from 'src/app/components/sitios/sitios.service';
import { canalesDeForma, CLASIFICACIONES, resumenPaginas } from 'src/app/shared/utils/forma-pago';
import { esFamiliaAdministrador } from 'src/app/shared/utils/roles';

@Component({
  selector: 'app-crear-formas-pago',
  templateUrl: './crear-formas-pago.component.html',
  styleUrls: ['./crear-formas-pago.component.scss']
})
export class CrearFormasPagoComponent implements OnInit {
  fomrasPagoForm: FormGroup;
  editando: boolean = false;
  readonly codigosDian = ['10', '42', '47', '48', '49'];
  payEditData: any = null;
  /** Ticket 1745 (D-857): la opción solo se muestra y se manda con la bandera encendida y sesión de Administrador. */
  puedeConfigurarAprobacion = false;
  techoAprobacion = 5000000;
  /** Ticket 1760: opciones de clasificación e integración; un valor guardado que no esté en la lista se agrega para no perderlo. */
  clasificaciones = [...CLASIFICACIONES];
  integraciones = ['Si', 'No'];
  subiendoQr = false;
  guardando = false;
  
  constructor(
    private fb: FormBuilder,
    private service: MaestroService,
    private router: Router,
    private dataStore: DataStoreService,
    private treasury: TreasuryService,
    private sitios: SitiosService
  ) {
    this.fomrasPagoForm = this.fb.group({
      id:['', Validators.required],
      online:['Offline (Efectivo, Datafono, consignación, Transferencia, App, QR)', Validators.required],
      nombre: ['', Validators.required],
      posicion: ['', Validators.required],
      integracion: ['No', Validators.required],
      activo: [false, Validators.required],
      descripcionCorreoElectronico: ['', Validators.required],
      recordatorioCobro: ['', Validators.required],
      // Ticket 1215: si se ofrece en la tienda web, con qué nombre y qué instrucciones ve el comprador.
      // Una forma nueva nace apagada para la web.
      disponibleWeb: [false],
      // KCAT-E1.13 (RN20): en qué catálogos se ofrece. Sin marca guardada, sigue lo de la tienda web.
      disponibleCatalogoLink: [false],
      disponibleCatalogoWeb: [false],
      nombrePublico: [''],
      instruccionesComprador: [''],
      // Ticket 1760: imagen del código QR que ve el comprador al confirmar el pedido y en su correo.
      imagenQr: [''],
      // Ticket 1732: si se ofrece en las facturas y con qué medio de pago va a la DIAN ('' = según el nombre).
      enFacturas: [false],
      codigoDian: [''],
      // Ticket 1745: «Aprobar automáticamente (no pasa por Tesorería)» y su tope. No viajan sueltos: ver `payload()`.
      aprobacionActiva: [false],
      aprobacionTope: [null],
    });
  }
  
  async ngOnInit(): Promise<void> {
    this.payEditData = await this.dataStore.get('payEdit');
    if(this.payEditData) {
      this.editando = true;
      this.fomrasPagoForm.patchValue(this.payEditData);
      // Tickets 1215 y KCAT-E1.13: una forma sin las marcas conserva lo que ya hacía.
      const canales = canalesDeForma(this.payEditData);
      this.fomrasPagoForm.patchValue({
        disponibleWeb: canales.web, disponibleCatalogoLink: canales.link, disponibleCatalogoWeb: canales.catalogo,
      });
      const { online, integracion } = this.payEditData;
      if (online && !this.clasificaciones.some((c) => c.valor === online)) this.clasificaciones.push({ valor: online, texto: online });
      if (integracion && !this.integraciones.includes(integracion)) this.integraciones.push(integracion);
      const aprobacion = this.payEditData.aprobacionAutomatica;
      this.fomrasPagoForm.patchValue({
        aprobacionActiva: aprobacion?.activa === true,
        aprobacionTope: aprobacion?.topePesos ?? null,
      });
    }
    this.cargarAprobacionAutomatica();
  }

  private cargarAprobacionAutomatica(): void {
    let rol: unknown = null;
    try { rol = JSON.parse(localStorage.getItem('user') || '{}')?.rol; } catch { rol = null; }
    if (!esFamiliaAdministrador(rol)) return;
    this.treasury.getAprobacionAutomaticaConfig().subscribe({
      next: (cfg) => {
        this.puedeConfigurarAprobacion = cfg?.habilitada === true;
        if (cfg?.techoPesos) this.techoAprobacion = cfg.techoPesos;
      },
      error: () => { this.puedeConfigurarAprobacion = false; },
    });
  }

  /**
   * Lo que se manda al guardar: sin los controles sueltos de la opción y, solo si la persona puede
   * configurarla, con `aprobacionAutomatica`. El servidor vuelve a revisar rol, bandera y tope.
   */
  private payload(): any | null {
    const { aprobacionActiva, aprobacionTope, ...resto } = this.fomrasPagoForm.value;
    if (!this.puedeConfigurarAprobacion) return resto;
    const tope = aprobacionTope === null || aprobacionTope === '' ? null : Number(aprobacionTope);
    const topeValido = tope !== null && Number.isInteger(tope) && tope > 0 && tope <= this.techoAprobacion;
    if (aprobacionActiva === true && !topeValido) {
      Swal.fire({
        title: 'Falta el tope',
        text: `Para aprobar automáticamente escribe hasta qué valor, en pesos enteros, mayor que 0 y de máximo $${this.techoAprobacion.toLocaleString('es-CO')}.`,
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return null;
    }
    return { ...resto, aprobacionAutomatica: { activa: aprobacionActiva === true, topePesos: topeValido ? tope : null } };
  }

  private errorAlGuardar(err: any): void {
    this.guardando = false;
    Swal.fire({
      title: 'No se pudo guardar',
      text: err?.error?.error || 'Intenta de nuevo en un momento.',
      icon: 'error',
      confirmButtonText: 'Ok'
    });
  }
  
  regresar() {
    this.router.navigateByUrl("/extras/formasPago")
  }
  
  guardar(){
    this.conCodigoLibre(() => this.guardarForma());
  }

  editar(){
    this.conCodigoLibre(() => this.editarForma());
  }

  /**
   * Ticket 1735: el código de una forma de pago no se puede repetir. El formulario lo pide
   * «único» pero no lo revisaba, y con dos formas con el mismo código los pagos quedaban
   * guardados con la forma equivocada. Editar una forma que ya lo tenía repetido no se frena.
   */
  private conCodigoLibre(seguir: () => void): void {
    const codigo = String(this.fomrasPagoForm.value.id ?? '').trim();
    const propio = this.editando ? this.payEditData?.cd : null;
    // Sin código, o editando sin cambiarlo, no hay nada que revisar.
    if (!codigo || (this.editando && String(this.payEditData?.id ?? '').trim() === codigo)) { seguir(); return; }
    this.service.consultarFormaPago().subscribe({
      next: (formas: any) => {
        const otra = (Array.isArray(formas) ? formas : [])
          .find((f: any) => f && f.cd !== propio && String(f.id ?? '').trim() === codigo);
        if (!otra) { seguir(); return; }
        Swal.fire({
          title: 'Ese código ya está en uso',
          text: `Ya tienes la forma de pago «${otra.nombre}» con el código ${codigo}. Escribe un código distinto y vuelve a guardar.`,
          icon: 'warning',
          confirmButtonText: 'Entendido'
        });
      },
      // Si no se pudo consultar, se guarda como antes.
      error: () => seguir(),
    });
  }

  /** Sube la imagen del código QR; queda en el medio al guardar. */
  subirQr(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files && entrada.files[0];
    entrada.value = '';
    if (!archivo) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(archivo.type) || archivo.size > 5 * 1024 * 1024) {
      Swal.fire({ title: 'Esa imagen no sirve', text: 'Sube el código QR en PNG, JPG o WebP, de máximo 5 MB.', icon: 'warning', confirmButtonText: 'Entendido' });
      return;
    }
    this.subiendoQr = true;
    this.sitios.subirImagen(archivo).subscribe({
      next: (r) => {
        this.subiendoQr = false;
        if (r?.url) { this.fomrasPagoForm.patchValue({ imagenQr: r.url }); return; }
        this.errorAlGuardar({ error: { error: 'No pudimos subir la imagen. Intenta de nuevo.' } });
      },
      error: () => {
        this.subiendoQr = false;
        this.errorAlGuardar({ error: { error: 'No pudimos subir la imagen. Intenta de nuevo.' } });
      },
    });
  }

  quitarQr(): void {
    this.fomrasPagoForm.patchValue({ imagenQr: '' });
  }

  private guardarForma(){
    const datos = this.payload();
    if (!datos) return;
    this.guardando = true;
    this.service.crearFormaPago(datos).subscribe({
      next: (r: any) => this.alGuardar(r, { ...datos, cd: r?.cd }),
      error: (err) => this.errorAlGuardar(err),
    });
  }

  private editarForma(){
    const datos = this.payload();
    if (!datos) return;
    datos['cd'] = this.payEditData.cd;
    this.guardando = true;
    this.service.editFormaPago(datos).subscribe({
      next: (r: any) => this.alGuardar(r, datos),
      error: (err) => this.errorAlGuardar(err),
    });
  }

  /**
   * Ticket 1760: el servidor responde qué pasó en las páginas del comercio. Si el medio está marcado para la tienda web
   * pero alguna página no lo ofrece, se pregunta antes de encenderlo: esa página pudo dejarlo por fuera a propósito.
   */
  private alGuardar(res: any, datos: any): void {
    this.guardando = false;
    // Lo creado pasa a edición: volver a guardar no crea otro medio igual.
    if (!this.editando && datos.cd) this.editando = true;
    this.payEditData = { ...(this.payEditData || {}), ...datos };
    const faltan = (res?.paginas || []).filter((p: any) => p.estado === 'falta').map((p: any) => `«${p.nombre}»`);
    if (faltan.length && datos.cd) {
      Swal.fire({
        title: 'Guardado',
        text: `Este medio todavía no se ofrece en ${faltan.join(', ')}. ¿Quieres que tus compradores lo vean allí desde ya?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, mostrarlo',
        cancelButtonText: 'Ahora no',
        confirmButtonColor: '#5F3FE0',
      }).then((r) => {
        if (!r.isConfirmed) return;
        this.guardando = true;
        this.service.editFormaPago({ cd: datos.cd, mostrarEnPagina: true }).subscribe({
          next: (otra: any) => { this.guardando = false; this.avisarGuardado(otra); },
          error: (err) => this.errorAlGuardar(err),
        });
      });
      return;
    }
    this.avisarGuardado(res);
  }

  private avisarGuardado(res: any): void {
    const texto = resumenPaginas(res);
    Swal.fire({
      title: 'Guardado',
      text: texto || 'El medio de pago quedó guardado.',
      icon: res?.paginasError || (res?.paginas || []).some((p: any) => ['unica', 'llena'].includes(p.estado)) ? 'warning' : 'success',
      confirmButtonText: 'Entendido',
      confirmButtonColor: '#5F3FE0',
    });
  }
}
