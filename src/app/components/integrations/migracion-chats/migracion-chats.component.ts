import { Component, OnDestroy } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import * as XLSX from 'xlsx';

import { esFamiliaAdministrador } from 'src/app/shared/utils/roles';
import { MigracionChatsService, OrigenMigracion, ResumenMigracion } from './migracion-chats.service';

type Parte = 'contactos' | 'etiquetas' | 'rapidas';
const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Importar desde HiBot o B2Chat (tickets 1301 y 1700): contactos, etiquetas y respuestas rápidas desde los archivos
 * que el comercio exportó (Excel, CSV o JSON). Primero la vista previa (no escribe nada); después confirma.
 * Nunca envía mensajes a nadie. El archivo se lee aquí, en el navegador; el servidor valida y decide qué entra.
 */
@Component({
  selector: 'app-migracion-chats',
  templateUrl: './migracion-chats.component.html',
  styleUrls: ['./migracion-chats.component.scss'],
})
export class MigracionChatsComponent implements OnDestroy {
  readonly esAdministrador: boolean = (() => {
    try {
      return esFamiliaAdministrador(JSON.parse(localStorage.getItem('user') || '{}')?.rol);
    } catch {
      return false;
    }
  })();

  private destroy$ = new Subject<void>();
  origen: OrigenMigracion = 'b2chat';
  existentes: 'omitir' | 'completar' = 'omitir';
  datos: Record<Parte, any[]> = { contactos: [], etiquetas: [], rapidas: [] };
  nombres: Record<Parte, string> = { contactos: '', etiquetas: '', rapidas: '' };
  partes: Parte[] = ['contactos', 'etiquetas', 'rapidas'];
  aviso: string | null = null;
  ocupado = false;
  resumen: ResumenMigracion | null = null;

  constructor(private readonly svc: MigracionChatsService, private readonly translate: TranslateService) {}

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get hayArchivos(): boolean {
    return this.partes.some((p) => this.datos[p].length > 0);
  }

  /** Lee un archivo (Excel, CSV o JSON) y deja sus filas como objetos. Un JSON con las tres partes se reparte solo. */
  async elegir(parte: Parte, ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const f = input.files && input.files[0];
    input.value = '';
    this.aviso = null;
    this.resumen = null;
    if (!f) return;
    if (f.size > MAX_BYTES) {
      this.aviso = this.translate.instant('integrations.migracion.errorGrande');
      return;
    }
    try {
      if (/\.json$/i.test(f.name)) {
        const j = JSON.parse(await f.text());
        if (Array.isArray(j)) {
          this.poner(parte, j, f.name);
        } else if (j && typeof j === 'object') {
          const lista = (v: any) => (Array.isArray(v) ? v : []);
          this.poner('contactos', lista(j.contactos ?? j.contacts), f.name);
          this.poner('etiquetas', lista(j.etiquetas ?? j.tags ?? j.labels), f.name);
          this.poner('rapidas', lista(j.rapidas ?? j.respuestasRapidas ?? j.quickReplies ?? j.mensajesRapidos), f.name);
        } else {
          throw new Error('forma');
        }
      } else {
        // Un CSV se lee como texto UTF-8 (con array, SheetJS lo decodifica mal y rompe tildes y la ñ).
        const wb = /\.(csv|txt)$/i.test(f.name) ? XLSX.read(await f.text(), { type: 'string', raw: true }) : XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const filas: any[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
        this.poner(parte, filas, f.name);
      }
      if (!this.hayArchivos) this.aviso = this.translate.instant('integrations.migracion.errorVacio');
    } catch {
      this.aviso = this.translate.instant('integrations.migracion.errorLeer');
    }
  }

  private poner(parte: Parte, filas: any[], nombre: string): void {
    this.datos[parte] = filas.filter((x) => x !== null && x !== undefined);
    this.nombres[parte] = filas.length ? nombre : '';
  }

  quitar(parte: Parte): void {
    this.datos[parte] = [];
    this.nombres[parte] = '';
    this.resumen = null;
  }

  revisar(): void {
    this.enviar(false);
  }

  importar(): void {
    this.enviar(true);
  }

  private enviar(confirmar: boolean): void {
    if (this.ocupado || !this.hayArchivos) return;
    this.ocupado = true;
    this.aviso = null;
    this.svc
      .revisarOImportar({ origen: this.origen, contactos: this.datos.contactos, etiquetas: this.datos.etiquetas, rapidas: this.datos.rapidas, existentes: this.existentes, confirmar })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.resumen = r;
          this.ocupado = false;
        },
        error: (e) => {
          this.ocupado = false;
          const m = e?.error?.message;
          this.aviso = typeof m === 'string' && m ? m : this.translate.instant('integrations.migracion.errorServidor');
        },
      });
  }

  /** Vuelve a empezar con archivos nuevos. */
  otra(): void {
    this.datos = { contactos: [], etiquetas: [], rapidas: [] };
    this.nombres = { contactos: '', etiquetas: '', rapidas: '' };
    this.resumen = null;
    this.aviso = null;
  }
}
