import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { AplicarPago, CuentaCliente, CuentaClienteService, DocumentoCliente } from '../../shared/services/cobro/cuenta-cliente.service';

type Vista = 'pagar' | 'todos' | 'cotizaciones';
type TipoSolicitud = 'factura' | 'datosFiscales' | 'certificado' | 'problema';
const MAX_ARCHIVO = 8 * 1024 * 1024;

/**
 * Cuenta del cliente del comercio (tickets 1282, 1731 y 1732). Con el enlace de una factura ve y paga esa factura; con el
 * código que le llega al correo ve todo lo suyo. Los valores los decide el servidor: aquí solo se escoge qué pagar.
 */
@Component({
  selector: 'app-cuenta-cliente',
  templateUrl: './cuenta-cliente.component.html',
  styleUrls: ['./cuenta-cliente.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CuentaClienteComponent implements OnInit, OnDestroy {
  token = '';
  cuenta: CuentaCliente | null = null;
  cargando = true;
  error = '';
  aviso = '';
  ocupado = '';
  vista: Vista = 'pagar';
  /** Lo que se va a pagar de cada documento escogido. */
  valores: Record<string, number | null> = {};
  abierto = '';
  // Entrar con código
  contacto = 0;
  enviadoA = '';
  codigo = '';
  // Pagar a las cuentas del comercio
  metodo = '';
  referencia = '';
  fecha = this.hoy();
  archivo = '';
  nombreArchivo = '';
  private llave = this.nuevaLlave();
  // Solicitudes
  solicitud: { tipo: TipoSolicitud; doc: DocumentoCliente | null } | null = null;
  mensaje = '';
  datos: Record<string, string> = {};
  readonly camposFiscales = ['razonSocial', 'documento', 'correo', 'direccion', 'ciudad'];
  private destroy$ = new Subject<void>();

  constructor(private ruta: ActivatedRoute, private router: Router, private api: CuentaClienteService, private cdr: ChangeDetectorRef, private translate: TranslateService) {}

  ngOnInit(): void {
    this.ruta.paramMap.pipe(takeUntil(this.destroy$)).subscribe((p) => { this.token = p.get('token') || ''; this.cargar(true); });
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  cargar(escogerTodo = false): void {
    this.cargando = true;
    this.api.ver(this.token).pipe(takeUntil(this.destroy$)).subscribe({
      next: (c) => {
        this.cuenta = c;
        this.cargando = false;
        this.valores = {};
        // Lo vencido viene escogido; con el enlace de una factura, esa factura.
        if (escogerTodo) this.porPagar.filter((d) => c.nivel === 'documento' || d.estado === 'vencida').forEach((d) => (this.valores[d.id] = d.porPagar));
        this.metodo = c.pago.metodos.length === 1 ? c.pago.metodos[0].id : this.metodo;
        this.cdr.markForCheck();
      },
      error: (e) => { this.cuenta = null; this.falla(e); },
    });
  }

  /** Primero lo vencido y, dentro de cada grupo, lo más viejo. */
  get porPagar(): DocumentoCliente[] {
    const orden = (d: DocumentoCliente) => `${d.estado === 'vencida' ? 0 : 1}${d.vence || d.fecha}`;
    return (this.cuenta?.documentos || []).filter((d) => d.porPagar > 0).sort((a, b) => orden(a).localeCompare(orden(b)));
  }
  get visibles(): DocumentoCliente[] { return this.vista === 'pagar' ? this.porPagar : this.cuenta?.documentos || []; }
  get escogidos(): DocumentoCliente[] { return this.porPagar.filter((d) => this.valores[d.id] !== undefined); }
  get total(): number { return Math.round(this.escogidos.reduce((s, d) => s + (Number(this.valores[d.id]) || 0), 0) * 100) / 100; }
  get valido(): boolean { return this.escogidos.length > 0 && this.escogidos.every((d) => { const v = Number(this.valores[d.id]); return v > 0 && v <= d.porPagar + 0.01; }); }
  get puedePagar(): boolean { return !!this.cuenta && (this.cuenta.pago.enLinea.length > 0 || this.cuenta.pago.metodos.length > 0); }
  get metodoElegido() { return this.cuenta?.pago.metodos.find((m) => m.id === this.metodo) || null; }
  nombre(d: DocumentoCliente): string { return this.translate.instant(d.factura ? 'cuentaCliente.facturaNo' : 'cuentaCliente.pedidoNo', { numero: d.factura || d.numero }); }
  porId = (_: number, d: DocumentoCliente) => d.id;

  escoger(d: DocumentoCliente, si: boolean): void { if (si) this.valores[d.id] = d.porPagar; else delete this.valores[d.id]; }
  escogerTodo(): void { const todos = this.escogidos.length === this.porPagar.length; this.valores = {}; if (!todos) this.porPagar.forEach((d) => (this.valores[d.id] = d.porPagar)); }
  private reparto(): AplicarPago { return this.escogidos.map((d) => ({ id: d.id, valor: Number(this.valores[d.id]) })); }

  pagarEnLinea(pasarela: string): void {
    this.empezar(pasarela);
    this.api.pagar(this.token, pasarela, this.reparto()).pipe(takeUntil(this.destroy$)).subscribe({ next: (r) => { window.location.href = r.url; }, error: (e) => this.falla(e) });
  }

  subirComprobante(): void {
    this.empezar('comprobante');
    this.api.comprobante(this.token, { metodo: this.metodo, aplicar: this.reparto(), referencia: this.referencia.trim(), fecha: this.fecha, archivo: this.archivo, llave: this.llave }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => { this.termina('cuentaCliente.comprobanteRecibido'); this.llave = this.nuevaLlave(); this.referencia = ''; this.quitarArchivo(); this.cargar(); },
      error: (e) => this.falla(e),
    });
  }

  tomarArchivo(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0];
    (ev.target as HTMLInputElement).value = '';
    if (!f) return;
    if (f.size > MAX_ARCHIVO || !/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { this.error = this.translate.instant('cuentaCliente.archivoInvalido'); return; }
    const lector = new FileReader();
    lector.onload = () => { this.archivo = String(lector.result || ''); this.nombreArchivo = f.name; this.error = ''; this.cdr.markForCheck(); };
    lector.readAsDataURL(f);
  }

  quitarArchivo(): void { this.archivo = ''; this.nombreArchivo = ''; }

  pedirCodigo(): void {
    this.empezar('codigo');
    this.api.pedirCodigo(this.token, this.contacto).pipe(takeUntil(this.destroy$)).subscribe({ next: (r) => { this.enviadoA = r.enviadoA; this.termina(); }, error: (e) => this.falla(e) });
  }

  entrar(): void {
    this.empezar('entrar');
    this.api.entrar(this.token, this.codigo.trim()).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => { this.enviadoA = ''; this.codigo = ''; this.termina(); this.router.navigate(['/mi-cuenta', r.token], { replaceUrl: true }); },
      error: (e) => this.falla(e),
    });
  }

  abrirSolicitud(tipo: TipoSolicitud, doc: DocumentoCliente | null): void { this.solicitud = { tipo, doc }; this.mensaje = ''; this.datos = {}; this.quitarArchivo(); this.error = ''; }
  get solicitudLista(): boolean {
    const s = this.solicitud;
    if (!s) return false;
    if (s.tipo === 'problema') return this.mensaje.trim().length >= 5;
    if (s.tipo === 'certificado') return !!this.archivo;
    return s.tipo === 'factura' || !!this.archivo || Object.values(this.datos).some((v) => !!v?.trim());
  }

  enviarSolicitud(): void {
    if (!this.solicitud) return;
    this.empezar('solicitud');
    this.api.solicitar(this.token, { tipo: this.solicitud.tipo, id: this.solicitud.doc?.id, mensaje: this.mensaje.trim(), datos: this.datos, archivo: this.archivo || undefined }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => { this.solicitud = null; this.quitarArchivo(); this.termina('cuentaCliente.solicitudEnviada'); this.cargar(); },
      error: (e) => this.falla(e),
    });
  }

  urlFactura(d: DocumentoCliente, tipo: 'pdf' | 'xml'): string { return this.api.urlFactura(this.token, d.id, tipo); }
  urlRecibo(id: string): string { return this.api.urlRecibo(this.token, id); }

  private empezar(que: string): void { this.ocupado = que; this.error = ''; this.aviso = ''; }
  private termina(aviso = ''): void { this.ocupado = ''; if (aviso) this.aviso = this.translate.instant(aviso); this.cdr.markForCheck(); }
  private falla(e: any): void { this.ocupado = ''; this.cargando = false; this.error = e?.error?.message || this.translate.instant('cuentaCliente.error'); this.cdr.markForCheck(); }
  private hoy(): string { return new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10); }
  private nuevaLlave(): string { return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); }
}
