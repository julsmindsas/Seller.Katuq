import { Component, OnInit } from '@angular/core';
import { FormGroup, FormBuilder,FormControl, Validators,FormArray } from '@angular/forms';
import { Session } from 'inspector';
import { Router } from '@angular/router';
import { MaestroService } from 'src/app/shared/services/maestros/maestro.service';
import { DataStoreService } from 'src/app/shared/services/dataStoreService';
import Swal from 'sweetalert2';
import { TreasuryService } from 'src/app/shared/services/treasury/treasury.service';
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
  
  constructor(
    private fb: FormBuilder,
    private service: MaestroService,
    private router: Router,
    private dataStore: DataStoreService,
    private treasury: TreasuryService
  ) {
    this.fomrasPagoForm = this.fb.group({
      id:['', Validators.required],
      online:['Offline (Efectivo,Datafono, consignación, Transferencia, App, QR)', Validators.required],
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
      // Ticket 1215: una forma de antes (sin la marca) conserva lo que ya hacía en la tienda web:
      // salía, salvo que fuera un concepto interno. Así editarla no la saca de la web por sorpresa.
      if (this.payEditData.disponibleWeb === undefined) {
        this.fomrasPagoForm.patchValue({ disponibleWeb: !esConceptoInterno(this.payEditData) });
      }
      // KCAT-E1.13: una forma sin marca por catálogo conserva lo que ya hacía (seguir la regla de la tienda web).
      const web = this.fomrasPagoForm.value.disponibleWeb === true;
      this.fomrasPagoForm.patchValue({
        disponibleCatalogoLink: this.payEditData.disponibleCatalogoLink === undefined ? web : this.payEditData.disponibleCatalogoLink === true,
        disponibleCatalogoWeb: this.payEditData.disponibleCatalogoWeb === undefined ? web : this.payEditData.disponibleCatalogoWeb === true,
      });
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

  private guardarForma(){
    const datos = this.payload();
    if (!datos) return;
    this.service.crearFormaPago(datos).subscribe({ next: r => {
      console.log(r)
      Swal.fire({
        title: 'Guardado!',
        text: 'Guardado con exito',
        icon: 'success',
        confirmButtonText: 'Ok'
      });
    }, error: (err) => this.errorAlGuardar(err) });
  }
  
  private editarForma(){
    const formValue = this.payload();
    if (!formValue) return;
    formValue['cd'] = this.payEditData.cd;
    this.service.editFormaPago(formValue).subscribe({ next: r => {
      console.log(r)
      Swal.fire({
        title: 'Guardado!',
        text: 'Editado con exito',
        icon: 'success',
        confirmButtonText: 'Ok'
      });
    }, error: (err) => this.errorAlGuardar(err) });
  }
}

/** Ticket 1215: misma regla del servidor (utils/siteFormasPago.js) para conceptos internos. */
function esConceptoInterno(forma: any): boolean {
  const norm = (v: any) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const re = /\b(ajuste|cxc|cuentas? por cobrar|cartera|marketplace|anticipo|nota credito|cruce de cuentas|uso interno)\b/;
  return re.test(norm(forma && forma.nombre));
}
