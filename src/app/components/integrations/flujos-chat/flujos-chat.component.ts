import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { AtencionService } from 'src/app/shared/services/messaging/atencion.service';

import { esFamiliaAdministrador } from 'src/app/shared/utils/roles';
import { AccionPrueba, DefFlujo, Flujo, FlujosChatService, PasoFlujo, TipoDisparador, TipoPaso } from './flujos-chat.service';

const TIPOS: TipoPaso[] = ['mensaje', 'preguntar', 'opciones', 'etiquetar', 'cola', 'asesor', 'esperar', 'terminar'];
const DISPARADORES: TipoDisparador[] = ['primer_mensaje', 'palabra', 'enlace', 'fuera_horario'];

/**
 * Constructor de flujos de chat (ticket 1673): lista de flujos, editor por pasos y vista de prueba que no envía nada.
 * El servidor valida todo (topes, ciclos, colas, campos y etiquetas); aquí solo se arma y se muestra su respuesta.
 */
@Component({
  selector: 'app-flujos-chat',
  templateUrl: './flujos-chat.component.html',
  styleUrls: ['./flujos-chat.component.scss'],
})
export class FlujosChatComponent implements OnInit, OnDestroy {
  readonly tipos = TIPOS;
  readonly disparadores = DISPARADORES;
  readonly esAdministrador: boolean = (() => {
    try {
      return esFamiliaAdministrador(JSON.parse(localStorage.getItem('user') || '{}')?.rol);
    } catch {
      return false;
    }
  })();

  flujos: Flujo[] = [];
  campos: { id: string; nombre: string }[] = [];
  /** Etiquetas y colas del comercio, para elegirlas por nombre (nunca por código). */
  etiquetas: { id: string; nombre: string }[] = [];
  colas: { id: string; nombre: string }[] = [];
  topePasos = 30;
  cargando = true;
  aviso: string | null = null;
  ocupado = false;

  editando: { id: string | null; nombre: string; def: DefFlujo; palabrasTexto: string } | null = null;
  respuestasTexto = '';
  prueba: AccionPrueba[] | null = null;

  private destroy$ = new Subject<void>();

  constructor(private servicio: FlujosChatService, private translate: TranslateService, private atencion: AtencionService) {}

  ngOnInit(): void {
    this.cargar();
  }
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private t(k: string, p?: any): string {
    return this.translate.instant(k, p);
  }

  private mensajeDe(e: any): string {
    return e?.error?.message || e?.error?.error || this.t('integrations.flujos.errorGenerico');
  }

  /** «3. Enviar mensaje»: cómo se nombra un paso donde se elige a dónde ir (el código interno no se muestra). */
  nombrePaso(p: PasoFlujo, i: number): string {
    return `${i + 1}. ${this.t('integrations.flujos.tipo.' + p.tipo)}`;
  }

  private cargarCatalogos(): void {
    this.atencion.catalogos().pipe(takeUntil(this.destroy$)).subscribe((c) => {
      this.etiquetas = (c.etiquetas || []).filter((x) => !!x.id).map((x) => ({ id: x.id as string, nombre: x.nombre }));
    }, () => undefined);
    this.atencion.colas().pipe(takeUntil(this.destroy$)).subscribe((c) => {
      this.colas = (c.colas || []).filter((x) => x.activa !== false).map((x) => ({ id: x.id, nombre: x.nombre }));
    }, () => undefined);
  }

  cargar(): void {
    this.cargarCatalogos();
    this.cargando = true;
    this.servicio.listar().pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.flujos = r.flujos || [];
        this.campos = r.campos || [];
        this.topePasos = r.topes?.pasos || 30;
        this.cargando = false;
      },
      (e) => {
        this.cargando = false;
        this.aviso = this.mensajeDe(e);
      },
    );
  }

  nuevo(): void {
    this.prueba = null;
    this.respuestasTexto = '';
    this.editando = {
      id: null,
      nombre: '',
      palabrasTexto: '',
      def: { disparador: { tipo: 'primer_mensaje' }, pasos: [{ id: 'p1', tipo: 'mensaje', texto: '' }] },
    };
  }

  editar(f: Flujo): void {
    this.prueba = null;
    this.respuestasTexto = '';
    const def: DefFlujo = JSON.parse(JSON.stringify(f.borrador));
    this.editando = { id: f.id, nombre: f.nombre, def, palabrasTexto: (def.disparador.palabras || []).join(', ') };
  }

  cerrar(): void {
    this.editando = null;
    this.prueba = null;
  }

  agregarPaso(): void {
    if (!this.editando || this.editando.def.pasos.length >= this.topePasos) return;
    const ids = new Set(this.editando.def.pasos.map((p) => p.id));
    let n = this.editando.def.pasos.length + 1;
    while (ids.has('p' + n)) n++;
    this.editando.def.pasos.push({ id: 'p' + n, tipo: 'mensaje', texto: '' });
  }

  quitarPaso(i: number): void {
    this.editando?.def.pasos.splice(i, 1);
  }

  mover(i: number, d: number): void {
    const l = this.editando?.def.pasos;
    if (!l || i + d < 0 || i + d >= l.length) return;
    [l[i], l[i + d]] = [l[i + d], l[i]];
  }

  cambiarTipo(p: PasoFlujo): void {
    if (p.tipo === 'opciones' && !p.opciones) p.opciones = [{ texto: '', siguiente: '' }, { texto: '', siguiente: '' }];
    if (p.tipo === 'esperar' && !p.segundos) p.segundos = 60;
  }

  agregarOpcion(p: PasoFlujo): void {
    if (p.opciones && p.opciones.length < 9) p.opciones.push({ texto: '', siguiente: '' });
  }
  quitarOpcion(p: PasoFlujo, i: number): void {
    if (p.opciones && p.opciones.length > 2) p.opciones.splice(i, 1);
  }

  /** Arma lo que viaja al servidor desde lo que se ve en pantalla. */
  private armar(): { nombre: string; borrador: DefFlujo } | null {
    if (!this.editando) return null;
    const e = this.editando;
    const dis = { ...e.def.disparador };
    if (dis.tipo === 'palabra') dis.palabras = e.palabrasTexto.split(',').map((x) => x.trim()).filter(Boolean);
    return { nombre: e.nombre, borrador: { disparador: dis, pasos: e.def.pasos } };
  }

  guardar(): void {
    const cuerpo = this.armar();
    if (!cuerpo || !this.editando || this.ocupado) return;
    this.ocupado = true;
    this.aviso = null;
    const id = this.editando.id;
    const llamada = id ? this.servicio.guardar(id, cuerpo) : this.servicio.crear(cuerpo);
    llamada.pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.ocupado = false;
        if (this.editando) this.editando.id = r.flujo.id;
        this.cargar();
      },
      (e) => {
        this.ocupado = false;
        this.aviso = this.mensajeDe(e);
      },
    );
  }

  probar(): void {
    const cuerpo = this.armar();
    if (!cuerpo) return;
    const respuestas = this.respuestasTexto.split('\n').map((x) => x.trim()).filter(Boolean);
    this.servicio.probar(cuerpo.borrador, respuestas).pipe(takeUntil(this.destroy$)).subscribe(
      (r) => {
        this.aviso = null;
        this.prueba = r.transcript;
      },
      (e) => (this.aviso = this.mensajeDe(e)),
    );
  }

  publicar(f: Flujo | { id: string | null }): void {
    if (!f.id || this.ocupado) return;
    this.ocupado = true;
    this.servicio.publicar(f.id).pipe(takeUntil(this.destroy$)).subscribe(
      () => {
        this.ocupado = false;
        this.cargar();
      },
      (e) => {
        this.ocupado = false;
        this.aviso = this.mensajeDe(e);
      },
    );
  }

  apagar(f: Flujo): void {
    this.servicio.apagar(f.id).pipe(takeUntil(this.destroy$)).subscribe(() => this.cargar(), (e) => (this.aviso = this.mensajeDe(e)));
  }

  async borrar(f: Flujo): Promise<void> {
    const r = await Swal.fire({
      title: this.t('integrations.flujos.borrarTitulo'),
      text: f.nombre,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: this.t('comun.eliminar'),
      cancelButtonText: this.t('comun.cancelar'),
      confirmButtonColor: '#D64545',
      reverseButtons: true,
    });
    if (!r.isConfirmed) return;
    this.servicio.borrar(f.id).pipe(takeUntil(this.destroy$)).subscribe(() => {
      if (this.editando?.id === f.id) this.cerrar();
      this.cargar();
    });
  }

  textoAccion(a: AccionPrueba): string {
    switch (a.tipo) {
      case 'enviar': return a.texto || '';
      case 'cliente': return a.texto || '';
      case 'campo': return this.t('integrations.flujos.guardaCampo', { campo: this.campos.find((c) => c.id === a.id)?.nombre || a.id, valor: a.valor });
      case 'etiqueta': return this.t('integrations.flujos.poneEtiqueta', { etiqueta: a.id });
      case 'cola': return this.t('integrations.flujos.pasaCola', { cola: a.colaId });
      case 'asesor': return this.t('integrations.flujos.pasaAsesor', { correo: a.email });
      case 'espera': return this.t('integrations.flujos.espera', { s: a.segundos });
    }
  }
}
